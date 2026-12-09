import "server-only";
import { db, quietlyRun } from "./connection";
import * as queries from "./queries";
import { verifySession } from "./session";

/**
 * A query of lib/queries.ts that checks the session first, so that a page or
 * an action cannot forget it, and whose errors are logged without what they
 * could quote (see quietly). Arguments are checked by the callers
 * (app/notes/actions.ts, app/api/search/route.ts).
 */
function checked<Args extends unknown[], Result>(
  name: string,
  query: (db: queries.Db, ...args: Args) => Promise<Result>,
) {
  return async (...args: Args): Promise<Result> => {
    await verifySession();
    return quietlyRun(name, () => query(db(), ...args));
  };
}

export const workspaceTree = checked("workspaceTree", queries.workspaceTree);
export const noteById = checked("noteById", queries.noteById);
export const saveNote = checked("saveNote", queries.saveNote);
export const moveNote = checked("moveNote", queries.moveNote);
export const trashNote = checked("trashNote", queries.trashNote);
export const restoreNote = checked("restoreNote", queries.restoreNote);
export const deleteNoteForever = checked(
  "deleteNoteForever",
  queries.deleteNoteForever,
);
export const emptyTrash = checked("emptyTrash", queries.emptyTrash);
export const trashedNotes = checked("trashedNotes", queries.trashedNotes);
export const createFolder = checked("createFolder", queries.createFolder);
export const renameFolder = checked("renameFolder", queries.renameFolder);
export const moveFolder = checked("moveFolder", queries.moveFolder);
export const deleteFolder = checked("deleteFolder", queries.deleteFolder);
export const searchNotes = checked("searchNotes", queries.searchNotes);
export const openSessions = checked("openSessions", queries.openSessions);
export const recentLoginFailures = checked(
  "recentLoginFailures",
  queries.recentLoginFailures,
);

/**
 * Ends another device's session. Not this one's: this device logs out from
 * its menu (components/workspace/logOut.ts), which also empties the browser.
 * Whether it was another one's.
 */
export async function endOtherDevice(id: string): Promise<boolean> {
  const session = await verifySession();
  if (id === session.id) {
    return false;
  }
  await quietlyRun("endOtherDevice", () => queries.endSession(db(), id));
  return true;
}

/** Ends every session but the one of this request. */
export async function endOtherSessions() {
  const { id } = await verifySession();
  await quietlyRun("endOtherSessions", () =>
    queries.endOtherSessions(db(), id),
  );
}

/** The id of this request's session, to mark "cet appareil". */
export async function currentSessionId() {
  return (await verifySession()).id;
}

// Login: before any session.

function unchecked<Args extends unknown[], Result>(
  name: string,
  query: (db: queries.Db, ...args: Args) => Promise<Result>,
) {
  return (...args: Args): Promise<Result> =>
    quietlyRun(name, () => query(db(), ...args));
}

export const startLoginAttempt = unchecked(
  "startLoginAttempt",
  queries.startLoginAttempt,
);
export const passwordWasRight = unchecked(
  "passwordWasRight",
  queries.passwordWasRight,
);
export const endLoginAttempt = unchecked(
  "endLoginAttempt",
  queries.endLoginAttempt,
);
export const takeTotpStep = unchecked("takeTotpStep", queries.takeTotpStep);
