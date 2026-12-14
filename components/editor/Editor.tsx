"use client";

import { undo as undoCommand } from "prosemirror-history";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import {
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
import type { Anchor } from "@/components/place";
import { schema } from "@/lib/markdown/schema";
import { serializeMarkdown } from "@/lib/markdown/serializer";
import styles from "./Editor.module.scss";
import { EmojiPicker } from "./EmojiPicker";
import { FormatBar } from "./FormatBar";
import { IconPicker } from "./IconPicker";
import { LinkBubble, type LinkInfo, linkInfo, sameLink } from "./LinkBubble";
import { SlashMenu } from "./SlashMenu";
import {
  documentOf,
  emojiQuery,
  type Formatting,
  formattingOf,
  nodeViews,
  plugins,
  REMOTE,
  type Suggestion,
  sameFormatting,
  sameSuggestion,
  slashQuery,
  type TitleIcon,
  titleIconOf,
} from "./setup";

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
  /**
   * The note's icon, the emoji opening its first line: null without one,
   * undefined when the note takes none (read only, or opening with a list
   * or code).
   */
  icon(): string | null | undefined;
  /** Opens the sheet that chooses the note's icon, under its first line. */
  chooseIcon(): void;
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
  // The ":word" or "/word" before the cursor, and what the keys do while
  // its list shows.
  const [emoji, setEmoji] = useState<Suggestion | null>(null);
  const [slash, setSlash] = useState<Suggestion | null>(null);
  const suggestionKeys = useRef<((event: KeyboardEvent) => boolean) | null>(
    null,
  );
  // The text selected, for the bar over it, shown once the mouse lets go.
  const [formatting, setFormatting] = useState<Formatting | null>(null);
  const [pressing, setPressing] = useState(false);
  // The note's first line as a place for an icon, and the sheet choosing
  // it: where it opens, and whether the text had the focus then.
  const [title, setTitle] = useState<TitleIcon | null>(null);
  const [choosing, setChoosing] = useState<{
    anchor: Anchor;
    refocus: boolean;
  } | null>(null);

  const chooseIcon = useCallback((anchor: Anchor) => {
    const current = view.current;
    if (current?.editable) {
      setChoosing({ anchor, refocus: current.hasFocus() });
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
          const typed = emojiQuery(instance.state);
          setEmoji((current) =>
            sameSuggestion(current, typed) ? current : typed,
          );
          const block = slashQuery(instance.state);
          setSlash((current) =>
            sameSuggestion(current, block) ? current : block,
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
          // A click on the note's icon changes it: the press leaves the cursor where it is, the click opens the sheet
          // (opened on the press, the release would close it at once).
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
            const box = icon.getBoundingClientRect();
            chooseIcon({ bottom: box.bottom, left: box.left, top: box.top });
            return true;
          },
        },
        nodeViews,
        state:
          from ??
          EditorState.create({
            doc: documentOf(initial()),
            plugins: plugins({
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
      setEmoji(null);
      setSlash(null);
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
      icon() {
        const current = view.current;
        return current?.editable
          ? titleIconOf(current.state.doc)?.icon
          : undefined;
      },
      chooseIcon() {
        const current = view.current;
        if (current && titleIconOf(current.state.doc)) {
          const at = current.coordsAtPos(1);
          chooseIcon({ bottom: at.bottom, left: at.left, top: at.top });
        }
      },
    }),
    [chooseIcon],
  );

  return (
    <div className={[styles.editor, className].filter(Boolean).join(" ")}>
      {/* Above the first line, under the mouse. On a touch screen, the
          note's menu offers it. */}
      {editable && title && !title.icon && (
        <button
          aria-expanded={choosing !== null}
          aria-haspopup="dialog"
          className={styles.addIcon}
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            chooseIcon({ bottom: box.bottom, left: box.left, top: box.top });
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
      {(editingLink || (focused && link && !formatting)) && (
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
      {focused && emoji && editable && (
        <EmojiPicker
          getView={() => view.current}
          key={emoji.from}
          keys={suggestionKeys}
          query={emoji}
        />
      )}
      {focused && slash && editable && (
        <SlashMenu
          getView={() => view.current}
          key={slash.from}
          keys={suggestionKeys}
          query={slash}
        />
      )}
      {focused && formatting && editable && !editingLink && !pressing && (
        <FormatBar
          formatting={formatting}
          getView={() => view.current}
          onLink={() => setEditingLink(true)}
        />
      )}
      {choosing && (
        <IconPicker
          anchor={choosing.anchor}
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
