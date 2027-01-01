import type { EditorView } from "prosemirror-view";
import { visibleArea } from "@/components/place";

// The line being written stays in sight: over the keyboard of a phone, and
// under the bar at the top of the note.

/** The bar above the note, and a little air (styles/_tokens.scss, $bar-height). */
const BAR = 60;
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

/** A smaller difference is a bar of the browser, not a keyboard. */
const KEYBOARD_MIN = 120;

/**
 * Where a phone's keyboard covers the page instead of shrinking it (Safari
 * before 27.3 ignores `interactive-widget`, app/layout.tsx), the page gets
 * as much room at its end (`--keyboard`), so that its last line can rise
 * above it; and wherever it opens, the line of the cursor is brought back
 * in sight. Returns how to stop.
 */
export function followKeyboard(getView: () => EditorView | null): () => void {
  const seen = window.visualViewport;
  const root = document.documentElement;
  if (!seen) {
    return () => {};
  }
  let settled: ReturnType<typeof setTimeout> | undefined;
  const reveal = () => {
    const view = getView();
    if (view?.hasFocus()) {
      view.dispatch(view.state.tr.scrollIntoView());
    }
  };
  const update = () => {
    const page = Math.max(window.innerHeight, root.clientHeight);
    const covered = seen.scale > 1.01 ? 0 : page - seen.height;
    if (covered > KEYBOARD_MIN) {
      root.style.setProperty("--keyboard", `${Math.round(covered)}px`);
    } else {
      root.style.removeProperty("--keyboard");
    }
    reveal();
    // Safari scrolls by itself while the keyboard comes up: once more after.
    clearTimeout(settled);
    settled = setTimeout(reveal, 250);
  };
  seen.addEventListener("resize", update);
  return () => {
    clearTimeout(settled);
    seen.removeEventListener("resize", update);
    root.style.removeProperty("--keyboard");
  };
}
