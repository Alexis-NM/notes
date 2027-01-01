import { describe, expect, test } from "bun:test";
import type { LineBlock } from "../blocks";
import { chooseBlock, insertHardBreak, resetBlockAtStart } from "./lines";
import { atCursor, find, markdownOf, press, stateOf } from "./testing";

/** The block chosen for the line where "/x" is typed. */
function choose(markdown: string, kind: LineBlock): string | null {
  const state = stateOf(markdown, { after: "/x" });
  const from = find(state.doc, "/x");
  const tr = chooseBlock(state, kind, from, from + 2);
  tr?.doc.check();
  return tr && markdownOf(tr);
}

describe("a block chosen after a slash", () => {
  test("takes the place of the line", () => {
    expect(choose("Plan/x", "h2")).toBe("## Plan");
    expect(choose("# Plan/x", "paragraph")).toBe("Plan");
    expect(choose("Plan/x", "quote")).toBe("> Plan");
    expect(choose("Plan/x", "bullet")).toBe("- Plan");
    expect(choose("Plan/x", "ordered")).toBe("1. Plan");
    expect(choose("Plan/x", "task")).toBe("- [ ] Plan");
    expect(choose("Plan/x", "code")).toBe("```\nPlan\n```");
  });

  test("goes on with the list above", () => {
    expect(choose("- un\n\ndeux/x", "bullet")).toBe("- un\n- deux");
  });

  test("changes the list it is in, or leaves it for a title", () => {
    expect(choose("- un\n- deux/x", "ordered")).toBe("1. un\n2. deux");
    expect(choose("- un\n- deux/x\n- trois", "h1")).toBe(
      "- un\n\n# deux\n\n- trois",
    );
  });

  test("comes after a line that says something, in place of an empty one", () => {
    expect(choose("Plan/x", "rule")).toBe("Plan\n\n---");
    expect(choose("/x", "rule")).toBe("---");
    expect(choose("/x", "table")).toBe("|  |  |\n| --- | --- |\n|  |  |");
  });

  test("lays columns, the line in the first", () => {
    const lines = choose("Plan/x", "columns2")?.split("\n").filter(Boolean);
    expect(lines).toEqual(
      [":::: columns", "::: column", "Plan", ":::"].concat([
        "::: column",
        ":::",
        "::::",
      ]),
    );
  });
});

describe("the keys of a line", () => {
  test("Backspace at the start of a title makes it text again", () => {
    const state = stateOf("## Plan", { before: "Plan" });
    const after = press(state, resetBlockAtStart);
    expect(after && markdownOf(after)).toBe("Plan");
    const text = stateOf("Plan", { before: "Plan" });
    expect(press(text, resetBlockAtStart)).toBeNull();
  });

  test("Shift-Enter breaks the line, and starts another after a title", () => {
    const line = press(stateOf("un deux", { after: "un " }), insertHardBreak);
    expect(line && markdownOf(line)).toBe("un \\\ndeux");
    const title = press(
      stateOf("# un deux", { after: "un " }),
      insertHardBreak,
    );
    expect(title?.doc.childCount).toBe(2);
    expect(title && atCursor(title)).toBe("deux");
  });
});
