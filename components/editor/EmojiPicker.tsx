"use client";

import type { EditorView } from "prosemirror-view";
import { useMemo } from "react";
import { type Emoji, searchEmoji } from "@/lib/emoji";
import styles from "./Editor.module.scss";
import { useEmojiEntries } from "./emojiEntries";
import { type SuggestionKeys, SuggestionList } from "./SuggestionList";
import type { Suggestion } from "./suggestions";

/** How many emojis the list offers: few enough to fit above a keyboard. */
const SHOWN = 6;

/** The emojis answering the ":word" before the cursor. */
export function EmojiPicker({
  getView,
  keys,
  query,
}: {
  getView: () => EditorView | null;
  keys: SuggestionKeys;
  query: Suggestion;
}) {
  const loaded = useEmojiEntries();
  const found = useMemo(
    () => (loaded ? searchEmoji(loaded, query.query, SHOWN) : []),
    [loaded, query.query],
  );
  return (
    <SuggestionList<Emoji>
      getView={getView}
      items={found}
      keyOf={(emoji) => emoji.emoji}
      keys={keys}
      label="Emojis"
      onPick={(emoji) => {
        const view = getView();
        if (view) {
          view.dispatch(
            view.state.tr.insertText(emoji.emoji, query.from, query.to),
          );
          view.focus();
        }
      }}
      query={query}
      render={(emoji) => (
        <>
          <span className={styles.suggestionIcon} data-emoji="">
            {emoji.emoji}
          </span>
          <span className={styles.suggestionName}>{emoji.name}</span>
        </>
      )}
    />
  );
}
