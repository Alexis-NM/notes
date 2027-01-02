import type { Node } from "prosemirror-model";
import type { EditorView } from "prosemirror-view";
import type { PointerEvent as ReactPointerEvent } from "react";
import { visibleArea } from "@/components/place";
import { type Drop, moveUnit, type Unit } from "@/lib/doc/units";
import { isList, schema } from "@/lib/markdown/schema";
import styles from "./BlockHandle.module.scss";
import { columnOf } from "./caret";
import { hold } from "./decorations";
import prose from "./Editor.module.scss";

const { nodes } = schema;

/** How far the pointer goes before a press becomes a drag. */
const START = 4;
/** From an edge of what shows, how near scrolls the page, and how fast at most. */
const EDGE = 72;
const SPEED = 14;
/** The right side of a block, where a line dropped goes beside it. */
const SIDE = { min: 40, part: 0.14 };
/** Under this width, columns stand one under another (Editor.module.scss). */
const WIDE = "(min-width: 600px)";

interface Box {
  bottom: number;
  left: number;
  right: number;
  top: number;
}

/** A line between two blocks or two items, where the unit can go. */
interface Gap {
  /** The column it is in: its position, or null outside of any. */
  column: number | null;
  left: number;
  /** null: where the unit is already. */
  pos: number | null;
  right: number;
  y: number;
}

/** A block of the top, or a column, that can get the unit on its right. */
interface Side extends Box {
  column: boolean;
  pos: number;
}

/**
 * Everywhere the unit can go, measured once as the drag starts, from the
 * corner of the editor: the page only scrolls meanwhile.
 */
function placesFor(view: EditorView, unit: Unit) {
  const { left: x, top: y } = columnOf(view).getBoundingClientRect();
  const boxOf = (pos: number): Box | null => {
    const dom = view.nodeDOM(pos);
    if (!(dom instanceof HTMLElement)) {
      return null;
    }
    const box = dom.getBoundingClientRect();
    return {
      bottom: box.bottom - y,
      left: box.left - x,
      right: box.right - x,
      top: box.top - y,
    };
  };
  const gaps: Gap[] = [];
  const sides: Side[] = [];
  const inUnit = (pos: number) => pos > unit.from && pos < unit.to;
  const gap = (pos: number, at: Omit<Gap, "pos">) => {
    if (!inUnit(pos)) {
      gaps.push({
        ...at,
        pos: pos === unit.from || pos === unit.to ? null : pos,
      });
    }
  };

  /** The lists of a block: itself, or those in a quote. */
  const lists = (
    block: Node,
    pos: number,
    right: number,
    column: Gap["column"],
  ) => {
    if (isList(block.type)) {
      items(block, pos + 1, right, column);
    } else if (block.type === nodes.blockquote) {
      block.forEach((child, offset) => {
        lists(child, pos + 1 + offset, right, column);
      });
    }
  };

  const items = (
    list: Node,
    start: number,
    right: number,
    column: Gap["column"],
  ) =>
    list.forEach((item, offset, index) => {
      const pos = start + offset;
      const box = boxOf(pos);
      if (!box) {
        return;
      }
      const { bottom, left, top } = box;
      gap(pos, { column, left, right, y: top });
      item.forEach((child, inner) => {
        lists(child, pos + 1 + inner, right, column);
      });
      if (index === list.childCount - 1) {
        gap(pos + item.nodeSize, { column, left, right, y: bottom });
      }
    });

  const blocks = (
    node: Node,
    start: number,
    { left, right }: Pick<Box, "left" | "right">,
    column: Gap["column"],
  ) => {
    let above: number | null = null;
    node.forEach((child, offset) => {
      const pos = start + offset;
      const box = boxOf(pos);
      if (!box) {
        return;
      }
      const y = above === null ? box.top - 4 : (above + box.top) / 2;
      gap(pos, { column, left, right, y });
      above = box.bottom;
      if (child.type === nodes.columns) {
        child.forEach((held, inner) => {
          const at = pos + 1 + inner;
          const area = boxOf(at);
          if (area) {
            sides.push({ ...area, column: true, pos: at });
            blocks(held, at + 1, area, at);
          }
        });
        return;
      }
      if (column === null) {
        sides.push({ ...box, column: false, pos });
      }
      lists(child, pos, right, column);
    });
    if (above !== null) {
      gap(start + node.content.size, { column, left, right, y: above + 4 });
    }
  };
  blocks(
    view.state.doc,
    0,
    { left: 0, right: columnOf(view).clientWidth },
    null,
  );
  return { gaps, sides };
}

/** Where the pointer would put the unit, and the stroke that shows it. */
function aim(
  { gaps, sides }: ReturnType<typeof placesFor>,
  x: number,
  y: number,
): { drop: Drop; stroke: Box } | null {
  const over = sides.filter((side) => y >= side.top && y <= side.bottom);
  const columns = over.filter((side) => side.column);
  if (matchMedia(WIDE).matches) {
    const side = over.find((area) => {
      const reach = Math.max(SIDE.min, (area.right - area.left) * SIDE.part);
      const last = area === over.at(-1);
      return x > area.right - reach && (last || x < area.right + 8);
    });
    if (side) {
      return {
        drop: { kind: "beside", pos: side.pos },
        stroke: {
          bottom: side.bottom,
          left: side.right + 6,
          right: side.right + 6,
          top: side.top,
        },
      };
    }
  }
  // In columns, those of the one under the pointer; else, none of theirs.
  const column =
    columns.find((area) => x <= area.right + 12)?.pos ??
    columns.at(-1)?.pos ??
    null;
  const near = gaps
    .filter((gap) => gap.column === column)
    .sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y));
  const best = near[0];
  if (!best) {
    return null;
  }
  // The same line can end lists of several levels: the pointer says which.
  const level = near
    .filter((gap) => Math.abs(gap.y - best.y) < 3)
    .sort((a, b) => b.left - a.left);
  const {
    left,
    pos,
    right,
    y: at,
  } = level.find((gap) => gap.left <= x) ?? level[level.length - 1];
  return pos === null
    ? null
    : {
        drop: { kind: "between", pos },
        stroke: { bottom: at, left, right, top: at },
      };
}

/** The unit as it reads, on a sheet that follows the pointer. */
function sheetOf(view: EditorView, unit: Unit): HTMLElement {
  const sheet = document.createElement("div");
  sheet.className = styles.sheet;
  const dom = view.nodeDOM(unit.from);
  if (dom instanceof HTMLElement) {
    const copy = dom.cloneNode(true) as HTMLElement;
    const text = document.createElement("div");
    text.className = `${prose.prose} ${prose.compact}`;
    if (unit.node.type === nodes.list_item) {
      const list = document.createElement("ul");
      list.append(copy);
      text.append(list);
    } else {
      text.append(copy);
    }
    sheet.style.maxWidth = `${Math.min(dom.offsetWidth + 26, 420)}px`;
    sheet.append(text);
  }
  return sheet;
}

/**
 * The hand closes on a unit: it follows the pointer, an orange stroke shows
 * where it would go, and its place shows the squares of a place to fill.
 * Escape lets go. `onEnd` says whether there was a drag at all.
 */
export function startBlockDrag(
  view: EditorView,
  unit: Unit,
  event: ReactPointerEvent<HTMLElement>,
  onEnd: (dragged: boolean) => void,
) {
  const host = view.dom.parentElement?.parentElement;
  if (!host || event.button !== 0) {
    return;
  }
  const from = { x: event.clientX, y: event.clientY };
  const { doc } = view.state;
  const { pointerId } = event;
  const root = document.documentElement;
  let pointer = from;
  let drag: {
    places: ReturnType<typeof placesFor>;
    sheet: HTMLElement;
    stroke: HTMLElement;
  } | null = null;
  let drop: Drop | null = null;
  let frame = 0;

  const start = () => {
    const sheet = sheetOf(view, unit);
    const stroke = document.createElement("div");
    stroke.className = styles.drop;
    const places = placesFor(view, unit);
    view.dispatch(hold(view.state, unit));
    host.append(sheet, stroke);
    root.dataset.dragging = "";
    drag = { places, sheet, stroke };
  };
  const show = () => {
    if (!drag) {
      return;
    }
    const { places, sheet, stroke } = drag;
    // Under the pointer: what it points at stays in sight.
    sheet.style.translate = `${pointer.x + 12}px ${pointer.y + 14}px`;
    const text = columnOf(view).getBoundingClientRect();
    const frameBox = host.getBoundingClientRect();
    const found = aim(places, pointer.x - text.left, pointer.y - text.top);
    // Where it can really go: a title does not go inside an item, say.
    drop = found && moveUnit(view.state, unit, found.drop) ? found.drop : null;
    stroke.hidden = drop === null;
    if (found && drop) {
      const { bottom, left, right, top } = found.stroke;
      const x = left + text.left - frameBox.left;
      const y = top + text.top - frameBox.top;
      stroke.dataset.kind = drop.kind;
      stroke.style.translate = `${x}px ${y}px`;
      stroke.style.width = drop.kind === "between" ? `${right - left}px` : "";
      stroke.style.height = drop.kind === "beside" ? `${bottom - top}px` : "";
    }
  };
  /** Near the top or the bottom of what shows, the page scrolls. */
  const scroll = () => {
    const { bottom, top } = visibleArea();
    const up = top + EDGE - pointer.y;
    const down = pointer.y - (bottom - EDGE);
    const by = Math.max(up, down) / EDGE;
    if (by > 0) {
      window.scrollBy(0, Math.sign(down - up) * Math.min(1, by) * SPEED);
    }
    show();
    frame = requestAnimationFrame(scroll);
  };
  const track = (move: PointerEvent) => {
    if (move.pointerId !== pointerId) {
      return;
    }
    pointer = { x: move.clientX, y: move.clientY };
    if (!drag) {
      if (Math.hypot(pointer.x - from.x, pointer.y - from.y) < START) {
        return;
      }
      start();
      frame = requestAnimationFrame(scroll);
    }
    move.preventDefault();
  };
  const end = () => {
    window.removeEventListener("pointermove", track);
    window.removeEventListener("pointerup", release);
    window.removeEventListener("pointercancel", end);
    window.removeEventListener("keydown", cancel, true);
    cancelAnimationFrame(frame);
    if (drag) {
      drag.sheet.remove();
      drag.stroke.remove();
      delete root.dataset.dragging;
      if (!view.isDestroyed) {
        view.dispatch(hold(view.state, null));
      }
    }
    onEnd(drag !== null);
    drag = null;
  };
  const release = () => {
    const to = drop;
    end();
    // Changed meanwhile from another device: nothing is where it was.
    const tr =
      to && !view.isDestroyed && view.state.doc === doc
        ? moveUnit(view.state, unit, to)
        : null;
    if (tr) {
      view.dispatch(tr);
      view.focus();
    }
  };
  const cancel = (key: KeyboardEvent) => {
    if (key.key === "Escape") {
      key.preventDefault();
      key.stopPropagation();
      end();
    }
  };
  window.addEventListener("pointermove", track, { passive: false });
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", end);
  window.addEventListener("keydown", cancel, true);
}
