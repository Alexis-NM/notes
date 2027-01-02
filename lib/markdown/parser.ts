import markdownIt, {
  type Delimiter,
  type MarkdownIt,
  type StateBlock,
  type StateCore,
  type StateInline,
  type Token,
} from "markdown-it";
import { MarkdownParser } from "prosemirror-markdown";
import type { Node } from "prosemirror-model";
import { noteIdOf } from "../notes";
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
        first?.type === "text" && /^\[([ xX])\]([ \t]+|$)/.exec(first.content);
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

const COLUMNS = /^:{3,}\s*columns$/;
const COLUMN = /^:{3,}\s*column$/;
const COLUMNS_END = /^:{3,}$/;
/** What opens a block of code; not code inside a line, "``` x ```". */
const CODE_FENCE = /^(`{3,}(?!.*`)|~{3,})/;

/**
 * Blocks side by side, in the fenced divs of Pandoc:
 *
 *     :::: columns
 *     ::: column
 *     …
 *     :::
 *     ::: column
 *     …
 *     :::
 *     ::::
 *
 * Two columns at least, all of them closed, at the top of the note: anything
 * else stays the text it is.
 */
function columns(markdown: MarkdownIt) {
  const rule = (
    state: StateBlock,
    start: number,
    end: number,
    silent: boolean,
  ) => {
    const text = (line: number) =>
      state.src
        .slice(state.bMarks[line] + state.tShift[line], state.eMarks[line])
        .trim();
    if (state.level > 0 || !COLUMNS.test(text(start))) {
      return false;
    }
    /**
     * The line closing the column opened before `from`, past its code. Kept
     * for the lines it went through: no line is read twice in a note.
     */
    state.env.columnEnds ??= new Map();
    const known = state.env.columnEnds as Map<number, number | null>;
    const closing = (from: number) => {
      const passed: number[] = [];
      let found: number | null = null;
      let fence = "";
      for (let line = from; line < end; line++) {
        const opening = CODE_FENCE.exec(text(line))?.[1];
        if (fence) {
          if (opening?.startsWith(fence) && opening === text(line)) {
            fence = "";
          }
          continue;
        }
        const before = known.get(line);
        if (before !== undefined) {
          found = before;
          break;
        }
        passed.push(line);
        if (opening) {
          fence = opening;
        } else if (COLUMNS_END.test(text(line))) {
          found = line;
          break;
        }
      }
      for (const line of passed) {
        known.set(line, found);
      }
      return found;
    };
    const found: { from: number; to: number }[] = [];
    let line = start + 1;
    for (; line < end && !COLUMNS_END.test(text(line)); line++) {
      if (state.isEmpty(line)) {
        continue;
      }
      const to = COLUMN.test(text(line)) ? closing(line + 1) : null;
      if (to === null) {
        return false;
      }
      found.push({ from: line + 1, to });
      line = to;
    }
    if (line >= end || found.length < 2) {
      return false;
    }
    if (silent) {
      return true;
    }
    const { lineMax } = state;
    state.push("columns_open", "div", 1);
    for (const { from, to } of found) {
      state.push("column_open", "div", 1);
      state.lineMax = to;
      state.md.block.tokenize(state, from, to);
      state.push("column_close", "div", -1);
    }
    state.push("columns_close", "div", -1);
    state.lineMax = lineMax;
    state.line = line + 1;
    return true;
  };
  markdown.block.ruler.before("fence", "columns", rule, {
    alt: ["paragraph"],
  });
}

/**
 * `[Title](/notes/<id>)`, a link to another note, becomes one node, which
 * shows that note's title. With words of its own, it has the title beside
 * them, `[words](/notes/<id> "Title")`, and stays a plain link.
 */
function noteLinks(markdown: MarkdownIt) {
  markdown.core.ruler.push("note_links", (state: StateCore) => {
    for (const { children } of state.tokens) {
      for (let i = 0; children && i < children.length; i++) {
        const open = children[i];
        if (open.type !== "link_open" || open.attrGet("title")) {
          continue;
        }
        const id = noteIdOf(String(open.attrGet("href") ?? ""));
        let end = i + 1;
        while (children[end]?.type === "text") {
          end++;
        }
        if (!(id && children[end]?.type === "link_close")) {
          continue;
        }
        const link = new state.Token("note_link", "", 0);
        link.attrSet("id", id);
        link.content = children
          .slice(i + 1, end)
          .map((token) => token.content)
          .join("");
        children.splice(i, end + 1 - i, link);
      }
    }
  });
}

/**
 * markdown-it reads a bare address, "https://…", letter for letter: a sign
 * escaped in it ("https://…/a\_(b)") would keep its backslash, and a line
 * break right after it be lost. Notes have some, from before their addresses
 * went between chevrons (serializer.ts): they are read as they were meant.
 */
function escapedAddresses(markdown: MarkdownIt) {
  const { linkify } = markdown;
  const rule = (state: StateInline, silent: boolean) => {
    const scheme =
      !silent &&
      state.linkLevel === 0 &&
      state.src.startsWith("://", state.pos) &&
      /(?:^|[^a-z\d.+-])(https?|ftp)$/i.exec(state.pending.slice(-6))?.[1];
    if (!scheme) {
      return false;
    }
    const start = state.pos - scheme.length;
    const written =
      linkify.matchAtStart(state.src.slice(start, state.posMax))?.url ?? "";
    const meant =
      /^(?:\\[!-/:-@[-`{-~]|[^\\])*/
        .exec(written)?.[0]
        .replace(/\\(.)/g, "$1") ?? "";
    // As markdown-it does, for the address at the end of bold words.
    const url = linkify.matchAtStart(meant)?.url.replace(/(?<!\*)\*+$/, "");
    if (!(url && written.includes("\\"))) {
      return false;
    }
    state.pending = state.pending.slice(0, -scheme.length);
    state.push("link_open", "a", 1).attrs = [
      ["href", markdown.normalizeLink(url)],
    ];
    state.push("text", "", 0).content = markdown.normalizeLinkText(url);
    state.push("link_close", "a", -1);
    state.pos = start;
    for (let read = 0; read < url.length; read++) {
      state.pos += state.src[state.pos] === "\\" ? 2 : 1;
    }
    return true;
  };
  markdown.inline.ruler.before("linkify", "escaped_addresses", rule);
}

/**
 * An empty line kept in the note is written as a no-break space alone in its
 * paragraph (serializer.ts): Markdown forgets the lines that hold nothing.
 * It reads back empty, as does a line break ending a paragraph, kept the
 * same way.
 */
function emptyLines(markdown: MarkdownIt) {
  markdown.core.ruler.push("empty_lines", (state: StateCore) => {
    for (const { children } of state.tokens) {
      const last = children?.at(-1);
      if (
        last?.type === "text" &&
        last.content.trim() === "" &&
        (children?.length === 1 || children?.at(-2)?.type === "hardbreak")
      ) {
        children?.pop();
      }
    }
  });
}

/**
 * CommonMark with GitHub's tables, strikethrough and task lists, the
 * highlighter's `==text==`, columns, and what the app adds inside a line:
 * links to other notes and empty lines. No HTML: tags show as text. Web and
 * mail addresses become links, but not bare domain names ("node.js").
 */
const markdown = markdownIt("default", { html: false, linkify: true })
  .use(taskLists)
  .use(highlights)
  .use(columns)
  .use(noteLinks)
  .use(escapedAddresses)
  .use(emptyLines);
markdown.linkify.set({ fuzzyLink: false, fuzzyEmail: false });

/** Where an address of the web starts, or one to write to. */
const ADDRESS = /(?<![a-z\d+])(?:(?:https?|ftp):\/\/|mailto:)/gi;

/** Where the addresses are in some words: those that read as links. */
export function addressesIn(text: string): { from: number; to: number }[] {
  const { linkify } = markdown;
  const found: { from: number; to: number }[] = [];
  let to = 0;
  for (const { index } of text.matchAll(ADDRESS)) {
    if (index >= to) {
      const [words = ""] =
        linkify.matchAtStart(text.slice(index))?.url.split(/[<>]/) ?? [];
      const address = linkify.matchAtStart(words);
      if (address) {
        to = index + address.lastIndex;
        found.push({ from: index, to });
      }
    }
  }
  return found;
}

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
  columns: { block: "columns" },
  column: { block: "column" },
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
      alt: token.children?.map(({ content }) => content).join("") || null,
    }),
  },
  hardbreak: { node: "hard_break" },
  note_link: {
    node: "note_link",
    getAttrs: (token) => ({
      id: String(token.attrGet("id")),
      title: token.content,
    }),
  },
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
 * quote, a fence, a table, a rule, columns, or emphasis, code or a link
 * inside a line. Other text is pasted line by line, as typed.
 */
export function looksLikeMarkdown(text: string): boolean {
  return text.split("\n").some((whole) => {
    // The start of a line says it, however long the line.
    const line = whole.slice(0, LOOKED_AT);
    return (
      /^ {0,3}(#{1,6}\s|>|[-*+]\s+\S|\d{1,9}[.)]\s+\S|```|~~~|:{3,}\s*columns\s*$|\|.*\|\s*$)/.test(
        line,
      ) ||
      /^ {0,3}([-*_])( *\1){2,} *$/.test(line) ||
      /\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|==[^=]+==|`[^`]+`|!?\[[^\]]*\]\([^)\s]+\)/.test(
        line,
      )
    );
  });
}

const LOOKED_AT = 2000;
