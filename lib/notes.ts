// What a note and a folder are, shared by the server and the browser: their
// shapes, the checks on what the browser sends, and the title and search
// snippet drawn from a note's Markdown.

export interface Folder {
  id: string;
  /** null: at the root. */
  parentId: string | null;
  name: string;
}

/** A note as the sidebar lists it, without its content. */
export interface NoteSummary {
  id: string;
  /** null: at the root. */
  folderId: string | null;
  /** The first line of the content, without its Markdown; "" when empty. */
  title: string;
  /** Milliseconds, from the database's clock. */
  updatedAt: number;
}

/** Everything the sidebar shows, read at one moment of the database. */
export interface Tree {
  folders: Folder[];
  notes: NoteSummary[];
  trashCount: number;
  /** When it was read, on the database's clock. */
  at: number;
}

export interface Note extends NoteSummary {
  content: string;
  /** 0 for a note not written yet: its first save creates it. */
  version: number;
  trashed: boolean;
}

export interface TrashedNote extends NoteSummary {
  deletedAt: number;
}

export interface SearchHit {
  id: string;
  folderId: string | null;
  title: string;
  /** Plain text around the first match, "" when only the title matches. */
  snippet: string;
}

export type SaveResult =
  | { status: "saved"; version: number; updatedAt: number; title: string }
  /** Saved meanwhile from another device: the version the server holds. */
  | { status: "conflict"; version: number; updatedAt: number; content: string }
  | { status: "trashed" }
  /** Deleted for good, or never created with this version. */
  | { status: "missing" };

// ---------------------------------------------------------------------------
// What the browser sends is checked like any input.

/** Ids are made by the browser: crypto.randomUUID(), version 4, lowercase. */
const ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export const isId = (value: unknown): value is string =>
  typeof value === "string" && ID.test(value);

export const isIdOrNull = (value: unknown): value is string | null =>
  value === null || isId(value);

const FOLDER_NAME_MAX = 80;

/** Spaces collapsed and trimmed, as the name is stored. */
export const cleanName = (name: string) => name.replace(/\s+/g, " ").trim();

export const isFolderName = (value: unknown): value is string =>
  typeof value === "string" &&
  cleanName(value).length > 0 &&
  cleanName(value).length <= FOLDER_NAME_MAX;

/** About 300 pages: Server Actions accept 2 MB (next.config.ts). */
const CONTENT_MAX = 500_000;

export const isContent = (value: unknown): value is string =>
  typeof value === "string" && value.length <= CONTENT_MAX;

export const isVersion = (value: unknown): value is number =>
  Number.isInteger(value) &&
  (value as number) >= 0 &&
  (value as number) <= 2_147_483_647;

export function invalid(): never {
  throw new Error("Invalid request.");
}

// ---------------------------------------------------------------------------
// Title and snippets

export const TITLE_MAX = 120;

const FENCE = /^\s*(`{3,}|~{3,})/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const TABLE_DELIMITER = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const BLOCK_MARKER = /^\s*(>\s?|#{1,6}(?=\s|$)\s*|[-*+]\s+|\d{1,9}[.)]\s+)/;
const TASK_BOX = /^\[[ xX]\]\s+/;

/** One line of Markdown as it reads: without its markers, escapes or links. */
export function plainLine(line: string): string {
  if (FENCE.test(line) || RULE.test(line) || TABLE_DELIMITER.test(line)) {
    return "";
  }
  let text = line;
  for (let marker = BLOCK_MARKER.exec(text); marker; ) {
    text = text.slice(marker[0].length);
    marker = BLOCK_MARKER.exec(text);
  }
  text = text.replace(TASK_BOX, "");
  if (text.trimStart().startsWith("|")) {
    text = text
      .trim()
      .replace(/^\|\s*|\s*\|$/g, "")
      .replace(/\s*(?<!\\)\|\s*/g, " · ");
  }
  return (
    text
      // Escaped characters are hidden first, so that `\*` starts nothing.
      .replace(/\\([!-/:-@[-`{-~])/g, (_, char: string) =>
        String.fromCharCode(HIDDEN + char.charCodeAt(0)),
      )
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/<((?:https?|mailto):[^>\s]+)>/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, "$2")
      .replace(/\*(?=\S)(.+?)(?<=\S)\*/g, "$1")
      .replace(/(?<!\w)_(?=\S)(.+?)(?<=\S)_(?!\w)/g, "$1")
      .replace(/~~(?=\S)(.+?)(?<=\S)~~/g, "$1")
      .replace(/==(?=\S)(.+?)(?<=\S)==/g, "$1")
      .replace(/[-]/g, (char) =>
        String.fromCharCode(char.charCodeAt(0) - HIDDEN),
      )
      .replace(/\s+/g, " ")
      .trim()
  );
}

/** Escaped ASCII punctuation is moved to the Private Use Area meanwhile. */
const HIDDEN = 0xe000;

const clip = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

/** The note's first line that says something, as the sidebar shows it. */
export function titleOf(markdown: string): string {
  for (const line of markdown.split("\n")) {
    const text = plainLine(line);
    if (text) {
      return clip(text, TITLE_MAX);
    }
  }
  return "";
}

const graphemes = new Intl.Segmenter("fr", { granularity: "grapheme" });

/**
 * An emoji as one sees it: a character drawn as a picture by default (and
 * flags), one asked to be (U+FE0F), or a keycap. Not "©" or "↔" alone,
 * which read as text.
 */
export const isEmoji = (grapheme: string) =>
  /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F|\u20E3/u.test(
    grapheme,
  );

/**
 * An emoji at the start of a title is the note's icon: shown apart from
 * the rest, its name.
 */
export function splitIcon(title: string): {
  icon: string | null;
  name: string;
} {
  const first = graphemes.segment(title)[Symbol.iterator]().next().value;
  if (!(first && isEmoji(first.segment))) {
    return { icon: null, name: title };
  }
  return {
    icon: first.segment,
    name: title.slice(first.segment.length).trimStart(),
  };
}

/**
 * The icon opening a title and how far it reaches, the spaces after it
 * included (they would otherwise start the name's line); null without one.
 */
export function iconSpan(
  title: string,
): { icon: string; length: number } | null {
  const { icon, name } = splitIcon(title);
  return icon ? { icon, length: title.length - name.length } : null;
}

/**
 * Lowercase and without accents, with, for each character of the result,
 * the index in `text` it comes from: a match found in the folded text is
 * cut from the original.
 */
export function fold(text: string): { folded: string; from: number[] } {
  let folded = "";
  const from: number[] = [];
  let index = 0;
  for (const char of text) {
    const plain = char.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    folded += plain;
    for (let i = 0; i < plain.length; i++) {
      from.push(index);
    }
    index += char.length;
  }
  return { folded, from };
}

/** Plain text around the first match of `query` in a note, "" if none. */
export function snippetOf(content: string, query: string, radius = 70): string {
  const text = content.split("\n").map(plainLine).filter(Boolean).join(" ");
  const needle = fold(query.trim()).folded;
  const { folded, from } = fold(text);
  const found = needle ? folded.indexOf(needle) : -1;
  if (found < 0) {
    return "";
  }
  const start = from[found];
  const end = from[found + needle.length] ?? text.length;
  let left = Math.max(0, start - radius);
  let right = Math.min(text.length, end + radius);
  // Whole words at both ends.
  if (left > 0) {
    const space = text.indexOf(" ", left);
    left = space >= 0 && space < start ? space + 1 : left;
  }
  if (right < text.length) {
    const space = text.lastIndexOf(" ", right);
    right = space > end ? space : right;
  }
  return `${left > 0 ? "…" : ""}${text.slice(left, right)}${right < text.length ? "…" : ""}`;
}

/** The longest search query the server accepts. */
export const QUERY_MAX = 100;

/** The name of a downloaded note: its title, plain and short, then `.md`. */
export function fileName(title: string): string {
  const base = title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .trim()
    .replace(/[\s-]+/g, "-")
    .toLowerCase()
    .slice(0, 60)
    .replace(/-$/, "");
  return `${base || "note"}.md`;
}

/**
 * A text cut around the first match of `query`, accents and case aside:
 * `[before, match, after]`, or null without a match. For the search's
 * highlighter.
 */
export function splitAtMatch(
  text: string,
  query: string,
): [string, string, string] | null {
  const needle = fold(query.trim()).folded;
  const { folded, from } = fold(text);
  const found = needle ? folded.indexOf(needle) : -1;
  if (found < 0) {
    return null;
  }
  const start = from[found];
  const end = from[found + needle.length] ?? text.length;
  return [text.slice(0, start), text.slice(start, end), text.slice(end)];
}
