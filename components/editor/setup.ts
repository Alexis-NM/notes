// The editor's behaviour, on top of ProseMirror: its plugins, each in a file
// of its own here, and the commands of lib/doc.

import { baseKeymap } from "prosemirror-commands";
import { gapCursor } from "prosemirror-gapcursor";
import { history, isHistoryTransaction } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import type { Node } from "prosemirror-model";
import { Plugin } from "prosemirror-state";
import { tableEditing } from "prosemirror-tables";
import { parseMarkdown } from "@/lib/markdown/parser";
import { needsParagraphAfter, schema } from "@/lib/markdown/schema";
import { clipboard } from "./clipboard";
import { heldUnit, placeholder, titleIcon, vacantColumns } from "./decorations";
import { keys } from "./keys";
import { clicks } from "./links";
import type { NoteBook } from "./noteBook";
import { returnKey, safariCursor } from "./safari";
import { markdownShortcuts, markSelection } from "./shortcuts";
import { closedSuggestion } from "./suggestions";

const { nodes } = schema;

/** A note's Markdown as the editor's document. */
export function documentOf(markdown: string): Node {
  const doc = parseMarkdown(markdown);
  return needsParagraphAfter(doc.lastChild)
    ? doc.copy(doc.content.addToEnd(nodes.paragraph.create()))
    : doc;
}

/** Transactions that bring the server's text, not something typed. */
export const REMOTE = "remote";

/** The last block of a note, if it is an empty line after one that needs it. */
function lineAtTheEnd(doc: Node): Node | null {
  const last = doc.lastChild;
  return last?.type === nodes.paragraph &&
    last.content.size === 0 &&
    doc.childCount > 1 &&
    needsParagraphAfter(doc.child(doc.childCount - 2))
    ? last
    : null;
}

/**
 * After a table, a block of code, columns or a rule at the end: a paragraph
 * to type in. It goes with what called for it: undone with it, or taken
 * away when that is erased, or made text again, if nothing was typed there.
 */
const paragraphAtTheEnd = new Plugin({
  appendTransaction(transactions, old, state) {
    const { doc, selection, tr } = state;
    if (needsParagraphAfter(doc.lastChild)) {
      return tr.insert(doc.content.size, nodes.paragraph.create());
    }
    const line = lineAtTheEnd(old.doc);
    const typed = transactions.every(
      (made) => !(isHistoryTransaction(made) || made.getMeta(REMOTE)),
    );
    const from = doc.content.size - 2;
    return typed &&
      line !== null &&
      doc.lastChild === line &&
      doc.childCount > 1 &&
      !lineAtTheEnd(doc) &&
      selection.to <= from
      ? tr.delete(from, doc.content.size)
      : null;
  },
});

/** Every plugin of the editor, in the order their keys take precedence. */
export function plugins(options: {
  /** Keys for the list that answers what is typed, while one shows: first served. */
  onSuggestionKey: (event: KeyboardEvent) => boolean;
  onLink: () => void;
  /** The notes this one can link, in the private space. */
  notes?: NoteBook;
  placeholder: string;
}) {
  return [
    new Plugin({
      props: {
        handleKeyDown: (_view, event) => options.onSuggestionKey(event),
      },
    }),
    returnKey(),
    closedSuggestion,
    markSelection,
    markdownShortcuts,
    keymap(keys(options.onLink, options.notes)),
    keymap(baseKeymap),
    history(),
    gapCursor(),
    // A table is taken whole, by Backspace after it: a second one erases it.
    tableEditing({ allowTableNodeSelection: true }),
    clipboard(options.notes),
    clicks(options.notes),
    placeholder(options.placeholder),
    titleIcon,
    heldUnit,
    vacantColumns,
    paragraphAtTheEnd,
    safariCursor,
  ];
}
