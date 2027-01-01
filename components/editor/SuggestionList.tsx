"use client";

import type { EditorView } from "prosemirror-view";
import {
  type ReactNode,
  type RefObject,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { visibleArea } from "@/components/place";
import styles from "./Editor.module.scss";
import { closeSuggestion, type Suggestion } from "./suggestions";

/** Where the editor finds what the keys do while a list shows. */
export type SuggestionKeys = RefObject<
  ((event: KeyboardEvent) => boolean) | null
>;

/**
 * A list answering what is typed after a colon, a slash or "[[": under it,
 * or above its line when the room below is short (a phone's keyboard). The
 * arrows choose, Enter or Tab takes, Escape closes the list until the next
 * sign; a click or a tap takes too. The focus stays in the text.
 */
export function SuggestionList<T>({
  getView,
  items,
  keyOf,
  keys,
  label,
  onPick,
  query,
  render,
}: {
  getView: () => EditorView | null;
  items: readonly T[];
  keyOf: (item: T) => string;
  keys: SuggestionKeys;
  label: string;
  onPick: (item: T) => void;
  query: Suggestion;
  render: (item: T) => ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  // The item chosen with the arrows, for the query it was chosen in.
  const [chosen, setChosen] = useState({ index: 0, query: "" });
  const index =
    chosen.query === query.query ? Math.min(chosen.index, items.length - 1) : 0;

  // The editor asks here first, for each key, while the list shows.
  useLayoutEffect(() => {
    keys.current = (event) => {
      if (items.length === 0 || event.isComposing) {
        return false;
      }
      const move = (by: number) =>
        setChosen({
          index: (index + by + items.length) % items.length,
          query: query.query,
        });
      switch (event.key) {
        case "ArrowDown":
          move(1);
          return true;
        case "ArrowUp":
          move(-1);
          return true;
        case "Enter":
        case "Tab":
          if (event.shiftKey || event.metaKey || event.ctrlKey) {
            return false;
          }
          onPick(items[index]);
          return true;
        case "Escape": {
          const view = getView();
          view?.dispatch(closeSuggestion(view.state, query.from));
          return true;
        }
        default:
          return false;
      }
    };
    return () => {
      keys.current = null;
    };
  });

  // The focus stays in the text, which says what is chosen in the list.
  const some = items.length > 0;
  useLayoutEffect(() => {
    const text = getView()?.dom;
    if (!(text && some)) {
      return;
    }
    text.setAttribute("aria-controls", id);
    text.setAttribute("aria-activedescendant", `${id}-${index}`);
    return () => {
      text.removeAttribute("aria-controls");
      text.removeAttribute("aria-activedescendant");
    };
  }, [getView, id, index, some]);

  // Placed inside the editor, which the list belongs to.
  useLayoutEffect(() => {
    const view = getView();
    const element = box.current;
    const host = element?.offsetParent;
    if (!(view && element && host)) {
      return;
    }
    const coords = view.coordsAtPos(query.from);
    const frame = host.getBoundingClientRect();
    const { bottom } = visibleArea();
    const above = coords.bottom + 6 + element.offsetHeight > bottom;
    element.style.left = `${Math.max(
      0,
      Math.min(coords.left - frame.left, frame.width - element.offsetWidth),
    )}px`;
    element.style.top = above
      ? `${coords.top - frame.top - 6 - element.offsetHeight}px`
      : `${coords.bottom - frame.top + 6}px`;
  });

  if (items.length === 0) {
    return null;
  }
  return (
    <div
      aria-label={label}
      className={styles.suggestions}
      id={id}
      // Clicking the list leaves the focus, and the cursor, in the text.
      onMouseDown={(event) => event.preventDefault()}
      ref={box}
      role="listbox"
    >
      {items.map((item, i) => (
        // biome-ignore lint/a11y/useKeyWithClickEvents: the keys stay in the text, which serves them (keys.current).
        <div
          aria-selected={i === index}
          className={styles.suggestion}
          id={`${id}-${i}`}
          key={keyOf(item)}
          onClick={() => onPick(item)}
          // The mouse chooses when it moves, not when the list appears
          // under it.
          onPointerMove={(event) => {
            if (
              event.pointerType === "mouse" &&
              (event.movementX || event.movementY) &&
              i !== index
            ) {
              setChosen({ index: i, query: query.query });
            }
          }}
          role="option"
          tabIndex={-1}
        >
          {render(item)}
        </div>
      ))}
    </div>
  );
}
