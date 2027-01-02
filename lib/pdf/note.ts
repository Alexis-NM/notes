import type { Node } from "prosemirror-model";
import { isSafeHref } from "../markdown/schema";
import { splitIcon, UNTITLED } from "../notes";
import type { Family } from "./faces";
import { type Box, PAGE, Page } from "./file";
import {
  arrowOf,
  baselineOf,
  drawLine,
  type Line,
  type Look,
  linesOf,
  type Piece,
  piecesOf,
  roomOf,
  type Sign,
  tallOf,
  widestIn,
} from "./lines";

// A note on paper, as it reads on the screen by day (Editor.module.scss):
// the note alone, its pages numbered. Every block is measured before it is
// given a place, so that a title stays with what it opens, and what is one
// thing is not cut in two.

const MM = 72 / 25.4;
/** The margins: as those of the browser's print (styles/globals.scss). */
const LEFT = 18 * MM;
const TOP = 18 * MM;
const BOTTOM = PAGE.height - 20 * MM;
const WIDTH = PAGE.width - 2 * LEFT;
const ROOM = BOTTOM - TOP;

/** Up to that much of a page, a block that is one thing is kept whole. */
const WHOLE = 0.6 * ROOM;
/** The least lines of a paragraph before, and after, the end of a page. */
const ORPHANS = 3;
const WIDOWS = 3;

const INK = "#0a0a0a";
const PENCIL = "#6b6b6b";
const BLUE = "#201aff";
const RULE = "#dddddd";
const SQUARES = "#dadada";
const PAPER = "#ffffff";

/** A pixel of the screen, on paper. */
const PX = 0.75;

/** Of each face: its leading, and its size beside the sans, as it looks. */
const FACES: Record<Family, { leading: number; scale: number }> = {
  mono: { leading: 1.55, scale: 0.92 },
  sans: { leading: 1.6, scale: 1 },
  serif: { leading: 1.55, scale: 1.09 },
};

export interface Paper {
  family: Family;
  /** An image embedded in the note, its size in pixels; null, not readable. */
  imageOf: (
    src: string,
  ) => { height: number; key: string; width: number } | null;
  signOf: (text: string, look: Look) => Sign;
  /** The size of its text, in points. */
  size: number;
  /** The title of another note now; null, it is not there. */
  titleOf?: (id: string) => string | null | undefined;
}

/** A place on the pages: which one, and how far down it. */
interface Spot {
  page: number;
  y: number;
}

/** A block, measured. */
interface Block {
  /** Draws it from there, on as many pages as it takes. Where it ends. */
  draw: (from: Spot) => Spot;
  height: number;
  /** The least of it that may stand at the foot of a page. */
  need: number;
}

/** What the text of a block is like, and the room it has. */
interface Setting {
  depth: number;
  left: number;
  look: Look;
  leading: number;
  /** In a quote: between its blocks, a square. */
  quoted: boolean;
  width: number;
}

/** The pages of a note. */
export function pagesOf(doc: Node, paper: Paper): Page[] {
  const pages: Page[] = [];
  const pageAt = (index: number) => {
    while (pages.length <= index) {
      pages.push(new Page());
    }
    return pages[index];
  };
  const face = FACES[paper.family];
  const size = paper.size * face.scale;

  // -------------------------------------------------------------------------
  // What holds blocks

  /** One under another; `gaps`, before each; `held`, with the one after. */
  function stack(blocks: Block[], gaps: number[], held: boolean[] = []): Block {
    const needs: number[] = [];
    for (let i = blocks.length - 1; i >= 0; i--) {
      needs[i] =
        held[i] && i + 1 < blocks.length
          ? blocks[i].height + gaps[i + 1] + needs[i + 1]
          : blocks[i].need;
    }
    return {
      draw(from) {
        let at = from;
        blocks.forEach((block, i) => {
          // No space at the top of a page.
          const y = at.y > TOP && i > 0 ? at.y + gaps[i] : at.y;
          at =
            y > TOP && y + needs[i] > BOTTOM + 0.01
              ? { page: at.page + 1, y: TOP }
              : { page: at.page, y };
          at = block.draw(at);
        });
        return at;
      },
      height: blocks.reduce(
        (total, block, i) => total + block.height + (i > 0 ? gaps[i] : 0),
        0,
      ),
      need: needs[0] ?? 0,
    };
  }

  /** Something around a block, drawn on each of the pages it takes. */
  function framed(
    inner: Block,
    pad: number,
    paint: (
      page: Page,
      part: { bottom: number; first: boolean; top: number },
    ) => void,
  ): Block {
    const height = inner.height + 2 * pad;
    return {
      draw(from) {
        const end = inner.draw({ page: from.page, y: from.y + pad });
        const last = { page: end.page, y: end.y + pad };
        for (let page = from.page; page <= last.page; page++) {
          const first = page === from.page;
          paint(pageAt(page), {
            bottom: page === last.page ? last.y : BOTTOM,
            first,
            top: first ? from.y : TOP,
          });
        }
        return last;
      },
      height,
      need: height <= WHOLE ? height : pad + inner.need,
    };
  }

  // -------------------------------------------------------------------------
  // Text

  /** Lines of text, and what goes over each. */
  function text(
    lines: Line[],
    { left, leading, look, width }: Setting,
    {
      align = "left",
      after,
      whole = false,
    }: {
      after?: (page: Page, box: Box, baseline: number) => void;
      align?: string | null;
      whole?: boolean;
    } = {},
  ): Block {
    const heights = lines.map((line) => tallOf(line, leading));
    const sum = (from: number, to: number) =>
      heights.slice(from, to).reduce((total, height) => total + height, 0);
    const height = sum(0, lines.length);
    return {
      draw(from) {
        let at = from;
        for (let i = 0; i < lines.length; ) {
          let end = i;
          while (
            end < lines.length &&
            at.y + sum(i, end + 1) <= BOTTOM + 0.01
          ) {
            end++;
          }
          if (end < lines.length && at.y > TOP && i === 0) {
            // Rather a line less here than one alone on the next page.
            end = Math.min(end, Math.max(0, lines.length - WIDOWS));
            end = end < ORPHANS ? 0 : end;
          } else if (end === i) {
            // Taller than a page.
            end++;
          }
          for (; i < end; i++) {
            const line = lines[i];
            const free = width - line.width;
            const x =
              left +
              (align === "right" ? free : align === "center" ? free / 2 : 0);
            const baseline = at.y + baselineOf(heights[i], leading, look.size);
            const page = pageAt(at.page);
            drawLine(page, line, x, baseline, at.y + heights[i]);
            after?.(
              page,
              { height: heights[i], left: x, top: at.y, width: line.width },
              baseline,
            );
            at = { page: at.page, y: at.y + heights[i] };
          }
          if (i < lines.length) {
            at = { page: at.page + 1, y: TOP };
          }
        }
        return at;
      },
      height,
      need:
        (whole && height <= WHOLE) || lines.length < ORPHANS + WIDOWS
          ? Math.min(height, ROOM)
          : sum(0, ORPHANS),
    };
  }

  /** The text of a block, in pieces of their own look. */
  function piecesIn(node: Node, base: Look, width: number): Piece[] {
    const pieces: Piece[] = [];
    node.forEach((child, _offset, index) => {
      const look = { ...base };
      for (const { attrs, type } of child.marks) {
        switch (type.name) {
          case "strong":
            look.bold = true;
            break;
          case "em":
            look.italic = true;
            break;
          case "strike":
            look.strike = true;
            look.color = PENCIL;
            break;
          case "highlight":
            look.highlight = true;
            look.color = INK;
            break;
          case "link":
            look.color = BLUE;
            look.underline = "solid";
            look.href = linkOf(attrs.href);
            break;
          case "code":
            look.code = true;
            look.family = "mono";
            look.size *= 0.875;
            break;
        }
      }
      // The room a tint or a frame takes around its words.
      const beside = (at: number, name: "code" | "highlight") =>
        node.maybeChild(at)?.marks.some((mark) => mark.type.name === name);
      const room = look.code ? 0.25 : look.highlight ? 0.12 : 0;
      const name = look.code ? "code" : "highlight";
      if (room && !beside(index - 1, name)) {
        pieces.push(roomOf(look, room * look.size));
      }
      pieces.push(...inlineOf(child, look, width));
      if (room && !beside(index + 1, name)) {
        pieces.push(roomOf(look, room * look.size));
      }
    });
    return pieces;
  }

  function inlineOf(child: Node, look: Look, width: number): Piece[] {
    if (child.isText) {
      return piecesOf(child.text ?? "", look, paper.signOf);
    }
    switch (child.type.name) {
      case "hard_break":
        return [{ ...roomOf(look, 0), end: true }];
      case "note_link":
        return noteLinkOf(child, look);
      case "image":
        return imageOf(child, look, width);
      default:
        return [];
    }
  }

  /** As it is drawn on the screen (nodeViews.ts); it leads nowhere on paper. */
  function noteLinkOf(child: Node, base: Look): Piece[] {
    const now = paper.titleOf?.(child.attrs.id);
    const { icon, name } = splitIcon(now || child.attrs.title || UNTITLED);
    const look: Look = {
      ...base,
      color: now === null ? PENCIL : BLUE,
      underline: now === null ? "dotted" : "solid",
    };
    const bare: Look = { ...look, underline: undefined };
    return [
      ...(icon
        ? [
            ...piecesOf(icon, bare, paper.signOf),
            roomOf(bare, 0.25 * look.size),
          ]
        : [arrowOf(bare)]),
      ...piecesOf(name || UNTITLED, look, paper.signOf),
    ];
  }

  function imageOf(child: Node, look: Look, width: number): Piece[] {
    const { alt, src } = child.attrs;
    const image = /^data:/i.test(src) ? paper.imageOf(src) : null;
    if (!image) {
      // Hosted elsewhere, it is not loaded: where it is, in words.
      let host = "";
      try {
        host = new URL(src).host;
      } catch {
        // Not an address.
      }
      const label: Look = {
        ...look,
        code: true,
        color: PENCIL,
        family: "sans",
        href: linkOf(src),
        size: look.size * 0.8125,
      };
      const room = roomOf(label, 0.4 * label.size);
      return [
        room,
        ...piecesOf(
          `Image : ${alt || host || "sans nom"}`,
          label,
          paper.signOf,
        ),
        room,
      ];
    }
    const scale = Math.min(
      PX,
      width / image.width,
      (0.9 * ROOM) / image.height,
    );
    return [
      {
        cut: true,
        image: {
          height: image.height * scale,
          key: image.key,
          says: alt ?? "",
        },
        look: { ...look, href: undefined, underline: undefined },
        text: "",
        width: image.width * scale,
      },
    ];
  }

  // -------------------------------------------------------------------------
  // Blocks

  /** The blocks of a node, one under another. */
  function blocksIn(node: Node, setting: Setting, done = false): Block {
    const children: Node[] = [];
    node.forEach((child) => {
      children.push(child);
    });
    // The empty lines kept to go on writing are not of the note.
    while (
      node.type.name === "doc" &&
      children.length > 1 &&
      children.at(-1)?.type.name === "paragraph" &&
      children.at(-1)?.content.size === 0
    ) {
      children.pop();
    }
    const inItem = node.type.name === "list_item";
    return stack(
      children.map((child, i) => blockOf(child, setting, done && i === 0)),
      children.map((child, i) =>
        i === 0 ? 0 : gapOf(children[i - 1], child, setting, inItem),
      ),
      children.map((child) => child.type.name === "heading"),
    );
  }

  function gapOf(
    before: Node,
    node: Node,
    { look, quoted }: Setting,
    inItem: boolean,
  ): number {
    if (inItem) {
      return 0.25 * look.size;
    }
    const names = [before.type.name, node.type.name];
    if (names.includes("horizontal_rule")) {
      return 1.6 * look.size;
    }
    if (quoted) {
      return squareOf(look);
    }
    if (node.type.name === "heading") {
      const { level } = node.attrs;
      const above = level === 1 ? 1.25 : level < 4 ? 1.6 : 1.2;
      return above * headingSize(level, look.size);
    }
    if (before.type.name === "heading") {
      return 0.5 * look.size;
    }
    return (names.includes("table") ? 1 : 0.75) * look.size;
  }

  function blockOf(node: Node, setting: Setting, done = false): Block {
    const { look, width } = setting;
    switch (node.type.name) {
      case "heading":
        return heading(node, setting);
      case "blockquote":
        return quote(node, setting);
      case "code_block":
        return code(node, setting);
      case "bullet_list":
      case "ordered_list":
        return list(node, setting);
      case "table":
        return table(node, setting);
      case "columns":
        return columns(node, setting);
      case "horizontal_rule":
        return rule(setting);
      default: {
        const lines = linesOf(
          piecesIn(node, done ? { ...look, color: PENCIL } : look, width),
          width,
        );
        return text(lines, setting, { after: done ? crossOut : undefined });
      }
    }
  }

  /** Done: a broad stroke of blue felt, the words in pencil under it. */
  function crossOut(page: Page, { left, width }: Box, baseline: number) {
    if (width > 0) {
      const y = baseline - 0.28 * size;
      page.stroke(
        [
          [
            [left, y],
            [left + width, y],
          ],
        ],
        BLUE,
        0.3 * size,
        { clear: true },
      );
    }
  }

  const headingSize = (level: number, size: number) =>
    size * ([2.25, 1.375, 1.125][level - 1] ?? 1);

  function heading(node: Node, setting: Setting): Block {
    const { level } = node.attrs;
    const size = headingSize(level, setting.look.size);
    const look: Look = {
      ...setting.look,
      bold: true,
      color: level === 6 ? PENCIL : setting.look.color,
      family: "sans",
      size,
      spacing: level === 1 ? -0.025 * size : level === 2 ? -0.015 * size : 0,
    };
    const pieces = piecesIn(node, look, setting.width);
    let lines = linesOf(pieces, setting.width);
    // On several lines: of about the same width.
    if (lines.length > 1 && !pieces.some((piece) => piece.end)) {
      let [least, most] = [setting.width / lines.length, setting.width];
      while (most - least > 2) {
        const middle = (least + most) / 2;
        const tried = linesOf(pieces, middle);
        if (tried.length === lines.length) {
          most = middle;
          lines = tried;
        } else {
          least = middle;
        }
      }
    }
    const leading = (level === 1 ? 1.15 : 1.25) * size;
    return text(lines, { ...setting, leading, look }, { whole: true });
  }

  const squareOf = (look: Look) => Math.round(0.82 * look.size);

  /** Laid on squared paper; one in another, behind a stroke of ink. */
  function quote(node: Node, setting: Setting): Block {
    const square = squareOf(setting.look);
    const { left, quoted, width } = setting;
    const inner = blocksIn(node, {
      ...setting,
      leading: 2 * square,
      left: left + 2 * square,
      quoted: true,
      width: width - (quoted ? 2 : 4) * square,
    });
    return framed(inner, quoted ? 0 : square, (page, { bottom, top }) => {
      if (quoted) {
        page.fill({ height: bottom - top, left, top, width: 2 * PX }, INK);
        return;
      }
      const line = (box: Box) => page.fill(box, SQUARES, true);
      for (let x = 0; x < width; x += square) {
        line({ height: bottom - top, left: left + x, top, width: PX });
      }
      for (let y = top; y < bottom; y += square) {
        line({ height: PX, left, top: y, width });
      }
    });
  }

  /** In a thin frame, its language in the corner; a long line goes on below. */
  function code(node: Node, setting: Setting): Block {
    const size = 0.875 * setting.look.size;
    const look: Look = { ...setting.look, family: "mono", size };
    const [padX, padY] = [1.1 * size, 0.9 * size];
    const width = setting.width - 2 * padX;
    const lines = node.textContent
      .replace(/\t/g, "    ")
      .split("\n")
      .flatMap((line) => linesOf(piecesOf(line, look, paper.signOf), width));
    const inner = text(lines, {
      ...setting,
      leading: 1.5 * size,
      left: setting.left + padX,
      look,
      width,
    });
    const label: Look = {
      ...setting.look,
      color: PENCIL,
      family: "sans",
      size: 0.75 * size,
    };
    const [named] = linesOf(
      piecesOf(node.attrs.params ?? "", label, paper.signOf),
      width,
    );
    return framed(inner, padY, (page, { bottom, first, top }) => {
      const { left, width } = setting;
      page.frame({ height: bottom - top, left, top, width }, RULE);
      if (first && named) {
        const x = left + width - named.width - 0.6 * size;
        drawLine(page, named, x, top + 1.2 * size, 0);
      }
    });
  }

  function rule({ left, width }: Setting): Block {
    return {
      draw(from) {
        pageAt(from.page).fill({ height: PX, left, top: from.y, width }, RULE);
        return { page: from.page, y: from.y + PX };
      },
      height: PX,
      need: PX,
    };
  }

  // -------------------------------------------------------------------------
  // Lists

  function list(node: Node, setting: Setting): Block {
    const { depth, left, leading, look, width } = setting;
    const numbered = node.type.name === "ordered_list";
    const pencil: Look = { ...look, color: PENCIL };
    const marks: (Line | null)[] = [];
    node.forEach((_item, _offset, index) => {
      marks.push(
        numbered
          ? linesOf(
              piecesOf(`${node.attrs.order + index}.`, pencil, paper.signOf),
              width,
            )[0]
          : null,
      );
    });
    // Room for its widest number.
    const indent = Math.max(
      1.5 * look.size,
      ...marks.map((mark) => (mark ? mark.width + 0.5 * look.size : 0)),
    );
    const blocks: Block[] = [];
    node.forEach((item, _offset, index) => {
      const task = item.attrs.checked !== null;
      const more = task ? 0.1 * look.size : 0;
      const inner = blocksIn(
        item,
        {
          ...setting,
          depth: depth + (numbered ? 0 : 1),
          left: left + indent + more,
          width: width - indent - more,
        },
        item.attrs.checked === true,
      );
      blocks.push({
        ...inner,
        draw(from) {
          const page = pageAt(from.page);
          const baseline = from.y + baselineOf(leading, leading, look.size);
          const mark = marks[index];
          if (task) {
            checkbox(page, left + indent - 1.5 * look.size, from.y, {
              checked: item.attrs.checked,
              leading,
              size: look.size,
            });
          } else if (mark) {
            const x = left + indent - 0.4 * look.size - mark.width;
            drawLine(page, mark, x, baseline, 0);
          } else {
            bullet(page, left + indent - 0.85 * look.size, baseline, {
              depth,
              size: look.size,
            });
          }
          return inner.draw(from);
        },
      });
    });
    const gap = node.attrs.tight ? 0 : 0.5 * look.size;
    return stack(
      blocks,
      blocks.map(() => gap),
    );
  }

  /** A dot, then a ring, then a square, as the lists of a browser. */
  function bullet(
    page: Page,
    x: number,
    baseline: number,
    { depth, size }: { depth: number; size: number },
  ) {
    const y = baseline - 0.33 * size;
    if (depth === 0) {
      page.stroke(
        [
          [
            [x, y],
            [x, y],
          ],
        ],
        PENCIL,
        0.34 * size,
      );
    } else if (depth === 1) {
      page.stroke(
        [
          [
            [x, y],
            [x, y],
          ],
        ],
        PENCIL,
        0.34 * size,
      );
      page.stroke(
        [
          [
            [x, y],
            [x, y],
          ],
        ],
        PAPER,
        0.2 * size,
      );
    } else {
      const side = 0.3 * size;
      page.fill(
        { height: side, left: x - side / 2, top: y - side / 2, width: side },
        PENCIL,
      );
    }
  }

  /** The box of a task, in the place of a bullet, and its tick. */
  function checkbox(
    page: Page,
    left: number,
    top: number,
    {
      checked,
      leading,
      size,
    }: { checked: boolean; leading: number; size: number },
  ) {
    const side = 1.05 * size;
    const box = {
      height: side,
      left,
      top: top + (leading - side) / 2,
      width: side,
    };
    page.fill(box, PAPER);
    page.frame(box, INK, 1.5 * PX);
    if (checked) {
      // The stroke of nodeViews.ts, on a grid of 24, larger than the box.
      const unit = (1.5 * size) / 24;
      const at = (x: number, y: number) =>
        [
          left - 0.225 * size + x * unit,
          top + (leading - 1.5 * size) / 2 + y * unit,
        ] as const;
      page.stroke(
        [
          [
            at(5, 11.8),
            at(7.5, 14.3),
            at(9.9, 17.4),
            at(14.8, 8.6),
            at(23.6, 2.6),
          ],
        ],
        BLUE,
        3.6 * unit,
        { bent: true },
      );
    }
  }

  // -------------------------------------------------------------------------
  // Tables and columns

  function table(node: Node, setting: Setting): Block {
    const size = 0.9375 * setting.look.size;
    const look: Look = { ...setting.look, size };
    const leading = 1.45 * size;
    const [padX, padY] = [0.75 * size, 0.35 * size];
    const rows: { align: string | null; pieces: Piece[] }[][] = [];
    node.forEach((row) => {
      const cells: (typeof rows)[number] = [];
      row.forEach((cell) => {
        const bold = cell.type.name === "table_header";
        cells.push({
          align: cell.attrs.align,
          pieces: piecesIn(cell, { ...look, bold }, setting.width - 2 * padX),
        });
      });
      rows.push(cells);
    });
    const widths = shares(
      rows[0].map((_cell, column) => {
        const cells = rows.map((row) => row[column]?.pieces ?? []);
        const widest = (width: number) =>
          Math.max(
            ...cells.flatMap((pieces) =>
              linesOf(pieces, width).map((line) => line.width),
            ),
          );
        const least = Math.max(
          4 * size,
          ...cells.map((pieces) => widestIn(pieces) + 2 * padX),
        );
        return {
          least,
          most: Math.max(least, widest(Number.POSITIVE_INFINITY) + 2 * padX),
        };
      }),
      setting.width,
    );
    const lefts = widths.map(
      (_width, i) =>
        setting.left +
        widths.slice(0, i).reduce((total, width) => total + width, 0),
    );
    const made = rows.map((row) => {
      const cells = row.map(({ align, pieces }, i) => {
        const width = widths[i] - 2 * padX;
        const left = lefts[i] + padX;
        const lines = linesOf(pieces, width);
        return {
          align,
          lines,
          place: { ...setting, leading, left, look, width },
        };
      });
      const count = Math.max(...cells.map(({ lines }) => lines.length));
      return { cells, count };
    });
    /** Some lines of a row, in the frames of its cells. Its height. */
    const drawRow = (
      { cells }: (typeof made)[number],
      at: Spot,
      from: number,
      to: number,
    ) => {
      const parts = cells.map(({ align, lines, place }) =>
        text(lines.slice(from, to), place, { align }),
      );
      const height = Math.max(...parts.map((part) => part.height)) + 2 * padY;
      parts.forEach((part, i) => {
        // The line between two cells is of both.
        pageAt(at.page).frame(
          {
            height: height + PX,
            left: lefts[i],
            top: at.y,
            width: widths[i] + PX,
          },
          RULE,
        );
        part.draw({ page: at.page, y: at.y + padY });
      });
      return height;
    };
    const heightOf = ({ cells }: (typeof made)[number]) =>
      Math.max(
        ...cells.map(({ lines }) =>
          lines.reduce((total, line) => total + tallOf(line, leading), 0),
        ),
      ) +
      2 * padY;
    const heights = made.map(heightOf);
    const height = heights.reduce((total, height) => total + height, PX);
    return {
      draw(from) {
        let at = from;
        made.forEach((row, i) => {
          let first = 0;
          while (first < row.count) {
            const room = BOTTOM - PX - at.y;
            if (first === 0 && heights[i] <= room) {
              at = { page: at.page, y: at.y + drawRow(row, at, 0, row.count) };
              return;
            }
            // Too tall for a page, it goes on over the next one; else it
            // starts there, under the names of the columns again.
            const split = heights[i] > ROOM - heights[0] - PX;
            const lines = Math.floor((room - 2 * padY) / leading);
            if (split && lines > 0) {
              const last = Math.min(row.count, first + lines);
              at = {
                page: at.page,
                y: at.y + drawRow(row, at, first, last),
              };
              first = last;
            }
            if (first < row.count) {
              at = { page: at.page + 1, y: TOP };
              if (i > 0 && heights[0] < WHOLE / 2) {
                at = {
                  page: at.page,
                  y: TOP + drawRow(made[0], at, 0, made[0].count),
                };
              }
            }
          }
        });
        return { page: at.page, y: at.y + PX };
      },
      height,
      need: Math.min(
        height <= WHOLE / 2 ? height : heights[0] + (heights[1] ?? 0) + PX,
        ROOM,
      ),
    };
  }

  /** Side by side, of the same width; each goes on over the next page. */
  function columns(node: Node, setting: Setting): Block {
    const gap = 2 * setting.look.size;
    const width =
      (setting.width - gap * (node.childCount - 1)) / node.childCount;
    const inner: Block[] = [];
    node.forEach((column, _offset, index) => {
      const left = setting.left + index * (width + gap);
      inner.push(blocksIn(column, { ...setting, left, width }));
    });
    return {
      draw(from) {
        return inner
          .map((column) => column.draw(from))
          .reduce((a, b) =>
            b.page > a.page || (b.page === a.page && b.y > a.y) ? b : a,
          );
      },
      height: Math.max(...inner.map((column) => column.height)),
      need: Math.max(...inner.map((column) => column.need)),
    };
  }

  // -------------------------------------------------------------------------

  const look: Look = { color: INK, family: paper.family, size };
  const leading = face.leading * size;
  blocksIn(doc, {
    depth: 0,
    leading,
    left: LEFT,
    look,
    quoted: false,
    width: WIDTH,
  }).draw({ page: 0, y: TOP });
  pageAt(0);

  const small: Look = { color: PENCIL, family: "sans", size: 8 };
  pages.forEach((page, i) => {
    const [line] = linesOf(
      piecesOf(`${i + 1} / ${pages.length}`, small, paper.signOf),
      WIDTH,
    );
    const baseline = PAGE.height - 10 * MM;
    drawLine(page, line, (PAGE.width - line.width) / 2, baseline, 0);
  });
  return pages;
}

/** The width of each column: as it wants if all can, else its share. */
function shares(
  columns: { least: number; most: number }[],
  width: number,
): number[] {
  const sum = (key: "least" | "most") =>
    columns.reduce((total, column) => total + column[key], 0);
  const [least, most] = [sum("least"), sum("most")];
  if (most <= width) {
    return columns.map((column) => column.most);
  }
  if (least >= width) {
    return columns.map((column) => (column.least * width) / least);
  }
  return columns.map(
    (column) =>
      column.least +
      ((column.most - column.least) * (width - least)) / (most - least),
  );
}

/** Where a link leads on paper: not to another note, which is private. */
const linkOf = (href: string): string | undefined =>
  isSafeHref(href) && /^(https?|mailto|tel):/i.test(href.trim())
    ? href.trim()
    : undefined;
