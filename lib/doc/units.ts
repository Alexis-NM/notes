// What the hand of the editor takes and moves: one block of the note, or one
// item of a list with what is under it. Each change is a transaction, made
// from the document alone: the mouse, the menu and the keys share them.

import type { Node, NodeType, ResolvedPos } from "prosemirror-model";
import {
  type EditorState,
  TextSelection,
  type Transaction,
} from "prosemirror-state";
import { canJoin } from "prosemirror-transform";
import { isList, schema } from "../markdown/schema";

const { nodes } = schema;

export interface Unit {
  from: number;
  node: Node;
  to: number;
}

/** Where a unit is put down. */
export type Drop =
  /** Between two blocks, or two items. */
  | { kind: "between"; pos: number }
  /** To the right of the block, or of the column, that starts there. */
  | { kind: "beside"; pos: number };

/** Side by side, more would be too narrow to read. */
const COLUMNS_MAX = 4;

/** Whether what `type` holds are the blocks of the note, one under another. */
const holdsBlocks = (type: NodeType) =>
  type === nodes.doc || type === nodes.column;

/** The item, or else the block, at a position; null between columns. */
export function unitAt(doc: Node, pos: number): Unit | null {
  const $pos = doc.resolve(pos);
  for (let depth = $pos.depth; depth > 0; depth--) {
    const node = $pos.node(depth);
    if (
      node.type === nodes.list_item ||
      (holdsBlocks($pos.node(depth - 1).type) && node.type !== nodes.columns)
    ) {
      return { from: $pos.before(depth), node, to: $pos.after(depth) };
    }
  }
  // Right before a block no cursor enters: a rule.
  const node = $pos.nodeAfter;
  return node?.isAtom && holdsBlocks($pos.parent.type)
    ? { from: pos, node, to: pos + node.nodeSize }
    : null;
}

/** The set of columns a position is in, and which one. */
export function columnsAround(
  $pos: ResolvedPos,
): { index: number; node: Node; pos: number } | null {
  for (let depth = $pos.depth; depth > 0; depth--) {
    if ($pos.node(depth).type === nodes.columns) {
      return {
        index: $pos.index(depth),
        node: $pos.node(depth),
        pos: $pos.before(depth),
      };
    }
  }
  return null;
}

/** Two lists of a kind left side by side become one, as Markdown reads them. */
function joinLists(tr: Transaction, pos: number) {
  const { nodeAfter, nodeBefore } = tr.doc.resolve(pos);
  if (
    nodeBefore &&
    isList(nodeBefore.type) &&
    nodeAfter?.type === nodeBefore.type &&
    canJoin(tr.doc, pos)
  ) {
    tr.join(pos);
  }
}

/**
 * Takes a unit out: the list or the quote it leaves empty goes with it; the
 * note, or a column, keeps an empty line.
 */
function takeOut(tr: Transaction, from: number, to: number) {
  let $from = tr.doc.resolve(from);
  let end = to;
  while ($from.parent.childCount === 1 && !holdsBlocks($from.parent.type)) {
    end = $from.after();
    $from = tr.doc.resolve($from.before());
  }
  if ($from.parent.childCount === 1) {
    tr.replaceWith($from.pos, end, nodes.paragraph.create());
  } else {
    tr.delete($from.pos, end);
    joinLists(tr, $from.pos);
  }
}

/** The unit as a block: an item needs its list around it. */
function asBlock(doc: Node, unit: Unit): Node {
  if (unit.node.type !== nodes.list_item) {
    return unit.node;
  }
  const list = doc.resolve(unit.from).parent;
  return list.type.create({ ...list.attrs, order: 1 }, unit.node);
}

/** Puts a unit between two blocks or two items; where it is then. */
function putBetween(tr: Transaction, unit: Unit, pos: number): number | null {
  const $pos = tr.doc.resolve(pos);
  const { parent } = $pos;
  if (isList(parent.type) && unit.node.type !== nodes.list_item) {
    // A block in a list cuts it in two.
    if (!$pos.nodeBefore) {
      return putBetween(tr, unit, $pos.before());
    }
    if (!$pos.nodeAfter) {
      return putBetween(tr, unit, $pos.after());
    }
    tr.split(pos);
    if (parent.type === nodes.ordered_list) {
      tr.setNodeAttribute(pos + 1, "order", parent.attrs.order + $pos.index());
    }
    return putBetween(tr, unit, pos + 1);
  }
  const node = isList(parent.type) ? unit.node : asBlock(tr.doc, unit);
  const index = $pos.index();
  if (!parent.canReplaceWith(index, index, node.type)) {
    return null;
  }
  tr.insert(pos, node);
  return pos;
}

/** Puts the cursor at the start of the text at or after `pos`. */
const select = (tr: Transaction, pos: number) =>
  tr.setSelection(
    TextSelection.near(tr.doc.resolve(Math.min(pos, tr.doc.content.size)), 1),
  );

/** The unit put elsewhere; null when it cannot go there, or is there. */
export function moveUnit(
  state: EditorState,
  unit: Unit,
  drop: Drop,
): Transaction | null {
  const { tr } = state;
  if (drop.kind === "between") {
    if (drop.pos >= unit.from && drop.pos <= unit.to) {
      return null;
    }
    const at = putBetween(tr, unit, drop.pos);
    if (at === null) {
      return null;
    }
    const steps = tr.steps.length;
    takeOut(tr, tr.mapping.map(unit.from, 1), tr.mapping.map(unit.to, -1));
    let moved = tr.mapping.slice(steps).map(at, 1);
    // An item put beside a list, as one of its own, joins it: above, then
    // below.
    if (isList(tr.doc.resolve(moved).nodeAfter?.type)) {
      const size = tr.doc.nodeAt(moved)?.nodeSize ?? 0;
      joinLists(tr, moved + size);
      const joined = tr.steps.length;
      joinLists(tr, moved);
      moved = tr.mapping.slice(joined).map(moved, -1);
    }
    select(tr, moved + 1);
  } else {
    const target = tr.doc.nodeAt(drop.pos);
    if (!target || (drop.pos >= unit.from && drop.pos < unit.to)) {
      return null;
    }
    const block = asBlock(tr.doc, unit);
    const beside = nodes.column.create(null, block);
    takeOut(tr, unit.from, unit.to);
    const { deletedAfter, pos } = tr.mapping.mapResult(drop.pos);
    const kept = tr.doc.nodeAt(pos);
    const $pos = tr.doc.resolve(pos);
    if (deletedAfter || !kept) {
      // The target was the unit, and nothing else.
      return null;
    }
    const end = pos + kept.nodeSize;
    if (kept.type === nodes.column) {
      if ($pos.parent.childCount >= COLUMNS_MAX) {
        return null;
      }
      tr.insert(end, beside);
      select(tr, end + 2);
    } else if ($pos.parent.type === nodes.doc && kept.type !== nodes.columns) {
      tr.replaceWith(
        pos,
        end,
        nodes.columns.create(null, [nodes.column.create(null, kept), beside]),
      );
      // Past the first column: its two edges, and the one of the set.
      select(tr, end + 5);
    } else {
      return null;
    }
  }
  return tr.doc.eq(state.doc) ? null : tr.scrollIntoView();
}

/** Where a unit goes, one place up or down; null at the end of the way. */
function nextPlace(doc: Node, unit: Unit, by: -1 | 1): number | null {
  const $from = doc.resolve(unit.from);
  /** Past the neighbour of what starts at `$at`, in its parent. */
  const past = ($at: ResolvedPos): number | null => {
    const { parent } = $at;
    const index = $at.index();
    if (by < 0) {
      return index > 0 ? $at.pos - parent.child(index - 1).nodeSize : null;
    }
    return index + 1 < parent.childCount
      ? $at.pos +
          parent.child(index).nodeSize +
          parent.child(index + 1).nodeSize
      : null;
  };
  const beside = past($from);
  if (beside !== null || !isList($from.parent.type)) {
    return beside;
  }
  // At an end of its list: out of it, past the item or the block there.
  const $list = doc.resolve($from.before());
  if ($list.parent.type === nodes.list_item) {
    return by < 0 ? $list.before() : $list.after();
  }
  return past($list);
}

/** The unit one place up or down, out of its list at its ends. */
export function stepUnit(
  state: EditorState,
  unit: Unit,
  by: -1 | 1,
): Transaction | null {
  const pos = nextPlace(state.doc, unit, by);
  return pos === null ? null : moveUnit(state, unit, { kind: "between", pos });
}

/** The unit again, under itself, with the cursor in the copy. */
export function duplicateUnit(state: EditorState, unit: Unit): Transaction {
  const tr = state.tr.insert(unit.to, unit.node);
  return select(tr, unit.to + 1).scrollIntoView();
}

export function removeUnit(state: EditorState, unit: Unit): Transaction {
  const { tr } = state;
  takeOut(tr, unit.from, unit.to);
  return select(tr, Math.max(0, unit.from - 1)).scrollIntoView();
}
