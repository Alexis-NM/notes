import { expect, test } from "./app";

// Once the others are done, one after the other: what they would disturb, the
// trash being the same for all, then what would disturb them, the session too.
test.describe.configure({ mode: "serial" });

test("what is deleted for good can be taken back, for a moment", async ({
  app,
  page,
}) => {
  const titles = ["Première jetée", "Seconde jetée"];
  for (const title of titles) {
    await app.open(`# ${title}`);
    await app.expectSaved(`# ${title}`);
    await app.choose("Menu de la note", "Mettre à la corbeille");
    await expect(app.text).not.toContainText(title);
  }
  const sidebar = await app.sidebar();
  await app.press(sidebar.getByRole("link", { name: "Corbeille" }));
  const rows = page.getByRole("main").getByRole("listitem");
  const [first, second] = titles.map((title) =>
    rows.filter({ hasText: title }),
  );
  const said = page.getByRole("status");
  const undo = page.getByRole("button", { name: "Annuler" });

  await app.press(first.getByRole("button", { name: /pour de bon/ }));
  await expect(said).toContainText("Note supprimée pour de bon.");
  await expect(first).toBeHidden();
  await app.press(undo);
  await expect(first).toBeVisible();

  const empty = page.getByRole("button", { name: "Vider la corbeille" });
  await app.press(empty);
  await expect(said).toContainText("Corbeille vidée.");
  await expect(rows).toHaveCount(0);
  await app.press(undo);
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();

  await app.press(empty);
  await expect(said).toContainText("Corbeille vidée.");
  await page.reload();
  await expect(page.getByText("La corbeille est vide.")).toBeVisible();
});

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
