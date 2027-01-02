import { expect, test } from "./app";

// What floats over the page (lists, menus, sheets) shows whole, wherever it
// is opened and however little a phone's keyboard leaves of the screen.

const LONG = `# Longue note\n\n${Array.from({ length: 30 }, (_, i) => `Ligne ${i + 1} du texte.`).join("\n\n")}`;
const TABLE =
  "# Titre\n\nVoir [le site](https://example.com/une/adresse/assez/longue) puis\n\n| a | b |\n| --- | --- |\n| un | deux |\n\nfin";

const LISTS = [
  ["the blocks", "/", "Blocs"],
  ["the emojis", ":co", "Emojis"],
  ["the notes", "[[", "Notes"],
] as const;

for (const [name, sign] of LISTS) {
  for (const [where, note] of [
    ["a blank note", ""],
    ["a long note", LONG],
  ]) {
    test(`the list of ${name}, in ${where}`, async ({ app, page }) => {
      await app.open(note);
      await app.write();
      await app.keyboard();
      await app.type(...(note ? ["⏎"] : []), sign);
      const list = page.getByRole("listbox");
      await app.expectInSight(list);
      await app.expectClearOfCursor(list);
      // The one chosen with the arrows too, down to the last.
      await app.type("↑");
      const last = list.getByRole("option").last();
      await expect(last).toHaveAttribute("aria-selected", "true");
      await app.expectInSight(last);
    });
  }
}

test("a line of the list, taken with the finger or the mouse", async ({
  app,
  page,
}) => {
  await app.open();
  await app.write();
  await app.keyboard();
  await app.type("/");
  await app.press(page.getByRole("option", { name: "Titre 2" }));
  await expect(app.text).toBeFocused();
  await app.type("Plan");
  await app.expectSaved("## Plan");
});

test("what a link leads to, and its address being changed", async ({
  app,
  page,
}) => {
  await app.open(TABLE);
  await app.write("Voir");
  await app.press(app.text.getByText("le site"));
  await app.keyboard();
  const change = page.getByRole("button", { name: "Modifier" });
  await app.expectInSight(change.locator(".."));
  await app.press(change);
  const field = page.getByLabel("Adresse du lien, ou nom d'une note");
  await expect(field).toBeFocused();
  await app.expectInSight(field);
  // A name, for a note: those it may be (login.setup.ts).
  await field.fill("une autre");
  await app.expectInSight(page.getByRole("listbox", { name: "Notes" }));
  await field.fill("https://example.com");
  await field.press("Enter");
  await expect(app.text).toBeFocused();
  await expect(app.text.getByText("le site")).toHaveAttribute(
    "href",
    "https://example.com",
  );
});

test("the bar over a selection, and a link made from it", async ({
  app,
  page,
}) => {
  await app.open(TABLE);
  await app.write("fin");
  await app.keyboard();
  const bar = page.getByRole("toolbar", { name: "Mise en forme" });
  // A word, then all there is, from the first line to the last.
  for (const first of ["fin", "Voir"]) {
    await app.text.evaluate((text, first) => {
      const lines = [...text.querySelectorAll("p")];
      const start = lines.find((line) => line.textContent?.startsWith(first));
      const end = lines.find((line) => line.textContent === "fin");
      if (start && end) {
        getSelection()?.setBaseAndExtent(start, 0, end, 1);
      }
    }, first);
    await app.expectInSight(bar);
  }
  await app.type("⇢");
  await expect(bar).toBeHidden();
  await app.text.getByText("fin").evaluate((line) => {
    getSelection()?.selectAllChildren(line);
  });
  await app.expectInSight(bar);
  await app.press(bar.getByRole("button", { name: "Gras" }));
  await app.expectSaved(TABLE.replace("fin", "**fin**"));
  await app.press(bar.getByRole("button", { name: "Lien" }));
  await app.expectInSight(page.getByLabel(/Adresse du lien/));
});

for (const label of [
  "Actions de la colonne",
  "Actions de la ligne du tableau",
]) {
  test(`a table: "${label}"`, async ({ app, page }) => {
    await app.open(TABLE);
    await app.write("un");
    await app.keyboard();
    const menu = page.getByRole("menu", { name: label });
    await app.press(app.menu(label));
    await app.expectInSight(menu);
    await app.type("⎋");
    await expect(menu).toBeHidden();
    await app.press(app.menu(label));
    await app.press(page.getByRole("menuitem", { name: /^Insérer/ }).last());
    await expect(menu).toBeHidden();
    await expect(app.text).toBeFocused();
    await expect(app.text.locator("td, th")).toHaveCount(6);
  });
}

test("the handle of a line", async ({ app, page }) => {
  await app.open(TABLE);
  await app.write("fin");
  await app.keyboard();
  const handle = app.menu("Actions de la ligne");
  if (!app.touch) {
    await app.text.getByText("fin").hover();
  }
  await app.press(handle);
  await app.expectInSight(page.getByRole("menu"));
  await app.press(page.getByRole("menuitem", { name: "Dupliquer" }));
  await app.expectSaved(`${TABLE}\n\nfin`);
});

test("the icon of a note", async ({ app, page }) => {
  await app.open("📌 Une note\n\ntexte");
  await app.press(app.text.locator(".note-icon"));
  const sheet = page.getByRole("dialog", { name: "Icône de la note" });
  await app.expectInSight(sheet);
  await app.press(sheet.getByLabel("Chercher un emoji"));
  await app.keyboard();
  await app.expectInSight(sheet);
  await sheet.getByLabel("Chercher un emoji").fill("fusée");
  await app.press(sheet.getByRole("button", { name: "fusée" }));
  await app.expectSaved("🚀 Une note\n\ntexte");
});

test("the menu of the note", async ({ app, page }) => {
  await app.open(TABLE);
  await app.press(app.menu("Menu de la note"));
  await app.expectInSight(page.getByRole("menu"));
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
});

test("the sidebar, its settings, the menu of a note", async ({ app, page }) => {
  const title = `Rangée ${crypto.randomUUID().slice(0, 8)}`;
  await app.open(`# ${title}\n\ntexte`);
  await app.expectSaved(`# ${title}\n\ntexte`);
  const sidebar = await app.sidebar();
  await app.expectInSight(sidebar);
  await app.press(app.menu("Réglages"));
  await app.expectInSight(page.getByRole("menu"));
  // Escape closes the menu alone.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
  await expect(sidebar).toBeInViewport();
  const row = sidebar.getByRole("link", { name: title });
  await row.hover();
  await app.press(app.menu(`Actions : ${title}`));
  await app.expectInSight(page.getByRole("menu"));
  await app.press(page.getByRole("menuitem", { name: "Déplacer…" }));
  const dialog = page.getByRole("dialog");
  await app.keyboard();
  await app.expectInSight(dialog);
});

test("the search, over a phone's keyboard", async ({ app, page }) => {
  const word = `mot${crypto.randomUUID().slice(0, 6)}`;
  await app.open(`# Cherchée\n\nUn ${word} rare.`);
  await app.expectSaved(`# Cherchée\n\nUn ${word} rare.`);
  await app.open();
  await app.sidebar();
  await app.press(app.menu("Rechercher"));
  await app.keyboard();
  const dialog = page.getByRole("dialog");
  await app.expectInSight(dialog);
  await dialog.getByRole("combobox").fill(word);
  const found = dialog.getByRole("option", { name: "Cherchée" });
  await app.expectInSight(found);
  await app.press(found);
  await expect(dialog).toBeHidden();
  await expect(app.text).toContainText(word);
});

test("a message, over a phone's keyboard", async ({ app, page }) => {
  await app.open(TABLE);
  await app.write("fin");
  await app.keyboard();
  if (!app.touch) {
    await app.text.getByText("fin").hover();
  }
  await app.choose("Actions de la ligne", "Supprimer");
  const undo = page.getByRole("button", { name: "Annuler" });
  await app.expectInSight(undo);
  await app.expectSaved(TABLE.replace("\n\nfin", ""));
  await app.press(undo);
  await app.expectSaved(TABLE);
});

test("the bar of words over a phone's keys comes and goes: nothing moves", async ({
  app,
  page,
}) => {
  test.skip(!app.touch, "only a phone has one");
  // As laid out: what slides in as it opens is still on its way.
  const placeOf = (selector: string) =>
    page.locator(selector).evaluate((element) => {
      const { offsetHeight: height, offsetTop: top } = element as HTMLElement;
      return { height, page: scrollY, top };
    });
  for (const [note, keys] of [
    ["", ["/"]],
    [LONG, ["⏎", "/"]],
  ] as const) {
    await app.open(note);
    await app.write();
    await app.keyboard();
    await app.type(...keys);
    const list = page.getByRole("listbox");
    await app.expectInSight(list);
    const before = await placeOf('[role="listbox"]');
    // As tall as it is on an iPhone, held upright or lying down.
    const words = (page.viewportSize()?.height ?? 0) > 500 ? 45 : 27;
    for (const more of [words, 0]) {
      await app.keyboard(true, more);
      expect(await placeOf('[role="listbox"]')).toEqual(before);
      await app.expectInSight(list);
    }
    await app.type("⎋");
  }
  await page.keyboard.press("ControlOrMeta+k");
  const dialog = page.getByRole("dialog");
  await app.expectInSight(dialog);
  const before = await placeOf("dialog[open]");
  await app.keyboard(true, 27);
  expect(await placeOf("dialog[open]")).toEqual(before);
  await app.expectInSight(dialog);
});

test("a link touched low on the screen: what it leads to, over the keyboard", async ({
  app,
  page,
}) => {
  test.skip(!app.touch, "only a phone has one");
  await app.open(
    `${Array.from({ length: 40 }, (_, i) => `- [Lien ${i + 1}](https://example.com/${i + 1}) : annuaire`).join("\n")}\n\nfin`,
  );
  await page.evaluate(() => {
    (document.activeElement as HTMLElement).blur();
    scrollTo(0, 200);
  });
  // The last one whole on the screen, as the keyboard is not there yet.
  const low = (page.viewportSize()?.height ?? 0) - 70;
  const links = await app.text.getByRole("link").all();
  const boxes = await Promise.all(links.map((link) => link.boundingBox()));
  const at = boxes.findLastIndex((box) => box && box.y + box.height < low);
  await links[at].tap();
  await app.keyboard();
  const change = page.getByRole("button", { name: "Modifier" });
  await app.expectInSight(change.locator(".."));
  await app.expectInSight(links[at]);
  await app.expectClearOfCursor(change.locator(".."));
});
