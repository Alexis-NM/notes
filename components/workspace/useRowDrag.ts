import type { PointerEvent as ReactPointerEvent } from "react";
import { moveFolder, moveNote } from "@/app/notes/actions";
import { type Place, ROOT, type Tree, UNTITLED } from "@/lib/notes";
import { subtree } from "@/lib/workspace";
import { useWorkspace } from "./context";
import styles from "./Sidebar.module.scss";
import { setUnfolded } from "./unfolded";

/** How far the mouse goes before a press becomes a drag. */
const START = 5;
/** How long a folded row is held over before it unfolds. */
const UNFOLD = 600;
/** Near an edge of the tree, it scrolls: from how far, and how fast. */
const EDGE = 36;
const SCROLL = 9;

const ROW = "[data-folder], [data-note]";

interface Held {
  id: string;
  kind: "folder" | "note";
}

/**
 * Rows dragged with the mouse: a note goes into a folder, into another note,
 * or out of both when dropped beside them; a folder, into a folder. The row
 * it would go into shows the squares of a place to fill. On a touch screen,
 * where a drag scrolls, and with the keyboard, "Déplacer…" does it.
 */
export function useRowDrag(tree: Tree) {
  const { change, toast } = useWorkspace();

  const placeOf = ({ id, kind }: Held): Place => {
    const at = (kind === "note" ? tree.notes : tree.folders).find(
      (item) => item.id === id,
    );
    return at && "folderId" in at
      ? { folderId: at.folderId, parentId: at.parentId }
      : { ...ROOT, folderId: at?.parentId ?? null };
  };

  const move = ({ id, kind }: Held, to: Place) => {
    if (kind === "note") {
      change(
        { id, place: to, type: "moveNote" },
        () => moveNote(id, to),
        "La note n'a pas pu être déplacée.",
      );
    } else {
      change(
        { id, parentId: to.folderId, type: "moveFolder" },
        () => moveFolder(id, to.folderId),
        "Le dossier n'a pas pu être déplacé.",
      );
    }
  };

  /** Where what is held would go, dropped on this element; null: nowhere. */
  const targetOf = (held: Held, element: Element | null): Place | null => {
    const row = element?.closest<HTMLElement>(ROW);
    const { folder = null, note = null } = row?.dataset ?? {};
    if (!row) {
      return element?.closest("aside") ? ROOT : null;
    }
    if (held.kind === "folder") {
      return folder && !subtree(tree.folders, held.id).has(folder)
        ? { folderId: folder, parentId: null }
        : null;
    }
    return note && subtree(tree.notes, held.id).has(note)
      ? null
      : { folderId: folder, parentId: note };
  };

  const drop = (held: Held, to: Place) => {
    const from = placeOf(held);
    if (from.folderId === to.folderId && from.parentId === to.parentId) {
      return;
    }
    move(held, to);
    if (to.folderId ?? to.parentId) {
      setUnfolded((to.folderId ?? to.parentId) as string, true);
    }
    const name = (all: { id: string }[], id: string | null) => {
      const found = all.find((item) => item.id === id);
      return found && "name" in found
        ? found.name
        : found && "title" in found
          ? found.title || UNTITLED
          : null;
    };
    const into =
      name(tree.folders, to.folderId) ?? name(tree.notes, to.parentId);
    const what = held.kind === "note" ? "Note déplacée" : "Dossier déplacé";
    toast(
      into === null ? `${what} à la racine.` : `${what} dans « ${into} ».`,
      { label: "Annuler", run: () => move(held, from) },
    );
  };

  return (event: ReactPointerEvent<HTMLElement>) => {
    const scroller = event.currentTarget;
    const row =
      event.target instanceof Element &&
      !event.target.closest("[popover], input")
        ? event.target.closest<HTMLElement>(ROW)
        : null;
    if (event.pointerType !== "mouse" || event.button !== 0 || !row) {
      return;
    }
    const held: Held = row.dataset.note
      ? { id: row.dataset.note, kind: "note" }
      : { id: row.dataset.folder ?? "", kind: "folder" };
    const from = { x: event.clientX, y: event.clientY };
    const root = document.documentElement;
    let ghost: HTMLElement | null = null;
    let over: HTMLElement | null = null;
    let to: Place | null = null;
    let unfolding: ReturnType<typeof setTimeout> | undefined;
    let scrolling = 0;
    let frame = 0;

    const start = () => {
      ghost = document.createElement("div");
      ghost.className = styles.ghost;
      ghost.textContent =
        row.querySelector(`.${styles.name}`)?.textContent ?? "";
      document.body.append(ghost);
      row.dataset.held = "";
      root.dataset.dragging = "";
    };
    const scroll = () => {
      scroller.scrollTop += scrolling;
      frame = scrolling ? requestAnimationFrame(scroll) : 0;
    };
    const track = ({ clientX: x, clientY: y }: PointerEvent) => {
      if (!ghost) {
        if (Math.hypot(x - from.x, y - from.y) < START) {
          return;
        }
        start();
      }
      ghost?.style.setProperty("translate", `${x + 12}px ${y + 8}px`);
      const element = document.elementFromPoint(x, y);
      to = targetOf(held, element);
      const next = to ? (element?.closest<HTMLElement>(ROW) ?? null) : null;
      if (next !== over) {
        delete over?.dataset.over;
        over = next;
        clearTimeout(unfolding);
        if (over) {
          over.dataset.over = "";
          const id = over.dataset.folder ?? over.dataset.note ?? "";
          unfolding = setTimeout(() => setUnfolded(id, true), UNFOLD);
        }
      }
      const box = scroller.getBoundingClientRect();
      scrolling =
        y < box.top + EDGE ? -SCROLL : y > box.bottom - EDGE ? SCROLL : 0;
      if (scrolling && !frame) {
        frame = requestAnimationFrame(scroll);
      }
    };
    const end = () => {
      window.removeEventListener("pointermove", track);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("keydown", cancel, true);
      clearTimeout(unfolding);
      cancelAnimationFrame(frame);
      delete over?.dataset.over;
      delete row.dataset.held;
      delete root.dataset.dragging;
      if (ghost) {
        ghost.remove();
        // The click that ends the drag opens nothing, and folds nothing.
        const swallow = (click: MouseEvent) => {
          click.preventDefault();
          click.stopPropagation();
        };
        window.addEventListener("click", swallow, true);
        setTimeout(() => window.removeEventListener("click", swallow, true));
      }
    };
    const release = () => {
      const dropped = ghost && to;
      end();
      if (dropped) {
        drop(held, dropped);
      }
    };
    const cancel = (key: KeyboardEvent) => {
      if (key.key === "Escape") {
        key.preventDefault();
        key.stopPropagation();
        end();
      }
    };
    window.addEventListener("pointermove", track);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", end);
    window.addEventListener("keydown", cancel, true);
  };
}
