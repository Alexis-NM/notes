"use client";

import Link from "next/link";
import { type CSSProperties, type ReactNode, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { Menu, MenuItem, MenuSeparator } from "@/components/Menu";
import {
  type Folder,
  type NoteSummary,
  notePath,
  splitIcon,
  UNTITLED,
} from "@/lib/notes";
import { useWorkspace } from "./context";
import styles from "./Sidebar.module.scss";
import { setUnfolded } from "./unfolded";

const level = (depth: number) => ({ "--depth": depth }) as CSSProperties;

/** Points at the note open, from the line of its level. */
function Arrow() {
  return (
    <span className={styles.arrow}>
      <svg aria-hidden="true" viewBox="0 0 8 10">
        <path d="M2 1.25 6.25 5 2 8.75" />
      </svg>
    </span>
  );
}

/** The trash in one click under the mouse, then the menu of the row. */
function Actions({
  children,
  label,
  name,
  onTrash,
}: {
  children: ReactNode;
  /** What the trash does, for the button without words. */
  label: string;
  name: string;
  onTrash: () => void;
}) {
  return (
    <span className={styles.actions}>
      <button
        aria-label={`${label} : ${name}`}
        className={styles.quickTrash}
        onClick={onTrash}
        title={label}
        type="button"
      >
        <Icon name="trash" />
      </button>
      <Menu className={styles.more} icon="more" label={`Actions : ${name}`}>
        {children}
      </Menu>
    </span>
  );
}

export function FolderRow({
  children,
  count,
  depth,
  folder,
  onAddFolder,
  onRemove,
  onRename,
  open,
  pointed,
  renaming,
  startRenaming,
}: {
  /** What it holds; null when it is empty. */
  children: ReactNode;
  count: number;
  depth: number;
  folder: Folder;
  onAddFolder: () => void;
  onRemove: () => void;
  onRename: (name: string | null) => void;
  open: boolean;
  /** The note open is in it, out of sight. */
  pointed: boolean;
  renaming: boolean;
  startRenaming: () => void;
}) {
  const { move, newNote } = useWorkspace();
  const newHere = () => {
    setUnfolded(folder.id, true);
    newNote({ folderId: folder.id, parentId: null });
  };
  return (
    <li className={styles.item} style={level(depth)}>
      <div
        className={styles.row}
        data-folder={folder.id}
        data-pointed={pointed || undefined}
      >
        {pointed && <Arrow />}
        {renaming ? (
          <RenameInput initial={folder.name} onDone={onRename} />
        ) : (
          <button
            aria-expanded={open}
            className={styles.folder}
            onClick={() => setUnfolded(folder.id, !open)}
            type="button"
          >
            <Icon className={styles.chevron} name="chevron" />
            <span className={styles.name}>{folder.name}</span>
            {count > 0 && <span className={styles.count}>{count}</span>}
          </button>
        )}
        <Actions
          label="Supprimer le dossier"
          name={folder.name}
          onTrash={onRemove}
        >
          <MenuItem icon="compose" onSelect={newHere}>
            Nouvelle note ici
          </MenuItem>
          <MenuItem
            icon="folderPlus"
            onSelect={() => {
              setUnfolded(folder.id, true);
              onAddFolder();
            }}
          >
            Nouveau sous-dossier
          </MenuItem>
          <MenuItem icon="pencil" onSelect={startRenaming}>
            Renommer
          </MenuItem>
          <MenuItem
            icon="folderMove"
            onSelect={() =>
              move({ id: folder.id, kind: "folder", parentId: folder.parentId })
            }
          >
            Déplacer…
          </MenuItem>
          <MenuSeparator />
          <MenuItem icon="trash" onSelect={onRemove}>
            Supprimer le dossier
          </MenuItem>
        </Actions>
      </div>
      {open &&
        (children ?? (
          // Squares, as on the workbench of ondes.dev: something will be
          // put here.
          <button
            className={styles.vacant}
            data-folder={folder.id}
            onClick={newHere}
            type="button"
          >
            <span>vide : écrire ici</span>
          </button>
        ))}
    </li>
  );
}

export function NoteRow({
  children,
  current,
  depth,
  note,
  onOpen,
  onTrash,
  open,
  pointed,
}: {
  /** The notes inside it; null without any. */
  children: ReactNode;
  current: boolean;
  depth: number;
  note: NoteSummary;
  onOpen: (path: string) => void;
  onTrash: () => void;
  open: boolean;
  /** It is the note open, or holds it out of sight. */
  pointed: boolean;
}) {
  const { move, newNote } = useWorkspace();
  // An emoji opening the title is the note's icon, in the column of the
  // folders' chevrons; the name lines up with theirs.
  const { icon, name } = splitIcon(note.title);
  const title = note.title || UNTITLED;
  return (
    <li className={styles.item} style={level(depth)}>
      <div
        className={styles.row}
        data-bare={!(icon || children) || undefined}
        data-note={note.id}
        data-pointed={pointed || undefined}
      >
        {pointed && <Arrow />}
        {children && (
          <button
            aria-expanded={open}
            aria-label={`Notes dans ${title}`}
            className={styles.unfold}
            onClick={() => setUnfolded(note.id, !open)}
            type="button"
          >
            <Icon className={styles.chevron} name="chevron" />
          </button>
        )}
        <Link
          aria-current={current ? "page" : undefined}
          className={styles.note}
          draggable={false}
          href={notePath(note.id)}
          // Here, not in a new tab.
          onNavigate={(event) => {
            event.preventDefault();
            onOpen(notePath(note.id));
          }}
        >
          {(icon || !children) && <span className={styles.emoji}>{icon}</span>}
          <span className={styles.name} data-untitled={!name || undefined}>
            {name || UNTITLED}
          </span>
        </Link>
        <Actions label="Mettre à la corbeille" name={title} onTrash={onTrash}>
          <MenuItem
            icon="compose"
            onSelect={() => newNote({ folderId: null, parentId: note.id })}
          >
            Nouvelle note à l'intérieur
          </MenuItem>
          <MenuItem
            icon="folderMove"
            onSelect={() =>
              move({
                id: note.id,
                kind: "note",
                place: { folderId: note.folderId, parentId: note.parentId },
              })
            }
          >
            Déplacer…
          </MenuItem>
          <MenuItem icon="trash" onSelect={onTrash}>
            Mettre à la corbeille
          </MenuItem>
        </Actions>
      </div>
      {open && children}
    </li>
  );
}

/** A new folder goes by its name, maybe far down the list: the list follows. */
const show = (field: HTMLInputElement | null) => {
  field?.scrollIntoView({ block: "nearest" });
};

/** The name of a folder being named: Enter or leaving keeps it, Escape does not. */
function RenameInput({
  initial,
  onDone,
}: {
  initial: string;
  onDone: (name: string | null) => void;
}) {
  const [value, setValue] = useState(initial);
  const done = useRef(false);
  const finish = (name: string | null) => {
    if (!done.current) {
      done.current = true;
      onDone(name);
    }
  };
  return (
    <input
      aria-label="Nom du dossier"
      // biome-ignore lint/a11y/noAutofocus: shown to type the name, after "Renommer" or a new folder.
      autoFocus
      className={styles.rename}
      enterKeyHint="done"
      maxLength={80}
      onBlur={() => finish(value)}
      onChange={(event) => setValue(event.target.value)}
      onFocus={(event) => event.target.select()}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          finish(value);
        } else if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          finish(null);
        }
      }}
      ref={show}
      value={value}
    />
  );
}
