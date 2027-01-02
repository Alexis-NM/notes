import { expect, test } from "bun:test";
import type { Mark, Node } from "prosemirror-model";
import { parseMarkdown } from "./parser";
import { isList, schema } from "./schema";
import { serializeMarkdown } from "./serializer";

// What one types must be there on coming back, whatever it looks like: notes
// made at random of everything a note can hold, in words that Markdown gives
// a meaning to, saved and read.

const { marks, nodes } = schema;

/** Always the same numbers, so that a failure can be found again. */
function numbers(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 2 ** 32;
    return state / 2 ** 32;
  };
}

/** Bits of text, most of which mean something to Markdown somewhere. */
const BITS = [
  "a¦mot¦é¦ ¦  ¦    ¦\t¦-¦- ¦+ ¦*¦**¦_¦__¦#¦ #¦>¦1.¦12)¦2024.¦`¦```¦~¦~~¦=¦==",
  "===¦---¦:::¦:::: columns¦|¦| a | b |¦| --- |¦[¦]¦(¦)¦[x] ¦![¦!¦&amp;¦&¦&#35;",
  "\\¦<¦<b>¦\"¦'¦.¦,¦/¦https://a.fr/x_(y)¦https://a.fr/~b¦mailto:a@b.fr¦a@b.fr",
].flatMap((bits) => bits.split("¦"));
const MARKS = [
  marks.code,
  marks.em,
  marks.highlight,
  marks.strike,
  marks.strong,
];
const LINKS = [
  { href: "https://b.fr/a_(b)?c=1&amp;d" },
  { href: "/notes", title: 'Un "titre" \\&lt;' },
];

/** A note, its blocks up to `depth` one in another. */
function noteFrom(random: () => number): Node {
  const among = <T>(list: readonly T[]) =>
    list[Math.floor(random() * list.length)];
  const some = <T>(most: number, make: () => T) =>
    Array.from({ length: 1 + Math.floor(random() * most) }, make);
  const chance = (of: number) => random() < of;

  const words = () => {
    const worn = chance(0.3)
      ? [among(MARKS).create()]
      : chance(0.1)
        ? [marks.link.create(among(LINKS))]
        : [];
    return schema.text(some(4, () => among(BITS)).join(""), worn);
  };
  const inline = () =>
    some(3, () =>
      chance(0.15) ? [words(), nodes.hard_break.create()] : [words()],
    ).flat();
  const line = () => nodes.paragraph.create(null, inline());
  const code = () =>
    nodes.code_block.create(
      { params: among(["", "js"]) },
      schema.text(some(6, () => among([...BITS, "\n", "\n"])).join("")),
    );
  const table = () => {
    const aligns = some(3, () => among([null, "left", "center", "right"]));
    const row = (cell: typeof nodes.table_cell) =>
      nodes.table_row.create(
        null,
        aligns.map((align) =>
          cell.create({ align }, chance(0.2) ? null : some(3, words)),
        ),
      );
    return nodes.table.create(null, [
      row(nodes.table_header),
      ...some(2, () => row(nodes.table_cell)),
    ]);
  };
  const quote = (depth: number) =>
    nodes.blockquote.create(null, blocks(depth, 2));
  const list = (depth: number) => {
    const items = some(3, () =>
      nodes.list_item.create({ checked: among([null, null, true, false]) }, [
        line(),
        ...(chance(0.3) ? blocks(depth, 2) : []),
      ]),
    );
    return chance(0.5)
      ? nodes.bullet_list.create(null, items)
      : nodes.ordered_list.create({ order: among([1, 3, 2024]) }, items);
  };
  const blocks = (depth: number, most: number): Node[] =>
    some(most, () => {
      const block = among([
        line,
        () => nodes.paragraph.create(),
        () => nodes.heading.create({ level: among([1, 2, 6]) }, inline()),
        () => nodes.horizontal_rule.create(),
        code,
        table,
        ...(depth > 0 ? [quote, list, list] : []),
      ])(depth - 1);
      // A list, a line: two lists one after another are one.
      return isList(block.type) ? [block, line()] : [block];
    }).flat();
  const column = () => nodes.column.create(null, [line(), ...blocks(1, 2)]);

  return schema.topNodeType.createChecked(null, [
    ...blocks(2, 4),
    ...(chance(0.1) ? [nodes.columns.create(null, [column(), column()])] : []),
    // An empty line at the end is there only to type in, and is not kept.
    nodes.paragraph.create(null, schema.text("fin")),
  ]);
}

/** Not the link that the address of a site is, by itself, on coming back. */
const isMade = (mark: Mark) =>
  mark.type !== marks.link ||
  LINKS.some(({ href }) => href === mark.attrs.href);

/**
 * What one sees of a note: each of its blocks, and its words with their
 * marks, those of a space aside. Spaces at the start of a line come back as
 * no-break ones, and those at its end do not; a title and a cell are one line.
 */
function seen(node: Node, where = ""): string[] {
  if (node.type.spec.code) {
    return [`${where} ${node.attrs.params} ${node.textContent}`];
  }
  if (!node.isTextblock) {
    return [
      where,
      ...node.children.flatMap((child, i) => {
        const { tight: _, ...attrs } = child.attrs;
        return seen(
          child,
          `${where}/${i} ${child.type.name} ${JSON.stringify(attrs)}`,
        );
      }),
    ];
  }
  const oneLine = node.type !== nodes.paragraph;
  let words = "";
  let worn = "";
  for (const child of node.children) {
    const own = child.marks
      .filter(isMade)
      .map((mark) => JSON.stringify(mark))
      .join();
    for (const letter of child.text ?? (oneLine ? " " : "\n")) {
      if (letter.trim() && own !== worn) {
        words += `‹${own}›`;
        worn = own;
      }
      words += letter;
    }
  }
  const lines = words
    .replace(/\t/g, "    ")
    .replace(/\u00a0/g, " ")
    .replace(/ +$/gm, "");
  return [`${where} ${oneLine ? lines.trim() : lines.trimEnd()}`];
}

test("any note is there again after a save and a reload", () => {
  const random = numbers(7);
  for (let i = 0; i < 6000; i++) {
    const note = noteFrom(random);
    const back = parseMarkdown(serializeMarkdown(note));
    expect(seen(back)).toEqual(seen(note));
    // And from then on, nothing changes any more.
    const markdown = serializeMarkdown(back);
    expect(serializeMarkdown(parseMarkdown(markdown))).toBe(markdown);
  }
});
