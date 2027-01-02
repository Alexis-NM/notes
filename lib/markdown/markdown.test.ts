import { describe, expect, test } from "bun:test";
import { Fragment, type MarkType, type Node } from "prosemirror-model";
import { Transform } from "prosemirror-transform";
import { expectSteady } from "../testing";
import { looksLikeMarkdown, parseMarkdown } from "./parser";
import { isSafeHref, isSafeSrc, schema } from "./schema";
import {
  fragmentToMarkdown,
  serializeMarkdown,
  trimMarkdown,
} from "./serializer";

const roundTrip = (markdown: string) =>
  serializeMarkdown(parseMarkdown(markdown));

/** Where its links lead. */
function linksOf(doc: Node): string[] {
  const links: string[] = [];
  doc.descendants(({ marks }) => {
    links.push(
      ...marks
        .filter(({ type }) => type === schema.marks.link)
        .map(({ attrs }) => attrs.href),
    );
  });
  return links;
}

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
    const doc = parseMarkdown(
      "See https://example.com, not example.org, a@example.org or <b>x</b>",
    );
    expect(linksOf(doc)).toEqual(["https://example.com"]);
    expect(doc.textContent).toContain("<b>x</b>");
  });

  test("takes a sign escaped in an address for that sign", () => {
    for (const [markdown, address] of [
      ["Voir https://a.fr/Pain\\_(aliment).", "https://a.fr/Pain_(aliment)"],
      ["Voir https://a.fr/\\~lea/\\*", "https://a.fr/~lea/"],
      ["\\[https://a.fr/x_y\\]", "https://a.fr/x_y"],
      ["https://a.fr/x\\\nsuite", "https://a.fr/x"],
      ["https://a.fr/__init__.py", "https://a.fr/__init__.py"],
      [
        "`https://a.fr/x\\_y` https://a.fr/🍞\\_ ",
        "https://a.fr/%F0%9F%8D%9E_",
      ],
    ]) {
      expect(linksOf(parseMarkdown(markdown)), markdown).toEqual([address]);
    }
    expect(parseMarkdown("https://a.fr/🍞\\_(b) fin").textContent).toBe(
      "https://a.fr/🍞_(b) fin",
    );
    expect(parseMarkdown("https://a.fr/x\\\nsuite").child(0).childCount).toBe(
      3,
    );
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

describe("empty lines", () => {
  test("are kept, under a title, at the end, in a quote or an item", () => {
    for (const markdown of [
      "# Titre\n\n\u00a0\n\nTexte",
      "# Titre\n\n\u00a0\n\n\u00a0\n\nTexte",
      "Texte\n\n\u00a0",
      "- un\n\n\u00a0\n\n- deux",
      "- un\n\n  \u00a0\n\n  suite",
      "> un\n>\n> \u00a0\n>\n> deux",
      "Un saut\\\n\u00a0\n\nSuite",
    ]) {
      expect(roundTrip(markdown)).toBe(markdown);
    }
  });

  test("read back empty, not as a space", () => {
    const doc = parseMarkdown("# Titre\n\n\u00a0\n\n&nbsp;\n\nTexte");
    expect(doc.childCount).toBe(4);
    expect(doc.child(1).content.size).toBe(0);
    expect(doc.child(2).content.size).toBe(0);
  });

  test("leave a note with nothing else empty", () => {
    const { paragraph } = schema.nodes;
    const blank = schema.topNodeType.create(null, [
      paragraph.create(),
      paragraph.create(),
    ]);
    expect(serializeMarkdown(blank)).toBe("");
  });

  test("do not count the one to type in after a table", () => {
    const { paragraph } = schema.nodes;
    const table = parseMarkdown("| a |\n| --- |").child(0);
    const written = (after: number) =>
      serializeMarkdown(
        schema.topNodeType.create(null, [
          table,
          ...Array.from({ length: after }, () => paragraph.create()),
        ]),
      );
    expect(written(1)).toBe("| a |\n| --- |");
    expect(written(2)).toBe("| a |\n| --- |\n\n\u00a0\n\n\u00a0");
  });
});

describe("line breaks", () => {
  test("stay as they are in a quote and a list", () => {
    for (const markdown of [
      "> un\\\n> deux",
      "> un **gras**\\\n> deux",
      "- un\\\n  deux",
      "> - un\\\n>   deux",
    ]) {
      expect(roundTrip(markdown)).toBe(markdown);
    }
  });

  test("keep bold words whole, however many follow them", () => {
    const { hard_break, paragraph } = schema.nodes;
    const bold = [schema.marks.strong.create()];
    const br = () => hard_break.create(null, null, bold);
    const written = (...content: Node[]) =>
      serializeMarkdown(
        schema.topNodeType.create(null, paragraph.create(null, content)),
      );
    const text = (words: string, marks = bold) => schema.text(words, marks);
    expect(written(text("un :"), br(), br(), text("deux", []))).toBe(
      "**un :**\\\n\\\ndeux",
    );
    expect(written(text("un"), br(), br(), text("deux"))).toBe(
      "**un**\\\n\\\n**deux**",
    );
    // One alone inside the words stays in them.
    expect(written(text("un"), br(), text("deux"))).toBe("**un\\\ndeux**");
    for (const markdown of [
      "**un :**\\\n\\\ndeux",
      "**un**\\\n\\\n**deux**",
      "**un\\\ndeux**",
    ]) {
      expect(roundTrip(markdown)).toBe(markdown);
    }
  });

  test("and empty lines leave nothing at the end of an exported note", () => {
    expect(trimMarkdown("Texte\\\n\u00a0")).toBe("Texte");
    expect(trimMarkdown("Texte\n\n\u00a0\n\n\u00a0")).toBe("Texte");
    expect(trimMarkdown("C:\\")).toBe("C:\\");
  });

  test("become a space in a heading, one line in Markdown", () => {
    const { hard_break, heading } = schema.nodes;
    const doc = schema.topNodeType.create(
      null,
      heading.create({ level: 1 }, [
        schema.text("un"),
        hard_break.create(),
        schema.text("deux"),
      ]),
    );
    expect(serializeMarkdown(doc)).toBe("# un deux");
  });
});

describe("columns", () => {
  const two = (left: string, right: string) =>
    `:::: columns\n::: column\n\n${left}\n\n:::\n::: column\n\n${right}\n\n:::\n::::`;

  test("read side by side, and are written back", () => {
    const markdown = two("Gauche\n\n- un\n- deux", "## Droite");
    const doc = parseMarkdown(markdown);
    expect(doc.childCount).toBe(1);
    expect(doc.child(0).type.name).toBe("columns");
    expect(doc.child(0).childCount).toBe(2);
    expect(doc.child(0).child(0).child(1).type.name).toBe("bullet_list");
    expect(roundTrip(markdown)).toBe(markdown);
  });

  test("may be empty, and hold a fence in their code", () => {
    const empty = parseMarkdown(two("Gauche", "")).child(0);
    expect(empty.child(1).childCount).toBe(1);
    expect(empty.child(1).textContent).toBe("");
    const code = two("```\n:::\n```", "Droite");
    expect(parseMarkdown(code).child(0).childCount).toBe(2);
    expect(roundTrip(code)).toBe(code);
  });

  test("stay text when they are not whole, alone or inside something", () => {
    for (const markdown of [
      ":::: columns\n::: column\n\nSeule\n\n:::\n::::",
      ":::: columns\n::: column\n\nJamais fermée",
      ":::: columns\n\nSans colonne\n\n::::",
      `> ${two("a", "b").replaceAll("\n", "\n> ")}`,
    ]) {
      const doc = parseMarkdown(markdown);
      expect(doc.child(0).type.name).not.toBe("columns");
      expect(doc.textContent).toContain(":::");
    }
  });

  test("are not made from words that look like them", () => {
    const text = schema.topNodeType.create(
      null,
      schema.nodes.paragraph.create(null, schema.text(":::: columns")),
    );
    expect(serializeMarkdown(text)).toBe("\\:::: columns");
    expect(parseMarkdown("\\:::: columns").textContent).toBe(":::: columns");
  });
});

describe("links to other notes", () => {
  const id = "1b4e28ba-2fa1-41d2-883f-0016d3cca427";

  test("become a node that holds the note, and are written back", () => {
    for (const markdown of [
      `Voir [Courses](/notes/${id}) ici`,
      `- [Courses](/notes/${id})\n- autre`,
      `> **Voir [Courses](/notes/${id})**`,
      `[Un \\[titre\\] à crochets](/notes/${id})`,
    ]) {
      expect(roundTrip(markdown)).toBe(markdown);
    }
    const link = parseMarkdown(`[Courses](/notes/${id})`).child(0).child(0);
    expect(link.type.name).toBe("note_link");
    expect(link.attrs).toEqual({ id, title: "Courses" });
  });

  test("are written under the title the note has now", () => {
    const doc = parseMarkdown(`[Courses](/notes/${id})`);
    expect(serializeMarkdown(doc, () => "Marché")).toBe(
      `[Marché](/notes/${id})`,
    );
    expect(serializeMarkdown(doc, () => null)).toBe(`[Courses](/notes/${id})`);
  });

  test("keep words of their own, with the title beside them", () => {
    const markdown = `[ma liste](/notes/${id} "Courses")`;
    const word = parseMarkdown(markdown).child(0).child(0);
    expect(word.text).toBe("ma liste");
    expect(roundTrip(markdown)).toBe(markdown);
  });

  test("leave other addresses of the site alone", () => {
    const node = parseMarkdown("[corbeille](/notes/trash)").child(0).child(0);
    expect(node.isText).toBe(true);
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

  test("leaves an address alone as a browser wants it", () => {
    const copied = (markdown: string) =>
      fragmentToMarkdown(parseMarkdown(markdown).content);
    expect(copied("https://a.fr/Pain_(aliment)")).toBe(
      "https://a.fr/Pain_(aliment)",
    );
    expect(copied("Voir https://a.fr/x")).toBe("Voir <https://a.fr/x>");
    expect(copied("[ici](https://a.fr/x)")).toBe("[ici](https://a.fr/x)");
    expect(copied("\\<b>")).toBe("<b>");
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
      ":::: columns\n::: column",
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

describe("a text made to be slow", () => {
  const signs = (bit: string) => (length: number) =>
    bit.repeat(length / bit.length);
  const written = (text: string) =>
    serializeMarkdown(
      schema.topNodeType.create(
        null,
        schema.nodes.paragraph.create(null, schema.text(text)),
      ),
    );

  test("is read, recognized and written in no time", () => {
    const columns = signs(":::: columns\n::: column\n");
    expectSteady((length) => parseMarkdown(columns(length)));
    expectSteady((length) => parseMarkdown(`${columns(length)}:::`));
    expectSteady((length) => looksLikeMarkdown("[".repeat(length)));
    expectSteady((length) => trimMarkdown(written(`a${" ".repeat(length)}b`)));
  });

  test("so are addresses, and what looks like some", () => {
    for (const bit of [
      "https://",
      "https://a.fr/\\_(",
      "https://a.fr]",
      "https://a.fr/(<",
      "mailto:a@b.fr ",
    ]) {
      expectSteady((length) => parseMarkdown(signs(bit)(length)));
      expectSteady((length) => written(signs(bit)(length)));
    }
    expectSteady((length) =>
      parseMarkdown(`https://a.fr/\\_${"*".repeat(length)}a`),
    );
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

describe("what a save must not change", () => {
  const ID = "1b4e28ba-2fa1-41d2-883f-0016d3cca427";
  const { hard_break, note_link, paragraph } = schema.nodes;
  const doc = (...content: Node[]) => schema.topNodeType.create(null, content);
  const line = (words: string) => paragraph.create(null, schema.text(words));
  /** The note as it is after a save and a reload. */
  const reloaded = (note: Node) => parseMarkdown(serializeMarkdown(note));

  test("text before an image stays with it", () => {
    for (const markdown of [
      "# Titre\n\nSchéma : ![s](https://example.com/a.png)",
      "Un\n\nDeux ![s](https://example.com/a.png) trois",
      "> Un\n>\n> Deux ![s](https://example.com/a.png)",
      '![s](https://example.com/a\\(1\\).png "Un titre")',
    ]) {
      expect(roundTrip(markdown)).toBe(markdown);
    }
  });

  test("a note linked inside a web link keeps being one", () => {
    const link = schema.marks.link.create({ href: "https://example.com" });
    const note = doc(
      paragraph.create(null, [
        schema.text("Voir ", [link]),
        note_link.create({ id: ID, title: "Courses" }, null, [link]),
        schema.text(" ici", [link]),
      ]),
    );
    const line = reloaded(note).child(0);
    expect(line.textContent).toBe("Voir Courses ici");
    expect(line.child(1).type).toBe(note_link);
    expect(line.child(0).marks).toHaveLength(1);
  });

  test("an exclamation mark before a link does not make an image", () => {
    const link = schema.marks.link.create({ href: "https://example.com" });
    const after = [
      note_link.create({ id: ID, title: "Courses" }),
      schema.text("ici", [link]),
    ];
    for (const node of after) {
      const line = reloaded(
        doc(paragraph.create(null, [schema.text("Vite !"), node])),
      ).child(0);
      expect(line.childCount).toBe(2);
      expect(line.child(0).text).toBe("Vite !");
      expect(line.child(1).type).toBe(node.type);
    }
  });

  test("words read back as they were typed", () => {
    for (const words of [
      "2024.",
      "1) d'abord",
      "+",
      "- un",
      "#",
      "> cité",
      "la méthode __init__ de la classe",
      "écrire &nbsp; ou &#35; ou &lt;div&gt;",
      "<https://example.com> entre chevrons",
      "a ==",
    ]) {
      expect(reloaded(doc(line(words))).textContent).toBe(words);
      expect(reloaded(doc(line(words))).child(0).type).toBe(paragraph);
    }
    for (const title of ["Langage C #", "#", "Partie ##"]) {
      const { heading } = schema.nodes;
      const words = schema.text(title);
      for (const typed of [words, [words, hard_break.create()]]) {
        const [back] = reloaded(doc(heading.create(null, typed))).children;
        expect(back.textContent).toBe(title);
      }
    }
  });

  test("an address comes back as it was typed, with what is around it", () => {
    const address = "https://a.fr/Pain_(aliment)/~b*c?d==e";
    const { highlight, strike, strong } = schema.marks;
    const typed = (words: string, ...marks: MarkType[]) =>
      schema.text(
        words,
        marks.map((type) => type.create()),
      );
    for (const line of [
      [typed(address)],
      [typed(`Voir [${address}], ou é${address}.`)],
      [typed("Voir "), typed(address, highlight), typed(" ici")],
      [typed(address, strike), typed("ici")],
      [typed(`${address}/`), typed("gras", strong)],
      [typed(address), hard_break.create(), typed("suite")],
    ]) {
      const note = doc(paragraph.create(null, line));
      const back = reloaded(note);
      const withoutLinks = new Transform(back).removeMark(
        0,
        back.content.size,
        schema.marks.link,
      ).doc;
      expect(withoutLinks.toString()).toBe(note.toString());
      expect(linksOf(back)[0]).toStartWith(address);
    }
  });

  test("a line set back stays so, and is not read as code", () => {
    const [four, tab, two] = ["    pain", "\tlait", "  sel"].map((words) =>
      reloaded(doc(line(words))).child(0),
    );
    expect(four.type).toBe(paragraph);
    expect(four.textContent).toBe("\u00a0\u00a0\u00a0\u00a0pain");
    expect(tab.textContent).toBe("\u00a0\u00a0\u00a0\u00a0lait");
    expect(two.textContent).toBe("\u00a0\u00a0sel");
    const task = schema.nodes.list_item.create(
      { checked: true },
      line("  sel"),
    );
    const list = reloaded(doc(schema.nodes.bullet_list.create(null, task)));
    expect(list.textContent).toBe("\u00a0\u00a0sel");
  });

  test("a line under another makes neither a title nor a table of it", () => {
    for (const under of ["=", "===", "---", "| --- |", ":-- | --", "  "]) {
      const words = [schema.text("a | b"), hard_break.create()];
      const note = reloaded(
        doc(paragraph.create(null, [...words, schema.text(under)])),
      );
      expect(note.childCount).toBe(1);
      expect(note.child(0).type).toBe(paragraph);
      expect(note.textContent.trimEnd()).toBe(`a | b${under}`.trimEnd());
    }
  });

  test("bold words against a sign keep their bold, and gain no space", () => {
    const bold = schema.marks.strong.create();
    const lit = schema.marks.highlight.create();
    const code = schema.marks.code.create();
    for (const words of [
      [schema.text("Note :", [bold]), schema.text("texte")],
      [schema.text("Attention"), schema.text("!", [bold])],
      [schema.text("l"), schema.text("'été'", [lit]), schema.text("dernier")],
      [schema.text("a", [bold]), schema.text("!", [lit]), schema.text("b")],
      [schema.text("a"), schema.text("= b =", [lit]), schema.text("= c")],
      [schema.text("x =="), schema.text("y", [code]), schema.text("== z")],
      [
        schema.text(" a ", [code]),
        schema.text(" puis "),
        schema.text("`", [code]),
      ],
    ]) {
      const note = doc(paragraph.create(null, words));
      expect(reloaded(note).toString()).toBe(note.toString());
    }
  });

  test("a link keeps its words, its address and the title beside it", () => {
    const { link } = schema.marks;
    for (const attrs of [
      { href: "https://example.com/a(b)", title: null },
      { href: "https://example.com/?a=1&b=2", title: 'Un "titre" \\' },
      { href: `/notes/${ID}`, title: "C:\\" },
    ]) {
      const words = schema.text("ici", [link.create(attrs)]);
      const [mark] = reloaded(doc(paragraph.create(null, words))).child(0)
        .children[0].marks;
      expect(mark.attrs).toEqual(attrs);
    }
    const named =
      "![Vue de https://example.com en **mai**](https://a.fr/b.png)";
    expect(parseMarkdown(named).child(0).child(0).attrs.alt).toBe(
      "Vue de https://example.com en mai",
    );
  });

  test("two lists side by side are one, as close as they were", () => {
    const list = (words: string) =>
      schema.nodes.bullet_list.create(
        null,
        schema.nodes.list_item.create(null, line(words)),
      );
    expect(serializeMarkdown(doc(list("un"), list("deux"), line("fin")))).toBe(
      "- un\n- deux\n\nfin",
    );
  });

  test("a list in an item stays one, whatever it starts with", () => {
    const { bullet_list, list_item, ordered_list } = schema.nodes;
    const item = (...content: Node[]) => list_item.create(null, content);
    const line = (words = "") =>
      paragraph.create(null, words ? schema.text(words) : null);
    for (const inner of [
      ordered_list.create({ order: 2 }, item(line("Cuire"))),
      bullet_list.create(null, item(line())),
      bullet_list.create(null, [item(line()), item(line("Cuire"))]),
      ordered_list.create({ order: 1 }, item(line())),
    ]) {
      const note = doc(
        bullet_list.create(null, [
          item(line("Attendre"), inner),
          item(line("Fin")),
        ]),
      );
      const list = reloaded(note).child(0);
      expect(list.childCount).toBe(2);
      expect(list.child(0).childCount).toBe(2);
      expect(list.child(0).child(0).textContent).toBe("Attendre");
      expect(list.child(0).child(1).type).toBe(inner.type);
      expect(list.child(0).child(1).childCount).toBe(inner.childCount);
      expect(list.child(0).child(1).textContent).toBe(inner.textContent);
    }
  });

  test("columns hold any line, code or colons included", () => {
    const { column, columns } = schema.nodes;
    const code = schema.marks.code.create();
    for (const words of [
      schema.text("a``b", [code]),
      schema.text("``` x", [code]),
      schema.text(" ::: suite"),
      schema.text(":::"),
    ]) {
      const note = doc(
        columns.create(null, [
          column.create(null, paragraph.create(null, words)),
          column.create(null, paragraph.create(null, schema.text("droite"))),
        ]),
      );
      const set = reloaded(note).child(0);
      expect(set.type).toBe(columns);
      expect(set.child(0).textContent.trim()).toBe(words.text?.trim() ?? "");
      expect(set.child(1).textContent).toBe("droite");
    }
  });

  test("a line with only spaces stays, as an empty one", () => {
    expect(reloaded(doc(line("Un"), line(" "), line("Deux"))).childCount).toBe(
      3,
    );
    expect(
      reloaded(doc(line("Un"), paragraph.create(null, hard_break.create())))
        .childCount,
    ).toBe(2);
  });

  test("words copied from one column come without its fences", () => {
    const { column, columns } = schema.nodes;
    const held = (words: string) =>
      column.create(null, paragraph.create(null, schema.text(words)));
    const one = columns.create(null, held("gauche"));
    expect(fragmentToMarkdown(Fragment.from(one))).toBe("gauche");
    const both = columns.create(null, [held("gauche"), held("droite")]);
    expect(fragmentToMarkdown(Fragment.from(both))).toStartWith(":::: columns");
  });
});
