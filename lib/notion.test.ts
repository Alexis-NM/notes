import { describe, expect, test } from "bun:test";
import { isId } from "./notes";
import {
  decoded,
  idFrom,
  notionIdOf,
  type PlannedItem,
  planImport,
} from "./notion";

const hex = (n: number) => n.toString(16).padStart(32, "a");
const page = (path: string, links: string[] = []) => ({
  links: new Set(links),
  path,
});
const way = (item: PlannedItem | null): string =>
  item ? `${way(item.parent)}/${item.kind}:${item.name}` : "";
const ways = async (...pages: ReturnType<typeof page>[]) =>
  (await planImport(pages)).map(way);

describe("ids", () => {
  test("a page's id is always the same, and one of ours", () => {
    for (const id of [
      hex(1),
      "1f2e3d4c5b6a80f7a1b2c3d4e5f60718",
      "f".repeat(32),
    ]) {
      expect(isId(idFrom(id))).toBe(true);
      expect(idFrom(id)).toBe(idFrom(id));
    }
    expect(idFrom(hex(1))).not.toBe(idFrom(hex(2)));
    expect(notionIdOf(`Export/Maison ${hex(3)}.html`)).toBe(hex(3));
    expect(notionIdOf("Export/index.html")).toBeNull();
  });
});

test("decoded leaves a malformed address as it is", () => {
  expect(decoded("a%20b.png")).toBe("a b.png");
  for (const address of ["?q=%E9t%E9", "remise-50%"]) {
    expect(decoded(address)).toBe(address);
  }
});

describe("planImport", () => {
  test("puts each page in the one its folder is named after, by its id", async () => {
    // As Notion exports a space: a section, then a folder per page, elsewhere.
    expect(
      await ways(
        page(`Export/x/${hex(2)}/Pain ${hex(3)}.html`),
        page(`Export/y/${hex(1)}/Cuisine ${hex(2)}.html`),
        page(`Export/Private & Shared/Maison ${hex(1)}.html`),
        page(`Export/Private & Shared/Jardin ${hex(4)}.html`),
      ),
    ).toEqual([
      "/folder:Notion",
      "/folder:Notion/note:Maison",
      "/folder:Notion/note:Maison/note:Cuisine",
      "/folder:Notion/note:Maison/note:Cuisine/note:Pain",
      "/folder:Notion/note:Jardin",
    ]);
  });

  test("or by its name, whole, cut short or cleaned", async () => {
    const title = "Une très longue liste de choses à emporter en voyage";
    expect(
      await ways(
        page(`Export/${title} ${hex(1)}.html`),
        page(`Export/Une très longue liste de choses/Sac ${hex(2)}.html`),
        page(`Export/Bien : quoi faire ? ${hex(3)}.html`),
        page(`Export/Bien quoi faire/Dormir ${hex(4)}.html`),
      ),
    ).toEqual([
      "/folder:Notion",
      `/folder:Notion/note:${title}`,
      `/folder:Notion/note:${title}/note:Sac`,
      "/folder:Notion/note:Bien : quoi faire ?",
      "/folder:Notion/note:Bien : quoi faire ?/note:Dormir",
    ]);
  });

  test("settles by the links what the names do not", async () => {
    const plan = await planImport([
      page(`Export/Liste ${hex(1)}.html`),
      page(`Export/Liste ${hex(2)}.html`, [hex(3)]),
      page(`Export/Liste/Pain ${hex(3)}.html`),
      page(`Export/A&B ${hex(4)}.html`, [hex(5)]),
      page(`Export/Autre nom/Lait ${hex(5)}.html`),
    ]);
    const parent = (id: string) =>
      plan.find((item) => item.id === idFrom(id))?.parent?.id;
    expect(parent(hex(3))).toBe(idFrom(hex(2)));
    expect(parent(hex(5))).toBe(idFrom(hex(4)));
  });

  test("keeps several sections as folders, and the rows of a table in their page", async () => {
    expect(
      await ways(
        page(`Export/Archives/Un ${hex(1)}.html`),
        // An id of no page: it only wraps.
        page(`Export/Travail/${hex(9)}/Deux ${hex(2)}.html`),
        page(`Export/Archives/Un/Base/Ligne ${hex(3)}.html`),
      ),
    ).toEqual([
      "/folder:Notion",
      "/folder:Notion/folder:Archives",
      "/folder:Notion/folder:Archives/note:Un",
      "/folder:Notion/folder:Travail",
      "/folder:Notion/folder:Travail/note:Deux",
      "/folder:Notion/folder:Archives/note:Un/note:Ligne",
    ]);
  });

  test("does not go round when a page is in the folder of its own id", async () => {
    expect(
      await ways(
        page(`Export/${hex(1)}/Un ${hex(1)}.html`),
        page(`Export/${hex(3)}/Deux ${hex(2)}.html`),
        page(`Export/${hex(2)}/Trois ${hex(3)}.html`),
      ),
    ).toHaveLength(4);
  });

  test("gives the same ids each time, so that nothing comes twice", async () => {
    const pages = [
      page(`Export/Archives/Un ${hex(1)}.html`),
      page(`Export/Travail/Deux ${hex(2)}.html`),
    ];
    const ids = async (root: string) =>
      (
        await planImport(
          pages.map((p) => ({ ...p, path: p.path.replace("Export", root) })),
        )
      ).map((item) => item.id);
    expect(await ids("Export")).toEqual(await ids("Autre-dossier"));
    expect((await ids("Export")).every(isId)).toBe(true);
  });
});
