import { expect, test } from "./app";

// What a stranger sees: the public page, and the door of the private notes.

test.use({ storageState: { cookies: [], origins: [] } });

test("the public page keeps its note in the browser alone", async ({
  app,
  page,
}) => {
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") {
      asked.push(request.url());
    }
  });
  await page.goto("/");
  await app.write();
  await app.keyboard();
  await app.type("# Brouillon", "⏎", "- un", "⏎", "deux");
  await page.waitForTimeout(1000);
  await page.reload();
  await expect(app.text.getByRole("heading")).toHaveText("Brouillon");
  await expect(app.text.getByRole("listitem")).toHaveText(["un", "deux"]);
  expect(asked).toEqual([]);
});

test("the public page: erased, and brought back", async ({ app, page }) => {
  await page.goto("/");
  await app.write();
  await app.type("Un mot.");
  await app.press(app.menu("Annuler la modification"));
  await expect(app.text).not.toContainText("Un mot.");
  await app.press(app.menu("Rétablir la modification"));
  await expect(app.text).toContainText("Un mot.");
  await app.choose("Menu de la note", "Effacer la note");
  await expect(app.text).not.toContainText("Un mot.");
  await app.press(app.menu("Annuler"));
  await expect(app.text).toContainText("Un mot.");
});

test("a private page leads to the login, which refuses", async ({ page }) => {
  await page.goto(`/notes/${crypto.randomUUID()}`);
  await expect(page).toHaveURL(/\/login\?next=/);
  await page.getByLabel("Mot de passe").fill("pas le bon");
  await page.getByLabel("Code").fill("000000");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});
