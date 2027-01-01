"use client";

import type { EditorView } from "prosemirror-view";
import { type ReactNode, useMemo } from "react";
import { Icon } from "@/components/Icon";
import {
  type Block,
  type BlockKind,
  isNoteBlock,
  searchBlocks,
} from "@/lib/blocks";
import { chooseBlock } from "@/lib/doc/lines";
import { columnsAround } from "@/lib/doc/units";
import { schema } from "@/lib/markdown/schema";
import styles from "./Editor.module.scss";
import type { NoteBook } from "./noteBook";
import { type SuggestionKeys, SuggestionList } from "./SuggestionList";
import { closeSuggestion, type Suggestion } from "./suggestions";

/** What each block shows beside its name: its icon, or its level. */
const MARKS: Record<BlockKind, ReactNode> = {
  bullet: <Icon name="bulletList" />,
  code: <Icon name="code" />,
  columns2: <Icon name="columns" />,
  columns3: <Icon name="columns3" />,
  h1: <span className={styles.level}>H1</span>,
  h2: <span className={styles.level}>H2</span>,
  h3: <span className={styles.level}>H3</span>,
  link: <Icon name="noteLink" />,
  ordered: <Icon name="numberList" />,
  page: <Icon name="noteInside" />,
  paragraph: <Icon name="text" />,
  quote: <Icon name="quote" />,
  rule: <Icon name="rule" />,
  table: <Icon name="table" />,
  task: <Icon name="taskList" />,
};

/**
 * The blocks answering the "/word" before the cursor: the line becomes
 * the block chosen. Each shows the Markdown that types it. In the private
 * notes, a note inside this one too, or a link to another.
 */
export function SlashMenu({
  getView,
  keys,
  notes,
  query,
}: {
  getView: () => EditorView | null;
  keys: SuggestionKeys;
  notes?: NoteBook;
  query: Suggestion;
}) {
  const found = useMemo(() => {
    const view = getView();
    const inColumns =
      view && columnsAround(view.state.doc.resolve(query.from)) !== null;
    return searchBlocks(query.query).filter(({ kind }) =>
      isNoteBlock(kind)
        ? notes
        : !(inColumns && (kind === "columns2" || kind === "columns3")),
    );
  }, [getView, notes, query.from, query.query]);

  const pick = (kind: BlockKind) => {
    const view = getView();
    if (!view) {
      return;
    }
    const { state } = view;
    const { from, to } = query;
    if (kind === "link") {
      // As typed: the list of the notes answers it.
      view.dispatch(state.tr.insertText("[[", from, to));
    } else if (kind === "page") {
      // A link to it stays here, where it was asked for.
      const id = crypto.randomUUID();
      const link = schema.nodes.note_link.create({ id });
      view.dispatch(state.tr.replaceWith(from, to, link));
      notes?.openNew(id);
      return;
    } else {
      view.dispatch(
        chooseBlock(state, kind, from, to) ?? closeSuggestion(state, from),
      );
    }
    view.focus();
  };

  return (
    <SuggestionList<Block>
      getView={getView}
      items={found}
      keyOf={(block) => block.kind}
      keys={keys}
      label="Blocs"
      onPick={(block) => pick(block.kind)}
      query={query}
      render={(block) => (
        <>
          <span className={styles.suggestionIcon}>{MARKS[block.kind]}</span>
          <span className={styles.suggestionName}>{block.label}</span>
          {block.markdown && (
            <kbd className={styles.suggestionHint}>{block.markdown}</kbd>
          )}
        </>
      )}
    />
  );
}
