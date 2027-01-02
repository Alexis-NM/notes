// What a note and a folder are, shared by the server and the browser: their
// shapes, the checks on what the browser sends, and the title and search
// snippet drawn from a note's Markdown.

export interface Folder {
  id: string;
  /** null: at the root. */
  parentId: string | null;
  name: string;
}

/** Where a note is, one place only: a folder, another note, or the root (neither). */
export interface Place {
  folderId: string | null;
  /** The note it is inside. */
  parentId: string | null;
}

export const ROOT: Place = { folderId: null, parentId: null };

/** A note as the sidebar lists it, without its content. */
export interface NoteSummary extends Place {
  id: string;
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
  /** How many notes went to the trash with it, being inside it. */
  inside: number;
}

export interface SearchHit extends Place {
  id: string;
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

export const isPlace = (value: unknown): value is Place => {
  if (!value || typeof value !== "object") {
    return false;
  }
  const { folderId, parentId } = value as Record<string, unknown>;
  return (
    isIdOrNull(folderId) &&
    isIdOrNull(parentId) &&
    !(folderId !== null && parentId !== null)
  );
};

/** The address of a note on the site. */
export const notePath = (id: string) => `/notes/${id}`;

/** The address of a note not written yet: its first letter creates it there. */
export function newNotePath(id: string, place: Place): string {
  const { folderId, parentId } = place;
  const where = parentId
    ? `?in=${parentId}`
    : folderId
      ? `?folder=${folderId}`
      : "";
  return `${notePath(id)}${where}`;
}

/** The note an address of the site leads to; null for any other address. */
export function noteIdOf(path: string): string | null {
  const id = path.startsWith("/notes/") ? path.slice(7) : null;
  return isId(id) ? id : null;
}

const FOLDER_NAME_MAX = 80;

/** Spaces collapsed and trimmed, as the name is stored. */
export const cleanName = (name: string) => name.replace(/\s+/g, " ").trim();

export const isFolderName = (value: unknown): value is string =>
  typeof value === "string" &&
  cleanName(value).length > 0 &&
  cleanName(value).length <= FOLDER_NAME_MAX;

export const isFolder = (value: unknown): value is Folder => {
  const folder = value as Record<string, unknown> | null;
  return (
    isId(folder?.id) &&
    isFolderName(folder?.name) &&
    isIdOrNull(folder?.parentId)
  );
};

/** More than one ever undoes at once. */
const LIST_MAX = 10_000;

export const isListOf = <T>(
  value: unknown,
  is: (item: unknown) => item is T,
): value is T[] =>
  Array.isArray(value) && value.length <= LIST_MAX && value.every(is);

/** About 300 pages: Server Actions accept 2 MB (next.config.ts). */
export const CONTENT_MAX = 500_000;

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

/** What a note without a title is called. */
export const UNTITLED = "Sans titre";

// The blanks between two signs are each followed by one that must be there:
// a long run of them is looked at once, not once for each.
const FENCE = /^\s*(`{3,}|~{3,})/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const TABLE_DELIMITER = /^\s*(?:\|\s*)?:?-+:?\s*(?:\|\s*:?-+:?\s*)*(?:\|\s*)?$/;
const COLUMN_FENCE = /^\s*:{3,}\s*(?:columns?\s*)?$/;
const BLOCK_MARKER = /^\s*(>\s?|#{1,6}(?=\s|$)\s*|[-*+]\s+|\d{1,9}[.)]\s+)/;
const TASK_BOX = /^\[[ xX]\]\s+/;

/** An embedded image is read by its name: its address can be very long. */
function withoutData(line: string): string {
  let text = "";
  let from = 0;
  for (;;) {
    const start = line.indexOf("](data:", from);
    const end = start < 0 ? -1 : line.indexOf(")", start);
    if (end < 0) {
      return text + line.slice(from);
    }
    text += line.slice(from, start + 2);
    from = end;
  }
}

/** Longer, a line is read in pieces: its signs are paired within each. */
const PIECE = 2000;

function piecesOf(text: string): string[] {
  const pieces: string[] = [];
  let from = 0;
  while (text.length - from > PIECE) {
    const space = text.slice(from, from + PIECE).lastIndexOf(" ");
    const to = from + (space > 0 ? space + 1 : PIECE);
    pieces.push(text.slice(from, to));
    from = to;
  }
  return [...pieces, text.slice(from)];
}

/** Signs that are to be read as they are, out of the way meanwhile. */
const hidden = (text: string) =>
  text.replace(/[!-/:-@[-`{-~]/g, (sign) =>
    String.fromCharCode(HIDDEN + sign.charCodeAt(0)),
  );

/** What is inside a line, without its signs. */
const plainWords = (text: string) =>
  text
    // Escaped characters are hidden first, so that `\*` starts nothing.
    .replace(/\\([!-/:-@[-`{-~])/g, (_, sign: string) => hidden(sign))
    .replace(/<((?:https?|ftp|mailto):[^<>\s]+)>/g, (_, address: string) =>
      hidden(address),
    )
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, "$2")
    .replace(/\*(?=\S)(.+?)(?<=\S)\*/g, "$1")
    .replace(/(?<!\w)_(?=\S)(.+?)(?<=\S)_(?!\w)/g, "$1")
    .replace(/~~(?=\S)(.+?)(?<=\S)~~/g, "$1")
    .replace(/==(?=\S)(.+?)(?<=\S)==/g, "$1")
    // A letter against a sign (lib/markdown/serializer.ts, asSign).
    .replace(/&#(\d{1,7});/g, (_, code: string) =>
      String.fromCodePoint(Math.min(Number(code), 0x10ffff)),
    )
    .replace(/[\ue000-\ue07f]/g, (char) =>
      String.fromCharCode(char.charCodeAt(0) - HIDDEN),
    );

/** One line of Markdown as it reads: without its markers, escapes or links. */
export function plainLine(line: string): string {
  if (
    FENCE.test(line) ||
    RULE.test(line) ||
    TABLE_DELIMITER.test(line) ||
    COLUMN_FENCE.test(line)
  ) {
    return "";
  }
  let text = withoutData(line);
  for (let marker = BLOCK_MARKER.exec(text); marker; ) {
    text = text.slice(marker[0].length);
    marker = BLOCK_MARKER.exec(text);
  }
  text = text.replace(TASK_BOX, "").trim();
  const row = text.startsWith("|");
  if (row) {
    text = text.slice(
      1,
      text.endsWith("|") && text.length > 1 ? -1 : undefined,
    );
  }
  return piecesOf(text)
    .map((piece) =>
      plainWords(row ? piece.replace(/(?<!\\)\|/g, " · ") : piece),
    )
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

/** Escaped ASCII punctuation is moved to the Private Use Area meanwhile. */
const HIDDEN = 0xe000;

/** A whole note as it reads, its lines one after another. */
export const plainText = (markdown: string): string =>
  markdown.split("\n").map(plainLine).filter(Boolean).join(" ");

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
const isEmoji = (grapheme: string) =>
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

/** Around the first match of `query` in a note's plain text, "" if none. */
export function snippetOf(text: string, query: string, radius = 70): string {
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

/** What the preview of a link shows: enough lines to fill it. */
const EXCERPT = { lines: 24, max: 1200 };

/**
 * The start of a note, whole lines of its Markdown. Its columns, cut on the
 * way, are left out: what they hold comes one under another.
 */
export function excerptOf(content: string): string {
  const lines: string[] = [];
  let size = 0;
  for (const whole of content.split("\n")) {
    if (COLUMN_FENCE.test(whole)) {
      continue;
    }
    // Of an image, its name only.
    const line = withoutData(whole).replace(/!\[([^[\]]*)\]\(\)/g, "$1");
    size += line.length + 1;
    if (lines.length >= EXCERPT.lines) {
      break;
    }
    if (size > EXCERPT.max) {
      // One long paragraph still says something.
      if (lines.length === 0) {
        lines.push(clip(line, EXCERPT.max));
      }
      break;
    }
    lines.push(line);
  }
  return lines.join("\n").trim();
}

/** The longest search query the server accepts. */
export const QUERY_MAX = 100;

/** The name of a downloaded note: its title, plain and short. */
export function fileName(title: string, kind: "md" | "pdf" = "md"): string {
  const base = title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .trim()
    .replace(/[\s-]+/g, "-")
    .toLowerCase()
    .slice(0, 60)
    .replace(/-$/, "");
  return `${base || "note"}.${kind}`;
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
