// What the editor draws by itself, where a tag of the schema is not enough:
// the box of a task, an image, a link to another note.

import type { Node } from "prosemirror-model";
import type {
  EditorView,
  NodeView,
  ViewMutationRecord,
} from "prosemirror-view";
import { isSafeSrc } from "@/lib/markdown/schema";
import { notePath, splitIcon, UNTITLED } from "@/lib/notes";
import type { NoteBook } from "./noteBook";

const SVG = "http://www.w3.org/2000/svg";

/** One stroke on a grid of 24, as components/Icon.tsx draws them. */
function drawing(name: string, path: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", name);
  svg.setAttribute("viewBox", "0 0 24 24");
  const stroke = document.createElementNS(SVG, "path");
  stroke.setAttribute("d", path);
  stroke.setAttribute("pathLength", "1");
  svg.append(stroke);
  return svg;
}

/** A list item; a task one shows a box that checks it. */
class ListItemView implements NodeView {
  dom: HTMLLIElement;
  contentDOM: HTMLElement;
  private box: HTMLInputElement | null = null;
  private holder: HTMLElement | null = null;

  constructor(
    private node: Node,
    private readonly view: EditorView,
    private readonly getPos: () => number | undefined,
  ) {
    this.dom = document.createElement("li");
    if (node.attrs.checked === null) {
      this.contentDOM = this.dom;
      return;
    }
    this.dom.dataset.checked = String(node.attrs.checked);
    const holder = document.createElement("span");
    holder.contentEditable = "false";
    holder.className = "task-box";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = node.attrs.checked;
    box.setAttribute("aria-label", "Fait");
    box.addEventListener("change", () => this.toggle());
    // Checking a task leaves the focus, and the cursor, in the text (on a
    // phone, the keyboard stays). A click beside the box, on the room
    // around it, checks it too: passed on, rather than by a <label>, which
    // would give the box the focus.
    holder.addEventListener("mousedown", (event) => event.preventDefault());
    holder.addEventListener("click", (event) => {
      if (event.target !== box) {
        box.click();
      }
    });
    // Done: a broad tick of blue felt, drawn by hand from the middle of the
    // box, a little out of it at the top.
    const tick = drawing(
      "task-tick",
      "M5 11.8Q7.5 14.3 9.9 17.4Q14.8 8.6 23.6 2.6",
    );
    holder.append(box, tick);
    this.contentDOM = document.createElement("div");
    this.contentDOM.className = "task-text";
    this.dom.append(holder, this.contentDOM);
    this.box = box;
    this.holder = holder;
  }

  private toggle() {
    const pos = this.getPos();
    if (pos === undefined || !this.box) {
      return;
    }
    if (!this.view.editable) {
      this.box.checked = this.node.attrs.checked;
      return;
    }
    this.view.dispatch(
      this.view.state.tr.setNodeMarkup(pos, undefined, {
        ...this.node.attrs,
        checked: this.box.checked,
      }),
    );
    // Ticked by hand: the stroke is drawn (Editor.module.scss).
    if (this.box.checked) {
      this.dom.dataset.ticking = "";
      setTimeout(() => delete this.dom.dataset.ticking, 600);
    }
  }

  update(node: Node) {
    if (
      node.type !== this.node.type ||
      (node.attrs.checked === null) !== (this.node.attrs.checked === null)
    ) {
      return false;
    }
    this.node = node;
    if (this.box) {
      this.box.checked = node.attrs.checked;
      this.dom.dataset.checked = String(node.attrs.checked);
    }
    return true;
  }

  stopEvent(event: Event) {
    return (
      this.holder !== null &&
      event.target instanceof globalThis.Node &&
      this.holder.contains(event.target)
    );
  }

  ignoreMutation(mutation: ViewMutationRecord) {
    return (
      this.holder !== null &&
      (this.holder.contains(mutation.target) ||
        (mutation.type === "attributes" && mutation.target === this.dom))
    );
  }
}

/**
 * An image embedded in the note shows; one hosted elsewhere is not loaded,
 * as a mail client does: loading it would tell its host when, and from
 * where, the note is read. It shows as a label that opens it in a new tab,
 * without saying where it was linked from. (The Content-Security-Policy of
 * next.config.ts blocks remote images anyway.)
 */
class ImageView implements NodeView {
  dom: HTMLElement;

  constructor(node: Node) {
    const src = String(node.attrs.src);
    const alt = (node.attrs.alt as string | null) ?? "";
    if (/^data:image\//i.test(src) && isSafeSrc(src)) {
      const image = document.createElement("img");
      image.src = src;
      image.alt = alt;
      if (node.attrs.title) {
        image.title = node.attrs.title;
      }
      this.dom = image;
      return;
    }
    const label = document.createElement("span");
    label.className = "remote-image";
    label.contentEditable = "false";
    label.setAttribute("role", "link");
    label.tabIndex = -1;
    let host = "";
    try {
      host = new URL(src).host;
    } catch {
      // Not an address: shown as it is.
    }
    label.textContent = `Image : ${alt || host || src}`;
    label.title = `Image non chargée, hébergée sur ${host || "un autre site"}. Clic pour l'ouvrir dans un nouvel onglet.`;
    if (isSafeSrc(src) && !src.startsWith("data:")) {
      label.addEventListener("click", () =>
        window.open(src, "_blank", "noopener,noreferrer"),
      );
    }
    this.dom = label;
  }

  stopEvent(event: Event) {
    return event.type === "click";
  }

  ignoreMutation() {
    return true;
  }
}

/**
 * A link to another note: its icon, or an arrow, then its title as it is
 * now. To a note that is not there (in the trash, or not written yet), it is
 * dotted, as what does not exist is on ondes.dev.
 */
class NoteLinkView implements NodeView {
  dom = document.createElement("a");
  private readonly leave?: () => void;
  /** What it shows: drawn again only when that changes, not at each save. */
  private shown = "";

  constructor(
    private node: Node,
    private readonly notes?: NoteBook,
  ) {
    this.dom.className = "note-link";
    this.dom.contentEditable = "false";
    this.dom.draggable = false;
    this.show();
    this.leave = notes?.subscribe(() => this.show());
  }

  private show() {
    const { id, title } = this.node.attrs;
    const now = this.notes?.titleOf(id);
    const shown = [id, now === null, now || title].join("\n");
    if (shown === this.shown) {
      return;
    }
    this.shown = shown;
    const { icon, name } = splitIcon(now || title || UNTITLED);
    this.dom.dataset.noteLink = id;
    this.dom.href = notePath(id);
    this.dom.toggleAttribute("data-gone", now === null);
    const words = document.createElement("span");
    words.className = "note-link-title";
    words.textContent = name || UNTITLED;
    if (icon) {
      const emoji = document.createElement("span");
      emoji.className = "note-link-icon";
      emoji.textContent = icon;
      this.dom.replaceChildren(emoji, words);
    } else {
      this.dom.replaceChildren(
        drawing("note-link-arrow", "M4.5 12h14M13 6l6 6-6 6"),
        words,
      );
    }
  }

  update(node: Node) {
    if (node.type !== this.node.type) {
      return false;
    }
    this.node = node;
    this.show();
    return true;
  }

  destroy() {
    this.leave?.();
  }

  ignoreMutation() {
    return true;
  }
}

export const nodeViewsFor = (notes?: NoteBook) => ({
  image: (node: Node) => new ImageView(node),
  list_item: (node: Node, view: EditorView, getPos: () => number | undefined) =>
    new ListItemView(node, view, getPos),
  note_link: (node: Node) => new NoteLinkView(node, notes),
});
