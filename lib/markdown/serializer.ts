import {
  defaultMarkdownSerializer,
  MarkdownSerializer,
  type MarkdownSerializerState,
} from "prosemirror-markdown";
import { Fragment, type Node } from "prosemirror-model";
import { notePath, UNTITLED } from "../notes";
import { addressesIn } from "./parser";
import { isList, needsParagraphAfter, schema } from "./schema";

/** Finds the title of a note as it is now; nothing when it is not known. */
export type TitleOf = (id: string) => string | null | undefined;

type NodeSerializer = (
  state: MarkdownSerializerState,
  node: Node,
  parent: Node,
  index: number,
) => void;

/** What the serializer keeps to itself: whether it is in "<https://…>". */
const own = (state: MarkdownSerializerState) =>
  state as unknown as { inAutolink?: boolean };

/** A no-break space: no one sees it in the text, and Markdown keeps it. */
const SPACE = "\u00a0";

/** An empty line. Markdown forgets the lines that hold nothing. */
const EMPTY_LINE = SPACE;

/** A line set back: Markdown would drop its spaces, or read it as code. */
const indented = (spaces: string) =>
  spaces.replace(/\t/g, SPACE.repeat(4)).replace(/ /g, SPACE);

const { marks, nodes } = schema;
const BREAK = nodes.hard_break;

/** Whether a line shows nothing: only spaces are nothing to Markdown either. */
const isEmpty = (line: Node | null) =>
  line?.children.every((child) => child.isText && !child.text?.trim()) ?? true;

const paragraph: NodeSerializer = (state, node, parent, index) => {
  if (!isEmpty(node)) {
    state.renderInline(node);
  } else if (
    // Alone (an empty note, an empty item), it needs nothing; nor when it is
    // there only to type after a table or some code at the end (documentOf,
    // components/editor/setup.ts).
    parent.childCount > 1 &&
    !(
      parent.type === schema.topNodeType &&
      index === parent.childCount - 1 &&
      needsParagraphAfter(parent.child(index - 1))
    )
  ) {
    state.write(EMPTY_LINE);
  }
  state.closeBlock(node);
};

/**
 * A line break; one that ends its paragraph needs something after it to
 * stay, and a heading, one line in Markdown, has none. As text, not
 * state.write(), which would open the quote around it once more.
 */
const hardBreak: NodeSerializer = (state, _node, parent, index) => {
  if (parent.type === nodes.heading) {
    state.text(" ", false);
  } else {
    const last = index === parent.childCount - 1;
    state.text(last ? `\\\n${EMPTY_LINE}` : "\\\n", false);
  }
};

/**
 * Text at the start of a line, where Markdown would read something else: a
 * quote, a title, an item ("2024." alone is one); and under another line,
 * "=", which makes a title of that one, or the start of a table.
 */
const openingLine = (text: string, under: boolean) =>
  text
    .replace(/^(?:[->]|(?:\+|#{1,6})(?=\s|$))/, "\\$&")
    .replace(/^(\d{1,9})([.)])(?=\s|$)/, "$1\\$2")
    .replace(under ? /^(?:[=|]|:(?=-))/ : /(?!)/, "\\$&");

/**
 * The marks whose signs count beside a word only: "**Note:**text" shows its
 * asterisks, a sign being on one side and a letter on the other.
 */
const FLANKED = [marks.highlight, marks.em, marks.strong, marks.strike];

const SIGN = /[\p{P}\p{S}]/u;
const LETTER = /[^\s\p{P}\p{S}]/u;

type End = "first" | "last";

const STEP = { first: -1, last: 1 } as const;

/** What stands at an end of some inline content, once written. */
function edgeOf(parent: Node, index: number, end: End): string {
  const node = parent.child(index);
  const beside = parent.maybeChild(index + STEP[end]);
  const wrapped = [marks.link, marks.code].some(
    (type) =>
      type.isInSet(node.marks) && !(beside && type.isInSet(beside.marks)),
  );
  if (!node.isText || wrapped) {
    return "[";
  }
  const text = node.text ?? "";
  const letter =
    end === "first" ? /^./u.exec(text) : /.$/u.exec(text.slice(-2));
  return letter?.[0] ?? "";
}

/**
 * Whether the letter at that end would hide the signs between it and what is
 * beside: a sign, or a letter alone that is written as one (asSign).
 */
function hides(parent: Node, index: number, end: End): boolean {
  const at = index + STEP[end];
  const beside = parent.maybeChild(at);
  if (!(beside && LETTER.test(edgeOf(parent, index, end)))) {
    return false;
  }
  const { marks: around } = parent.child(index);
  const edge = edgeOf(parent, at, end === "first" ? "last" : "first");
  return (
    FLANKED.some(
      (type) => type.isInSet(beside.marks) && !type.isInSet(around),
    ) &&
    (SIGN.test(edge) || (beside.text === edge && hides(parent, at, end)))
  );
}

const isLit = (node: Node | null) =>
  node !== null && marks.highlight.isInSet(node.marks) !== undefined;

/** A letter as Markdown also reads it, but that counts as a sign. */
const asSign = (letter: string) => `&#${letter.codePointAt(0)};`;

/**
 * Words, which read back as they are: what Markdown gives a meaning to is
 * escaped. As for breaks, what is inside a line goes through state.text().
 */
const words: NodeSerializer = (state, node, parent, index) => {
  const text = node.text ?? "";
  if (own(state).inAutolink) {
    state.text(text, false);
    return;
  }
  const before = parent.maybeChild(index - 1);
  const next = parent.maybeChild(index + 1);
  const under = before?.type === BREAK;
  const spaces = !before || under ? (/^[ \t]+/.exec(text)?.[0] ?? "") : "";
  let written = state.esc(text.slice(spaces.length));
  if ((!before || under) && !spaces) {
    written = openingLine(written, under);
  }
  const endsTitle = () =>
    parent.type === nodes.heading &&
    parent.children
      .slice(index + 1)
      .every((child) => child.type === BREAK || !child.text?.trim());
  if (written.trimEnd().endsWith("#") && endsTitle()) {
    // "C #": Markdown takes the signs that end a title for its closing.
    written = written.replace(/(^|\s)(#+)(?=\s*$)/, "$1\\$2");
  }
  // An "=" against the signs of a highlight would count as one of them.
  if (isLit(node) || isLit(before)) {
    written = written.replace(/^(\s*)=/, "$1\\=");
  }
  if (isLit(node) || isLit(next)) {
    written = written.replace(/(?<=(?:^|[^\\])(?:\\\\)*)=(\s*)$/, "\\=$1");
  }
  if (next?.type === nodes.note_link && written.endsWith("!")) {
    // The two would read as an image.
    written = `${written.slice(0, -1)}\\!`;
  }
  if (hides(parent, index, "last")) {
    written = written.replace(/.$/u, asSign);
  }
  if (hides(parent, index, "first") && !written.startsWith("&#")) {
    // "ahttps://", no address, would become one after that sign.
    written = written
      .replace(/^./u, asSign)
      .replace(/^(&#\d+;\w+):(?=\/\/)/, "$1\\:");
  }
  state.text(indented(spaces) + written, false);
};

/** What stands in the parentheses of a link: its address, and its title. */
function target(address: string, title: string | null): string {
  const written = address
    .replace(/\s/g, (space) => encodeURIComponent(space))
    .replace(/[()\\]|&(?=#?\w+;)/g, "\\$&");
  return title
    ? `${written} "${title.replace(/["\\]|&(?=#?\w+;)/g, "\\$&")}"`
    : written;
}

const image: NodeSerializer = (state, node) => {
  const { alt, src, title } = node.attrs;
  state.text(`![${state.esc(alt ?? "")}](${target(src, title)})`, false);
};

/**
 * Whether a list, right under the line of its item, would be read as more
 * of that line: one that starts with an empty item, or with another number
 * than 1. A blank line then sets it apart.
 */
function needsRoom(list: Node): boolean {
  const first = list.firstChild;
  return (
    (first?.attrs.checked === null && isEmpty(first.firstChild)) ||
    (list.attrs.order ?? 1) !== 1
  );
}

const setApart = (state: MarkdownSerializerState, list: Node) => {
  if (needsRoom(list)) {
    (state as unknown as { flushClose(size: number): void }).flushClose(2);
  }
};

/** Columns side by side, as parser.ts reads them. */
const columns: NodeSerializer = (state, node) => {
  state.write(":::: columns\n");
  node.forEach((column) => {
    state.write("::: column\n\n");
    state.renderContent(column);
    state.write(":::\n");
  });
  state.write("::::");
  state.closeBlock(node);
};

/** A link to another note, under the title it has now when that is known. */
const noteLink: NodeSerializer = (state, node) => {
  const { titleOf } = state.options as { titleOf?: TitleOf };
  const title = titleOf?.(node.attrs.id) || node.attrs.title || UNTITLED;
  state.text(`[${state.esc(title)}](${notePath(node.attrs.id)})`, false);
};

/** A cell's inline content, on one line, its pipes escaped as GitHub asks. */
function cellText(cell: Node, options: object): string {
  return serializer
    .serialize(
      schema.node("doc", null, nodes.paragraph.create(null, cell.content)),
      options,
    )
    .replace(/\\?\n/g, " ")
    .replace(/\|/g, "\\|")
    .trim();
}

const DELIMITERS: Record<string, string> = {
  left: ":--",
  center: ":-:",
  right: "--:",
};

/** A GitHub table; its first row is the header, as Markdown requires. */
const table: NodeSerializer = (state, node) => {
  const rows: { aligns: (string | null)[]; cells: string[] }[] = [];
  node.forEach((row) => {
    const cells: string[] = [];
    const aligns: (string | null)[] = [];
    row.forEach((cell) => {
      cells.push(cellText(cell, state.options));
      aligns.push(cell.attrs.align);
    });
    rows.push({ aligns, cells });
  });
  const width = Math.max(1, ...rows.map((row) => row.cells.length));
  const line = (cells: string[]) =>
    `| ${Array.from({ length: width }, (_, i) => cells[i] ?? "").join(" | ")} |`;
  const [header, ...body] = rows;
  const delimiter = `| ${Array.from(
    { length: width },
    (_, i) => DELIMITERS[header.aligns[i] ?? ""] ?? "---",
  ).join(" | ")} |`;
  state.text(
    [line(header.cells), delimiter, ...body.map((row) => line(row.cells))].join(
      "\n",
    ),
    false,
  );
  state.closeBlock(node);
};

/**
 * The backticks around some code, one more than the longest run inside. With
 * a space when it touches one, or has one at both ends: Markdown drops those.
 */
function ticksOf({ text = "" }: Node): [string, string] {
  const runs = text.match(/`+/g) ?? [];
  const ticks = "`".repeat(Math.max(0, ...runs.map((run) => run.length)) + 1);
  const space = /^`|`$|^ .*[^ ].* $/.test(text) ? " " : "";
  return [ticks + space, space + ticks];
}

const serializer: MarkdownSerializer = new MarkdownSerializer(
  {
    ...defaultMarkdownSerializer.nodes,
    paragraph,
    hard_break: hardBreak,
    columns,
    note_link: noteLink,
    image,
    bullet_list(state, node) {
      setApart(state, node);
      state.renderList(node, "  ", () => "- ");
    },
    ordered_list(state, node, parent, index) {
      setApart(state, node);
      defaultMarkdownSerializer.nodes.ordered_list(state, node, parent, index);
    },
    list_item(state, node) {
      if (node.attrs.checked !== null) {
        state.write(node.attrs.checked ? "[x] " : "[ ] ");
      }
      state.renderContent(node);
    },
    text: words,
    table,
  },
  {
    ...defaultMarkdownSerializer.marks,
    code: {
      open: (_state, _mark, parent, index) => ticksOf(parent.child(index))[0],
      close: (_state, _mark, parent, index) =>
        ticksOf(parent.child(index - 1))[1],
      escape: false,
    },
    link: {
      ...defaultMarkdownSerializer.marks.link,
      close(state, mark) {
        const { href, title } = mark.attrs;
        const { inAutolink } = own(state);
        own(state).inAutolink = undefined;
        return inAutolink ? ">" : `](${target(href, title)})`;
      },
    },
    strike: {
      open: "~~",
      close: "~~",
      mixable: true,
      expelEnclosingWhitespace: true,
    },
    highlight: {
      open: "==",
      close: "==",
      mixable: true,
      expelEnclosingWhitespace: true,
    },
  },
);

/** What is escaped besides the serializer's own list. */
const ESCAPED = [
  // A "==" that could open or close a highlight, against a word on either
  // side; "a == b" stays as it is.
  /(?<=\S|^)=(?==)|=(?==(?:\S|$))/,
  // ":::", the fence of a column.
  /(?<=^\s*):(?=::)/,
  // "__init__": an underscore beside another.
  /(?<!\\)_(?=\\?_)|(?<=_)_/,
  // "&nbsp;" and "<https://…>", which read as a space and as a link.
  /&(?=#?\w+;)/,
  /<(?=[A-Za-z][\w+.-]*[:@])/,
];

const OPTIONS = {
  escapeExtraCharacters: new RegExp(
    ESCAPED.map(({ source }) => source).join("|"),
    "g",
  ),
  tightLists: true,
};

/**
 * Two lists of a kind, one right after the other, are one to Markdown, which
 * would set all its items apart: they are written as one.
 */
function joined(blocks: Node[]): Node[] {
  const kept: Node[] = [];
  for (const block of blocks) {
    const last = kept.at(-1);
    if (isList(block.type) && last?.type === block.type) {
      const tight = last.attrs.tight && block.attrs.tight;
      kept[kept.length - 1] = last.type.create(
        { ...last.attrs, tight },
        last.content.append(block.content),
      );
    } else {
      kept.push(block);
    }
  }
  return kept;
}

/**
 * Some words, the addresses in them made links, as they read back: written
 * bare, one would take in the signs that follow it ("==https://…==") and
 * those that escape its own ("https://…/a\_(b)").
 */
function withLinks(words: Node): Node[] {
  const { text = "" } = words;
  if ([marks.code, marks.link].some((type) => type.isInSet(words.marks))) {
    return [words];
  }
  const parts: Node[] = [];
  let done = 0;
  for (const { from, to } of addressesIn(text)) {
    const link = marks.link.create({ href: text.slice(from, to) });
    if (from > done) {
      parts.push(words.cut(done, from));
    }
    parts.push(words.cut(from, to).mark(link.addToSet(words.marks)));
    done = to;
  }
  return done < text.length ? [...parts, words.cut(done)] : parts;
}

/**
 * The document without the marks Markdown cannot hold where they are. Line
 * breaks one after another, or at an end of bold words, come out of what is
 * bold: a mark closed right after a break would have its signs torn from the
 * words ("**words\\**"); one break alone inside a mark stays in it. And a
 * link to a note comes out of the web link laid over it: links do not nest.
 */
function writable(node: Node): Node {
  if (!node.isTextblock) {
    return node.isLeaf
      ? node
      : node.copy(Fragment.from(joined(node.children.map(writable))));
  }
  if (node.type.spec.code) {
    return node;
  }
  const children = node.children.flatMap((child) =>
    child.isText ? withLinks(child) : [child],
  );
  return node.copy(
    Fragment.from(
      children.map((child, i) => {
        if (child.type === nodes.note_link) {
          return child.mark(marks.link.removeFromSet(child.marks));
        }
        const beside = [children[i - 1], children[i + 1]];
        return child.type === BREAK
          ? child.mark(
              child.marks.filter((mark) =>
                beside.every(
                  (node) =>
                    node && node.type !== BREAK && mark.isInSet(node.marks),
                ),
              ),
            )
          : child;
      }),
    ),
  );
}

/**
 * A document as the Markdown stored for the note: its empty lines are kept,
 * those at the end too, but a note with nothing else is empty. Links to
 * other notes take the title `titleOf` finds.
 */
export function serializeMarkdown(doc: Node, titleOf?: TitleOf): string {
  const text = serializer.serialize(writable(doc), {
    ...OPTIONS,
    titleOf,
  } as object);
  return text.trim() ? withoutEnd(text, " \t\n") : "";
}

/** A text without these characters at its end; no regex, slow on long blanks. */
function withoutEnd(text: string, characters: string): string {
  let end = text.length;
  while (end > 0 && characters.includes(text[end - 1])) {
    end--;
  }
  return text.slice(0, end);
}

/**
 * Copied content as Markdown, for the plain text of the clipboard: a slice
 * may hold inline content, list items or rows, which are first put back
 * into what holds them.
 */
export function fragmentToMarkdown(fragment: Fragment): string {
  let content = fragment;
  // Words of one column are not columns.
  for (
    let only = content.firstChild;
    only &&
    content.childCount === 1 &&
    (only.type === nodes.column ||
      (only.type === nodes.columns && only.childCount === 1));
    only = content.firstChild
  ) {
    content = only.content;
  }
  const first = content.firstChild;
  if (first?.isInline) {
    content = Fragment.from(nodes.paragraph.create(null, content));
  } else if (first?.type === nodes.list_item) {
    content = Fragment.from(nodes.bullet_list.create(null, content));
  } else if (first?.type === nodes.table_row) {
    content = Fragment.from(nodes.table.create(null, content));
  }
  try {
    const markdown = serializeMarkdown(
      schema.topNodeType.createChecked(null, content),
    );
    // An address alone is for a browser as well, which wants nothing around.
    const words = fragment.textBetween(0, fragment.size);
    return markdown === `<${words}>` ? words : markdown;
  } catch {
    return fragment.textBetween(0, fragment.size, "\n\n");
  }
}

/** Markdown for elsewhere: without the empty lines and breaks at its end. */
export function trimMarkdown(markdown: string): string {
  let text = markdown;
  for (;;) {
    const kept = withoutEnd(text, " \t\n\u00a0");
    // A break, and the empty line it ends with.
    const broken =
      kept.endsWith("\\") && text.startsWith("\n\u00a0", kept.length);
    if (!broken) {
      return kept;
    }
    text = kept.slice(0, -1);
  }
}
