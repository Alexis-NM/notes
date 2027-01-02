"use client";

import { closeHistory } from "prosemirror-history";
import type { Node } from "prosemirror-model";
import type { EditorView } from "prosemirror-view";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { Menu, MenuChoice, MenuItem, MenuSeparator } from "@/components/Menu";
import {
  type Align,
  addColumn,
  addRow,
  alignColumn,
  type Cell,
  changeTable,
  moveColumn,
  moveRow,
  removeColumn,
  removeRow,
  tableAround,
} from "@/lib/doc/tables";
import styles from "./TableTools.module.scss";
import type { Updates } from "./updates";

/** How far around a table the mouse still holds its tools. */
const AROUND = 30;

interface Box {
  height: number;
  left: number;
  top: number;
  width: number;
}

/** The table the tools are for, and where they go. */
interface Shown {
  cell: Cell;
  /** From the corner of the editor: the column, the row, the table. */
  column: Box;
  node: Node;
  pos: number;
  row: Box;
  /** The furthest right a tool may start: past it, the page would scroll. */
  rightmost: number;
  table: Box;
}

/** On a phone, how wide the strip that adds a column is, and the page's margin. */
const STRIP = 28;
const PAGE_MARGIN = 16;

function measure(view: EditorView, at: number): Shown | null {
  const place = tableAround(view.state.doc.resolve(at));
  const dom = place && view.nodeDOM(place.pos);
  const host = view.dom.parentElement?.parentElement;
  if (!(place && host && dom instanceof HTMLTableElement)) {
    return null;
  }
  const { cell, node, pos } = place;
  const frame = host.getBoundingClientRect();
  const boxOf = (element: Element | undefined): Box => {
    const box = element?.getBoundingClientRect() ?? frame;
    return {
      height: box.height,
      left: box.left - frame.left,
      top: box.top - frame.top,
      width: box.width,
    };
  };
  const row = dom.rows[cell.row];
  // As wide as its columns, unless it scrolls: then as what shows of it.
  const outer = boxOf(dom);
  const inner = boxOf(dom.tBodies[0]);
  return {
    cell,
    column: boxOf(row?.cells[cell.column]),
    node,
    pos,
    rightmost: host.clientWidth + PAGE_MARGIN - STRIP - 4,
    row: boxOf(row),
    table: { ...outer, width: Math.min(outer.width, inner.width) },
  };
}

const sameBox = (a: Box, b: Box) =>
  a.height === b.height &&
  a.left === b.left &&
  a.top === b.top &&
  a.width === b.width;

const sameShown = (a: Shown | null, b: Shown | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.node === b.node &&
    a.pos === b.pos &&
    a.cell.column === b.cell.column &&
    a.cell.row === b.cell.row &&
    a.rightmost === b.rightmost &&
    sameBox(a.column, b.column) &&
    sameBox(a.row, b.row) &&
    sameBox(a.table, b.table));

/**
 * Around the table under the mouse, or the one being written: a "+" on its
 * right adds a column, one under it a row; and on the column and the row at
 * hand, a grip opens what can be done with them, in words.
 */
export function TableTools({
  getView,
  onRemoved,
  updates,
}: {
  getView: () => EditorView | null;
  onRemoved?: () => void;
  updates: Updates;
}) {
  const [shown, setShown] = useState<Shown | null>(null);
  const menuOpen = useRef(false);
  /** The table under the mouse: before the one being written. */
  const hovered = useRef<number | null>(null);
  const tools = useRef<HTMLDivElement>(null);

  const show = useCallback(() => {
    const view = getView();
    if (!view || menuOpen.current) {
      return;
    }
    const { selection, doc } = view.state;
    const at =
      hovered.current !== null && hovered.current <= doc.content.size
        ? hovered.current
        : (view.hasFocus() ||
              tools.current?.contains(document.activeElement)) &&
            tableAround(selection.$head)
          ? selection.head
          : null;
    const next = at === null ? null : measure(view, at);
    setShown((current) => (sameShown(current, next) ? current : next));
  }, [getView]);

  useEffect(() => updates.subscribe(show), [show, updates]);

  // From the keyboard, Alt-F10 goes from the text to the tools, as in other
  // editors: Tab goes from cell to cell. Escape comes back.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const view = getView();
      const inTools = tools.current?.contains(event.target as Element);
      if (event.altKey && event.key === "F10" && view?.hasFocus()) {
        event.preventDefault();
        tools.current?.querySelector("button")?.focus();
      } else if (event.key === "Escape" && inTools && !menuOpen.current) {
        event.preventDefault();
        view?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [getView]);

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const view = getView();
      const target = event.target;
      if (
        !view ||
        event.pointerType !== "mouse" ||
        event.buttons !== 0 ||
        menuOpen.current ||
        !(target instanceof Element)
      ) {
        return;
      }
      const cell = target.closest("td, th");
      if (cell && view.dom.contains(cell)) {
        hovered.current = view.posAtDOM(cell, 0);
      } else if (hovered.current !== null) {
        // Kept while the mouse goes to the tools, just around it.
        const place =
          hovered.current <= view.state.doc.content.size
            ? tableAround(view.state.doc.resolve(hovered.current))
            : null;
        const dom = place && view.nodeDOM(place.pos);
        const box =
          dom instanceof HTMLElement ? dom.getBoundingClientRect() : null;
        if (
          !box ||
          event.clientX < box.left - AROUND ||
          event.clientX > box.right + AROUND ||
          event.clientY < box.top - AROUND ||
          event.clientY > box.bottom + AROUND
        ) {
          hovered.current = null;
        }
      } else {
        return;
      }
      show();
    };
    // A wide table scrolls sideways under its tools.
    const onScroll = (event: Event) => {
      if (event.target instanceof HTMLTableElement) {
        show();
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", onScroll, true);
      setShown(null);
    };
  }, [getView, show]);

  if (!shown) {
    return null;
  }
  const { cell, column, node, pos, rightmost, row, table } = shown;
  const rows = node.childCount;
  const columns = node.child(0).childCount;

  /** Puts the table as changed, with the cursor in a cell of it. */
  const change = (next: Node | null, to: Partial<Cell> = {}) => {
    const view = getView();
    // Changed meanwhile from another device: that table is not there any more.
    const there = view?.state.doc.content.size ?? 0;
    if (!view || pos >= there || view.state.doc.nodeAt(pos) !== node) {
      return;
    }
    hovered.current = null;
    // A choice in a menu, unlike its items, leaves it open.
    document
      .querySelector<HTMLElement>("[popover]:popover-open")
      ?.hidePopover();
    // Undone by itself, not with what was typed just before.
    view.dispatch(
      closeHistory(changeTable(view.state, pos, next, { ...cell, ...to })),
    );
    view.focus();
    if (next === null) {
      onRemoved?.();
    }
  };
  const toggle = (open: boolean) => {
    menuOpen.current = open;
    if (!open) {
      show();
    }
  };
  // The text keeps the focus, and a phone its keyboard.
  const keepFocus = {
    onMouseDown: (event: React.MouseEvent) => event.preventDefault(),
  };
  const eraseAll = (
    <MenuItem icon="trash" onSelect={() => change(null)}>
      Supprimer le tableau
    </MenuItem>
  );
  // Scrolled out of what shows, a column has no grip.
  const middle = column.left + column.width / 2;
  const inSight = middle > table.left && middle < table.left + table.width;

  return (
    // Once the focus has gone elsewhere, they may have to go.
    <div
      aria-label="Outils du tableau"
      onBlur={() => setTimeout(show)}
      ref={tools}
      role="toolbar"
    >
      {inSight && (
        <div
          className={styles.columnGrip}
          style={{ left: middle, top: table.top }}
        >
          <Menu
            align="start"
            icon="more"
            label="Actions de la colonne"
            onToggle={toggle}
            trigger={keepFocus}
          >
            <MenuItem
              icon="arrowLeft"
              onSelect={() => change(addColumn(node, cell.column))}
            >
              Insérer à gauche
            </MenuItem>
            <MenuItem
              icon="arrowRight"
              onSelect={() =>
                change(addColumn(node, cell.column + 1), {
                  column: cell.column + 1,
                })
              }
            >
              Insérer à droite
            </MenuItem>
            <MenuSeparator />
            <MenuItem
              disabled={cell.column === 0}
              onSelect={() =>
                change(moveColumn(node, cell.column, cell.column - 1), {
                  column: cell.column - 1,
                })
              }
            >
              Déplacer vers la gauche
            </MenuItem>
            <MenuItem
              disabled={cell.column === columns - 1}
              onSelect={() =>
                change(moveColumn(node, cell.column, cell.column + 1), {
                  column: cell.column + 1,
                })
              }
            >
              Déplacer vers la droite
            </MenuItem>
            <MenuChoice<NonNullable<Align>>
              label="Alignement"
              onChange={(align) =>
                change(alignColumn(node, cell.column, align))
              }
              options={[
                { label: "Gauche", value: "left" },
                { label: "Centre", value: "center" },
                { label: "Droite", value: "right" },
              ]}
              value={
                node.child(0).maybeChild(cell.column)?.attrs.align ?? "left"
              }
            />
            <MenuSeparator />
            <MenuItem
              icon="trash"
              onSelect={() => change(removeColumn(node, cell.column))}
            >
              Supprimer la colonne
            </MenuItem>
            {eraseAll}
          </Menu>
        </div>
      )}
      <div
        className={styles.rowGrip}
        style={{ left: table.left, top: row.top + row.height / 2 }}
      >
        <Menu
          align="start"
          icon="more"
          label="Actions de la ligne du tableau"
          onToggle={toggle}
          trigger={keepFocus}
        >
          <MenuItem
            icon="arrowUp"
            onSelect={() => change(addRow(node, cell.row))}
          >
            Insérer au-dessus
          </MenuItem>
          <MenuItem
            icon="arrowDown"
            onSelect={() =>
              change(addRow(node, cell.row + 1), { row: cell.row + 1 })
            }
          >
            Insérer au-dessous
          </MenuItem>
          <MenuSeparator />
          <MenuItem
            disabled={cell.row === 0}
            onSelect={() =>
              change(moveRow(node, cell.row, cell.row - 1), {
                row: cell.row - 1,
              })
            }
          >
            Monter
          </MenuItem>
          <MenuItem
            disabled={cell.row === rows - 1}
            onSelect={() =>
              change(moveRow(node, cell.row, cell.row + 1), {
                row: cell.row + 1,
              })
            }
          >
            Descendre
          </MenuItem>
          <MenuSeparator />
          <MenuItem
            icon="trash"
            onSelect={() => change(removeRow(node, cell.row))}
          >
            Supprimer la ligne
          </MenuItem>
          {eraseAll}
        </Menu>
      </div>
      <button
        aria-label="Ajouter une colonne"
        className={styles.addColumn}
        onClick={() =>
          change(addColumn(node, columns), { column: columns, row: 0 })
        }
        style={{
          height: table.height,
          left: Math.min(table.left + table.width, rightmost),
          top: table.top,
        }}
        title="Ajouter une colonne"
        type="button"
        {...keepFocus}
      >
        <Icon name="plus" />
      </button>
      <button
        aria-label="Ajouter une ligne"
        className={styles.addRow}
        onClick={() => change(addRow(node, rows), { column: 0, row: rows })}
        style={{
          left: table.left,
          top: table.top + table.height,
          width: table.width,
        }}
        title="Ajouter une ligne"
        type="button"
        {...keepFocus}
      >
        <Icon name="plus" />
      </button>
    </div>
  );
}
