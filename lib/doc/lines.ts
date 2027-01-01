// What a line becomes when a block is chosen for it (SlashMenu.tsx), or typed.

import { setBlockType, splitBlock } from "prosemirror-commands";
import type { Node, NodeType } from "prosemirror-model";
import { liftListItem } from "prosemirror-schema-list";
import {
  type Command,
  EditorState,
  TextSelection,
  type Transaction,
} from "prosemirror-state";
import { canJoin, findWrapping } from "prosemirror-transform";
import type { LineBlock } from "../blocks";
import { schema } from "../markdown/schema";
import { makeColumns } from "./columns";

const { nodes } = schema;

/**
 * The line at `pos` taken out of the lists around it, when it opens a list
 * item (an item opens with a paragraph, not a heading or code); where it is
 * then, or null if it cannot leave.
 */
export function liftOutOfLists(tr: Transaction, pos: number): number | null {
  const steps = tr.steps.length;
  const at = () => tr.mapping.slice(steps).map(pos);
  for (let depth = 0; depth < 8; depth++) {
    const $at = tr.doc.resolve(at());
    if (
      !(
        $at.depth >= 2 &&
        $at.node(-1).type === nodes.list_item &&
        $at.index(-1) === 0
      )
    ) {
      return at();
    }
    const inner = EditorState.create({
      doc: tr.doc,
      selection: TextSelection.create(tr.doc, $at.pos),
    });
    const lifted = liftListItem(nodes.list_item)(inner, (lift) => {
      for (const step of lift.steps) {
        tr.step(step);
      }
    });
    if (!lifted) {
      return null;
    }
  }
  return null;
}

/** The line at `pos` made a paragraph, then a list of `type`, joined above. */
function intoList(
  tr: Transaction,
  pos: number,
  type: NodeType,
  checked: boolean | null,
): boolean {
  const $at = tr.doc.resolve(pos);
  const itemDepth = $at.depth - 1;
  // Already in a list: its type, and the item's box, change.
  if (
    itemDepth >= 1 &&
    $at.node(itemDepth).type === nodes.list_item &&
    $at.index(itemDepth) === 0
  ) {
    const list = $at.node(itemDepth - 1);
    if (list.type !== type) {
      tr.setNodeMarkup($at.before(itemDepth - 1), type, {
        tight: list.attrs.tight,
      });
    }
    tr.setNodeMarkup($at.before(itemDepth), undefined, { checked });
    return true;
  }
  if ($at.parent.type !== nodes.paragraph) {
    tr.setBlockType(pos, pos, nodes.paragraph);
  }
  const range = tr.doc.resolve(pos).blockRange();
  const wrapping = range && findWrapping(range, type);
  if (!(range && wrapping)) {
    return false;
  }
  tr.wrap(range, wrapping);
  tr.setNodeMarkup(range.start + 1, undefined, { checked });
  if (
    tr.doc.resolve(range.start).nodeBefore?.type === type &&
    canJoin(tr.doc, range.start)
  ) {
    tr.join(range.start);
  }
  return true;
}

/**
 * Puts a block in place of the line at `pos`, empty, or after it, and the
 * cursor in what follows it: a rule, a table.
 */
function putBlock(tr: Transaction, pos: number, block: Node, inside: number) {
  const $at = tr.doc.resolve(pos);
  const empty = $at.parent.content.size === 0;
  const at = empty ? $at.before() : $at.after();
  const after = nodes.paragraph.create();
  tr.replaceWith(at, empty ? $at.after() : at, [block, after]);
  tr.setSelection(
    TextSelection.create(
      tr.doc,
      inside >= 0 ? at + inside : at + block.nodeSize + 1,
    ),
  );
}

/**
 * The block chosen after "/": the "/word" goes, and the line becomes the
 * block (or, for a rule or a table, gets it after it). Null when the line
 * cannot.
 */
export function chooseBlock(
  state: EditorState,
  kind: LineBlock,
  from: number,
  to: number,
): Transaction | null {
  const tr = state.tr.delete(from, to);
  if (!tr.doc.resolve(from).parent.isTextblock) {
    return null;
  }
  const heading = { h1: 1, h2: 2, h3: 3 }[kind as "h1" | "h2" | "h3"];
  switch (kind) {
    case "paragraph":
    case "h1":
    case "h2":
    case "h3":
    case "code": {
      const at = liftOutOfLists(tr, from);
      if (at === null) {
        return null;
      }
      const type =
        kind === "paragraph"
          ? nodes.paragraph
          : kind === "code"
            ? nodes.code_block
            : nodes.heading;
      tr.setBlockType(at, at, type, heading ? { level: heading } : {});
      break;
    }
    case "bullet":
      if (!intoList(tr, from, nodes.bullet_list, null)) {
        return null;
      }
      break;
    case "ordered":
      if (!intoList(tr, from, nodes.ordered_list, null)) {
        return null;
      }
      break;
    case "task":
      if (!intoList(tr, from, nodes.bullet_list, false)) {
        return null;
      }
      break;
    case "quote": {
      const range = tr.doc.resolve(from).blockRange();
      const wrapping = range && findWrapping(range, nodes.blockquote);
      if (!(range && wrapping)) {
        return null;
      }
      tr.wrap(range, wrapping);
      break;
    }
    case "rule":
      putBlock(tr, from, nodes.horizontal_rule.create(), -1);
      break;
    case "columns2":
    case "columns3":
      if (!makeColumns(tr, from, kind === "columns2" ? 2 : 3)) {
        return null;
      }
      break;
    case "table": {
      const row = (cell: NodeType) =>
        nodes.table_row.create(null, [
          cell.createAndFill() as Node,
          cell.createAndFill() as Node,
        ]);
      // In the first cell of its header: table, row, cell, text.
      putBlock(
        tr,
        from,
        nodes.table.create(null, [
          row(nodes.table_header),
          row(nodes.table_cell),
        ]),
        3,
      );
      break;
    }
  }
  return tr.scrollIntoView();
}

/** Backspace at the start of a heading, or of an empty block of code: back to text. */
export const resetBlockAtStart: Command = (state, dispatch) => {
  const { $head, empty } = state.selection;
  const { parent } = $head;
  if (
    !empty ||
    $head.parentOffset !== 0 ||
    !(
      parent.type === nodes.heading ||
      (parent.type === nodes.code_block && parent.content.size === 0)
    )
  ) {
    return false;
  }
  return setBlockType(nodes.paragraph)(state, dispatch);
};

/** A line break; not in a heading, one line in Markdown: a new line. */
export const insertHardBreak: Command = (state, dispatch) => {
  if (state.selection.$from.parent.type === nodes.heading) {
    return splitBlock(state, dispatch);
  }
  dispatch?.(
    state.tr.replaceSelectionWith(nodes.hard_break.create()).scrollIntoView(),
  );
  return true;
};
