import { describe, expect, test } from "bun:test";
import {
  cleanName,
  excerptOf,
  fileName,
  fold,
  iconSpan,
  isContent,
  isFolder,
  isFolderName,
  isId,
  isListOf,
  isPlace,
  isVersion,
  newNotePath,
  noteIdOf,
  notePath,
  plainLine,
  plainText,
  ROOT,
  snippetOf,
  splitAtMatch,
  splitIcon,
  TITLE_MAX,
  titleOf,
} from "./notes";
import { expectSteady } from "./testing";

describe("checks", () => {
  test("isId accepts what crypto.randomUUID makes, and nothing else", () => {
    expect(isId(crypto.randomUUID())).toBe(true);
    for (const value of [
      "",
      "1",
      null,
      42,
      "1B9D6BCD-BBFD-4B2D-9B5D-AB8DFBBD4BED",
      "1b9d6bcd-bbfd-1b2d-9b5d-ab8dfbbd4bed",
      "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed ",
      "x1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed",
    ]) {
      expect(isId(value), `${value}`).toBe(false);
    }
  });

  test("isFolderName wants 1 to 80 characters once trimmed", () => {
    expect(isFolderName("Projets")).toBe(true);
    expect(isFolderName("  Projets  ")).toBe(true);
    expect(isFolderName("a".repeat(80))).toBe(true);
    expect(isFolderName("a".repeat(81))).toBe(false);
    expect(isFolderName("   ")).toBe(false);
    expect(isFolderName(3)).toBe(false);
    expect(cleanName("  Mes   idées \n")).toBe("Mes idées");
  });

  test("isContent and isVersion", () => {
    expect(isContent("")).toBe(true);
    expect(isContent("x".repeat(500_000))).toBe(true);
    expect(isContent("x".repeat(500_001))).toBe(false);
    expect(isContent(null)).toBe(false);
    expect(isVersion(0)).toBe(true);
    expect(isVersion(12)).toBe(true);
    expect(isVersion(-1)).toBe(false);
    expect(isVersion(1.5)).toBe(false);
    expect(isVersion("1")).toBe(false);
    expect(isVersion(2 ** 31)).toBe(false);
  });
});

describe("places and addresses", () => {
  const id = "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";

  test("isPlace wants one place at most, folder or note", () => {
    expect(isPlace({ folderId: null, parentId: null })).toBe(true);
    expect(isPlace({ folderId: id, parentId: null })).toBe(true);
    expect(isPlace({ folderId: null, parentId: id })).toBe(true);
    for (const value of [
      null,
      "x",
      {},
      { folderId: id },
      { folderId: id, parentId: id },
      { folderId: "x", parentId: null },
      { folderId: null, parentId: "x" },
      { folderId: null, parentId: 1 },
    ]) {
      expect(isPlace(value), JSON.stringify(value)).toBe(false);
    }
  });

  test("isListOf checks every item, and isFolder a folder", () => {
    const folder = { id, name: "Maison", parentId: null };
    expect(isListOf([folder], isFolder)).toBe(true);
    expect(isListOf([], isFolder)).toBe(true);
    expect(isListOf([folder, null], isFolder)).toBe(false);
    for (const wrong of [{ id: "x" }, { name: " " }, { parentId: "x" }]) {
      expect(isListOf([folder, { ...folder, ...wrong }], isFolder)).toBe(false);
    }
    expect(isListOf("ab", isId)).toBe(false);
    const many = (length: number) => Array.from({ length }, () => id);
    expect(isListOf(many(10_000), isId)).toBe(true);
    expect(isListOf(many(10_001), isId)).toBe(false);
  });

  test("a new note's address says where it goes, by its id alone", () => {
    const where = "2c1c7c4e-8f0a-4b6e-9d3a-1f2e3d4c5b6a";
    expect(newNotePath(id, ROOT)).toBe(`/notes/${id}`);
    expect(newNotePath(id, { folderId: where, parentId: null })).toBe(
      `/notes/${id}?folder=${where}`,
    );
    expect(newNotePath(id, { folderId: null, parentId: where })).toBe(
      `/notes/${id}?in=${where}`,
    );
  });

  test("a note's address leads back to it, and no other does", () => {
    expect(noteIdOf(notePath(id))).toBe(id);
    for (const path of [
      "/notes/trash",
      "/notes",
      `/notes/${id}/x`,
      `/notes/${id}?folder=${id}`,
      `https://example.com/notes/${id}`,
    ]) {
      expect(noteIdOf(path), path).toBeNull();
    }
  });
});

describe("splitIcon", () => {
  test("takes an emoji opening the title as the note's icon", () => {
    expect(splitIcon("💡 Idées de projets")).toEqual({
      icon: "💡",
      name: "Idées de projets",
    });
    expect(splitIcon("🛒Courses")).toEqual({ icon: "🛒", name: "Courses" });
    expect(splitIcon("💡")).toEqual({ icon: "💡", name: "" });
  });

  test("keeps an emoji of many code points whole", () => {
    expect(splitIcon("👩‍💻 Travail").icon).toBe("👩‍💻");
    expect(splitIcon("👍🏽 Validé").icon).toBe("👍🏽");
    expect(splitIcon("🇫🇷 Voyage").icon).toBe("🇫🇷");
    expect(splitIcon("❤️ Merci").icon).toBe("❤️");
    expect(splitIcon("1️⃣ Premier").icon).toBe("1️⃣");
  });

  test("leaves text, and symbols that read as text, in the name", () => {
    expect(splitIcon("Idées")).toEqual({ icon: null, name: "Idées" });
    expect(splitIcon("")).toEqual({ icon: null, name: "" });
    expect(splitIcon("© 2026 Rapport").icon).toBeNull();
    expect(splitIcon("1. Premier").icon).toBeNull();
    expect(splitIcon("Courses 🛒").icon).toBeNull();
  });
});

describe("iconSpan", () => {
  test("reaches over the icon and the spaces after it", () => {
    expect(iconSpan("💡 Idées")).toEqual({ icon: "💡", length: 3 });
    expect(iconSpan("💡   Idées")).toEqual({ icon: "💡", length: 5 });
    expect(iconSpan("💡")).toEqual({ icon: "💡", length: 2 });
    expect(iconSpan("👩‍💻 Code")).toEqual({ icon: "👩‍💻", length: 6 });
    expect(iconSpan("Idées")).toBeNull();
  });
});

describe("titleOf", () => {
  test("takes the first line that says something, without its Markdown", () => {
    expect(titleOf("# Hello world")).toBe("Hello world");
    expect(titleOf("\n\n## **Bold** title\nmore")).toBe("Bold title");
    expect(titleOf("- [ ] buy milk")).toBe("buy milk");
    expect(titleOf("> - quoted *item*")).toBe("quoted item");
    expect(titleOf("1. first")).toBe("first");
    expect(titleOf("```js\nconst x = 1\n```")).toBe("const x = 1");
    expect(titleOf("---\n\nAfter the rule")).toBe("After the rule");
    expect(titleOf("[a link](https://example.com) and `code`")).toBe(
      "a link and code",
    );
    expect(titleOf("![alt text](pic.png)")).toBe("alt text");
    expect(titleOf("| a | b |\n|---|---|\n| 1 | 2 |")).toBe("a · b");
    expect(titleOf("~~gone~~ here")).toBe("gone here");
    expect(titleOf("==Courses== du jour")).toBe("Courses du jour");
    expect(titleOf("\\# not a heading")).toBe("# not a heading");
    expect(titleOf("Voir <https://a.fr/__init__/_x_~~y~~>")).toBe(
      "Voir https://a.fr/__init__/_x_~~y~~",
    );
  });

  test("leaves the words of the text alone", () => {
    expect(titleOf("snake_case_name and 2\\*3\\*4")).toBe(
      "snake_case_name and 2*3*4",
    );
    expect(titleOf("\\[not a link\\](x) \\`raw\\`")).toBe(
      "[not a link](x) `raw`",
    );
    expect(titleOf("#hashtag")).toBe("#hashtag");
    expect(titleOf("C'est l'été, déjà !")).toBe("C'est l'été, déjà !");
  });

  test("is empty for an empty note", () => {
    expect(titleOf("")).toBe("");
    expect(titleOf("   \n\n#\n---")).toBe("");
  });

  test("is cut short with an ellipsis", () => {
    const title = titleOf("word ".repeat(100));
    expect(title.length).toBeLessThanOrEqual(TITLE_MAX);
    expect(title.endsWith("…")).toBe(true);
  });

  test("plainLine collapses spaces", () => {
    expect(plainLine("  a   b  ")).toBe("a b");
  });
});

describe("plainText", () => {
  test("reads as the note does, without what it does not show", () => {
    expect(
      plainText(
        "# Plan\n\n![Le jardin](data:image/webp;base64,UklGRabc==)\n\nVoir [Semis](/notes/3f2b8c1a-9d4e-4f6a-8b7c-1a2b3c4d5e6f).\n\n::: column",
      ),
    ).toBe("Plan Le jardin Voir Semis.");
    // A letter written as a sign beside bold words (serializer.ts).
    expect(plainText("**Note :**&#116;exte, \\&#35; \\*")).toBe(
      "Note :texte, &#35; *",
    );
  });

  test("pairs the signs of a long line, and keeps all its words", () => {
    const words = plainText(`${"un **mot** ".repeat(1000)}fin`);
    expect(words).toBe(`${"un mot ".repeat(1000)}fin`);
    expect(plainText("x".repeat(5000))).toHaveLength(5000);
  });

  test("takes no time over a line made to be slow", () => {
    const signs = (bit: string) => (length: number) =>
      bit.repeat(length / bit.length);
    const blanks = (before: string) => (length: number) =>
      `${before}${" ".repeat(length)}x`;
    for (const line of [
      signs("["),
      signs("!["),
      signs("*a "),
      signs("==a "),
      signs("<http:"),
      signs("<http:a_b>"),
      blanks("-"),
      blanks(":::"),
      blanks("| a"),
      blanks(""),
    ]) {
      expectSteady((length) => {
        const markdown = line(length);
        titleOf(markdown);
        plainText(`# T\n\n${markdown}`);
        excerptOf(markdown);
      });
    }
  });
});

describe("search", () => {
  test("fold lowercases and drops accents, keeping where each letter was", () => {
    const { folded, from } = fold("Été à Noël");
    expect(folded).toBe("ete a noel");
    expect(from.length).toBe(folded.length);
    expect(from[folded.indexOf("noel")]).toBe("Été à ".length);
    // An emoji is two letters to a program.
    const cut = fold("🍞 Été");
    expect("🍞 Été".slice(cut.from[cut.folded.indexOf("ete")])).toBe("Été");
  });

  test("snippetOf shows plain text around the first match", () => {
    const content = `# Voyage\n\nNous partirons **cet été** vers la mer, ${"puis ".repeat(30)}la fin.`;
    const snippet = snippetOf(plainText(content), "ETE");
    expect(snippet).toContain("cet été vers la mer");
    expect(snippet.endsWith("…")).toBe(true);
    expect(snippetOf(content, "absent")).toBe("");
    expect(snippetOf(content, "  ")).toBe("");
  });

  test("snippetOf starts on a whole word", () => {
    const content = `${"lorem ipsum ".repeat(20)}needle here`;
    const snippet = snippetOf(content, "needle", 20);
    expect(snippet.startsWith("…")).toBe(true);
    expect(snippet.slice(1).split(" ")[0]).toMatch(/^(lorem|ipsum)$/);
  });
});

describe("fileName", () => {
  test("makes a short, plain file name from the title", () => {
    expect(fileName("Liste de courses — été 2026 !")).toBe(
      "liste-de-courses-ete-2026.md",
    );
    expect(fileName("Été", "pdf")).toBe("ete.pdf");
    expect(fileName("")).toBe("note.md");
    expect(fileName("***")).toBe("note.md");
    expect(fileName("a".repeat(80))).toBe(`${"a".repeat(60)}.md`);
  });
});

describe("splitAtMatch", () => {
  test("cuts around the first match, accents and case aside", () => {
    expect(splitAtMatch("Un été à Noël", "ete")).toEqual([
      "Un ",
      "été",
      " à Noël",
    ]);
    expect(splitAtMatch("Un été à Noël", "NOEL")).toEqual([
      "Un été à ",
      "Noël",
      "",
    ]);
    expect(splitAtMatch("Un été", "hiver")).toBeNull();
    expect(splitAtMatch("Un été", " ")).toBeNull();
  });
});

describe("excerptOf", () => {
  test("takes the first lines, whole", () => {
    expect(excerptOf("# Titre\n\nTexte")).toBe("# Titre\n\nTexte");
    const long = Array.from({ length: 60 }, (_, i) => `ligne ${i}`).join("\n");
    expect(excerptOf(long).split("\n")).toHaveLength(24);
    const wide = ["a".repeat(700), "b".repeat(700)].join("\n\n");
    expect(excerptOf(wide)).toBe("a".repeat(700));
    expect(excerptOf("c".repeat(5000))).toHaveLength(1200);
    expect(excerptOf("")).toBe("");
  });

  test("leaves out the fences of columns", () => {
    expect(
      excerptOf(
        ":::: columns\n::: column\n\ngauche\n\n:::\n::: column\n\ndroite\n\n:::\n::::",
      ).replace(/\n+/g, " "),
    ).toBe("gauche droite");
  });
});

describe("plainLine and columns", () => {
  test("a fence of columns says nothing of the note", () => {
    expect(plainLine(":::: columns")).toBe("");
    expect(plainLine("::: column")).toBe("");
    expect(plainLine(":::")).toBe("");
    expect(titleOf(":::: columns\n::: column\n\nGauche")).toBe("Gauche");
    expect(plainLine("::: autre chose")).toBe("::: autre chose");
  });
});
