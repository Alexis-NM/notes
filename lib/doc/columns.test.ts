import { describe, expect, test } from "bun:test";
import type { Command, EditorState, Transaction } from "prosemirror-state";
import {
  crossColumns,
  dissolveColumns,
  leaveColumn,
  makeColumns,
} from "./columns";
import { atCursor, find, markdownOf, stateOf } from "./testing";

const columns = (...texts: string[]) =>
  `:::: columns\n${texts
    .map((text) => `::: column\n\n${text}\n\n:::`)
    .join("\n")}\n::::`;

function run(state: EditorState, command: Command): EditorState | null {
  let after: EditorState | null = null;
  const done = command(state, (tr: Transaction) => {
    tr.doc.check();
    after = state.apply(tr);
  });
  expect(done).toBe(after !== null);
  return after;
}

describe("makeColumns", () => {
  test("takes the line into the first, the cursor in the next", () => {
    const state = stateOf("avant\n\nligne\n\naprès");
    const tr = state.tr;
    expect(makeColumns(tr, find(state.doc, "ligne"), 3)).toBe(true);
    tr.doc.check();
    expect(tr.doc.child(1).childCount).toBe(3);
    expect(tr.doc.child(1).child(0).textContent).toBe("ligne");
    expect(tr.selection.$from.index(1)).toBe(1);
    expect(tr.doc.child(0).textContent + tr.doc.child(2).textContent).toBe(
      "avantaprès",
    );
  });

  test("on an empty line, starts in the first; from a list, goes after it", () => {
    const blank = stateOf("");
    const tr = blank.tr;
    expect(makeColumns(tr, 1, 2)).toBe(true);
    expect(tr.selection.$from.index(1)).toBe(0);
    const list = stateOf("- un\n- deux\n\naprès");
    const after = list.tr;
    expect(makeColumns(after, find(list.doc, "un"), 2)).toBe(true);
    after.doc.check();
    expect(after.doc.child(0).childCount).toBe(2);
    expect(after.doc.child(1).type.name).toBe("columns");
  });

  test("never inside others", () => {
    const state = stateOf(columns("un", "deux"));
    expect(makeColumns(state.tr, find(state.doc, "un"), 2)).toBe(false);
  });
});

describe("leaveColumn", () => {
  test("puts a column at the end of the one before", () => {
    const state = stateOf(columns("un", "deux", "trois"), { before: "deux" });
    const after = run(state, leaveColumn) as EditorState;
    expect(markdownOf(after)).toBe(columns("un\n\ndeux", "trois"));
    expect(atCursor(after)).toBe("deux");
  });

  test("leaves no column alone", () => {
    const state = stateOf(`${columns("un", "deux")}\n\naprès`, {
      before: "deux",
    });
    const after = run(state, leaveColumn) as EditorState;
    expect(markdownOf(after)).toBe("un\n\ndeux\n\naprès");
    expect(atCursor(after)).toBe("deux");
  });

  test("takes an empty one away, back to the end of the one before", () => {
    const state = stateOf(columns("un", "", "trois"));
    const empty = state.doc.child(0).child(0).nodeSize + 3;
    const at = state.apply(
      state.tr.setSelection(
        // biome-ignore lint/suspicious/noExplicitAny: the constructor of the current selection.
        (state.selection.constructor as any).create(state.doc, empty),
      ),
    );
    const after = run(at, leaveColumn) as EditorState;
    expect(markdownOf(after)).toBe(columns("un", "trois"));
    expect(after.selection.$from.parent.textContent).toBe("un");
    expect(atCursor(after)).toBe("");
  });

  test("undoes them all from the start of the first", () => {
    const state = stateOf(columns("un", "deux", "trois"), { before: "un" });
    const after = run(state, leaveColumn) as EditorState;
    expect(markdownOf(after)).toBe("un\n\ndeux\n\ntrois");
    expect(atCursor(after)).toBe("un");
  });

  test("leaves the rest of the text to Backspace", () => {
    for (const cursor of [{ after: "un" }, { before: "suite" }]) {
      const state = stateOf(columns("un\n\nsuite", "deux"), cursor);
      expect(run(state, leaveColumn)).toBeNull();
    }
    expect(run(stateOf("un", { before: "un" }), leaveColumn)).toBeNull();
  });
});

describe("crossColumns", () => {
  test("goes to the end of the next, then out", () => {
    const state = stateOf(`${columns("un", "deux")}\n\naprès`, {
      before: "un",
    });
    const second = run(state, crossColumns(1)) as EditorState;
    expect(second.selection.$from.parent.textContent).toBe("deux");
    expect(atCursor(second)).toBe("");
    const out = run(second, crossColumns(1)) as EditorState;
    expect(atCursor(out)).toBe("après");
    const back = run(second, crossColumns(-1)) as EditorState;
    expect(back.selection.$from.parent.textContent).toBe("un");
  });
});

describe("dissolveColumns", () => {
  test("writes them one under another, without the empty ones", () => {
    const state = stateOf(`${columns("un", "", "- trois")}\n\naprès`);
    const tr = state.tr;
    dissolveColumns(tr, 0);
    tr.doc.check();
    expect(markdownOf(tr)).toBe("un\n\n- trois\n\naprès");
  });
});
