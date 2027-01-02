import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./app";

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

/** How far the page scrolls sideways. */
const sidewaysOf = (page: Page) =>
  page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );

/**
 * Pressed 18px over its middle, or under it, each control there answers
 * still: a finger is 36px wide at least.
 */
const expectEasy = (where: Locator) =>
  expect
    .poll(() =>
      where.evaluate((where) => {
        const CONTROL = "button, a";
        return [...where.querySelectorAll(CONTROL)]
          .filter((control) => {
            const { height, left, top, width } =
              control.getBoundingClientRect();
            const middle = top + height / 2;
            const answers = (y: number) =>
              document
                .elementFromPoint(left + width / 2, y)
                ?.closest(CONTROL) === control;
            const ends = [middle - 18, middle + 18];
            const shown = (
              control.closest("nav") ?? where
            ).getBoundingClientRect();
            return (
              // Not one half out of what scrolls it.
              answers(middle) &&
              ends.every((y) => y > shown.top && y < shown.bottom) &&
              !ends.every(answers)
            );
          })
          .map(({ ariaLabel, textContent }) => ariaLabel || textContent || "?");
      }),
    )
    .toEqual([]);

for (const [name, path] of [
  ["the trash", "/notes/trash"],
  ["the security page", "/notes/security"],
  ["the import", "/notes/import"],
]) {
  test(`${name} fits`, async ({ app, page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await sidewaysOf(page)).toBe(0);
    await app.expectInSight(page.locator("header:visible"));
  });
}

test.describe("without a session", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("the public page fits", async ({ app, page }) => {
    await page.goto("/");
    await expect(app.text).toBeEditable();
    expect(await sidewaysOf(page)).toBe(0);
    await app.expectInSight(page.locator("header:visible"));
  });

  test("the login fits, its button over the keyboard", async ({
    app,
    page,
  }) => {
    await page.goto("/login");
    const password = page.getByLabel("Mot de passe");
    await app.press(password);
    await app.keyboard();
    await app.expectInSight(password);
    expect(await sidewaysOf(page)).toBe(0);
  });
});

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
  await app.open(
    "📌 Note\n\n[lien](https://a.fr)\n\n| a | b |\n| --- | --- |\n| un | deux |",
  );
  const menu = page.getByRole("menu");
  await expectEasy(page.locator("header:visible"));
  await app.press(app.menu("Menu de la note"));
  await expectEasy(menu);
  await page.keyboard.press("Escape");
  await app.press(app.text.getByText("lien"));
  await expectEasy(app.menu("Modifier").locator(".."));
  await app.press(app.text.getByText("un", { exact: true }));
  await app.press(app.menu("Actions de la colonne"));
  await expectEasy(menu);
  await page.keyboard.press("Escape");
  await expectEasy(await app.sidebar());
  await app.press(app.menu("Réglages"));
  await expectEasy(menu);
});

test("the smallest text does not zoom the page in", async ({ app, page }) => {
  test.skip(!app.touch, "only phones zoom in");
  await page.addInitScript(() => {
    localStorage.setItem("settings", '{"size":"s"}');
  });
  // Said by the page itself (iphone.ts), as for every field of every test.
  await app.open("📌 Note");
  await app.write();
  await app.press(app.text.locator(".note-icon"));
  await app.press(page.getByLabel("Chercher un emoji"));
  await expect(page.getByLabel("Chercher un emoji")).toBeFocused();
});

test("a screen turned round with the drawer open", async ({ app, page }) => {
  const { height = 0, width = 0 } = page.viewportSize() ?? {};
  test.skip(!app.touch || width > 1024, "only what turns, and has a drawer");
  await app.open("# Une note");
  await app.expectInSight(await app.sidebar());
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
