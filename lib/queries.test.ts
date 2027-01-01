// Against the local database only (docker-compose.yml, `bun run migrate`),
// with `bun run test:db`: skipped anywhere else, and never run against Neon.
// Every row it writes has an id of its own and is deleted at the end.

import { afterAll, describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { keysFromEnvironment } from "./crypto";
import { LOCAL_DATABASE_HOST, reachLocalDatabase } from "./neon";
import { type Place, ROOT } from "./notes";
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
const inside = (parentId: string): Place => ({ folderId: null, parentId });
const write = (id: string, content: string, place: Place = ROOT) =>
  queries.saveNote(db, { ...place, content, id, version: 0 });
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
      parentId: null,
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
      ...ROOT,
      id: a,
      version: 0,
    });
    await queries.saveNote(db, {
      content: "secret of b",
      ...ROOT,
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
      ...ROOT,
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
      ...ROOT,
      id,
      version: 1,
    });
    expect(updated).toMatchObject({ status: "saved", version: 2 });
    const stale = await queries.saveNote(db, {
      content: "from an older version",
      ...ROOT,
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
          ...ROOT,
          id,
          version: 0,
        })
      ).status,
    ).toBe("conflict");
    expect(
      await queries.saveNote(db, {
        content: "x",
        ...ROOT,
        id: crypto.randomUUID(),
        version: 3,
      }),
    ).toEqual({ status: "missing" });
  });

  test("of two saves at the same moment, one is kept and the other told", async () => {
    const id = newNote();
    const save = (content: string, version: number) =>
      queries.saveNote(db, { content, ...ROOT, id, version });
    await save("départ", 0);
    for (let version = 1; version <= 5; version++) {
      const both = await Promise.all([
        save(`un ${version}`, version),
        save(`deux ${version}`, version),
      ]);
      const statuses = both.map(({ status }) => status).toSorted();
      expect(statuses).toEqual(["conflict", "saved"]);
      // Asked again, the database says what it holds (see lib/saver.ts).
      const kept = both[0].status === "saved" ? "un" : "deux";
      expect(await save("encore", version)).toMatchObject({
        content: `${kept} ${version}`,
        status: "conflict",
        version: version + 1,
      });
    }
  });

  test("a trashed note refuses saves until restored", async () => {
    const id = newNote();
    await queries.saveNote(db, {
      content: "to trash",
      ...ROOT,
      id,
      version: 0,
    });
    await queries.trashNote(db, id);
    expect(
      await queries.saveNote(db, {
        content: "edit",
        ...ROOT,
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
          ...ROOT,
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
      ...ROOT,
      id: old,
      version: 0,
    });
    await queries.trashNote(db, old);
    await sql`
      update notes set deleted_at = now() - interval '31 days' where id = ${old}`;
    // Past 30 days: no longer shown, nor counted, even before the purge. The
    // count is that of the lines shown, sub-notes going with their note.
    const shown = await queries.trashedNotes(db);
    expect(shown.some((note) => note.id === old)).toBe(false);
    const { trashCount } = await queries.workspaceTree(db);
    expect(trashCount).toBe(shown.length);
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
      parentId: null,
      version: 0,
    });
    const kept = newNote();
    await queries.saveNote(db, {
      content: "kept",
      folderId: orphan,
      id: kept,
      parentId: null,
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
    await queries.moveNote(db, kept, ROOT);
    expect((await queries.noteById(db, kept))?.folderId).toBeNull();
  });

  test("a note holds others, never itself, and is in one place", async () => {
    const [top, middle, leaf] = [newNote(), newNote(), newNote()];
    const folder = newFolder();
    await queries.createFolder(db, {
      id: folder,
      name: "Maison",
      parentId: null,
    });
    await write(top, "haut", { folderId: folder, parentId: null });
    await write(middle, "milieu", inside(top));
    await write(leaf, "bas", inside(middle));
    const notes = (await queries.workspaceTree(db)).notes;
    expect(notes.find((note) => note.id === middle)).toMatchObject(inside(top));
    await expect(queries.moveNote(db, top, inside(leaf))).rejects.toThrow();
    await expect(queries.moveNote(db, top, inside(top))).rejects.toThrow();
    await expect(
      (async () =>
        sql`update notes set folder_id = ${folder} where id = ${leaf}`)(),
    ).rejects.toThrow();
    // Out of the note, into the folder.
    await queries.moveNote(db, leaf, { folderId: folder, parentId: null });
    expect(await queries.noteById(db, leaf)).toMatchObject({
      folderId: folder,
      parentId: null,
    });
    // Into a note that is not there: at the root, not lost.
    await queries.moveNote(db, leaf, inside(crypto.randomUUID()));
    expect(await queries.noteById(db, leaf)).toMatchObject(ROOT);
  });

  test("a note takes those inside it to the trash, and back", async () => {
    const [top, middle, leaf, apart] = [
      newNote(),
      newNote(),
      newNote(),
      newNote(),
    ];
    await write(top, "haut");
    await write(middle, "milieu", inside(top));
    await write(leaf, "bas", inside(middle));
    await write(apart, "à part", inside(top));
    const { trashCount } = await queries.workspaceTree(db);
    // Thrown alone, before the others.
    await queries.trashNote(db, apart);
    await queries.trashNote(db, top);
    const trash = await queries.trashedNotes(db);
    expect(trash.find((note) => note.id === top)?.inside).toBe(2);
    expect(trash.find((note) => note.id === apart)?.inside).toBe(0);
    expect(trash.some((note) => [middle, leaf].includes(note.id))).toBe(false);
    // Two lines in the trash, two in its count.
    expect((await queries.workspaceTree(db)).trashCount).toBe(trashCount + 2);

    await queries.restoreNote(db, top);
    const { notes } = await queries.workspaceTree(db);
    expect(notes.find((note) => note.id === middle)).toMatchObject(inside(top));
    expect(notes.find((note) => note.id === leaf)).toMatchObject(
      inside(middle),
    );
    expect(notes.some((note) => note.id === apart)).toBe(false);
    await queries.restoreNote(db, apart);
    expect(await queries.noteById(db, apart)).toMatchObject(inside(top));
  });

  test("a note back without the one that held it goes to the root", async () => {
    const [top, leaf] = [newNote(), newNote()];
    await write(top, "haut");
    await write(leaf, "bas", inside(top));
    await queries.trashNote(db, leaf);
    await queries.trashNote(db, top);
    await queries.restoreNote(db, leaf);
    expect(await queries.noteById(db, leaf)).toMatchObject({
      ...ROOT,
      trashed: false,
    });
    // And erasing the one that held it leaves it alone.
    await queries.eraseNotes(db, await queries.deleteForever(db, top));
    expect(await queries.noteById(db, top)).toBeNull();
    expect(await queries.noteById(db, leaf)).toMatchObject({ trashed: false });
  });

  test("a deletion for good can be undone until the purge", async () => {
    const [top, leaf] = [newNote(), newNote()];
    await write(top, "haut");
    await write(leaf, "bas", inside(top));
    await queries.trashNote(db, top);
    const before = await queries.trashedNotes(db);
    const gone = await queries.deleteForever(db, top);
    expect(gone.toSorted()).toEqual([top, leaf].toSorted());
    // Sent again, its answer lost on the way: the same one.
    const again = await queries.deleteForever(db, top);
    expect(again.toSorted()).toEqual(gone.toSorted());
    expect((await queries.trashedNotes(db)).some(({ id }) => id === top)).toBe(
      false,
    );
    await queries.undoDelete(db, gone);
    // As it was, dates included.
    expect(await queries.trashedNotes(db)).toEqual(before);
    // Undone twice (a second click), nothing moves.
    await queries.undoDelete(db, gone);
    expect(await queries.trashedNotes(db)).toEqual(before);
  });

  test("erasing one deletion leaves another to be undone", async () => {
    const [first, second] = [newNote(), newNote()];
    await write(first, "un");
    await write(second, "deux");
    await queries.trashNote(db, first);
    await queries.trashNote(db, second);
    const gone = await queries.deleteForever(db, first);
    const kept = await queries.deleteForever(db, second);
    await queries.eraseNotes(db, gone);
    await queries.undoDelete(db, kept);
    expect(await queries.noteById(db, first)).toBeNull();
    expect(
      (await queries.trashedNotes(db)).some(({ id }) => id === second),
    ).toBe(true);
    // Another one is only erased once its 30 days have passed.
    await queries.eraseNotes(db, [second]);
    expect(await queries.noteById(db, second)).toMatchObject({ trashed: true });
  });

  test("a deleted folder comes back with its folders and its notes", async () => {
    const [top, inner] = [newFolder(), newFolder()];
    const [direct, nested, deep] = [newNote(), newNote(), newNote()];
    const folders = [
      { id: top, name: "Maison", parentId: null },
      { id: inner, name: "Cuisine", parentId: top },
    ];
    for (const folder of folders) {
      await queries.createFolder(db, folder);
    }
    await write(direct, "directe", { folderId: top, parentId: null });
    await write(nested, "dedans", inside(direct));
    await write(deep, "plus bas", { folderId: inner, parentId: null });
    const deleted = await queries.deleteFolder(db, top);
    expect(deleted.notes).toHaveLength(3);
    expect(await queries.noteById(db, nested)).toMatchObject({ trashed: true });
    // As they were, whatever the window that asks for it knew of them.
    expect(
      deleted.folders.toSorted((a, b) => a.name.localeCompare(b.name)),
    ).toEqual(folders.toReversed());
    // The inner one first: the order does not matter.
    await queries.restoreFolder(db, {
      ...deleted,
      folders: folders.toReversed(),
    });
    const tree = await queries.workspaceTree(db);
    expect(tree.folders.filter(({ id }) => id === top || id === inner)).toEqual(
      expect.arrayContaining(folders),
    );
    expect(tree.notes.find(({ id }) => id === direct)?.folderId).toBe(top);
    expect(tree.notes.find(({ id }) => id === nested)).toMatchObject(
      inside(direct),
    );
    expect(tree.notes.find(({ id }) => id === deep)?.folderId).toBe(inner);
  });

  test("search opens the notes in memory, accents and case aside", async () => {
    const id = newNote();
    const word = `zebre${crypto.randomUUID().slice(0, 8)}`;
    await queries.saveNote(db, {
      content: `# Vacances\n\nCet été, un ${word.replace("e", "è")} au zoo.`,
      ...ROOT,
      id,
      version: 0,
    });
    const hits = await queries.searchNotes(db, word.toUpperCase());
    expect(hits.map((hit) => hit.id)).toEqual([id]);
    expect(hits[0].snippet).toContain("au zoo");
    expect(await queries.searchNotes(db, "   ")).toEqual([]);
  });

  test("search reads what the note shows, not the images it holds", async () => {
    const id = newNote();
    const word = `q${crypto.randomUUID().slice(0, 8)}`;
    await queries.saveNote(db, {
      content: `# Jardin\n\n![Le **potager** ${word}](data:image/png;base64,${word}x)`,
      ...ROOT,
      id,
      version: 0,
    });
    const found = async (query: string) =>
      (await queries.searchNotes(db, query)).map((hit) => hit.id);
    expect(await found(`potager ${word}`)).toEqual([id]);
    expect(await found(`${word}x`)).toEqual([]);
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
