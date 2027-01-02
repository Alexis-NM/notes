// Markdown as one types it, shown formatted at once.

import {
  InputRule,
  inputRules,
  textblockTypeInputRule,
  wrappingInputRule,
} from "prosemirror-inputrules";
import type { MarkType } from "prosemirror-model";
import { Plugin, TextSelection } from "prosemirror-state";
import { canJoin, findWrapping } from "prosemirror-transform";
import { liftOutOfLists } from "@/lib/doc/lines";
import { isSafeHref, schema } from "@/lib/markdown/schema";

const { marks, nodes } = schema;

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

/**
 * `---` alone on a line: a rule, and a paragraph after it. An iPhone makes a
 * long dash of the first two.
 */
const ruleRule = new InputRule(
  /^(?:---|[—–]-|___|\*\*\*)$/,
  (state, match, start) => {
    const $start = state.doc.resolve(start);
    const container = $start.node(-1).type;
    if (
      $start.parent.type !== nodes.paragraph ||
      $start.parent.content.size !== match[0].length - 1 ||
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

export const markdownShortcuts = inputRules({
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
export const markSelection = new Plugin({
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
