"use client";

import { createContext, use, useMemo } from "react";
import type { useToast } from "@/components/Toast";
import type { NoteSummary, Tree } from "@/lib/notes";
import { type Op, withLive, withOps } from "@/lib/workspace";
import type { MoveTarget } from "./MoveDialog";

export interface WorkspaceValue {
  /** A change to the tree: shown at once, made on the server, undone on failure. */
  change: (op: Op, action: () => Promise<void>, failure: string) => void;
  closeDrawer: () => void;
  /** Where something goes: opens the folder picker. */
  move: (target: MoveTarget) => void;
  /** A new note, in a folder or at the root. */
  newNote: (folderId?: string | null) => void;
  /** After a save: the sidebar shows the new title and order at once. */
  noteSaved: (note: NoteSummary) => void;
  openSearch: () => void;
  toast: ReturnType<typeof useToast>[1];
  /** The sidebar on a computer, the drawer on a phone. */
  toggleSidebar: () => void;
  tree: Promise<Tree>;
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
 * changes on their way. Suspends until the server's has arrived.
 */
export function useTree(): Tree {
  const { live, ops, tree } = useWorkspace();
  const base = use(tree);
  return useMemo(() => withOps(withLive(base, live), ops), [base, live, ops]);
}
