// The sidebar's tree as the browser shows it: the server's, plus the notes
// saved since it was read (live), plus the changes on their way (ops, shown
// at once with useOptimistic and dropped when the server's new tree arrives).

import type { Folder, NoteSummary, Tree } from "./notes";

export type Op =
  | { type: "createFolder"; folder: Folder }
  | { type: "renameFolder"; id: string; name: string }
  | { type: "moveFolder"; id: string; parentId: string | null }
  | { type: "deleteFolder"; id: string }
  | { type: "moveNote"; id: string; folderId: string | null }
  | { type: "trashNote"; id: string }
  | { type: "restoreNote"; note: NoteSummary };

const collator = new Intl.Collator("fr", {
  numeric: true,
  sensitivity: "base",
});

const byName = (a: Folder, b: Folder) =>
  collator.compare(a.name, b.name) || a.id.localeCompare(b.id);

const byRecent = (a: NoteSummary, b: NoteSummary) =>
  b.updatedAt - a.updatedAt || a.id.localeCompare(b.id);

/** The folder and all the folders inside it, at any depth. */
export function subtree(folders: Folder[], id: string): Set<string> {
  const ids = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const folder of folders) {
      if (folder.parentId && ids.has(folder.parentId) && !ids.has(folder.id)) {
        ids.add(folder.id);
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

/** The tree with the changes on their way. */
export function withOps(tree: Tree, ops: readonly Op[]): Tree {
  let { folders, notes, trashCount } = tree;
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
        const gone = subtree(folders, op.id);
        const trashed = notes.filter(
          (note) => note.folderId && gone.has(note.folderId),
        ).length;
        folders = folders.filter((folder) => !gone.has(folder.id));
        notes = notes.filter(
          (note) => !(note.folderId && gone.has(note.folderId)),
        );
        trashCount += trashed;
        break;
      }
      case "moveNote":
        notes = notes.map((note) =>
          note.id === op.id ? { ...note, folderId: op.folderId } : note,
        );
        break;
      case "trashNote":
        if (notes.some((note) => note.id === op.id)) {
          notes = notes.filter((note) => note.id !== op.id);
          trashCount++;
        }
        break;
      case "restoreNote":
        if (!notes.some((note) => note.id === op.note.id)) {
          const folderGone =
            op.note.folderId &&
            !folders.some((folder) => folder.id === op.note.folderId);
          notes = [
            ...notes,
            folderGone ? { ...op.note, folderId: null } : op.note,
          ].sort(byRecent);
          trashCount = Math.max(0, trashCount - 1);
        }
        break;
    }
  }
  return { ...tree, folders, notes, trashCount };
}

/** What a folder holds, ready to show: its subfolders by name, its notes by date. */
export interface FolderContent {
  folders: Folder[];
  notes: NoteSummary[];
}

/** Every folder's content, the root's under null. */
export function contents(tree: Tree): Map<string | null, FolderContent> {
  const known = new Set(tree.folders.map((folder) => folder.id));
  const map = new Map<string | null, FolderContent>([
    [null, { folders: [], notes: [] }],
  ]);
  const of = (id: string | null) => {
    const key = id && known.has(id) ? id : null;
    let content = map.get(key);
    if (!content) {
      content = { folders: [], notes: [] };
      map.set(key, content);
    }
    return content;
  };
  for (const folder of tree.folders) {
    of(folder.id);
    of(folder.parentId).folders.push(folder);
  }
  for (const note of tree.notes) {
    of(note.folderId).notes.push(note);
  }
  for (const content of map.values()) {
    content.folders.sort(byName);
    content.notes.sort(byRecent);
  }
  return map;
}

/** How many notes a folder holds, its subfolders included. */
export function noteCount(tree: Tree, id: string): number {
  const ids = subtree(tree.folders, id);
  return tree.notes.filter((note) => note.folderId && ids.has(note.folderId))
    .length;
}
