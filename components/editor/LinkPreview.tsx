"use client";

import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { usePlaced } from "@/components/place";
import { parseMarkdown } from "@/lib/markdown/parser";
import { noteIdOf } from "@/lib/notes";
import type { Box } from "@/lib/place";
import prose from "./Editor.module.scss";
import styles from "./LinkPreview.module.scss";
import { linkedNote } from "./links";
import { nodeViewsFor } from "./nodeViews";
import type { NoteBook } from "./noteBook";

/** How long the mouse stays on a link before its preview shows. */
const DELAY = 300;
/** And how long it may be off it, on its way to the preview. */
const GRACE = 200;

interface Hovered {
  href: string;
  /** From the corner of the editor: the line the link is on. */
  line: Box;
  /** The note it leads to, if it is one of ours. */
  note: string | null;
}

/**
 * Under a link the mouse rests on: the start of the note it leads to, in
 * small; or, for an address, where it goes, in clear. Nothing is asked of
 * the site it is on: it would learn when, and from where, the note is read.
 */
export function LinkPreview({
  getView,
  notes,
  quiet,
}: {
  getView: () => EditorView | null;
  notes?: NoteBook;
  /** The bubble of a link is open, and says as much. */
  quiet: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<Hovered | null>(null);
  const start = useStart(hovered?.note ?? null, notes);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let over: Element | null = null;
    const hide = () => {
      clearTimeout(timer);
      over = null;
      setHovered(null);
    };
    const onOver = (event: PointerEvent) => {
      const view = getView();
      const shown = box.current;
      if (
        shown &&
        event.target instanceof Node &&
        shown.contains(event.target)
      ) {
        clearTimeout(timer);
        return;
      }
      const link =
        event.pointerType === "mouse" &&
        event.buttons === 0 &&
        event.target instanceof Element
          ? event.target.closest<HTMLAnchorElement>("a[href]")
          : null;
      if (!(view && link && view.dom.contains(link))) {
        if (over) {
          clearTimeout(timer);
          timer = setTimeout(hide, shown ? GRACE : 0);
        }
        return;
      }
      if (link === over) {
        if (shown) {
          clearTimeout(timer);
        }
        return;
      }
      hide();
      over = link;
      timer = setTimeout(() => {
        const host = view.dom.parentElement?.parentElement;
        // The line under the mouse, when the link runs over several.
        const line =
          [...link.getClientRects()].find(
            ({ bottom, top }) =>
              event.clientY >= top - 2 && event.clientY <= bottom + 2,
          ) ?? link.getBoundingClientRect();
        if (host && link.isConnected) {
          const frame = host.getBoundingClientRect();
          const href = link.getAttribute("href") ?? "";
          setHovered({
            href,
            line: {
              bottom: line.bottom - frame.top,
              left: line.left - frame.left,
              right: line.right - frame.left,
              top: line.top - frame.top,
            },
            note: notes ? (linkedNote(link) ?? noteIdOf(href)) : null,
          });
        }
      }, DELAY);
    };
    window.addEventListener("pointerover", onOver);
    window.addEventListener("pointerdown", hide);
    window.addEventListener("keydown", hide);
    return () => {
      hide();
      window.removeEventListener("pointerover", onOver);
      window.removeEventListener("pointerdown", hide);
      window.removeEventListener("keydown", hide);
    };
  }, [getView, notes]);

  // Beside the line, wherever the editor has scrolled to since; again once
  // the note has come, taller than its wait.
  const line = hovered?.line;
  usePlaced(
    box,
    line
      ? () => {
          const from = box.current?.offsetParent?.getBoundingClientRect();
          return from
            ? {
                bottom: from.top + line.bottom,
                left: from.left + line.left,
                right: from.left + line.right,
                top: from.top + line.top,
              }
            : null;
        }
      : null,
  );

  if (!hovered || quiet) {
    return null;
  }
  return (
    <div className={styles.preview} ref={box} role="tooltip">
      {hovered.note && notes ? (
        <NotePreview id={hovered.note} notes={notes} start={start} />
      ) : (
        <AddressPreview href={hovered.href} />
      )}
    </div>
  );
}

/** Where a link of the web goes: its site first, then the rest. */
function AddressPreview({ href }: { href: string }) {
  let site = href;
  let rest = "";
  try {
    const url = new URL(href);
    if (/^https?:$/.test(url.protocol)) {
      site = url.host.replace(/^www\./, "");
      rest = decodeURI(`${url.pathname}${url.search}${url.hash}`).replace(
        /^\/$/,
        "",
      );
    } else {
      site = decodeURIComponent(url.pathname);
      rest = url.protocol === "mailto:" ? "Courriel" : "Téléphone";
    }
  } catch {
    // Not an address one can take apart: as it is.
  }
  const apple = /Mac|iPhone|iPad/.test(navigator.platform);
  return (
    <>
      <p className={styles.previewSite}>{site}</p>
      {rest && <p className={styles.previewRest}>{rest}</p>}
      <p className={styles.previewHint}>
        {apple ? "⌘-clic" : "Ctrl-clic"} pour l'ouvrir
      </p>
    </>
  );
}

/** The start of a note: undefined until it is there, null if it cannot be. */
function useStart(id: string | null, notes?: NoteBook) {
  const [read, setRead] = useState<{
    id: string;
    start: string | null;
  } | null>(null);
  useEffect(() => {
    if (!(id && notes)) {
      return;
    }
    let current = true;
    notes.preview(id).then((start) => {
      if (current) {
        setRead({ id, start });
      }
    });
    return () => {
      current = false;
    };
  }, [id, notes]);
  return read?.id === id ? read.start : undefined;
}

/** The start of a note, small, as it reads. */
function NotePreview({
  id,
  notes,
  start,
}: {
  id: string;
  notes: NoteBook;
  start: string | null | undefined;
}) {
  const path = notes.pathOf(id);
  let content: ReactNode = null;
  if (notes.titleOf(id) === null) {
    content = (
      <p className={styles.previewHint}>
        Pas (ou plus) parmi vos notes. Un clic l'ouvre.
      </p>
    );
  } else if (start === undefined) {
    content = <div aria-hidden="true" className={styles.previewWait} />;
  } else if (start === null) {
    content = (
      <p className={styles.previewHint}>L'aperçu n'a pas pu être chargé.</p>
    );
  } else if (start === "") {
    content = <p className={styles.previewHint}>Note vide.</p>;
  } else {
    content = <Miniature markdown={start} notes={notes} />;
  }
  return (
    <>
      {path && <p className={styles.previewPath}>{path}</p>}
      {content}
    </>
  );
}

/** Drawn by the editor itself, read only. */
function Miniature({ markdown, notes }: { markdown: string; notes: NoteBook }) {
  const mount = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!mount.current) {
      return;
    }
    const view = new EditorView(mount.current, {
      attributes: {
        class: `${prose.prose} ${prose.compact} ${prose.preview}`,
        tabindex: "-1",
        translate: "no",
      },
      editable: () => false,
      nodeViews: nodeViewsFor(notes),
      state: EditorState.create({ doc: parseMarkdown(markdown) }),
    });
    return () => view.destroy();
  }, [markdown, notes]);
  return <div className={styles.miniature} ref={mount} />;
}
