import type { Node } from "prosemirror-model";
import { parseMarkdown } from "@/lib/markdown/parser";
import { fileName, titleOf } from "@/lib/notes";
import type { Family } from "@/lib/pdf/faces";
import { type Picture, pdfFile } from "@/lib/pdf/file";
import type { Look, Sign } from "@/lib/pdf/lines";
import { pagesOf } from "@/lib/pdf/note";
import { currentSettings, type Size } from "@/lib/settings";
import { download } from "./download";

// The note as a PDF, made here rather than printed: a phone's browser writes
// the address and the date at the foot of what it prints, whatever the page
// says. Its pages are laid out in lib/pdf; what only a browser can draw is
// drawn here, as pictures: the emojis, the signs of no plain face, the
// images embedded in the note.

/** The size of the text on paper, in points, for each of the settings. */
const SIZES: Record<Size, number> = { l: 12.5, m: 11, s: 10 };

/** The same faces as the PDF's, for the signs beside them. */
const FACES: Record<Family, string> = {
  mono: "Courier, monospace",
  sans: "Helvetica, Arial, sans-serif",
  serif: "Times, 'Times New Roman', serif",
};

/** How many dots high a sign of size 1 is: sharp in a title. */
const DOTS = 96;
/** An image embedded is drawn with that many dots a side at most. */
const IMAGE_MAX = 2000;

async function deflate(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const packed = new Blob([bytes])
    .stream()
    .pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(packed).arrayBuffer());
}

/** The colors of some dots, and apart, what shows through them. */
async function pictureOf({ data, height, width }: ImageData): Promise<Picture> {
  const colors = new Uint8Array(width * height * 3);
  const alpha = new Uint8Array(width * height);
  // A dot one does not see has the color of the one before it: smoothed by
  // the reader, the edges keep theirs.
  let seen = 0;
  for (let dot = 0; dot < alpha.length; dot++) {
    alpha[dot] = data[dot * 4 + 3];
    if (alpha[dot] > 0) {
      seen = dot;
    }
    for (let i = 0; i < 3; i++) {
      colors[dot * 3 + i] = data[seen * 4 + i];
    }
  }
  const [packed, mask] = await Promise.all([deflate(colors), deflate(alpha)]);
  return { alpha: mask, data: packed, height, kind: "dots", width };
}

const context2d = () => {
  const context = document
    .createElement("canvas")
    .getContext("2d", { willReadFrequently: true });
  if (!context) {
    throw new Error("no canvas");
  }
  return context;
};

/** Draws the signs as the layout asks for them, each once. */
function signs() {
  const context = context2d();
  const drawn = new Map<string, { dots: ImageData; sign: Sign }>();
  const signOf = (text: string, look: Look): Sign => {
    const font = `${look.italic ? "italic " : ""}${look.bold ? "bold " : ""}${DOTS}px ${FACES[look.family]}`;
    const name = [font, look.color, text].join("\n");
    const known = drawn.get(name);
    if (known) {
      return known.sign;
    }
    context.font = font;
    const box = context.measureText(text);
    const left = Math.ceil(Math.max(0, box.actualBoundingBoxLeft)) + 2;
    const over = Math.ceil(Math.max(0, box.actualBoundingBoxAscent)) + 2;
    const width = left + Math.ceil(Math.max(1, box.actualBoundingBoxRight)) + 2;
    const height =
      over + Math.ceil(Math.max(1, box.actualBoundingBoxDescent)) + 2;
    const { canvas } = context;
    canvas.width = width;
    canvas.height = height;
    // Its size changed, it forgot the rest.
    context.font = font;
    context.fillStyle = look.color;
    context.fillText(text, left, over);
    const sign: Sign = {
      advance: box.width / DOTS,
      ascent: over / DOTS,
      height: height / DOTS,
      key: `S${drawn.size}`,
      left: -left / DOTS,
      width: width / DOTS,
    };
    const dots = context.getImageData(0, 0, width, height);
    drawn.set(name, { dots, sign });
    return sign;
  };
  return { drawn, signOf };
}

interface Embedded {
  height: number;
  key: string;
  picture: Picture;
  width: number;
}

/** The images embedded in the note, those that can be read. */
async function imagesIn(doc: Node): Promise<Map<string, Embedded>> {
  const sources = new Set<string>();
  doc.descendants((node) => {
    if (node.type.name === "image" && /^data:image\//i.test(node.attrs.src)) {
      sources.add(node.attrs.src);
    }
  });
  const found = new Map<string, Embedded>();
  await Promise.all(
    [...sources].map(async (src, i) => {
      try {
        const image = new Image();
        image.src = src;
        await image.decode();
        const { naturalHeight: height, naturalWidth: width } = image;
        const scale = Math.min(1, IMAGE_MAX / Math.max(height, width));
        const context = context2d();
        const { canvas } = context;
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        const photo = /^data:image\/jpeg/i.test(src);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const picture: Picture = photo
          ? {
              data: Uint8Array.from(
                atob(canvas.toDataURL("image/jpeg", 0.9).split(",")[1]),
                (letter) => letter.charCodeAt(0),
              ),
              height: canvas.height,
              kind: "jpeg",
              width: canvas.width,
            }
          : await pictureOf(
              context.getImageData(0, 0, canvas.width, canvas.height),
            );
        found.set(src, { height, key: `I${i}`, picture, width });
      } catch {
        // Damaged: said in words, as one that is elsewhere.
      }
    }),
  );
  return found;
}

/** The note as a PDF, named after its title. */
async function notePdf(
  markdown: string,
  titleOfNote?: (id: string) => string | null | undefined,
): Promise<File> {
  const doc = parseMarkdown(markdown);
  const { font, size } = currentSettings();
  const images = await imagesIn(doc);
  const { drawn, signOf } = signs();
  const pages = pagesOf(doc, {
    family: font,
    imageOf: (src) => images.get(src) ?? null,
    signOf,
    size: SIZES[size],
    titleOf: titleOfNote,
  });
  const pictures = new Map<string, Picture>();
  for (const { key, picture } of images.values()) {
    pictures.set(key, picture);
  }
  await Promise.all(
    [...drawn.values()].map(async ({ dots, sign }) => {
      pictures.set(sign.key, await pictureOf(dots));
    }),
  );
  const title = titleOf(markdown);
  return new File([pdfFile(pages, pictures, title)], fileName(title, "pdf"), {
    type: "application/pdf",
  });
}

/**
 * Makes the PDF and hands it over: in the share sheet of a phone, where it
 * is kept, sent or printed, else as a download.
 */
export async function exportPdf(
  markdown: string,
  titleOfNote?: (id: string) => string | null | undefined,
) {
  const file = await notePdf(markdown, titleOfNote);
  if (
    matchMedia("(pointer: coarse)").matches &&
    navigator.canShare?.({ files: [file] })
  ) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      // Closed without choosing: nothing more. Refused: downloaded.
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
    }
  }
  download(file, file.name);
}
