import { describe, expect, test } from "bun:test";
import type { Folder, NoteSummary, Tree } from "./notes";
import {
  contents,
  folderPath,
  noteCount,
  subtree,
  withLive,
  withOps,
} from "./workspace";

const folder = (id: string, parentId: string | null, name = id): Folder => ({
  id,
  name,
  parentId,
});

const note = (
  id: string,
  folderId: string | null,
  updatedAt: number,
  title = id,
): NoteSummary => ({ folderId, id, title, updatedAt });

const tree: Tree = {
  at: 100,
  folders: [
    folder("work", null, "Travail"),
    folder("ideas", null, "Idées"),
    folder("client", "work", "Client"),
    folder("deep", "client", "Archives"),
  ],
  notes: [
    note("n1", null, 90),
    note("n2", "work", 80),
    note("n3", "client", 70),
    note("n4", "deep", 60),
  ],
  trashCount: 2,
};

describe("tree helpers", () => {
  test("subtree holds the folder and every folder inside it", () => {
    expect(subtree(tree.folders, "work")).toEqual(
      new Set(["work", "client", "deep"]),
    );
    expect(subtree(tree.folders, "ideas")).toEqual(new Set(["ideas"]));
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

  test("contents sorts folders by name (French) and notes by date", () => {
    const map = contents(tree);
    expect(map.get(null)?.folders.map((f) => f.name)).toEqual([
      "Idées",
      "Travail",
    ]);
    expect(map.get(null)?.notes.map((n) => n.id)).toEqual(["n1"]);
    expect(map.get("client")?.folders.map((f) => f.id)).toEqual(["deep"]);
  });

  test("contents puts a note of an unknown folder at the root", () => {
    const map = contents({ ...tree, notes: [note("x", "gone", 1)] });
    expect(map.get(null)?.notes.map((n) => n.id)).toEqual(["x"]);
  });

  test("noteCount counts subfolders too", () => {
    expect(noteCount(tree, "work")).toBe(3);
    expect(noteCount(tree, "ideas")).toBe(0);
  });
});

describe("withLive", () => {
  test("takes newer titles and dates, and adds notes created after the read", () => {
    const live = new Map([
      ["n4", note("n4", "deep", 120, "Renamed")],
      ["new", note("new", "ideas", 130, "Fresh")],
      ["n1", note("n1", null, 50, "Older")],
    ]);
    const merged = withLive(tree, live);
    expect(merged.notes.map((n) => n.id)).toEqual([
      "new",
      "n4",
      "n1",
      "n2",
      "n3",
    ]);
    expect(merged.notes.find((n) => n.id === "n4")?.title).toBe("Renamed");
    expect(merged.notes.find((n) => n.id === "n1")?.title).toBe("n1");
  });

  test("leaves out a note deleted after it was saved here", () => {
    const live = new Map([["gone", note("gone", null, 99)]]);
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

  test("never moves a folder inside itself", () => {
    const result = withOps(tree, [
      { id: "work", parentId: "deep", type: "moveFolder" },
    ]);
    expect(result.folders.find((f) => f.id === "work")?.parentId).toBeNull();
  });

  test("deleting a folder trashes the notes of its whole subtree", () => {
    const result = withOps(tree, [{ id: "client", type: "deleteFolder" }]);
    expect(result.folders.map((f) => f.id)).toEqual(["work", "ideas"]);
    expect(result.notes.map((n) => n.id)).toEqual(["n1", "n2"]);
    expect(result.trashCount).toBe(4);
  });

  test("moves, trashes and restores notes", () => {
    const moved = withOps(tree, [
      { folderId: "ideas", id: "n1", type: "moveNote" },
    ]);
    expect(moved.notes.find((n) => n.id === "n1")?.folderId).toBe("ideas");
    const trashed = withOps(tree, [{ id: "n2", type: "trashNote" }]);
    expect(trashed.notes.some((n) => n.id === "n2")).toBe(false);
    expect(trashed.trashCount).toBe(3);
    const restored = withOps(tree, [
      { note: note("back", "gone", 95), type: "restoreNote" },
    ]);
    expect(restored.notes[0]).toEqual(note("back", null, 95));
    expect(restored.trashCount).toBe(1);
  });
});
