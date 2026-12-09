import { describe, expect, test } from "bun:test";
import {
  cleanName,
  countWords,
  fileName,
  fold,
  isContent,
  isFolderName,
  isId,
  isVersion,
  plainLine,
  snippetOf,
  splitAtMatch,
  TITLE_MAX,
  titleOf,
} from "./notes";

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
      expect(isId(value)).toBe(false);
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
    expect(titleOf("\\# not a heading")).toBe("# not a heading");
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

describe("search", () => {
  test("fold lowercases and drops accents, keeping where each letter was", () => {
    const { folded, from } = fold("Été à Noël");
    expect(folded).toBe("ete a noel");
    expect(from.length).toBe(folded.length);
    expect(from[folded.indexOf("noel")]).toBe("Été à ".length);
  });

  test("snippetOf shows plain text around the first match", () => {
    const content = `# Voyage\n\nNous partirons **cet été** vers la mer, ${"puis ".repeat(30)}la fin.`;
    const snippet = snippetOf(content, "ETE");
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

describe("countWords", () => {
  test("counts words, whatever their language and punctuation", () => {
    expect(countWords("")).toBe(0);
    expect(countWords("  ")).toBe(0);
    expect(countWords("Bonjour le monde")).toBe(3);
    expect(countWords("C'est l’été — vingt-deux ans, 3,5 km !")).toBe(7);
    expect(countWords("- [ ] item\n# Titre")).toBe(2);
  });
});

describe("fileName", () => {
  test("makes a short, plain file name from the title", () => {
    expect(fileName("Liste de courses — été 2026 !")).toBe(
      "liste-de-courses-ete-2026.md",
    );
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
