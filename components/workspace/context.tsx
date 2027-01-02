"use client";

import { createContext, type RefObject, use, useMemo } from "react";
import type { useToast } from "@/components/Toast";
import type { Unread } from "@/lib/db";
import type { NoteSummary, Place, Tree } from "@/lib/notes";
import { type Op, withLive, withOps } from "@/lib/workspace";
import type { MoveTarget } from "./MoveDialog";

export interface WorkspaceValue {
  /** A change to the tree: shown at once, made on the server, undone on failure. */
  change: (op: Op, action: () => Promise<void>, failure: string) => void;
  closeDrawer: () => void;
  /** Goes to a note: the one open stays until it is there. */
  goTo: (path: string) => void;
  /** Where the note open is: a new one goes beside it. */
  here: RefObject<Place>;
  /** Where something goes: opens the folder picker. */
  move: (target: MoveTarget) => void;
  /** A new note, beside the one open unless told where. */
  newNote: (place?: Place) => void;
  /** After a save: the sidebar shows the new title and order at once. */
  noteSaved: (note: NoteSummary) => void;
  /** The note asked for and not there yet. */
  opening: string | null;
  openSearch: () => void;
  toast: ReturnType<typeof useToast>[1];
  /** Takes the message away before its time. */
  clearToast: ReturnType<typeof useToast>[2];
  /** The sidebar on a computer, the drawer on a phone. */
  toggleSidebar: () => void;
  tree: Promise<Tree | Unread>;
  live: ReadonlyMap<string, NoteSummary>;
  ops: readonly Op[];
}

export const WorkspaceContext = createContext<WorkspaceValue | null>(null);

export function useWorkspace(): WorkspaceValue {
  const value = use(WorkspaceContext);
  if (!value) {
    throw new Error("useWorkspace must be used inside <Workspace>.");
  }
  return value;
}

/**
 * The tree as it stands here: the server's, the notes saved since, the
 * changes on their way. Suspends until the server's has arrived; "unread"
 * when it never could be read.
 */
export function useTreeIfRead(): Tree | Unread {
  const { live, ops, tree } = useWorkspace();
  const base = use(tree);
  return useMemo(
    () => (base === "unread" ? base : withOps(withLive(base, live), ops)),
    [base, live, ops],
  );
}

const NOTHING: Tree = { at: 0, folders: [], notes: [], trashCount: 0 };

/** The same, with nothing in it when it could not be read: the sidebar says so. */
export function useTree(): Tree {
  const tree = useTreeIfRead();
  return tree === "unread" ? NOTHING : tree;
}
