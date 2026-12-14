"use client";

import type { EditorView } from "prosemirror-view";
import { type ReactNode, useMemo } from "react";
import { Icon } from "@/components/Icon";
import { type Block, type BlockKind, searchBlocks } from "@/lib/blocks";
import styles from "./Editor.module.scss";
import { type SuggestionKeys, SuggestionList } from "./SuggestionList";
import { chooseBlock, closeSuggestion, type Suggestion } from "./setup";

/** What each block shows beside its name: its icon, or its level. */
const MARKS: Record<BlockKind, ReactNode> = {
  bullet: <Icon name="bulletList" />,
  code: <Icon name="code" />,
  h1: <span className={styles.level}>H1</span>,
  h2: <span className={styles.level}>H2</span>,
  h3: <span className={styles.level}>H3</span>,
  ordered: <Icon name="numberList" />,
  paragraph: <Icon name="text" />,
  quote: <Icon name="quote" />,
  rule: <Icon name="rule" />,
  table: <Icon name="table" />,
  task: <Icon name="taskList" />,
};

/**
 * The blocks answering the "/word" before the cursor: the line becomes
 * the block chosen. Each shows the Markdown that types it.
 */
export function SlashMenu({
  getView,
  keys,
  query,
}: {
  getView: () => EditorView | null;
  keys: SuggestionKeys;
  query: Suggestion;
}) {
  const found = useMemo(() => searchBlocks(query.query), [query.query]);
  return (
    <SuggestionList<Block>
      getView={getView}
      items={found}
      keyOf={(block) => block.kind}
      keys={keys}
      label="Blocs"
      onPick={(block) => {
        const view = getView();
        if (!view) {
          return;
        }
        view.dispatch(
          chooseBlock(view.state, block.kind, query.from, query.to) ??
            closeSuggestion(view.state, query.from),
        );
        view.focus();
      }}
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
