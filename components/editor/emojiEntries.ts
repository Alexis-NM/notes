import { useEffect, useState } from "react";
import { parseEmoji } from "@/lib/emoji";

export type EmojiEntries = ReturnType<typeof parseEmoji>;

let entries: Promise<EmojiEntries> | null = null;

/**
 * The emojis (lib/emoji-data.ts, 75 KB compressed), loaded and read once,
 * when first asked for: after ":", or to choose a note's icon. Offline and
 * never loaded, asked again the next time.
 */
export function loadEmojiEntries(): Promise<EmojiEntries> {
  if (!entries) {
    entries = import("@/lib/emoji-data").then(({ EMOJI_DATA }) =>
      parseEmoji(EMOJI_DATA),
    );
    entries.catch(() => {
      entries = null;
    });
  }
  return entries;
}

/** The emojis once loaded; null until then, and offline. */
export function useEmojiEntries(): EmojiEntries | null {
  const [loaded, setLoaded] = useState<EmojiEntries | null>(null);
  useEffect(() => {
    let current = true;
    loadEmojiEntries().then(
      (list) => {
        if (current) {
          setLoaded(list);
        }
      },
      () => {
        // Offline, never loaded: nothing to offer, the text stays as typed.
      },
    );
    return () => {
      current = false;
    };
  }, []);
  return loaded;
}
