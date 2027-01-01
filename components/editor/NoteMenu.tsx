"use client";

import { TextSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { useMemo } from "react";
import { Icon } from "@/components/Icon";
import { schema } from "@/lib/markdown/schema";
import { fold, splitIcon, UNTITLED } from "@/lib/notes";
import styles from "./Editor.module.scss";
import type { NoteBook, NoteChoice } from "./noteBook";
import { type SuggestionKeys, SuggestionList } from "./SuggestionList";
import type { Suggestion } from "./suggestions";

/** The note to create, at the end of the list: its title is what is typed. */
const NEW = "new";

/**
 * The notes answering the words typed after "[[" or "@": the one chosen is
 * linked in their place. After "[[", the note that does not exist yet can be
 * created, inside this one ("@" also starts a name, which Enter must not
 * turn into a note).
 */
export function NoteMenu({
  getView,
  keys,
  notes,
  query,
}: {
  getView: () => EditorView | null;
  keys: SuggestionKeys;
  notes: NoteBook;
  query: Suggestion;
}) {
  const words = query.query.trim();
  const creates = query.to - query.from === query.query.length + 2;
  const items = useMemo((): NoteChoice[] => {
    const found = notes.find(words);
    const known = found.some(
      ({ title }) => fold(title).folded === fold(words).folded,
    );
    return creates && words && !known
      ? [...found, { id: NEW, path: "", title: words }]
      : found;
  }, [notes, words, creates]);

  const pick = ({ id, title }: NoteChoice) => {
    const view = getView();
    if (!view) {
      return;
    }
    const { doc, tr } = view.state;
    const { from } = query;
    const closed = doc.textBetween(
      query.to,
      Math.min(query.to + 2, doc.resolve(query.to).end()),
    );
    const link = schema.nodes.note_link.create({
      id: id === NEW ? notes.create(title) : id,
      title,
    });
    tr.replaceWith(from, query.to + (closed === "]]" ? 2 : 0), link);
    // A space to write on, unless the sentence already goes on.
    const after = tr.doc.resolve(from + 1).nodeAfter?.text ?? "";
    if (!/^[\s\p{P}]/u.test(after)) {
      tr.insertText(" ", from + 1);
    }
    const next = /^\s/.test(tr.doc.resolve(from + 1).nodeAfter?.text ?? "");
    tr.setSelection(TextSelection.create(tr.doc, from + (next ? 2 : 1)));
    view.dispatch(tr);
    view.focus();
  };

  return (
    <SuggestionList<NoteChoice>
      getView={getView}
      items={items}
      keyOf={(note) => note.id}
      keys={keys}
      label="Notes"
      onPick={pick}
      query={query}
      render={(note) => <NoteLine isNew={note.id === NEW} note={note} />}
    />
  );
}

/** A note of a list: its icon, its title, where it is. */
export function NoteLine({
  isNew = false,
  note,
}: {
  isNew?: boolean;
  note: NoteChoice;
}) {
  const { icon, name } = splitIcon(note.title);
  return isNew ? (
    <>
      <span className={styles.suggestionIcon}>
        <Icon name="noteInside" />
      </span>
      <span className={styles.suggestionName}>
        Créer « {note.title} » dans cette note
      </span>
    </>
  ) : (
    <>
      <span
        className={styles.suggestionIcon}
        data-emoji={icon ? "" : undefined}
      >
        {icon ?? <Icon name="noteLink" />}
      </span>
      <span className={styles.suggestionName}>{name || UNTITLED}</span>
      {note.path && <span className={styles.suggestionPath}>{note.path}</span>}
    </>
  );
}
