// For the tests of this folder: notes written in Markdown, and the places in
// them found by their words.

import type { Node } from "prosemirror-model";
import { type Command, EditorState, TextSelection } from "prosemirror-state";
import { parseMarkdown } from "../markdown/parser";
import { serializeMarkdown } from "../markdown/serializer";

/** The position right before some words. */
export function find(doc: Node, words: string): number {
  let found = -1;
  doc.descendants((node, pos) => {
    const index = found < 0 && node.isText ? node.text?.indexOf(words) : -1;
    if (index !== undefined && index >= 0) {
      found = pos + index;
    }
    return found < 0;
  });
  if (found < 0) {
    throw new Error(`"${words}" is not in the document.`);
  }
  return found;
}

/** An editor's state on a note, its cursor before (or after) some words. */
export function stateOf(
  markdown: string,
  cursor?: { after?: string; before?: string },
): EditorState {
  const doc = parseMarkdown(markdown);
  const { after, before } = cursor ?? {};
  const at =
    after !== undefined
      ? find(doc, after) + after.length
      : before !== undefined
        ? find(doc, before)
        : 0;
  return EditorState.create({
    doc,
    selection: TextSelection.near(doc.resolve(at)),
  });
}

/** What a key does: the state after it, or null when it leaves it to another. */
export function press(state: EditorState, key: Command): EditorState | null {
  let after = state;
  const taken = key(state, (tr) => {
    tr.doc.check();
    after = state.apply(tr);
  });
  return taken ? after : null;
}

export const markdownOf = (state: { doc: Node }) =>
  serializeMarkdown(state.doc);

/** What is right after the cursor, to tell where it is. */
export const atCursor = (state: {
  doc: Node;
  selection: { from: number };
}): string => {
  const $from = state.doc.resolve(state.selection.from);
  return $from.parent.textBetween(
    $from.parentOffset,
    $from.parent.content.size,
  );
};
