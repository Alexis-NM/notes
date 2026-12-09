"use client";

import { undo as undoCommand } from "prosemirror-history";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import {
  type Ref,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { schema } from "@/lib/markdown/schema";
import { serializeMarkdown } from "@/lib/markdown/serializer";
import { countWords } from "@/lib/notes";
import styles from "./Editor.module.scss";
import { LinkBubble, type LinkInfo, linkInfo, sameLink } from "./LinkBubble";
import { documentOf, nodeViews, plugins, REMOTE } from "./setup";

/** What the page holding the editor can ask of it. */
export interface EditorHandle {
  /** Empties the note, as an edit: undo brings the text back. */
  clear(): void;
  focus(): void;
  /** The note as Markdown, now; once the editor is gone, as it was then. */
  markdown(): string;
  /** Shows the server's text, as a change no one typed and undo skips. */
  replace(markdown: string): void;
  undo(): void;
  words(): number;
}

interface EditorProps {
  autoFocus?: boolean;
  className?: string;
  /** false: read only (a note in the trash). */
  editable?: boolean;
  /** The Markdown to start from, read once when the editor appears. */
  initial: () => string;
  /** The editor's accessible name. */
  label: string;
  /** After each change of the text: `remote` when it came from replace(). */
  onChange?: (change: { remote: boolean }) => void;
  placeholder: string;
  ref?: Ref<EditorHandle>;
}

/**
 * The note, as it reads: Markdown typed or pasted shows formatted at once.
 * ProseMirror owns the DOM inside; React only places it, with the bubble of
 * the link under the cursor.
 */
export function Editor({
  autoFocus = false,
  className,
  editable = true,
  initial,
  label,
  onChange,
  placeholder,
  ref,
}: EditorProps) {
  const mount = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  // The text as it was when the editor went away: what is saved on leaving.
  const last = useRef<EditorState | null>(null);
  const [link, setLink] = useState<LinkInfo | null>(null);
  const [editingLink, setEditingLink] = useState(false);
  const [focused, setFocused] = useState(false);

  const changed = useEffectEvent((remote: boolean) => onChange?.({ remote }));
  const create = useEffectEvent(
    (node: HTMLElement, from: EditorState | null) => {
      const instance: EditorView = new EditorView(node, {
        attributes: {
          "aria-label": label,
          "aria-multiline": "true",
          autocapitalize: "sentences",
          class: styles.prose,
          role: "textbox",
          // spellcheck: inherited, off in the private notes (Workspace.tsx).
          translate: "no",
        },
        dispatchTransaction(tr) {
          instance.updateState(instance.state.apply(tr));
          const next = linkInfo(instance);
          setLink((current) => (sameLink(current, next) ? current : next));
          if (tr.docChanged) {
            changed(tr.getMeta(REMOTE) === true);
          }
        },
        editable: () => editable,
        handleDOMEvents: {
          blur: (_view, event) => {
            // Not when the focus goes to the link's bubble.
            const next = event.relatedTarget;
            if (
              !(
                next instanceof globalThis.Node &&
                node.parentElement?.contains(next)
              )
            ) {
              setFocused(false);
            }
            return false;
          },
          focus: () => {
            setFocused(true);
            return false;
          },
        },
        nodeViews,
        state:
          from ??
          EditorState.create({
            doc: documentOf(initial()),
            plugins: plugins({
              onLink: () => setEditingLink(true),
              placeholder,
            }),
          }),
      });
      if (autoFocus) {
        instance.focus();
      }
      return instance;
    },
  );

  // ProseMirror is outside React: it is created before the first paint and
  // destroyed with the component. A page left is only hidden (Next.js keeps
  // it in an <Activity>): shown again, the editor comes back as it was left,
  // text, cursor and history, not as the page first gave it.
  useLayoutEffect(() => {
    if (!mount.current) {
      return;
    }
    const instance = create(mount.current, last.current);
    last.current = null;
    view.current = instance;
    // The text shown, as a change no one typed: counts can start.
    changed(true);
    return () => {
      last.current = instance.state;
      instance.destroy();
      view.current = null;
      // The page is hidden or gone: nothing is focused, no link is under
      // the cursor any more (the new view tells again when it shows).
      setFocused(false);
      setLink(null);
    };
  }, []);

  useEffect(() => {
    view.current?.setProps({ editable: () => editable });
  }, [editable]);

  useImperativeHandle(
    ref,
    () => ({
      clear() {
        const current = view.current;
        if (current) {
          const { state } = current;
          current.dispatch(
            state.tr.replaceWith(
              0,
              state.doc.content.size,
              schema.nodes.paragraph.create(),
            ),
          );
          current.focus();
        }
      },
      focus: () => view.current?.focus(),
      markdown() {
        const state = view.current?.state ?? last.current;
        return state ? serializeMarkdown(state.doc) : "";
      },
      replace(markdown) {
        const current = view.current;
        if (current) {
          const { state } = current;
          current.dispatch(
            state.tr
              .replaceWith(
                0,
                state.doc.content.size,
                documentOf(markdown).content,
              )
              .setMeta(REMOTE, true)
              .setMeta("addToHistory", false),
          );
        }
      },
      undo() {
        const current = view.current;
        if (current) {
          undoCommand(current.state, current.dispatch);
          current.focus();
        }
      },
      words: () =>
        view.current
          ? countWords(
              view.current.state.doc.textBetween(
                0,
                view.current.state.doc.content.size,
                " ",
                " ",
              ),
            )
          : 0,
    }),
    [],
  );

  return (
    <div className={[styles.editor, className].filter(Boolean).join(" ")}>
      <div ref={mount} />
      {(editingLink || (focused && link)) && (
        <LinkBubble
          editing={editingLink}
          getView={() => view.current}
          key={editingLink ? `edit ${link?.from}` : "view"}
          link={link}
          onDone={() => {
            setEditingLink(false);
            view.current?.focus();
          }}
          onEdit={() => setEditingLink(true)}
        />
      )}
    </div>
  );
}
