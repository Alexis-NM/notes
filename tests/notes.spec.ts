import type { Page, Request } from "@playwright/test";
import { App, expect, test } from "./app";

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

test("from note to note in the middle of a word, each keeps its text", async ({
  app,
  other,
  page,
}) => {
  const notes: { path: string; title: string }[] = [];
  for (const title of [named("Première"), named("Deuxième")]) {
    const path = await app.open(`# ${title}\n\nde ${title}`);
    await app.expectSaved(`# ${title}\n\nde ${title}`);
    notes.push({ path, title });
  }
  for (const { title } of [...notes, ...notes]) {
    const sidebar = await app.sidebar();
    await app.press(sidebar.getByRole("link", { name: title }));
    await expect(app.text.getByText(`de ${title}`)).toBeVisible();
    await expect(app.text.locator("p")).toHaveCount(1);
    await app.write(`de ${title}`);
    await app.type("!");
  }
  await page.goto("/notes/trash");
  // A page left is only hidden: what was saved of it is seen elsewhere.
  for (const { path, title } of notes) {
    await other.expectThere(path, `de ${title}!!`);
  }
});

test("closed in the middle of a word, a note keeps it", async ({
  app,
  context,
  other,
  page,
}) => {
  const path = await app.open("# Fermée");
  await app.expectSaved("# Fermée");
  await app.write("Fermée");
  await app.type("⏎", "Un mot de tr");
  await page.close();
  // Here at once, and from there on everywhere.
  const again = new App(await context.newPage(), app.touch);
  await again.page.goto(path);
  await expect(again.text).toContainText("Un mot de tr");
  await other.expectThere(path, "Un mot de tr");
});

test("a note inside another, and the way back", async ({ app, page }) => {
  const [holder, held] = [named("Dehors"), named("Dedans")];
  await app.open(`# ${holder}`);
  await app.expectSaved(`# ${holder}`);
  await app.choose("Menu de la note", "Nouvelle note à l'intérieur");
  await expect(app.text).not.toContainText(holder);
  await app.write();
  await app.type(`# ${held}`);
  await app.expectSaved(`# ${held}`);
  const bar = page.locator("header:visible");
  await app.press(bar.getByRole("link", { name: holder }));
  await expect(app.text).toContainText(holder);
  const inside = page.getByRole("region", { name: "Notes dans cette note" });
  await app.press(inside.getByRole("link", { name: held }));
  await expect(app.text).toContainText(held);
});

test("a note in the trash, then back", async ({ app, page }) => {
  const title = named("Jetée");
  await app.open(`# ${title}\n\ntexte`);
  await app.expectSaved(`# ${title}\n\ntexte`);
  await app.choose("Menu de la note", "Mettre à la corbeille");
  await expect(page.getByRole("status")).toContainText("corbeille");
  await app.press(
    (await app.sidebar()).getByRole("link", { name: "Corbeille" }),
  );
  const row = page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ hasText: title });
  await expect(row).toBeVisible();
  await app.press(row.getByRole("button", { name: /Restaurer/ }));
  await expect(row).toBeHidden();
  const sidebar = await app.sidebar();
  await app.press(sidebar.getByRole("link", { name: title }));
  await expect(app.text.getByText("texte")).toBeVisible();
});

test("a folder: made, filled, renamed, deleted, brought back", async ({
  app,
  other,
  page,
}) => {
  const [title, first, renamed] = ["Rangée", "Dossier", "Renommé"].map(named);
  await app.open(`# ${title}`);
  await app.expectSaved(`# ${title}`);
  const sidebar = await app.sidebar();
  const field = page.getByLabel("Nom du dossier");
  const rowOf = (name: string, where = sidebar) =>
    where.getByRole("listitem").filter({ hasText: name });
  /** What the menu of a folder says; a mouse finds it over its row. */
  const choose = async (name: string, line: string) => {
    await rowOf(name).getByRole("button", { name }).first().hover();
    await app.choose(`Actions : ${name}`, line);
  };

  // Not by its words, those of a folder just made as well.
  await app.press(page.getByTitle("Nouveau dossier", { exact: true }));
  await expect(field).toBeFocused();
  await app.keyboard();
  await app.expectInSight(field);
  await field.fill(first);
  await field.press("Enter");
  await app.keyboard(false);
  await expect(rowOf(first)).toBeVisible();

  await sidebar.getByRole("link", { name: title }).hover();
  await app.choose(`Actions : ${title}`, "Déplacer…");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox").fill(first);
  await app.press(dialog.getByRole("option", { name: first }));
  await expect(dialog).toBeHidden();
  const held = rowOf(renamed).getByRole("link", { name: title });
  await choose(first, "Renommer");
  await field.fill(renamed);
  await field.press("Enter");
  await expect(held).toBeVisible();

  await choose(renamed, "Supprimer le dossier");
  await expect(held).toBeHidden();
  const undo = page.getByRole("button", { name: "Annuler" });
  await app.expectInSight(undo);
  await app.press(undo);
  await expect(held).toBeVisible();
  // Back for the other devices too.
  await expect(async () => {
    await other.page.goto("/notes/trash");
    const row = rowOf(renamed, await other.sidebar());
    await expect(row).toBeVisible({ timeout: 1500 });
  }).toPass();
  // And not left to the other tests.
  await choose(renamed, "Supprimer le dossier");
  await expect(held).toBeHidden();
});

test("a folder more, at the end of a long list: its name is in sight", async ({
  app,
  page,
}) => {
  test.skip(!app.touch, "only a phone has so little room");
  const holder = named("Long");
  await app.open();
  await app.sidebar();
  const field = page.getByLabel("Nom du dossier");
  const inside = () =>
    app.choose(`Actions : ${holder}`, "Nouveau sous-dossier");
  const call = async (name: string) => {
    await field.fill(name);
    await field.press("Enter");
  };
  await app.press(page.getByTitle("Nouveau dossier", { exact: true }));
  await call(holder);
  for (let i = 10; i < 24; i++) {
    await inside();
    await call(`${i}`);
  }
  await inside();
  await app.keyboard();
  await app.expectInSight(field);
  await call("Zut");
  await app.keyboard(false);
  await app.choose(`Actions : ${holder}`, "Supprimer le dossier");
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
  app.expected.push(/Failed to load resource/);
  await app.open("# Dans le train");
  await app.expectSaved("# Dans le train");
  await context.setOffline(true);
  await app.write("Dans le train");
  await app.type("⏎", "Sans réseau.");
  await app.expectState("Hors ligne · gardé sur cet appareil");
  const kept = () => page.evaluate(() => localStorage.drafts ?? "");
  await expect.poll(kept).toContain("Sans réseau.");
  await context.setOffline(false);
  await app.expectSaved("# Dans le train\n\nSans réseau.");
  await app.expectState("Enregistré");
  expect(await kept()).not.toContain("Sans réseau.");
  await page.reload();
  await expect(app.text.getByText("Sans réseau.")).toBeVisible();
});

test("its session ended while one writes, nothing is lost", async ({
  app,
  context,
  page,
}) => {
  const path = await app.open("# Sans session");
  await app.expectSaved("# Sans session");
  const session = await context.cookies();
  await context.clearCookies();
  await app.write("Sans session");
  await app.type("⏎", "Écrit quand même.");
  await expect(page).toHaveURL(/\/login/);
  await context.addCookies(session);
  await page.goto(path);
  await expect(app.text.getByText("Écrit quand même.")).toBeVisible();
  await app.expectSaved("# Sans session\n\nÉcrit quand même.");
});

test.describe("on two devices", () => {
  test("what is typed on one is there on coming back to the other", async ({
    app,
    other,
  }) => {
    const path = await app.open("# Partagée");
    await app.expectSaved("# Partagée");
    await other.page.goto(path);
    await expect(other.text).toHaveText("Partagée");
    await app.write("Partagée");
    await app.type("⏎", "Un mot.");
    await app.expectSaved("# Partagée\n\nUn mot.");
    await other.comeBack();
    await expect(other.text.getByText("Un mot.")).toBeVisible();
    await other.write("Un mot.");
    await other.type(" Deux.");
    await other.expectSaved("# Partagée\n\nUn mot. Deux.");
  });

  for (const [choice, kept] of [
    ["Garder la mienne", "Là."],
    ["Prendre l'autre", "Ici."],
    ["Garder les deux", "Ici."],
  ]) {
    test(`written on both at once: "${choice}"`, async ({ app, other }) => {
      const title = named("À deux");
      const path = await app.open(`# ${title}`);
      await app.expectSaved(`# ${title}`);
      await other.page.goto(path);
      await expect(other.text).toHaveText(title);
      await app.write(title);
      await app.type("⏎", "Ici.");
      await app.expectSaved(`# ${title}\n\nIci.`);
      await other.write(title);
      await other.type("⏎", "Là.");
      await other.expectState("Conflit : la note n'est plus enregistrée");
      const notice = other.page
        .getByRole("alert")
        .filter({ hasText: "sur un autre appareil" });
      await other.press(notice.getByRole("button", { name: choice }));
      await expect(notice).toBeHidden();
      await expect(other.text.locator("p")).toHaveText(kept);
      if (choice === "Garder les deux") {
        await other.press(other.menu("L'ouvrir"));
        await expect(other.text.locator("p")).toHaveText("Là.");
      }
      // As the server has it: read again on the first device.
      await expect(async () => {
        await app.page.reload();
        await expect(app.text.locator("p")).toHaveText(kept, { timeout: 1500 });
      }).toPass();
    });
  }
});

test.describe("while the server has not answered", () => {
  // What the service worker lets through cannot be held back here.
  test.use({ serviceWorkers: "block" });

  /** What is asked for like that waits, until what this answers is called. */
  async function hold(page: Page, like: (request: Request) => boolean) {
    let answer = () => {};
    const word = new Promise<void>((resolve) => {
      answer = resolve;
    });
    await page.route(/\/notes\/[\da-f-]{36}/, async (route) => {
      if (like(route.request())) {
        await word;
      }
      await route.continue();
    });
    return answer;
  }
  const isNote = (request: Request) => request.url().includes("_rsc=");
  const isSave = (request: Request) => request.method() === "POST";

  test("from note to note, the one before stays until the other is there", async ({
    app,
    page,
  }) => {
    const titles = [named("Avant"), named("Après")];
    for (const title of titles) {
      await app.open(`# ${title}`);
      await app.expectSaved(`# ${title}`);
    }
    const answer = await hold(page, isNote);
    const sidebar = await app.sidebar();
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

  test("the drawer opened while a note is on its way stays as it comes", async ({
    app,
    page,
  }) => {
    test.skip(!app.touch, "only a phone has a drawer");
    const title = named("Quittée");
    await app.open(`# ${title}`);
    await app.expectSaved(`# ${title}`);
    const answer = await hold(page, isNote);
    await app.choose("Menu de la note", "Nouvelle note");
    const sidebar = await app.sidebar();
    // Longer than one asked from it would wait, then the time to slide away.
    await page.waitForTimeout(700);
    await app.expectInSight(sidebar);
    answer();
    await expect(app.text).not.toContainText(title);
    await page.waitForTimeout(400);
    await app.expectInSight(sidebar);
  });

  test("a menu of the sidebar stays open as a note saved goes up the list", async ({
    app,
    page,
  }) => {
    const [old, recent] = [named("Ancienne"), named("Récente")];
    const path = await app.open(`# ${old}`);
    await app.expectSaved(`# ${old}`);
    await app.open(`# ${recent}`);
    await app.expectSaved(`# ${recent}`);
    await page.goto(path);
    await app.write(old);
    const answer = await hold(page, isSave);
    await app.type("⏎", "Un mot");
    const sidebar = await app.sidebar();
    const row = sidebar.getByRole("link", { name: recent });
    await row.hover();
    await app.press(app.menu(`Actions : ${recent}`));
    const menu = page.getByRole("menu");
    await app.expectInSight(menu);
    const both = sidebar.getByRole("link", {
      name: new RegExp(`${old}|${recent}`),
    });
    await expect(both).toHaveText([recent, old]);
    answer();
    await expect(both).toHaveText([old, recent]);
    await app.expectInSight(menu);
    // And does what it says, for the row it was opened from.
    await app.press(menu.getByRole("menuitem", { name: /corbeille/ }));
    await expect(menu).toBeHidden();
    await expect(row).toBeHidden();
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
    await app.expectState("Enregistré");
    await expect(page.getByText("version gardée")).toBeHidden();
  });
});
