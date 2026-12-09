import type { NeonQueryFunction } from "@neondatabase/serverless";
import { type Keys, place, seal, unseal } from "./crypto";
import {
  type Folder,
  fold,
  type Note,
  type NoteSummary,
  type SaveResult,
  type SearchHit,
  snippetOf,
  type TrashedNote,
  type Tree,
  titleOf,
} from "./notes";

// The SQL of the notes, given the connection and the keys: lib/db.ts calls
// it once the session is checked, and queries.test.ts against the local
// database. Arguments are checked by the callers of lib/db.ts.
//
// Titles, contents and folder names are sealed here, on their way in, and
// opened here, on their way out (lib/crypto.ts): the database never holds
// them in clear, and nothing above this file sees them sealed.

export type Sql = NeonQueryFunction<false, false>;

export interface Db {
  keys: Keys;
  sql: Sql;
}

type Row = Record<string, unknown>;

const time = (value: unknown) => (value as Date).getTime();

/**
 * A sealed value that may be read in a list: one that does not open (altered
 * in the database, sealed with a lost key) does not keep the others from
 * showing. Logged by its place only.
 */
function openOr<T>(
  value: unknown,
  where: string,
  keys: Keys,
  fallback: T,
): string | T {
  try {
    return unseal(String(value), where, keys);
  } catch {
    console.error(`[notes] A sealed value does not open (${where}).`);
    return fallback;
  }
}

/** What a list shows of a note that does not open. */
const UNREADABLE = "⚠︎ Note illisible";

const openTitle = (db: Db, row: Row) =>
  openOr(row.title, place.noteTitle(row.id as string), db.keys, UNREADABLE);

const toSummary = (db: Db, row: Row): NoteSummary => ({
  id: row.id as string,
  folderId: (row.folder_id as string | null) ?? null,
  title: openTitle(db, row),
  updatedAt: time(row.updated_at),
});

/** The sidebar: the folders, the notes without their content, the trash's size. */
export async function workspaceTree(db: Db): Promise<Tree> {
  const { sql } = db;
  const [folders, notes, meta] = await sql.transaction(
    [
      sql`select id, parent_id, name from folders`,
      sql`
        select id, folder_id, title, updated_at from notes
        where deleted_at is null
        order by updated_at desc`,
      sql`
        select
          (
            select count(*) from notes
            where deleted_at > now() - interval '30 days'
          )::int as trash_count,
          now() as at`,
    ],
    { isolationLevel: "RepeatableRead", readOnly: true },
  );
  return {
    folders: folders.map(
      (row): Folder => ({
        id: row.id as string,
        parentId: (row.parent_id as string | null) ?? null,
        name: openOr(
          row.name,
          place.folderName(row.id as string),
          db.keys,
          UNREADABLE,
        ),
      }),
    ),
    notes: notes.map((row) => toSummary(db, row)),
    trashCount: meta[0].trash_count as number,
    at: time(meta[0].at),
  };
}

/** A note with its content, trashed or not; null if it does not exist. */
export async function noteById(db: Db, id: string): Promise<Note | null> {
  const [row] = await db.sql`
    select id, folder_id, title, content, version, updated_at, deleted_at
    from notes where id = ${id}`;
  if (!row) {
    return null;
  }
  return {
    ...toSummary(db, row),
    content: unseal(row.content as string, place.noteContent(id), db.keys),
    version: row.version as number,
    trashed: row.deleted_at !== null,
  };
}

/**
 * Saves a note's content, made from `version` of it: 0 creates the note (in
 * `folderId`, if that folder still exists). When the stored version is
 * another one, another device saved meanwhile: nothing is written, and the
 * stored version comes back for the editor to settle the conflict. One round
 * trip.
 */
export async function saveNote(
  db: Db,
  input: {
    content: string;
    folderId: string | null;
    id: string;
    version: number;
  },
): Promise<SaveResult> {
  const { content, folderId, id, version } = input;
  const title = titleOf(content);
  const sealedTitle = seal(title, place.noteTitle(id), db.keys.current);
  const sealedContent = seal(content, place.noteContent(id), db.keys.current);
  const [row] = await db.sql`
    with updated as (
      update notes set
        content = ${sealedContent},
        title = ${sealedTitle},
        version = version + 1,
        updated_at = greatest(now(), updated_at + interval '1 millisecond')
      where id = ${id}::uuid and version = ${version}::int
        and deleted_at is null
      returning version, updated_at
    ), created as (
      insert into notes (id, folder_id, title, content)
      select ${id}::uuid, (select id from folders where id = ${folderId}::uuid),
        ${sealedTitle}::text, ${sealedContent}::text
      where ${version}::int = 0
      on conflict (id) do nothing
      returning version, updated_at
    )
    select 'saved' as status, version, updated_at, null as content
    from updated
    union all
    select 'saved', version, updated_at, null from created
    union all
    select
      case when n.deleted_at is null then 'conflict' else 'trashed' end,
      n.version, n.updated_at, n.content
    from notes n
    where n.id = ${id}::uuid
      and not exists (select from updated)
      and not exists (select from created)`;
  if (!row) {
    return { status: "missing" };
  }
  switch (row.status) {
    case "saved":
      return {
        status: "saved",
        version: row.version as number,
        updatedAt: time(row.updated_at),
        title,
      };
    case "conflict":
      return {
        status: "conflict",
        version: row.version as number,
        updatedAt: time(row.updated_at),
        content: unseal(row.content as string, place.noteContent(id), db.keys),
      };
    default:
      return { status: "trashed" };
  }
}

/** To another folder (if it still exists), or to the root with null. */
export async function moveNote(db: Db, id: string, folderId: string | null) {
  await db.sql`
    update notes
    set folder_id = (select id from folders where id = ${folderId}::uuid)
    where id = ${id}`;
}

/**
 * The trash forgets what it has held for 30 days: purged whenever something
 * goes in, and never shown past that meanwhile.
 */
const purgeTrash = (sql: Sql) =>
  sql`delete from notes where deleted_at < now() - interval '30 days'`;

/** To the trash. */
export async function trashNote(db: Db, id: string) {
  const { sql } = db;
  await sql.transaction([
    sql`
      update notes set deleted_at = now()
      where id = ${id} and deleted_at is null`,
    purgeTrash(sql),
  ]);
}

/** Back from the trash, in its folder, or at the root if it is gone. */
export async function restoreNote(db: Db, id: string) {
  await db.sql`update notes set deleted_at = null where id = ${id}`;
}

export async function deleteNoteForever(db: Db, id: string) {
  await db.sql`delete from notes where id = ${id} and deleted_at is not null`;
}

export async function emptyTrash(db: Db) {
  await db.sql`delete from notes where deleted_at is not null`;
}

/** The trash, most recently thrown first. */
export async function trashedNotes(db: Db): Promise<TrashedNote[]> {
  const rows = await db.sql`
    select id, folder_id, title, updated_at, deleted_at from notes
    where deleted_at > now() - interval '30 days'
    order by deleted_at desc`;
  return rows.map((row) => ({
    ...toSummary(db, row),
    deletedAt: time(row.deleted_at),
  }));
}

// ---------------------------------------------------------------------------
// Folders

/** In `parentId`, or at the root if that folder is gone meanwhile. */
export async function createFolder(db: Db, folder: Folder) {
  const name = seal(folder.name, place.folderName(folder.id), db.keys.current);
  await db.sql`
    insert into folders (id, parent_id, name)
    values (
      ${folder.id},
      (select id from folders where id = ${folder.parentId}::uuid),
      ${name}
    )
    on conflict (id) do nothing`;
}

export async function renameFolder(db: Db, id: string, name: string) {
  const sealed = seal(name, place.folderName(id), db.keys.current);
  await db.sql`
    update folders set name = ${sealed}, updated_at = now() where id = ${id}`;
}

/** Throws if `parentId` is the folder itself or inside it (see the trigger). */
export async function moveFolder(db: Db, id: string, parentId: string | null) {
  await db.sql`
    update folders set parent_id = ${parentId}::uuid, updated_at = now()
    where id = ${id}`;
}

/**
 * Deletes a folder and its subfolders. Their notes go to the trash, from
 * which they come back at the root.
 */
export async function deleteFolder(db: Db, id: string) {
  const { sql } = db;
  await sql.transaction([
    sql`
      with recursive subtree (id) as (
        select ${id}::uuid
        union
        select f.id from folders f join subtree s on f.parent_id = s.id
      )
      update notes set deleted_at = now()
      where folder_id in (select id from subtree) and deleted_at is null`,
    sql`delete from folders where id = ${id}`,
    purgeTrash(sql),
  ]);
}

// ---------------------------------------------------------------------------
// Search

/**
 * Notes whose title or content holds `query`, accents and case aside: those
 * matching by their title first, then the most recently changed. The notes
 * are sealed: they are opened here, in the server's memory, and searched
 * there; nothing of the search reaches the database.
 */
export async function searchNotes(db: Db, query: string): Promise<SearchHit[]> {
  const needle = fold(query.trim()).folded;
  if (!needle) {
    return [];
  }
  const rows = await db.sql`
    select id, folder_id, title, content from notes
    where deleted_at is null
    order by updated_at desc`;
  const hits: (SearchHit & { inTitle: boolean })[] = [];
  for (const row of rows) {
    const id = row.id as string;
    const title = openTitle(db, row);
    const content = openOr(row.content, place.noteContent(id), db.keys, null);
    if (content === null) {
      continue;
    }
    const inTitle = fold(title).folded.includes(needle);
    if (inTitle || fold(content).folded.includes(needle)) {
      hits.push({
        folderId: (row.folder_id as string | null) ?? null,
        id,
        inTitle,
        snippet: snippetOf(content, query),
        title,
      });
    }
  }
  // Already by date: a stable sort keeps it within each group.
  return hits
    .sort((a, b) => Number(b.inTitle) - Number(a.inTitle))
    .slice(0, 30)
    .map(({ inTitle: _, ...hit }) => hit);
}

// ---------------------------------------------------------------------------
// Sessions: one row per device logged in (see lib/session.ts).

/** A session lasts 30 days from its last use, and never more than 90. */
export async function createSession(
  db: Db,
  session: { device: string; id: string },
) {
  await db.sql`
    insert into sessions (id, device, expires_at)
    values (${session.id}, ${session.device}, now() + interval '30 days')`;
}

/**
 * Whether a session is still open; if so, its use is noted (at most once an
 * hour, to spare the database) and its end pushed back. One round trip.
 */
export async function touchSession(db: Db, id: string): Promise<boolean> {
  const [row] = await db.sql`
    with open as (
      select id, last_seen_at from sessions
      where id = ${id}
        and expires_at > now()
        and created_at > now() - interval '90 days'
    ), touched as (
      update sessions s set
        last_seen_at = now(),
        expires_at = least(
          now() + interval '30 days',
          s.created_at + interval '90 days'
        )
      from open o
      where s.id = o.id and o.last_seen_at < now() - interval '1 hour'
      returning s.id
    )
    select count(*)::int as open from open`;
  return (row.open as number) > 0;
}

export interface Session {
  createdAt: number;
  device: string;
  /** The SHA-256 of its token: enough to end it, not to use it. */
  id: string;
  lastSeenAt: number;
}

/** The devices logged in, most recently used first. */
export async function openSessions(db: Db): Promise<Session[]> {
  const rows = await db.sql`
    select id, device, created_at, last_seen_at from sessions
    where expires_at > now() and created_at > now() - interval '90 days'
    order by last_seen_at desc`;
  return rows.map((row) => ({
    createdAt: time(row.created_at),
    device: row.device as string,
    id: row.id as string,
    lastSeenAt: time(row.last_seen_at),
  }));
}

/** Ends a session, and forgets the ones long over. */
export async function endSession(db: Db, id: string) {
  const { sql } = db;
  await sql.transaction([
    sql`delete from sessions where id = ${id}`,
    sql`delete from sessions where expires_at < now() - interval '1 day'`,
  ]);
}

/** Ends every session but this one. */
export async function endOtherSessions(db: Db, keep: string) {
  await db.sql`delete from sessions where id <> ${keep}`;
}

// ---------------------------------------------------------------------------
// Login: before any session.

/** Login attempts let through in 15 minutes, from one address and from all. */
const FROM_ADDRESS = 10;
const IN_ALL = 50;
/**
 * Failures with the right password let through in a day, from all: past
 * them, the password is known and the code alone holds; every login waits
 * until they are a day old. Each one is a guess at the code, of which 3 in
 * a million are right at any time: 10 a day leave a guesser one chance in
 * 33,000 a day.
 */
const PASSWORD_RIGHT_IN_A_DAY = 10;

/**
 * Attempts take turns on this lock while they are counted, or attempts sent
 * together would all be counted before any of them. Any number: nothing else
 * takes an advisory lock in this database.
 */
const LOGIN_LOCK = 1;

/**
 * In turns: each transaction must see what the one before it wrote, which
 * read committed does (repeatable read would read from before the wait).
 */
const IN_TURN = { isolationLevel: "ReadCommitted" } as const;

/**
 * Counts a login attempt before it is checked, as a failure until it
 * succeeds (endLoginAttempt), from this address (its key, lib/auth.ts):
 * whether it may go on. A refused attempt is not counted.
 */
export async function startLoginAttempt(
  db: Db,
  attempt: { address: string; id: string },
): Promise<boolean> {
  const { sql } = db;
  const [, , rows] = await sql.transaction(
    [
      sql`select pg_advisory_xact_lock(${LOGIN_LOCK}::bigint)`,
      sql`delete from login_failures where at < now() - interval '1 day'`,
      sql`
        insert into login_failures (id, address)
        select ${attempt.id}::uuid, ${attempt.address}
        where (
            select count(*) from login_failures
            where address = ${attempt.address}
              and at > now() - interval '15 minutes'
          ) < ${FROM_ADDRESS}
          and (
            select count(*) from login_failures
            where at > now() - interval '15 minutes'
          ) < ${IN_ALL}
          and (
            select count(*) from login_failures
            where password_right and at > now() - interval '1 day'
          ) < ${PASSWORD_RIGHT_IN_A_DAY}
        returning id`,
    ],
    IN_TURN,
  );
  return rows.length > 0;
}

/**
 * The attempt had the right password, which is noted (the security page
 * shows it: the password is known). Whether its code may still be checked:
 * not once the day's failures with the right password are spent.
 */
export async function passwordWasRight(db: Db, id: string): Promise<boolean> {
  const { sql } = db;
  const [, rows] = await sql.transaction(
    [
      sql`select pg_advisory_xact_lock(${LOGIN_LOCK}::bigint)`,
      sql`
        with before as (
          select count(*) as failures from login_failures
          where password_right and at > now() - interval '1 day'
        )
        update login_failures set password_right = true
        where id = ${id}::uuid
        returning (select failures from before) < ${PASSWORD_RIGHT_IN_A_DAY}
          as allowed`,
    ],
    IN_TURN,
  );
  return rows[0]?.allowed === true;
}

/** The attempt succeeded: it was no failure. */
export async function endLoginAttempt(db: Db, id: string) {
  await db.sql`delete from login_failures where id = ${id}::uuid`;
}

export interface LoginFailures {
  all: number;
  /** With the right password: the code was wrong. */
  passwordRight: number;
}

/** Failed logins of the last 24 hours, all addresses together. */
export async function recentLoginFailures(db: Db): Promise<LoginFailures> {
  const [row] = await db.sql`
    select
      count(*)::int as failures,
      count(*) filter (where password_right)::int as password_right
    from login_failures
    where at > now() - interval '24 hours'`;
  return {
    all: row.failures as number,
    passwordRight: row.password_right as number,
  };
}

/**
 * Takes a login code's step, if no code of that step or a later one was
 * used: a code works once, even within its 30 seconds.
 */
export async function takeTotpStep(db: Db, step: number): Promise<boolean> {
  const rows = await db.sql`
    update totp_state set last_step = ${step}::bigint
    where last_step < ${step}::bigint
    returning last_step`;
  return rows.length > 0;
}
