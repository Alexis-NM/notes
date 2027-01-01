import { expect, test } from "bun:test";
import { TextSelection } from "prosemirror-state";
import { formattingOf, linkedNotes, titleIconOf } from "./reading";
import { find, stateOf } from "./testing";

const ID = "1b4e28ba-2fa1-41d2-883f-0016d3cca427";

test("the emoji that opens the first line is the note's icon", () => {
  const icon = (markdown: string) => titleIconOf(stateOf(markdown).doc);
  expect(icon("# 🍞 Pain")).toEqual({ from: 1, icon: "🍞", to: 4 });
  expect(icon("Pain 🍞")).toEqual({ from: 1, icon: null, to: 1 });
  // A list takes none.
  expect(icon("- 🍞 Pain")).toBeNull();
});

test("the marks told are those of the whole selection", () => {
  const state = stateOf("un **deux *trois*** quatre");
  const select = (from: string, to: string) => {
    const end = find(state.doc, to) + to.length;
    const selection = TextSelection.create(
      state.doc,
      find(state.doc, from),
      end,
    );
    return formattingOf(state.apply(state.tr.setSelection(selection)));
  };
  expect(select("deux", "trois")?.active).toEqual(["strong"]);
  expect(select("trois", "trois")?.active).toEqual(["strong", "em"]);
  expect(select("un", "deux")?.active).toEqual([]);
  expect(formattingOf(state)).toBeNull();
});

test("a note is linked by its title, or under words of their own", () => {
  const { doc } = stateOf(
    `[Semis](/notes/${ID}) et [ceci](/notes/${ID} "Semis"), pas [là](/login)`,
  );
  expect([...linkedNotes(doc)]).toEqual([ID]);
  expect(linkedNotes(stateOf("rien").doc).size).toBe(0);
});
