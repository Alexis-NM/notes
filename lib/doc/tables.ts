// The tables of a note, as Markdown has them: a row of headers, then rows of
// one line of text each. Changes make a new table from the old one, with its
// first row as the header whatever moved.

import type { Node, ResolvedPos } from "prosemirror-model";
import {
  type Command,
  type EditorState,
  TextSelection,
  type Transaction,
} from "prosemirror-state";
import { CellSelection } from "prosemirror-tables";
import { schema } from "../markdown/schema";

const { nodes } = schema;

export interface Cell {
  column: number;
  row: number;
}

export type Align = "center" | "left" | "right" | null;

/** The table a position is in, where it starts, and the cell there. */
export interface TablePlace {
  cell: Cell;
  node: Node;
  pos: number;
}

export function tableAround($pos: ResolvedPos): TablePlace | null {
  for (let depth = $pos.depth; depth > 0; depth--) {
    if ($pos.node(depth).type === nodes.table) {
      return {
        cell: {
          column: $pos.depth > depth ? $pos.index(depth + 1) : 0,
          row: $pos.index(depth),
        },
        node: $pos.node(depth),
        pos: $pos.before(depth),
      };
    }
  }
  return null;
}

const emptyCell = (align: Align = null) => nodes.table_cell.create({ align });

/** The cells, row by row, as many in each. */
function rowsOf(table: Node): Node[][] {
  const rows: Node[][] = [];
  table.forEach((row) => {
    rows.push(Array.from({ length: row.childCount }, (_, i) => row.child(i)));
  });
  const width = Math.max(1, ...rows.map((row) => row.length));
  return rows.map((row) =>
    Array.from({ length: width }, (_, i) => row[i] ?? emptyCell()),
  );
}

const alignOf = (rows: Node[][], column: number): Align =>
  rows[0]?.[column]?.attrs.align ?? null;

/** Rows as a table; null when nothing is left of it. */
function tableOf(rows: Node[][]): Node | null {
  if (!rows[0]?.length) {
    return null;
  }
  return nodes.table.create(
    null,
    rows.map((cells, row) =>
      nodes.table_row.create(
        null,
        cells.map(({ attrs, content }) =>
          (row === 0 ? nodes.table_header : nodes.table_cell).create(
            { align: attrs.align },
            content,
          ),
        ),
      ),
    ),
  );
}

const inserted = <T>(list: T[], at: number, item: T) => [
  ...list.slice(0, at),
  item,
  ...list.slice(at),
];

function moved<T>(list: T[], from: number, to: number): T[] {
  const others = list.filter((_, i) => i !== from);
  return inserted(others, to, list[from]);
}

export function addRow(table: Node, at: number): Node | null {
  const rows = rowsOf(table);
  const row = (rows[0] ?? []).map((_, i) => emptyCell(alignOf(rows, i)));
  return tableOf(inserted(rows, at, row));
}

export const addColumn = (table: Node, at: number): Node | null =>
  tableOf(rowsOf(table).map((row) => inserted(row, at, emptyCell())));

export const removeRow = (table: Node, at: number): Node | null =>
  tableOf(rowsOf(table).filter((_, i) => i !== at));

export const removeColumn = (table: Node, at: number): Node | null =>
  tableOf(rowsOf(table).map((row) => row.filter((_, i) => i !== at)));

export const moveRow = (table: Node, from: number, to: number): Node | null =>
  tableOf(moved(rowsOf(table), from, to));

export const moveColumn = (
  table: Node,
  from: number,
  to: number,
): Node | null => tableOf(rowsOf(table).map((row) => moved(row, from, to)));

export const alignColumn = (
  table: Node,
  column: number,
  align: Align,
): Node | null =>
  tableOf(
    rowsOf(table).map((row) =>
      row.map((cell, i) =>
        i === column ? cell.type.create({ align }, cell.content) : cell,
      ),
    ),
  );

/** The end of the text of a cell, in the table that starts at `pos`. */
function cellEnd(table: Node, pos: number, { column, row }: Cell): number {
  let at = pos + 1;
  for (let i = 0; i < row; i++) {
    at += table.child(i).nodeSize;
  }
  at++;
  for (let i = 0; i < column; i++) {
    at += table.child(row).child(i).nodeSize;
  }
  return at + table.child(row).child(column).nodeSize - 1;
}

const clamp = (value: number, max: number) => Math.max(0, Math.min(value, max));

/** The cursor at the end of a cell, or of the nearest one there is. */
function toCell(tr: Transaction, table: Node, pos: number, cell: Cell) {
  const row = clamp(cell.row, table.childCount - 1);
  const column = clamp(cell.column, table.child(row).childCount - 1);
  return tr
    .setSelection(
      TextSelection.create(tr.doc, cellEnd(table, pos, { column, row })),
    )
    .scrollIntoView();
}

/**
 * Puts a table in place of the one at `pos`, with the cursor in a cell; or
 * takes it out, with null, for an empty line.
 */
export function changeTable(
  state: EditorState,
  pos: number,
  table: Node | null,
  cell: Cell,
): Transaction {
  const old = state.doc.nodeAt(pos);
  const end = pos + (old?.nodeSize ?? 0);
  if (table) {
    return toCell(state.tr.replaceWith(pos, end, table), table, pos, cell);
  }
  const tr = state.tr.replaceWith(pos, end, nodes.paragraph.create());
  return tr
    .setSelection(TextSelection.create(tr.doc, pos + 1))
    .scrollIntoView();
}

/** Tab, Shift-Tab: the next cell or the one before; past the last, a row more. */
export const crossCells =
  (by: -1 | 1): Command =>
  (state, dispatch) => {
    const place = tableAround(state.selection.$head);
    if (!place) {
      return false;
    }
    const { cell, node, pos } = place;
    const width = node.child(cell.row).childCount;
    const next = cell.row * width + cell.column + by;
    const row = Math.floor(next / width);
    if (next < 0) {
      // Not out of the note: the focus stays in the table.
      return true;
    }
    const to = { column: next - row * width, row };
    dispatch?.(
      row < node.childCount
        ? toCell(state.tr, node, pos, to)
        : changeTable(state, pos, addRow(node, row), to),
    );
    return true;
  };

/** Enter, Shift-Enter: the cell below, in a new row past the last, or above. */
export const stepRow =
  (by: -1 | 1): Command =>
  (state, dispatch) => {
    const place = tableAround(state.selection.$head);
    if (!place) {
      return false;
    }
    const { cell, node, pos } = place;
    const to = { column: cell.column, row: cell.row + by };
    dispatch?.(
      to.row < node.childCount
        ? toCell(state.tr, node, pos, to)
        : changeTable(state, pos, addRow(node, to.row), to),
    );
    return true;
  };

/** Backspace in a table with nothing in it, or on all its cells: it goes. */
export const eraseTable: Command = (state, dispatch) => {
  const { selection } = state;
  const place = tableAround(selection.$head);
  if (!place) {
    return false;
  }
  const all =
    selection instanceof CellSelection &&
    selection.isColSelection() &&
    selection.isRowSelection();
  // Of anything: an image has no text.
  const empty =
    selection.empty &&
    rowsOf(place.node).every((row) =>
      row.every((cell) => cell.content.size === 0),
    );
  if (!(all || empty)) {
    return false;
  }
  dispatch?.(changeTable(state, place.pos, null, place.cell));
  return true;
};

/** What a line holds between its pipes, its links and marks kept. */
function cellsOf(line: Node): Node[][] {
  const cells: Node[][] = [[]];
  line.forEach((node) => {
    const parts = node.isText ? (node.text ?? "").split("|") : [];
    if (!node.isText) {
      cells.at(-1)?.push(node);
    }
    parts.forEach((part, i) => {
      if (i > 0) {
        cells.push([]);
      }
      if (part) {
        cells.at(-1)?.push(schema.text(part, node.marks));
      }
    });
  });
  // Without the spaces around what each holds.
  return cells.map((cell) =>
    cell.flatMap((node, i) => {
      let text = node.text ?? "";
      text = i === 0 ? text.trimStart() : text;
      text = i === cell.length - 1 ? text.trimEnd() : text;
      return !node.isText
        ? [node]
        : text
          ? [schema.text(text, node.marks)]
          : [];
    }),
  );
}

/** Enter after `| a | b |` alone on a line: a table with these headers. */
export const tableFromLine: Command = (state, dispatch) => {
  const { $head, empty } = state.selection;
  const { parent } = $head;
  if (
    !empty ||
    parent.type !== nodes.paragraph ||
    $head.parentOffset !== parent.content.size
  ) {
    return false;
  }
  const parts = cellsOf(parent);
  const cells =
    parts[0].length === 0 && parts.at(-1)?.length === 0
      ? parts.slice(1, -1)
      : [];
  const at = $head.before();
  const index = $head.index(-1);
  if (
    cells.length < 2 ||
    parent.children.some((node) => node.type === nodes.hard_break) ||
    !$head.node(-1).canReplaceWith(index, index + 1, nodes.table)
  ) {
    return false;
  }
  const table = tableOf([
    cells.map((cell) => nodes.table_header.create(null, cell)),
    cells.map(() => emptyCell()),
  ]);
  if (table && dispatch) {
    const tr = state.tr.replaceWith(at, $head.after(), table);
    dispatch(toCell(tr, table, at, { column: 0, row: 1 }));
  }
  return true;
};
