// What shows over the text without being in it: the hint of an empty note, its
// icon, the places to fill.

import { type EditorState, Plugin, PluginKey } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";
import { isBlank } from "@/lib/doc/columns";
import { titleIconOf } from "@/lib/doc/reading";
import type { Unit } from "@/lib/doc/units";
import { schema } from "@/lib/markdown/schema";

const { nodes } = schema;

/** The hint shown in an empty note. */
export function placeholder(text: string) {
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

/**
 * An emoji opening the note's first line is the note's icon: the sidebar
 * shows it beside the name; here it stays where it is, beside the title,
 * and a click on it changes it (Editor.tsx). It stays text: the Markdown,
 * the cursor and undo see nothing else.
 */
export const titleIcon = new Plugin({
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

/** The unit in the hand (BlockHandle.tsx), whose place is left empty. */
const HELD = new PluginKey<Unit | null>("held");

export const hold = (state: EditorState, unit: Unit | null) =>
  state.tr.setMeta(HELD, unit);

export const heldUnit = new Plugin<Unit | null>({
  key: HELD,
  state: {
    init: () => null,
    apply(tr, held) {
      const meta: Unit | null | undefined = tr.getMeta(HELD);
      return meta === undefined ? (tr.docChanged ? null : held) : meta;
    },
  },
  props: {
    decorations(state) {
      const held = HELD.getState(state);
      return held
        ? DecorationSet.create(state.doc, [
            Decoration.node(held.from, held.to, { class: "held" }),
          ])
        : null;
    },
  },
});

/** A column with nothing in it yet shows as a place to fill. */
export const vacantColumns = new Plugin({
  props: {
    decorations(state) {
      const vacant: Decoration[] = [];
      state.doc.forEach((node, pos) => {
        if (node.type === nodes.columns) {
          node.forEach((column, offset) => {
            if (isBlank(column)) {
              const from = pos + 1 + offset;
              vacant.push(
                Decoration.node(from, from + column.nodeSize, {
                  class: "vacant",
                }),
              );
            }
          });
        }
      });
      return DecorationSet.create(state.doc, vacant);
    },
  },
});
