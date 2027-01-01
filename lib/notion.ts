// The tree of a Notion export in HTML, from the paths of its files: each
// page is a file, `Title <id>.html`, and what it holds is in a folder named
// after its id, or its title, shortened or cleaned at times. Pages become
// notes in the same places, all of it in one folder.

import { cleanName } from "./notes";

/** A page of the export, as its file and its links say. */
export interface ExportedPage {
  /** The pages it holds or links, by their Notion ids. */
  links: ReadonlySet<string>;
  /** From the folder chosen: "Export/Maison/Cuisine 3f….html". */
  path: string;
}

export interface PlannedItem {
  /** A note's, made from its Notion id; a folder's, from its path. */
  id: string;
  kind: "folder" | "note";
  name: string;
  /** What it goes into, planned before it; null for the folder of it all. */
  parent: PlannedItem | null;
  /** The file it comes from; null for a folder. */
  path: string | null;
}

/** The folder everything goes into: the same for every import. */
const TOP = "Notion";

/** A folder named after the page it goes with: by its id, alone or last. */
const NAMED_BY_ID = /(?:^|[ _-])([0-9a-f]{32})$/i;

/** Letters and digits only: what is left alike of a name once cleaned. */
const bare = (name: string) =>
  name
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

/** Notion's own sections, which say nothing of the notes in them. */
const SECTIONS = new Set([
  "privateshared",
  "privéetpartagé",
  "private",
  "privé",
]);

/** Whether a folder only wraps what it holds: an id alone, a section. */
const isWrapper = (name: string) =>
  /^[0-9a-f]{32}$/i.test(name) || SECTIONS.has(bare(name));

const PAGE = /^(.*?)[ _-]?([0-9a-f]{32})\.html$/i;

/** The Notion id of a page's file, without its dashes; null for any other. */
export const notionIdOf = (path: string): string | null =>
  PAGE.exec(path.split("/").at(-1) ?? "")?.[2].toLowerCase() ?? null;

/** An address as written, "%20" as a space; as it is when it is malformed. */
export function decoded(address: string): string {
  try {
    return decodeURIComponent(address);
  } catch {
    return address;
  }
}

/** 32 hexadecimal digits as an id of ours (notes.ts, isId): always the same. */
export function idFrom(hex: string): string {
  const variant = "89ab"[Number.parseInt(hex[16], 16) & 3];
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

async function idFromText(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return idFrom(
    [...new Uint8Array(digest)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join(""),
  );
}

/** Shorter names than this are not taken for one another's start. */
const START = 12;

/** Whether a folder's name is a page's, whole or cut short. */
function sameName(folder: string, page: string): boolean {
  const [a, b] = [bare(folder), bare(page)];
  return (
    a === b ||
    (Math.min(a.length, b.length) >= START &&
      (a.startsWith(b) || b.startsWith(a)))
  );
}

interface Page extends ExportedPage {
  folder: string;
  id: string;
  name: string;
}

/** Everything to create, what holds the rest first. */
export async function planImport(
  exported: readonly ExportedPage[],
): Promise<PlannedItem[]> {
  const pages = exported.flatMap((page): Page[] => {
    const parts = page.path.split("/");
    const found = PAGE.exec(parts.pop() ?? "");
    return found
      ? [
          {
            ...page,
            folder: parts.join("/"),
            id: found[2].toLowerCase(),
            name: found[1],
          },
        ]
      : [];
  });
  const byId = new Map(pages.map((page) => [page.id, page]));
  const inFolder = Map.groupBy(pages, (page) => page.folder);
  const top: PlannedItem = {
    id: await idFromText("notion"),
    kind: "folder",
    name: TOP,
    parent: null,
    path: null,
  };
  const items = [top];
  const notes = new Map<string, PlannedItem>();
  const holders = new Map<string, PlannedItem>();

  /** The page a folder goes with: of its id, of its name, or linking to what it holds. */
  const ownerOf = (folder: string): Page | undefined => {
    const cut = folder.lastIndexOf("/");
    const name = folder.slice(cut + 1);
    const id = NAMED_BY_ID.exec(name)?.[1].toLowerCase();
    const known = id && byId.get(id);
    if (known) {
      return known;
    }
    const around = inFolder.get(folder.slice(0, cut)) ?? [];
    const held = inFolder.get(folder) ?? [];
    const linking = (page: Page) =>
      held.filter((child) => page.links.has(child.id)).length;
    const named = around.filter((page) => sameName(name, page.name));
    const best = (named.length > 0 ? named : around).toSorted(
      (a, b) => linking(b) - linking(a),
    )[0];
    return best && (named.length > 0 || linking(best) > 0) ? best : undefined;
  };

  /** What stands for a folder of the export. */
  const holderOf = async (folder: string): Promise<PlannedItem> => {
    const known = holders.get(folder);
    if (known) {
      return known;
    }
    // Asked for again on the way to itself, a folder in a circle, it is
    // nowhere in particular.
    holders.set(folder, top);
    const cut = folder.lastIndexOf("/");
    let holder = top;
    if (cut > 0) {
      const name = folder.slice(cut + 1);
      const owner = ownerOf(folder);
      const outer = owner ? null : await holderOf(folder.slice(0, cut));
      if (owner) {
        holder = await noteFor(owner);
      } else if (outer && (outer.kind === "note" || isWrapper(name))) {
        // In a page, the rows of a table, say: they are that page's.
        holder = outer;
      } else {
        holder = {
          id: await idFromText(`notion:${folder.slice(folder.indexOf("/"))}`),
          kind: "folder",
          name: cleanName(name).slice(0, 80) || TOP,
          parent: outer,
          path: null,
        };
        items.push(holder);
      }
    }
    holders.set(folder, holder);
    return holder;
  };

  const noteFor = async (page: Page): Promise<PlannedItem> => {
    const known = notes.get(page.path);
    if (known) {
      return known;
    }
    const parent = await holderOf(page.folder);
    const made = notes.get(page.path);
    if (made) {
      // On the way to its own place, in a circle.
      return made;
    }
    const item: PlannedItem = {
      id: idFrom(page.id),
      kind: "note",
      name: page.name,
      parent,
      path: page.path,
    };
    notes.set(page.path, item);
    items.push(item);
    return item;
  };

  for (const page of pages) {
    await noteFor(page);
  }
  return items;
}
