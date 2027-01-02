"use client";

import { toggleMark } from "prosemirror-commands";
import type { EditorView } from "prosemirror-view";
import { type ReactNode, useRef } from "react";
import { Icon } from "@/components/Icon";
import { usePlaced } from "@/components/place";
import type { Formatting } from "@/lib/doc/reading";
import { schema } from "@/lib/markdown/schema";
import { BAR } from "./caret";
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
 * screen, where the phone shows its own menu above, unless the keyboard
 * leaves no room there. The text keeps the focus.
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

  // Centered on the selection when it holds on a line, else from its start,
  // and clear of the bar of the page: inside the editor.
  const finger = matchMedia("(pointer: coarse)").matches;
  usePlaced(
    box,
    () => {
      const view = getView();
      const width = box.current?.offsetWidth ?? 0;
      if (!view) {
        return null;
      }
      const start = view.coordsAtPos(formatting.from);
      const end = view.coordsAtPos(formatting.to, -1);
      const left =
        Math.abs(start.top - end.top) < 4
          ? (start.left + end.left - width) / 2
          : start.left;
      return {
        bottom: Math.max(start.bottom, end.bottom),
        left,
        right: Math.max(start.right, end.right),
        top: start.top,
      };
    },
    { above: !finger, under: finger ? 0 : BAR },
  );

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
