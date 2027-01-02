import { describe, expect, test } from "bun:test";
import { parseMarkdown } from "../markdown/parser";
import { byteOf, faceName, widthOf } from "./faces";
import { PAGE, type Page, pdfFile } from "./file";
import { type Look, linesOf, piecesOf, type Sign, widestIn } from "./lines";
import { type Paper, pagesOf } from "./note";

const signOf = (text: string): Sign => ({
  advance: 1.2,
  ascent: 0.9,
  height: 1.2,
  key: `S${[...text].map((sign) => sign.codePointAt(0)).join("-")}`,
  left: 0,
  width: 1.2,
});
const paper: Paper = {
  family: "sans",
  imageOf: (src) =>
    src.length > 40 ? { height: 400, key: "I1", width: 900 } : null,
  signOf,
  size: 11,
};
const pages = (markdown: string, more: Partial<Paper> = {}) =>
  pagesOf(parseMarkdown(markdown), { ...paper, ...more });

/** What a page shows: each run of letters, where it stands from the top. */
function runs(page: Page) {
  const found: { left: number; size: number; text: string; y: number }[] = [];
  const run =
    /BT \/\S+ ([\d.]+) Tf [^\n]*\n\S+ Tc ([\d.-]+) ([\d.-]+) Td\n(.*) ET/g;
  for (const [, size, x, y, drawn] of page.content().matchAll(run)) {
    const text = [...drawn.matchAll(/\(((?:\\.|[^\\)])*)\)/g)]
      .map(([, letters]) =>
        letters.replace(/\\(\d{3}|.)/g, (_all, code: string) =>
          code.length === 3
            ? new TextDecoder("windows-1252").decode(
                new Uint8Array([Number.parseInt(code, 8)]),
              )
            : code,
        ),
      )
      .join("");
    found.push({
      left: Number(x),
      size: Number(size),
      text,
      y: PAGE.height - Number(y),
    });
  }
  return found;
}
const words = (page: Page) =>
  runs(page)
    .map(({ text }) => text)
    .join("\n");

const look: Look = { color: "#000000", family: "sans", size: 10 };
const cut = (text: string, width: number) =>
  linesOf(piecesOf(text, look, signOf), width).map((line) =>
    line.pieces.map((piece) => piece.text).join(""),
  );

describe("the faces of a PDF", () => {
  test("have the letters of French, and their widths", () => {
    for (const letter of "éèêëàâùûîïôœŒæçÇÉ«»’“”–—…€°²½") {
      expect(byteOf(letter)).toBeDefined();
    }
    expect(byteOf("→")).toBeUndefined();
    expect(widthOf("Wi i", { family: "sans" })).toBeCloseTo(1.666);
    expect(widthOf("œuf", { bold: true, family: "serif" })).toBeCloseTo(1.611);
    expect(widthOf("code", { family: "mono" })).toBeCloseTo(2.4);
    expect(faceName({ bold: true, family: "serif", italic: true })).toBe(
      "Times-BoldItalic",
    );
  });
});

describe("a text, cut into lines", () => {
  test("at its spaces, which do not count at the end of a line", () => {
    expect(cut("un deux trois quatre", 45)).toEqual([
      "un deux",
      "trois",
      "quatre",
    ]);
  });

  test("keeps together what a space does not part", () => {
    expect(cut("vraiment\u00a0? oui", 50)).toEqual(["vraiment\u00a0?", "oui"]);
    expect(cut("rendez-vous demain", 45)).toEqual([
      "rendez-",
      "vous",
      "demain",
    ]);
    expect(cut("de 10-12 h", 30)).toEqual(["de", "10-12", "h"]);
  });

  test("cuts a word longer than a line", () => {
    const lines = cut(`a ${"m".repeat(30)}`, 60);
    expect(lines.join("")).toBe(`a${"m".repeat(30)}`);
    for (const line of lines) {
      expect(widthOf(line, look) * 10).toBeLessThanOrEqual(60.01);
    }
  });

  test("sets apart the signs no face has", () => {
    const pieces = piecesOf("vers → Δt 👩‍🍳!", look, signOf);
    expect(pieces.filter(({ sign }) => sign).map(({ text }) => text)).toEqual([
      "→",
      "Δ",
      "👩‍🍳",
    ]);
    expect(widestIn(pieces)).toBeCloseTo(widthOf("vers", look) * 10);
  });
});

describe("the PDF of a note", () => {
  const long = Array.from(
    { length: 60 },
    (_, i) => `Ligne ${i + 1} de la note, ${"et la suite, ".repeat(i % 9)}fin.`,
  ).join("\n\n");

  test("says what the note says, in its order, and its page numbers", () => {
    const [page, ...others] = pages(
      "# Pain\n\nDe la *farine*, 2,50 €.\n\n- un\n- deux\n\n> cité",
    );
    expect(others).toHaveLength(0);
    expect(words(page)).toBe(
      "Pain\nDe la \nfarine\n, 2,50 €.\nun\ndeux\ncité\n1 / 1",
    );
  });

  test("has no date, nor the address of the note, nor of those it links", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const note = `Voir [Courses](/notes/${id}), [ici](/notes) et [le site](https://a.fr/été(1)).`;
    const made = pages(note, { titleOf: () => "Mes courses" });
    const file = new TextDecoder("latin1").decode(
      pdfFile(made, new Map(), "Pain"),
    );
    expect(file).not.toContain("/notes");
    expect(file).not.toContain(id);
    expect(file).not.toMatch(/Date|Producer|Creator|Author/);
    expect(file.match(/\/URI \(.*?\)>>/g)).toEqual([
      "/URI (https://a.fr/%C3%A9t%C3%A9\\(1\\))>>",
    ]);
    expect(words(made[0])).toContain("Mes courses");
  });

  test("keeps every line whole, inside the margins of a page", () => {
    const made = pages(long);
    expect(made.length).toBeGreaterThan(1);
    for (const page of made) {
      const text = runs(page).slice(0, -1);
      for (const { left, size, text: run, y } of text) {
        expect(left).toBeGreaterThan(50);
        expect(left + widthOf(run.trimEnd(), look) * size).toBeLessThan(545);
        expect(y - 0.8 * size).toBeGreaterThan(50);
        expect(y + 0.25 * size).toBeLessThan(786);
      }
    }
    expect(
      made
        .map(words)
        .join("\n")
        .match(/Ligne \d+/g),
    ).toHaveLength(60);
    expect(words(made[1])).toEndWith(`2 / ${made.length}`);
  });

  test("keeps a title with what it opens, wherever the page ends", () => {
    for (let lines = 20; lines < 50; lines++) {
      const made = pages(`${"texte\n\n".repeat(lines)}## Titre\n\nSuite`);
      const page = made.find((page) => words(page).includes("Titre"));
      expect(page && words(page)).toContain("Suite");
    }
  });

  test("leaves no line of a paragraph alone on its page", () => {
    const text = "Un long paragraphe qui se coupe en deux. ".repeat(18);
    for (let lines = 20; lines < 34; lines++) {
      const made = pages(`${"texte\n\n".repeat(lines)}${text}`);
      for (const page of made) {
        const there = new Set(
          runs(page)
            .filter(({ text }) => /paragraphe|coupe/.test(text))
            .map(({ y }) => y),
        );
        expect(there.size === 0 || there.size >= 3).toBe(true);
      }
    }
  });

  test("repeats the names of the columns when a table goes on", () => {
    const rows = Array.from({ length: 70 }, (_, i) => `| n${i} | ${i} |`);
    const made = pages(`| Nom | Prix |\n| --- | --: |\n${rows.join("\n")}`);
    expect(made.length).toBeGreaterThan(1);
    for (const page of made) {
      expect(words(page).match(/Nom/g)).toHaveLength(1);
    }
    expect(
      made
        .map(words)
        .join("\n")
        .match(/\bn\d+/g),
    ).toHaveLength(70);
  });

  test("goes on over several pages in a cell, a quote, code and columns", () => {
    const text = "mot ".repeat(2500);
    const code = "ligne\n".repeat(90);
    const two = `:::: columns\n::: column\n\n${text}\n\n:::\n::: column\n\ncourt\n\n:::\n::::`;
    const count = (markdown: string, word: RegExp) => {
      const made = pages(markdown);
      expect(made.length).toBeGreaterThan(1);
      return made.map(words).join(" ").match(word)?.length;
    };
    expect(count(`| a |\n| --- |\n| ${text} |`, /mot/g)).toBe(2500);
    expect(count(`> ${text}`, /mot/g)).toBe(2500);
    expect(count(`\`\`\`\n${code}\`\`\``, /ligne/g)).toBe(90);
    expect(count(`${two}\n\nAprès`, /mot/g)).toBe(2500);
  });

  test("fits an image in the page, and says where one not loaded is", () => {
    const data = `data:image/png;base64,${"A".repeat(40)}`;
    const [page] = pages(`![Chat](${data})\n\n![](https://a.fr/x.png)`);
    const [, width, height] =
      /q ([\d.]+) 0 0 ([\d.]+) [\d.]+ [\d.]+ cm \/I1/.exec(page.content()) ??
      [];
    expect(Number(width)).toBeCloseTo(493.23, 1);
    expect(Number(height)).toBeCloseTo((493.23 * 4) / 9, 1);
    expect(words(page)).toContain("Image : a.fr");
  });

  test("asks for no image hosted elsewhere", () => {
    const asked: string[] = [];
    const imageOf = (src: string) => {
      asked.push(src);
      return null;
    };
    const [page] = pages(
      "![](https://a.fr/b.png)\n\n![Autre](data:image/png;base64,AAAA)",
      { imageOf },
    );
    expect(asked).toEqual(["data:image/png;base64,AAAA"]);
    expect(words(page)).toContain("Image : a.fr");
  });

  test("is a file any reader opens: each thing where the index says", () => {
    const made = pages(`# 🍞 Pain\n\n${long}`);
    const dots = { data: new Uint8Array(3), height: 1, width: 1 };
    const pictures = new Map([
      [signOf("🍞").key, { ...dots, kind: "dots" as const }],
    ]);
    const bytes = pdfFile(made, pictures, "Pain été");
    const file = new TextDecoder("latin1").decode(bytes);
    const start = Number(/startxref\n(\d+)/.exec(file)?.[1]);
    expect(file.slice(start, start + 4)).toBe("xref");
    const index = [...file.slice(start).matchAll(/^(\d{10}) 00000 n $/gm)];
    index.forEach(([, at], i) => {
      expect(file.slice(Number(at))).toStartWith(`${i + 1} 0 obj`);
    });
    expect(file).toContain(`/Size ${index.length + 1}`);
    for (const [, size, rest] of file.matchAll(
      /\/Length (\d+)>>\nstream\n([\s\S]*?)\nendstream/g,
    )) {
      expect(rest).toHaveLength(Number(size));
    }
    expect(file).toContain("/Title <FEFF005000610069006E002000E9007400E9>");
    // Searched for, or copied: the sign, not its picture.
    expect(file).toContain("<01> <D83CDF5E>");
  });

  test("holds every word, in the margins, over no other, whatever the note", () => {
    // Always the same numbers, so that a failure can be found again.
    let state = 11;
    const upTo = (most: number) => {
      state = (state * 1_664_525 + 1_013_904_223) % 2 ** 32;
      return Math.floor((state / 2 ** 32) * most);
    };
    let word = 0;
    const words = (most: number) =>
      Array.from({ length: 1 + upTo(most) }, () => {
        const mark = ["", "", "", "**", "*", "==", "~~", "`"][upTo(8)];
        return `${mark}m${word++}${"n".repeat(1 + upTo(9))}${mark}`;
      }).join(" ");
    const inside = (text: string, before: string) =>
      text.replace(/^/gm, before).replace(/^ +$/gm, "");
    const block = (depth = 0): string =>
      [
        () => words(140),
        () => `${"#".repeat(1 + upTo(6))} ${words(18)}`,
        () => `${words(12)} 🍞 →`,
        () =>
          Array.from({ length: 1 + upTo(9) }, (_, i) =>
            depth < 3 && upTo(4) === 0
              ? `${["- ", "- [x] ", `${i + 1}. `][depth]}${words(9)}\n\n${inside(block(depth + 1), "   ")}`
              : `${["- ", "- [ ] ", `${i + 1}. `][depth % 3]}${words(30)}`,
          ).join("\n"),
        () => (depth < 3 ? inside(block(depth + 1), "> ") : words(9)),
        () => `\`\`\`\nm${word++}n = 1;\n\n${"ligne\n".repeat(upTo(40))}\`\`\``,
        () => {
          const columns = 1 + upTo(6);
          const row = (most: number) =>
            `| ${Array.from({ length: columns }, () => words(most)).join(" | ")} |`;
          return [
            row(2),
            `|${" --- |".repeat(columns)}`,
            ...Array.from({ length: upTo(14) }, () => row(1 + upTo(20))),
          ].join("\n");
        },
        () => "---",
      ][upTo(8)]();
    for (let i = 0; i < 300; i++) {
      word = 0;
      const blocks = Array.from({ length: 1 + upTo(12) }, () => block());
      if (i % 3 === 0) {
        // Anywhere, with something after them or not.
        blocks.splice(
          upTo(blocks.length + 1),
          0,
          `:::: columns\n::: column\n\n${block(3)}\n\n:::\n::: column\n\n${block(3)}\n\n:::\n::::`,
        );
      }
      const note = blocks.join("\n\n");
      const made = pages(note);
      const shown: string[] = [];
      for (const [at, page] of made.entries()) {
        const found = runs(page);
        // No page for nothing: a word on it, or a line.
        expect(found.length > 1 || / re f$/m.test(page.content())).toBe(true);
        expect(found.pop()?.text).toBe(`${at + 1} / ${made.length}`);
        for (const { left, size, y } of found) {
          expect(left).toBeGreaterThan(50);
          expect(y - 0.8 * size).toBeGreaterThan(50);
          expect(y + 0.25 * size).toBeLessThan(787);
        }
        shown.push(...found.map(({ text }) => text.trim()));
        // Two runs one over the other, on lines of their own, do not touch.
        const sorted = found.toSorted((a, b) => a.y - b.y);
        sorted.forEach((run, i) => {
          for (const next of sorted.slice(i + 1)) {
            const apart = next.y - run.y;
            if (apart > 0.9 * next.size) {
              break;
            }
            const right = run.left + 0.45 * run.size * run.text.trim().length;
            if (apart > 1 && next.left >= run.left && next.left < right) {
              throw new Error(`"${run.text}" under "${next.text}"\n${note}`);
            }
          }
        });
      }
      // As Markdown reads it: the words of the note, all of them.
      const doc = parseMarkdown(note);
      const all = doc.textBetween(0, doc.content.size, " ").match(/m\d+n/g);
      const seen = new Set(shown.join("").match(/m\d+n/g));
      // Cut in two by a cell narrower than it, then by the end of a page.
      const cut = (name: string) =>
        [...name].some(
          (_, at) =>
            at > 0 &&
            shown.some((text) => text.endsWith(name.slice(0, at))) &&
            shown.some((text) => text.startsWith(name.slice(at))),
        );
      const lost = [...new Set(all)].filter(
        (name) => !(seen.has(name) || cut(name)),
      );
      if (lost.length > 0) {
        throw new Error(`${lost.join(" ")} lost\n${note}`);
      }
    }
  });

  test("of a blank note is a blank page", () => {
    expect(pages("")).toHaveLength(1);
    expect(words(pages("")[0])).toBe("1 / 1");
  });
});
