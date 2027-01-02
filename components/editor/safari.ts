// What Safari needs to be written in, on an iPhone above all.

import { Plugin } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";

const { maxTouchPoints, userAgent, vendor } =
  typeof navigator === "undefined"
    ? { maxTouchPoints: 0, userAgent: "", vendor: "" }
    : navigator;
const isSafari = /Apple Computer/.test(vendor);
/** An iPad says it is a Mac, but for its screen. */
const isTouch =
  isSafari && (/Mobile\/\w+/.test(userAgent) || maxTouchPoints > 2);

/**
 * Safari loses its own cursor when the line around it is drawn again, after
 * the first letter of an empty line, say. It still tells where it is, but its
 * Return key does nothing, and what is typed next goes where it was. Put back
 * at the same place, it is found again.
 */
export const safariCursor = new Plugin({
  view: () => ({
    update(view) {
      if (!isSafari || view.composing || !view.hasFocus()) {
        return;
      }
      const selection = view.dom.ownerDocument.getSelection();
      const { anchorNode, anchorOffset, isCollapsed } = selection ?? {};
      if (isCollapsed && anchorNode instanceof Element) {
        selection?.collapse(anchorNode, anchorOffset);
      }
    },
  }),
});

const RETURN: Record<string, KeyboardEventInit> = {
  insertLineBreak: { key: "Enter", shiftKey: true },
  insertParagraph: { key: "Enter" },
};

/**
 * The Return key of an iPhone or an iPad. Stopped as it is pressed, it
 * leaves the keyboard of the screen out of step; ProseMirror lets Safari split
 * the line, then guesses from the page what happened, which it cannot in the
 * cell of a table, nor for a line break. It is served here in between, when
 * Safari says what it is about to do.
 */
export function returnKey() {
  let pressed = false;
  const serve = (view: EditorView, type: string) => {
    pressed = false;
    const key = new KeyboardEvent("keydown", RETURN[type]);
    return view.someProp("handleKeyDown", (handle) => handle(view, key));
  };
  return new Plugin({
    props: {
      handleDOMEvents: {
        keydown(view, event) {
          const { altKey, ctrlKey, isComposing, key, metaKey } = event;
          pressed =
            isTouch &&
            key === "Enter" &&
            !(altKey || ctrlKey || metaKey || isComposing || view.composing);
          return pressed;
        },
        beforeinput(view, event) {
          if (!(pressed && event.inputType in RETURN)) {
            return false;
          }
          if (serve(view, event.inputType)) {
            event.preventDefault();
          }
          return true;
        },
        // Nothing announced: it does what it says all the same.
        keyup(view, event) {
          if (pressed && event.key === "Enter") {
            serve(view, "insertParagraph");
          }
          return false;
        },
      },
    },
  });
}
