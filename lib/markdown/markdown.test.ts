import { describe, expect, test } from "bun:test";
import { looksLikeMarkdown, parseMarkdown } from "./parser";
import { isSafeHref, isSafeSrc, schema } from "./schema";
import { fragmentToMarkdown, serializeMarkdown } from "./serializer";

const roundTrip = (markdown: string) =>
  serializeMarkdown(parseMarkdown(markdown));

describe("parseMarkdown", () => {
  test("reads headings, emphasis, code and links", () => {
    const doc = parseMarkdown(
      "# Title\n\nSome **bold**, *em*, ~~gone~~, `code` and [a link](https://example.com).",
    );
    expect(doc.child(0).type.name).toBe("heading");
    expect(doc.child(0).attrs.level).toBe(1);
    const paragraph = doc.child(1);
    const marked = (name: string) => {
      let found = "";
      paragraph.forEach((node) => {
        if (node.marks.some((mark) => mark.type.name === name)) {
          found += node.text;
        }
      });
      return found;
    };
    expect(marked("strong")).toBe("bold");
    expect(marked("em")).toBe("em");
    expect(marked("strike")).toBe("gone");
    expect(marked("code")).toBe("code");
    expect(marked("link")).toBe("a link");
  });

  test("reads task lists, and not an escaped box", () => {
    const doc = parseMarkdown("- [ ] todo\n- [x] done\n- \\[ ] plain");
    const list = doc.child(0);
    expect(list.type.name).toBe("bullet_list");
    expect(list.child(0).attrs.checked).toBe(false);
    expect(list.child(0).textContent).toBe("todo");
    expect(list.child(1).attrs.checked).toBe(true);
    expect(list.child(2).attrs.checked).toBeNull();
    expect(list.child(2).textContent).toBe("[ ] plain");
  });

  test("reads tables with their alignment", () => {
    const doc = parseMarkdown("| a | b |\n|:--|--:|\n| 1 | 2 |");
    const table = doc.child(0);
    expect(table.type.name).toBe("table");
    expect(table.childCount).toBe(2);
    expect(table.child(0).child(0).type.name).toBe("table_header");
    expect(table.child(0).child(0).attrs.align).toBe("left");
    expect(table.child(1).child(1).attrs.align).toBe("right");
    expect(table.child(1).child(1).textContent).toBe("2");
  });

  test("links web addresses, not domain names, and shows HTML as text", () => {
    const doc = parseMarkdown("See https://example.com and node.js <b>x</b>");
    const links: string[] = [];
    doc.descendants((node) => {
      for (const mark of node.marks) {
        if (mark.type.name === "link") {
          links.push(mark.attrs.href);
        }
      }
    });
    expect(links).toEqual(["https://example.com"]);
    expect(doc.textContent).toContain("<b>x</b>");
  });

  test("gives an empty paragraph for an empty note", () => {
    const doc = parseMarkdown("");
    expect(doc.childCount).toBe(1);
    expect(doc.child(0).type.name).toBe("paragraph");
  });
});

describe("serializeMarkdown", () => {
  test("writes back what it read", () => {
    for (const markdown of [
      "# Title\n\nA paragraph.",
      "Some **bold**, *em*, ~~gone~~ and `code`.",
      "[a link](https://example.com) and <https://example.org>",
      "- one\n- two\n  - nested",
      "1. first\n2. second",
      "3. starts at three\n4. four",
      "- [ ] todo\n- [x] done",
      "> quoted\n>\n> - list in quote",
      "```js\nconst x = 1;\n```",
      "````\n```\nfence inside\n```\n````",
      "---",
      "![alt](https://example.com/pic.png)",
      "line one\\\nline two",
      "| a | b |\n| :-- | --: |\n| 1 | 2 |",
      "snake_case stays, 2\\*3 is escaped",
    ]) {
      expect(roundTrip(markdown)).toBe(markdown);
    }
  });

  test("is stable: writing what it wrote changes nothing", () => {
    for (const markdown of [
      "* star bullets\n* become dashes",
      "Setext\n======",
      "a\nsoft break",
      "| x |\n|---|\n| pipe \\| inside |",
      "- loose\n\n- list",
      "Text after\\\n- a break that looks like a list",
    ]) {
      const once = roundTrip(markdown);
      expect(roundTrip(once)).toBe(once);
    }
  });

  test("normalizes other spellings of the same thing", () => {
    expect(roundTrip("* star")).toBe("- star");
    expect(roundTrip("Setext\n======")).toBe("# Setext");
    expect(roundTrip("a\nsoft break")).toBe("a soft break");
  });

  test("escapes what would start a block after a line break", () => {
    const md = roundTrip("Text after\\\n\\- not a list");
    expect(md).toBe("Text after\\\n\\- not a list");
    expect(parseMarkdown(md).childCount).toBe(1);
  });

  test("escapes pipes inside table cells", () => {
    const doc = schema.node("doc", null, [
      schema.nodes.table.create(null, [
        schema.nodes.table_row.create(null, [
          schema.nodes.table_header.create(null, schema.text("a|b")),
        ]),
      ]),
    ]);
    const md = serializeMarkdown(doc);
    expect(md).toBe("| a\\|b |\n| --- |");
    expect(parseMarkdown(md).child(0).child(0).child(0).textContent).toBe(
      "a|b",
    );
  });
});

describe("fragmentToMarkdown", () => {
  test("serializes inline content and loose list items", () => {
    const doc = parseMarkdown("Some **bold** text\n\n- one\n- two");
    const paragraph = doc.child(0);
    expect(fragmentToMarkdown(paragraph.content)).toBe("Some **bold** text");
    const list = doc.child(1);
    expect(fragmentToMarkdown(list.content)).toBe("- one\n- two");
  });
});

describe("the highlighter", () => {
  test("reads ==text== as highlighted, and writes it back", () => {
    const doc = parseMarkdown(
      "Un ==mot surligné== ici, et ==**gras** aussi==.",
    );
    const marked: string[] = [];
    doc.descendants((node) => {
      if (node.isText && schema.marks.highlight.isInSet(node.marks)) {
        marked.push(node.text ?? "");
      }
    });
    expect(marked).toEqual(["mot surligné", "gras", " aussi"]);
    expect(roundTrip("Un ==mot surligné== ici, et ==**gras** aussi==.")).toBe(
      "Un ==mot surligné== ici, et ==**gras** aussi==.",
    );
  });

  test("leaves equal signs that are not a pair alone", () => {
    expect(roundTrip("si a == b, alors b == a")).toBe(
      "si a == b, alors b == a",
    );
    const literal = schema.topNodeType.create(
      null,
      schema.nodes.paragraph.create(null, schema.text("a==b==c")),
    );
    const written = serializeMarkdown(literal);
    expect(written).toBe("a\\==b\\==c");
    expect(parseMarkdown(written).textContent).toBe("a==b==c");
  });
});

describe("looksLikeMarkdown", () => {
  test("recognizes Markdown", () => {
    for (const text of [
      "# Title",
      "Intro\n\n## Section",
      "- item\n- item",
      "1. step",
      "> quote",
      "```\ncode\n```",
      "| a | b |",
      "---",
      "Some **bold** here",
      "Some `code` here",
      "Some ==highlighted== words",
      "A [link](https://example.com)",
    ]) {
      expect(looksLikeMarkdown(text)).toBe(true);
    }
  });

  test("leaves plain text alone", () => {
    for (const text of [
      "Hello\nWorld",
      "12 rue de la Paix\n75002 Paris",
      "#hashtag and 3 * 4",
      "un - tiret au milieu",
      "https://example.com",
    ]) {
      expect(looksLikeMarkdown(text)).toBe(false);
    }
  });
});

describe("safe addresses", () => {
  test("isSafeHref", () => {
    expect(isSafeHref("https://example.com")).toBe(true);
    expect(isSafeHref("mailto:a@b.c")).toBe(true);
    expect(isSafeHref("#section")).toBe(true);
    expect(isSafeHref("/notes")).toBe(true);
    expect(isSafeHref("javascript:alert(1)")).toBe(false);
    expect(isSafeHref(" JavaScript:alert(1)")).toBe(false);
    expect(isSafeHref("//evil.example")).toBe(false);
    expect(isSafeHref("data:text/html,x")).toBe(false);
  });

  test("isSafeSrc", () => {
    expect(isSafeSrc("https://example.com/a.png")).toBe(true);
    expect(isSafeSrc("data:image/png;base64,AAAA")).toBe(true);
    expect(isSafeSrc("data:image/svg+xml;base64,AAAA")).toBe(false);
    expect(isSafeSrc("javascript:x")).toBe(false);
  });
});
