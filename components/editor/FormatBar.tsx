"use client";

import { toggleMark } from "prosemirror-commands";
import type { EditorView } from "prosemirror-view";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { Icon } from "@/components/Icon";
import { visibleArea } from "@/components/place";
import type { Formatting } from "@/lib/doc/reading";
import { schema } from "@/lib/markdown/schema";
import styles from "./Editor.module.scss";

/** Its buttons: the mark, its name, its key on a Mac. */
const BUTTONS: {
  content: ReactNode;
  key: string;
  label: string;
  mark: string;
}[] = [
  { content: <b>B</b>, key: "⌘B", label: "Gras", mark: "strong" },
  { content: <i>I</i>, key: "⌘I", label: "Italique", mark: "em" },
  { content: <s>S</s>, key: "⇧⌘X", label: "Barré", mark: "strike" },
  {
    content: <span className={styles.swatch}>ab</span>,
    key: "⇧⌘H",
    label: "Surligner",
    mark: "highlight",
  },
  { content: <Icon name="code" />, key: "⌘E", label: "Code", mark: "code" },
  { content: <Icon name="link" />, key: "⌘K", label: "Lien", mark: "link" },
];

/**
 * Over the text selected: bold, italic, struck, highlighted, code, link,
 * each lit while the whole selection has it. Under the selection on a touch
 * screen, where the phone shows its own menu above, unless the keyboard is
 * there. The text keeps the focus.
 */
export function FormatBar({
  formatting,
  getView,
  onLink,
}: {
  formatting: Formatting;
  getView: () => EditorView | null;
  onLink: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const apple = /Mac|iPhone|iPad/.test(navigator.platform);

  // Placed inside the editor, centered over the selection's first line.
  useLayoutEffect(() => {
    const view = getView();
    const element = box.current;
    const host = element?.offsetParent;
    if (!(view && element && host)) {
      return;
    }
    const start = view.coordsAtPos(formatting.from);
    const end = view.coordsAtPos(formatting.to);
    const frame = host.getBoundingClientRect();
    const middle =
      Math.abs(start.top - end.top) < 4
        ? (start.left + end.left) / 2
        : start.left + element.offsetWidth / 2;
    const seen = visibleArea();
    const fits = end.bottom + 8 + element.offsetHeight < seen.bottom;
    const below =
      (matchMedia("(pointer: coarse)").matches && fits) ||
      start.top - element.offsetHeight - 8 < seen.top + 56;
    element.style.left = `${Math.max(
      0,
      Math.min(
        middle - frame.left - element.offsetWidth / 2,
        frame.width - element.offsetWidth,
      ),
    )}px`;
    element.style.top = below
      ? `${end.bottom - frame.top + 8}px`
      : `${start.top - frame.top - element.offsetHeight - 8}px`;
  });

  return (
    <div
      aria-label="Mise en forme"
      className={styles.formatBar}
      onMouseDown={(event) => event.preventDefault()}
      ref={box}
      role="toolbar"
    >
      {BUTTONS.map((button) => (
        <button
          aria-label={button.label}
          aria-pressed={formatting.active.includes(button.mark)}
          className={styles.formatButton}
          key={button.mark}
          onClick={() => {
            const view = getView();
            if (!view) {
              return;
            }
            if (button.mark === "link") {
              onLink();
            } else {
              toggleMark(schema.marks[button.mark])(view.state, view.dispatch);
            }
          }}
          title={`${button.label} (${
            apple
              ? button.key
              : button.key.replace("⇧", "Maj+").replace("⌘", "Ctrl+")
          })`}
          type="button"
        >
          {button.content}
        </button>
      ))}
    </div>
  );
}
