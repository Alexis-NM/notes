import { describe, expect, test } from "bun:test";
import type { EditorState, Transaction } from "prosemirror-state";
import { atCursor, find, markdownOf, stateOf } from "./testing";
import {
  type Drop,
  duplicateUnit,
  moveUnit,
  removeUnit,
  stepUnit,
  type Unit,
  unitAt,
} from "./units";

const unit = (state: EditorState, words: string): Unit => {
  const found = unitAt(state.doc, find(state.doc, words));
  if (!found) {
    throw new Error("No unit there.");
  }
  return found;
};

/** Moves what holds `what` before, after or beside what holds `where`. */
function move(
  markdown: string,
  what: string,
  how: "before" | "after" | "beside",
  where: string,
): string | null {
  const state = stateOf(markdown);
  const target = unit(state, where);
  const drop: Drop =
    how === "beside"
      ? {
          kind: "beside",
          pos: state.doc.resolve(target.from + 1).before(1),
        }
      : { kind: "between", pos: how === "before" ? target.from : target.to };
  const tr = moveUnit(state, unit(state, what), drop);
  if (!tr) {
    return null;
  }
  tr.doc.check();
  expect(atCursor(tr)).toStartWith(what);
  return markdownOf(tr);
}

const run = (markdown: string, words: string, by: -1 | 1): string | null => {
  const state = stateOf(markdown);
  const tr = stepUnit(state, unit(state, words), by);
  tr?.doc.check();
  return tr && markdownOf(tr);
};

describe("unitAt", () => {
  test("takes an item with what is under it, else the block", () => {
    const state = stateOf("# Titre\n\n- un\n  - sous\n- deux\n\n> cité\n\n---");
    expect(unit(state, "Titre").node.type.name).toBe("heading");
    expect(unit(state, "un").node.textContent).toBe("unsous");
    expect(unit(state, "sous").node.textContent).toBe("sous");
    expect(unit(state, "cité").node.type.name).toBe("blockquote");
    const rule = state.doc.content.size - 1;
    expect(unitAt(state.doc, rule)?.node.type.name).toBe("horizontal_rule");
  });

  test("takes a block of a column, never the columns", () => {
    const state = stateOf(
      ":::: columns\n::: column\n\ngauche\n\n:::\n::: column\n\n- droite\n\n:::\n::::",
    );
    expect(unit(state, "gauche").node.type.name).toBe("paragraph");
    expect(unit(state, "droite").node.type.name).toBe("list_item");
    expect(unitAt(state.doc, 1)).toBeNull();
  });
});

describe("moveUnit", () => {
  test("puts a block between two others", () => {
    const note = "un\n\ndeux\n\ntrois";
    expect(move(note, "trois", "before", "un")).toBe("trois\n\nun\n\ndeux");
    expect(move(note, "un", "after", "deux")).toBe("deux\n\nun\n\ntrois");
    expect(move(note, "un", "before", "deux")).toBeNull();
    expect(move(note, "un", "after", "un")).toBeNull();
  });

  test("puts an item elsewhere in its list, with what is under it", () => {
    const list = "- [ ] un\n  - sous\n- [x] deux\n- [ ] trois";
    expect(move(list, "un", "after", "trois")).toBe(
      "- [x] deux\n- [ ] trois\n- [ ] un\n  - sous",
    );
    expect(move(list, "trois", "before", "sous")).toBe(
      "- [ ] un\n  - [ ] trois\n  - sous\n- [x] deux",
    );
    expect(move(list, "sous", "after", "deux")).toBe(
      "- [ ] un\n- [x] deux\n- sous\n- [ ] trois",
    );
  });

  test("never puts an item inside itself", () => {
    expect(move("- un\n  - sous\n- deux", "un", "before", "sous")).toBeNull();
  });

  test("an item out of its list keeps its kind, and joins one beside it", () => {
    expect(move("1. un\n2. deux\n\ntexte", "un", "after", "texte")).toBe(
      "1. deux\n\ntexte\n\n1. un",
    );
    expect(move("- a\n- b\n\ntexte\n\n- c", "a", "after", "texte")).toBe(
      "- b\n\ntexte\n\n- a\n- c",
    );
    // The list it leaves empty goes, and those around the hole join.
    expect(move("- a\n\ntexte\n\n- c", "texte", "after", "c")).toBe(
      "- a\n- c\n\ntexte",
    );
    expect(move("> - seul\n\ntexte", "seul", "after", "texte")).toBe(
      "texte\n\n- seul",
    );
  });

  test("a block in a list cuts it, and the numbers go on", () => {
    expect(
      move("1. un\n2. deux\n3. trois\n\ntexte", "texte", "after", "un"),
    ).toBe("1. un\n\ntexte\n\n2. deux\n3. trois");
    expect(move("- un\n- deux\n\n## Titre", "Titre", "before", "un")).toBe(
      "## Titre\n\n- un\n- deux",
    );
  });

  test("puts side by side a block and the one dropped on its right", () => {
    const columns = (...texts: string[]) =>
      `:::: columns\n${texts.map((text) => `::: column\n\n${text}\n\n:::`).join("\n")}\n::::`;
    expect(move("un\n\ndeux\n\ntrois", "trois", "beside", "un")).toBe(
      `${columns("un", "trois")}\n\ndeux`,
    );
    expect(move("- un\n- deux", "deux", "beside", "un")).toBe(
      columns("- un", "- deux"),
    );
    expect(
      move(`${columns("un", "deux")}\n\ntrois`, "trois", "beside", "un"),
    ).toBe(null);
    // The last of a column leaves it to be filled.
    const state = stateOf(`${columns("un", "deux")}\n\ntrois`);
    const tr = moveUnit(state, unit(state, "deux"), {
      kind: "between",
      pos: state.doc.content.size,
    }) as Transaction;
    tr.doc.check();
    expect(tr.doc.child(0).child(1).textContent).toBe("");
    expect(markdownOf(tr)).toEndWith("trois\n\ndeux");
  });

  test("adds a column beside one, four at most", () => {
    const state = stateOf(
      ":::: columns\n::: column\n\nun\n\n:::\n::: column\n\ndeux\n\n:::\n::::\n\ntrois\n\nquatre\n\ncinq",
    );
    const add = (from: EditorState, words: string, column: number) => {
      const set = from.doc.child(0);
      let pos = 1;
      for (let i = 0; i < column; i++) {
        pos += set.child(i).nodeSize;
      }
      return moveUnit(from, unit(from, words), { kind: "beside", pos });
    };
    const three = state.apply(add(state, "trois", 0) as Transaction);
    expect(three.doc.child(0).childCount).toBe(3);
    expect(three.doc.child(0).child(1).textContent).toBe("trois");
    const four = three.apply(add(three, "quatre", 2) as Transaction);
    expect(four.doc.child(0).child(3).textContent).toBe("quatre");
    expect(add(four, "cinq", 0)).toBeNull();
  });

  test("a block beside itself stays where it is", () => {
    expect(move("un\n\ndeux", "un", "beside", "un")).toBeNull();
    expect(move("- seul\n\ndeux", "seul", "beside", "seul")).toBeNull();
  });
});

describe("stepUnit", () => {
  test("goes one place up or down, and stops at the ends", () => {
    expect(run("un\n\ndeux", "deux", -1)).toBe("deux\n\nun");
    expect(run("un\n\ndeux", "un", 1)).toBe("deux\n\nun");
    expect(run("un\n\ndeux", "un", -1)).toBeNull();
    expect(run("- un\n- deux\n- trois", "trois", -1)).toBe(
      "- un\n- trois\n- deux",
    );
    // A block goes over a whole list.
    expect(run("- un\n- deux\n\ntexte", "texte", -1)).toBe(
      "texte\n\n- un\n- deux",
    );
  });

  test("takes an item out of its list at its ends", () => {
    expect(run("- un\n  - sous\n- deux", "sous", -1)).toBe(
      "- sous\n- un\n- deux",
    );
    expect(run("- un\n  - sous\n- deux", "sous", 1)).toBe(
      "- un\n- sous\n- deux",
    );
    expect(run("texte\n\n- un\n- deux", "un", -1)).toBe(
      "- un\n\ntexte\n\n- deux",
    );
    expect(run("- un\n- deux", "un", -1)).toBeNull();
  });
});

describe("duplicateUnit and removeUnit", () => {
  test("write a unit again under itself, and take it out", () => {
    const state = stateOf("- un\n  - sous\n- deux");
    const twice = duplicateUnit(state, unit(state, "un"));
    expect(markdownOf(twice)).toBe("- un\n  - sous\n- un\n  - sous\n- deux");
    expect(markdownOf(removeUnit(state, unit(state, "un")))).toBe("- deux");
    const alone = stateOf("seul");
    const gone = removeUnit(alone, unit(alone, "seul"));
    gone.doc.check();
    expect(markdownOf(gone)).toBe("");
  });
});
