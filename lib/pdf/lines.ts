import { byteOf, widthOf } from "./faces";
import type { Ink, Page } from "./file";

// The text of a block, cut into lines, and drawn.

export interface Look extends Ink {
  /** In a thin frame: code. */
  code?: boolean;
  highlight?: boolean;
  href?: string;
  /** A line through it. */
  strike?: boolean;
  underline?: "dotted" | "solid";
}

/** What no face has, drawn by the browser: an emoji, an arrow, Greek. */
export interface Sign {
  /** The picture: from the left of the sign, over the line of the letters. */
  ascent: number;
  height: number;
  key: string;
  left: number;
  width: number;
  /** Where what follows starts. All for a size of 1. */
  advance: number;
}

/** What makes a line: a run of letters, a sign, a space, an image. */
export interface Piece {
  /** The line can be cut before it. */
  cut?: boolean;
  /** Nothing follows on its line. */
  end?: boolean;
  /** An image: as tall as that, on the foot of its line. */
  image?: { height: number; key: string; says: string };
  look: Look;
  /** The arrow of a link to another note. */
  arrow?: boolean;
  sign?: Sign;
  /** At the end of a line, it does not count. */
  space?: boolean;
  /** Letters, or what a picture stands for. */
  text: string;
  width: number;
}

export interface Line {
  pieces: Piece[];
  /** Without the spaces at its end. */
  width: number;
}

/** Where the letters stand, in a line of text of size 1 (Helvetica's). */
const ASCENT = 0.77;
const HIGHLIGHT = "#e8ff00";
const RULE = "#dddddd";

const graphemes = new Intl.Segmenter("fr", { granularity: "grapheme" });

/** Written without spaces between its words: cut anywhere. */
const CUT_ANYWHERE =
  /[\u2e80-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/;

/** The same words, in the letters the faces have, where there is a near one. */
const plain = (text: string) =>
  text
    .normalize("NFC")
    .replace(/[\u202f\u2007]/g, "\u00a0")
    .replace(/[\u2000-\u2006\u2008-\u200a\u205f\u3000\t\r\n]/g, " ")
    .replace(/[\u00ad\u200b\u2060\ufeff]/g, "")
    .replace(/[\u2010\u2011]/g, "-")
    .replace(/\u2212/g, "–")
    .replace(/\u2032/g, "'")
    .replace(/\u2033/g, '"');

const widthIn = (text: string, look: Look) =>
  widthOf(text, look) * look.size + text.length * (look.spacing ?? 0);

/**
 * A text as pieces: its words and its spaces, and apart the signs no face
 * has, asked from `signOf`.
 */
export function piecesOf(
  text: string,
  look: Look,
  signOf: (text: string, look: Look) => Sign,
): Piece[] {
  const pieces: Piece[] = [];
  const letters = (run: string, cut: boolean) =>
    run && pieces.push({ cut, look, text: run, width: widthIn(run, look) });
  const sign = (run: string, cut: boolean) => {
    if (run) {
      const made = signOf(run, look);
      const width = made.advance * look.size;
      pieces.push({ cut, look, sign: made, text: run, width });
    }
  };
  for (const token of plain(text).match(/ +|[^ ]+/g) ?? []) {
    if (token[0] === " ") {
      pieces.push({
        look,
        space: true,
        text: token,
        width: widthIn(token, look),
      });
      continue;
    }
    let run = "";
    let known = true;
    let cut = false;
    let last = "";
    const flush = () => {
      (known ? letters : sign)(run, cut);
      run = "";
      cut = false;
    };
    for (const { segment } of graphemes.segment(token)) {
      const has = byteOf(segment) !== undefined;
      const anywhere = !has && CUT_ANYWHERE.test(segment);
      // After a hyphen, a dash or a slash, before a letter.
      const after = /[-–—/]/.test(last) && /\p{L}/u.test(segment);
      if (has !== known || anywhere || after) {
        flush();
        known = has;
        cut = anywhere || after;
      }
      run += segment;
      last = segment;
    }
    flush();
  }
  return pieces;
}

/** Room, or anything of a known width, which holds to what is beside it. */
export const roomOf = (look: Look, width: number): Piece => ({
  look,
  text: "",
  width,
});

const widthOfAll = (pieces: readonly Piece[]) =>
  pieces.reduce((total, piece) => total + piece.width, 0);

/** What holds together: each space, and what is between two places to cut. */
function heldIn(pieces: readonly Piece[]): Piece[][] {
  const groups: Piece[][] = [];
  pieces.forEach((piece, i) => {
    const before = pieces[i - 1];
    if (!before || before.space || before.end || piece.space || piece.cut) {
      groups.push([piece]);
    } else {
      groups.at(-1)?.push(piece);
    }
  });
  return groups;
}

/** The widest thing that is not cut, if it can be helped: a word. */
export const widestIn = (pieces: readonly Piece[]) =>
  Math.max(0, ...heldIn(pieces).map(widthOfAll));

/** The pieces, cut into lines no wider than `width`. */
export function linesOf(pieces: readonly Piece[], width: number): Line[] {
  const lines: Line[] = [];
  let line: Piece[] = [];
  let x = 0;
  const close = () => {
    let end = line.length;
    let used = x;
    while (end > 0 && line[end - 1].space) {
      used -= line[--end].width;
    }
    lines.push({ pieces: line.slice(0, end), width: used });
    line = [];
    x = 0;
  };
  const add = (piece: Piece) => {
    line.push(piece);
    x += piece.width;
  };
  for (const held of heldIn(pieces)) {
    const wide = widthOfAll(held);
    const fits = (more: number) => x + more <= width + 0.01;
    if (!held[0].space && !fits(wide) && line.some((piece) => !piece.space)) {
      close();
    }
    for (const piece of held) {
      let rest = piece;
      // Longer than a line by itself: cut where the line ends.
      while (!piece.space && !rest.sign && !rest.image && !fits(rest.width)) {
        const share = rest.width / Math.max(1, rest.text.length);
        let count = Math.min(
          rest.text.length - 1,
          Math.floor((width - x) / Math.max(share, 0.01)) + 2,
        );
        while (
          count > 0 &&
          !fits(widthIn(rest.text.slice(0, count), rest.look))
        ) {
          count--;
        }
        if (count <= 0) {
          if (line.length === 0) {
            break;
          }
          close();
          continue;
        }
        const head = rest.text.slice(0, count);
        const tail = rest.text.slice(count);
        add({ ...rest, text: head, width: widthIn(head, rest.look) });
        close();
        rest = { ...rest, text: tail, width: widthIn(tail, rest.look) };
      }
      add(rest);
      if (piece.end) {
        close();
      }
    }
  }
  if (line.length > 0 || lines.length === 0) {
    close();
  }
  return lines;
}

/** How tall a line is: as its text, or as the image in it. */
export const tallOf = (line: Line, leading: number) =>
  Math.max(leading, ...line.pieces.map(({ image }) => image?.height ?? 0));

/** Where the letters of a line stand, under its top. */
export const baselineOf = (height: number, leading: number, size: number) =>
  height - leading + (leading - size) / 2 + ASCENT * size;

/** Draws a line from `left`, its letters on `baseline`, its foot at `foot`. */
export function drawLine(
  page: Page,
  line: Line,
  left: number,
  baseline: number,
  foot: number,
) {
  let x = left;
  const { pieces } = line;
  for (let i = 0; i < pieces.length; ) {
    const { look } = pieces[i];
    let next = i;
    let width = 0;
    while (next < pieces.length && pieces[next].look === look) {
      width += pieces[next++].width;
    }
    drawRun(page, pieces.slice(i, next), x, width, baseline, foot);
    x += width;
    i = next;
  }
}

/** The pieces of one look, side by side: what is under them, then them. */
function drawRun(
  page: Page,
  pieces: readonly Piece[],
  left: number,
  width: number,
  baseline: number,
  foot: number,
) {
  const { look } = pieces[0];
  const { color, size } = look;
  const around = (over: number, under: number) => ({
    height: (over + under) * size,
    left,
    top: baseline - over * size,
    width,
  });
  if (look.highlight) {
    page.fill(around(0.86, 0.26), HIGHLIGHT);
  }
  if (look.code) {
    page.frame(around(0.92, 0.32), RULE);
  }
  let x = left;
  let words = "";
  let start = x;
  const write = () => {
    if (words.trim()) {
      page.text(words, start, baseline, look);
    }
    words = "";
  };
  for (const piece of pieces) {
    if (piece.sign || piece.image || piece.arrow || !piece.text) {
      write();
    }
    if (piece.sign) {
      const { ascent, height, key, left, width } = piece.sign;
      page.picture(
        key,
        {
          height: height * size,
          left: x + left * size,
          top: baseline - ascent * size,
          width: width * size,
        },
        piece.text,
      );
    } else if (piece.image) {
      const { height, key, says } = piece.image;
      page.picture(
        key,
        { height, left: x, top: foot - height, width: piece.width },
        says,
      );
    } else if (piece.arrow) {
      drawArrow(page, x, baseline, look);
    } else if (piece.text) {
      if (!words) {
        start = x;
      }
      words += piece.text;
    }
    x += piece.width;
  }
  write();
  if (look.underline) {
    // Under its words, not under the arrow or the room before them.
    const first = pieces.findIndex((piece) => piece.text !== "");
    const before = pieces
      .slice(0, Math.max(0, first))
      .reduce((total, piece) => total + piece.width, 0);
    const y = baseline + 0.2 * size;
    if (look.underline === "dotted") {
      page.stroke(
        [
          [
            [left + before, y],
            [left + width, y],
          ],
        ],
        color,
        0.75,
        { dash: "0.75 1.5" },
      );
    } else {
      page.fill(
        { height: 0.75, left: left + before, top: y, width: width - before },
        color,
      );
    }
  }
  if (look.strike) {
    page.fill({ height: 0.75, left, top: baseline - 0.3 * size, width }, color);
  }
  if (look.href) {
    page.link(around(0.9, 0.3), look.href);
  }
}

/** As components/Icon.tsx draws it, on a grid of 24. */
function drawArrow(page: Page, left: number, baseline: number, look: Look) {
  const unit = (ARROW_SIZE * look.size) / 24;
  const at = (x: number, y: number) =>
    [left + x * unit, baseline + 0.08 * look.size + (y - 24) * unit] as const;
  page.stroke(
    [
      [at(4.5, 12), at(18.5, 12)],
      [at(13, 6), at(19, 12), at(13, 18)],
    ],
    look.color,
    2 * unit,
  );
}

const ARROW_SIZE = 0.85;

/** The arrow of a link to another note, and the room after it. */
export const arrowOf = (look: Look): Piece => ({
  arrow: true,
  look,
  text: "",
  width: (ARROW_SIZE + 0.2) * look.size,
});
