import { expect, test } from "./app";

// The life of the notes: written, left, found again, moved, thrown away.

const named = (name: string) => `${name} ${crypto.randomUUID().slice(0, 8)}`;

test("a note is there when one comes back to it", async ({ app, page }) => {
  const title = named("Revenue");
  const path = await app.open(`# ${title}`);
  await app.write(title);
  await app.type("⏎", "Une ligne.");
  await app.expectSaved(`# ${title}\n\nUne ligne.`);
  await app.open();
  await page.goBack();
  await expect(page).toHaveURL(path);
  await expect(app.text.getByText("Une ligne.")).toBeVisible();
  await app.write("Une ligne.");
  await app.type(" Et la suite.");
  await app.expectSaved(`# ${title}\n\nUne ligne. Et la suite.`);
  await page.reload();
  await expect(app.text.getByText("Et la suite.")).toBeVisible();
});

test("from note to note by the sidebar, each keeps its text", async ({
  app,
  page,
}) => {
  const titles = [named("Première"), named("Deuxième")];
  for (const title of titles) {
    await app.open(`# ${title}\n\nde ${title}`);
    await app.expectSaved(`# ${title}\n\nde ${title}`);
  }
  const sidebar = page.getByRole("complementary");
  for (const title of [...titles, ...titles]) {
    if (app.touch) {
      await app.press(app.menu("Afficher ou masquer les notes"));
    }
    await app.press(sidebar.getByRole("link", { name: title }));
    await expect(app.text.getByText(`de ${title}`)).toBeVisible();
    await expect(app.text.locator("p")).toHaveCount(1);
    await app.write(`de ${title}`);
    await app.type("!");
  }
  await app.expectSaved(`# ${titles[1]}\n\nde ${titles[1]}!!`);
});

test("a note in the trash, then back", async ({ app, page }) => {
  const title = named("Jetée");
  await app.open(`# ${title}\n\ntexte`);
  await app.expectSaved(`# ${title}\n\ntexte`);
  // Said at once, done once the server has answered.
  const done = page.waitForResponse(
    (response) => response.request().method() === "POST",
  );
  await app.choose("Menu de la note", "Mettre à la corbeille");
  await expect(page.getByRole("status")).toContainText("corbeille");
  await done;
  await page.goto("/notes/trash");
  const row = page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ hasText: title });
  await expect(row).toBeVisible();
  await app.press(row.getByRole("button", { name: /Restaurer/ }));
  await expect(row).toBeHidden();
  const sidebar = page.getByRole("complementary");
  if (app.touch) {
    await app.press(app.menu("Afficher ou masquer les notes"));
  }
  await app.press(sidebar.getByRole("link", { name: title }));
  await expect(app.text.getByText("texte")).toBeVisible();
});

test("a folder is made, named, and a note goes in it", async ({
  app,
  page,
}) => {
  const [folder, title] = [named("Dossier"), named("Rangée")];
  await app.open(`# ${title}`);
  await app.expectSaved(`# ${title}`);
  if (app.touch) {
    await app.press(app.menu("Afficher ou masquer les notes"));
  }
  await app.press(app.menu("Nouveau dossier"));
  const field = page.getByLabel("Nom du dossier");
  await expect(field).toBeFocused();
  await app.keyboard();
  await app.expectInSight(field);
  await field.fill(folder);
  await field.press("Enter");
  await app.keyboard(false);
  const sidebar = page.getByRole("complementary");
  await expect(sidebar.getByText(folder)).toBeVisible();
  await sidebar.getByRole("link", { name: title }).hover();
  await app.choose(`Actions : ${title}`, "Déplacer…");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox").fill(folder);
  await app.press(dialog.getByRole("option", { name: folder }));
  await expect(dialog).toBeHidden();
  const row = sidebar.getByRole("listitem").filter({ hasText: folder });
  await expect(row.getByRole("link", { name: title })).toBeVisible();
});

test("a link to another note, typed, then followed", async ({ app, page }) => {
  const title = named("Liée");
  await app.open(`# ${title}\n\nAu bout du lien.`);
  await app.expectSaved(`# ${title}\n\nAu bout du lien.`);
  await app.open("# Départ");
  await app.write("Départ");
  await app.type("⏎", `Voir [[${title.slice(0, 9)}`);
  await app.press(page.getByRole("option", { name: title }));
  await app.type(" puis");
  const link = app.text.getByRole("link", { name: title });
  await expect(link).toBeVisible();
  await expect.poll(() => app.saved).toContain(`[${title}](/notes/`);
  await app.press(link);
  await expect(app.text.getByText("Au bout du lien.")).toBeVisible();
});

test("offline, what is typed is kept and sent later", async ({
  app,
  context,
  page,
}) => {
  await app.open("# Dans le train");
  await app.expectSaved("# Dans le train");
  await context.setOffline(true);
  await app.write("Dans le train");
  await app.type("⏎", "Sans réseau.");
  await expect(page.getByLabel(/gardé sur cet appareil/)).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByLabel("Enregistré")).toBeVisible();
  app.errors.length = 0;
  await page.reload();
  await expect(app.text.getByText("Sans réseau.")).toBeVisible();
});

test.describe("while the server has not answered", () => {
  // What the service worker lets through cannot be held back here.
  test.use({ serviceWorkers: "block" });

  test("from note to note, the one before stays until the other is there", async ({
    app,
    page,
  }) => {
    const titles = [named("Avant"), named("Après")];
    for (const title of titles) {
      await app.open(`# ${title}`);
      await app.expectSaved(`# ${title}`);
    }
    // What the server answers waits for a word.
    let answer = () => {};
    const word = new Promise<void>((resolve) => {
      answer = resolve;
    });
    await page.route(/\/notes\/[\da-f-]{36}\?.*_rsc=/, async (route) => {
      await word;
      await route.continue();
    });
    const sidebar = page.getByRole("complementary");
    if (app.touch) {
      await app.press(app.menu("Afficher ou masquer les notes"));
    }
    const link = sidebar.getByRole("link", { name: titles[0] });
    await app.press(link);
    // The sidebar says at once which one is coming.
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(app.text).toContainText(titles[1]);
    await expect(page.locator("main[aria-busy=true]:visible")).toHaveCount(0);
    if (app.touch) {
      // Not for ever over the page.
      await expect(sidebar).toBeHidden();
      await expect(app.text).toContainText(titles[1]);
    }
    answer();
    await expect(app.text).toContainText(titles[0]);
    await expect(page.locator("[data-waiting]")).toHaveCount(0);
    // Back to where it was asked from: nothing is asked for any more.
    await page.goBack();
    await expect(app.text).toContainText(titles[1]);
    await expect(page.locator("[data-waiting]")).toHaveCount(0);
  });

  test("put away in the middle of a save, nothing is lost, nor made a copy", async ({
    app,
    page,
  }) => {
    const title = named("Pressée");
    await app.open(`# ${title}`);
    await app.expectSaved(`# ${title}`);
    // As a phone put away: the server has the text, its answer never arrives.
    let asked = false;
    await page.route("**/notes/*", async (route) => {
      if (asked || route.request().method() !== "POST") {
        await route.continue();
        return;
      }
      asked = true;
      await route.fetch();
    });
    await app.write(title);
    await app.type("⏎", "Un début");
    await expect.poll(() => asked).toBe(true);
    await app.type(", et la suite.");
    await page.waitForTimeout(300);
    await page.reload();
    await expect(app.text.getByText("Un début, et la suite.")).toBeVisible();
    await app.expectSaved(`# ${title}\n\nUn début, et la suite.`);
    await expect(page.getByLabel("Enregistré")).toBeVisible();
    await expect(page.getByText("version gardée")).toBeHidden();
  });
});
