// The lists that answer what is typed (SuggestionList.tsx): emojis after ":",
// blocks after "/", notes after "[[".

import { type EditorState, Plugin, PluginKey } from "prosemirror-state";
import { noteQueryAt, slashQueryAt } from "@/lib/blocks";
import { emojiQueryAt } from "@/lib/emoji";
import { schema } from "@/lib/markdown/schema";

const { marks } = schema;

/** The words typed after a colon, a slash or "[[", which a list answers. */
export interface Suggestion {
  /** Where the sign that opened it is. */
  from: number;
  kind: "block" | "emoji" | "note";
  query: string;
  to: number;
}

/** The sign whose list was closed with Escape, if any. */
const suggestionClosed = new PluginKey<number | null>("suggestionClosed");

export const closedSuggestion = new Plugin<number | null>({
  key: suggestionClosed,
  state: {
    init: () => null,
    apply(tr, closed) {
      const meta: number | null | undefined = tr.getMeta(suggestionClosed);
      if (meta !== undefined) {
        return meta;
      }
      if (closed === null) {
        return null;
      }
      const moved = tr.mapping.mapResult(closed);
      return moved.deleted ? null : moved.pos;
    },
  },
});

/** Longer than any query a list answers. */
const LOOK_BACK = 80;

/** The line up to the cursor, outside code: where a list may answer. */
function lineBefore(state: EditorState): string | null {
  const { $from, empty } = state.selection;
  if (
    !(empty && $from.parent.isTextblock) ||
    $from.parent.type.spec.code ||
    marks.code.isInSet($from.marks())
  ) {
    return null;
  }
  return $from.parent.textBetween(
    Math.max(0, $from.parentOffset - LOOK_BACK),
    $from.parentOffset,
    undefined,
    "\ufffc",
  );
}

/**
 * What is typed before the cursor, which a list answers: words after "[["
 * or "@" (the notes, where there are some to link), a word after ":" (the
 * emojis) or after "/" (the blocks, but not in a table).
 */
export function suggestionAt(
  state: EditorState,
  withNotes: boolean,
): Suggestion | null {
  const line = lineBefore(state);
  if (line === null) {
    return null;
  }
  const to = state.selection.from;
  const found = (
    kind: Suggestion["kind"],
    length: number,
    query: string,
  ): Suggestion | null => {
    const from = to - length;
    return suggestionClosed.getState(state) === from
      ? null
      : { from, kind, query, to };
  };
  const note = withNotes ? noteQueryAt(line) : null;
  if (note) {
    return found("note", note.length, note.query);
  }
  const emoji = emojiQueryAt(line);
  if (emoji) {
    return found("emoji", emoji.length, emoji.slice(1));
  }
  const block = state.selection.$from.parent.type.spec.tableRole
    ? null
    : slashQueryAt(line);
  return block === null ? null : found("block", block.length + 1, block);
}

/** Closes the list of the sign at `from` (Escape), until another. */
export const closeSuggestion = (state: EditorState, from: number) =>
  state.tr.setMeta(suggestionClosed, from);

export const sameSuggestion = (a: Suggestion | null, b: Suggestion | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.kind === b.kind &&
    a.from === b.from &&
    a.to === b.to &&
    a.query === b.query);
