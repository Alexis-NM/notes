import { describe, expect, test } from "bun:test";
import {
  fenceOnEnter,
  indentCode,
  leaveCodeOnBlankLines,
  outdentCode,
} from "./code";
import { atCursor, markdownOf, press, stateOf } from "./testing";

describe("a block of code", () => {
  test("opens on Enter after its fence, alone on its line", () => {
    const fence = "\\`\\`\\`js";
    const after = press(stateOf(fence, { after: "js" }), fenceOnEnter);
    expect(after?.doc.child(0).type.name).toBe("code_block");
    expect(after?.doc.child(0).attrs.params).toBe("js");
    const more = stateOf(`${fence} et plus`, { after: "plus" });
    expect(press(more, fenceOnEnter)).toBeNull();
  });

  test("is left on a third Enter at its end", () => {
    const state = stateOf("```\nligne\n\n\n```", { after: "ligne\n\n" });
    const after = press(state, leaveCodeOnBlankLines);
    expect(after?.doc.child(0).textContent).toBe("ligne");
    expect(after?.selection.$from.parent.type.name).toBe("paragraph");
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
