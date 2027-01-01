// The sidebar's tree as the browser shows it: the server's, plus the notes
// saved since it was read (live), plus the changes on their way (ops, shown
// at once with useOptimistic and dropped when the server's new tree arrives).

import {
  type Folder,
  fold,
  type NoteSummary,
  type Place,
  ROOT,
  type Tree,
  UNTITLED,
} from "./notes";

export type Op =
  | { type: "createFolder"; folder: Folder }
  | { type: "renameFolder"; id: string; name: string }
  | { type: "moveFolder"; id: string; parentId: string | null }
  | { type: "deleteFolder"; id: string }
  /** A folder's deletion undone: its folders and notes, as they were. */
  | { type: "restoreFolder"; folders: Folder[]; notes: NoteSummary[] }
  | { type: "moveNote"; id: string; place: Place }
  | { type: "trashNote"; id: string }
  /** A note back from the trash, first, then those inside it. */
  | { type: "restoreNote"; notes: NoteSummary[] };

const collator = new Intl.Collator("fr", {
  numeric: true,
  sensitivity: "base",
});

const byName = (a: Folder, b: Folder) =>
  collator.compare(a.name, b.name) || a.id.localeCompare(b.id);

const byRecent = (a: NoteSummary, b: NoteSummary) =>
  b.updatedAt - a.updatedAt || a.id.localeCompare(b.id);

/** A folder and all the folders inside it, at any depth; or a note's notes. */
export function subtree(
  all: readonly { id: string; parentId: string | null }[],
  id: string,
): Set<string> {
  const ids = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const item of all) {
      if (item.parentId && ids.has(item.parentId) && !ids.has(item.id)) {
        ids.add(item.id);
        grew = true;
      }
    }
  }
  return ids;
}

/** The folders from the root down to this one, itself included. */
export function folderPath(folders: Folder[], id: string | null): Folder[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const path: Folder[] = [];
  for (
    let folder = id ? byId.get(id) : undefined;
    folder && path.length <= folders.length;
    folder = folder.parentId ? byId.get(folder.parentId) : undefined
  ) {
    path.unshift(folder);
  }
  return path;
}

/** One step of the way to a place: a folder, or a note holding the next. */
export interface Step {
  id: string;
  kind: "folder" | "note";
  /** "" for a note without a title. */
  name: string;
}

/** The way from the root to a place: its folders, then its notes. */
export function pathTo(tree: Tree, place: Place): Step[] {
  const byId = new Map(tree.notes.map((note) => [note.id, note]));
  const notes: Step[] = [];
  const seen = new Set<string>();
  let { folderId, parentId } = place;
  while (parentId && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = byId.get(parentId);
    if (!parent) {
      break;
    }
    notes.unshift({ id: parent.id, kind: "note", name: parent.title });
    ({ folderId, parentId } = parent);
  }
  const folders = folderPath(tree.folders, folderId).map(
    (folder): Step => ({ id: folder.id, kind: "folder", name: folder.name }),
  );
  return [...folders, ...notes];
}

/** The way to a place, in words: "Maison / Cuisine". */
export const pathName = (tree: Tree, place: Place): string =>
  pathTo(tree, place)
    .map((step) => step.name || UNTITLED)
    .join(" / ");

/** Notes saved here since the tree was read, as the save answered. */
export type Live = ReadonlyMap<string, NoteSummary>;

/**
 * The tree with the notes saved since: newer titles and dates, and the notes
 * created after it was read. A note it no longer holds, and that was saved
 * before it was read, was deleted meanwhile: it stays out.
 */
export function withLive(tree: Tree, live: Live): Tree {
  if (live.size === 0) {
    return tree;
  }
  const seen = new Set<string>();
  const notes = tree.notes.map((note) => {
    seen.add(note.id);
    const saved = live.get(note.id);
    return saved && saved.updatedAt > note.updatedAt
      ? { ...note, title: saved.title, updatedAt: saved.updatedAt }
      : note;
  });
  for (const saved of live.values()) {
    if (!seen.has(saved.id) && saved.updatedAt > tree.at) {
      notes.push(saved);
    }
  }
  return { ...tree, notes: notes.sort(byRecent) };
}

/** A note and those inside it, at any depth: it comes first. */
export function wholeNote(notes: NoteSummary[], id: string): NoteSummary[] {
  const ids = subtree(notes, id);
  return notes
    .filter((note) => ids.has(note.id))
    .sort((a, b) => Number(b.id === id) - Number(a.id === id));
}

/** A folder and all it holds: its subfolders, their notes, those inside them. */
export function wholeFolder(
  tree: Pick<Tree, "folders" | "notes">,
  id: string,
): { folders: Folder[]; notes: NoteSummary[] } {
  const ids = subtree(tree.folders, id);
  const notes = new Set<NoteSummary>();
  for (const note of tree.notes) {
    if (note.folderId && ids.has(note.folderId)) {
      for (const held of wholeNote(tree.notes, note.id)) {
        notes.add(held);
      }
    }
  }
  return {
    folders: tree.folders.filter((folder) => ids.has(folder.id)),
    notes: tree.notes.filter((note) => notes.has(note)),
  };
}

/** The tree with the changes on their way. */
export function withOps(tree: Tree, ops: readonly Op[]): Tree {
  let { folders, notes, trashCount } = tree;
  // As the trash lists them: a note inside another went with it.
  const lines = (thrown: NoteSummary[]) =>
    thrown.filter((note) => note.parentId === null).length;
  const back = (added: NoteSummary[]) => {
    const here = new Set(notes.map((note) => note.id));
    notes = [...notes, ...added.filter((note) => !here.has(note.id))].sort(
      byRecent,
    );
  };
  for (const op of ops) {
    switch (op.type) {
      case "createFolder":
        folders = [...folders, op.folder];
        break;
      case "renameFolder":
        folders = folders.map((folder) =>
          folder.id === op.id ? { ...folder, name: op.name } : folder,
        );
        break;
      case "moveFolder":
        if (!subtree(folders, op.id).has(op.parentId ?? "")) {
          folders = folders.map((folder) =>
            folder.id === op.id ? { ...folder, parentId: op.parentId } : folder,
          );
        }
        break;
      case "deleteFolder": {
        const gone = wholeFolder({ folders, notes }, op.id);
        folders = folders.filter((folder) => !gone.folders.includes(folder));
        notes = notes.filter((note) => !gone.notes.includes(note));
        trashCount += lines(gone.notes);
        break;
      }
      case "restoreFolder": {
        const here = new Set(folders.map((folder) => folder.id));
        folders = [
          ...folders,
          ...op.folders.filter((folder) => !here.has(folder.id)),
        ];
        back(op.notes);
        trashCount = Math.max(0, trashCount - lines(op.notes));
        break;
      }
      case "moveNote":
        if (!subtree(notes, op.id).has(op.place.parentId ?? "")) {
          notes = notes.map((note) =>
            note.id === op.id ? { ...note, ...op.place } : note,
          );
        }
        break;
      case "trashNote":
        if (notes.some((note) => note.id === op.id)) {
          const thrown = subtree(notes, op.id);
          notes = notes.filter((note) => !thrown.has(note.id));
          trashCount++;
        }
        break;
      case "restoreNote": {
        const [first, ...inside] = op.notes;
        if (first && !notes.some((note) => note.id === first.id)) {
          const gone =
            (first.folderId &&
              !folders.some((folder) => folder.id === first.folderId)) ||
            (first.parentId &&
              !notes.some((note) => note.id === first.parentId));
          back([gone ? { ...first, ...ROOT } : first, ...inside]);
          trashCount = Math.max(0, trashCount - 1);
        }
        break;
      }
    }
  }
  return { ...tree, folders, notes, trashCount };
}

/**
 * What a folder or a note holds, ready to show: its subfolders by name (a
 * note has none), its notes by date.
 */
export interface Content {
  folders: Folder[];
  notes: NoteSummary[];
}

/**
 * The content of every folder, and of every note holding others; the root's
 * under null. A note whose place is not here (gone, or a circle made by two
 * devices at once) shows at the root rather than nowhere.
 */
export function contents(tree: Tree): Map<string | null, Content> {
  const folders = new Set(tree.folders.map((folder) => folder.id));
  const byId = new Map(tree.notes.map((note) => [note.id, note]));
  const map = new Map<string | null, Content>([
    [null, { folders: [], notes: [] }],
  ]);
  const of = (id: string | null) => {
    let content = map.get(id);
    if (!content) {
      content = { folders: [], notes: [] };
      map.set(id, content);
    }
    return content;
  };
  /** Whether going up from this note comes back to it. */
  const inCircle = (note: NoteSummary) => {
    const seen = new Set<string>();
    let up = note.parentId;
    while (up && !seen.has(up)) {
      if (up === note.id) {
        return true;
      }
      seen.add(up);
      up = byId.get(up)?.parentId ?? null;
    }
    return false;
  };
  for (const folder of tree.folders) {
    of(folder.id);
    const { parentId } = folder;
    of(parentId && folders.has(parentId) ? parentId : null).folders.push(
      folder,
    );
  }
  for (const note of tree.notes) {
    const { folderId, parentId } = note;
    if (parentId && byId.has(parentId) && !inCircle(note)) {
      of(parentId).notes.push(note);
    } else {
      of(folderId && folders.has(folderId) ? folderId : null).notes.push(note);
    }
  }
  for (const content of map.values()) {
    content.folders.sort(byName);
    content.notes.sort(byRecent);
  }
  return map;
}

/** How many notes each folder holds, in its subfolders and its notes too. */
export function noteCounts(tree: Tree): Map<string, number> {
  const notes = new Map(tree.notes.map((note) => [note.id, note]));
  const folders = new Map(tree.folders.map((folder) => [folder.id, folder]));
  const counts = new Map<string, number>();
  for (const note of tree.notes) {
    const seen = new Set<string>();
    let { folderId, parentId } = note;
    while (parentId && !seen.has(parentId)) {
      seen.add(parentId);
      ({ folderId, parentId } = notes.get(parentId) ?? ROOT);
    }
    while (folderId && folders.has(folderId) && !seen.has(folderId)) {
      seen.add(folderId);
      counts.set(folderId, (counts.get(folderId) ?? 0) + 1);
      folderId = folders.get(folderId)?.parentId ?? null;
    }
  }
  return counts;
}

/**
 * The notes answering a few words of their title, for a link or a place to
 * move to: the titles starting with them first, then the most recent.
 */
export function findNotes(
  notes: readonly NoteSummary[],
  query: string,
  max: number,
): NoteSummary[] {
  const words = fold(query.trim()).folded.split(/\s+/).filter(Boolean);
  const found = notes
    .map((note) => ({ note, title: fold(note.title).folded }))
    .filter(({ title }) => words.every((word) => title.includes(word)));
  const first = (title: string) => (title.startsWith(words[0] ?? "") ? 0 : 1);
  return found
    .sort((a, b) => first(a.title) - first(b.title) || byRecent(a.note, b.note))
    .slice(0, max)
    .map(({ note }) => note);
}
