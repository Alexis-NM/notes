// The links of the text: where they lead, and what a click on one does.

import { Plugin } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { isSafeHref, schema } from "@/lib/markdown/schema";
import { noteIdOf } from "@/lib/notes";
import type { NoteBook } from "./noteBook";

const { marks } = schema;

export const WEB_ADDRESS = /^(https?:\/\/|mailto:)\S+$/i;

/** The note of this very site an address opens, if it does. */
export function ownNote(address: string): string | null {
  try {
    const url = new URL(address, location.origin);
    return url.origin === location.origin ? noteIdOf(url.pathname) : null;
  } catch {
    // "https://[": not an address after all.
    return null;
  }
}

/** The link under a position, if it may be followed. */
function linkAt(view: EditorView, pos: number): string | null {
  const $pos = view.state.doc.resolve(pos);
  const mark =
    marks.link.isInSet($pos.marks()) ??
    marks.link.isInSet($pos.nodeAfter?.marks ?? []);
  const href = mark?.attrs.href as string | undefined;
  return href && isSafeHref(href) ? href : null;
}

/** The note a link of the text leads to, if the event's target is in one. */
export const linkedNote = (target: EventTarget | null): string | null =>
  target instanceof Element
    ? (target.closest<HTMLElement>("[data-note-link]")?.dataset.noteLink ??
      null)
    : null;

/** Opens a linked note, or writes it, inside this one, if it is not there. */
export const follow = (notes: NoteBook, id: string, apart = false) => {
  if (notes.titleOf(id) === null) {
    notes.openNew(id);
  } else {
    notes.open(id, apart);
  }
};

/** A click on a link to a note opens it; one of the web needs Cmd (Ctrl). */
export const clicks = (notes: NoteBook | undefined) =>
  new Plugin({
    props: {
      // A link to a note opens it, the cursor staying where it is; with Cmd
      // (Ctrl), in a new tab.
      handleDOMEvents: {
        mousedown: (_view, event) => {
          const linked = notes && linkedNote(event.target);
          if (linked) {
            event.preventDefault();
          }
          return Boolean(linked);
        },
        click: (_view, event) => {
          const linked = notes && linkedNote(event.target);
          if (!linked) {
            return false;
          }
          event.preventDefault();
          follow(notes, linked, event.metaKey || event.ctrlKey);
          return true;
        },
      },
      // Cmd-click (Ctrl-click) follows a link, in a new tab.
      handleClick: (view, pos, event) => {
        if (!(event.metaKey || event.ctrlKey)) {
          return false;
        }
        const href = linkAt(view, pos);
        if (!href) {
          return false;
        }
        window.open(href, "_blank", "noopener,noreferrer");
        return true;
      },
    },
  });
