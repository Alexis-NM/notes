"use client";

import { closeHistory } from "prosemirror-history";
import type { EditorState, Transaction } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { useCallback, useEffect, useRef, useState } from "react";
import { Menu, MenuItem, MenuSeparator } from "@/components/Menu";
import { dissolveColumns } from "@/lib/doc/columns";
import {
  columnsAround,
  duplicateUnit,
  removeUnit,
  stepUnit,
  type Unit,
  unitAt,
} from "@/lib/doc/units";
import { schema } from "@/lib/markdown/schema";
import styles from "./BlockHandle.module.scss";
import { startBlockDrag } from "./blockDrag";
import { columnOf } from "./caret";
import type { Updates } from "./updates";

const { nodes } = schema;

/** How far on the left of the text the mouse may look for the handle. */
const REACH = 44;

interface Held {
  inColumns: boolean;
  /** From the corner of the editor: the end of the handle, its middle. */
  left: number;
  top: number;
  unit: Unit;
}

/** Where the handle of a unit goes: before its first line, past its bullet. */
function placeOf(view: EditorView, host: Element, unit: Unit): Held | null {
  const dom = view.nodeDOM(unit.from);
  if (!(dom instanceof HTMLElement)) {
    return null;
  }
  let first = unit.from;
  let node = unit.node;
  while (!node.isTextblock && node.firstChild) {
    first++;
    node = node.firstChild;
  }
  const box = dom.getBoundingClientRect();
  const line = node.isTextblock ? view.coordsAtPos(first + 1) : box;
  const frame = host.getBoundingClientRect();
  // For a finger, the right of a table is where a column is added: over it.
  const over =
    unit.node.type === nodes.table && matchMedia("(pointer: coarse)").matches;
  const bullet =
    unit.node.type === nodes.list_item && unit.node.attrs.checked === null
      ? Number.parseFloat(getComputedStyle(view.dom).fontSize) * 1.5
      : 0;
  return {
    inColumns: columnsAround(view.state.doc.resolve(unit.from)) !== null,
    left: box.left - bullet - frame.left,
    top: (over ? box.top - 24 : (line.top + line.bottom) / 2) - frame.top,
    unit,
  };
}

/** The unit on the line under the mouse, its left margin included. */
function unitUnder(view: EditorView, x: number, y: number): Unit | null {
  const box = columnOf(view).getBoundingClientRect();
  const last = view.dom.lastElementChild?.getBoundingClientRect().bottom ?? 0;
  if (x < box.left - REACH || x > box.right || y < box.top || y > last + 4) {
    return null;
  }
  const found = view.posAtCoords({ left: Math.max(x, box.left + 1), top: y });
  if (!found) {
    return null;
  }
  const { inside, pos } = found;
  const leaf = inside >= 0 && view.state.doc.nodeAt(inside)?.isLeaf;
  return unitAt(view.state.doc, leaf ? inside : pos);
}

const sameHeld = (a: Held | null, b: Held | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.unit.node === b.unit.node &&
    a.unit.from === b.unit.from &&
    a.left === b.left &&
    a.top === b.top);

/**
 * The hand: a handle on the left of the line under the mouse; on a touch
 * screen, on the right of the line being written. Dragged, it moves the line
 * (blockDrag.ts); pressed, it opens what can be done with it, moving
 * included, without a drag.
 */
export function BlockHandle({
  getView,
  onRemoved,
  updates,
}: {
  getView: () => EditorView | null;
  onRemoved?: () => void;
  updates: Updates;
}) {
  const [held, setHeld] = useState<Held | null>(null);
  /** Its menu open, or the line in the hand: the mouse changes nothing. */
  const busy = useRef(false);
  const dragged = useRef(false);

  const show = useCallback(
    (unit: Unit | null) => {
      const view = getView();
      const host = view?.dom.parentElement?.parentElement;
      const next = unit && view && host ? placeOf(view, host, unit) : null;
      setHeld((current) => (sameHeld(current, next) ? current : next));
    },
    [getView],
  );

  // With a mouse: the line it is over; gone while one types.
  useEffect(() => {
    let frame = 0;
    const onMove = (event: PointerEvent) => {
      const view = getView();
      if (
        !view ||
        event.pointerType !== "mouse" ||
        event.buttons !== 0 ||
        busy.current ||
        (event.target instanceof Element &&
          event.target.closest(`.${styles.handle}, [popover]`))
      ) {
        return;
      }
      const { clientX: x, clientY: y } = event;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => show(unitUnder(view, x, y)));
    };
    const onKey = (event: KeyboardEvent) => {
      if (
        !busy.current &&
        matchMedia("(pointer: fine)").matches &&
        getView()?.dom.contains(event.target as Element)
      ) {
        show(null);
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("keydown", onKey);
      setHeld(null);
    };
  }, [getView, show]);

  // On a touch screen: the line of the cursor, while the text has it.
  useEffect(
    () =>
      updates.subscribe(() => {
        const view = getView();
        if (!view || busy.current || !matchMedia("(pointer: coarse)").matches) {
          return;
        }
        show(
          view.hasFocus()
            ? unitAt(view.state.doc, view.state.selection.from)
            : null,
        );
      }),
    [getView, show, updates],
  );

  if (!held) {
    return null;
  }
  const { inColumns, left, top, unit } = held;

  const run = (change: (state: EditorState) => Transaction | null) => {
    // Gone before its menu says it closed.
    busy.current = false;
    const view = getView();
    // Changed meanwhile from another device: that line is not there any more.
    const there = view?.state.doc.content.size ?? 0;
    const same =
      unit.to <= there && view?.state.doc.nodeAt(unit.from) === unit.node;
    const tr = view && same ? change(view.state) : null;
    if (view && tr) {
      // Undone by itself, not with what was typed just before.
      view.dispatch(closeHistory(tr));
    }
    view?.focus();
    setHeld(null);
    return tr !== null;
  };

  return (
    <div
      className={styles.handle}
      style={{ "--left": `${left}px`, top } as React.CSSProperties}
    >
      <Menu
        align="start"
        icon="grip"
        label="Actions de la ligne"
        onToggle={(open) => {
          busy.current = open;
        }}
        trigger={{
          // The click that ends a drag opens nothing.
          onClick: (event) => {
            if (dragged.current) {
              event.preventDefault();
              dragged.current = false;
            }
          },
          // The text keeps the focus, and a phone its keyboard.
          onMouseDown: (event) => event.preventDefault(),
          onPointerDown: (event) => {
            const view = getView();
            if (view && event.button === 0) {
              dragged.current = false;
              busy.current = true;
              startBlockDrag(view, unit, event, (moved) => {
                dragged.current = moved;
                busy.current = false;
                if (moved) {
                  setHeld(null);
                }
              });
            }
          },
          title: "Glisser pour déplacer, cliquer pour le reste",
        }}
      >
        <MenuItem
          icon="arrowUp"
          onSelect={() => run((state) => stepUnit(state, unit, -1))}
        >
          Monter
        </MenuItem>
        <MenuItem
          icon="arrowDown"
          onSelect={() => run((state) => stepUnit(state, unit, 1))}
        >
          Descendre
        </MenuItem>
        <MenuItem
          icon="copy"
          onSelect={() => run((state) => duplicateUnit(state, unit))}
        >
          Dupliquer
        </MenuItem>
        {inColumns && (
          <MenuItem
            icon="text"
            onSelect={() =>
              run((state) => {
                const columns = columnsAround(state.doc.resolve(unit.from));
                const { tr } = state;
                if (columns) {
                  dissolveColumns(tr, columns.pos);
                }
                return tr;
              })
            }
          >
            Défaire les colonnes
          </MenuItem>
        )}
        <MenuSeparator />
        <MenuItem
          icon="trash"
          onSelect={() => {
            if (run((state) => removeUnit(state, unit))) {
              onRemoved?.();
            }
          }}
        >
          Supprimer
        </MenuItem>
      </Menu>
    </div>
  );
}
