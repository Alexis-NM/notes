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
import { visibleArea } from "@/components/place";
import { parseMarkdown } from "@/lib/markdown/parser";
import { noteIdOf } from "@/lib/notes";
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
  /** From the corner of the editor: the line the link is on. */
  bottom: number;
  href: string;
  left: number;
  /** The note it leads to, if it is one of ours. */
  note: string | null;
  top: number;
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
            bottom: line.bottom - frame.top,
            href,
            left: line.left - frame.left,
            note: notes ? (linkedNote(link) ?? noteIdOf(href)) : null,
            top: line.top - frame.top,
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

  // Under the line, or above it when the room is short; again once the
  // note has come, taller than its wait.
  useLayoutEffect(() => {
    const element = box.current;
    const host = element?.offsetParent;
    if (!(element && host && hovered)) {
      return;
    }
    const place = () => {
      const { top } = host.getBoundingClientRect();
      const { bottom } = visibleArea();
      const height = element.offsetHeight;
      const above =
        top + hovered.bottom + 8 + height > bottom &&
        top + hovered.top - 8 - height > 0;
      element.style.top = `${above ? hovered.top - 8 - height : hovered.bottom + 8}px`;
      element.style.left = `${Math.max(0, Math.min(hovered.left, host.clientWidth - element.offsetWidth))}px`;
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(element);
    return () => watch.disconnect();
  }, [hovered]);

  if (!hovered || quiet) {
    return null;
  }
  return (
    <div className={styles.preview} ref={box} role="tooltip">
      {hovered.note && notes ? (
        <NotePreview id={hovered.note} key={hovered.note} notes={notes} />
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

/** The start of a note, small, as it reads. */
function NotePreview({ id, notes }: { id: string; notes: NoteBook }) {
  const [start, setStart] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let current = true;
    notes.preview(id).then((markdown) => {
      if (current) {
        setStart(markdown);
      }
    });
    return () => {
      current = false;
    };
  }, [id, notes]);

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
