import { describe, expect, test } from "bun:test";
import {
  joinListAbove,
  liftItemAtStart,
  splitItem,
  taskList,
  toggleTask,
} from "./lists";
import { atCursor, markdownOf, press, stateOf } from "./testing";

describe("Backspace after a list", () => {
  test("joins the line to the last one of the list", () => {
    const state = stateOf("- un\n- deux\n\ntrois", { before: "trois" });
    const after = press(state, joinListAbove);
    expect(after && markdownOf(after)).toBe("- un\n- deuxtrois");
    expect(after && atCursor(after)).toBe("trois");
  });

  test("makes one list again of the two the line kept apart", () => {
    const state = stateOf("- un\n\nmilieu\n\n- deux", { before: "milieu" });
    const after = press(state, joinListAbove);
    expect(after && markdownOf(after)).toBe("- unmilieu\n- deux");
  });

  test("is not for a line after something else, nor for its middle", () => {
    const before = stateOf("un\n\ndeux", { before: "deux" });
    expect(press(before, joinListAbove)).toBeNull();
    const inside = stateOf("- un\n\ndeux", { after: "de" });
    expect(press(inside, joinListAbove)).toBeNull();
  });
});

describe("an item", () => {
  test("is followed by another on Enter, a task by one to do", () => {
    const task = press(stateOf("- [x] fait", { after: "fait" }), splitItem);
    expect(task && markdownOf(task)).toBe("- [x] fait\n- [ ]");
    const plain = press(stateOf("- un deux", { after: "un" }), splitItem);
    expect(plain && markdownOf(plain)).toStartWith("- un\n- ");
  });

  test("leaves its list on Backspace at its start", () => {
    const state = stateOf("- un\n- deux", { before: "deux" });
    const after = press(state, liftItemAtStart);
    expect(after && markdownOf(after)).toBe("- un\n\ndeux");
    expect(press(stateOf("- un", { after: "u" }), liftItemAtStart)).toBeNull();
  });
});

describe("a task", () => {
  test("is checked and unchecked, wherever the cursor is in it", () => {
    const state = stateOf("- [ ] lait\n  - dessous", { after: "la" });
    const done = press(state, toggleTask);
    expect(done && markdownOf(done)).toStartWith("- [x] lait");
    const again = done && press(done, toggleTask);
    expect(again && markdownOf(again)).toStartWith("- [ ] lait");
    expect(press(stateOf("- lait", { after: "la" }), toggleTask)).toBeNull();
  });

  test("is made of a line or of an item, and an item of a task", () => {
    const made = (markdown: string) => {
      const after = press(stateOf(markdown, { before: "lait" }), taskList);
      return after && markdownOf(after);
    };
    expect(made("lait")).toBe("- [ ] lait");
    expect(made("- lait")).toBe("- [ ] lait");
    expect(made("- [x] lait")).toBe("- lait");
  });
});
