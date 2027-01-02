import { byteOf, EURO_ROOM, type Face, faceName } from "./faces";

// A PDF, written byte by byte: pages of text, strokes and pictures. Here
// everything is placed from the top left corner of its page, in points; a
// PDF counts from the bottom.

/** A sheet of A4. */
export const PAGE = { height: 841.89, width: 595.28 };

export interface Picture {
  /** What shows through it: a byte a dot, deflated. */
  alpha?: Uint8Array;
  data: Uint8Array;
  height: number;
  /** A JPEG as it is, or three bytes a dot, deflated. */
  kind: "dots" | "jpeg";
  width: number;
}

export interface Box {
  height: number;
  left: number;
  top: number;
  width: number;
}

export interface Ink extends Face {
  /** "#rrggbb" */
  color: string;
  size: number;
  /** More between its letters, or less, in points. */
  spacing?: number;
}

const number = (value: number) => `${Number(value.toFixed(2))}`;
const numbers = (...values: number[]) => values.map(number).join(" ");

const channels = (color: string) =>
  numbers(
    ...[1, 3, 5].map(
      (at) => Number.parseInt(color.slice(at, at + 2), 16) / 255,
    ),
  );

/** In brackets, in letters that any reader of the file can show. */
function literal(text: string): string {
  let out = "";
  for (const letter of text) {
    const byte = byteOf(letter) ?? 32;
    out +=
      byte > 126
        ? `\\${byte.toString(8)}`
        : /[\\()]/.test(letter)
          ? `\\${letter}`
          : letter;
  }
  return `(${out})`;
}

/** The order to draw a text, each euro followed by its room (faces.ts). */
function shown(text: string, { family }: Ink): string {
  const parts = text.split("€");
  if (family === "mono" || parts.length === 1) {
    return `${literal(text)} Tj`;
  }
  const last = parts.pop() ?? "";
  const room = -1000 * EURO_ROOM;
  return `[${parts.map((part) => `${literal(`${part}€`)} ${room} `).join("")}${literal(last)}] TJ`;
}

/** Any text, in the codes of Unicode, for what is read and not drawn. */
function unicode(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    out += text.charCodeAt(i).toString(16).padStart(4, "0").toUpperCase();
  }
  return out;
}

/**
 * What the pictures say, as letters one does not see, under them: for who
 * searches the file, copies from it or listens to it. Each thing said is a
 * letter of a face made for it, of 255 letters at most.
 */
class Said {
  private readonly known = new Map<string, number>();

  /** Its face, and its letter there. */
  letterOf(text: string): { face: string; letter: string } {
    const index = this.known.get(text) ?? this.known.size;
    this.known.set(text, index);
    return {
      face: `Said${Math.floor(index / 255)}`,
      letter: ((index % 255) + 1).toString(16).padStart(2, "0"),
    };
  }

  /** The faces, each with what its letters stand for. */
  get faces(): Map<string, string> {
    const faces = new Map<string, string>();
    for (const text of this.known.keys()) {
      const { face, letter } = this.letterOf(text);
      const line = `1 beginbfchar <${letter}> <${unicode(text)}> endbfchar\n`;
      faces.set(face, (faces.get(face) ?? "") + line);
    }
    return faces;
  }
}

/** An address, its letters past the plain ones written as the web does. */
const address = (href: string) =>
  href.replace(/[^\x21-\x7e]/gu, (letter) =>
    [...new TextEncoder().encode(letter)]
      .map((byte) => `%${byte.toString(16).toUpperCase().padStart(2, "0")}`)
      .join(""),
  );

const flip = (y: number) => PAGE.height - y;

export class Page {
  /** Painted first: what the text stands on. */
  private readonly under: string[] = [];
  private readonly over: (string | (Box & { says: string }))[] = [];
  readonly faces = new Set<string>();
  readonly links: (Box & { href: string })[] = [];
  readonly pictures = new Set<string>();

  /** A text, its letters standing on `baseline`. */
  text(text: string, left: number, baseline: number, ink: Ink) {
    const face = faceName(ink);
    this.faces.add(face);
    this.over.push(
      `BT /${face} ${number(ink.size)} Tf ${channels(ink.color)} rg`,
      `${number(ink.spacing ?? 0)} Tc ${numbers(left, flip(baseline))} Td`,
      `${shown(text, ink)} ET`,
    );
  }

  /** A plain box; `under`, below all the text of the page. */
  fill({ height, left, top, width }: Box, color: string, under = false) {
    (under ? this.under : this.over).push(
      `${channels(color)} rg ${numbers(left, flip(top + height), width, height)} re f`,
    );
  }

  /** The outline of a box, a line of `weight` inside it. */
  frame(
    { height, left, top, width }: Box,
    color: string,
    weight = 0.75,
    dash?: number,
  ) {
    const half = weight / 2;
    this.over.push(
      `q ${channels(color)} RG ${number(weight)} w [${dash ?? ""}] 0 d`,
      `${numbers(left + half, flip(top + height - half), width - weight, height - weight)} re S Q`,
    );
  }

  /**
   * Strokes with round ends, each from point to point, `bent` or not (a
   * point to lean to, then one to go to). `clear`: what is under shows.
   */
  stroke(
    strokes: readonly (readonly [number, number])[][],
    color: string,
    weight: number,
    { bent = false, clear = false, dash = "" } = {},
  ) {
    const to = ([x, y]: readonly [number, number]) => numbers(x, flip(y));
    const path = strokes.map(([start, ...rest]) => {
      let out = `${to(start)} m`;
      if (!bent) {
        return `${out} ${rest.map((point) => `${to(point)} l`).join(" ")}`;
      }
      let from = start;
      for (let i = 0; i + 1 < rest.length; i += 2) {
        const [lean, end] = [rest[i], rest[i + 1]];
        const near = ([x, y]: readonly [number, number]) =>
          [x + (2 / 3) * (lean[0] - x), y + (2 / 3) * (lean[1] - y)] as const;
        out += ` ${to(near(from))} ${to(near(end))} ${to(end)} c`;
        from = end;
      }
      return out;
    });
    this.over.push(
      `q ${clear ? "/Clear gs " : ""}${channels(color)} RG ${number(weight)} w ${dash ? 0 : 1} J 1 j [${dash}] 0 d`,
      `${path.join(" ")} S Q`,
    );
  }

  /** A picture, and the words it stands for, for who copies or listens. */
  picture(name: string, { height, left, top, width }: Box, says?: string) {
    this.pictures.add(name);
    this.over.push(
      `q ${numbers(width, 0, 0, height, left, flip(top + height))} cm /${name} Do Q`,
    );
    if (says) {
      this.over.push({ height, left, says, top, width });
    }
  }

  link(box: Box, href: string) {
    this.links.push({ ...box, href });
  }

  /** The orders that draw it, from what is under to what is over. */
  content(said = new Said()): string {
    const over = this.over.map((order) => {
      if (typeof order === "string") {
        return order;
      }
      const { height, left, says, top, width } = order;
      const { face, letter } = said.letterOf(says);
      this.faces.add(face);
      // As wide and as tall as the picture, where it is.
      return `BT 3 Tr ${number((100 * width) / height)} Tz /${face} ${number(height)} Tf ${numbers(left, flip(top + 0.8 * height))} Td <${letter}> Tj 100 Tz 0 Tr ET`;
    });
    return [...this.under, ...over].join("\n");
  }
}

/** The file: its pages, the pictures they show, and its title. */
export function pdfFile(
  pages: readonly Page[],
  pictures: ReadonlyMap<string, Picture>,
  title: string,
): Uint8Array<ArrayBuffer> {
  const chunks: Uint8Array[] = [];
  const starts: number[] = [];
  const utf8 = new TextEncoder();
  let length = 0;
  const write = (chunk: string | Uint8Array) => {
    const bytes = typeof chunk === "string" ? utf8.encode(chunk) : chunk;
    chunks.push(bytes);
    length += bytes.length;
  };
  let made = 0;
  const name = () => ++made;
  const object = (id: number, body: string, stream?: string | Uint8Array) => {
    starts[id] = length;
    write(`${id} 0 obj\n`);
    if (stream === undefined) {
      write(`${body}\n`);
    } else {
      write(`<<${body} /Length ${stream.length}>>\nstream\n`);
      write(stream);
      write("\nendstream\n");
    }
    write("endobj\n");
  };

  write("%PDF-1.7\n");
  // Bytes past the letters: so that no one takes the file for a text.
  write(new Uint8Array([37, 226, 227, 207, 211, 10]));

  const [catalog, tree, info, clear] = [name(), name(), name(), name()];
  object(clear, "<</Type /ExtGState /CA 0.7 /ca 0.7>>");

  const said = new Said();
  const contents = pages.map((page) => page.content(said));
  const faces = new Map<string, number>();
  for (const [face, letters] of said.faces) {
    const [id, map] = [name(), name()];
    faces.set(face, id);
    object(
      map,
      "",
      `/CIDInit /ProcSet findresource begin 12 dict begin begincmap\n/CMapName /${face} def /CMapType 2 def\n1 begincodespacerange <00> <FF> endcodespacerange\n${letters}endcmap CMapName currentdict /CMap defineresource pop end end`,
    );
    object(
      id,
      `<</Type /Font /Subtype /Type1 /BaseFont /Helvetica /FirstChar 0 /LastChar 255 /Widths [${"1000 ".repeat(256)}] /ToUnicode ${map} 0 R>>`,
    );
  }
  for (const face of new Set(pages.flatMap((page) => [...page.faces]))) {
    if (!faces.has(face)) {
      const id = name();
      faces.set(face, id);
      object(
        id,
        `<</Type /Font /Subtype /Type1 /BaseFont /${face} /Encoding /WinAnsiEncoding>>`,
      );
    }
  }
  const shown = new Map<string, number>();
  for (const key of new Set(pages.flatMap((page) => [...page.pictures]))) {
    const picture = pictures.get(key);
    if (!picture) {
      continue;
    }
    const size = `/Type /XObject /Subtype /Image /Width ${picture.width} /Height ${picture.height} /BitsPerComponent 8`;
    let mask = "";
    if (picture.alpha) {
      const id = name();
      object(
        id,
        `${size} /ColorSpace /DeviceGray /Filter /FlateDecode`,
        picture.alpha,
      );
      mask = ` /SMask ${id} 0 R`;
    }
    const id = name();
    shown.set(key, id);
    object(
      id,
      `${size} /ColorSpace /DeviceRGB /Filter /${picture.kind === "jpeg" ? "DCTDecode" : "FlateDecode"}${mask}`,
      picture.data,
    );
  }

  const kids = pages.map((page, i) => {
    const content = name();
    object(content, "", contents[i]);
    const links = page.links.map(({ height, href, left, top, width }) => {
      const id = name();
      object(
        id,
        `<</Type /Annot /Subtype /Link /Border [0 0 0] /Rect [${numbers(left, flip(top + height), left + width, flip(top))}] /A <</S /URI /URI ${literal(address(href))}>>>>`,
      );
      return `${id} 0 R`;
    });
    const list = (names: Iterable<string>, ids: Map<string, number>) =>
      [...names]
        .filter((key) => ids.has(key))
        .map((key) => `/${key} ${ids.get(key)} 0 R`)
        .join(" ");
    const id = name();
    object(
      id,
      `<</Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${numbers(PAGE.width, PAGE.height)}] /Contents ${content} 0 R /Resources <</Font <<${list(page.faces, faces)}>> /XObject <<${list(page.pictures, shown)}>> /ExtGState <</Clear ${clear} 0 R>>>>${links.length > 0 ? ` /Annots [${links.join(" ")}]` : ""}>>`,
    );
    return `${id} 0 R`;
  });

  object(
    tree,
    `<</Type /Pages /Count ${kids.length} /Kids [${kids.join(" ")}]>>`,
  );
  object(
    catalog,
    `<</Type /Catalog /Pages ${tree} 0 R /Lang (fr) /ViewerPreferences <</DisplayDocTitle true>>>>`,
  );
  object(info, `<</Title <FEFF${unicode(title)}>>>`);

  const index = length;
  write(`xref\n0 ${made + 1}\n0000000000 65535 f \n`);
  for (let id = 1; id <= made; id++) {
    write(`${String(starts[id]).padStart(10, "0")} 00000 n \n`);
  }
  write(
    `trailer\n<</Size ${made + 1} /Root ${catalog} 0 R /Info ${info} 0 R>>\nstartxref\n${index}\n%%EOF\n`,
  );

  const file = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    file.set(chunk, at);
    at += chunk.length;
  }
  return file;
}
