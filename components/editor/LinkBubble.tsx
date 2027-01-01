"use client";

import type { Mark, Node } from "prosemirror-model";
import type { EditorView } from "prosemirror-view";
import {
  type FormEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Icon } from "@/components/Icon";
import { isSafeHref, schema } from "@/lib/markdown/schema";
import { noteIdOf, notePath, UNTITLED } from "@/lib/notes";
import styles from "./Editor.module.scss";
import { follow, ownNote } from "./links";
import { NoteLine } from "./NoteMenu";
import type { NoteBook, NoteChoice } from "./noteBook";

export interface LinkInfo {
  from: number;
  href: string;
  to: number;
}

/** The run of a mark around an offset of a textblock, in offsets of the block. */
function runAround(parent: Node, offset: number, mark: Mark) {
  let from = -1;
  let to = -1;
  let pos = 0;
  for (let i = 0; i < parent.childCount; i++) {
    const child = parent.child(i);
    const end = pos + child.nodeSize;
    if (mark.isInSet(child.marks)) {
      if (from < 0) {
        from = pos;
      }
      to = end;
    } else {
      if (from >= 0 && offset >= from && offset <= to) {
        return { from, to };
      }
      from = -1;
    }
    pos = end;
  }
  return from >= 0 && offset >= from && offset <= to ? { from, to } : null;
}

/** The link the cursor is in or against, or that the selection lies in. */
export function linkInfo(view: EditorView): LinkInfo | null {
  const { $from, $to } = view.state.selection;
  if ($from.parent !== $to.parent || !$from.parent.isTextblock) {
    return null;
  }
  const type = schema.marks.link;
  const mark =
    type.isInSet($from.marks()) ??
    type.isInSet($from.nodeBefore?.marks ?? []) ??
    type.isInSet($from.nodeAfter?.marks ?? []);
  if (!mark) {
    return null;
  }
  const run = runAround($from.parent, $from.parentOffset, mark);
  if (!run || $to.parentOffset > run.to) {
    return null;
  }
  const start = $from.start();
  return { from: start + run.from, href: mark.attrs.href, to: start + run.to };
}

export const sameLink = (a: LinkInfo | null, b: LinkInfo | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.from === b.from &&
    a.to === b.to &&
    a.href === b.href);

/** An address as typed: "example.com" means https://example.com. */
function addressOf(value: string): string | null {
  // An address holds no space: one typed in it is written as such.
  const href = value.trim().replace(/\s/g, encodeURIComponent);
  if (!href) {
    return "";
  }
  if (isSafeHref(href)) {
    return href;
  }
  const guessed = `https://${href}`;
  return /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(href) && isSafeHref(guessed)
    ? guessed
    : null;
}

/** How many notes a name typed for a link offers. */
const NOTES = 5;

/** Shown in the bubble: no scheme, no trailing slash. */
const shortAddress = (href: string) =>
  href.replace(/^(https?:\/\/|mailto:)(www\.)?/, "").replace(/\/$/, "");

/**
 * Under the link the cursor is in: its address, which opens it in a new
 * tab, or the note it leads to, which opens here; and the actions to change
 * or remove it. Cmd-K (Ctrl-K) opens it on the selection, to make a link: to
 * an address, or to a note, by its name.
 */
export function LinkBubble({
  editing,
  getView,
  link,
  notes,
  onDone,
  onEdit,
}: {
  editing: boolean;
  getView: () => EditorView | null;
  link: LinkInfo | null;
  notes?: NoteBook;
  onDone: () => void;
  onEdit: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const list = useId();
  const linked = notes && link ? noteIdOf(link.href) : null;
  const [draft, setDraft] = useState(linked ? "" : (link?.href ?? ""));
  const [invalid, setInvalid] = useState(false);
  // The notes of that name, when it is not an address.
  const [chosen, setChosen] = useState(0);
  const choices = useMemo(
    () =>
      notes && addressOf(draft) === null
        ? notes.find(draft).slice(0, NOTES)
        : [],
    [notes, draft],
  );

  // Under the start of the link (or of the selection), inside the editor.
  useLayoutEffect(() => {
    const view = getView();
    const element = box.current;
    const host = element?.offsetParent;
    if (!(view && element && host)) {
      return;
    }
    const at = link?.from ?? view.state.selection.from;
    const coords = view.coordsAtPos(at);
    const frame = host.getBoundingClientRect();
    const left = Math.max(
      0,
      Math.min(coords.left - frame.left, frame.width - element.offsetWidth),
    );
    element.style.left = `${left}px`;
    element.style.top = `${coords.bottom - frame.top + 6}px`;
  });

  const dispatchLink = (href: string, title: string | null = null) => {
    const view = getView();
    if (!view) {
      return;
    }
    const { state } = view;
    const type = schema.marks.link;
    const { empty, from, to } = state.selection;
    const tr = state.tr;
    if (link) {
      tr.removeMark(link.from, link.to, type);
      if (href) {
        tr.addMark(link.from, link.to, type.create({ href, title }));
      }
    } else if (href && !empty) {
      tr.addMark(from, to, type.create({ href, title }));
    } else if (href) {
      tr.replaceSelectionWith(
        schema.text(href, [type.create({ href })]),
        false,
      );
    }
    view.dispatch(tr);
  };

  /** To a note: with its title beside the words of the link (parser.ts). */
  const choose = ({ id, title }: Pick<NoteChoice, "id" | "title">) => {
    dispatchLink(notePath(id), title || UNTITLED);
    onDone();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (choices[chosen]) {
      choose(choices[chosen]);
      return;
    }
    const href = addressOf(draft);
    if (href === null) {
      setInvalid(true);
      return;
    }
    const id = notes && ownNote(href);
    if (id) {
      choose({ id, title: notes.titleOf(id) ?? "" });
      return;
    }
    dispatchLink(href);
    onDone();
  };

  if (editing) {
    return (
      <div className={styles.bubble} ref={box}>
        <form className={styles.linkForm} onSubmit={submit}>
          <input
            {...(choices.length > 0 && {
              "aria-activedescendant": `${list}-${chosen}`,
              "aria-controls": list,
              "aria-expanded": true,
              role: "combobox",
            })}
            aria-describedby={invalid ? "link-error" : undefined}
            aria-invalid={invalid}
            aria-label={
              notes ? "Adresse du lien, ou nom d'une note" : "Adresse du lien"
            }
            autoComplete="off"
            // biome-ignore lint/a11y/noAutofocus: opened by Cmd-K or "Modifier", to type the address.
            autoFocus
            className={styles.linkInput}
            enterKeyHint="done"
            inputMode={notes ? "text" : "url"}
            onChange={(event) => {
              setDraft(event.target.value);
              setChosen(0);
              setInvalid(false);
            }}
            onKeyDown={(event) => {
              const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
              if (event.key === "Escape") {
                event.preventDefault();
                onDone();
              } else if (by && choices.length > 0) {
                event.preventDefault();
                setChosen((chosen + by + choices.length) % choices.length);
              }
            }}
            placeholder={notes ? "https://… ou une note" : "https://"}
            type="text"
            value={draft}
          />
          <button className={styles.bubbleButton} type="submit">
            {link ? "OK" : "Lier"}
          </button>
        </form>
        {choices.length > 0 && (
          <div
            aria-label="Notes"
            className={styles.linkNotes}
            id={list}
            role="listbox"
          >
            {choices.map((note, index) => (
              <button
                aria-selected={index === chosen}
                className={styles.suggestion}
                id={`${list}-${index}`}
                key={note.id}
                onClick={() => choose(note)}
                role="option"
                tabIndex={-1}
                type="button"
              >
                <NoteLine note={note} />
              </button>
            ))}
          </div>
        )}
        {invalid && (
          <p className={styles.linkError} id="link-error" role="alert">
            {notes
              ? "Ni une adresse (https://…, mailto:…), ni une note de ce nom."
              : "Une adresse web (https://…) ou de courriel (mailto:…)."}
          </p>
        )}
      </div>
    );
  }

  if (!link) {
    return null;
  }
  const safe = isSafeHref(link.href);
  return (
    // Clicking the bubble keeps the cursor in the note.
    // biome-ignore lint/a11y/noStaticElementInteractions: only keeps the editor's focus; the actions are buttons and a link.
    <div
      className={styles.bubble}
      onMouseDown={(event) => event.preventDefault()}
      ref={box}
    >
      {notes && linked ? (
        <button
          className={styles.address}
          onClick={(event) =>
            follow(notes, linked, event.metaKey || event.ctrlKey)
          }
          title="Ouvrir la note"
          type="button"
        >
          <span>{notes.titleOf(linked) || UNTITLED}</span>
          <Icon name="noteLink" />
        </button>
      ) : safe ? (
        <a
          className={styles.address}
          href={link.href}
          rel="noopener noreferrer"
          target="_blank"
          title={link.href}
        >
          <span>{shortAddress(link.href)}</span>
          <Icon name="external" />
        </a>
      ) : (
        <span className={styles.address} title={link.href}>
          {link.href}
        </span>
      )}
      <button className={styles.bubbleButton} onClick={onEdit} type="button">
        Modifier
      </button>
      <button
        className={styles.bubbleButton}
        onClick={() => {
          dispatchLink("");
          onDone();
        }}
        type="button"
      >
        Retirer
      </button>
    </div>
  );
}
