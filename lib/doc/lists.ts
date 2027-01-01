// The keys of a list, and of its tasks.

import { joinTextblockBackward } from "prosemirror-commands";
import type { Node, ResolvedPos } from "prosemirror-model";
import { liftListItem, splitListItem } from "prosemirror-schema-list";
import type { Command } from "prosemirror-state";
import { canJoin, findWrapping } from "prosemirror-transform";
import { isList, schema } from "../markdown/schema";

const { nodes } = schema;

const listItemAround = ($pos: ResolvedPos): Node | null => {
  for (let depth = $pos.depth; depth > 0; depth--) {
    if ($pos.node(depth).type === nodes.list_item) {
      return $pos.node(depth);
    }
  }
  return null;
};

/** Enter in a list: a new item, a task again after a task. */
export const splitItem: Command = (state, dispatch) => {
  const item = listItemAround(state.selection.$from);
  const attrs =
    item && item.attrs.checked !== null ? { checked: false } : undefined;
  return splitListItem(nodes.list_item, attrs)(state, dispatch);
};

/** Backspace at the start of a list item: out of the list, before any joining. */
export const liftItemAtStart: Command = (state, dispatch) => {
  const { $head, empty } = state.selection;
  if (
    !empty ||
    $head.parentOffset !== 0 ||
    $head.depth < 2 ||
    $head.node(-1).type !== nodes.list_item ||
    $head.index(-1) !== 0
  ) {
    return false;
  }
  return liftListItem(nodes.list_item)(state, dispatch);
};

/**
 * Backspace at the start of a paragraph just after a list: the line joins
 * the list's last line, as in any text. ProseMirror would put it back in the
 * list as a new item, which the next Backspace takes out again: an emptied
 * item could never go.
 */
export const joinListAbove: Command = (state, dispatch, view) => {
  const { $head, empty } = state.selection;
  if (
    !empty ||
    $head.parent.type !== nodes.paragraph ||
    $head.parentOffset !== 0
  ) {
    return false;
  }
  const index = $head.index(-1);
  if (!(index > 0 && isList($head.node(-1).child(index - 1).type))) {
    return false;
  }
  const lineEnd = $head.after();
  return joinTextblockBackward(
    state,
    dispatch &&
      ((tr) => {
        // A list the line had split is one again.
        const at = tr.mapping.map(lineEnd);
        const { nodeBefore, nodeAfter } = tr.doc.resolve(at);
        if (
          isList(nodeBefore?.type) &&
          nodeAfter?.type === nodeBefore?.type &&
          canJoin(tr.doc, at)
        ) {
          tr.join(at);
        }
        dispatch(tr);
      }),
    view,
  );
};

/** A task's box, checked or not; outside a task, nothing. */
export const toggleTask: Command = (state, dispatch) => {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type === nodes.list_item && node.attrs.checked !== null) {
      dispatch?.(
        state.tr.setNodeMarkup($from.before(depth), undefined, {
          checked: !node.attrs.checked,
        }),
      );
      return true;
    }
  }
  return false;
};

/** Makes the item a task, or a task an item; a paragraph becomes a task list. */
export const taskList: Command = (state, dispatch) => {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type === nodes.list_item) {
      dispatch?.(
        state.tr.setNodeMarkup($from.before(depth), undefined, {
          checked: node.attrs.checked === null ? false : null,
        }),
      );
      return true;
    }
  }
  const range = $from.blockRange();
  const wrapping = range && findWrapping(range, nodes.bullet_list);
  if (!(range && wrapping)) {
    return false;
  }
  if (dispatch) {
    const tr = state.tr.wrap(range, wrapping);
    dispatch(tr.setNodeMarkup(range.start + 1, undefined, { checked: false }));
  }
  return true;
};
