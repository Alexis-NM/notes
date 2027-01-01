// Columns side by side in a note: made, crossed with the keys, and undone.

import type { Node } from "prosemirror-model";
import {
  type Command,
  TextSelection,
  type Transaction,
} from "prosemirror-state";
import { schema } from "../markdown/schema";
import { columnsAround } from "./units";

const { nodes } = schema;

/** Whether a column is still to be filled. */
export const isBlank = (column: Node) =>
  column.childCount === 1 &&
  column.firstChild?.type === nodes.paragraph &&
  column.firstChild.content.size === 0;

const childrenOf = (node: Node): Node[] =>
  Array.from({ length: node.childCount }, (_, i) => node.child(i));

/** What a column holds; nothing when it is still to be filled. */
const blocksOf = (column: Node) => (isBlank(column) ? [] : childrenOf(column));

const sizeOf = (blocks: Node[]) =>
  blocks.reduce((size, block) => size + block.nodeSize, 0);

/**
 * Puts columns in place of the line at `pos`, which goes into the first; or
 * after what holds it, a list or a quote. The cursor goes to the first empty
 * one. Not inside other columns.
 */
export function makeColumns(
  tr: Transaction,
  pos: number,
  count: number,
): boolean {
  const $pos = tr.doc.resolve(pos);
  if (columnsAround($pos) || $pos.depth === 0) {
    return false;
  }
  const line = $pos.depth === 1 ? $pos.node(1) : null;
  const first = line?.content.size ? line : null;
  const columns = nodes.columns.create(
    null,
    Array.from({ length: count }, (_, i) =>
      nodes.column.create(
        null,
        i === 0 && first ? first : nodes.paragraph.create(),
      ),
    ),
  );
  const at = line ? $pos.before(1) : $pos.after(1);
  tr.replaceWith(at, line ? $pos.after(1) : at, columns);
  const filled = first ? columns.child(0).nodeSize : 0;
  // Inside the columns, the column, its paragraph.
  tr.setSelection(TextSelection.create(tr.doc, at + 3 + filled));
  return true;
}

/** The columns at `pos` as plain blocks, one under another. */
export function dissolveColumns(tr: Transaction, pos: number) {
  const columns = tr.doc.nodeAt(pos);
  if (columns?.type === nodes.columns) {
    const blocks = childrenOf(columns).flatMap(blocksOf);
    tr.replaceWith(
      pos,
      pos + columns.nodeSize,
      blocks.length > 0 ? blocks : nodes.paragraph.create(),
    );
  }
}

/**
 * Backspace at the very start of a column: what it holds goes to the end of
 * the one before, and the column with it; one column left is none. In the
 * first one, the columns are undone.
 */
export const leaveColumn: Command = (state, dispatch) => {
  const { $head, empty } = state.selection;
  const around = columnsAround($head);
  if (!(empty && around) || $head.parentOffset > 0) {
    return false;
  }
  const { index, node, pos } = around;
  const depth = state.doc.resolve(pos).depth + 2;
  if ($head.depth !== depth + 1 || $head.index(depth) > 0) {
    return false;
  }
  if (!dispatch) {
    return true;
  }
  const columns = childrenOf(node).map(blocksOf);
  const [own] = columns.splice(index, 1);
  const before = columns[index - 1];
  /** Where the cursor goes, in what is put in place of the columns. */
  let cursor = 0;
  let undone = columns.length < 2;
  if (before) {
    cursor =
      columns
        .slice(0, index - 1)
        .reduce((size, blocks) => size + sizeOf(blocks), 0) + sizeOf(before);
    before.push(...own);
  } else if (own.length > 0) {
    columns.unshift(own);
    undone = true;
  }
  const { tr } = state;
  if (undone) {
    const blocks = columns.flat();
    tr.replaceWith(
      pos,
      pos + node.nodeSize,
      blocks.length > 0 ? blocks : nodes.paragraph.create(),
    );
  } else {
    tr.replaceWith(
      pos,
      pos + node.nodeSize,
      nodes.columns.create(
        null,
        columns.map((blocks) =>
          nodes.column.createAndFill(null, blocks),
        ) as Node[],
      ),
    );
    // Past the edge of the set, and those of the columns before.
    const passed = Math.max(0, index - 1);
    const blanks = columns
      .slice(0, passed)
      .filter((blocks) => blocks.length === 0).length;
    cursor += 2 + passed * 2 + blanks * 2;
  }
  // At the start of what it held; if nothing, at the end of what is before.
  const $cursor = tr.doc.resolve(pos + cursor);
  dispatch(
    tr
      .setSelection(
        TextSelection.near($cursor, own.length > 0 || !before ? 1 : -1),
      )
      .scrollIntoView(),
  );
  return true;
};

/** Tab in a column, outside its lists: to the next one, then out of them. */
export const crossColumns =
  (by: -1 | 1): Command =>
  (state, dispatch) => {
    const { $head } = state.selection;
    const around = columnsAround($head);
    if (!around) {
      return false;
    }
    const { index, node, pos } = around;
    if ($head.depth !== state.doc.resolve(pos).depth + 3) {
      return false;
    }
    let to = pos + 1;
    for (let i = 0; i < index + by; i++) {
      to += node.child(i).nodeSize;
    }
    const inside = index + by >= 0 && index + by < node.childCount;
    const $to = state.doc.resolve(
      inside
        ? to + node.child(index + by).nodeSize - 1
        : by > 0
          ? pos + node.nodeSize
          : pos,
    );
    dispatch?.(
      state.tr
        .setSelection(TextSelection.near($to, inside ? -1 : by))
        .scrollIntoView(),
    );
    return true;
  };
