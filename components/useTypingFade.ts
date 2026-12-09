"use client";

import { type RefObject, useEffect } from "react";

/** How far the mouse moves before the bars come back. */
const MOVE = 8;

/** Keys that write: a character, a new line, a deletion. */
const writes = (event: KeyboardEvent) =>
  !(event.metaKey || event.ctrlKey || event.altKey) &&
  (event.key.length === 1 ||
    event.key === "Enter" ||
    event.key === "Backspace");

/**
 * While typing in the note, with a mouse at hand, the bars fade away and the
 * note is alone on the screen (`data-typing` on the page); moving the mouse
 * brings them back. Not on touch screens, where nothing would bring them
 * back.
 */
export function useTypingFade(page: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = page.current;
    if (!element || !matchMedia("(hover: hover) and (pointer: fine)").matches) {
      return;
    }
    let origin: { x: number; y: number } | null = null;
    const onKey = (event: KeyboardEvent) => {
      if (
        writes(event) &&
        event.target instanceof HTMLElement &&
        event.target.closest(".ProseMirror")
      ) {
        element.dataset.typing = "";
        origin = null;
      }
    };
    const onMove = (event: PointerEvent) => {
      if (
        event.pointerType !== "mouse" ||
        !element.hasAttribute("data-typing")
      ) {
        return;
      }
      origin ??= { x: event.clientX, y: event.clientY };
      if (
        Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > MOVE
      ) {
        delete element.dataset.typing;
        origin = null;
      }
    };
    element.addEventListener("keydown", onKey);
    window.addEventListener("pointermove", onMove);
    return () => {
      element.removeEventListener("keydown", onKey);
      window.removeEventListener("pointermove", onMove);
      // A page left is only hidden: it comes back with its bars.
      delete element.dataset.typing;
    };
  }, [page]);
}
