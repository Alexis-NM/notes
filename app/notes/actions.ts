"use server";

import { refresh } from "next/cache";
import * as db from "@/lib/db";
import {
  cleanName,
  invalid,
  isContent,
  isFolderName,
  isId,
  isIdOrNull,
  isVersion,
  type SaveResult,
} from "@/lib/notes";

// Arguments come from the browser: they are checked like any input. The
// session is checked by every function of lib/db.ts these call. The changes
// to the tree end with refresh(): the sidebar is read again, with them.

/** The note's content, made from `version` of it (0 creates it). */
export async function saveNote(request: {
  content: unknown;
  folderId: unknown;
  id: unknown;
  version: unknown;
}): Promise<SaveResult> {
  const { content, folderId, id, version } = request;
  if (
    !(
      isId(id) &&
      isContent(content) &&
      isVersion(version) &&
      isIdOrNull(folderId)
    )
  ) {
    invalid();
  }
  return db.saveNote({ content, folderId, id, version });
}

export async function moveNote(id: unknown, folderId: unknown) {
  if (!(isId(id) && isIdOrNull(folderId))) {
    invalid();
  }
  await db.moveNote(id, folderId);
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

export async function deleteNoteForever(id: unknown) {
  if (!isId(id)) {
    invalid();
  }
  await db.deleteNoteForever(id);
  refresh();
}

export async function emptyTrash() {
  await db.emptyTrash();
  refresh();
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

export async function deleteFolder(id: unknown) {
  if (!isId(id)) {
    invalid();
  }
  await db.deleteFolder(id);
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
