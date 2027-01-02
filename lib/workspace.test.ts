import { describe, expect, test } from "bun:test";
import {
  type Folder,
  type NoteSummary,
  type Place,
  ROOT,
  type Tree,
} from "./notes";
import {
  contents,
  findNotes,
  folderPath,
  noteCounts,
  pathName,
  pathTo,
  subtree,
  withLive,
  withOps,
} from "./workspace";

const folder = (id: string, parentId: string | null, name = id): Folder => ({
  id,
  name,
  parentId,
});

const inFolder = (folderId: string): Place => ({ folderId, parentId: null });
const inNote = (parentId: string): Place => ({ folderId: null, parentId });

const note = (
  id: string,
  place: Place,
  updatedAt: number,
  title = id,
): NoteSummary => ({ ...place, id, title, updatedAt });

const tree: Tree = {
  at: 100,
  folders: [
    folder("work", null, "Travail"),
    folder("ideas", null, "Idées"),
    folder("client", "work", "Client"),
    folder("deep", "client", "Archives"),
  ],
  notes: [
    note("n1", ROOT, 90),
    note("n2", inFolder("work"), 80),
    note("n3", inFolder("client"), 70),
    note("n4", inFolder("deep"), 60),
    note("n5", inNote("n3"), 50, "Compte rendu"),
    note("n6", inNote("n5"), 40),
  ],
  trashCount: 2,
};

const ids = (notes: NoteSummary[] | undefined) => notes?.map(({ id }) => id);

describe("tree helpers", () => {
  test("subtree holds the folder and every folder inside it, or a note's", () => {
    expect(subtree(tree.folders, "work")).toEqual(
      new Set(["work", "client", "deep"]),
    );
    expect(subtree(tree.folders, "ideas")).toEqual(new Set(["ideas"]));
    expect(subtree(tree.notes, "n3")).toEqual(new Set(["n3", "n5", "n6"]));
    // Whatever their order: the one inside may come before the one it is in.
    expect(subtree(tree.notes.toReversed(), "n3")).toEqual(
      new Set(["n3", "n5", "n6"]),
    );
  });

  test("folderPath goes from the root down", () => {
    expect(folderPath(tree.folders, "deep").map((f) => f.id)).toEqual([
      "work",
      "client",
      "deep",
    ]);
    expect(folderPath(tree.folders, null)).toEqual([]);
  });

  test("folderPath ends even on a cycle", () => {
    const cycle = [folder("a", "b"), folder("b", "a")];
    expect(folderPath(cycle, "a").length).toBeLessThanOrEqual(3);
  });

  test("pathTo goes through the folders, then the notes", () => {
    expect(
      pathTo(tree, inNote("n5")).map(({ id, kind }) => [kind, id]),
    ).toEqual([
      ["folder", "work"],
      ["folder", "client"],
      ["note", "n3"],
      ["note", "n5"],
    ]);
    expect(pathName(tree, inNote("n5"))).toBe(
      "Travail / Client / n3 / Compte rendu",
    );
    expect(pathTo(tree, ROOT)).toEqual([]);
  });

  test("pathTo ends even on a circle of notes", () => {
    const notes = [note("a", inNote("b"), 1), note("b", inNote("a"), 2)];
    expect(pathTo({ ...tree, notes }, inNote("a"))).toHaveLength(2);
  });

  test("contents sorts folders by name, as in French", () => {
    const names = ["zèbre", "Écoles", "Note 10", "abri", "Eau", "Note 2"];
    const folders = names.map((name) => folder(name, null));
    const sorted = contents({ ...tree, folders }).get(null)?.folders;
    expect(sorted?.map(({ name }) => name)).toEqual([
      "abri",
      "Eau",
      "Écoles",
      "Note 2",
      "Note 10",
      "zèbre",
    ]);
  });

  test("contents gives each place its folders, and its notes by date", () => {
    const map = contents(tree);
    expect(ids(map.get(null)?.notes)).toEqual(["n1"]);
    expect(map.get("client")?.folders.map((f) => f.id)).toEqual(["deep"]);
    expect(ids(map.get("client")?.notes)).toEqual(["n3"]);
    expect(ids(map.get("n3")?.notes)).toEqual(["n5"]);
    expect(map.get("n6")).toBeUndefined();
  });

  test("contents puts at the root a note whose place is unknown", () => {
    const map = contents({
      ...tree,
      notes: [note("x", inFolder("gone"), 1), note("y", inNote("gone"), 2)],
    });
    expect(ids(map.get(null)?.notes)).toEqual(["y", "x"]);
  });

  test("contents loses no note in a circle", () => {
    const map = contents({
      ...tree,
      notes: [
        note("a", inNote("b"), 1),
        note("b", inNote("a"), 2),
        note("c", inNote("a"), 3),
      ],
    });
    expect(ids(map.get(null)?.notes)).toEqual(["b", "a"]);
    expect(ids(map.get("a")?.notes)).toEqual(["c"]);
  });

  test("noteCounts counts subfolders, and the notes inside notes", () => {
    const counts = noteCounts(tree);
    expect(counts.get("work")).toBe(5);
    expect(counts.get("client")).toBe(4);
    expect(counts.get("deep")).toBe(1);
    expect(counts.get("ideas")).toBeUndefined();
  });

  test("findNotes puts first the titles starting with the words", () => {
    const notes = [
      note("a", ROOT, 3, "Idées de recettes"),
      note("b", ROOT, 1, "Recettes d'été"),
      note("c", ROOT, 2, "Recettes de pain"),
      note("d", ROOT, 4, "Courses"),
    ];
    expect(ids(findNotes(notes, "recet", 8))).toEqual(["c", "b", "a"]);
    expect(ids(findNotes(notes, "RECETTES ete", 8))).toEqual(["b"]);
    expect(ids(findNotes(notes, "", 2))).toEqual(["d", "a"]);
    expect(findNotes(notes, "zzz", 8)).toEqual([]);
  });
});

describe("withLive", () => {
  test("takes newer titles and dates, and adds notes created after the read", () => {
    const live = new Map([
      ["n4", note("n4", inFolder("deep"), 120, "Renamed")],
      ["new", note("new", inFolder("ideas"), 130, "Fresh")],
      ["n1", note("n1", ROOT, 50, "Older")],
    ]);
    const merged = withLive(tree, live);
    expect(ids(merged.notes)).toEqual([
      "new",
      "n4",
      "n1",
      "n2",
      "n3",
      "n5",
      "n6",
    ]);
    expect(merged.notes.find((n) => n.id === "n4")?.title).toBe("Renamed");
    expect(merged.notes.find((n) => n.id === "n1")?.title).toBe("n1");
  });

  test("leaves out a note deleted after it was saved here", () => {
    const live = new Map([["gone", note("gone", ROOT, 99)]]);
    expect(withLive(tree, live).notes.some((n) => n.id === "gone")).toBe(false);
  });
});

describe("withOps", () => {
  test("creates, renames and moves folders", () => {
    const result = withOps(tree, [
      { folder: folder("new", "ideas", "Nouveau"), type: "createFolder" },
      { id: "new", name: "Renommé", type: "renameFolder" },
      { id: "client", parentId: null, type: "moveFolder" },
    ]);
    expect(result.folders.find((f) => f.id === "new")?.name).toBe("Renommé");
    expect(result.folders.find((f) => f.id === "client")?.parentId).toBeNull();
  });

  test("never moves a folder or a note inside itself", () => {
    const result = withOps(tree, [
      { id: "work", parentId: "deep", type: "moveFolder" },
      { id: "n3", place: inNote("n6"), type: "moveNote" },
    ]);
    expect(result.folders.find((f) => f.id === "work")?.parentId).toBeNull();
    expect(result.notes.find((n) => n.id === "n3")?.folderId).toBe("client");
  });

  test("deletes a folder with everything in it, and puts it back", () => {
    const result = withOps(tree, [{ id: "client", type: "deleteFolder" }]);
    expect(result.folders.map((f) => f.id)).toEqual(["work", "ideas"]);
    expect(ids(result.notes)).toEqual(["n1", "n2"]);
    // As the trash lists them: the notes inside n3 go with it.
    expect(result.trashCount).toBe(4);
    const back = withOps(result, [
      {
        folders: tree.folders.filter(
          ({ id }) => id === "client" || id === "deep",
        ),
        notes: tree.notes.slice(2),
        type: "restoreFolder",
      },
    ]);
    expect(back.folders).toHaveLength(4);
    expect(back.notes).toEqual(tree.notes);
    expect(back.trashCount).toBe(tree.trashCount);
  });

  test("moves, trashes and restores notes", () => {
    const moved = withOps(tree, [
      { id: "n1", place: inNote("n2"), type: "moveNote" },
    ]);
    expect(moved.notes.find((n) => n.id === "n1")?.parentId).toBe("n2");
    const trashed = withOps(tree, [{ id: "n3", type: "trashNote" }]);
    expect(ids(trashed.notes)).toEqual(["n1", "n2", "n4"]);
    expect(trashed.trashCount).toBe(3);
    const back = withOps(trashed, [
      {
        notes: tree.notes.filter(({ id }) => ["n3", "n5", "n6"].includes(id)),
        type: "restoreNote",
      },
    ]);
    expect(back.notes).toEqual(tree.notes);
    expect(back.trashCount).toBe(2);
  });

  test("a note back without its place goes to the root", () => {
    for (const place of [inFolder("gone"), inNote("gone")]) {
      const restored = withOps(tree, [
        { notes: [note("back", place, 95)], type: "restoreNote" },
      ]);
      expect(restored.notes[0]).toEqual(note("back", ROOT, 95));
      expect(restored.trashCount).toBe(1);
    }
  });
});
