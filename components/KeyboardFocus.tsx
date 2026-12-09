"use client";

import { useEffect } from "react";

/** Keys that move the focus or act on it, outside a text field. */
const MOVES = new Set([
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "End",
  "Enter",
  "Escape",
  "Home",
  " ",
]);

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.matches("input, textarea, select"));

/**
 * Focus rings for the keyboard only: `data-keyboard` on <html>, from a Tab
 * (or the arrows of a menu, Escape…) to the next click or tap (see
 * globals.scss). Browsers also ring a text field that is clicked, and Safari
 * what the page focuses by itself (a menu's first item, the search field),
 * which no one asked for.
 */
export function KeyboardFocus() {
  useEffect(() => {
    const root = document.documentElement;
    const onKey = (event: KeyboardEvent) => {
      if (
        event.key === "Tab" ||
        (MOVES.has(event.key) && !typing(event.target))
      ) {
        root.dataset.keyboard = "";
      }
    };
    const onPointer = () => {
      delete root.dataset.keyboard;
    };
    // Captured, so that no handler stopping the event can hide it.
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPointer, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPointer, true);
    };
  }, []);
  return null;
}
