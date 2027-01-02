// The SQL of the notes, as the app runs it, on an empty database of its own
// (tests/database.ts): `docker compose up -d && bun run test:db`, which fails
// without that server. `bun run test`, which asks for none, goes without.

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  spyOn,
  test,
} from "bun:test";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { Client, neon } from "@neondatabase/serverless";
import { temporaryDatabase } from "../tests/database";
import { CONTENT_MAX, type Place, ROOT } from "./notes";
import * as queries from "./queries";

const NAME = process.env.TEST_DATABASE;

describe.skipIf(!NAME)("on a database", () => {
  let base: Awaited<ReturnType<typeof temporaryDatabase>>;
  let db: queries.Db;
  let sql: queries.Sql;

  beforeAll(async () => {
    base = await temporaryDatabase(NAME ?? "");
    sql = neon(base.env.DATABASE_URL);
    db = { keys: { current: randomBytes(32) }, sql };
  });
  afterAll(() => base?.drop());

  /** Each test starts from nothing: what it finds, it wrote. */
  beforeEach(async () => {
    await sql.transaction([
      sql`truncate notes, folders, sessions, login_failures`,
      sql`update totp_state set last_step = 0`,
    ]);
  });

  const inFolder = (folderId: string): Place => ({ folderId, parentId: null });
  const inside = (parentId: string): Place => ({ folderId: null, parentId });

  /** A new note; its id. */
  const write = async (content: string, where: Place = ROOT) => {
    const id = crypto.randomUUID();
    const note = { ...where, content, id, version: 0 };
    expect(await queries.saveNote(db, note)).toMatchObject({ status: "saved" });
    return id;
  };
  /** One already there, saved from a version of it. */
  const save = (id: string, content: string, version: number) =>
    queries.saveNote(db, { ...ROOT, content, id, version });
  /** A new folder; its id. */
  const makeFolder = async (name: string, parentId: string | null = null) => {
    const id = crypto.randomUUID();
    await queries.createFolder(db, { id, name, parentId });
    return id;
  };

  const shown = async () => (await queries.workspaceTree(db)).notes;
  const shownIds = async () => (await shown()).map(({ id }) => id).toSorted();
  const foldersShown = async () => (await queries.workspaceTree(db)).folders;
  const trashed = async () =>
    (await queries.trashedNotes(db)).map(({ id }) => id).toSorted();
  const ids = (...some: string[]) => some.toSorted();

  /** What is logged meanwhile, kept out of the results of the tests. */
  const quietly = async (run: () => Promise<unknown>) => {
    const said = spyOn(console, "error").mockImplementation(() => {});
    try {
      await run();
      return said.mock.calls.flat().join("\n");
    } finally {
      said.mockRestore();
    }
  };

  describe("what is private", () => {
    test("is held sealed, never in clear", async () => {
      const text = "# Carnet secret\n\nUne phrase à ne jamais lire en clair.";
      const folder = await makeFolder("Privé");
      const id = await write(text, inFolder(folder));
      const [note] = await sql`select title, content from notes`;
      const [row] = await sql`select name from folders`;
      for (const value of [note.title, note.content, row.name] as string[]) {
        expect(value).toStartWith("v1.");
        expect(value).not.toMatch(/Carnet|jamais|Privé/);
      }
      expect(await queries.noteById(db, id)).toMatchObject({
        content: text,
        title: "Carnet secret",
      });
      expect(await foldersShown()).toEqual([
        { id: folder, name: "Privé", parentId: null },
      ]);
    });

    test("is refused in clear by the database itself", async () => {
      const inClear = async () =>
        sql`insert into notes (id, title, content)
          values (${crypto.randomUUID()}, 'clear', 'clear')`;
      await expect(inClear()).rejects.toThrow("_sealed");
    });

    test("does not open in another place, and keeps the others from nothing", async () => {
      const [a, b] = [await write("secret de a"), await write("secret de b")];
      const [inA, inB] = [await makeFolder("Un"), await makeFolder("Deux")];
      await sql`update notes set content = (select content from notes where id = ${a}),
        title = (select title from notes where id = ${a}) where id = ${b}`;
      await sql`update folders set name = (select name from folders where id = ${inA}) where id = ${inB}`;
      const logged = await quietly(async () => {
        await expect(queries.noteById(db, b)).rejects.toThrow();
        const titles = (await shown()).map(({ id, title }) => [id, title]);
        expect(Object.fromEntries(titles)).toEqual({
          [a]: "secret de a",
          [b]: "⚠︎ Note illisible",
        });
        expect((await foldersShown()).map(({ name }) => name)).toContain("Un");
        const hits = await queries.searchNotes(db, "secret");
        expect(hits.map(({ id }) => id)).toEqual([a]);
      });
      // What is logged says where, not what.
      expect(logged).toContain(b);
      expect(logged).not.toMatch(/secret|v1\./);
    });
  });

  describe("the key", () => {
    test("is replaced: all is sealed again with the new one alone", async () => {
      const folder = await makeFolder("Avant");
      const id = await write("écrite avant", inFolder(folder));
      const key = randomBytes(32);
      const env = {
        ...base.env,
        NOTES_KEY: key.toString("base64"),
        NOTES_KEY_PREVIOUS: db.keys.current.toString("base64"),
      };
      // Twice, as it is to be run: the second one finds nothing to do.
      for (const said of ["Sealed 2 rows.", "Everything was already sealed."]) {
        const script = ["scripts/seal-notes.ts"];
        expect(`${execFileSync("bun", script, { env })}`.trim()).toBe(said);
      }
      const renewed = { keys: { current: key }, sql };
      const held = { content: "écrite avant", title: "écrite avant" };
      expect(await queries.noteById(renewed, id)).toMatchObject(held);
      const { folders } = await queries.workspaceTree(renewed);
      expect(folders).toMatchObject([{ name: "Avant" }]);
      await quietly(() =>
        expect(queries.noteById(db, id)).rejects.toThrow("does not open"),
      );
    });
  });

  describe("a save", () => {
    test("creates a note, goes on from its version, and tells of a conflict", async () => {
      const id = await write("# Première\n\nCorps");
      expect(await save(id, "# Première\n\nCorps repris", 1)).toMatchObject({
        status: "saved",
        title: "Première",
        version: 2,
      });
      // From an older version, or as if it were new: nothing is written.
      for (const version of [1, 0]) {
        expect(await save(id, "venu d'ailleurs", version)).toMatchObject({
          content: "# Première\n\nCorps repris",
          status: "conflict",
          version: 2,
        });
      }
      expect(await save(crypto.randomUUID(), "x", 3)).toEqual({
        status: "missing",
      });
    });

    test("of two at the same moment, one is kept and the other told", async () => {
      const id = await write("départ");
      for (let version = 1; version <= 5; version++) {
        const both = await Promise.all([
          save(id, `un ${version}`, version),
          save(id, `deux ${version}`, version),
        ]);
        const statuses = both.map(({ status }) => status).toSorted();
        expect(statuses).toEqual(["conflict", "saved"]);
        // Asked again, the database says what it holds (see lib/saver.ts).
        const kept = both[0].status === "saved" ? "un" : "deux";
        expect(await save(id, "encore", version)).toMatchObject({
          content: `${kept} ${version}`,
          status: "conflict",
          version: version + 1,
        });
      }
    });

    test("takes the longest note there may be", async () => {
      const text = "é€🍞".repeat(CONTENT_MAX / 4);
      expect(text).toHaveLength(CONTENT_MAX);
      const id = await write(text);
      expect((await queries.noteById(db, id))?.content).toBe(text);
    });

    test("puts a new note where it was asked, or at the root if that is gone", async () => {
      const gone = crypto.randomUUID();
      const thrown = await write("jetée");
      await queries.trashNote(db, thrown);
      for (const where of [inFolder(gone), inside(gone), inside(thrown)]) {
        const id = await write("orpheline", where);
        expect(await queries.noteById(db, id)).toMatchObject(ROOT);
      }
    });
  });

  describe("places", () => {
    test("folders nest, move, and never go into themselves", async () => {
      const top = await makeFolder("Travail");
      const inner = await makeFolder("Client", top);
      const lost = await makeFolder("Orphelin", crypto.randomUUID());
      const parentOf = async (id: string) =>
        (await foldersShown()).find((folder) => folder.id === id)?.parentId;
      expect(await parentOf(inner)).toBe(top);
      expect(await parentOf(lost)).toBeNull();
      await expect(queries.moveFolder(db, top, inner)).rejects.toThrow(
        "itself",
      );
      await expect(queries.moveFolder(db, top, top)).rejects.toThrow("itself");
      await queries.moveFolder(db, inner, lost);
      expect(await parentOf(inner)).toBe(lost);
      await queries.moveFolder(db, inner, null);
      expect(await parentOf(inner)).toBeNull();
      await queries.renameFolder(db, inner, "Cliente");
      const named = (await foldersShown()).find(({ id }) => id === inner);
      expect(named?.name).toBe("Cliente");
    });

    test("a note holds others, never itself, and is in one place", async () => {
      const folder = await makeFolder("Maison");
      const top = await write("haut", inFolder(folder));
      const middle = await write("milieu", inside(top));
      const leaf = await write("bas", inside(middle));
      const placeOf = async (id: string) => {
        const { folderId, parentId } = (await queries.noteById(db, id)) ?? {};
        return { folderId, parentId };
      };
      expect(await placeOf(middle)).toEqual(inside(top));
      await expect(queries.moveNote(db, top, inside(leaf))).rejects.toThrow();
      await expect(queries.moveNote(db, top, inside(top))).rejects.toThrow();
      const inTwoPlaces = async () =>
        sql`update notes set folder_id = ${folder} where id = ${leaf}`;
      await expect(inTwoPlaces()).rejects.toThrow("notes_one_place");
      // Out of the note, into the folder; then out of everything.
      await queries.moveNote(db, leaf, inFolder(folder));
      expect(await placeOf(leaf)).toEqual(inFolder(folder));
      await queries.moveNote(db, leaf, ROOT);
      expect(await placeOf(leaf)).toEqual(ROOT);
      // Into a note that is not there: at the root, not lost.
      await queries.moveNote(db, leaf, inFolder(folder));
      await queries.moveNote(db, leaf, inside(crypto.randomUUID()));
      expect(await placeOf(leaf)).toEqual(ROOT);
      // In the trash, it stays where it was.
      await queries.trashNote(db, leaf);
      await queries.moveNote(db, leaf, inFolder(folder));
      expect(await placeOf(leaf)).toEqual(ROOT);
    });
  });

  describe("the trash", () => {
    /** As if it had been thrown that long ago. */
    const thrownFor = (id: string, time: string) =>
      sql`update notes set deleted_at = now() - ${time}::interval where id = ${id}`;

    test("refuses what is typed in a note, until it is back", async () => {
      const id = await write("à jeter");
      await queries.trashNote(db, id);
      expect(await save(id, "repris", 1)).toEqual({ status: "trashed" });
      expect(await shownIds()).toEqual([]);
      expect(await queries.trashedNotes(db)).toMatchObject([
        { id, inside: 0, title: "à jeter" },
      ]);
      await queries.restoreNote(db, id);
      expect(await trashed()).toEqual([]);
      expect(await save(id, "repris", 1)).toMatchObject({ status: "saved" });
    });

    test("keeps a note 30 days, whatever goes there after it", async () => {
      const [kept, old] = [await write("gardée"), await write("oubliée")];
      await queries.trashNote(db, kept);
      await queries.trashNote(db, old);
      await thrownFor(kept, "29 days 23 hours");
      await thrownFor(old, "30 days 1 hour");
      // Past its time, no longer shown nor counted, before it is erased.
      expect(await trashed()).toEqual([kept]);
      expect((await queries.workspaceTree(db)).trashCount).toBe(1);
      await queries.deleteFolder(db, await makeFolder("Vide"));
      expect(await queries.noteById(db, old)).toBeNull();
      expect(await trashed()).toEqual([kept]);
      await thrownFor(kept, "30 days 1 hour");
      await queries.trashNote(db, await write("une autre"));
      expect(await queries.noteById(db, kept)).toBeNull();
    });

    test("takes what a note holds with it, and gives it back", async () => {
      const top = await write("haut");
      const middle = await write("milieu", inside(top));
      const leaf = await write("bas", inside(middle));
      const apart = await write("à part", inside(top));
      // Thrown alone, before the others.
      await queries.trashNote(db, apart);
      await queries.trashNote(db, top);
      const held = (await queries.trashedNotes(db)).map(({ id, inside }) => [
        id,
        inside,
      ]);
      // Two lines, two in the count.
      expect(Object.fromEntries(held)).toEqual({ [apart]: 0, [top]: 2 });
      expect((await queries.workspaceTree(db)).trashCount).toBe(2);
      await queries.restoreNote(db, top);
      expect(await shownIds()).toEqual(ids(top, middle, leaf));
      expect(await queries.noteById(db, leaf)).toMatchObject(inside(middle));
      await queries.restoreNote(db, apart);
      expect(await queries.noteById(db, apart)).toMatchObject(inside(top));
    });

    test("gives a note back at the root, without the one that held it", async () => {
      const top = await write("haut");
      const leaf = await write("bas", inside(top));
      await queries.trashNote(db, leaf);
      await queries.trashNote(db, top);
      await queries.restoreNote(db, leaf);
      expect(await queries.noteById(db, leaf)).toMatchObject(ROOT);
      // Nor does erasing that one take it away.
      await queries.eraseNotes(db, await queries.deleteForever(db, top));
      expect(await queries.noteById(db, top)).toBeNull();
      expect(await shownIds()).toEqual([leaf]);
    });

    test("deletes for good what can still be taken back, as it was", async () => {
      const top = await write("haut");
      const leaf = await write("bas", inside(top));
      await queries.trashNote(db, top);
      const before = await queries.trashedNotes(db);
      const gone = await queries.deleteForever(db, top);
      expect(ids(...gone)).toEqual(ids(top, leaf));
      // Sent again, its answer lost on the way: the same one.
      expect(ids(...(await queries.deleteForever(db, top)))).toEqual(
        ids(...gone),
      );
      expect(await trashed()).toEqual([]);
      // Undone twice (a second click), nothing moves.
      for (const _ of ["once", "twice"]) {
        await queries.undoDelete(db, gone);
        expect(await queries.trashedNotes(db)).toEqual(before);
      }
    });

    test("erases one deletion, and leaves another to be undone", async () => {
      const [first, second] = [await write("un"), await write("deux")];
      await queries.trashNote(db, first);
      await queries.trashNote(db, second);
      const gone = await queries.deleteForever(db, first);
      const kept = await queries.deleteForever(db, second);
      await queries.eraseNotes(db, gone);
      await queries.undoDelete(db, kept);
      expect(await queries.noteById(db, first)).toBeNull();
      expect(await trashed()).toEqual([second]);
      // That one is only erased once its 30 days have passed.
      await queries.eraseNotes(db, [second]);
      expect(await trashed()).toEqual([second]);
    });

    test("is emptied of all it holds, and of nothing else", async () => {
      const [kept, one] = [await write("gardée"), await write("une")];
      const holder = await write("une autre");
      const held = await write("dedans", inside(holder));
      await queries.trashNote(db, one);
      await queries.trashNote(db, holder);
      const gone = await queries.deleteForever(db, null);
      expect(ids(...gone)).toEqual(ids(one, holder, held));
      expect(await trashed()).toEqual([]);
      expect((await queries.workspaceTree(db)).trashCount).toBe(0);
      await queries.undoDelete(db, gone);
      expect(await trashed()).toEqual(ids(one, holder));
      await queries.eraseNotes(db, await queries.deleteForever(db, null));
      const left = await sql`select id from notes`;
      expect(left).toEqual([{ id: kept }]);
    });

    test("holds the notes of a deleted folder, which comes back with them", async () => {
      const top = await makeFolder("Maison");
      const inner = await makeFolder("Cuisine", top);
      const beside = await makeFolder("Ailleurs");
      const direct = await write("directe", inFolder(top));
      const nested = await write("dedans", inside(direct));
      const deep = await write("plus bas", inFolder(inner));
      const kept = await write("à côté", inFolder(beside));
      const before = await queries.workspaceTree(db);
      const deleted = await queries.deleteFolder(db, top);
      expect(await foldersShown()).toMatchObject([{ id: beside }]);
      expect(await shownIds()).toEqual([kept]);
      expect(await trashed()).toEqual(ids(deep, direct));
      expect(await queries.noteById(db, deep)).toMatchObject(ROOT);
      // As they were in the database, whatever the window that asks knew. The
      // inner folder first: the order does not matter.
      const names = deleted.folders.map(({ name }) => name).toSorted();
      expect(names).toEqual(["Cuisine", "Maison"]);
      await queries.restoreFolder(db, {
        ...deleted,
        folders: deleted.folders.toSorted((a) => (a.id === inner ? -1 : 1)),
      });
      const after = await queries.workspaceTree(db);
      expect(after.notes).toEqual(before.notes);
      expect(new Set(after.folders)).toEqual(new Set(before.folders));
      expect(await queries.noteById(db, nested)).toMatchObject(inside(direct));
    });
  });

  describe("the search", () => {
    const found = async (query: string) =>
      (await queries.searchNotes(db, query)).map(({ id }) => id);

    test("leaves accents and case aside, and the trash", async () => {
      const id = await write("# Vacances\n\nCet été, un zèbre au zoo.");
      const thrown = await write("un zèbre de trop");
      await queries.trashNote(db, thrown);
      expect(await queries.searchNotes(db, "ZEBRE")).toMatchObject([
        { id, snippet: "Vacances Cet été, un zèbre au zoo." },
      ]);
      expect(await found("   ")).toEqual([]);
    });

    test("puts titles first, then what changed last", async () => {
      const inTitle = await write("# Pain de campagne");
      const first = await write("# Liste\n\ndu pain");
      const last = await write("# Autre liste\n\nencore du pain");
      expect(await found("pain")).toEqual([inTitle, last, first]);
    });

    test("reads what a note shows, not the images it holds", async () => {
      const id = await write(
        "# Jardin\n\n![Le **potager** en mai](data:image/png;base64,cachex)",
      );
      expect(await found("potager en mai")).toEqual([id]);
      expect(await found("cache")).toEqual([]);
    });
  });

  describe("a session", () => {
    const open = async (device = "Safari sur iPhone") => {
      const id = randomBytes(32).toString("hex");
      await queries.createSession(db, { device, id });
      return id;
    };
    const isOpen = (id: string) => queries.touchSession(db, id);
    const age = (id: string, created: string, seen = created) =>
      sql`update sessions set
        created_at = now() - ${created}::interval,
        last_seen_at = now() - ${seen}::interval,
        expires_at = now() - ${seen}::interval + interval '30 days'
        where id = ${id}`;
    /** In days from now, its end. */
    const endOf = async (id: string) => {
      const [row] = await sql`
        select extract(epoch from expires_at - now())::float / 86400 as days
        from sessions where id = ${id}`;
      return row.days as number;
    };

    test("opens, is listed, and ends", async () => {
      const mine = await open();
      const other = await open("Chrome sur Mac");
      expect(await isOpen(mine)).toBe(true);
      expect(await isOpen(randomBytes(32).toString("hex"))).toBe(false);
      const listed = await queries.openSessions(db);
      expect(new Set(listed.map(({ device, id }) => [device, id]))).toEqual(
        new Set([
          ["Safari sur iPhone", mine],
          ["Chrome sur Mac", other],
        ]),
      );
      await queries.endSession(db, other);
      expect(await isOpen(other)).toBe(false);
      expect(await isOpen(mine)).toBe(true);
    });

    test("lasts 30 days from its last use", async () => {
      const [used, left] = [await open(), await open()];
      expect(await endOf(used)).toBeCloseTo(30, 2);
      await age(used, "29 days");
      await age(left, "31 days");
      expect(await isOpen(left)).toBe(false);
      expect(await isOpen(used)).toBe(true);
      expect(await endOf(used)).toBeCloseTo(30, 2);
      expect((await queries.openSessions(db)).map(({ id }) => id)).toEqual([
        used,
      ]);
    });

    test("never outlives 90 days, however much it is used", async () => {
      const id = await open();
      await age(id, "80 days", "2 hours");
      expect(await isOpen(id)).toBe(true);
      expect(await endOf(id)).toBeCloseTo(10, 2);
      await age(id, "91 days", "2 hours");
      expect(await isOpen(id)).toBe(false);
      expect(await queries.openSessions(db)).toEqual([]);
    });

    test("is written down once an hour at most", async () => {
      const id = await open();
      const seen = async () => (await queries.openSessions(db))[0].lastSeenAt;
      await age(id, "1 day", "59 minutes");
      const before = await seen();
      await isOpen(id);
      expect(await seen()).toBe(before);
      await age(id, "1 day", "61 minutes");
      await isOpen(id);
      expect(await seen()).toBeGreaterThan(before);
    });

    test("ends all the others, and forgets those long over", async () => {
      const [mine, lost, old] = [await open(), await open(), await open()];
      await queries.endOtherSessions(db, mine);
      expect(await isOpen(lost)).toBe(false);
      expect(await isOpen(mine)).toBe(true);
      const over = await open();
      await age(over, "32 days");
      await queries.endSession(db, old);
      expect(await sql`select id from sessions`).toEqual([{ id: mine }]);
    });
  });

  describe("a login", () => {
    const attempt = async (address = "ici") => {
      const id = crypto.randomUUID();
      const allowed = await queries.startLoginAttempt(db, { address, id });
      return { allowed, id };
    };
    /** As many failures, from as many addresses, that long ago. */
    const failed = (count: number, time: string, passwordRight = false) =>
      sql`insert into login_failures (address, at, password_right)
        select 'ailleurs ' || n, now() - ${time}::interval, ${passwordRight}
        from generate_series(1, ${count}::int) n`;

    test("takes a code once, and none older", async () => {
      expect(await queries.takeTotpStep(db, 7)).toBe(true);
      expect(await queries.takeTotpStep(db, 7)).toBe(false);
      expect(await queries.takeTotpStep(db, 6)).toBe(false);
      expect(await queries.takeTotpStep(db, 8)).toBe(true);
    });

    test("counts as a failure until it succeeds", async () => {
      const { allowed, id } = await attempt();
      expect(allowed).toBe(true);
      const failures = () => queries.recentLoginFailures(db);
      expect(await failures()).toEqual({ all: 1, passwordRight: 0 });
      await queries.passwordWasRight(db, id);
      expect(await failures()).toEqual({ all: 1, passwordRight: 1 });
      await queries.endLoginAttempt(db, id);
      expect(await failures()).toEqual({ all: 0, passwordRight: 0 });
    });

    test("is let through 10 times in 15 minutes from one address", async () => {
      await sql`insert into login_failures (address, at)
        select 'ici', now() - interval '14 minutes' from generate_series(1, 10)`;
      expect((await attempt()).allowed).toBe(false);
      expect((await attempt("là")).allowed).toBe(true);
      // Refused, it does not count: waiting is enough.
      await sql`update login_failures set at = at - interval '2 minutes'`;
      expect((await attempt()).allowed).toBe(true);
    });

    test("is let through 50 times in 15 minutes from everywhere", async () => {
      await failed(49, "14 minutes");
      expect((await attempt()).allowed).toBe(true);
      expect((await attempt("là")).allowed).toBe(false);
      await sql`update login_failures set at = at - interval '2 minutes'`;
      expect((await attempt("là")).allowed).toBe(true);
    });

    test("waits for a day once the password is known", async () => {
      await failed(9, "23 hours", true);
      const [last, next] = [await attempt("un"), await attempt("deux")];
      // The tenth code is still checked, not the eleventh.
      expect(await queries.passwordWasRight(db, last.id)).toBe(true);
      expect(await queries.passwordWasRight(db, next.id)).toBe(false);
      expect((await attempt("trois")).allowed).toBe(false);
      await sql`update login_failures set at = at - interval '2 hours'`;
      expect((await attempt("trois")).allowed).toBe(true);
      // And what is a day old is forgotten.
      expect(await queries.recentLoginFailures(db)).toMatchObject({ all: 3 });
      const [{ kept }] =
        await sql`select count(*)::int as kept from login_failures`;
      expect(kept).toBe(3);
    });

    test("waits for its turn: sent together, none slips under the limit", async () => {
      // Another one is being counted, for as long as this holds the lock.
      const other = new Client(base.env.DATABASE_URL);
      await other.connect();
      await other.query("begin");
      await other.query("select pg_advisory_xact_lock(1)");
      const answers = Promise.all(Array.from({ length: 25 }, () => attempt()));
      const waiting = async () => {
        const [row] = await sql`
          select count(*)::int as count from pg_locks
          where locktype = 'advisory' and not granted`;
        return row.count as number;
      };
      let seen = 0;
      for (let i = 0; i < 100 && seen < 2; i++) {
        seen = await waiting();
      }
      expect(seen).toBeGreaterThanOrEqual(2);
      await other.query("commit");
      await other.end();
      const allowed = (await answers).filter((answer) => answer.allowed);
      expect(allowed).toHaveLength(10);
    });
  });
});
