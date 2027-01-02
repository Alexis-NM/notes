import { expect, test } from "./app";

// A note already written, changed here and there: [what is tried, the note,
// where the cursor goes, what is typed, the note saved].
type Side = "after" | "all" | "before";
const TABLE = "| a | b |\n| --- | --- |\n| un | deux |";
const COLUMNS =
  ":::: columns\n::: column\n\nun\n\n:::\n::: column\n\ndeux\n\n:::\n::::";

const CHANGED: [string, string, [string, Side], string[], string][] = [
  // A selection, replaced
  ["a word typed over", "un mot ici", ["mot", "all"], ["chat"], "un chat ici"],
  [
    "bold typed over",
    "un **mot** ici",
    ["mot", "all"],
    ["chat"],
    "un **chat** ici",
  ],
  ["a word erased", "un mot ici", ["mot ", "all"], ["⌫"], "un ici"],
  [
    "a selection made bold",
    "un mot ici",
    ["mot", "all"],
    ["⌘b"],
    "un **mot** ici",
  ],
  [
    "bold taken off a selection",
    "un **mot** ici",
    ["mot", "all"],
    ["⌘b"],
    "un mot ici",
  ],
  [
    "a selection marked by typing",
    "un mot ici",
    ["mot", "all"],
    ["`"],
    "un `mot` ici",
  ],
  ["all typed over", "un\n\n- deux\n\nfin", ["fin", "after"], ["⌘a", "x"], "x"],
  [
    "all erased",
    `# Titre\n\n${TABLE}\n\nfin`,
    ["fin", "after"],
    ["⌘a", "⌫", "x"],
    "x",
  ],
  // Return, in the middle of something
  [
    "Return in a title",
    "# Bonjour",
    ["Bon", "after"],
    ["⏎"],
    "# Bon\n\n# jour",
  ],
  [
    "Return before a title",
    "# Titre",
    ["Titre", "before"],
    ["⏎"],
    "\u00a0\n\n# Titre",
  ],
  [
    "Return in bold",
    "un **mot** ici",
    ["mo", "after"],
    ["⏎"],
    "un **mo**\n\n**t** ici",
  ],
  [
    "Return in a list",
    "- un\n- deux",
    ["u", "after"],
    ["⏎"],
    "- u\n- n\n- deux",
  ],
  [
    "Return in a task done",
    "- [x] un\n- [ ] deux",
    ["un", "after"],
    ["⏎", "a"],
    "- [x] un\n- [ ] a\n- [ ] deux",
  ],
  [
    "Return in a quote",
    "> bonjour",
    ["bon", "after"],
    ["⏎"],
    "> bon\n>\n> jour",
  ],
  ["Return in code", "```\nab\n```", ["a", "after"], ["⏎"], "```\na\nb\n```"],
  [
    "Return in a column",
    COLUMNS,
    ["un", "after"],
    ["⏎", "x"],
    COLUMNS.replace("un", "un\n\nx"),
  ],
  // Backspace, at the start of something
  [
    "Backspace at a title",
    "a\n\n# Titre",
    ["Titre", "before"],
    ["⌫"],
    "a\n\nTitre",
  ],
  [
    "Backspace at a list",
    "- un\n- deux",
    ["deux", "before"],
    ["⌫"],
    "- un\n\ndeux",
  ],
  [
    "Backspace at a nested item",
    "- un\n  - sous",
    ["sous", "before"],
    ["⌫"],
    "- un\n- sous",
  ],
  ["Backspace at a quote", "> cité", ["cité", "before"], ["⌫"], "cité"],
  ["Backspace at code", "```\ncode\n```", ["code", "before"], ["⌫"], "code"],
  [
    "Backspace at a paragraph",
    "un\n\ndeux",
    ["deux", "before"],
    ["⌫"],
    "undeux",
  ],
  [
    "Backspace after a rule",
    "un\n\n---\n\ndeux",
    ["deux", "before"],
    ["⌫"],
    "un\n\ndeux",
  ],
  [
    "Backspace in a cell, then typing",
    TABLE,
    ["un", "before"],
    ["⌫", "x"],
    TABLE.replace("un", "xun"),
  ],
  ["Backspace at a column", COLUMNS, ["deux", "before"], ["⌫"], "un\n\ndeux"],
  // Signs typed in a text already there
  ["a title from a line", "un plan", ["un", "before"], ["# "], "# un plan"],
  ["a list from a line", "pain", ["pain", "before"], ["- "], "- pain"],
  ["a task from an item", "- pain", ["pain", "before"], ["[ ] "], "- [ ] pain"],
  ["a quote from a line", "mot", ["mot", "before"], ["> "], "> mot"],
  // Emojis and accents
  [
    "an emoji erased whole",
    "fin",
    ["fin", "after"],
    ["👩‍🍳", "⌫", "!"],
    "fin!",
  ],
  ["a flag erased whole", "fin", ["fin", "after"], ["🇫🇷", "⌫", "!"], "fin!"],
  ["an emoji in a title", "# Titre", ["Titre", "after"], [" 🍞"], "# Titre 🍞"],
  // From block to block
  [
    "down from a title, then typing",
    "# A\n\nb",
    ["A", "after"],
    ["↓", "x"],
    "# A\n\nbx",
  ],
  [
    "Tab from cell to cell",
    TABLE,
    ["un", "after"],
    ["→", "x"],
    "| a | b |\n| --- | --- |\n| un | deuxx |",
  ],
  [
    "Tab makes a row",
    TABLE,
    ["deux", "after"],
    ["→", "x"],
    `${TABLE}\n| x |  |`,
  ],
  [
    "an item pushed in, then out, then typing",
    "- un\n- deux",
    ["deux", "before"],
    ["→", "←", "x"],
    "- un\n- xdeux",
  ],
  [
    "an item pushed in",
    "- un\n- deux",
    ["deux", "before"],
    ["→"],
    "- un\n  - deux",
  ],
];

for (const [name, note, [words, side], keys, markdown] of CHANGED) {
  test(name, async ({ app }) => {
    await app.open(note);
    await app.write();
    await app.keyboard();
    await app.select(words, side);
    await app.type(...keys);
    await app.expectSaved(markdown);
  });
}

test("undone and done again, step by step", async ({ app, page }) => {
  await app.open("un");
  await app.write();
  await page.waitForTimeout(600);
  await app.type(" deux");
  await page.waitForTimeout(600);
  await app.type("⏎", "trois");
  await app.expectSaved("un deux\n\ntrois");
  await app.type("⌘z");
  await app.expectSaved("un deux");
  await app.type("⌘z");
  await app.expectSaved("un");
  await app.type("⌘⇧z");
  await app.expectSaved("un deux");
});

test("undone and done again with the arrows of the bar", async ({
  app,
  page,
}) => {
  await app.open();
  const undo = app.menu("Annuler la modification");
  const redo = app.menu("Rétablir la modification");
  await app.write();
  // A blank page stays blank.
  await expect(undo).toBeHidden();
  await app.type("un");
  await expect(redo).toHaveAttribute("aria-disabled", "true");
  await page.waitForTimeout(600);
  await app.type(" deux");
  await app.expectSaved("un deux");
  await app.press(undo);
  await app.expectSaved("un");
  await app.press(redo);
  await app.expectSaved("un deux");
  await expect(redo).toHaveAttribute("aria-disabled", "true");
  // The cursor, and the keyboard of a phone, are still there.
  await expect(app.text).toBeFocused();
  await app.type(" trois");
  await app.expectSaved("un deux trois");
});

test("a word corrected by the phone", async ({ app, page }) => {
  await app.open("# Courses\n\nAcheter du pian");
  await app.write();
  await app.select("pian");
  // As the keyboard does it: the word, then the space after it, at once.
  await page.keyboard.insertText("pain ");
  await app.type("frais");
  await app.expectSaved("# Courses\n\nAcheter du pain frais");
});

test("what is pasted comes as it was", async ({ app, page }) => {
  await app.open("avant");
  await app.write();
  await app.type("⏎");
  await app.paste(
    "<h2>Plan</h2><ul><li>un</li><li><b>deux</b></li></ul><table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table>",
    "text/html",
  );
  await app.expectSaved(
    "avant\n\n## Plan\n\n- un\n- **deux**\n\n| a | b |\n| --- | --- |\n| 1 | 2 |",
  );
  await app.write("un");
  await app.paste("trois");
  await expect(app.text.getByText("untrois")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(app.text.getByText("untrois")).toBeHidden();
});

test("an address pasted on words links them", async ({ app }) => {
  await app.open("voir le site ici");
  await app.write();
  await app.select("le site");
  await app.paste("https://example.com/a");
  await app.expectSaved("voir [le site](https://example.com/a) ici");
});

test("a task ticked while writing leaves the cursor there", async ({
  app,
  page,
}) => {
  await app.open("- [ ] lait\n- [ ] pain\n\nfin");
  await app.write("fin");
  await app.press(page.locator(".task-box:visible").first());
  await expect(app.text).toBeFocused();
  await app.type("!");
  await app.expectSaved("- [x] lait\n- [ ] pain\n\nfin!");
});

test("the line being written stays in sight", async ({ app, page }) => {
  await app.open("# Longue");
  await app.write();
  await app.keyboard();
  for (let line = 1; line <= 24; line++) {
    await app.type("⏎", `Ligne ${line}`);
  }
  const room = await page.evaluate(() => {
    const line = [...document.querySelectorAll(".ProseMirror p")].findLast(
      (p) => p.checkVisibility(),
    );
    const box = line?.getBoundingClientRect();
    const seen = window.visualViewport;
    return box && seen
      ? { above: box.top - 48, below: seen.height - box.bottom }
      : null;
  });
  expect(room?.above).toBeGreaterThan(0);
  expect(room?.below).toBeGreaterThan(3);
});

test("a finger beside a line puts the cursor in it", async ({ app, page }) => {
  await app.open("un plan\n\ndeux lignes\n\nfin");
  const line = await app.text.getByText("deux lignes").boundingBox();
  const { x = 0, y = 0, height = 0 } = line ?? {};
  const beside = [x - 10, y + height / 2] as const;
  await (app.touch
    ? page.touchscreen.tap(...beside)
    : page.mouse.click(...beside));
  await expect(app.text).toBeFocused();
  await page.waitForTimeout(100);
  await app.type("*");
  await expect(app.text.getByText("*deux lignes")).toBeVisible();
});

test("a block of code begun by mistake goes with Backspace", async ({
  app,
}) => {
  await app.open();
  await app.write();
  await app.type("```", "⏎", "⌫", "texte");
  await app.expectSaved("texte");
});

test("what is erased from a menu comes back alone", async ({ app }) => {
  await app.open(`un\n\n${TABLE}`);
  await app.write("deux");
  await app.type("!");
  await app.choose("Actions de la colonne", "Supprimer le tableau");
  // The cursor is where it was, on an empty line.
  await app.expectSaved("un\n\n\u00a0");
  await app.press(app.menu("Annuler"));
  await app.expectSaved(`un\n\n${TABLE.replace("deux", "deux!")}`);
});

test("accents made of two keys", async ({ app, browserName, page }) => {
  test.skip(browserName !== "chromium", "only there can they be imitated");
  const keys = await page.context().newCDPSession(page);
  /** As ^ then e: shown at once, underlined, then settled. */
  const compose = async (first: string, letter: string) => {
    await keys.send("Input.imeSetComposition", {
      selectionEnd: 1,
      selectionStart: 1,
      text: first,
    });
    await page.waitForTimeout(40);
    await keys.send("Input.insertText", { text: letter });
  };
  await app.open();
  await app.write();
  await compose("^", "ê");
  await app.type("tre", "⏎", "- for");
  await compose("^", "ê");
  await app.type("t", "⏎");
  await compose("¨", "ï");
  await app.type("le et **ma");
  await compose("^", "î");
  await app.type("tre** ou ");
  await compose("`", "à");
  await app.expectSaved("être\n\n- forêt\n- ïle et **maître** ou à");
});
