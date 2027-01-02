import { expect, test } from "./app";

// What is typed is what is saved, with the keys of a computer and with those
// of a phone: [what is tried, what is typed, the Markdown saved].
//
// Two things of Safari are not seen here, no script bringing them about: the
// cursor it loses after the first letter of an empty line (safariCursor,
// components/editor/safari.ts), and its corrections. They are tried by hand
// (README.md, "Sur un vrai iPhone").
const TYPED: [string, string[], string][] = [
  ["a title, then text", ["# Courses", "⏎", "du pain"], "# Courses\n\ndu pain"],
  ["a smaller title", ["## Plan", "⏎", "suite"], "## Plan\n\nsuite"],
  ["a list", ["- un", "⏎", "deux", "⏎", "trois"], "- un\n- deux\n- trois"],
  ["the end of a list", ["- un", "⏎", "⏎", "fin"], "- un\n\nfin"],
  ["a numbered list", ["1. un", "⏎", "deux"], "1. un\n2. deux"],
  ["tasks", ["[ ] lait", "⏎", "pain"], "- [ ] lait\n- [ ] pain"],
  [
    "a list in a list",
    ["- un", "⏎", "→", "sous", "⏎", "←", "deux"],
    "- un\n  - sous\n- deux",
  ],
  [
    "a quote",
    ["> cité", "⏎", "encore", "⏎", "⏎", "fin"],
    "> cité\n>\n> encore\n\nfin",
  ],
  ["bold", ["un **gras** ici"], "un **gras** ici"],
  ["italic", ["un *penché* ici"], "un *penché* ici"],
  ["struck", ["un ~~barré~~ ici"], "un ~~barré~~ ici"],
  ["highlighted", ["un ==fluo== ici"], "un ==fluo== ici"],
  ["code in a line", ["un `code` ici"], "un `code` ici"],
  ["a link", ["[site](https://a.fr) ok"], "[site](https://a.fr) ok"],
  [
    "a block of code",
    ["```js", "⏎", "a = 1", "⏎", "b = 2"],
    "```js\na = 1\nb = 2\n```",
  ],
  [
    "the end of a block of code",
    ["```", "⏎", "a", "⏎", "⏎", "⏎", "fin"],
    "```\na\n```\n\nfin",
  ],
  ["a rule", ["avant", "⏎", "---", "après"], "avant\n\n---\n\naprès"],
  [
    "a rule, its hyphens joined by a phone",
    ["avant", "⏎", "—-", "après"],
    "avant\n\n---\n\naprès",
  ],
  [
    "a table",
    ["| a | b |", "⏎", "un", "→", "deux"],
    "| a | b |\n| --- | --- |\n| un | deux |",
  ],
  [
    "down a table with Return",
    ["| a | b |", "⏎", "un", "⏎", "deux"],
    "| a | b |\n| --- | --- |\n| un |  |\n| deux |  |",
  ],
  ["a line break", ["un", "⇧⏎", "deux"], "un\\\ndeux"],
  [
    "blank lines",
    ["# T", "⏎", "⏎", "⏎", "fin"],
    "# T\n\n\u00a0\n\n\u00a0\n\nfin",
  ],
  ["a title erased", ["# T", "⌫", "⌫", "x"], "x"],
  [
    "two lines joined",
    ["un", "⏎", "deux", "⌫", "⌫", "⌫", "⌫", "⌫", "x"],
    "unx",
  ],
  ["a title from the slash", ["/titre", "⏎", "Plan"], "# Plan"],
  ["tasks from the slash", ["/tâches", "⏎", "lait"], "- [ ] lait"],
  ["accents and quotes", ["été, œuf « ça » — à ñ"], "été, œuf « ça » — à ñ"],
];

for (const [name, keys, markdown] of TYPED) {
  test(`typing ${name}`, async ({ app }) => {
    await app.open();
    await app.write();
    await app.keyboard();
    await app.type(...keys);
    await app.expectSaved(markdown);
  });
}

test("typing an emoji by its name", async ({ app }) => {
  await app.open();
  await app.write();
  await app.type(":pain");
  // Their names come with the first colon.
  await expect(app.page.getByRole("option", { name: "pain" })).toBeVisible();
  await app.type("⏎", " frais");
  await app.expectSaved("🍞 frais");
});
