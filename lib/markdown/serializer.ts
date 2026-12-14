import {
  defaultMarkdownSerializer,
  MarkdownSerializer,
  type MarkdownSerializerState,
} from "prosemirror-markdown";
import { Fragment, type Node } from "prosemirror-model";
import { schema } from "./schema";

type NodeSerializer = (
  state: MarkdownSerializerState,
  node: Node,
  parent: Node,
  index: number,
) => void;

const inAutolink = (state: MarkdownSerializerState) =>
  (state as unknown as { inAutolink?: boolean }).inAutolink === true;

/** A cell's inline content, on one line, its pipes escaped as GitHub asks. */
function cellText(cell: Node): string {
  return serializer
    .serialize(
      schema.node(
        "doc",
        null,
        schema.nodes.paragraph.create(null, cell.content),
      ),
      OPTIONS,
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
      cells.push(cellText(cell));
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

const serializer: MarkdownSerializer = new MarkdownSerializer(
  {
    ...defaultMarkdownSerializer.nodes,
    bullet_list(state, node) {
      state.renderList(node, "  ", () => "- ");
    },
    list_item(state, node) {
      if (node.attrs.checked !== null) {
        state.write(node.attrs.checked ? "[x] " : "[ ] ");
      }
      state.renderContent(node);
    },
    text(state, node, parent, index) {
      // After a line break, the text starts a line: what would open a list
      // or a heading there is escaped.
      const afterBreak =
        index > 0 && parent.child(index - 1).type.name === "hard_break";
      if (afterBreak && !inAutolink(state)) {
        state.text(state.esc(node.text ?? "", true), false);
      } else {
        state.text(node.text ?? "", !inAutolink(state));
      }
    },
    table,
  },
  {
    ...defaultMarkdownSerializer.marks,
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

/**
 * What the serializer writes besides its own escapes: a "==" of the text
 * that could open or close a highlight (against a word on either side) has
 * its first "=" escaped; "a == b" stays as it is.
 */
const OPTIONS = {
  escapeExtraCharacters: /(?<=\S)=(?==)|=(?==\S)/g,
  tightLists: true,
};

/** A document as the Markdown stored for the note, without trailing blank lines. */
export function serializeMarkdown(doc: Node): string {
  return serializer.serialize(doc, OPTIONS).replace(/\s+$/, "");
}

/**
 * Copied content as Markdown, for the plain text of the clipboard: a slice
 * may hold inline content, list items or rows, which are first put back
 * into what holds them.
 */
export function fragmentToMarkdown(fragment: Fragment): string {
  const first = fragment.firstChild;
  let content = fragment;
  if (first?.isInline) {
    content = Fragment.from(schema.nodes.paragraph.create(null, fragment));
  } else if (first?.type === schema.nodes.list_item) {
    content = Fragment.from(schema.nodes.bullet_list.create(null, fragment));
  } else if (first?.type === schema.nodes.table_row) {
    content = Fragment.from(schema.nodes.table.create(null, fragment));
  }
  try {
    return serializeMarkdown(schema.topNodeType.createChecked(null, content));
  } catch {
    return fragment.textBetween(0, fragment.size, "\n\n");
  }
}
