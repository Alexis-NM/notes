import type { EditorView } from "prosemirror-view";
import {
  KEYBOARD_MIN,
  measureKeyboard,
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

const withFinger = () => matchMedia("(pointer: coarse)").matches;
const shown = () => window.visualViewport?.height ?? window.innerHeight;

/**
 * Where the page puts the line of the cursor when it has to scroll for it,
 * for the editor's scrollMargin: how far from the edges. ProseMirror counts
 * them from the top of the window to the height of what shows. On a phone,
 * just over its keyboard, the bars over its keys included.
 */
export const cursorMargins = {
  get bottom() {
    return withFinger() ? shown() - visibleArea().bottom + AIR : ROOM;
  },
  left: 5,
  right: 5,
  get top() {
    return Math.max(windowTop() + BAR, visibleArea().top + AIR);
  },
};

/** As it slides the page for its keyboard, Safari leaves 8px under the cursor. */
const AGAINST = 6;

/**
 * And when it has to, for its scrollThreshold: on a phone, once the line goes
 * under the keys. Against them, where Safari puts it, it stays: brought away
 * from there, the page would move twice.
 */
export const cursorThresholds = {
  get bottom() {
    return withFinger() ? AGAINST - visibleArea().top : ROOM;
  },
  left: 5,
  right: 5,
  get top() {
    return Math.max(windowTop() + BAR_ALONE, visibleArea().top);
  },
};

/** Safari slides the page as its keyboard comes up, for about as long. */
const STILL = 600;

/**
 * Where a phone's keyboard opens, the browser brings the line of the cursor
 * in sight by itself. Should it be hidden all the same once the page is
 * still, it is brought there, in one slide. The page has been given as much
 * room at its end (`--keyboard`, components/place.ts). Only as the keyboard
 * opens: one may scroll away afterwards. Returns how to stop.
 */
export function keepInSight(getView: () => EditorView | null): () => void {
  const seen = window.visualViewport;
  let height = shown();
  let waiting: ReturnType<typeof setTimeout> | undefined;
  const reveal = () => {
    waiting = undefined;
    const view = getView();
    if (!view?.hasFocus()) {
      return;
    }
    const { bottom, top } = view.coordsAtPos(view.state.selection.head);
    const by =
      bottom > shown() - cursorThresholds.bottom
        ? bottom - shown() + cursorMargins.bottom
        : top < cursorThresholds.top
          ? top - cursorMargins.top
          : 0;
    if (Math.abs(by) > 1) {
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollBy({ behavior: still ? "auto" : "smooth", top: by });
    }
  };
  const wait = () => {
    clearTimeout(waiting);
    waiting = setTimeout(reveal, STILL);
  };
  const onResize = () => {
    measureKeyboard();
    const opens = height - shown() > KEYBOARD_MIN;
    height = shown();
    if (opens || waiting) {
      wait();
    }
  };
  // Told once the page has stopped sliding: still from then on.
  const onScroll = () => {
    if (waiting) {
      wait();
    }
  };
  // A finger takes the page elsewhere: it knows where.
  const onTouch = () => {
    clearTimeout(waiting);
    waiting = undefined;
  };
  seen?.addEventListener("resize", onResize);
  seen?.addEventListener("scroll", onScroll);
  window.addEventListener("touchmove", onTouch, { passive: true });
  return () => {
    clearTimeout(waiting);
    seen?.removeEventListener("resize", onResize);
    seen?.removeEventListener("scroll", onScroll);
    window.removeEventListener("touchmove", onTouch);
  };
}
