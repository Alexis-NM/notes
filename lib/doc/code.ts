// The keys of a block of code.

import {
  type Command,
  type EditorState,
  TextSelection,
} from "prosemirror-state";
import { schema } from "../markdown/schema";

const { nodes } = schema;

export const inCode = (state: EditorState) =>
  state.selection.$from.parent.type.spec.code === true;

/** Enter after "```js" alone on a line: a block of code. */
export const fenceOnEnter: Command = (state, dispatch) => {
  const { $head, empty } = state.selection;
  if (!empty || $head.parent.type !== nodes.paragraph) {
    return false;
  }
  const fence = /^```([\w+#-]*)$/.exec($head.parent.textContent);
  if (!fence || $head.parentOffset !== $head.parent.content.size) {
    return false;
  }
  if (dispatch) {
    const start = $head.start();
    const tr = state.tr
      .delete(start, $head.end())
      .setBlockType(start, start, nodes.code_block, { params: fence[1] });
    dispatch(tr.scrollIntoView());
  }
  return true;
};

/** A third Enter at the end of a block of code leaves it. */
export const leaveCodeOnBlankLines: Command = (state, dispatch) => {
  const { $head, empty } = state.selection;
  if (
    !empty ||
    !$head.parent.type.spec.code ||
    $head.parentOffset !== $head.parent.content.size ||
    !$head.parent.textContent.endsWith("\n\n")
  ) {
    return false;
  }
  if (dispatch) {
    const tr = state.tr.delete($head.pos - 2, $head.pos);
    const after = tr.mapping.map($head.after());
    tr.insert(after, nodes.paragraph.create());
    dispatch(
      tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView(),
    );
  }
  return true;
};

/** Tab in code: two spaces, rather than leaving the editor. */
export const indentCode: Command = (state, dispatch) => {
  if (!inCode(state)) {
    return false;
  }
  dispatch?.(state.tr.insertText("  ").scrollIntoView());
  return true;
};

/** Shift-Tab in code: up to two spaces fewer at the start of the line. */
export const outdentCode: Command = (state, dispatch) => {
  if (!inCode(state)) {
    return false;
  }
  const { $from } = state.selection;
  const text = $from.parent.textContent;
  const lineStart = text.lastIndexOf("\n", $from.parentOffset - 1) + 1;
  const spaces = /^ {1,2}/.exec(text.slice(lineStart))?.[0].length ?? 0;
  if (spaces && dispatch) {
    const at = $from.start() + lineStart;
    dispatch(state.tr.delete(at, at + spaces));
  }
  return true;
};
