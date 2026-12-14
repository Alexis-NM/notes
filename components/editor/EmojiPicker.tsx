"use client";

import type { EditorView } from "prosemirror-view";
import {
  type RefObject,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type Emoji, searchEmoji } from "@/lib/emoji";
import styles from "./Editor.module.scss";
import { useEmojiEntries } from "./emojiEntries";
import { closeEmoji, type EmojiQuery } from "./setup";

/** How many emojis the list offers: few enough to fit above a keyboard. */
const SHOWN = 6;

/**
 * The emojis answering the ":word" before the cursor, as in Notion: the
 * arrows choose, Enter or Tab puts the emoji in place of the word, Escape
 * closes the list; a click or a tap does too. The focus stays in the text.
 */
export function EmojiPicker({
  getView,
  keys,
  query,
}: {
  getView: () => EditorView | null;
  /** Where the editor finds what the keys do while the list shows. */
  keys: RefObject<((event: KeyboardEvent) => boolean) | null>;
  query: EmojiQuery;
}) {
  const box = useRef<HTMLDivElement>(null);
  const loaded = useEmojiEntries();
  // The emoji chosen with the arrows, for the query it was chosen in.
  const [chosen, setChosen] = useState({ index: 0, query: "" });

  const found = useMemo(
    () => (loaded ? searchEmoji(loaded, query.query, SHOWN) : []),
    [loaded, query.query],
  );
  const index =
    chosen.query === query.query ? Math.min(chosen.index, found.length - 1) : 0;

  const insert = (emoji: Emoji) => {
    const view = getView();
    if (view) {
      view.dispatch(
        view.state.tr.insertText(emoji.emoji, query.from, query.to),
      );
      view.focus();
    }
  };

  // The editor asks here first, for each key, while the list shows.
  useLayoutEffect(() => {
    keys.current = (event) => {
      if (found.length === 0 || event.isComposing) {
        return false;
      }
      const move = (by: number) =>
        setChosen({
          index: (index + by + found.length) % found.length,
          query: query.query,
        });
      switch (event.key) {
        case "ArrowDown":
          move(1);
          return true;
        case "ArrowUp":
          move(-1);
          return true;
        case "Enter":
        case "Tab":
          if (event.shiftKey || event.metaKey || event.ctrlKey) {
            return false;
          }
          insert(found[index]);
          return true;
        case "Escape": {
          const view = getView();
          view?.dispatch(closeEmoji(view.state, query.from));
          return true;
        }
        default:
          return false;
      }
    };
    return () => {
      keys.current = null;
    };
  });

  // Under the colon, or above its line when the room below is short (a
  // phone's keyboard), inside the editor.
  useLayoutEffect(() => {
    const view = getView();
    const element = box.current;
    const host = element?.offsetParent;
    if (!(view && element && host)) {
      return;
    }
    const coords = view.coordsAtPos(query.from);
    const frame = host.getBoundingClientRect();
    const bottom = window.visualViewport
      ? window.visualViewport.offsetTop + window.visualViewport.height
      : window.innerHeight;
    const above = coords.bottom + 6 + element.offsetHeight > bottom;
    element.style.left = `${Math.max(
      0,
      Math.min(coords.left - frame.left, frame.width - element.offsetWidth),
    )}px`;
    element.style.top = above
      ? `${coords.top - frame.top - 6 - element.offsetHeight}px`
      : `${coords.bottom - frame.top + 6}px`;
  });

  if (found.length === 0) {
    return null;
  }
  return (
    <div
      aria-label="Emojis"
      className={styles.emojis}
      // Clicking the list leaves the focus, and the cursor, in the text.
      onMouseDown={(event) => event.preventDefault()}
      ref={box}
      role="listbox"
    >
      {found.map((emoji, i) => (
        // biome-ignore lint/a11y/useKeyWithClickEvents: the keys stay in the text, which serves them (keys.current).
        <div
          aria-selected={i === index}
          className={styles.emojiOption}
          key={emoji.emoji}
          onClick={() => insert(emoji)}
          // The mouse chooses when it moves, not when the list appears
          // under it.
          onPointerMove={(event) => {
            if (
              event.pointerType === "mouse" &&
              (event.movementX || event.movementY) &&
              i !== index
            ) {
              setChosen({ index: i, query: query.query });
            }
          }}
          role="option"
          tabIndex={-1}
        >
          <span className={styles.emojiChar}>{emoji.emoji}</span>
          <span className={styles.emojiName}>{emoji.name}</span>
        </div>
      ))}
    </div>
  );
}
