import markdownIt, {
  type Delimiter,
  type MarkdownIt,
  type StateCore,
  type StateInline,
  type Token,
} from "markdown-it";
import { MarkdownParser } from "prosemirror-markdown";
import type { Node } from "prosemirror-model";
import { schema } from "./schema";

/**
 * GitHub's task lists: an item starting with `[ ]` or `[x]` gets a
 * `checked` attribute, without its box in the text. Runs before markdown-it
 * joins adjacent text, so that an escaped `\[ ]` (a text_special token)
 * stays text.
 */
function taskLists(markdown: MarkdownIt) {
  markdown.core.ruler.before("text_join", "task_lists", (state: StateCore) => {
    const { tokens } = state;
    for (let i = 2; i < tokens.length; i++) {
      const inline = tokens[i];
      if (
        inline.type !== "inline" ||
        tokens[i - 1].type !== "paragraph_open" ||
        tokens[i - 2].type !== "list_item_open"
      ) {
        continue;
      }
      const first = inline.children?.[0];
      const box =
        first?.type === "text" && /^\[([ xX])\](\s+|$)/.exec(first.content);
      if (!(first && box)) {
        continue;
      }
      first.content = first.content.slice(box[0].length);
      tokens[i - 2].attrSet("checked", box[1] === " " ? "false" : "true");
    }
  });
}

const EQUALS = 0x3d;

/**
 * `==text==`, the highlighter: its delimiters are paired as markdown-it
 * pairs those of ~~strikethrough~~ (its rules_inline/strikethrough), then
 * become mark tokens.
 */
function highlights(markdown: MarkdownIt) {
  markdown.inline.ruler.before("emphasis", "highlight", (state, silent) => {
    const start = state.pos;
    if (silent || state.src.charCodeAt(start) !== EQUALS) {
      return false;
    }
    const scanned = state.scanDelims(start, true);
    let length = scanned.length;
    if (length < 2) {
      return false;
    }
    if (length % 2) {
      state.push("text", "", 0).content = "=";
      length--;
    }
    for (let i = 0; i < length; i += 2) {
      state.push("text", "", 0).content = "==";
      state.delimiters.push({
        close: scanned.can_close,
        end: -1,
        length: 0,
        marker: EQUALS,
        open: scanned.can_open,
        token: state.tokens.length - 1,
      } as Delimiter);
    }
    state.pos += scanned.length;
    return true;
  });

  const pair = (state: StateInline, delimiters: Delimiter[]) => {
    const lone: number[] = [];
    for (const opening of delimiters) {
      if (opening.marker !== EQUALS || opening.end === -1) {
        continue;
      }
      const closing = delimiters[opening.end];
      Object.assign(state.tokens[opening.token], {
        content: "",
        markup: "==",
        nesting: 1,
        tag: "mark",
        type: "mark_open",
      });
      Object.assign(state.tokens[closing.token], {
        content: "",
        markup: "==",
        nesting: -1,
        tag: "mark",
        type: "mark_close",
      });
      const before = state.tokens[closing.token - 1];
      if (before.type === "text" && before.content === "=") {
        lone.push(closing.token - 1);
      }
    }
    // An odd run, "===", leaves one "=" at its start: after the closings.
    for (let i = lone.pop(); i !== undefined; i = lone.pop()) {
      let j = i + 1;
      while (j < state.tokens.length && state.tokens[j].type === "mark_close") {
        j++;
      }
      j--;
      if (i !== j) {
        [state.tokens[i], state.tokens[j]] = [state.tokens[j], state.tokens[i]];
      }
    }
  };

  markdown.inline.ruler2.before("emphasis", "highlight", (state) => {
    pair(state, state.delimiters);
    for (const meta of state.tokens_meta) {
      if (meta?.delimiters) {
        pair(state, meta.delimiters);
      }
    }
  });
}

/**
 * CommonMark with GitHub's tables, strikethrough and task lists, and the
 * highlighter's `==text==`. No HTML:
 * tags show as text. Web and mail addresses become links, but not bare
 * domain names ("node.js").
 */
const markdown = markdownIt("default", { html: false, linkify: true })
  .use(taskLists)
  .use(highlights);
markdown.linkify.set({ fuzzyLink: false, fuzzyEmail: false });

/** Whether a list holds no blank line between its items (from prosemirror-markdown). */
function listIsTight(tokens: Token[], i: number): boolean {
  for (let next = i + 1; next < tokens.length; next++) {
    if (tokens[next].type !== "list_item_open") {
      return tokens[next].hidden;
    }
  }
  return false;
}

const align = (token: Token) => ({
  align:
    /text-align:\s*(left|center|right)/.exec(
      String(token.attrGet("style") ?? ""),
    )?.[1] ?? null,
});

const parser = new MarkdownParser(schema, markdown, {
  blockquote: { block: "blockquote" },
  paragraph: { block: "paragraph" },
  list_item: {
    block: "list_item",
    getAttrs: (token) => {
      const checked = token.attrGet("checked");
      return { checked: checked === null ? null : checked === "true" };
    },
  },
  bullet_list: {
    block: "bullet_list",
    getAttrs: (_, tokens, i) => ({ tight: listIsTight(tokens, i) }),
  },
  ordered_list: {
    block: "ordered_list",
    getAttrs: (token, tokens, i) => ({
      order: Number(token.attrGet("start") ?? 1),
      tight: listIsTight(tokens, i),
    }),
  },
  heading: {
    block: "heading",
    getAttrs: (token) => ({ level: Number(token.tag.slice(1)) }),
  },
  code_block: { block: "code_block", noCloseToken: true },
  fence: {
    block: "code_block",
    getAttrs: (token) => ({ params: token.info.trim() }),
    noCloseToken: true,
  },
  hr: { node: "horizontal_rule" },
  image: {
    node: "image",
    getAttrs: (token) => ({
      src: String(token.attrGet("src") ?? ""),
      title: token.attrGet("title") || null,
      alt: token.children?.[0]?.content || null,
    }),
  },
  hardbreak: { node: "hard_break" },
  em: { mark: "em" },
  strong: { mark: "strong" },
  s: { mark: "strike" },
  mark: { mark: "highlight" },
  link: {
    mark: "link",
    getAttrs: (token) => ({
      href: String(token.attrGet("href") ?? ""),
      title: token.attrGet("title") || null,
    }),
  },
  code_inline: { mark: "code", noCloseToken: true },
  table: { block: "table" },
  thead: { ignore: true },
  tbody: { ignore: true },
  tr: { block: "table_row" },
  th: { block: "table_header", getAttrs: align },
  td: { block: "table_cell", getAttrs: align },
});

/** A note's Markdown as a document; an empty one holds an empty paragraph. */
export function parseMarkdown(text: string): Node {
  return parser.parse(text);
}

/**
 * Whether pasted plain text is meant as Markdown: a heading, a list, a
 * quote, a fence, a table, a rule, or emphasis, code or a link inside a
 * line. Other text is pasted line by line, as typed.
 */
export function looksLikeMarkdown(text: string): boolean {
  return (
    /^ {0,3}(#{1,6}\s|>|[-*+]\s+\S|\d{1,9}[.)]\s+\S|```|~~~|\|.*\|\s*$)/m.test(
      text,
    ) ||
    /^ {0,3}([-*_])( *\1){2,} *$/m.test(text) ||
    /\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|==[^=\n]+==|`[^`\n]+`|!?\[[^\]\n]*\]\([^)\s]+\)/.test(
      text,
    )
  );
}
