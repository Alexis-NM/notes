import type { NeonQueryFunction } from "@neondatabase/serverless";
import { type Keys, place, seal, unseal } from "./crypto";
import {
  type Folder,
  fold,
  type Note,
  type NoteSummary,
  type Place,
  plainText,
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

const toPlace = (row: Row): Place => ({
  folderId: (row.folder_id as string | null) ?? null,
  parentId: (row.parent_id as string | null) ?? null,
});

const toSummary = (db: Db, row: Row): NoteSummary => ({
  id: row.id as string,
  ...toPlace(row),
  title: openTitle(db, row),
  updatedAt: time(row.updated_at),
});

const toFolder = (db: Db, row: Row): Folder => ({
  id: row.id as string,
  parentId: (row.parent_id as string | null) ?? null,
  name: openOr(
    row.name,
    place.folderName(row.id as string),
    db.keys,
    UNREADABLE,
  ),
});

/** The sidebar: the folders, the notes without their content, the trash's size. */
export async function workspaceTree(db: Db): Promise<Tree> {
  const { sql } = db;
  const [folders, notes, meta] = await sql.transaction(
    [
      sql`select id, parent_id, name from folders`,
      sql`
        select id, folder_id, parent_id, title, updated_at from notes
        where deleted_at is null
        order by updated_at desc`,
      // As the trash lists them: a note thrown with the one it was inside
      // counts with it.
      sql`
        select
          (
            select count(*) from notes n
            where n.deleted_at > now() - interval '30 days'
              and not exists (
                select from notes p
                where p.id = n.parent_id and p.deleted_at = n.deleted_at
              )
          )::int as trash_count,
          now() as at`,
    ],
    { isolationLevel: "RepeatableRead", readOnly: true },
  );
  return {
    folders: folders.map((row) => toFolder(db, row)),
    notes: notes.map((row) => toSummary(db, row)),
    trashCount: meta[0].trash_count as number,
    at: time(meta[0].at),
  };
}

/** A note with its content, trashed or not; null if it does not exist. */
export async function noteById(db: Db, id: string): Promise<Note | null> {
  const [row] = await db.sql`
    select id, folder_id, parent_id, title, content, version, updated_at,
      deleted_at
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
 * its folder or its note, if that one is still there; else at the root).
 * When the stored version is another one, another device saved meanwhile:
 * nothing is written, and the stored version comes back for the editor to
 * settle the conflict. One round trip.
 */
export async function saveNote(
  db: Db,
  input: Place & {
    content: string;
    id: string;
    version: number;
  },
): Promise<SaveResult> {
  const { content, folderId, id, parentId, version } = input;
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
      insert into notes (id, folder_id, parent_id, title, content)
      select ${id}::uuid,
        (select id from folders where id = ${folderId}::uuid),
        (
          select id from notes
          where id = ${parentId}::uuid and deleted_at is null
        ),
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

/**
 * To another folder or into another note (if it is still there), or to the
 * root. Throws if that note is the note itself or inside it (see the
 * trigger). A note in the trash stays where it is.
 */
export async function moveNote(db: Db, id: string, to: Place) {
  await db.sql`
    update notes set
      folder_id = (select id from folders where id = ${to.folderId}::uuid),
      parent_id = (
        select id from notes
        where id = ${to.parentId}::uuid and deleted_at is null
      )
    where id = ${id} and deleted_at is null`;
}

// ---------------------------------------------------------------------------
// The trash

/** Taken from a date in the trash, it is past the 30 days it is kept. */
const KEPT = "60 days";

/**
 * The trash forgets what it has held for 30 days: purged whenever something
 * goes in, and never shown past that meanwhile.
 */
const purge = (sql: Sql) =>
  sql`delete from notes where deleted_at < now() - interval '30 days'`;

/**
 * Erases notes deleted for good, once that can no longer be undone; and, of
 * the others, those whose 30 days have passed, not those just deleted, which
 * may still be taken back.
 */
export async function eraseNotes(db: Db, ids: string[]) {
  await db.sql`
    delete from notes
    where deleted_at < now() - interval '30 days'
      and (
        id = any(${ids}::uuid[]) or deleted_at > now() - ${KEPT}::interval
      )`;
}

/**
 * To the trash, with the notes inside it: the same date says that they went
 * together, and come back together.
 */
export async function trashNote(db: Db, id: string) {
  const { sql } = db;
  await sql.transaction([
    sql`
      with recursive inside (id) as (
        select ${id}::uuid
        union
        select n.id from notes n join inside i on n.parent_id = i.id
      )
      update notes set deleted_at = now()
      where id in (select id from inside) and deleted_at is null`,
    purge(sql),
  ]);
}

/**
 * Back from the trash, with what went there inside it: where it was, or at
 * the root if that place is gone.
 */
export async function restoreNote(db: Db, id: string) {
  await db.sql`
    with recursive thrown (id, at) as (
      select id, deleted_at from notes
      where id = ${id} and deleted_at is not null
      union
      select n.id, n.deleted_at from notes n
      join thrown t on n.parent_id = t.id and n.deleted_at = t.at
    )
    update notes n set
      deleted_at = null,
      parent_id = case
        when n.id = ${id}::uuid then (
          select p.id from notes p
          where p.id = n.parent_id and p.deleted_at is null
        )
        else n.parent_id
      end
    where n.id in (select id from thrown)`;
}

/**
 * Deletes a note of the trash for good, with what went there inside it; or,
 * with null, all of it. Gone from everywhere at once, it is only erased by
 * eraseNotes(), or the next purge: until then, undoDelete() takes back the
 * notes answered. Asked twice for a note (the answer lost on the way), it
 * answers the same.
 */
export async function deleteForever(
  db: Db,
  id: string | null,
): Promise<string[]> {
  const rows = await db.sql`
    with recursive thrown (id, at) as (
      select id, deleted_at from notes
      where deleted_at is not null and (
        id = ${id}::uuid
        or (${id}::uuid is null and deleted_at > now() - interval '30 days')
      )
      union
      select n.id, n.deleted_at from notes n
      join thrown t on n.parent_id = t.id and n.deleted_at = t.at
    ), gone as (
      update notes set deleted_at = deleted_at - ${KEPT}::interval
      where id in (select id from thrown)
        and deleted_at > now() - interval '30 days'
    )
    select id from thrown`;
  return rows.map((row) => row.id as string);
}

/** Puts back in the trash, at their dates, notes just deleted for good. */
export async function undoDelete(db: Db, ids: string[]) {
  await db.sql`
    update notes set deleted_at = deleted_at + ${KEPT}::interval
    where id = any(${ids}::uuid[])
      and deleted_at < now() - ${KEPT}::interval`;
}

/**
 * The trash, most recently thrown first. A note that went there inside
 * another is counted with it, not listed.
 */
export async function trashedNotes(db: Db): Promise<TrashedNote[]> {
  const rows = await db.sql`
    select id, folder_id, parent_id, title, updated_at, deleted_at from notes
    where deleted_at > now() - interval '30 days'
    order by deleted_at desc`;
  const all = rows.map((row) => ({
    ...toSummary(db, row),
    deletedAt: time(row.deleted_at),
    inside: 0,
  }));
  const byId = new Map(all.map((note) => [note.id, note]));
  /** The first of those it went to the trash inside; itself without any. */
  const topOf = (note: TrashedNote) => {
    const seen = new Set<TrashedNote>();
    let top = note;
    while (!seen.has(top)) {
      seen.add(top);
      const parent = top.parentId ? byId.get(top.parentId) : undefined;
      if (parent?.deletedAt === note.deletedAt) {
        top = parent;
      }
    }
    return top;
  };
  const listed = all.filter((note) => {
    const top = topOf(note);
    if (top !== note) {
      top.inside++;
    }
    return top === note;
  });
  return listed;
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

/** What a folder's deletion took away, for restoreFolder() to put back. */
export interface DeletedFolder {
  /** The folder and its subfolders, as they were in the database. */
  folders: Folder[];
  /** The notes sent to the trash, and the folder each was in, if any. */
  notes: { folderId: string | null; id: string }[];
}

/**
 * Deletes a folder and its subfolders. Their notes, and those inside them,
 * go to the trash, from which they come back at the root.
 */
export async function deleteFolder(db: Db, id: string): Promise<DeletedFolder> {
  const { sql } = db;
  const [gone, thrown] = await sql.transaction([
    sql`
      with recursive subtree (id) as (
        select ${id}::uuid
        union
        select f.id from folders f join subtree s on f.parent_id = s.id
      )
      select id, parent_id, name from folders
      where id in (select id from subtree)`,
    sql`
      with recursive subtree (id) as (
        select ${id}::uuid
        union
        select f.id from folders f join subtree s on f.parent_id = s.id
      ), inside (id) as (
        select id from notes where folder_id in (select id from subtree)
        union
        select n.id from notes n join inside i on n.parent_id = i.id
      )
      update notes set deleted_at = now()
      where id in (select id from inside) and deleted_at is null
      returning id, folder_id`,
    sql`delete from folders where id = ${id}`,
    purge(sql),
  ]);
  return {
    folders: gone.map((row) => toFolder(db, row)),
    notes: thrown.map((row) => ({
      folderId: toPlace(row).folderId,
      id: row.id as string,
    })),
  };
}

/**
 * Undoes a folder's deletion: the folders, as they were, and the notes it
 * sent to the trash, back in them.
 */
export async function restoreFolder(db: Db, { folders, notes }: DeletedFolder) {
  const { sql } = db;
  const ids = folders.map((folder) => folder.id);
  const parents = folders.map((folder) => folder.parentId);
  const names = folders.map((folder) =>
    seal(folder.name, place.folderName(folder.id), db.keys.current),
  );
  await sql.transaction([
    // Under the folder they were in, unless that one went meanwhile.
    sql`
      insert into folders (id, parent_id, name)
      select f.id,
        case
          when f.parent_id = any(${ids}::uuid[])
            or exists (select from folders p where p.id = f.parent_id)
          then f.parent_id
        end,
        f.name
      from unnest(${ids}::uuid[], ${parents}::uuid[], ${names}::text[])
        as f (id, parent_id, name)
      on conflict (id) do nothing`,
    sql`
      update notes n set
        deleted_at = null,
        folder_id = (select f.id from folders f where f.id = b.folder_id)
      from unnest(
        ${notes.map((note) => note.id)}::uuid[],
        ${notes.map((note) => note.folderId)}::uuid[]
      ) as b (id, folder_id)
      where n.id = b.id and n.deleted_at is not null`,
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
    select id, folder_id, parent_id, title, content from notes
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
    // In the note as it reads: not in the addresses of its links, nor in
    // the images it holds.
    const text = plainText(content);
    const inTitle = fold(title).folded.includes(needle);
    if (inTitle || fold(text).folded.includes(needle)) {
      hits.push({
        ...toPlace(row),
        id,
        inTitle,
        snippet: snippetOf(text, query),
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
