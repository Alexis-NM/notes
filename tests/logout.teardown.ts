import { expect, test } from "./app";

// The last thing done with the session of all the tests: leaving it leaves
// nothing of the notes on the device.
test("logs out, leaving nothing behind", async ({ app, context, page }) => {
  const path = await app.open("# Secrète\n\nun mot à moi");
  await app.expectSaved("# Secrète\n\nun mot à moi");
  await app.open("# Une autre, par-dessus");
  await app.expectSaved("# Une autre, par-dessus");
  const session = await context.cookies();
  await app.sidebar();
  await app.choose("Réglages", "Se déconnecter");
  await expect(page).toHaveURL(/\/login$/);
  expect(await context.cookies()).toEqual([]);
  const left = await page.evaluate(async () => {
    const pages: string[] = [];
    for (const name of await caches.keys()) {
      const kept = await (await caches.open(name)).keys();
      pages.push(...kept.map(({ url }) => new URL(url).pathname));
    }
    return { pages, storage: Object.keys({ ...localStorage }) };
  });
  expect(left.pages.filter((url) => url.startsWith("/notes"))).toEqual([]);
  expect(left.storage).not.toContain("drafts");
  expect(left.storage).not.toContain("open-folders");

  // Nor does the way back show it, nor the cookie it had open it again.
  await page.goBack();
  await expect(page.getByLabel("Mot de passe")).toBeVisible();
  await expect(page.getByText("un mot à moi")).toHaveCount(0);
  await context.addCookies(session);
  await page.goto(path);
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByText("un mot à moi")).toHaveCount(0);
});
