import { describe, expect, test } from "bun:test";
import { schema } from "../markdown/schema";
import {
  fenceOnEnter,
  indentCode,
  leaveCodeOnBlankLines,
  outdentCode,
  textFromCode,
} from "./code";
import { atCursor, markdownOf, press, stateOf } from "./testing";

const { nodes } = schema;

describe("a block of code", () => {
  test("opens on Enter after its fence, alone on its line", () => {
    const fence = "\\`\\`\\`js";
    const after = press(stateOf(fence, { after: "js" }), fenceOnEnter);
    expect(after?.doc.child(0).type.name).toBe("code_block");
    expect(after?.doc.child(0).attrs.params).toBe("js");
    const more = stateOf(`${fence} et plus`, { after: "plus" });
    expect(press(more, fenceOnEnter)).toBeNull();
  });

  test("is text again on Backspace at its start, a line each", () => {
    const code = "```js\nun\n\ndeux\n```";
    const after = press(stateOf(code, { before: "un" }), textFromCode);
    expect(after?.doc.childCount).toBe(3);
    expect(after && atCursor(after)).toBe("un");
    expect(after?.doc.child(2).textContent).toBe("deux");
    expect(press(stateOf(code, { after: "un" }), textFromCode)).toBeNull();
    const item = stateOf("- a\n\n  ```\n  code\n  ```", { before: "code" });
    const back = press(item, textFromCode);
    expect(back && markdownOf(back)).toBe("- a\n\n  code");
  });

  test("is left on a third Enter at its end", () => {
    const state = stateOf("```\nligne\n\n\n```", { after: "ligne\n\n" });
    const after = press(state, leaveCodeOnBlankLines);
    expect(after?.doc.child(0).textContent).toBe("ligne");
    expect(after?.selection.$from.parent.type.name).toBe("paragraph");
    // An empty line is there already: it goes to it, and makes no other.
    const empty = nodes.paragraph.create();
    const more = state.apply(state.tr.insert(state.doc.content.size, empty));
    expect(press(more, leaveCodeOnBlankLines)?.doc.childCount).toBe(2);
    const soon = stateOf("```\nligne\n\n```", { after: "ligne\n" });
    expect(press(soon, leaveCodeOnBlankLines)).toBeNull();
  });

  test("is set back and forth by two spaces", () => {
    const state = stateOf("```\nun\ndeux\n```", { before: "deux" });
    const back = press(state, indentCode);
    expect(back && markdownOf(back)).toBe("```\nun\n  deux\n```");
    const forth = back && press(back, outdentCode);
    expect(forth && markdownOf(forth)).toBe("```\nun\ndeux\n```");
    expect(forth && atCursor(forth)).toBe("deux");
    expect(press(stateOf("texte"), indentCode)).toBeNull();
    expect(press(stateOf("texte"), outdentCode)).toBeNull();
  });
});
