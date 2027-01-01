import { expect, test } from "bun:test";
import type { Node } from "prosemirror-model";
import { parseMarkdown } from "./parser";
import { schema } from "./schema";
import { serializeMarkdown } from "./serializer";

// What one types must be there on coming back, whatever it looks like: notes
// made at random of everything Markdown gives a meaning to, saved and read.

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
  "\\¦<¦<b>¦\"¦'¦.¦,¦/",
].flatMap((bits) => bits.split("¦"));
const MARKS = [
  marks.code,
  marks.em,
  marks.highlight,
  marks.strike,
  marks.strong,
];

function noteFrom(random: () => number): Node {
  const among = <T>(list: readonly T[]) =>
    list[Math.floor(random() * list.length)];
  const some = <T>(most: number, make: () => T) =>
    Array.from({ length: 1 + Math.floor(random() * most) }, make);
  const words = (breaks: boolean) =>
    some(3, () => {
      const text = schema.text(
        some(4, () => among(BITS)).join(""),
        random() < 0.3 ? [among(MARKS).create()] : [],
      );
      return breaks && random() < 0.15
        ? [text, nodes.hard_break.create()]
        : [text];
    }).flat();
  const line = () => nodes.paragraph.create(null, words(true));
  const block = (): Node =>
    among([
      line,
      line,
      () => nodes.heading.create({ level: 2 }, words(false)),
      () => nodes.blockquote.create(null, [line()]),
      () =>
        nodes.bullet_list.create(
          null,
          some(2, () =>
            nodes.list_item.create({ checked: among([null, true]) }, line()),
          ),
        ),
    ])();
  return schema.topNodeType.create(
    null,
    // A list, a line: two lists one after another are one.
    some(2, () => [block(), line()]).flat(),
  );
}

/**
 * The text of each block, its marks aside. Spaces at the start of a line come
 * back as no-break ones; those at its end, which no one sees, do not.
 */
function textOf(note: Node): string[] {
  const lines: string[] = [];
  note.descendants((node) => {
    if (node.isTextblock) {
      const text = node.textBetween(0, node.content.size, "", "\n");
      lines.push(
        `${node.type.name} ${text
          .replace(/\t/g, "    ")
          .replace(/\u00a0/g, " ")
          .replace(/ +$/gm, "")
          .trimEnd()}`,
      );
    }
  });
  return lines;
}

test("any text is there again after a save and a reload", () => {
  const random = numbers(7);
  for (let i = 0; i < 3000; i++) {
    const note = noteFrom(random);
    const back = parseMarkdown(serializeMarkdown(note));
    expect(textOf(back)).toEqual(textOf(note));
    // And from then on, nothing changes any more.
    const markdown = serializeMarkdown(back);
    expect(serializeMarkdown(parseMarkdown(markdown))).toBe(markdown);
  }
});
