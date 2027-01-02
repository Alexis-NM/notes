import { readFile } from "node:fs/promises";
import { expect, test } from "./app";

// "Exporter en PDF": a file made by the app, with the note and nothing else.

const NOTE = `# 🍞 Recette du dimanche

Un pain ==simple== → 2,50 €.

- [x] Farine

| Poste | Prix |
| --- | --: |
| Sel | 1 |`;

test("the note as a PDF: shared on a phone, downloaded elsewhere", async ({
  app,
  page,
}) => {
  if (app.touch) {
    // The share sheet of a phone, which a script cannot open.
    await page.addInitScript(() => {
      const shared = async ({ files }: ShareData) => {
        const [file] = files ?? [];
        const bytes = new Uint8Array(await file.arrayBuffer());
        const text = new TextDecoder("latin1").decode(bytes);
        Object.assign(window, { shared: [file.name, file.type, text] });
      };
      Object.assign(navigator, { canShare: () => true, share: shared });
    });
  }
  await app.open(NOTE);
  const download = app.touch ? null : page.waitForEvent("download");
  await app.choose("Menu de la note", "Exporter en PDF");
  let file: string;
  if (download) {
    const made = await download;
    expect(made.suggestedFilename()).toBe("recette-du-dimanche.pdf");
    file = await readFile(await made.path(), "latin1");
  } else {
    const shared = () =>
      page.evaluate(() => (window as unknown as { shared?: string[] }).shared);
    await expect.poll(shared).toBeTruthy();
    const [name, type, text] = (await shared()) ?? [];
    expect(name).toBe("recette-du-dimanche.pdf");
    expect(type).toBe("application/pdf");
    file = text;
  }
  expect(file).toMatch(/^%PDF-1\.7[\s\S]*%%EOF\n$/);
  expect(file).toMatch(/\( ?Recette du dimanche\) Tj/);
  expect(file).toContain("(1 / 1) Tj");
  // Nothing of where it comes from, nor of when.
  expect(file).not.toMatch(/localhost|https?:|\/notes\/|Date/);
});

test("an empty note makes no PDF", async ({ app, page }) => {
  await app.open();
  await app.choose("Menu de la note", "Exporter en PDF");
  await expect(page.getByRole("status")).toContainText("La note est vide.");
});
