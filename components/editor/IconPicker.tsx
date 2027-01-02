"use client";

import {
  type KeyboardEvent,
  type ToggleEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePlaced } from "@/components/place";
import { type Emoji, searchEmoji } from "@/lib/emoji";
import type { Box } from "@/lib/place";
import styles from "./Editor.module.scss";
import { useEmojiEntries } from "./emojiEntries";

/** Offered before anything is typed: icons for notes. */
const SUGGESTED = [
  "📝",
  "💡",
  "📌",
  "✅",
  "📅",
  "⏰",
  "🛒",
  "🏠",
  "💼",
  "💰",
  "📚",
  "📖",
  "🎯",
  "🚀",
  "⭐",
  "✨",
  "🔥",
  "❤️",
  "🎉",
  "🎁",
  "🧠",
  "💬",
  "📎",
  "🔗",
  "📁",
  "🔒",
  "🔑",
  "⚠️",
  "❓",
  "🛠️",
  "💻",
  "📱",
  "📷",
  "🎵",
  "🎨",
  "✈️",
  "🌍",
  "🏃",
  "🍳",
  "☕",
  "🍷",
  "🌱",
  "🐶",
  "🐱",
  "🩺",
  "🧾",
  "🗓️",
  "🧳",
];

/** How many emojis a search shows. */
const FOUND = 48;

/**
 * The sheet that chooses a note's icon: a search by name, in
 * French or English, and a grid of emojis; "Retirer" when the note has
 * one. A click outside or Escape closes it.
 */
export function IconPicker({
  anchorOf,
  current,
  onClose,
  onPick,
}: {
  /** What it opens from, wherever it has gone since. */
  anchorOf: () => Box | null;
  /** The note's icon now, if any. */
  current: string | null;
  onClose: () => void;
  /** An emoji, or null to take the icon away. */
  onPick: (emoji: string | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const entries = useEmojiEntries();

  const shown = useMemo((): Emoji[] => {
    const words = query.trim();
    if (words) {
      return entries ? searchEmoji(entries, words, FOUND) : [];
    }
    const names = new Map(entries?.map((entry) => [entry.emoji, entry.name]));
    return SUGGESTED.map((emoji) => ({
      emoji,
      name: names.get(emoji) ?? emoji,
    }));
  }, [query, entries]);

  // In the top layer as it appears, beside what opened it.
  useLayoutEffect(() => {
    if (!box.current?.matches(":popover-open")) {
      box.current?.showPopover();
    }
  }, []);
  usePlaced(box, anchorOf);
  // On a computer, ready for a name. On a touch screen, the grid first, no
  // keyboard over it.
  useLayoutEffect(() => {
    if (matchMedia("(pointer: fine)").matches) {
      box.current?.querySelector("input")?.focus();
    }
  }, []);

  // The arrows move from emoji to emoji, a row being as many as fit.
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = [
      ...(grid.current?.querySelectorAll<HTMLButtonElement>("button") ?? []),
    ];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) {
      return;
    }
    const row = buttons.filter(
      (button) => button.offsetTop === buttons[0].offsetTop,
    ).length;
    const by: Record<string, number> = {
      ArrowDown: row,
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -row,
    };
    if (event.key in by) {
      event.preventDefault();
      const next = at + by[event.key];
      if (next < 0) {
        box.current?.querySelector("input")?.focus();
      } else {
        buttons[Math.min(next, buttons.length - 1)]?.focus();
      }
    }
  };

  return (
    <div
      aria-label="Icône de la note"
      className={styles.iconPicker}
      onToggle={(event: ToggleEvent<HTMLDivElement>) => {
        if (event.newState === "closed") {
          onClose();
        }
      }}
      popover="auto"
      ref={box}
      role="dialog"
    >
      <div className={styles.iconHead}>
        <input
          aria-label="Chercher un emoji"
          autoComplete="off"
          className={styles.iconSearch}
          enterKeyHint="done"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && shown[0]) {
              event.preventDefault();
              onPick(shown[0].emoji);
            } else if (event.key === "ArrowDown") {
              event.preventDefault();
              grid.current?.querySelector("button")?.focus();
            }
          }}
          placeholder="Chercher : idée, coeur, fusée…"
          spellCheck={false}
          type="search"
          value={query}
        />
        {current && (
          <button
            className={styles.iconRemove}
            onClick={() => onPick(null)}
            type="button"
          >
            Retirer
          </button>
        )}
      </div>
      {shown.length > 0 ? (
        // biome-ignore lint/a11y/noStaticElementInteractions: the arrows between the emojis of the grid, each a button.
        <div className={styles.iconGrid} onKeyDown={move} ref={grid}>
          {shown.map((emoji) => (
            <button
              aria-label={emoji.name}
              className={styles.iconChoice}
              key={emoji.emoji}
              onClick={() => onPick(emoji.emoji)}
              title={emoji.name}
              type="button"
            >
              {emoji.emoji}
            </button>
          ))}
        </div>
      ) : (
        <p className={styles.iconNone}>
          {entries ? "Aucun emoji pour ce mot." : "Chargement…"}
        </p>
      )}
    </div>
  );
}
