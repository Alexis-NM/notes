"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  type CSSProperties,
  type ReactNode,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  createFolder,
  deleteFolder,
  renameFolder,
  restoreNote,
  trashNote,
} from "@/app/notes/actions";
import { Icon } from "@/components/Icon";
import { Label } from "@/components/Label";
import { Menu, MenuItem, MenuLink, MenuSeparator } from "@/components/Menu";
import { Preferences } from "@/components/Preferences";
import {
  cleanName,
  type Folder,
  isFolderName,
  type NoteSummary,
  splitIcon,
  type Tree,
} from "@/lib/notes";
import {
  contents,
  type FolderContent,
  folderPath,
  noteCount,
} from "@/lib/workspace";
import { useTree, useWorkspace } from "./context";
import { useLogOut } from "./logOut";
import styles from "./Sidebar.module.scss";

// The folders left open, kept by the browser.
const OPEN_KEY = "open-folders";

function subscribeOpen(callback: () => void) {
  window.addEventListener(OPEN_KEY, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(OPEN_KEY, callback);
    window.removeEventListener("storage", callback);
  };
}

const readOpen = () => localStorage.getItem(OPEN_KEY) ?? "[]";

function parseIds(value: string): string[] {
  try {
    const ids = JSON.parse(value);
    return Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function setFolderOpen(id: string, open: boolean) {
  const ids = new Set(parseIds(readOpen()));
  if (open) {
    ids.add(id);
  } else {
    ids.delete(id);
  }
  try {
    localStorage.setItem(OPEN_KEY, JSON.stringify([...ids]));
  } catch {
    // Remembered until the page is left.
  }
  window.dispatchEvent(new Event(OPEN_KEY));
}

const NOTE_PATH = /^\/notes\/([0-9a-f-]{36})$/;

/** The id of the note open, from the address. */
function useActiveNote(): string | null {
  return NOTE_PATH.exec(usePathname())?.[1] ?? null;
}

/**
 * The folders and the notes. A folder opens and closes on its row; its menu
 * (the dots, on hover or always on a touch screen) holds the rest.
 */
export function Sidebar() {
  const tree = useTree();
  const { change, closeDrawer, newNote, openSearch, toast } = useWorkspace();
  const leave = useLogOut();
  const pathname = usePathname();
  const active = useActiveNote();
  const map = useMemo(() => contents(tree), [tree]);
  const openIds = useSyncExternalStore(subscribeOpen, readOpen, () => "[]");
  const [renaming, setRenaming] = useState<string | null>(null);

  // The folders leading to the note open are open, whatever was left closed.
  const open = useMemo(() => {
    const ids = new Set(parseIds(openIds));
    const note = tree.notes.find((candidate) => candidate.id === active);
    for (const folder of folderPath(tree.folders, note?.folderId ?? null)) {
      ids.add(folder.id);
    }
    return ids;
  }, [openIds, tree, active]);

  const addFolder = (parentId: string | null) => {
    const folder: Folder = {
      id: crypto.randomUUID(),
      name: "Nouveau dossier",
      parentId,
    };
    change(
      { folder, type: "createFolder" },
      () => createFolder(folder.id, folder.name, parentId),
      "Le dossier n'a pas pu être créé.",
    );
    if (parentId) {
      setFolderOpen(parentId, true);
    }
    setRenaming(folder.id);
  };

  const rename = (folder: Folder, name: string | null) => {
    setRenaming(null);
    if (
      name === null ||
      !isFolderName(name) ||
      cleanName(name) === folder.name
    ) {
      return;
    }
    change(
      { id: folder.id, name: cleanName(name), type: "renameFolder" },
      () => renameFolder(folder.id, name),
      "Le dossier n'a pas pu être renommé.",
    );
  };

  const trash = (note: NoteSummary) => {
    change(
      { id: note.id, type: "trashNote" },
      () => trashNote(note.id),
      "La note n'a pas pu aller à la corbeille.",
    );
    toast("Note mise à la corbeille.", {
      label: "Annuler",
      run: () =>
        change(
          { note, type: "restoreNote" },
          () => restoreNote(note.id),
          "La note n'a pas pu revenir.",
        ),
    });
  };

  const remove = (folder: Folder) => {
    change(
      { id: folder.id, type: "deleteFolder" },
      () => deleteFolder(folder.id),
      "Le dossier n'a pas pu être supprimé.",
    );
    toast(
      noteCount(tree, folder.id) > 0
        ? "Dossier supprimé. Ses notes sont dans la corbeille."
        : "Dossier supprimé.",
    );
  };

  const branch = (content: FolderContent | undefined, depth: number) => (
    <ul className={styles.list}>
      {content?.folders.map((folder) => (
        <FolderRow
          depth={depth}
          folder={folder}
          key={folder.id}
          onAddFolder={() => addFolder(folder.id)}
          onRemove={() => remove(folder)}
          onRename={(name) => rename(folder, name)}
          open={open.has(folder.id)}
          renaming={renaming === folder.id}
          startRenaming={() => setRenaming(folder.id)}
          tree={tree}
        >
          {open.has(folder.id) && branch(map.get(folder.id), depth + 1)}
        </FolderRow>
      ))}
      {content?.notes.map((note) => (
        <NoteRow
          active={note.id === active}
          depth={depth}
          key={note.id}
          note={note}
          onOpen={closeDrawer}
          onTrash={() => trash(note)}
        />
      ))}
    </ul>
  );

  const root = map.get(null);
  const empty = tree.folders.length === 0 && tree.notes.length === 0;

  return (
    <>
      <div className={styles.head}>
        <span className={styles.brand}>
          <Label>Notes</Label>
        </span>
        <button
          aria-label="Rechercher"
          className={styles.icon}
          onClick={openSearch}
          title="Rechercher (⌘K)"
          type="button"
        >
          <Icon name="search" />
        </button>
        <button
          aria-label="Nouvelle note"
          className={styles.icon}
          onClick={() => newNote(null)}
          title="Nouvelle note (⌘⌥N)"
          type="button"
        >
          <Icon name="compose" />
        </button>
      </div>

      <nav aria-label="Notes" className={styles.tree}>
        <div className={styles.group}>
          <h2 className={styles.groupLabel}>dossiers</h2>
          <button
            aria-label="Nouveau dossier"
            className={styles.icon}
            onClick={() => addFolder(null)}
            title="Nouveau dossier"
            type="button"
          >
            <Icon name="folderPlus" />
          </button>
        </div>
        {tree.folders.length > 0 ? (
          branch({ folders: root?.folders ?? [], notes: [] }, 0)
        ) : (
          <p className={styles.hint}>Rangez vos notes dans des dossiers.</p>
        )}

        <div className={styles.group}>
          <h2 className={styles.groupLabel}>notes</h2>
        </div>
        {empty ? (
          <p className={styles.hint}>
            Écrivez : la note se crée et s'enregistre toute seule.
          </p>
        ) : root && root.notes.length > 0 ? (
          branch({ folders: [], notes: root.notes }, 0)
        ) : (
          <p className={styles.hint}>Toutes vos notes sont rangées.</p>
        )}
      </nav>

      <div className={styles.foot}>
        <Link
          aria-current={pathname === "/notes/trash" ? "page" : undefined}
          className={styles.trash}
          href="/notes/trash"
          onClick={closeDrawer}
        >
          <Icon name="trash" />
          <span>Corbeille</span>
          {tree.trashCount > 0 && (
            <span className={styles.count}>{tree.trashCount}</span>
          )}
        </Link>
        <Menu align="start" icon="settings" label="Réglages">
          <Preferences />
          <MenuSeparator />
          <MenuLink href="/notes/security" icon="shield" onSelect={closeDrawer}>
            Sécurité et appareils
          </MenuLink>
          <MenuItem icon="logout" onSelect={leave}>
            Se déconnecter
          </MenuItem>
        </Menu>
      </div>
    </>
  );
}

const indent = (depth: number) => ({ "--depth": depth }) as CSSProperties;

function FolderRow({
  children,
  depth,
  folder,
  onAddFolder,
  onRemove,
  onRename,
  open,
  renaming,
  startRenaming,
  tree,
}: {
  children: ReactNode;
  depth: number;
  folder: Folder;
  onAddFolder: () => void;
  onRemove: () => void;
  onRename: (name: string | null) => void;
  open: boolean;
  renaming: boolean;
  startRenaming: () => void;
  tree: Tree;
}) {
  const { move, newNote } = useWorkspace();
  const count = noteCount(tree, folder.id);
  return (
    <li>
      <div className={styles.row} style={indent(depth)}>
        {renaming ? (
          <RenameInput initial={folder.name} onDone={onRename} />
        ) : (
          <button
            aria-expanded={open}
            className={styles.folder}
            onClick={() => setFolderOpen(folder.id, !open)}
            type="button"
          >
            <Icon className={styles.chevron} name="chevron" />
            <span className={styles.name}>{folder.name}</span>
            {count > 0 && <span className={styles.count}>{count}</span>}
          </button>
        )}
        <Menu
          className={styles.more}
          icon="more"
          label={`Actions du dossier ${folder.name}`}
        >
          <MenuItem icon="compose" onSelect={() => newNote(folder.id)}>
            Nouvelle note ici
          </MenuItem>
          <MenuItem icon="folderPlus" onSelect={onAddFolder}>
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
          <MenuItem
            confirm={
              count > 0
                ? `Supprimer, ${count} note${count > 1 ? "s" : ""} à la corbeille`
                : "Confirmer la suppression"
            }
            icon="trash"
            onSelect={onRemove}
          >
            Supprimer le dossier
          </MenuItem>
        </Menu>
      </div>
      {children}
    </li>
  );
}

function NoteRow({
  active,
  depth,
  note,
  onOpen,
  onTrash,
}: {
  active: boolean;
  depth: number;
  note: NoteSummary;
  onOpen: () => void;
  onTrash: () => void;
}) {
  const { move } = useWorkspace();
  // An emoji opening the title is the note's icon, in the column of the
  // folders' chevrons; the name lines up with theirs.
  const { icon, name } = splitIcon(note.title);
  return (
    <li>
      <div className={styles.row} style={indent(depth)}>
        <Link
          aria-current={active ? "page" : undefined}
          className={styles.note}
          href={`/notes/${note.id}`}
          onClick={onOpen}
        >
          <span className={styles.icon}>{icon}</span>
          {name ? (
            <span className={styles.name}>{name}</span>
          ) : (
            <span className={`${styles.name} ${styles.untitled}`}>
              Sans titre
            </span>
          )}
        </Link>
        <Menu
          className={styles.more}
          icon="more"
          label={`Actions de la note ${note.title || "sans titre"}`}
        >
          <MenuItem
            icon="folderMove"
            onSelect={() =>
              move({ folderId: note.folderId, id: note.id, kind: "note" })
            }
          >
            Déplacer…
          </MenuItem>
          <MenuItem icon="trash" onSelect={onTrash}>
            Mettre à la corbeille
          </MenuItem>
        </Menu>
      </div>
    </li>
  );
}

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
      value={value}
    />
  );
}

/** While the tree arrives: the head, and the place of a few rows. */
export function SidebarSkeleton() {
  return (
    <>
      <div className={styles.head}>
        <span className={styles.brand}>
          <Label>Notes</Label>
        </span>
      </div>
      <div aria-hidden="true" className={styles.skeleton}>
        <span />
        <span />
        <span />
        <span />
      </div>
    </>
  );
}
