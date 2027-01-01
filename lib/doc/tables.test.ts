import { describe, expect, test } from "bun:test";
import type { Node } from "prosemirror-model";
import {
  type Command,
  type EditorState,
  Selection,
  type Transaction,
} from "prosemirror-state";
import { CellSelection } from "prosemirror-tables";
import {
  addColumn,
  addRow,
  alignColumn,
  changeTable,
  crossCells,
  eraseTable,
  moveColumn,
  moveRow,
  removeColumn,
  removeRow,
  stepRow,
  tableAround,
  tableFromLine,
} from "./tables";
import { atCursor, markdownOf, stateOf } from "./testing";

const TABLE = "| a | b |\n| :-- | --: |\n| 1 | 2 |\n| 3 | 4 |";

const written = (table: Node | null) =>
  table && markdownOf({ doc: table.type.schema.node("doc", null, table) });

const table = (markdown = TABLE) => stateOf(markdown).doc.child(0);

function run(state: EditorState, command: Command): EditorState | null {
  let after: EditorState | null = null;
  command(state, (tr: Transaction) => {
    tr.doc.check();
    after = state.apply(tr);
  });
  return after;
}

describe("changes to a table", () => {
  test("add a row or a column, aligned as the rest", () => {
    expect(written(addRow(table(), 1))).toBe(
      "| a | b |\n| :-- | --: |\n|  |  |\n| 1 | 2 |\n| 3 | 4 |",
    );
    expect(addRow(table(), 1)?.child(1).child(1).attrs.align).toBe("right");
    expect(written(addColumn(table(), 2))).toBe(
      "| a | b |  |\n| :-- | --: | --- |\n| 1 | 2 |  |\n| 3 | 4 |  |",
    );
  });

  test("keep the first row as the header, whatever goes or comes", () => {
    const headers = (node: Node | null) =>
      node?.child(0).child(0).type.name === "table_header" &&
      node?.child(1).child(0).type.name === "table_cell";
    for (const changed of [
      addRow(table(), 0),
      removeRow(table(), 0),
      moveRow(table(), 2, 0),
    ]) {
      expect(headers(changed)).toBe(true);
    }
    expect(written(removeRow(table(), 0))).toBe(
      "| 1 | 2 |\n| :-- | --: |\n| 3 | 4 |",
    );
    expect(written(moveRow(table(), 2, 0))).toBe(
      "| 3 | 4 |\n| :-- | --: |\n| a | b |\n| 1 | 2 |",
    );
  });

  test("move and align a column with its cells", () => {
    expect(written(moveColumn(table(), 0, 1))).toBe(
      "| b | a |\n| --: | :-- |\n| 2 | 1 |\n| 4 | 3 |",
    );
    expect(written(alignColumn(table(), 0, "center"))).toStartWith(
      "| a | b |\n| :-: | --: |",
    );
  });

  test("leave nothing of a table without its last row or column", () => {
    const one = table("| a |\n| --- |");
    expect(removeRow(one, 0)).toBeNull();
    expect(removeColumn(one, 0)).toBeNull();
    const state = stateOf("| a |\n| --- |\n\naprès");
    const tr = changeTable(state, 0, null, { column: 0, row: 0 });
    tr.doc.check();
    expect(tr.doc.child(0).type.name).toBe("paragraph");
  });
});

describe("the keys in a table", () => {
  test("Tab goes cell by cell, and adds a row after the last", () => {
    const state = stateOf(TABLE, { before: "a" });
    const next = run(state, crossCells(1)) as EditorState;
    expect(next.selection.$from.parent.textContent).toBe("b");
    expect(atCursor(next)).toBe("");
    const below = run(next, crossCells(1)) as EditorState;
    expect(below.selection.$from.parent.textContent).toBe("1");
    const last = run(stateOf(TABLE, { before: "4" }), crossCells(1));
    expect(last?.doc.child(0).childCount).toBe(4);
    expect(tableAround((last as EditorState).selection.$from)?.cell).toEqual({
      column: 0,
      row: 3,
    });
    const back = run(next, crossCells(-1)) as EditorState;
    expect(back.selection.$from.parent.textContent).toBe("a");
  });

  test("Enter goes down the column, and adds a row under the last", () => {
    const state = stateOf(TABLE, { before: "2" });
    const below = run(state, stepRow(1)) as EditorState;
    expect(below.selection.$from.parent.textContent).toBe("4");
    const added = run(below, stepRow(1)) as EditorState;
    expect(added.doc.child(0).childCount).toBe(4);
    expect(tableAround(added.selection.$from)?.cell).toEqual({
      column: 1,
      row: 3,
    });
    const up = run(below, stepRow(-1)) as EditorState;
    expect(up.selection.$from.parent.textContent).toBe("2");
    expect(run(stateOf("texte"), stepRow(1))).toBeNull();
  });

  test("Backspace takes away a table that is empty, or all selected", () => {
    const empty = stateOf("|  |  |\n| --- | --- |\n|  |  |\n\naprès");
    expect(markdownOf(run(empty, eraseTable) as EditorState)).toBe(
      "\u00a0\n\naprès",
    );
    const full = stateOf(TABLE);
    expect(run(full, eraseTable)).toBeNull();
    const last =
      full.doc.child(0).nodeSize -
      2 -
      full.doc.child(0).child(2).child(1).nodeSize;
    const all = full.apply(
      full.tr.setSelection(CellSelection.create(full.doc, 2, last)),
    );
    expect(run(all, eraseTable)?.doc.textContent).toBe("");
  });

  test("Enter makes a table of a line written as one", () => {
    const state = stateOf("\\| Nom \\| Prix \\|", { after: "Prix |" });
    const after = run(state, tableFromLine) as EditorState;
    expect(markdownOf(after)).toBe("| Nom | Prix |\n| --- | --- |\n|  |  |");
    expect(tableAround(after.selection.$from)?.cell).toEqual({
      column: 0,
      row: 1,
    });
    expect(run(stateOf("a | b", { after: "b" }), tableFromLine)).toBeNull();
  });

  test("and keeps the links, the marks and the images of that line", () => {
    const id = "1b4e28ba-2fa1-41d2-883f-0016d3cca427";
    const line = `[Courses](/notes/${id})`;
    const state = stateOf(
      `\\| ${line} \\| **gras** ou non \\| ![s](https://example.com/a.png) \\|`,
    );
    const end = state.apply(state.tr.setSelection(Selection.atEnd(state.doc)));
    const after = run(end, tableFromLine) as EditorState;
    expect(markdownOf(after)).toBe(
      `| ${line} | **gras** ou non | ![s](https://example.com/a.png) |\n| --- | --- | --- |\n|  |  |  |`,
    );
  });

  test("Backspace leaves a table that holds only an image", () => {
    const state = stateOf(
      "|  | ![s](https://example.com/a.png) |\n| --- | --- |\n|  |  |",
    );
    expect(run(state, eraseTable)).toBeNull();
  });
});
