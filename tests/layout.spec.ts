import { expect, test } from "./app";
import { SCREENS } from "./screens";

// Every page on every screen: nothing out of it, nothing to scroll sideways
// for, controls a finger can press, fields that do not zoom the page in.

const NOTE = `# 🍞 Une note avec un titre assez long pour passer à la ligne

Du texte, [un lien](https://example.com/${"tres-longue-adresse/".repeat(6)}) et unmotinterminable${"abcdefghij".repeat(12)}.

> Une citation.
>
> > Dans une citation.

- une
  - deux
    - trois
      - quatre

- [x] Fait
- [ ] À faire

| Poste | Prix | Remarque | Quand | Qui |
| --- | --: | --- | --- | --- |
| Farine | 2,10 | bien meilleure que l'autre, paraît-il | demain | moi |

\`\`\`js
const longue = "${"ligne de code ".repeat(12)}";
\`\`\`

:::: columns
::: column

À gauche

:::
::: column

À droite

:::
::::

fin`;

const PAGES: [string, string][] = [
  ["the public page", "/"],
  ["the trash", "/notes/trash"],
  ["the security page", "/notes/security"],
  ["the import", "/notes/import"],
];

for (const [name, path] of PAGES) {
  test(`${name} fits`, async ({ app, browser, page }, { project }) => {
    if (path === "/") {
      // Logged in, it leads to a new note.
      const stranger = await browser.newPage({
        ...project.use,
        storageState: { cookies: [], origins: [] },
      });
      await stranger.goto(path);
      await expect(stranger.locator(".ProseMirror")).toBeVisible();
      expect(await sidewaysOf(stranger)).toBe(0);
      await stranger.goto("/login");
      await expect(stranger.getByLabel("Mot de passe")).toBeVisible();
      expect(await sidewaysOf(stranger)).toBe(0);
      expect(await smallFields(stranger)).toEqual([]);
      await stranger.close();
      return;
    }
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await sidewaysOf(page)).toBe(0);
    await app.expectInSight(page.locator("header:visible"));
  });
}

test("a note that holds everything fits", async ({ app, page }) => {
  await app.open(NOTE);
  await expect(app.text.getByText("fin")).toBeVisible();
  expect(await sidewaysOf(page)).toBe(0);
  // Each block stays in the column of the text, or scrolls inside it.
  const out = await app.text.evaluate((text) => {
    const { left, right } = text.getBoundingClientRect();
    return [...text.children]
      .filter((block) => {
        const box = block.getBoundingClientRect();
        return box.left < left - 2 || box.right > right + 2;
      })
      .map((block) => block.tagName);
  });
  expect(out).toEqual([]);
  await page.evaluate(() => scrollTo(0, 0));
  await app.expectInSight(page.locator("header:visible"));
});

test("controls are large enough for a finger", async ({ app, page }) => {
  test.skip(!app.touch, "a mouse is precise");
  await app.open("📌 Note\n\n| a | b |\n| --- | --- |\n| un | deux |");
  const sidebar = page.getByRole("complementary");
  if (!(await sidebar.isVisible())) {
    await app.press(app.menu("Afficher ou masquer les notes"));
  }
  await app.expectInSight(sidebar);
  // Pressed 18px over its middle, or under it, each answers still.
  const missed = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("button, aside a")]
        .filter((control) => control.checkVisibility())
        // A strip along the whole table, which adds a row or a column to it.
        .filter((control) => !control.closest('[role="toolbar"]'))
        .filter((control) => {
          const { bottom, height, left, top, width } =
            control.getBoundingClientRect();
          // Not one half out of the list that scrolls it.
          const list = control.closest("nav")?.getBoundingClientRect();
          if (list && (top < list.top || bottom > list.bottom)) {
            return false;
          }
          const middle = top + height / 2;
          const ends = [middle - 18, middle + 18];
          const reached = (y: number) =>
            document
              .elementFromPoint(left + width / 2, y)
              ?.closest("button, aside a");
          const shows =
            reached(middle) === control &&
            ends.every((y) => y > 0 && y < window.innerHeight);
          return shows && ends.some((y) => reached(y) !== control);
        })
        .map(
          (control) => control.getAttribute("aria-label") ?? control.innerHTML,
        ),
    );
  // Once the drawer has slid in, and its list has come.
  await expect.poll(missed).toEqual([]);
});

test("no field zooms the page in", async ({ app, page }) => {
  test.skip(!app.touch, "only phones zoom in");
  await page.addInitScript(() => {
    localStorage.setItem("settings", '{"size":"s"}');
  });
  await app.open("📌 Note\n\n[lien](https://a.fr)");
  expect(await smallFields(page)).toEqual([]);
  await app.press(app.text.locator(".note-icon"));
  await expect(page.getByLabel("Chercher un emoji")).toBeVisible();
  expect(await smallFields(page)).toEqual([]);
});

test("a screen turned round with the drawer open", async ({ app, page }) => {
  const { height = 0, width = 0 } = page.viewportSize() ?? {};
  test.skip(!app.touch || width > 1024, "only what turns, and has a drawer");
  await app.open("# Une note");
  await app.press(app.menu("Afficher ou masquer les notes"));
  await app.expectInSight(page.getByRole("complementary"));
  await page.setViewportSize({ height: width, width: height });
  if (height < 1024) {
    // Still a drawer: a touch beside it closes it.
    await page.touchscreen.tap(height - 20, width / 2);
  }
  await app.write("Une note");
  await app.type(" tournée");
  await app.expectSaved("# Une note tournée");
  expect(await sidewaysOf(page)).toBe(0);
});

type Page = import("@playwright/test").Page;

/** How far the page scrolls sideways. */
const sidewaysOf = (page: Page) =>
  page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );

/** The fields whose text is under 16px: Safari zooms in on them. */
const smallFields = async (page: Page) =>
  (page.viewportSize()?.width ?? 0) <= SCREENS.large.viewport.width
    ? page.evaluate(() =>
        [
          ...document.querySelectorAll(
            'input:not([type="checkbox"], [type="file"], [hidden]), [contenteditable="true"]',
          ),
        ]
          .filter((field) => field.checkVisibility())
          .filter(
            (field) => Number.parseFloat(getComputedStyle(field).fontSize) < 16,
          )
          .map((field) => field.getAttribute("aria-label") ?? field.tagName),
      )
    : [];
