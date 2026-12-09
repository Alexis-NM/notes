"use client";

import { useRouter } from "next/navigation";
import {
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useOptimistic,
  useState,
  useTransition,
} from "react";
import { saveNote } from "@/app/notes/actions";
import { useToast } from "@/components/Toast";
import type { NoteSummary, Tree } from "@/lib/notes";
import { browserDrafts, flushDrafts } from "@/lib/saver";
import type { Op } from "@/lib/workspace";
import { WorkspaceContext, type WorkspaceValue } from "./context";
import { LOGOUT_CHANNEL, leaveNotes } from "./logOut";
import { MoveDialog, type MoveTarget } from "./MoveDialog";
import { openNotes, recovering } from "./openNotes";
import { RefreshOnReturn } from "./RefreshOnReturn";
import { SearchDialog } from "./SearchDialog";
import { Sidebar, SidebarSkeleton } from "./Sidebar";
import { DialogsBoundary, SidebarBoundary } from "./TreeBoundary";
import styles from "./Workspace.module.scss";

/** Whether drafts are being sent, by this page. */
let flushing = false;

/** The sidebar is a drawer below this width (styles/_tokens.scss, lg). */
const WIDE = "(min-width: 1024px)";

/**
 * The private notes: the sidebar of folders and notes, the note open, the
 * search and the folder picker. The tree comes as a promise, so that the
 * note does not wait for it.
 */
export function Workspace({
  children,
  tree,
}: {
  children: ReactNode;
  tree: Promise<Tree>;
}) {
  const router = useRouter();
  const [toast, showToast] = useToast();
  const [live, setLive] = useState<ReadonlyMap<string, NoteSummary>>(
    () => new Map(),
  );
  const [ops, addOp] = useOptimistic<readonly Op[], Op>([], (current, op) => [
    ...current,
    op,
  ]);
  const [, startTransition] = useTransition();
  const [drawer, setDrawer] = useState(false);
  const [searching, setSearching] = useState(false);
  const [moving, setMoving] = useState<MoveTarget | null>(null);

  const change = useCallback(
    (op: Op, action: () => Promise<void>, failure: string) => {
      startTransition(async () => {
        addOp(op);
        try {
          await action();
        } catch {
          showToast(failure);
        }
      });
    },
    [addOp, showToast],
  );

  const noteSaved = useCallback((note: NoteSummary) => {
    setLive((current) => new Map(current).set(note.id, note));
  }, []);

  const newNote = useCallback(
    (folderId: string | null = null) => {
      setDrawer(false);
      router.push(
        `/notes/${crypto.randomUUID()}${folderId ? `?folder=${folderId}` : ""}`,
      );
    },
    [router],
  );

  const toggleSidebar = useCallback(() => {
    if (!matchMedia(WIDE).matches) {
      setDrawer((open) => !open);
      return;
    }
    const root = document.documentElement;
    const closed = root.dataset.sidebar !== "closed";
    if (closed) {
      root.dataset.sidebar = "closed";
    } else {
      delete root.dataset.sidebar;
    }
    try {
      localStorage.setItem("sidebar", closed ? "closed" : "open");
    } catch {
      // Remembered for this page only.
    }
  }, []);

  const value = useMemo<WorkspaceValue>(
    () => ({
      change,
      closeDrawer: () => setDrawer(false),
      live,
      move: (target) => setMoving(target),
      newNote,
      noteSaved,
      openSearch: () => {
        setDrawer(false);
        setSearching(true);
      },
      ops,
      toast: showToast,
      toggleSidebar,
      tree,
    }),
    [change, live, newNote, noteSaved, ops, showToast, toggleSidebar, tree],
  );

  // Keys for the whole space: Cmd-K searches, Cmd-Alt-N writes a new note,
  // Cmd-\ shows or hides the sidebar, Escape closes the drawer.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      // The editor takes Cmd-K first when there is something to link.
      if (
        mod &&
        !event.altKey &&
        event.key.toLowerCase() === "k" &&
        !event.defaultPrevented
      ) {
        event.preventDefault();
        setDrawer(false);
        setSearching(true);
      } else if (mod && event.altKey && event.code === "KeyN") {
        event.preventDefault();
        newNote(null);
      } else if (mod && event.code === "Backslash") {
        event.preventDefault();
        toggleSidebar();
      } else if (event.key === "Escape") {
        setDrawer(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [newNote, toggleSidebar]);

  // A private page restored from the back-forward cache (Back, after logging
  // out) is fetched again: the server, not the cache, decides what shows. And
  // the tab notes that private pages were open in it (see the login page).
  useEffect(() => {
    sessionStorage.setItem("private", "1");
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        location.reload();
      }
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  // Logged out from another tab: this one leaves the notes too, keeping
  // nothing of them.
  useEffect(() => {
    const channel = new BroadcastChannel(LOGOUT_CHANNEL);
    channel.onmessage = () => leaveNotes();
    return () => channel.close();
  }, []);

  // Texts typed earlier and never saved (a closed tab, no network): sent now,
  // once at a time. The note on screen is its editor's to take back.
  useEffect(() => {
    if (flushing) {
      return;
    }
    flushing = true;
    flushDrafts({
      drafts: browserDrafts(),
      newId: () => crypto.randomUUID(),
      open: (id) => openNotes.has(id) || location.pathname === `/notes/${id}`,
      save: saveNote,
      sending: recovering,
    })
      .then(({ created, saved }) => {
        if (created > 0) {
          showToast(
            created === 1
              ? "Une version gardée sur cet appareil est devenue une nouvelle note."
              : `${created} versions gardées sur cet appareil sont devenues de nouvelles notes.`,
          );
        }
        if (created + saved > 0) {
          router.refresh();
        }
      })
      .finally(() => {
        flushing = false;
      });
  }, [router, showToast]);

  return (
    <WorkspaceContext value={value}>
      {/* No spell checking in the private notes: some browsers send what is
          typed to an online service to check it (Chrome's enhanced spell
          check, Edge's Microsoft Editor). The editor inherits it. */}
      <div className={styles.workspace} spellCheck={false}>
        <aside
          aria-label="Dossiers et notes"
          className={styles.sidebar}
          data-open={drawer || undefined}
        >
          <SidebarBoundary>
            <Suspense fallback={<SidebarSkeleton />}>
              <Sidebar />
            </Suspense>
          </SidebarBoundary>
        </aside>
        {drawer && (
          // biome-ignore lint/a11y/noStaticElementInteractions: a click beside the drawer closes it, as Escape does.
          // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes the drawer (see the keys above).
          <div className={styles.scrim} onClick={() => setDrawer(false)} />
        )}
        <div className={styles.main} inert={drawer}>
          {children}
        </div>
      </div>
      <DialogsBoundary>
        <Suspense>
          <SearchDialog onClose={() => setSearching(false)} open={searching} />
          <MoveDialog onClose={() => setMoving(null)} target={moving} />
        </Suspense>
      </DialogsBoundary>
      <RefreshOnReturn />
      {toast}
    </WorkspaceContext>
  );
}
