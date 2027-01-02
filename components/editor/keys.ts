// The keys of the editor (README.md lists them).

import {
  chainCommands,
  exitCode,
  setBlockType,
  toggleMark,
} from "prosemirror-commands";
import { redo, undo } from "prosemirror-history";
import { undoInputRule } from "prosemirror-inputrules";
import {
  liftListItem,
  sinkListItem,
  wrapInList,
} from "prosemirror-schema-list";
import { type Command, NodeSelection } from "prosemirror-state";
import {
  fenceOnEnter,
  indentCode,
  leaveCodeOnBlankLines,
  outdentCode,
  textFromCode,
} from "@/lib/doc/code";
import { crossColumns, leaveColumn } from "@/lib/doc/columns";
import { insertHardBreak, textFromHeading } from "@/lib/doc/lines";
import {
  joinListAbove,
  liftItemAtStart,
  splitItem,
  taskList,
  toggleTask,
} from "@/lib/doc/lists";
import {
  crossCells,
  eraseTable,
  stepRow,
  tableFromLine,
} from "@/lib/doc/tables";
import { stepUnit, unitAt } from "@/lib/doc/units";
import { schema } from "@/lib/markdown/schema";
import { follow } from "./links";
import type { NoteBook } from "./noteBook";

const { marks, nodes } = schema;

/** The line of the cursor, one place up or down, as the hand moves it. */
const moveLine =
  (by: -1 | 1): Command =>
  (state, dispatch) => {
    const unit = unitAt(state.doc, state.selection.from);
    const tr = unit && stepUnit(state, unit, by);
    if (tr) {
      dispatch?.(tr);
    }
    // Taken even at the end of the way: the keys would select otherwise.
    return unit !== null;
  };

/** Enter on a link to a note, or an image of the web, reached with the arrows: opens it. */
const openSelected =
  (notes: NoteBook | undefined): Command =>
  ({ selection }) => {
    if (!(selection instanceof NodeSelection)) {
      return false;
    }
    const { attrs, type } = selection.node;
    if (type === nodes.note_link && notes) {
      follow(notes, attrs.id);
      return true;
    }
    if (type === nodes.image && /^https?:/i.test(attrs.src)) {
      window.open(attrs.src, "_blank", "noopener,noreferrer");
      return true;
    }
    return false;
  };

const isApple =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad|iPod/.test(navigator.platform);

/** The keys of the editor (README.md lists them). */
export function keys(
  onLink: () => void,
  notes: NoteBook | undefined,
): Record<string, Command> {
  const bindings: Record<string, Command> = {
    "Mod-z": undo,
    "Shift-Mod-z": redo,
    Backspace: chainCommands(
      undoInputRule,
      eraseTable,
      textFromHeading,
      textFromCode,
      liftItemAtStart,
      joinListAbove,
      leaveColumn,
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
    Enter: chainCommands(
      openSelected(notes),
      stepRow(1),
      tableFromLine,
      fenceOnEnter,
      leaveCodeOnBlankLines,
      splitItem,
    ),
    "Shift-Enter": chainCommands(stepRow(-1), exitCode, insertHardBreak),
    "Mod-Enter": chainCommands(toggleTask, exitCode),
    Tab: chainCommands(
      crossCells(1),
      sinkListItem(nodes.list_item),
      indentCode,
      crossColumns(1),
    ),
    "Shift-Tab": chainCommands(
      crossCells(-1),
      liftListItem(nodes.list_item),
      outdentCode,
      crossColumns(-1),
    ),
    "Shift-Alt-ArrowUp": moveLine(-1),
    "Shift-Alt-ArrowDown": moveLine(1),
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
