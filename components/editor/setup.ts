// The editor's behaviour, on top of ProseMirror: Markdown shortcuts as one
// types, keys, Markdown on the clipboard both ways, task boxes, and a
// paragraph always reachable after a table or a block of code.

import {
  baseKeymap,
  chainCommands,
  exitCode,
  joinTextblockBackward,
  setBlockType,
  toggleMark,
} from "prosemirror-commands";
import { gapCursor } from "prosemirror-gapcursor";
import { history, redo, undo } from "prosemirror-history";
import {
  InputRule,
  inputRules,
  textblockTypeInputRule,
  undoInputRule,
  wrappingInputRule,
} from "prosemirror-inputrules";
import { keymap } from "prosemirror-keymap";
import {
  type MarkType,
  type Node,
  type NodeType,
  type ResolvedPos,
  Slice,
} from "prosemirror-model";
import {
  liftListItem,
  sinkListItem,
  splitListItem,
  wrapInList,
} from "prosemirror-schema-list";
import {
  type Command,
  EditorState,
  Plugin,
  PluginKey,
  TextSelection,
  type Transaction,
} from "prosemirror-state";
import {
  addRowAfter,
  goToNextCell,
  isInTable,
  tableEditing,
} from "prosemirror-tables";
import { canJoin, findWrapping } from "prosemirror-transform";
import {
  Decoration,
  DecorationSet,
  type EditorView,
  type NodeView,
  type ViewMutationRecord,
} from "prosemirror-view";
import { type BlockKind, slashQueryAt } from "@/lib/blocks";
import { emojiQueryAt } from "@/lib/emoji";
import { looksLikeMarkdown, parseMarkdown } from "@/lib/markdown/parser";
import { isSafeHref, isSafeSrc, schema } from "@/lib/markdown/schema";
import { fragmentToMarkdown } from "@/lib/markdown/serializer";
import { iconSpan } from "@/lib/notes";

const { marks, nodes } = schema;

// ---------------------------------------------------------------------------
// Documents

/** Blocks the cursor cannot leave by typing: a paragraph follows them at the end. */
const NEEDS_PARAGRAPH_AFTER = new Set([
  "table",
  "code_block",
  "horizontal_rule",
]);

/** A note's Markdown as the editor's document. */
export function documentOf(markdown: string): Node {
  const doc = parseMarkdown(markdown);
  const last = doc.lastChild;
  return last && NEEDS_PARAGRAPH_AFTER.has(last.type.name)
    ? doc.copy(doc.content.addToEnd(nodes.paragraph.create()))
    : doc;
}

/** Transactions that bring the server's text, not something typed. */
export const REMOTE = "remote";

// ---------------------------------------------------------------------------
// Markdown as one types

/**
 * Text between Markdown delimiters, marked once the closing one is typed:
 * `**bold**`, `_em_`, `` `code` ``… The pattern names the whole delimited
 * text `full` and what it marks `text`.
 */
function markRule(
  pattern: RegExp,
  type: MarkType,
  attrs?: (groups: Record<string, string>) => Record<string, unknown> | null,
) {
  return new InputRule(pattern, (state, match, start, end) => {
    const { full, text } = match.groups ?? {};
    if (!(full && text)) {
      return null;
    }
    const from = start + match[0].length - full.length;
    if (type !== marks.code && state.doc.rangeHasMark(from, end, marks.code)) {
      return null;
    }
    const markAttrs = attrs ? attrs(match.groups ?? {}) : null;
    if (attrs && !markAttrs) {
      return null;
    }
    const marked = type
      .create(markAttrs ?? undefined)
      .addToSet(state.doc.resolve(from).marks());
    return state.tr
      .replaceWith(from, end, schema.text(text, marked))
      .removeStoredMark(type);
  });
}

/** `[ ] ` or `[x] ` at the start of a line: a task, in a list or a new one. */
const taskRule = new InputRule(
  /^\[([ xX]?)\]\s$/,
  (state, match, start, end) => {
    const checked = match[1].toLowerCase() === "x";
    const $start = state.doc.resolve(start);
    const tr = state.tr.delete(start, end);
    if (
      $start.depth >= 2 &&
      $start.node(-1).type === nodes.list_item &&
      $start.index(-1) === 0
    ) {
      return tr.setNodeMarkup($start.before(-1), undefined, { checked });
    }
    const range = tr.doc.resolve(start).blockRange();
    const wrapping = range && findWrapping(range, nodes.bullet_list);
    if (!(range && wrapping)) {
      return null;
    }
    tr.wrap(range, wrapping);
    tr.setNodeMarkup(range.start + 1, undefined, { checked });
    // Into the list just above, as "- " does: one list, not one a line.
    if (
      tr.doc.resolve(range.start).nodeBefore?.type === nodes.bullet_list &&
      canJoin(tr.doc, range.start)
    ) {
      tr.join(range.start);
    }
    return tr;
  },
);

/**
 * `# ` to `###### ` at the start of a line: a heading. In a list, the line
 * leaves it first, as a list item opens with a paragraph.
 */
const headingRule = new InputRule(
  /^(#{1,6})\s$/,
  (state, match, start, end) => {
    const tr = state.tr.delete(start, end);
    const at = liftOutOfLists(tr, start);
    if (at === null) {
      return null;
    }
    const $at = tr.doc.resolve(at);
    if (
      !$at
        .node(-1)
        .canReplaceWith($at.index(-1), $at.indexAfter(-1), nodes.heading)
    ) {
      return null;
    }
    return tr.setBlockType(at, at, nodes.heading, {
      level: match[1].length,
    });
  },
);

/** `---` alone on a line: a rule, and a paragraph after it. */
const ruleRule = new InputRule(
  /^(?:---|___|\*\*\*)$/,
  (state, _match, start) => {
    const $start = state.doc.resolve(start);
    const container = $start.node(-1).type;
    if (
      $start.parent.type !== nodes.paragraph ||
      $start.parent.content.size !== 2 ||
      !(container === nodes.doc || container === nodes.blockquote)
    ) {
      return null;
    }
    const from = $start.before();
    const tr = state.tr.replaceWith(from, $start.after(), [
      nodes.horizontal_rule.create(),
      nodes.paragraph.create(),
    ]);
    return tr.setSelection(TextSelection.create(tr.doc, from + 2));
  },
);

const markdownShortcuts = inputRules({
  rules: [
    wrappingInputRule(/^\s*>\s$/, nodes.blockquote),
    wrappingInputRule(
      /^(\d+)[.)]\s$/,
      nodes.ordered_list,
      (match) => ({ order: Number(match[1]) }),
      (match, node) => node.childCount + node.attrs.order === Number(match[1]),
    ),
    wrappingInputRule(/^\s*([-+*])\s$/, nodes.bullet_list),
    taskRule,
    headingRule,
    textblockTypeInputRule(/^```([\w+#-]*)\s$/, nodes.code_block, (match) => ({
      params: match[1],
    })),
    ruleRule,
    markRule(/(?:^|[^`])(?<full>`(?<text>[^`]+)`)$/, marks.code),
    markRule(
      /(?:^|[^*])(?<full>\*\*(?<text>[^*\s](?:[^*]*[^*\s])?)\*\*)$/,
      marks.strong,
    ),
    markRule(
      /(?:^|[^_\p{L}\p{N}])(?<full>__(?<text>[^_\s](?:[^_]*[^_\s])?)__)$/u,
      marks.strong,
    ),
    markRule(
      /(?:^|[^*])(?<full>\*(?<text>[^*\s](?:[^*]*[^*\s])?)\*)$/,
      marks.em,
    ),
    markRule(
      /(?:^|[^_\p{L}\p{N}])(?<full>_(?<text>[^_\s](?:[^_]*[^_\s])?)_)$/u,
      marks.em,
    ),
    markRule(
      /(?:^|[^~])(?<full>~~(?<text>[^~\s](?:[^~]*[^~\s])?)~~)$/,
      marks.strike,
    ),
    markRule(
      /(?:^|[^=])(?<full>==(?<text>[^=\s](?:[^=]*[^=\s])?)==)$/,
      marks.highlight,
    ),
    markRule(
      /(?<full>\[(?<text>[^\]]+)\]\((?<href>[^)\s]+)\))$/,
      marks.link,
      ({ href }) => (isSafeHref(href) ? { href } : null),
    ),
  ],
});

/**
 * A delimiter typed over a selection marks it, as it would around the
 * words in Markdown, rather than replacing it: `*` or `_` italic, a second
 * one bold, a third both; `~` struck; `=` highlighted; `` ` `` code.
 * Pasted text gets its
 * Markdown this way, without retyping it.
 */
const markSelection = new Plugin({
  props: {
    handleTextInput(view, from, to, text) {
      const { state } = view;
      const { $from, $to, empty } = state.selection;
      if (
        empty ||
        !$from.sameParent($to) ||
        !$from.parent.isTextblock ||
        $from.parent.type.spec.code
      ) {
        return false;
      }
      const has = (type: MarkType) => state.doc.rangeHasMark(from, to, type);
      const tr = state.tr;
      if (text === "*" || text === "_") {
        if (has(marks.em) && !has(marks.strong)) {
          tr.removeMark(from, to, marks.em).addMark(
            from,
            to,
            marks.strong.create(),
          );
        } else if (!has(marks.em)) {
          tr.addMark(from, to, marks.em.create());
        }
      } else if (text === "~") {
        tr.addMark(from, to, marks.strike.create());
      } else if (text === "=") {
        tr.addMark(from, to, marks.highlight.create());
      } else if (text === "`") {
        tr.addMark(from, to, marks.code.create());
      } else {
        return false;
      }
      view.dispatch(tr);
      return true;
    },
  },
});

// ---------------------------------------------------------------------------
// Keys

const listItemAround = ($pos: ResolvedPos): Node | null => {
  for (let depth = $pos.depth; depth > 0; depth--) {
    if ($pos.node(depth).type === nodes.list_item) {
      return $pos.node(depth);
    }
  }
  return null;
};

/** Enter in a list: a new item, a task again after a task. */
const splitItem: Command = (state, dispatch) => {
  const item = listItemAround(state.selection.$from);
  const attrs =
    item && item.attrs.checked !== null ? { checked: false } : undefined;
  return splitListItem(nodes.list_item, attrs)(state, dispatch);
};

/** Enter after "```js" alone on a line: a block of code. */
const fenceOnEnter: Command = (state, dispatch) => {
  const { $head, empty } = state.selection;
  if (!empty || $head.parent.type !== nodes.paragraph) {
    return false;
  }
  const fence = /^```([\w+#-]*)$/.exec($head.parent.textContent);
  if (!fence || $head.parentOffset !== $head.parent.content.size) {
    return false;
  }
  if (dispatch) {
    const start = $head.start();
    const tr = state.tr
      .delete(start, $head.end())
      .setBlockType(start, start, nodes.code_block, { params: fence[1] });
    dispatch(tr.scrollIntoView());
  }
  return true;
};

/** A third Enter at the end of a block of code leaves it. */
const leaveCodeOnBlankLines: Command = (state, dispatch) => {
  const { $head, empty } = state.selection;
  if (
    !empty ||
    !$head.parent.type.spec.code ||
    $head.parentOffset !== $head.parent.content.size ||
    !$head.parent.textContent.endsWith("\n\n")
  ) {
    return false;
  }
  if (dispatch) {
    const tr = state.tr.delete($head.pos - 2, $head.pos);
    const after = tr.mapping.map($head.after());
    tr.insert(after, nodes.paragraph.create());
    dispatch(
      tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView(),
    );
  }
  return true;
};

/** Backspace at the start of a heading, or of an empty block of code: back to text. */
const resetBlockAtStart: Command = (state, dispatch) => {
  const { $head, empty } = state.selection;
  const { parent } = $head;
  if (
    !empty ||
    $head.parentOffset !== 0 ||
    !(
      parent.type === nodes.heading ||
      (parent.type === nodes.code_block && parent.content.size === 0)
    )
  ) {
    return false;
  }
  return setBlockType(nodes.paragraph)(state, dispatch);
};

/** Backspace at the start of a list item: out of the list, before any joining. */
const liftItemAtStart: Command = (state, dispatch) => {
  const { $head, empty } = state.selection;
  if (
    !empty ||
    $head.parentOffset !== 0 ||
    $head.depth < 2 ||
    $head.node(-1).type !== nodes.list_item ||
    $head.index(-1) !== 0
  ) {
    return false;
  }
  return liftListItem(nodes.list_item)(state, dispatch);
};

const isList = (node: Node | null): boolean =>
  node?.type === nodes.bullet_list || node?.type === nodes.ordered_list;

/**
 * Backspace at the start of a paragraph just after a list: the line joins
 * the list's last line, as in any text. ProseMirror would put it back in the
 * list as a new item, which the next Backspace takes out again: an emptied
 * item could never go.
 */
const joinListAbove: Command = (state, dispatch, view) => {
  const { $head, empty } = state.selection;
  if (
    !empty ||
    $head.parent.type !== nodes.paragraph ||
    $head.parentOffset !== 0
  ) {
    return false;
  }
  const index = $head.index(-1);
  if (!(index > 0 && isList($head.node(-1).child(index - 1)))) {
    return false;
  }
  const lineEnd = $head.after();
  return joinTextblockBackward(
    state,
    dispatch &&
      ((tr) => {
        // A list the line had split is one again.
        const at = tr.mapping.map(lineEnd);
        const { nodeBefore, nodeAfter } = tr.doc.resolve(at);
        if (
          isList(nodeBefore) &&
          nodeAfter?.type === nodeBefore?.type &&
          canJoin(tr.doc, at)
        ) {
          tr.join(at);
        }
        dispatch(tr);
      }),
    view,
  );
};

/** A task's box, checked or not; outside a task, nothing. */
const toggleTask: Command = (state, dispatch) => {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type === nodes.list_item && node.attrs.checked !== null) {
      dispatch?.(
        state.tr.setNodeMarkup($from.before(depth), undefined, {
          checked: !node.attrs.checked,
        }),
      );
      return true;
    }
  }
  return false;
};

/** Makes the item a task, or a task an item; a paragraph becomes a task list. */
const taskList: Command = (state, dispatch) => {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type === nodes.list_item) {
      dispatch?.(
        state.tr.setNodeMarkup($from.before(depth), undefined, {
          checked: node.attrs.checked === null ? false : null,
        }),
      );
      return true;
    }
  }
  const range = $from.blockRange();
  const wrapping = range && findWrapping(range, nodes.bullet_list);
  if (!(range && wrapping)) {
    return false;
  }
  if (dispatch) {
    const tr = state.tr.wrap(range, wrapping);
    dispatch(tr.setNodeMarkup(range.start + 1, undefined, { checked: false }));
  }
  return true;
};

/** Tab in a table: the next cell, or a new row after the last one. */
const nextCell: Command = (state, dispatch, view) => {
  if (!isInTable(state)) {
    return false;
  }
  if (goToNextCell(1)(state, dispatch)) {
    return true;
  }
  if (dispatch && view) {
    addRowAfter(state, dispatch);
    goToNextCell(1)(view.state, dispatch);
  }
  return true;
};

const inCode = (state: EditorState) =>
  state.selection.$from.parent.type.spec.code === true;

/** Tab in code: two spaces, rather than leaving the editor. */
const indentCode: Command = (state, dispatch) => {
  if (!inCode(state)) {
    return false;
  }
  dispatch?.(state.tr.insertText("  ").scrollIntoView());
  return true;
};

/** Shift-Tab in code: up to two spaces fewer at the start of the line. */
const outdentCode: Command = (state, dispatch) => {
  if (!inCode(state)) {
    return false;
  }
  const { $from } = state.selection;
  const text = $from.parent.textContent;
  const lineStart = text.lastIndexOf("\n", $from.parentOffset - 1) + 1;
  const spaces = /^ {1,2}/.exec(text.slice(lineStart))?.[0].length ?? 0;
  if (spaces && dispatch) {
    const at = $from.start() + lineStart;
    dispatch(state.tr.delete(at, at + spaces));
  }
  return true;
};

const insertHardBreak: Command = (state, dispatch) => {
  dispatch?.(
    state.tr.replaceSelectionWith(nodes.hard_break.create()).scrollIntoView(),
  );
  return true;
};

const isApple =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad|iPod/.test(navigator.platform);

/** The keys of the editor (README.md lists them). */
function keys(onLink: () => void): Record<string, Command> {
  const bindings: Record<string, Command> = {
    "Mod-z": undo,
    "Shift-Mod-z": redo,
    Backspace: chainCommands(
      undoInputRule,
      resetBlockAtStart,
      liftItemAtStart,
      joinListAbove,
    ),
    "Mod-b": toggleMark(marks.strong),
    "Mod-i": toggleMark(marks.em),
    "Mod-e": toggleMark(marks.code),
    "Shift-Mod-x": toggleMark(marks.strike),
    "Shift-Mod-s": toggleMark(marks.strike),
    "Shift-Mod-h": toggleMark(marks.highlight),
    // A link for the selection, or the link under the cursor; otherwise
    // the key is left to the page (the search, in the private notes).
    "Mod-k": (state, dispatch) => {
      const { $from, empty } = state.selection;
      if (empty && !marks.link.isInSet($from.marks())) {
        return false;
      }
      if (dispatch) {
        onLink();
      }
      return true;
    },
    Enter: chainCommands(fenceOnEnter, leaveCodeOnBlankLines, splitItem),
    "Shift-Enter": chainCommands(exitCode, insertHardBreak),
    "Mod-Enter": chainCommands(toggleTask, exitCode),
    Tab: chainCommands(nextCell, sinkListItem(nodes.list_item), indentCode),
    "Shift-Tab": chainCommands(
      goToNextCell(-1),
      liftListItem(nodes.list_item),
      outdentCode,
    ),
    "Mod-Alt-0": setBlockType(nodes.paragraph),
    "Mod-Alt-1": setBlockType(nodes.heading, { level: 1 }),
    "Mod-Alt-2": setBlockType(nodes.heading, { level: 2 }),
    "Mod-Alt-3": setBlockType(nodes.heading, { level: 3 }),
    "Mod-Alt-c": setBlockType(nodes.code_block),
    "Shift-Mod-7": wrapInList(nodes.ordered_list),
    "Shift-Mod-8": wrapInList(nodes.bullet_list),
    "Shift-Mod-9": taskList,
  };
  if (!isApple) {
    bindings["Mod-y"] = redo;
  }
  return bindings;
}

// ---------------------------------------------------------------------------
// Clipboard and clicks

const WEB_ADDRESS = /^(https?:\/\/|mailto:)\S+$/i;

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
 * link. From another app, which puts both HTML and plain text on the
 * clipboard, a block of preformatted text (code) comes in as a block of
 * code, its lines kept; and plain text written in Markdown, the note's own
 * language, is read as Markdown rather than through the HTML that renders
 * it, often in part (task boxes, for one). What this editor copied keeps its
 * own reading.
 */
function pasteSpecially(view: EditorView, event: ClipboardEvent): boolean {
  const data = event.clipboardData;
  const { state } = view;
  const { $from, empty, from, to } = state.selection;
  if (!data || inCode(state)) {
    return false;
  }
  const text = data.getData("text/plain");
  const address = text.trim();
  if (WEB_ADDRESS.test(address) && isSafeHref(address)) {
    const link = marks.link.create({ href: address });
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

/** The link under a position, if it may be followed. */
function linkAt(view: EditorView, pos: number): string | null {
  const $pos = view.state.doc.resolve(pos);
  const mark =
    marks.link.isInSet($pos.marks()) ??
    marks.link.isInSet($pos.nodeAfter?.marks ?? []);
  const href = mark?.attrs.href as string | undefined;
  return href && isSafeHref(href) ? href : null;
}

/** The slice of the Markdown being pasted, between the two steps of a paste. */
let pastedMarkdown: Slice | null = null;

const clipboardAndClicks = new Plugin({
  props: {
    // Copied text arrives elsewhere as Markdown.
    clipboardTextSerializer: (slice) => fragmentToMarkdown(slice.content),
    // Pasted plain text is read as Markdown when it looks like it (never
    // with Shift, "paste as plain text"), else line by line.
    clipboardTextParser: (text, _context, plain) => {
      if (plain || !looksLikeMarkdown(text)) {
        return null as unknown as Slice;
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
    handlePaste: (view, event) => pasteSpecially(view, event),
    // Cmd-click (Ctrl-click) follows a link, in a new tab.
    handleClick: (view, pos, event) => {
      if (!(event.metaKey || event.ctrlKey)) {
        return false;
      }
      const href = linkAt(view, pos);
      if (!href) {
        return false;
      }
      window.open(href, "_blank", "noopener,noreferrer");
      return true;
    },
  },
});

// ---------------------------------------------------------------------------
// Task boxes, placeholder, the paragraph at the end

const SVG = "http://www.w3.org/2000/svg";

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
    const tick = document.createElementNS(SVG, "svg");
    tick.setAttribute("aria-hidden", "true");
    tick.setAttribute("class", "task-tick");
    tick.setAttribute("viewBox", "0 0 24 24");
    const stroke = document.createElementNS(SVG, "path");
    stroke.setAttribute("d", "M5 11.8Q7.5 14.3 9.9 17.4Q14.8 8.6 23.6 2.6");
    stroke.setAttribute("pathLength", "1");
    tick.append(stroke);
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

export const nodeViews = {
  image: (node: Node) => new ImageView(node),
  list_item: (node: Node, view: EditorView, getPos: () => number | undefined) =>
    new ListItemView(node, view, getPos),
};

/** The hint shown in an empty note. */
function placeholder(text: string) {
  return new Plugin({
    props: {
      decorations(state) {
        const { doc } = state;
        const first = doc.firstChild;
        if (
          doc.childCount !== 1 ||
          !first?.isTextblock ||
          first.content.size > 0
        ) {
          return null;
        }
        return DecorationSet.create(doc, [
          Decoration.node(0, first.nodeSize, {
            class: "placeholder",
            "data-placeholder": text,
          }),
        ]);
      },
    },
  });
}

/** The note's first line, as a place for an icon. */
export interface TitleIcon {
  /** The emoji opening it, if any. */
  icon: string | null;
  /** Where its text starts. */
  from: number;
  /** Where its icon ends, the spaces after it included (`from` without one). */
  to: number;
}

/**
 * The first line of the note, when a paragraph or a heading (a list or a
 * block of code takes no icon), and the emoji opening it.
 */
export function titleIconOf(doc: Node): TitleIcon | null {
  const first = doc.firstChild;
  if (first?.type !== nodes.paragraph && first?.type !== nodes.heading) {
    return null;
  }
  const text = first.firstChild;
  const span = text?.isText ? iconSpan(text.text ?? "") : null;
  return { from: 1, icon: span?.icon ?? null, to: 1 + (span?.length ?? 0) };
}

/**
 * An emoji opening the note's first line is the note's icon: the sidebar
 * shows it beside the name; here it stays where it is, beside the title,
 * and a click on it changes it (Editor.tsx). It stays text: the Markdown,
 * the cursor and undo see nothing else.
 */
const titleIcon = new Plugin({
  props: {
    decorations(state) {
      const title = titleIconOf(state.doc);
      return title?.icon
        ? DecorationSet.create(state.doc, [
            Decoration.inline(title.from, title.from + title.icon.length, {
              class: "note-icon",
            }),
          ])
        : null;
    },
  },
});

// ---------------------------------------------------------------------------
// Lists that answer what is typed: emojis after ":", blocks after "/"

/** The word typed after a colon or a slash, which a list answers. */
export interface Suggestion {
  /** The position of the colon or the slash. */
  from: number;
  query: string;
  to: number;
}

/** The colon or slash whose list was closed with Escape, if any. */
const suggestionClosed = new PluginKey<number | null>("suggestionClosed");

const closedSuggestion = new Plugin<number | null>({
  key: suggestionClosed,
  state: {
    init: () => null,
    apply(tr, closed) {
      const meta: number | null | undefined = tr.getMeta(suggestionClosed);
      if (meta !== undefined) {
        return meta;
      }
      if (closed === null) {
        return null;
      }
      const moved = tr.mapping.mapResult(closed);
      return moved.deleted ? null : moved.pos;
    },
  },
});

/** The line up to the cursor, outside code: where a list may answer. */
function lineBefore(state: EditorState): string | null {
  const { $from, empty } = state.selection;
  if (
    !(empty && $from.parent.isTextblock) ||
    $from.parent.type.spec.code ||
    marks.code.isInSet($from.marks())
  ) {
    return null;
  }
  return $from.parent.textBetween(
    Math.max(0, $from.parentOffset - 40),
    $from.parentOffset,
    undefined,
    "\ufffc",
  );
}

/** A suggestion from the cursor back over `length`, unless closed there. */
function suggestion(
  state: EditorState,
  length: number,
  query: string,
): Suggestion | null {
  const to = state.selection.from;
  const from = to - length;
  return suggestionClosed.getState(state) === from ? null : { from, query, to };
}

/** The ":word" before the cursor, which the list of emojis answers. */
export function emojiQuery(state: EditorState): Suggestion | null {
  const line = lineBefore(state);
  const typed = line === null ? null : emojiQueryAt(line);
  return typed ? suggestion(state, typed.length, typed.slice(1)) : null;
}

/** The "/word" before the cursor, which the list of blocks answers. */
export function slashQuery(state: EditorState): Suggestion | null {
  if (state.selection.$from.parent.type.spec.tableRole) {
    return null;
  }
  const line = lineBefore(state);
  const typed = line === null ? null : slashQueryAt(line);
  return typed === null ? null : suggestion(state, typed.length + 1, typed);
}

/** Closes the list of the colon or slash at `from` (Escape), until another. */
export const closeSuggestion = (state: EditorState, from: number) =>
  state.tr.setMeta(suggestionClosed, from);

export const sameSuggestion = (a: Suggestion | null, b: Suggestion | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.from === b.from &&
    a.to === b.to &&
    a.query === b.query);

/**
 * The line at `pos` taken out of the lists around it, when it opens a list
 * item (an item opens with a paragraph, not a heading or code); where it is
 * then, or null if it cannot leave.
 */
function liftOutOfLists(tr: Transaction, pos: number): number | null {
  const steps = tr.steps.length;
  const at = () => tr.mapping.slice(steps).map(pos);
  for (let depth = 0; depth < 8; depth++) {
    const $at = tr.doc.resolve(at());
    if (
      !(
        $at.depth >= 2 &&
        $at.node(-1).type === nodes.list_item &&
        $at.index(-1) === 0
      )
    ) {
      return at();
    }
    const inner = EditorState.create({
      doc: tr.doc,
      selection: TextSelection.create(tr.doc, $at.pos),
    });
    const lifted = liftListItem(nodes.list_item)(inner, (lift) => {
      for (const step of lift.steps) {
        tr.step(step);
      }
    });
    if (!lifted) {
      return null;
    }
  }
  return null;
}

/** The line at `pos` made a paragraph, then a list of `type`, joined above. */
function intoList(
  tr: Transaction,
  pos: number,
  type: NodeType,
  checked: boolean | null,
): boolean {
  const $at = tr.doc.resolve(pos);
  const itemDepth = $at.depth - 1;
  // Already in a list: its type, and the item's box, change.
  if (
    itemDepth >= 1 &&
    $at.node(itemDepth).type === nodes.list_item &&
    $at.index(itemDepth) === 0
  ) {
    const list = $at.node(itemDepth - 1);
    if (list.type !== type) {
      tr.setNodeMarkup($at.before(itemDepth - 1), type, {
        tight: list.attrs.tight,
      });
    }
    tr.setNodeMarkup($at.before(itemDepth), undefined, { checked });
    return true;
  }
  if ($at.parent.type !== nodes.paragraph) {
    tr.setBlockType(pos, pos, nodes.paragraph);
  }
  const range = tr.doc.resolve(pos).blockRange();
  const wrapping = range && findWrapping(range, type);
  if (!(range && wrapping)) {
    return false;
  }
  tr.wrap(range, wrapping);
  tr.setNodeMarkup(range.start + 1, undefined, { checked });
  if (
    tr.doc.resolve(range.start).nodeBefore?.type === type &&
    canJoin(tr.doc, range.start)
  ) {
    tr.join(range.start);
  }
  return true;
}

/**
 * Puts a block in place of the line at `pos`, empty, or after it, and the
 * cursor in what follows it: a rule, a table.
 */
function putBlock(tr: Transaction, pos: number, block: Node, inside: number) {
  const $at = tr.doc.resolve(pos);
  const empty = $at.parent.content.size === 0;
  const at = empty ? $at.before() : $at.after();
  const after = nodes.paragraph.create();
  tr.replaceWith(at, empty ? $at.after() : at, [block, after]);
  tr.setSelection(
    TextSelection.create(
      tr.doc,
      inside >= 0 ? at + inside : at + block.nodeSize + 1,
    ),
  );
}

/**
 * The block chosen after "/": the "/word" goes, and the line becomes the
 * block (or, for a rule or a table, gets it after it). Null when the line
 * cannot.
 */
export function chooseBlock(
  state: EditorState,
  kind: BlockKind,
  from: number,
  to: number,
): Transaction | null {
  const tr = state.tr.delete(from, to);
  if (!tr.doc.resolve(from).parent.isTextblock) {
    return null;
  }
  const heading = { h1: 1, h2: 2, h3: 3 }[kind as "h1" | "h2" | "h3"];
  switch (kind) {
    case "paragraph":
    case "h1":
    case "h2":
    case "h3":
    case "code": {
      const at = liftOutOfLists(tr, from);
      if (at === null) {
        return null;
      }
      const type =
        kind === "paragraph"
          ? nodes.paragraph
          : kind === "code"
            ? nodes.code_block
            : nodes.heading;
      tr.setBlockType(at, at, type, heading ? { level: heading } : {});
      break;
    }
    case "bullet":
      if (!intoList(tr, from, nodes.bullet_list, null)) {
        return null;
      }
      break;
    case "ordered":
      if (!intoList(tr, from, nodes.ordered_list, null)) {
        return null;
      }
      break;
    case "task":
      if (!intoList(tr, from, nodes.bullet_list, false)) {
        return null;
      }
      break;
    case "quote": {
      const range = tr.doc.resolve(from).blockRange();
      const wrapping = range && findWrapping(range, nodes.blockquote);
      if (!(range && wrapping)) {
        return null;
      }
      tr.wrap(range, wrapping);
      break;
    }
    case "rule":
      putBlock(tr, from, nodes.horizontal_rule.create(), -1);
      break;
    case "table": {
      const row = (cell: NodeType) =>
        nodes.table_row.create(null, [
          cell.createAndFill() as Node,
          cell.createAndFill() as Node,
        ]);
      // In the first cell of its header: table, row, cell, text.
      putBlock(
        tr,
        from,
        nodes.table.create(null, [
          row(nodes.table_header),
          row(nodes.table_cell),
        ]),
        3,
      );
      break;
    }
  }
  return tr.scrollIntoView();
}

// ---------------------------------------------------------------------------
// The selection's marks, for the bar above it

/** A selection of text, and the marks that cover the whole of it. */
export interface Formatting {
  active: string[];
  from: number;
  to: number;
}

const FORMATS = () => [
  marks.strong,
  marks.em,
  marks.strike,
  marks.highlight,
  marks.code,
  marks.link,
];

/** The text selected, outside code, and its marks; null without. */
export function formattingOf(state: EditorState): Formatting | null {
  const { selection } = state;
  if (
    selection.empty ||
    !(selection instanceof TextSelection) ||
    selection.$from.parent.type.spec.code ||
    selection.$to.parent.type.spec.code
  ) {
    return null;
  }
  const { from, to } = selection;
  const active = FORMATS()
    .filter((type) => {
      let text = false;
      let all = true;
      state.doc.nodesBetween(from, to, (node) => {
        if (node.isText) {
          text = true;
          all &&= type.isInSet(node.marks) !== undefined;
        }
      });
      return text && all;
    })
    .map((type) => type.name);
  return { active, from, to };
}

export const sameFormatting = (a: Formatting | null, b: Formatting | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.from === b.from &&
    a.to === b.to &&
    a.active.join() === b.active.join());

/** After a table, a block of code or a rule at the end: a paragraph to type in. */
const paragraphAtTheEnd = new Plugin({
  appendTransaction(_transactions, _old, state) {
    const last = state.doc.lastChild;
    if (!(last && NEEDS_PARAGRAPH_AFTER.has(last.type.name))) {
      return null;
    }
    return state.tr
      .insert(state.doc.content.size, nodes.paragraph.create())
      .setMeta("addToHistory", false);
  },
});

/** Every plugin of the editor, in the order their keys take precedence. */
export function plugins(options: {
  /** Keys for the list of emojis or blocks, while one shows: first served. */
  onSuggestionKey: (event: KeyboardEvent) => boolean;
  onLink: () => void;
  placeholder: string;
}) {
  return [
    new Plugin({
      props: {
        handleKeyDown: (_view, event) => options.onSuggestionKey(event),
      },
    }),
    closedSuggestion,
    markSelection,
    markdownShortcuts,
    keymap(keys(options.onLink)),
    keymap(baseKeymap),
    history(),
    gapCursor(),
    tableEditing(),
    clipboardAndClicks,
    placeholder(options.placeholder),
    titleIcon,
    paragraphAtTheEnd,
  ];
}
