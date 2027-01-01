"use server";

import { refresh } from "next/cache";
import * as db from "@/lib/db";
import {
  cleanName,
  type Folder,
  invalid,
  isContent,
  isFolder,
  isFolderName,
  isId,
  isIdOrNull,
  isListOf,
  isPlace,
  isVersion,
  type SaveResult,
} from "@/lib/notes";
import type { DeletedFolder } from "@/lib/queries";

// Arguments come from the browser: they are checked like any input. The
// session is checked by every function of lib/db.ts these call. The changes
// to the tree end with refresh(): the sidebar is read again, with them.

/**
 * The note's content, made from `version` of it (0 creates it). A page open
 * since before notes could hold others says nothing of a parent: none.
 */
export async function saveNote(request: {
  content: unknown;
  folderId: unknown;
  id: unknown;
  parentId?: unknown;
  version: unknown;
}): Promise<SaveResult> {
  const { content, folderId, id, parentId = null, version } = request;
  const place = { folderId, parentId };
  if (
    !(isId(id) && isContent(content) && isVersion(version) && isPlace(place)) ||
    place.parentId === id
  ) {
    invalid();
  }
  return db.saveNote({ ...place, content, id, version });
}

/** Refused by the database when it would put the note inside itself. */
export async function moveNote(id: unknown, to: unknown) {
  if (!(isId(id) && isPlace(to)) || to.parentId === id) {
    invalid();
  }
  await db.moveNote(id, { folderId: to.folderId, parentId: to.parentId });
  refresh();
}

export async function trashNote(id: unknown) {
  if (!isId(id)) {
    invalid();
  }
  await db.trashNote(id);
  refresh();
}

export async function restoreNote(id: unknown) {
  if (!isId(id)) {
    invalid();
  }
  await db.restoreNote(id);
  refresh();
}

/**
 * Deletes a note of the trash for good, or all of them with null. The notes
 * answered can still be taken back (undoDelete), until they are erased.
 */
export async function deleteForever(id: unknown): Promise<string[]> {
  if (!isIdOrNull(id)) {
    invalid();
  }
  const ids = await db.deleteForever(id);
  refresh();
  return ids;
}

export async function undoDelete(ids: unknown) {
  if (!isListOf(ids, isId)) {
    invalid();
  }
  await db.undoDelete(ids);
  refresh();
}

/** Once a deletion can no longer be undone: its notes are erased. */
export async function eraseNotes(ids: unknown) {
  if (!isListOf(ids, isId)) {
    invalid();
  }
  await db.eraseNotes(ids);
}

export async function createFolder(
  id: unknown,
  name: unknown,
  parentId: unknown,
) {
  if (!(isId(id) && isFolderName(name) && isIdOrNull(parentId))) {
    invalid();
  }
  await db.createFolder({ id, name: cleanName(name), parentId });
  refresh();
}

export async function renameFolder(id: unknown, name: unknown) {
  if (!(isId(id) && isFolderName(name))) {
    invalid();
  }
  await db.renameFolder(id, cleanName(name));
  refresh();
}

/** Refused by the database when `parentId` is the folder itself or inside it. */
export async function moveFolder(id: unknown, parentId: unknown) {
  if (!(isId(id) && isIdOrNull(parentId)) || id === parentId) {
    invalid();
  }
  await db.moveFolder(id, parentId);
  refresh();
}

/** Answers what restoreFolder needs to undo it. */
export async function deleteFolder(id: unknown): Promise<DeletedFolder> {
  if (!isId(id)) {
    invalid();
  }
  const deleted = await db.deleteFolder(id);
  refresh();
  return deleted;
}

export async function restoreFolder(request: {
  folders: unknown;
  notes: unknown;
}) {
  const { folders, notes } = request;
  const isNote = (value: unknown): value is DeletedFolder["notes"][number] => {
    const note = value as Record<string, unknown> | null;
    return isId(note?.id) && isIdOrNull(note?.folderId);
  };
  if (!(isListOf(folders, isFolder) && isListOf(notes, isNote))) {
    invalid();
  }
  await db.restoreFolder({
    folders: folders.map(
      ({ id, name, parentId }): Folder => ({
        id,
        name: cleanName(name),
        parentId,
      }),
    ),
    notes: notes.map(({ folderId, id }) => ({ folderId, id })),
  });
  refresh();
}

// ---------------------------------------------------------------------------
// Devices

const SESSION_ID = /^[0-9a-f]{64}$/;

/** Ends another device's session, from the list of devices. */
export async function endDevice(id: unknown) {
  if (!(typeof id === "string" && SESSION_ID.test(id))) {
    invalid();
  }
  // This device's own session ends by logging out, which empties the browser.
  if (!(await db.endOtherDevice(id))) {
    invalid();
  }
  refresh();
}

/** Ends every session but this one: a phone lost, a computer lent. */
export async function endOtherDevices() {
  await db.endOtherSessions();
  refresh();
}
