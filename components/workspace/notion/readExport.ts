import { CONTENT_MAX, UNTITLED } from "@/lib/notes";
import {
  decoded,
  notionIdOf,
  type PlannedItem,
  planImport,
} from "@/lib/notion";
import {
  type ConvertedPage,
  convertPage,
  type PageContext,
  plainPage,
} from "./convertPage";

// The export as the browser gives it: the files of a folder, read here and
// nowhere else.

/** An image is held in the text of its note: no heavier than this. */
const IMAGE_MAX = 150_000;

/** What a note reads back (isSafeSrc). */
const READ_BACK = /^image\/(png|gif|jpeg|webp)$/;

/** Otherwise drawn again, smaller each time until it is light enough. */
const DRAWN = [
  { quality: 0.82, side: 1600 },
  { quality: 0.7, side: 1200 },
  { quality: 0.6, side: 800 },
];

/** With its images, a note keeps room to be written in. */
const WITH_IMAGES_MAX = CONTENT_MAX * 0.8;

export interface NotionExport {
  /** A planned note's page, as a note. */
  convert: (item: PlannedItem) => Promise<ConvertedPage>;
  plan: PlannedItem[];
  /** The archives still to be opened, when there is nothing else. */
  zipped: boolean;
}

const dataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

async function draw(
  image: ImageBitmap,
  { quality, side }: (typeof DRAWN)[number],
): Promise<Blob> {
  const scale = Math.min(1, side / Math.max(image.width, image.height));
  const canvas = new OffscreenCanvas(
    Math.round(image.width * scale),
    Math.round(image.height * scale),
  );
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
  const webp = await canvas.convertToBlob({ quality, type: "image/webp" });
  // A browser that cannot write WebP answers with a PNG, heavier.
  return webp.type === "image/webp"
    ? webp
    : canvas.convertToBlob({ quality, type: "image/jpeg" });
}

/** An image as a note can hold it: as it is, or drawn again. */
async function fitting(file: Blob): Promise<Blob> {
  const reads = READ_BACK.test(file.type);
  if (reads && file.size <= IMAGE_MAX) {
    return file;
  }
  const image = await createImageBitmap(file);
  let drawn = await draw(image, DRAWN[0]);
  for (const size of DRAWN.slice(1)) {
    if (drawn.size > IMAGE_MAX) {
      drawn = await draw(image, size);
    }
  }
  return reads && file.size < drawn.size ? file : drawn;
}

/** The path of a file named from a page, "../Images/a.png", in the export. */
function pathFrom(page: string, href: string): string {
  const parts = page.split("/").slice(0, -1);
  for (const part of decoded(href.split(/[?#]/)[0]).split("/")) {
    if (part === "..") {
      parts.pop();
    } else if (part !== ".") {
      parts.push(part);
    }
  }
  return parts.join("/").normalize("NFC");
}

const TITLE = ".page-title";

export async function readExport(
  files: readonly File[],
): Promise<NotionExport> {
  const byPath = new Map(
    files.map((file) => [file.webkitRelativePath.normalize("NFC"), file]),
  );
  const titles = new Map<string, string>();
  const pages = await Promise.all(
    [...byPath].flatMap(([path, file]) => {
      const id = notionIdOf(path);
      return id
        ? [
            file.text().then((html) => {
              const page = new DOMParser().parseFromString(html, "text/html");
              const title = page.querySelector(TITLE)?.textContent ?? "";
              titles.set(id, title.replace(/\s+/g, " ").trim());
              const links = [
                ...page.querySelectorAll<HTMLElement>("[data-notion-page-id]"),
              ].map((link) => link.dataset.notionPageId?.replaceAll("-", ""));
              return { links: new Set(links.filter((link) => !!link)), path };
            }),
          ]
        : [];
    }),
  );
  const plan = await planImport(
    pages as { links: Set<string>; path: string }[],
  );
  const notes = new Map(
    plan.flatMap((item) => {
      const id = item.path && notionIdOf(item.path);
      return id
        ? [
            [
              id,
              { id: item.id, title: titles.get(id) || item.name || UNTITLED },
            ] as const,
          ]
        : [];
    }),
  );

  return {
    async convert(item) {
      const path = item.path ?? "";
      const html = (await byPath.get(path)?.text()) ?? "";
      const context: PageContext = {
        imageAt: async (href) => {
          const file = byPath.get(pathFrom(path, href));
          try {
            return file ? await dataUrl(await fitting(file)) : null;
          } catch {
            // Damaged, or of a kind the browser does not read.
            return null;
          }
        },
        noteOf: (id) => notes.get(id),
      };
      try {
        const page = await convertPage(html, context);
        return page.markdown.length <= WITH_IMAGES_MAX
          ? page
          : // Too heavy with its images: its text comes without them.
            await convertPage(html, { ...context, imageAt: async () => null });
      } catch {
        return plainPage(html);
      }
    },
    plan,
    zipped: files.some((file) => /\.zip$/i.test(file.name)),
  };
}
