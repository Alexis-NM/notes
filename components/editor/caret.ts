import type { EditorView } from "prosemirror-view";
import { measureKeyboard, visibleArea } from "@/components/place";

// The line being written stays in sight: over the keyboard of a phone, and
// under the bar at the top of the note.

/**
 * The column of the text. The editor itself goes into the margins of the
 * page (Editor.module.scss), for a finger that falls beside a line.
 */
export const columnOf = (view: EditorView): Element =>
  view.dom.parentElement ?? view.dom;

/** The bar above the note, and a little air (styles/_tokens.scss, $bar-height). */
export const BAR = 60;
/** The room left under the line, with a mouse: about two lines. */
const ROOM = 64;
/** On a phone, where it would sit against the keyboard: this much of what shows. */
const PHONE_ROOM = 0.25;

const roomBelow = (height: number) =>
  matchMedia("(pointer: coarse)").matches ? height * PHONE_ROOM : ROOM;

/**
 * How near the edges the cursor may come before the page scrolls, for the
 * editor's scrollThreshold and scrollMargin. ProseMirror measures from the
 * top of the window to the height of what shows, as if it always began at
 * the top: Safari slides the page up instead when its keyboard opens, and
 * the difference is made up here.
 */
export const cursorMargins = {
  get bottom() {
    const { height, top } = visibleArea();
    return roomBelow(height) - top;
  },
  left: 5,
  right: 5,
  get top() {
    return visibleArea().top + BAR;
  },
};

/**
 * Wherever a phone's keyboard opens, the line of the cursor is brought back
 * in sight, over it: the page has been given as much room at its end
 * (`--keyboard`, components/place.ts). Returns how to stop.
 */
export function keepInSight(getView: () => EditorView | null): () => void {
  const seen = window.visualViewport;
  let settled: ReturnType<typeof setTimeout> | undefined;
  const reveal = () => {
    const view = getView();
    if (view?.hasFocus()) {
      view.dispatch(view.state.tr.scrollIntoView());
    }
  };
  const onResize = () => {
    measureKeyboard();
    reveal();
    // Safari scrolls by itself while the keyboard comes up: once more after.
    clearTimeout(settled);
    settled = setTimeout(reveal, 250);
  };
  seen?.addEventListener("resize", onResize);
  return () => {
    clearTimeout(settled);
    seen?.removeEventListener("resize", onResize);
  };
}
