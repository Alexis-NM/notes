"use client";

import type { Mark, Node } from "prosemirror-model";
import type { EditorView } from "prosemirror-view";
import { type FormEvent, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { isSafeHref, schema } from "@/lib/markdown/schema";
import styles from "./Editor.module.scss";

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
  const href = value.trim();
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

/** Shown in the bubble: no scheme, no trailing slash. */
const shortAddress = (href: string) =>
  href.replace(/^(https?:\/\/|mailto:)(www\.)?/, "").replace(/\/$/, "");

/**
 * Under the link the cursor is in: its address, which opens it in a new
 * tab, and the actions to change or remove it. Cmd-K (Ctrl-K) opens it on
 * the selection, to make a link.
 */
export function LinkBubble({
  editing,
  getView,
  link,
  onDone,
  onEdit,
}: {
  editing: boolean;
  getView: () => EditorView | null;
  link: LinkInfo | null;
  onDone: () => void;
  onEdit: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState(link?.href ?? "");
  const [invalid, setInvalid] = useState(false);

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

  const dispatchLink = (href: string) => {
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
        tr.addMark(link.from, link.to, type.create({ href }));
      }
    } else if (href && !empty) {
      tr.addMark(from, to, type.create({ href }));
    } else if (href) {
      tr.replaceSelectionWith(
        schema.text(href, [type.create({ href })]),
        false,
      );
    }
    view.dispatch(tr);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const href = addressOf(draft);
    if (href === null) {
      setInvalid(true);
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
            aria-describedby={invalid ? "link-error" : undefined}
            aria-invalid={invalid}
            aria-label="Adresse du lien"
            // biome-ignore lint/a11y/noAutofocus: opened by Cmd-K or "Modifier", to type the address.
            autoFocus
            className={styles.linkInput}
            enterKeyHint="done"
            inputMode="url"
            onChange={(event) => {
              setDraft(event.target.value);
              setInvalid(false);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                onDone();
              }
            }}
            placeholder="https://"
            type="text"
            value={draft}
          />
          <button className={styles.bubbleButton} type="submit">
            {link ? "OK" : "Lier"}
          </button>
        </form>
        {invalid && (
          <p className={styles.linkError} id="link-error" role="alert">
            Une adresse web (https://…) ou de courriel (mailto:…).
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
      {safe ? (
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
