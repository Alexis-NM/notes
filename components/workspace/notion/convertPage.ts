import { DOMParser as SchemaParser } from "prosemirror-model";
import { isSafeHref, isSafeSrc, schema } from "@/lib/markdown/schema";
import { serializeMarkdown, trimMarkdown } from "@/lib/markdown/serializer";
import { notePath, splitIcon } from "@/lib/notes";
import { decoded, notionIdOf } from "@/lib/notion";

// A page of a Notion export, as a note's Markdown. Read in a document that
// runs and loads nothing; its blocks are first written as the note's own
// (schema.ts), which then reads them as it reads any paste.

const { nodes } = schema;

export interface ConvertedPage {
  markdown: string;
  /** What a note cannot hold: the names of the files left out. */
  left: string[];
}

export interface PageContext {
  /** An image of the export as an address the note can hold; null if it cannot. */
  imageAt: (href: string) => Promise<string | null>;
  /** The note a page of the export becomes, and its title. */
  noteOf: (notionId: string) => { id: string; title: string } | undefined;
}

/** Puts what an element holds in its place. */
const unwrap = (element: Element) => element.replaceWith(...element.childNodes);

const all = <T extends Element = HTMLElement>(
  root: ParentNode,
  selector: string,
) => [...root.querySelectorAll<T>(selector)];

/** An element of the page's own document, with what it holds. */
function make(
  page: Document,
  tag: string,
  attributes: Record<string, string>,
  ...children: (Node | string)[]
): HTMLElement {
  const element = page.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  element.append(...children);
  return element;
}

const textOf = (element: Element | null | undefined) =>
  element?.textContent?.replace(/\s+/g, " ").trim() ?? "";

/** A formula as text, the note having none: "x^2", "a_1". */
function formula(token: Element): string {
  for (const script of all(token, ".msupsub")) {
    const words = textOf(script);
    // Below the line when it goes down: KaTeX raises or lowers by its place.
    const low = /vertical-align:\s*-|top:\s*-2\.[0-6]/.test(script.innerHTML);
    script.textContent = words ? `${low ? "_" : "^"}${words}` : "";
  }
  return textOf(token);
}

/** The id of the page a link leads to, in this export or not. */
const linkedPage = (link: Element, href: string): string | null =>
  link.getAttribute("data-notion-page-id")?.replaceAll("-", "").toLowerCase() ??
  notionIdOf(decoded(href.split("#")[0]));

/**
 * A link: to a note for a page of the export; to Notion for one that is not
 * in it, so that nothing is forgotten; as it is on the web. To a file, only
 * its name stays.
 */
function convertLink(
  page: Document,
  link: HTMLAnchorElement,
  { noteOf }: PageContext,
  left: string[],
) {
  const href = link.getAttribute("href")?.trim() ?? "";
  const words = textOf(link);
  const id = linkedPage(link, href);
  const note = id ? noteOf(id) : undefined;
  if (note) {
    const own =
      words && words !== note.title && words !== splitIcon(note.title).name;
    link.replaceWith(
      own && !link.closest(".link-to-page")
        ? make(
            page,
            "a",
            { href: notePath(note.id), title: note.title },
            ...link.childNodes,
          )
        : make(page, "a", { "data-note-link": note.id }, note.title),
    );
  } else if (id) {
    link.setAttribute("href", `https://www.notion.so/${id}`);
  } else if (link.querySelector("img") || !href || href.startsWith("#")) {
    unwrap(link);
  } else if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
    if (!isSafeHref(href)) {
      link.replaceWith(words.includes(href) ? words : `${words} (${href})`);
    }
  } else if (/\.(png|gif|jpe?g|webp|avif)$/i.test(href)) {
    // An image put there as a file.
    link.replaceWith(make(page, "img", { alt: words, src: href }));
  } else {
    const name = words || decoded(href.split("/").at(-1) ?? "");
    left.push(name);
    link.replaceWith(`${name} (fichier non gardé)`);
  }
}

/** A cell of a table holds one line of text: its blocks are put on it. */
function flattenCell(page: Document, cell: Element) {
  for (const block of all(
    cell,
    "p, li, div, h1, h2, h3, h4, blockquote, pre",
  )) {
    if (block.previousSibling) {
      block.before(page.createTextNode(" "));
    }
    unwrap(block);
  }
  for (const list of all(cell, "ul, ol, br")) {
    list.before(page.createTextNode(" "));
    unwrap(list);
  }
}

/** The properties of a page of a table, as a list: "**Statut** : En cours". */
function propertiesOf(page: Document): HTMLElement | null {
  const items = all(page, "table.properties tr").flatMap((row) => {
    const name = textOf(row.querySelector("th"));
    const value = row.querySelector("td");
    if (!(name && value && textOf(value))) {
      return [];
    }
    const values = all(value, ".selected-value");
    const line = make(page, "p", {}, make(page, "strong", {}, name), " : ");
    if (values.length > 1) {
      line.append(values.map(textOf).join(", "));
    } else {
      line.append(...value.childNodes);
    }
    return [make(page, "li", {}, line)];
  });
  return items.length > 0 ? make(page, "ul", {}, ...items) : null;
}

export async function convertPage(
  html: string,
  context: PageContext,
): Promise<ConvertedPage> {
  const page = new DOMParser().parseFromString(html, "text/html");
  const left: string[] = [];
  const body = page.querySelector<HTMLElement>(".page-body") ?? page.body;

  for (const gone of all(
    page,
    "script, style, nav, .katex-mathml, .property-icon",
  )) {
    gone.remove();
  }
  for (const token of all(page, ".notion-text-equation-token")) {
    token.replaceWith(formula(token));
  }
  // Tables of a database: their name, and their rows; not the file they
  // come from, nor what the export says of it.
  for (const base of all(body, "div.collection-content")) {
    const name = textOf(base.querySelector(".collection-title"));
    const table = base.querySelector("table");
    base.replaceWith(
      ...(name ? [make(page, "h2", {}, name)] : []),
      ...(table ? [table] : []),
    );
  }

  for (const link of all<HTMLAnchorElement>(page, "a")) {
    convertLink(page, link, context, left);
  }

  for (const item of all<HTMLLIElement>(body, "ul.to-do-list > li")) {
    const box = item.querySelector<HTMLInputElement>(":scope > input");
    item.dataset.checked = String(
      box?.classList.contains("checkbox-on") ?? false,
    );
    box?.remove();
  }
  for (const inner of all(body, "[class^='to-do-children'], .indented")) {
    unwrap(inner);
  }

  // What folds in Notion stays open: its line, then what it held.
  for (const details of all(body, "details")) {
    const summary = details.querySelector("summary");
    if (summary) {
      summary.replaceWith(make(page, "p", {}, ...summary.childNodes));
    }
    unwrap(details);
  }

  for (const callout of all(body, ".callout")) {
    const icon = textOf(callout.querySelector(".icon"));
    callout.querySelector(".icon")?.parentElement?.remove();
    const quote = make(page, "blockquote", {}, ...callout.childNodes);
    for (const inner of all(quote, ":scope > div")) {
      unwrap(inner);
    }
    if (icon) {
      const first = quote.querySelector("p, h1, h2, h3");
      (first === quote.firstElementChild &&
      !textOf(first?.previousElementSibling)
        ? (first ?? quote)
        : quote
      ).prepend(`${icon} `);
    }
    callout.replaceWith(quote);
  }

  for (const list of all(body, ".column-list")) {
    const columns = all(list, ":scope > .column");
    if (list.parentElement === body && columns.length > 1) {
      list.replaceWith(
        make(
          page,
          "div",
          { "data-columns": "" },
          ...columns.map((column) =>
            make(page, "div", { "data-column": "" }, ...column.childNodes),
          ),
        ),
      );
    } else {
      columns.forEach(unwrap);
      unwrap(list);
    }
  }

  for (const image of all<HTMLImageElement>(body, "img")) {
    const src = image.getAttribute("src") ?? "";
    const caption =
      textOf(image.closest("figure")?.querySelector("figcaption")) || image.alt;
    // As it is, on the web or in the page; else a file of the export. What
    // the note would refuse (an SVG can hold a script) is left out, and said.
    const found = isSafeSrc(src)
      ? src
      : /^[a-z][a-z0-9+.-]*:/i.test(src)
        ? null
        : await context.imageAt(src);
    if (found && isSafeSrc(found)) {
      image.replaceWith(make(page, "img", { alt: caption, src: found }));
    } else {
      const file = /^data:/i.test(src)
        ? ""
        : decoded(src.split("/").at(-1) ?? "");
      const name = caption || file || "image";
      left.push(name);
      image.replaceWith(`${name} (image non gardée)`);
    }
  }
  for (const figure of all(body, "figure")) {
    const mark = figure.querySelector<HTMLAnchorElement>("a.bookmark");
    if (mark) {
      const title = textOf(mark.querySelector(".bookmark-title"));
      mark.replaceChildren(title || mark.href);
    }
    figure.querySelector("figcaption")?.remove();
    figure.replaceWith(make(page, "p", {}, ...figure.childNodes));
  }

  // Colors stay in Notion, but for what is highlighted.
  for (const mark of all(body, "mark")) {
    if (!/_background/.test(mark.className)) {
      unwrap(mark);
    }
  }
  for (const cell of all(body, "td, th")) {
    flattenCell(page, cell);
  }
  // The title of the page is the first level: the others go down one.
  for (const heading of all(body, "h1, h2, h3, h4, h5")) {
    const level = Number(heading.tagName[1]) + 1;
    heading.replaceWith(make(page, `h${level}`, {}, ...heading.childNodes));
  }

  const icon = textOf(
    page.querySelector("header .icon[data-emoji], header span.icon"),
  );
  const name = textOf(page.querySelector(".page-title"));
  const head = page.createElement("div");
  if (name || icon) {
    head.append(make(page, "h1", {}, [icon, name].filter(Boolean).join(" ")));
  }
  const description = textOf(page.querySelector(".page-description"));
  if (description) {
    head.append(make(page, "p", {}, description));
  }
  const properties = propertiesOf(page);
  if (properties) {
    head.append(properties);
  }

  const read = SchemaParser.fromSchema(schema);
  const blocks = [
    ...(head.childNodes.length > 0 ? read.parse(head).children : []),
    ...(textOf(body) || body.querySelector("img")
      ? read.parse(body).children
      : []),
  ];
  const doc = nodes.doc.create(
    null,
    blocks.length > 0 ? blocks : nodes.paragraph.create(),
  );
  doc.check();
  return { left, markdown: trimMarkdown(serializeMarkdown(doc)) };
}

/**
 * A page that could not be converted, as its words alone, so that nothing of
 * it is missing, nor what it holds left without its place.
 */
export function plainPage(html: string): ConvertedPage {
  const page = new DOMParser().parseFromString(html, "text/html");
  for (const gone of all(page, "script, style")) {
    gone.remove();
  }
  const blocks = "h1, h2, h3, h4, p, li, td, th, pre, summary";
  const lines = all(page.querySelector(".page-body") ?? page.body, blocks)
    .filter((block) => !block.querySelector(blocks))
    .map(textOf)
    .filter(Boolean);
  const title = textOf(page.querySelector(".page-title"));
  const doc = nodes.doc.create(null, [
    nodes.heading.create({ level: 1 }, title ? schema.text(title) : null),
    ...lines.map((line) => nodes.paragraph.create(null, schema.text(line))),
  ]);
  return {
    left: ["sa mise en forme"],
    markdown: trimMarkdown(serializeMarkdown(doc)),
  };
}
