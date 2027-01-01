// What the tools around the text read in it: its icon, the marks of what is
// selected, the notes it links.

import type { Node } from "prosemirror-model";
import { type EditorState, TextSelection } from "prosemirror-state";
import { schema } from "../markdown/schema";
import { iconSpan, noteIdOf } from "../notes";

const { marks, nodes } = schema;

/** The note's first line, as a place for an icon. */
export interface TitleIcon {
  /** The emoji opening it, if any. */
  icon: string | null;
  /** Where its text starts. */
  from: number;
  /** Where its icon ends, the spaces after it included (`from` without one). */
  to: number;
}

/**
 * The first line of the note, when a paragraph or a heading (a list or a
 * block of code takes no icon), and the emoji opening it.
 */
export function titleIconOf(doc: Node): TitleIcon | null {
  const first = doc.firstChild;
  if (first?.type !== nodes.paragraph && first?.type !== nodes.heading) {
    return null;
  }
  const text = first.firstChild;
  const span = text?.isText ? iconSpan(text.text ?? "") : null;
  return { from: 1, icon: span?.icon ?? null, to: 1 + (span?.length ?? 0) };
}

/** A selection of text, and the marks that cover the whole of it. */
export interface Formatting {
  active: string[];
  from: number;
  to: number;
}

const FORMATS = () => [
  marks.strong,
  marks.em,
  marks.strike,
  marks.highlight,
  marks.code,
  marks.link,
];

/** The text selected, outside code, and its marks; null without. */
export function formattingOf(state: EditorState): Formatting | null {
  const { selection } = state;
  if (
    selection.empty ||
    !(selection instanceof TextSelection) ||
    selection.$from.parent.type.spec.code ||
    selection.$to.parent.type.spec.code
  ) {
    return null;
  }
  const { from, to } = selection;
  const active = FORMATS()
    .filter((type) => {
      let text = false;
      let all = true;
      state.doc.nodesBetween(from, to, (node) => {
        if (node.isText) {
          text = true;
          all &&= type.isInSet(node.marks) !== undefined;
        }
      });
      return text && all;
    })
    .map((type) => type.name);
  return { active, from, to };
}

export const sameFormatting = (a: Formatting | null, b: Formatting | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.from === b.from &&
    a.to === b.to &&
    a.active.join() === b.active.join());

/** The notes a document links, by themselves or under words of their own. */
export function linkedNotes(doc: Node): Set<string> {
  const ids = new Set<string>();
  doc.descendants((node) => {
    if (node.type === nodes.note_link) {
      ids.add(node.attrs.id);
    }
    const link = marks.link.isInSet(node.marks);
    const id = link && noteIdOf(link.attrs.href);
    if (id) {
      ids.add(id);
    }
  });
  return ids;
}
