import { useMemo, useSyncExternalStore } from "react";

// What is unfolded in the sidebar, folders and notes holding others, kept by
// the browser from one visit to the next.

/** Emptied with the rest on logging out (logOut.ts). */
const KEY = "open-folders";

interface Unfolded {
  ids: string[];
  /** The open note last shown in the tree, and where it was then. */
  shown: string | null;
}

const read = () => localStorage.getItem(KEY) ?? "";

function parse(value: string): Unfolded {
  try {
    const kept: unknown = JSON.parse(value);
    // A list alone, as it was kept before.
    const { ids, shown } = (
      Array.isArray(kept) ? { ids: kept } : (kept ?? {})
    ) as Record<string, unknown>;
    return {
      ids: Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [],
      shown: typeof shown === "string" ? shown : null,
    };
  } catch {
    return { ids: [], shown: null };
  }
}

function write(next: Unfolded) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Remembered until the page is left.
  }
  window.dispatchEvent(new Event(KEY));
}

function subscribe(callback: () => void) {
  window.addEventListener(KEY, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(KEY, callback);
    window.removeEventListener("storage", callback);
  };
}

/** The ids of the folders and notes unfolded. */
export function useUnfolded(): ReadonlySet<string> {
  const value = useSyncExternalStore(subscribe, read, () => "");
  return useMemo(() => new Set(parse(value).ids), [value]);
}

export function setUnfolded(id: string, open: boolean) {
  const { ids, shown } = parse(read());
  const others = ids.filter((other) => other !== id);
  write({ ids: open ? [...others, id] : others, shown });
}

/** Folds everything, the way to the open note included. */
export function foldAll() {
  const { ids, shown } = parse(read());
  if (ids.length > 0) {
    write({ ids: [], shown });
  }
}

/**
 * Unfolds the way to the note open, once: when it opens, or moves. What is
 * folded over it afterwards stays folded.
 */
export function reveal(note: string, way: string[]) {
  const { ids, shown } = parse(read());
  const place = [note, ...way].join(" ");
  if (shown !== place) {
    write({ ids: [...new Set([...ids, ...way])], shown: place });
  }
}
