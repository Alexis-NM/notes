"use client";

import {
  closeHistory,
  redo as redoCommand,
  redoDepth,
  undo as undoCommand,
  undoDepth,
} from "prosemirror-history";
import { EditorState, Selection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import {
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Icon } from "@/components/Icon";
import type { Steps } from "@/components/UndoArrows";
import {
  type Formatting,
  formattingOf,
  linkedNotes,
  sameFormatting,
  type TitleIcon,
  titleIconOf,
} from "@/lib/doc/reading";
import { schema } from "@/lib/markdown/schema";
import { serializeMarkdown } from "@/lib/markdown/serializer";
import type { Box } from "@/lib/place";
import { BlockHandle } from "./BlockHandle";
import { cursorMargins, cursorThresholds, keepInSight } from "./caret";
import styles from "./Editor.module.scss";
import { EmojiPicker } from "./EmojiPicker";
import { FormatBar } from "./FormatBar";
import { IconPicker } from "./IconPicker";
import { LinkBubble, type LinkInfo, linkInfo, sameLink } from "./LinkBubble";
import { LinkPreview } from "./LinkPreview";
import { NoteMenu } from "./NoteMenu";
import { nodeViewsFor } from "./nodeViews";
import type { NoteBook } from "./noteBook";
import { SlashMenu } from "./SlashMenu";
import { documentOf, plugins, REMOTE } from "./setup";
import { type Suggestion, sameSuggestion, suggestionAt } from "./suggestions";
import { TableTools } from "./TableTools";
import { Updates } from "./updates";

/** What the page holding the editor can ask of it. */
export interface EditorHandle {
  /** Empties the note, as an edit: undo brings the text back. */
  clear(): void;
  focus(): void;
  /** The note as Markdown, now; once the editor is gone, as it was then. */
  markdown(): string;
  /** Shows the server's text, as a change no one typed and undo skips. */
  replace(markdown: string): void;
  /** One change undone, or done again, without taking the focus. */
  step(step: keyof Steps): void;
  undo(): void;
}

interface EditorProps {
  /** Under the text, before the room left at its end. */
  after?: ReactNode;
  autoFocus?: boolean;
  className?: string;
  /** false: read only (a note in the trash). */
  editable?: boolean;
  /** The Markdown to start from, read once when the editor appears. */
  initial: () => string;
  /** The editor's accessible name. */
  label: string;
  /** The notes this one can link, in the private space. */
  notes?: NoteBook;
  /**
   * After each change of the text: `remote` when it came from replace(), and
   * the steps there are to take from there.
   */
  onChange?: (change: { remote: boolean; steps: Steps }) => void;
  /** The notes linked in the text, when they change. */
  onLinks?: (ids: ReadonlySet<string>) => void;
  /** A line, a table, deleted from its menu: where to offer to undo it. */
  onRemoved?: (what: string) => void;
  placeholder: string;
  ref?: Ref<EditorHandle>;
}

/**
 * The note, as it reads: Markdown typed or pasted shows formatted at once.
 * ProseMirror owns the DOM inside; React only places it, with the bubble of
 * the link under the cursor.
 */
export function Editor({
  after,
  autoFocus = false,
  className,
  editable = true,
  initial,
  label,
  notes,
  onChange,
  onLinks,
  onRemoved,
  placeholder,
  ref,
}: EditorProps) {
  const mount = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const getView = useCallback(() => view.current, []);
  // The text as it was when the editor went away: what is saved on leaving.
  const last = useRef<EditorState | null>(null);
  const [updates] = useState(() => new Updates());
  const [link, setLink] = useState<LinkInfo | null>(null);
  const [editingLink, setEditingLink] = useState(false);
  const [focused, setFocused] = useState(false);
  // The ":word", "/word" or "[[words" before the cursor, and what the keys
  // do while its list shows.
  const [typed, setTyped] = useState<Suggestion | null>(null);
  const suggestionKeys = useRef<((event: KeyboardEvent) => boolean) | null>(
    null,
  );
  // The text selected, for the bar over it, shown once the mouse lets go.
  const [formatting, setFormatting] = useState<Formatting | null>(null);
  const [pressing, setPressing] = useState(false);
  // The note's first line as a place for an icon, and the sheet choosing
  // it: what it opens from, and whether the text had the focus then.
  const [title, setTitle] = useState<TitleIcon | null>(null);
  const [choosing, setChoosing] = useState<{
    anchorOf: () => Box | null;
    refocus: boolean;
  } | null>(null);

  const chooseIcon = useCallback((anchorOf: () => Box | null) => {
    const current = view.current;
    if (current?.editable) {
      setChoosing({ anchorOf, refocus: current.hasFocus() });
    }
  }, []);

  /** Puts the icon chosen at the start of the first line, or takes it away. */
  const putIcon = (chosen: string | null) => {
    const current = view.current;
    const place = current && titleIconOf(current.state.doc);
    if (current && place) {
      const tr = current.state.tr;
      if (chosen === null) {
        tr.delete(place.from, place.to);
      } else if (place.icon) {
        tr.insertText(chosen, place.from, place.from + place.icon.length);
      } else {
        tr.insertText(`${chosen} `, place.from);
      }
      current.dispatch(tr);
    }
    closeIcons();
  };

  const closeIcons = () => {
    if (choosing?.refocus) {
      view.current?.focus();
    }
    setChoosing(null);
  };

  const changed = useEffectEvent((remote: boolean, state: EditorState) =>
    onChange?.({
      remote,
      steps: { redo: redoDepth(state) > 0, undo: undoDepth(state) > 0 },
    }),
  );
  /** The notes linked, as last told: their ids, in a row. */
  const told = useRef<string | null>(null);
  const tellLinks = useEffectEvent((doc: EditorState["doc"]) => {
    if (onLinks) {
      const ids = linkedNotes(doc);
      const key = [...ids].join(" ");
      if (key !== told.current) {
        told.current = key;
        onLinks(ids);
      }
    }
  });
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
          const words = suggestionAt(instance.state, notes !== undefined);
          setTyped((current) =>
            sameSuggestion(current, words) ? current : words,
          );
          const selected = formattingOf(instance.state);
          setFormatting((current) =>
            sameFormatting(current, selected) ? current : selected,
          );
          if (tr.docChanged) {
            const first = titleIconOf(instance.state.doc);
            setTitle((current) =>
              sameTitle(current, first) ? current : first,
            );
            tellLinks(instance.state.doc);
            changed(tr.getMeta(REMOTE) === true, instance.state);
          }
          updates.tell();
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
              // Once the focus has gone.
              setTimeout(() => updates.tell());
            }
            return false;
          },
          focus: () => {
            setFocused(true);
            setTimeout(() => updates.tell());
            return false;
          },
          // A click on the note's icon changes it: the press leaves the
          // cursor where it is, the click opens the sheet (opened on the
          // press, the release would close it at once).
          mousedown: (current, event) => {
            if (event.button === 0) {
              setPressing(true);
            }
            if (!(iconAt(event.target) && current.editable)) {
              return false;
            }
            event.preventDefault();
            return true;
          },
          click: (current, event) => {
            const icon = iconAt(event.target);
            if (!(icon && current.editable)) {
              return false;
            }
            // Drawn again at each change of its line: looked up each time.
            chooseIcon(
              () =>
                current.dom
                  .querySelector(".note-icon")
                  ?.getBoundingClientRect() ?? null,
            );
            return true;
          },
        },
        nodeViews: nodeViewsFor(notes),
        scrollMargin: cursorMargins,
        scrollThreshold: cursorThresholds,
        state:
          from ??
          EditorState.create({
            doc: documentOf(initial()),
            plugins: plugins({
              notes,
              onSuggestionKey: (event) =>
                suggestionKeys.current?.(event) ?? false,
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
    setTitle(titleIconOf(instance.state.doc));
    tellLinks(instance.state.doc);
    // The text shown, as a change no one typed: counts can start.
    changed(true, instance.state);
    return () => {
      last.current = instance.state;
      instance.destroy();
      view.current = null;
      // The page is hidden or gone: nothing is focused, no link is under
      // the cursor any more (the new view tells again when it shows).
      setFocused(false);
      setLink(null);
      setTyped(null);
      setFormatting(null);
      setChoosing(null);
    };
  }, []);

  // The selection is made once the mouse lets go: then its bar shows.
  useEffect(() => {
    const release = () => setPressing(false);
    window.addEventListener("mouseup", release);
    return () => window.removeEventListener("mouseup", release);
  }, []);

  useEffect(() => keepInSight(getView), [getView]);

  useEffect(() => {
    view.current?.setProps({ editable: () => editable });
  }, [editable]);

  useImperativeHandle(
    ref,
    () => ({
      clear() {
        const current = view.current;
        if (current) {
          const { doc, tr } = current.state;
          const empty = schema.nodes.paragraph.create();
          // Undone by itself, not with what was typed just before.
          current.dispatch(
            closeHistory(tr.replaceWith(0, doc.content.size, empty)),
          );
          current.focus();
        }
      },
      focus: () => view.current?.focus(),
      markdown() {
        const state = view.current?.state ?? last.current;
        return state
          ? serializeMarkdown(state.doc, (id) => notes?.titleOf(id))
          : "";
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
      step(step) {
        const current = view.current;
        if (current) {
          const command = step === "undo" ? undoCommand : redoCommand;
          command(current.state, current.dispatch);
        }
      },
      undo() {
        const current = view.current;
        if (current) {
          undoCommand(current.state, current.dispatch);
          current.focus();
        }
      },
    }),
    [notes],
  );

  return (
    <div className={[styles.editor, className].filter(Boolean).join(" ")}>
      {/* Above the first line, under the mouse. Everywhere, an emoji typed
          there does the same. */}
      {editable && title && !title.icon && (
        <button
          aria-expanded={choosing !== null}
          aria-haspopup="dialog"
          className={styles.addIcon}
          onClick={(event) => {
            const button = event.currentTarget;
            chooseIcon(() => button.getBoundingClientRect());
          }}
          // The text keeps the focus, and gets it back once chosen.
          onMouseDown={(event) => event.preventDefault()}
          type="button"
        >
          <Icon name="smile" />
          Ajouter une icône
        </button>
      )}
      <div ref={mount} />
      {after}
      {after && (
        // biome-ignore lint/a11y/noStaticElementInteractions: the room under the text, where a click goes on writing, as in the text's own.
        <div
          className={styles.rest}
          onMouseDown={(event) => {
            const current = view.current;
            if (current?.editable) {
              event.preventDefault();
              const { doc, tr } = current.state;
              current.dispatch(tr.setSelection(Selection.atEnd(doc)));
              current.focus();
            }
          }}
        />
      )}
      {(editingLink || (focused && link && !formatting)) && (
        <LinkBubble
          editing={editingLink}
          getView={getView}
          key={editingLink ? `edit ${link?.from}` : "view"}
          link={link}
          notes={notes}
          onDone={() => {
            setEditingLink(false);
            view.current?.focus();
          }}
          onEdit={() => setEditingLink(true)}
        />
      )}
      <LinkPreview
        getView={getView}
        notes={notes}
        quiet={editingLink || (focused && link !== null)}
      />
      {focused && typed?.kind === "emoji" && editable && (
        <EmojiPicker
          getView={getView}
          key={typed.from}
          keys={suggestionKeys}
          query={typed}
        />
      )}
      {focused && typed?.kind === "block" && editable && (
        <SlashMenu
          getView={getView}
          key={typed.from}
          keys={suggestionKeys}
          notes={notes}
          query={typed}
        />
      )}
      {focused && typed?.kind === "note" && notes && editable && (
        <NoteMenu
          getView={getView}
          key={typed.from}
          keys={suggestionKeys}
          notes={notes}
          query={typed}
        />
      )}
      {focused && formatting && editable && !editingLink && !pressing && (
        <FormatBar
          formatting={formatting}
          getView={getView}
          onLink={() => setEditingLink(true)}
        />
      )}
      {editable && (
        <>
          <BlockHandle
            getView={getView}
            onRemoved={() => onRemoved?.("Ligne supprimée.")}
            updates={updates}
          />
          <TableTools
            getView={getView}
            onRemoved={() => onRemoved?.("Tableau supprimé.")}
            updates={updates}
          />
        </>
      )}
      {choosing && (
        <IconPicker
          anchorOf={choosing.anchorOf}
          current={title?.icon ?? null}
          onClose={closeIcons}
          onPick={putIcon}
        />
      )}
    </div>
  );
}

/** The note's icon, if the event's target is in it. */
const iconAt = (target: EventTarget | null) =>
  target instanceof Element ? target.closest(".note-icon") : null;

const sameTitle = (a: TitleIcon | null, b: TitleIcon | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.icon === b.icon &&
    a.from === b.from &&
    a.to === b.to);
