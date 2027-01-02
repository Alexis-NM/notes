"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import { saveNote } from "@/app/notes/actions";
import { useToast } from "@/components/Toast";
import type { Unread } from "@/lib/db";
import {
  type NoteSummary,
  newNotePath,
  noteIdOf,
  notePath,
  type Place,
  ROOT,
  type Tree,
} from "@/lib/notes";
import { browserDrafts, flushDrafts } from "@/lib/saver";
import type { Op } from "@/lib/workspace";
import { WorkspaceContext, type WorkspaceValue } from "./context";
import { LOGOUT_CHANNEL, leaveNotes } from "./logOut";
import { MoveDialog, type MoveTarget } from "./MoveDialog";
import { openNotes, recovering } from "./openNotes";
import { isOutdated, reload } from "./outdated";
import { RefreshOnReturn } from "./RefreshOnReturn";
import { SearchDialog } from "./SearchDialog";
import { Sidebar, SidebarSkeleton } from "./Sidebar";
import { foldAll } from "./unfolded";
import styles from "./Workspace.module.scss";

/** Whether drafts are being sent, by this page. */
let flushing = false;

/** The sidebar is a drawer below this width (styles/_tokens.scss, lg). */
const WIDE = "(min-width: 1024px)";

/** A note that takes longer is waited for without the drawer over the page. */
const PATIENCE = 500;

/** Past the sidebar and its many rows, for the keyboard: to the page. */
function goToPage() {
  const page = [...document.querySelectorAll("main")].find(
    (main) => main.offsetParent !== null,
  );
  const text = page?.querySelector<HTMLElement>('[contenteditable="true"]');
  (text ?? page?.querySelector<HTMLElement>("a, button"))?.focus();
}

/** Tells that another page has come, before it is painted; not of the first. */
function Arrival({ onArrive }: { onArrive: () => void }) {
  const pathname = usePathname();
  const last = useRef(pathname);
  useLayoutEffect(() => {
    if (last.current !== pathname) {
      last.current = pathname;
      onArrive();
    }
  }, [onArrive, pathname]);
  return null;
}

type Reading = Promise<Tree | Unread>;

/** The tree asked for; when it cannot be read, the one before. */
async function orBefore(asked: Reading, before: Reading): Reading {
  const tree = await asked;
  return tree === "unread" ? before : tree;
}

/**
 * The tree as last read: it stays when it is read again in vain. What each
 * asking comes to is kept with it: made again each time a render waiting for
 * it is tried, it would never be there.
 */
function useLastRead(asked: Reading): Reading {
  const [last, setLast] = useState({ asked, read: asked });
  const [made] = useState(() => new WeakMap<Reading, Reading>());
  if (last.asked === asked) {
    return last.read;
  }
  const read = made.get(asked) ?? orBefore(asked, last.read);
  made.set(asked, read);
  setLast({ asked, read });
  return read;
}

/**
 * The private notes: the sidebar of folders and notes, the note open, the
 * search and the folder picker. The tree comes as a promise, so that the
 * note does not wait for it.
 */
export function Workspace({
  children,
  tree: asked,
}: {
  children: ReactNode;
  tree: Reading;
}) {
  const router = useRouter();
  const tree = useLastRead(asked);
  const [toast, showToast, clearToast] = useToast();
  const [live, setLive] = useState<ReadonlyMap<string, NoteSummary>>(
    () => new Map(),
  );
  const [ops, addOp] = useOptimistic<readonly Op[], Op>([], (current, op) => [
    ...current,
    op,
  ]);
  const [, startTransition] = useTransition();
  const [drawer, setDrawer] = useState(false);
  /** The drawer was opened since the last page asked for: it stays. */
  const reopened = useRef(false);
  // The note asked for: the sidebar points at it before it is there.
  const [opening, setOpening] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [moving, setMoving] = useState<MoveTarget | null>(null);
  const here = useRef<Place>(ROOT);
  const sidebar = useRef<HTMLElement>(null);

  const change = useCallback(
    (op: Op, action: () => Promise<void>, failure: string) => {
      startTransition(async () => {
        addOp(op);
        try {
          await action();
        } catch (error) {
          if (isOutdated(error)) {
            showToast("L'app a été mise à jour depuis.", {
              label: "Recharger la page",
              run: reload,
            });
          } else {
            showToast(failure);
          }
        }
      });
    },
    [addOp, showToast],
  );

  const noteSaved = useCallback((note: NoteSummary) => {
    setLive((current) => new Map(current).set(note.id, note));
  }, []);

  const goTo = useCallback(
    (path: string) => {
      const [to] = path.split("?");
      reopened.current = false;
      if (to === location.pathname) {
        setDrawer(false);
      } else {
        setOpening(noteIdOf(to));
      }
      router.push(path);
    },
    [router],
  );

  /** Away from the page asked for from it. */
  const makeWay = useCallback(() => {
    if (!reopened.current) {
      setDrawer(false);
    }
  }, []);

  // The page has come: the drawer slides away from it, not from the one before.
  const arrive = useCallback(() => {
    makeWay();
    setOpening(null);
  }, [makeWay]);

  const newNote = useCallback(
    (place: Place = here.current) =>
      goTo(newNotePath(crypto.randomUUID(), place)),
    [goTo],
  );

  // Longer than that, one looks at the page again, which waits (.main).
  useEffect(() => {
    if (!opening) {
      return;
    }
    const timer = setTimeout(makeWay, PATIENCE);
    return () => clearTimeout(timer);
  }, [makeWay, opening]);

  const toggleSidebar = useCallback(() => {
    if (!matchMedia(WIDE).matches) {
      reopened.current = true;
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
      clearToast,
      closeDrawer: () => setDrawer(false),
      goTo,
      here,
      live,
      move: (target) => setMoving(target),
      newNote,
      noteSaved,
      opening,
      openSearch: () => {
        setDrawer(false);
        setSearching(true);
      },
      ops,
      toast: showToast,
      toggleSidebar,
      tree,
    }),
    [
      change,
      clearToast,
      goTo,
      live,
      newNote,
      noteSaved,
      opening,
      ops,
      showToast,
      toggleSidebar,
      tree,
    ],
  );

  // Keys for the whole space: Cmd-K searches, Cmd-Alt-N writes a new note
  // beside the one open, Cmd-\ shows or hides the sidebar, Escape closes the drawer.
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
        newNote();
      } else if (mod && event.code === "Backslash") {
        event.preventDefault();
        toggleSidebar();
      } else if (
        event.key === "Escape" &&
        // A menu open in it takes the key for itself.
        !document.querySelector(":popover-open")
      ) {
        setDrawer(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [newNote, toggleSidebar]);

  // A tablet turned on its side with the drawer open: there is room for the
  // sidebar beside the page, which must answer again.
  useEffect(() => {
    const wide = matchMedia(WIDE);
    const onTurn = () => setDrawer(false);
    wide.addEventListener("change", onTurn);
    return () => wide.removeEventListener("change", onTurn);
  }, []);

  // From the keyboard, the drawer takes the focus as it opens, and gives it
  // back as it closes.
  useEffect(() => {
    const before = document.activeElement;
    if (!drawer || document.documentElement.dataset.keyboard === undefined) {
      return;
    }
    sidebar.current?.querySelector("button")?.focus();
    return () => {
      if (before instanceof HTMLElement) {
        before.focus();
      }
    };
  }, [drawer]);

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
  // once at a time, and by one tab when several open together: a draft would
  // become as many copies. The note on screen is its editor's to take back.
  useEffect(() => {
    if (flushing) {
      return;
    }
    flushing = true;
    const send = async (lock: Lock | null) =>
      lock &&
      flushDrafts({
        drafts: browserDrafts(),
        newId: () => crypto.randomUUID(),
        open: (id) => openNotes.has(id) || location.pathname === notePath(id),
        save: saveNote,
        sending: recovering,
      });
    const tell = async () => {
      const sent = await navigator.locks.request(
        "drafts",
        { ifAvailable: true },
        send,
      );
      if (sent && sent.created > 0) {
        showToast(
          sent.created === 1
            ? "Une version gardée sur cet appareil est devenue une nouvelle note."
            : `${sent.created} versions gardées sur cet appareil sont devenues de nouvelles notes.`,
        );
      }
      if (sent && sent.created + sent.saved > 0) {
        router.refresh();
      }
    };
    void tell().finally(() => {
      flushing = false;
    });
  }, [router, showToast]);

  return (
    <WorkspaceContext value={value}>
      <div className={styles.workspace}>
        <button className={styles.skip} onClick={goToPage} type="button">
          Aller à la page
        </button>
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: a click beside the folders folds them all; the heading "dossiers" does it from the keyboard (Sidebar.tsx). */}
        <aside
          aria-label="Dossiers et notes"
          className={styles.sidebar}
          ref={sidebar}
          data-open={drawer || undefined}
          onClick={(event) => {
            if (
              event.target instanceof Element &&
              !event.target.closest("a, button, input, li, [popover]")
            ) {
              foldAll();
            }
          }}
        >
          <Suspense fallback={<SidebarSkeleton />}>
            <Sidebar />
          </Suspense>
        </aside>
        {drawer && (
          // biome-ignore lint/a11y/noStaticElementInteractions: a click beside the drawer closes it, as Escape does.
          // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes the drawer (see the keys above).
          <div className={styles.scrim} onClick={() => setDrawer(false)} />
        )}
        <div
          className={styles.main}
          data-waiting={opening ? "" : undefined}
          inert={drawer}
        >
          {children}
        </div>
      </div>
      <Suspense>
        <Arrival onArrive={arrive} />
        <SearchDialog onClose={() => setSearching(false)} open={searching} />
        <MoveDialog onClose={() => setMoving(null)} target={moving} />
      </Suspense>
      <RefreshOnReturn />
      {toast}
    </WorkspaceContext>
  );
}
