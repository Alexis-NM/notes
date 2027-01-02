import type { Page } from "@playwright/test";
import { expect, test } from "./app";

// Day and night: the page, and the bars of the browser over it (on a phone,
// the band around its camera), always of the same color.

/** The color the bars take, and that of the page under them. */
const colors = (page: Page) =>
  page.evaluate(() => {
    const tags = [
      ...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'),
    ];
    const first = tags.find(({ media }) => !media || matchMedia(media).matches);
    const paint = document.createElement("i");
    paint.style.color = first?.content ?? "";
    document.body.append(paint);
    const bars = getComputedStyle(paint).color;
    paint.remove();
    return { bars, page: getComputedStyle(document.body).backgroundColor };
  });

const expectAlike = (page: Page, night: boolean) =>
  expect
    .poll(() => colors(page))
    .toEqual(
      night
        ? { bars: "rgb(22, 22, 22)", page: "rgb(22, 22, 22)" }
        : { bars: "rgb(255, 255, 255)", page: "rgb(255, 255, 255)" },
    );

for (const system of ["dark", "light"] as const) {
  test(`chosen against a ${system} system, it holds from note to note`, async ({
    app,
    page,
  }) => {
    await page.emulateMedia({ colorScheme: system });
    const night = system === "dark";
    await app.open("# Une note");
    await app.expectSaved("# Une note");
    await expectAlike(page, night);
    await app.press(page.getByRole("switch", { name: "Nuit" }));
    await expectAlike(page, !night);
    // Another note, without loading the page again, then by loading it.
    const first = page.url();
    await app.choose("Menu de la note", "Nouvelle note");
    await expect(page).not.toHaveURL(first);
    await expect(app.text).toBeEditable();
    await expectAlike(page, !night);
    await page.goBack();
    await expect(page).toHaveURL(first);
    await expectAlike(page, !night);
    await page.reload();
    await expectAlike(page, !night);
    await page.goto("/notes/trash");
    await expectAlike(page, !night);
  });
}

test("not chosen, it follows the system", async ({ app, page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await app.open();
  await expectAlike(page, false);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectAlike(page, true);
});

test("the bars dim with the page under a dialog", async ({ app, page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await app.open();
  await page.keyboard.press("ControlOrMeta+k");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect
    .poll(async () => (await colors(page)).bars)
    .toBe("rgb(186, 186, 186)");
  await page.keyboard.press("Escape");
  await expectAlike(page, false);
});

test("coming back to the app, the bars are told their color again", async ({
  app,
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await app.open();
  await expectAlike(page, true);
  // Long enough after the page came for it to be quiet.
  await page.waitForTimeout(2500);
  const told = await page.evaluate(async () => {
    const tag = document.querySelector('meta[name="theme-color"]');
    const colors: string[] = [];
    const watch = new MutationObserver(() =>
      colors.push(tag?.getAttribute("content") ?? ""),
    );
    watch.observe(tag as Element, { attributes: true });
    // From a site opened in the app, or from another app.
    window.dispatchEvent(new Event("focus"));
    await new Promise((resolve) => setTimeout(resolve, 500));
    watch.disconnect();
    return colors;
  });
  // Another one, then the same: an iPhone does not hear the same alone.
  expect(told.length).toBeGreaterThanOrEqual(2);
  expect(told[0]).not.toBe("#161616");
  expect(told.at(-1)).toBe("#161616");
  await expectAlike(page, true);
});
