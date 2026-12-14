// Against the local database only (docker-compose.yml, `bun run migrate`),
// with `bun run test:db`: skipped anywhere else, and never run against Neon.
// Every row it writes has an id of its own and is deleted at the end.

import { afterAll, describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { keysFromEnvironment } from "./crypto";
import { LOCAL_DATABASE_HOST, reachLocalDatabase } from "./neon";
import * as queries from "./queries";

const url = process.env.DATABASE_URL ?? "";
const local =
  URL.canParse(url) && new URL(url).hostname === LOCAL_DATABASE_HOST;
if (local) {
  reachLocalDatabase(url);
}
const db: queries.Db = {
  // The app's key when there is one, so that the app can read these rows.
  keys: process.env.NOTES_KEY
    ? keysFromEnvironment()
    : { current: randomBytes(32) },
  sql: neon(local ? url : "postgres://unused@localhost/unused"),
};
const { sql } = db;

const notes: string[] = [];
const folders: string[] = [];
const sessions: string[] = [];
const address = `test-${crypto.randomUUID()}`;
const newNote = () => {
  const id = crypto.randomUUID();
  notes.push(id);
  return id;
};
const newFolder = () => {
  const id = crypto.randomUUID();
  folders.push(id);
  return id;
};
const newSession = () => {
  const id = randomBytes(32).toString("hex");
  sessions.push(id);
  return id;
};

afterAll(async () => {
  if (!local) {
    return;
  }
  await sql`delete from notes where id = any(${notes}::uuid[])`;
  await sql`delete from folders where id = any(${folders}::uuid[])`;
  await sql`delete from sessions where id = any(${sessions}::text[])`;
  await sql`delete from login_failures where address like ${`${address}%`}`;
});

describe.skipIf(!local)("queries, on the local database", () => {
  test("the database holds sealed notes, never their text", async () => {
    const id = newNote();
    const folder = newFolder();
    await queries.createFolder(db, {
      id: folder,
      name: "Privé",
      parentId: null,
    });
    await queries.saveNote(db, {
      content: "# Carnet secret\n\nUne phrase à ne jamais lire en clair.",
      folderId: folder,
      id,
      version: 0,
    });
    const [row] = await sql`select title, content from notes where id = ${id}`;
    const [folderRow] =
      await sql`select name from folders where id = ${folder}`;
    for (const value of [row.title, row.content, folderRow.name] as string[]) {
      expect(value).toStartWith("v1.");
      expect(value).not.toContain("Carnet");
      expect(value).not.toContain("jamais");
      expect(value).not.toContain("Privé");
    }
    const note = await queries.noteById(db, id);
    expect(note).toMatchObject({
      content: "# Carnet secret\n\nUne phrase à ne jamais lire en clair.",
      title: "Carnet secret",
    });
    const tree = await queries.workspaceTree(db);
    expect(tree.folders.find((f) => f.id === folder)?.name).toBe("Privé");
  });

  test("the database refuses a note in clear", async () => {
    const id = newNote();
    await expect(
      (async () =>
        sql`insert into notes (id, title, content) values (${id}, 'clear', 'clear')`)(),
    ).rejects.toThrow();
  });

  test("a value moved to another note does not open", async () => {
    const a = newNote();
    const b = newNote();
    await queries.saveNote(db, {
      content: "secret of a",
      folderId: null,
      id: a,
      version: 0,
    });
    await queries.saveNote(db, {
      content: "secret of b",
      folderId: null,
      id: b,
      version: 0,
    });
    await sql`update notes set content = (select content from notes where id = ${a}) where id = ${b}`;
    await expect(queries.noteById(db, b)).rejects.toThrow();
    // The others still show, and search skips it.
    expect(
      (await queries.workspaceTree(db)).notes.some((note) => note.id === a),
    ).toBe(true);
    expect(
      (await queries.searchNotes(db, "secret of")).map((hit) => hit.id),
    ).toEqual([a]);
  });

  test("saveNote creates, saves from the version, and reports conflicts", async () => {
    const id = newNote();
    const created = await queries.saveNote(db, {
      content: "# Première note\n\nCorps",
      folderId: null,
      id,
      version: 0,
    });
    expect(created).toMatchObject({
      status: "saved",
      title: "Première note",
      version: 1,
    });
    const updated = await queries.saveNote(db, {
      content: "# Première note\n\nCorps modifié",
      folderId: null,
      id,
      version: 1,
    });
    expect(updated).toMatchObject({ status: "saved", version: 2 });
    const stale = await queries.saveNote(db, {
      content: "from an older version",
      folderId: null,
      id,
      version: 1,
    });
    expect(stale).toMatchObject({
      content: "# Première note\n\nCorps modifié",
      status: "conflict",
      version: 2,
    });
    expect(
      (
        await queries.saveNote(db, {
          content: "again",
          folderId: null,
          id,
          version: 0,
        })
      ).status,
    ).toBe("conflict");
    expect(
      await queries.saveNote(db, {
        content: "x",
        folderId: null,
        id: crypto.randomUUID(),
        version: 3,
      }),
    ).toEqual({ status: "missing" });
  });

  test("a trashed note refuses saves until restored", async () => {
    const id = newNote();
    await queries.saveNote(db, {
      content: "to trash",
      folderId: null,
      id,
      version: 0,
    });
    await queries.trashNote(db, id);
    expect(
      await queries.saveNote(db, {
        content: "edit",
        folderId: null,
        id,
        version: 1,
      }),
    ).toEqual({ status: "trashed" });
    expect(
      (await queries.trashedNotes(db)).find((note) => note.id === id)?.title,
    ).toBe("to trash");
    await queries.restoreNote(db, id);
    expect(
      (
        await queries.saveNote(db, {
          content: "edit",
          folderId: null,
          id,
          version: 1,
        })
      ).status,
    ).toBe("saved");
  });

  test("the trash forgets after 30 days, whatever put the notes there", async () => {
    const old = newNote();
    await queries.saveNote(db, {
      content: "long gone",
      folderId: null,
      id: old,
      version: 0,
    });
    await queries.trashNote(db, old);
    await sql`
      update notes set deleted_at = now() - interval '31 days' where id = ${old}`;
    // Past 30 days: no longer shown, nor counted, even before the purge.
    expect(
      (await queries.trashedNotes(db)).some((note) => note.id === old),
    ).toBe(false);
    const { trashCount } = await queries.workspaceTree(db);
    const [row] = await sql`
      select count(*)::int as count from notes
      where deleted_at > now() - interval '30 days'`;
    expect(trashCount).toBe(row.count);
    // Deleting a folder purges, as trashing a note does.
    const folder = newFolder();
    await queries.createFolder(db, {
      id: folder,
      name: "Vide",
      parentId: null,
    });
    await queries.deleteFolder(db, folder);
    expect(await queries.noteById(db, old)).toBe(null);
  });

  test("folders nest, never into themselves, and their deletion trashes their notes", async () => {
    const top = newFolder();
    const inner = newFolder();
    await queries.createFolder(db, {
      id: top,
      name: "Travail",
      parentId: null,
    });
    await queries.createFolder(db, {
      id: inner,
      name: "Client",
      parentId: top,
    });
    await expect(queries.moveFolder(db, top, inner)).rejects.toThrow();
    await expect(queries.moveFolder(db, top, top)).rejects.toThrow();

    const orphan = newFolder();
    await queries.createFolder(db, {
      id: orphan,
      name: "Orphelin",
      parentId: crypto.randomUUID(),
    });
    const tree = await queries.workspaceTree(db);
    expect(
      tree.folders.find((folder) => folder.id === orphan)?.parentId,
    ).toBeNull();
    expect(tree.folders.find((folder) => folder.id === inner)?.parentId).toBe(
      top,
    );

    const deep = newNote();
    await queries.saveNote(db, {
      content: "deep",
      folderId: inner,
      id: deep,
      version: 0,
    });
    const kept = newNote();
    await queries.saveNote(db, {
      content: "kept",
      folderId: orphan,
      id: kept,
      version: 0,
    });
    await queries.renameFolder(db, top, "Boulot");
    expect(
      (await queries.workspaceTree(db)).folders.find((f) => f.id === top)?.name,
    ).toBe("Boulot");
    await queries.deleteFolder(db, top);

    const after = await queries.workspaceTree(db);
    expect(
      after.folders.some((folder) => folder.id === top || folder.id === inner),
    ).toBe(false);
    expect(after.notes.some((note) => note.id === deep)).toBe(false);
    expect(after.notes.find((note) => note.id === kept)?.folderId).toBe(orphan);
    expect(await queries.noteById(db, deep)).toMatchObject({
      folderId: null,
      trashed: true,
    });
    await queries.moveNote(db, kept, null);
    expect((await queries.noteById(db, kept))?.folderId).toBeNull();
  });

  test("search opens the notes in memory, accents and case aside", async () => {
    const id = newNote();
    const word = `zebre${crypto.randomUUID().slice(0, 8)}`;
    await queries.saveNote(db, {
      content: `# Vacances\n\nCet été, un ${word.replace("e", "è")} au zoo.`,
      folderId: null,
      id,
      version: 0,
    });
    const hits = await queries.searchNotes(db, word.toUpperCase());
    expect(hits.map((hit) => hit.id)).toEqual([id]);
    expect(hits[0].snippet).toContain("au zoo");
    expect(await queries.searchNotes(db, "   ")).toEqual([]);
  });

  test("sessions open, are used, and end", async () => {
    const mine = newSession();
    const other = newSession();
    await queries.createSession(db, { device: "Safari sur iPhone", id: mine });
    await queries.createSession(db, { device: "Chrome sur Mac", id: other });
    expect(await queries.touchSession(db, mine)).toBe(true);
    expect(
      await queries.touchSession(db, randomBytes(32).toString("hex")),
    ).toBe(false);
    const open = await queries.openSessions(db);
    expect(open.find((session) => session.id === other)?.device).toBe(
      "Chrome sur Mac",
    );

    await queries.endSession(db, other);
    expect(await queries.touchSession(db, other)).toBe(false);

    // An expired session, or one older than 90 days, is over.
    const old = newSession();
    await sql`
      insert into sessions (id, created_at, expires_at)
      values (${old}, now() - interval '91 days', now() + interval '1 day')`;
    expect(await queries.touchSession(db, old)).toBe(false);
  });

  test("a login code works once", async () => {
    const [state] = await sql`select last_step from totp_state`;
    const next = Number(state.last_step) + 1;
    expect(await queries.takeTotpStep(db, next)).toBe(true);
    expect(await queries.takeTotpStep(db, next)).toBe(false);
    expect(await queries.takeTotpStep(db, next - 1)).toBe(false);
    // Back to where it was, for the real codes.
    await sql`update totp_state set last_step = ${state.last_step}`;
  });

  test("a login attempt counts as a failure until it succeeds", async () => {
    const from = `${address}-success`;
    const before = await queries.recentLoginFailures(db);
    const id = crypto.randomUUID();
    expect(await queries.startLoginAttempt(db, { address: from, id })).toBe(
      true,
    );
    expect((await queries.recentLoginFailures(db)).all).toBe(before.all + 1);
    await queries.endLoginAttempt(db, id);
    expect((await queries.recentLoginFailures(db)).all).toBe(before.all);
  });

  test("attempts sent together cannot slip under the limit", async () => {
    const from = `${address}-burst`;
    const answers = await Promise.all(
      Array.from({ length: 25 }, () =>
        queries.startLoginAttempt(db, {
          address: from,
          id: crypto.randomUUID(),
        }),
      ),
    );
    // 10 from one address in 15 minutes, however they arrive.
    expect(answers.filter(Boolean)).toHaveLength(10);
    const [row] = await sql`
      select count(*)::int as count from login_failures where address = ${from}`;
    expect(row.count).toBe(10);
    // Another address still gets in.
    expect(
      await queries.startLoginAttempt(db, {
        address: `${address}-elsewhere`,
        id: crypto.randomUUID(),
      }),
    ).toBe(true);
  });

  test("with the right password, few codes a day are checked", async () => {
    const [known] = await sql`
      select count(*)::int as count from login_failures
      where password_right and at > now() - interval '1 day'`;
    expect(known.count).toBe(0);
    // Two addresses: one alone would stop at 10 attempts in 15 minutes.
    const attempts = await Promise.all(
      Array.from({ length: 11 }, async (_, i) => {
        const id = crypto.randomUUID();
        const from = `${address}-known-${i % 2}`;
        expect(await queries.startLoginAttempt(db, { address: from, id })).toBe(
          true,
        );
        return id;
      }),
    );
    const checked = await Promise.all(
      attempts.map((id) => queries.passwordWasRight(db, id)),
    );
    expect(checked.filter(Boolean)).toHaveLength(10);
    expect((await queries.recentLoginFailures(db)).passwordRight).toBe(11);
    // From then on, no login gets through, from anywhere.
    expect(
      await queries.startLoginAttempt(db, {
        address: `${address}-fresh`,
        id: crypto.randomUUID(),
      }),
    ).toBe(false);
    // Unblocked for the real logins.
    await sql`delete from login_failures where address like ${`${address}-known-%`}`;
    expect(
      await queries.startLoginAttempt(db, {
        address: `${address}-fresh`,
        id: crypto.randomUUID(),
      }),
    ).toBe(true);
  });
});
