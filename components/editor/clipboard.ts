// What is copied from the text, and what is pasted in it: Markdown both ways.

import { type Node, Slice } from "prosemirror-model";
import { Plugin } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { inCode } from "@/lib/doc/code";
import { looksLikeMarkdown, parseMarkdown } from "@/lib/markdown/parser";
import { isSafeHref, schema } from "@/lib/markdown/schema";
import { fragmentToMarkdown } from "@/lib/markdown/serializer";
import { notePath, UNTITLED } from "@/lib/notes";
import { ownNote, WEB_ADDRESS } from "./links";
import type { NoteBook } from "./noteBook";

const { marks, nodes } = schema;

/**
 * Pasted Markdown as a slice: a paragraph at either end joins the text
 * around the cursor, any other block (a heading, a list, a table) stays a
 * block of its own.
 */
function pastedSlice(markdown: string): Slice {
  const { content } = parseMarkdown(markdown);
  const opens = (node: Node | null) => (node?.type === nodes.paragraph ? 1 : 0);
  return new Slice(
    content,
    opens(content.firstChild),
    opens(content.lastChild),
  );
}

/**
 * Whether the HTML of a paste is one block of preformatted text, as a code
 * editor copies its lines (or a page its code): read in a document that
 * runs and loads nothing.
 */
function isPreformatted(html: string): boolean {
  const { body } = new DOMParser().parseFromString(html, "text/html");
  const blocks = [...body.children];
  const block = blocks[0];
  return (
    blocks.length === 1 &&
    body.textContent?.trim() === block.textContent?.trim() &&
    (block.tagName === "PRE" ||
      /white-space:\s*pre/i.test(block.getAttribute("style") ?? ""))
  );
}

/**
 * A web address pasted over a selection links it, and alone comes in as a
 * link; the address of a note of this site, as a link to that note. From
 * another app, which puts both HTML and plain text on the clipboard, a block
 * of preformatted text (code) comes in as a block of code, its lines kept;
 * and plain text written in Markdown, the note's own language, is read as
 * Markdown rather than through the HTML that renders it, often in part (task
 * boxes, for one). What this editor copied keeps its own reading.
 */
function pasteSpecially(
  view: EditorView,
  event: ClipboardEvent,
  notes: NoteBook | undefined,
): boolean {
  const data = event.clipboardData;
  const { state } = view;
  const { $from, empty, from, to } = state.selection;
  if (!data || inCode(state)) {
    return false;
  }
  const text = data.getData("text/plain");
  const address = text.trim();
  if (WEB_ADDRESS.test(address) && isSafeHref(address)) {
    const id = notes && ownNote(address);
    const title = (id && notes.titleOf(id)) || "";
    if (id && empty) {
      view.dispatch(
        state.tr
          .replaceSelectionWith(nodes.note_link.create({ id, title }), false)
          .scrollIntoView(),
      );
      return true;
    }
    const link = marks.link.create(
      id ? { href: notePath(id), title: title || UNTITLED } : { href: address },
    );
    view.dispatch(
      empty
        ? state.tr
            .replaceSelectionWith(
              schema.text(address, link.addToSet($from.marks())),
              false,
            )
            .scrollIntoView()
        : state.tr.addMark(from, to, link),
    );
    return true;
  }
  const html = data.getData("text/html");
  if (!(html && text.trim()) || html.includes("data-pm-slice")) {
    return false;
  }
  if (text.includes("\n") && isPreformatted(html)) {
    const code = nodes.code_block.create(
      null,
      schema.text(text.replace(/\r\n?/g, "\n")),
    );
    view.dispatch(state.tr.replaceSelectionWith(code).scrollIntoView());
    return true;
  }
  if (looksLikeMarkdown(text)) {
    view.dispatch(
      state.tr.replaceSelection(pastedSlice(text)).scrollIntoView(),
    );
    return true;
  }
  return false;
}

/** The slice of the Markdown being pasted, between the two steps of a paste. */
let pastedMarkdown: Slice | null = null;

export const clipboard = (notes: NoteBook | undefined) =>
  new Plugin({
    props: {
      // Copied text arrives elsewhere as Markdown.
      clipboardTextSerializer: (slice) => fragmentToMarkdown(slice.content),
      // Pasted plain text is read as Markdown when it looks like it (never
      // with Shift, "paste as plain text"), else line by line.
      clipboardTextParser: (text, _context, plain) => {
        if (plain || !looksLikeMarkdown(text)) {
          return null;
        }
        pastedMarkdown = pastedSlice(text);
        return pastedMarkdown;
      },
      // ProseMirror opens any slice it did not copy itself as far as it can,
      // which would pour a pasted heading into the paragraph of the cursor:
      // the Markdown keeps the openings pastedSlice gave it.
      transformPasted: (slice) => {
        const own = pastedMarkdown;
        pastedMarkdown = null;
        return own ?? slice;
      },
      handlePaste: (view, event, _slice, plain) =>
        !plain && pasteSpecially(view, event, notes),
    },
  });
