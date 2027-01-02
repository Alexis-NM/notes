import type { EditorView } from "prosemirror-view";
import {
  KEYBOARD_MIN,
  measureKeyboard,
  SETTLED,
  visibleArea,
  windowTop,
} from "@/components/place";

// The line being written stays in sight: over the keyboard of a phone, and
// under the bar at the top of the note.

/**
 * The column of the text. The editor itself goes into the margins of the
 * page (Editor.module.scss), for a finger that falls beside a line.
 */
export const columnOf = (view: EditorView): Element =>
  view.dom.parentElement ?? view.dom;

/** The bar above the note (styles/_tokens.scss, $bar-height), and a little air. */
const BAR_ALONE = 48;
const AIR = 12;
export const BAR = BAR_ALONE + AIR;
/** The room left under the line, with a mouse: about two lines. */
const ROOM = 64;
/**
 * On a phone, where it would sit against the keyboard: this much of what
 * shows, and the bar of words over its keys (components/place.ts).
 */
const PHONE_ROOM = 0.15;

const roomBelow = (height: number) =>
  matchMedia("(pointer: coarse)").matches ? height * PHONE_ROOM : ROOM;

/**
 * Where the page puts the line of the cursor when it has to scroll for it,
 * for the editor's scrollMargin: how far from the edges. ProseMirror counts
 * them from the top of the window to the height of what shows.
 */
export const cursorMargins = {
  get bottom() {
    const { bottom, height } = visibleArea();
    const shown = window.visualViewport?.height ?? window.innerHeight;
    return shown - bottom + roomBelow(height);
  },
  left: 5,
  right: 5,
  get top() {
    return Math.max(windowTop() + BAR, visibleArea().top + AIR);
  },
};

/** And when it has to, for its scrollThreshold: over the top, once it is hidden. */
export const cursorThresholds = {
  get bottom() {
    return cursorMargins.bottom;
  },
  left: 5,
  right: 5,
  get top() {
    return Math.max(windowTop() + BAR_ALONE, visibleArea().top);
  },
};

/**
 * Wherever a phone's keyboard opens, the line of the cursor is brought back
 * in sight, over it, in one slide: Safari leaves it against the keys. The
 * page has been given as much room at its end (`--keyboard`,
 * components/place.ts). Only as it opens: one may scroll away afterwards.
 * Returns how to stop.
 */
export function keepInSight(getView: () => EditorView | null): () => void {
  const seen = window.visualViewport;
  let { height } = visibleArea();
  let settled: ReturnType<typeof setTimeout> | undefined;
  const reveal = () => {
    settled = undefined;
    const view = getView();
    if (!view?.hasFocus()) {
      return;
    }
    const { bottom, top } = view.coordsAtPos(view.state.selection.head);
    const area = visibleArea();
    const low = area.bottom - roomBelow(area.height);
    const by =
      bottom > low
        ? bottom - low
        : top < cursorThresholds.top
          ? top - cursorMargins.top
          : 0;
    if (Math.abs(by) > 1) {
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollBy({ behavior: still ? "auto" : "smooth", top: by });
    }
  };
  const onResize = () => {
    measureKeyboard();
    const before = height;
    height = visibleArea().height;
    const opens = before - height > KEYBOARD_MIN;
    if (opens) {
      reveal();
    }
    if (opens || settled) {
      // Safari may slide the page too: once more after.
      clearTimeout(settled);
      settled = setTimeout(reveal, SETTLED);
    }
  };
  seen?.addEventListener("resize", onResize);
  return () => {
    clearTimeout(settled);
    seen?.removeEventListener("resize", onResize);
  };
}
