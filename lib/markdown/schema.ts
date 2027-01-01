// What a note can hold: CommonMark, and from GitHub's flavour the tables,
// task lists and strikethrough; then columns side by side, and links to other
// notes. The editor shows these nodes and marks; the parser reads them from
// Markdown and the serializer writes them back.

import {
  type MarkSpec,
  type Node,
  type NodeSpec,
  type NodeType,
  Schema,
} from "prosemirror-model";
import { tableNodes } from "prosemirror-tables";
import { isId, notePath, UNTITLED } from "../notes";

/**
 * Links that may be followed: the web, mail, phone, and the page itself.
 * Anything else (javascript:, data:…) stays text.
 */
export function isSafeHref(href: string): boolean {
  return /^(https?:\/\/|mailto:|tel:|#|\/(?!\/))/i.test(href.trim());
}

/**
 * Images from the web, or embedded in the note, in a format markdown-it reads
 * back: another would come back as its address, in so many letters.
 */
export function isSafeSrc(src: string): boolean {
  return /^(https?:\/\/|data:image\/(png|gif|jpeg|webp);)/i.test(src.trim());
}

const ALIGN = /text-align:\s*(left|center|right)/;

const nodes: Record<string, NodeSpec> = {
  // Columns stand at the top of the note only, never in one another.
  doc: { content: "(block | columns)+" },

  paragraph: {
    content: "inline*",
    group: "block",
    parseDOM: [{ tag: "p" }],
    toDOM: () => ["p", 0],
  },

  heading: {
    attrs: { level: { default: 1, validate: "number" } },
    content: "inline*",
    group: "block",
    defining: true,
    parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({
      tag: `h${level}`,
      attrs: { level },
    })),
    toDOM: (node) => [`h${node.attrs.level}`, 0],
  },

  blockquote: {
    content: "block+",
    group: "block",
    defining: true,
    parseDOM: [{ tag: "blockquote" }],
    toDOM: () => ["blockquote", 0],
  },

  // Blocks side by side, written as the fenced divs of Pandoc (parser.ts).
  columns: {
    content: "column column+",
    parseDOM: [{ tag: "div[data-columns]" }],
    toDOM: () => ["div", { "data-columns": "" }, 0],
  },

  column: {
    content: "block+",
    // What is typed or deleted in one stays in it.
    isolating: true,
    parseDOM: [{ tag: "div[data-column]" }],
    toDOM: () => ["div", { "data-column": "" }, 0],
  },

  horizontal_rule: {
    group: "block",
    parseDOM: [{ tag: "hr" }],
    toDOM: () => ["hr"],
  },

  code_block: {
    /** The info string after the opening fence: the language, usually. */
    attrs: { params: { default: "", validate: "string" } },
    content: "text*",
    marks: "",
    group: "block",
    code: true,
    defining: true,
    parseDOM: [
      {
        tag: "pre",
        preserveWhitespace: "full",
        getAttrs: (dom) => ({
          params:
            dom.getAttribute("data-params") ??
            /language-([\w+#-]+)/.exec(
              dom.querySelector("code")?.className ?? "",
            )?.[1] ??
            "",
        }),
      },
    ],
    toDOM: (node) => [
      "pre",
      node.attrs.params ? { "data-params": node.attrs.params } : {},
      ["code", 0],
    ],
  },

  ordered_list: {
    attrs: {
      order: { default: 1, validate: "number" },
      /** Without blank lines between its items, in Markdown. */
      tight: { default: true },
    },
    content: "list_item+",
    group: "block",
    parseDOM: [
      {
        tag: "ol",
        getAttrs: (dom) => ({
          order: Number(dom.getAttribute("start") ?? 1) || 1,
        }),
      },
    ],
    toDOM: (node) => [
      "ol",
      {
        start: node.attrs.order === 1 ? null : node.attrs.order,
        "data-tight": node.attrs.tight ? "true" : null,
      },
      0,
    ],
  },

  bullet_list: {
    attrs: { tight: { default: true } },
    content: "list_item+",
    group: "block",
    parseDOM: [{ tag: "ul" }],
    toDOM: (node) => [
      "ul",
      { "data-tight": node.attrs.tight ? "true" : null },
      0,
    ],
  },

  list_item: {
    /** null for a plain item, true or false for a task (`- [x]`, `- [ ]`). */
    attrs: { checked: { default: null } },
    content: "paragraph block*",
    defining: true,
    parseDOM: [
      {
        tag: "li",
        getAttrs: (dom) => {
          const box = dom.querySelector(":scope > input[type=checkbox]");
          const marked = dom.getAttribute("data-checked");
          return {
            checked: marked
              ? marked === "true"
              : box
                ? (box as HTMLInputElement).checked
                : null,
          };
        },
      },
    ],
    toDOM: (node) => [
      "li",
      node.attrs.checked === null
        ? {}
        : { "data-checked": String(node.attrs.checked) },
      0,
    ],
  },

  ...tableNodes({
    tableGroup: "block",
    // Markdown tables hold one line of text per cell.
    cellContent: "inline*",
    cellAttributes: {
      align: {
        default: null,
        getFromDOM: (dom) => ALIGN.exec(dom.getAttribute("style") ?? "")?.[1],
        setDOMAttr: (value, attrs) => {
          if (value) {
            attrs.style = `text-align: ${value}`;
          }
        },
      },
    },
  }),

  image: {
    attrs: {
      src: { validate: "string" },
      alt: { default: null },
      title: { default: null },
    },
    inline: true,
    group: "inline",
    draggable: true,
    parseDOM: [
      {
        tag: "img[src]",
        getAttrs: (dom) => {
          const src = (dom.getAttribute("src") ?? "").replace(
            /^data:image\/jpg;/i,
            "data:image/jpeg;",
          );
          return isSafeSrc(src)
            ? {
                src,
                alt: dom.getAttribute("alt"),
                title: dom.getAttribute("title"),
              }
            : false;
        },
      },
    ],
    toDOM: (node) => [
      "img",
      {
        src: isSafeSrc(node.attrs.src) ? node.attrs.src : "",
        alt: node.attrs.alt,
        title: node.attrs.title,
        loading: "lazy",
        referrerpolicy: "no-referrer",
      },
    ],
  },

  // A link to another note, `[Title](/notes/<id>)`: it shows that note's
  // title as it is now. The one kept here is for where the notes are not
  // known (a note exported, or gone).
  note_link: {
    attrs: {
      id: { validate: "string" },
      title: { default: "", validate: "string" },
    },
    inline: true,
    group: "inline",
    atom: true,
    leafText: (node) => node.attrs.title,
    parseDOM: [
      {
        tag: "a[data-note-link]",
        // Before the plain link's rule, which would take it too.
        priority: 60,
        getAttrs: (dom) => {
          const id = dom.getAttribute("data-note-link");
          return isId(id) ? { id, title: dom.textContent ?? "" } : false;
        },
      },
    ],
    toDOM: (node) => [
      "a",
      { "data-note-link": node.attrs.id, href: notePath(node.attrs.id) },
      node.attrs.title || UNTITLED,
    ],
  },

  hard_break: {
    inline: true,
    group: "inline",
    selectable: false,
    parseDOM: [{ tag: "br" }],
    toDOM: () => ["br"],
  },

  text: { group: "inline" },
};

// The order counts: a mark listed first wraps those after it, in the DOM as
// in Markdown.
const marks: Record<string, MarkSpec> = {
  // The highlighter, `==text==`, the yellow of the selection: first, as a
  // stroke of highlighter goes over bold or italic words alike.
  highlight: {
    parseDOM: [{ tag: "mark" }],
    toDOM: () => ["mark", 0],
  },

  em: {
    parseDOM: [
      { tag: "i" },
      { tag: "em" },
      { style: "font-style=italic" },
      {
        style: "font-style=normal",
        clearMark: (mark) => mark.type.name === "em",
      },
    ],
    toDOM: () => ["em", 0],
  },

  strong: {
    parseDOM: [
      { tag: "strong" },
      // A <b> whose style sets the weight back to normal is not bold (some
      // editors wrap a whole paste in one).
      {
        tag: "b",
        getAttrs: (dom) => dom.style.fontWeight !== "normal" && null,
      },
      {
        style: "font-weight=400",
        clearMark: (mark) => mark.type.name === "strong",
      },
      {
        style: "font-weight",
        getAttrs: (value) => /^(bold(er)?|[5-9]\d{2,})$/.test(value) && null,
      },
    ],
    toDOM: () => ["strong", 0],
  },

  strike: {
    parseDOM: [
      { tag: "s" },
      { tag: "del" },
      { tag: "strike" },
      { style: "text-decoration=line-through" },
    ],
    toDOM: () => ["s", 0],
  },

  link: {
    attrs: {
      href: { validate: "string" },
      title: { default: null },
    },
    // Typing at its end does not extend it.
    inclusive: false,
    parseDOM: [
      {
        tag: "a[href]",
        getAttrs: (dom) => {
          const href = dom.getAttribute("href") ?? "";
          return isSafeHref(href)
            ? { href, title: dom.getAttribute("title") }
            : false;
        },
      },
    ],
    toDOM: (mark) => [
      "a",
      {
        href: isSafeHref(mark.attrs.href) ? mark.attrs.href : null,
        title: mark.attrs.title,
        rel: "noopener noreferrer nofollow",
        target: "_blank",
      },
      0,
    ],
  },

  code: {
    code: true,
    parseDOM: [{ tag: "code" }],
    toDOM: () => ["code", 0],
  },
};

export const schema = new Schema({ nodes, marks });

export const isList = (type: NodeType | undefined): boolean =>
  type === schema.nodes.bullet_list || type === schema.nodes.ordered_list;

/** Blocks the cursor cannot leave by typing: at the end, a paragraph follows them. */
const NEEDS_PARAGRAPH_AFTER = new Set([
  "table",
  "code_block",
  "horizontal_rule",
  "columns",
]);

export const needsParagraphAfter = (node: Node | null | undefined): boolean =>
  node ? NEEDS_PARAGRAPH_AFTER.has(node.type.name) : false;
