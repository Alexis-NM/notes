"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { createFolder, renameFolder } from "@/app/notes/actions";
import { Icon } from "@/components/Icon";
import { Label } from "@/components/Label";
import { Menu, MenuItem, MenuLink, MenuSeparator } from "@/components/Menu";
import { Preferences } from "@/components/Preferences";
import {
  cleanName,
  type Folder,
  isFolderName,
  noteIdOf,
  ROOT,
  type Tree,
} from "@/lib/notes";
import {
  type Content,
  contents,
  noteCounts,
  pathTo,
  wholeNote,
} from "@/lib/workspace";
import { useTreeIfRead, useWorkspace } from "./context";
import { useDeletions } from "./deletions";
import { useLogOut } from "./logOut";
import styles from "./Sidebar.module.scss";
import { FolderRow, NoteRow } from "./SidebarRows";
import { foldAll, reveal, useUnfolded } from "./unfolded";
import { useRowDrag } from "./useRowDrag";

/**
 * The folders and the notes. A folder folds and unfolds on its row, a note
 * holding others on its chevron; the menu of a row (the dots, on hover or
 * always on a touch screen) holds the rest, and a row dragged goes where it
 * is dropped. The note open has an arrow, which shows the folder it is in
 * while that one is folded.
 */
export function Sidebar() {
  const tree = useTreeIfRead();
  return tree === "unread" ? <Unreadable /> : <Folders tree={tree} />;
}

/** The tree could not be read: the note shows all the same. */
function Unreadable() {
  const router = useRouter();
  const [trying, startTransition] = useTransition();
  return (
    <>
      <div className={styles.head}>
        <span className={styles.brand}>
          <Label>Notes</Label>
        </span>
      </div>
      <div className={styles.failed} role="alert">
        <p>Les dossiers n'ont pas pu être chargés.</p>
        <button
          disabled={trying}
          onClick={() => startTransition(() => router.refresh())}
          type="button"
        >
          Réessayer
        </button>
      </div>
    </>
  );
}

function Folders({ tree }: { tree: Tree }) {
  const { change, closeDrawer, goTo, newNote, opening, openSearch } =
    useWorkspace();
  const { remove, trash } = useDeletions();
  const leave = useLogOut();
  const pathname = usePathname();
  const active = opening ?? noteIdOf(pathname);
  const map = useMemo(() => contents(tree), [tree]);
  const counts = useMemo(() => noteCounts(tree), [tree]);
  const unfolded = useUnfolded();
  const [renaming, setRenaming] = useState<string | null>(null);
  const grab = useRowDrag(tree);

  // The way to the note open: its folders, then the notes it is inside.
  const note = tree.notes.find((candidate) => candidate.id === active);
  const way = useMemo(
    () => (note ? pathTo(tree, note).map((step) => step.id) : []),
    [tree, note],
  );
  const wayKey = way.join(" ");
  useEffect(() => {
    if (active && note) {
      reveal(active, wayKey ? wayKey.split(" ") : []);
    }
  }, [active, note, wayKey]);
  // Where its arrow stands: on it, or on the first thing folded over it.
  const pointed = note && (way.find((id) => !unfolded.has(id)) ?? note.id);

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

  const branch = (content: Content, depth: number) => (
    <ul className={styles.list}>
      {content.folders.map((folder) => {
        const inside = map.get(folder.id);
        return (
          <FolderRow
            count={counts.get(folder.id) ?? 0}
            depth={depth}
            folder={folder}
            key={folder.id}
            onAddFolder={() => addFolder(folder.id)}
            onRemove={() => remove(tree, folder)}
            onRename={(name) => rename(folder, name)}
            open={unfolded.has(folder.id)}
            pointed={pointed === folder.id}
            renaming={renaming === folder.id}
            startRenaming={() => setRenaming(folder.id)}
          >
            {inside && inside.folders.length + inside.notes.length > 0
              ? branch(inside, depth + 1)
              : null}
          </FolderRow>
        );
      })}
      {content.notes.map((held) => {
        const inside = map.get(held.id);
        return (
          <NoteRow
            current={held.id === active}
            depth={depth}
            key={held.id}
            note={held}
            onOpen={goTo}
            onTrash={() => trash(wholeNote(tree.notes, held.id))}
            open={unfolded.has(held.id)}
            pointed={pointed === held.id}
          >
            {inside ? branch(inside, depth + 1) : null}
          </NoteRow>
        );
      })}
    </ul>
  );

  const root = map.get(null) ?? { folders: [], notes: [] };
  const empty = tree.folders.length === 0 && tree.notes.length === 0;

  return (
    <>
      <div className={styles.head}>
        <button
          className={styles.brand}
          onClick={() => newNote(ROOT)}
          title="Nouvelle note, hors des dossiers"
          type="button"
        >
          <Label>Notes</Label>
        </button>
        <button
          aria-label="Rechercher"
          className={styles.tool}
          onClick={openSearch}
          title="Rechercher (⌘K)"
          type="button"
        >
          <Icon name="search" />
        </button>
        <button
          aria-label="Nouvelle note"
          className={styles.tool}
          onClick={() => newNote()}
          title="Nouvelle note, au même endroit (⌘⌥N)"
          type="button"
        >
          <Icon name="compose" />
        </button>
      </div>

      {/* A row dragged; "Déplacer…", in its menu, does the same from the
          keyboard. */}
      <nav aria-label="Notes" className={styles.tree} onPointerDown={grab}>
        <div className={styles.group}>
          <h2 className={styles.groupLabel}>
            <button
              onClick={foldAll}
              title="Fermer tous les dossiers"
              type="button"
            >
              dossiers
            </button>
          </h2>
          <button
            aria-label="Nouveau dossier"
            className={styles.tool}
            onClick={() => addFolder(null)}
            title="Nouveau dossier"
            type="button"
          >
            <Icon name="folderPlus" />
          </button>
        </div>
        {root.folders.length > 0 ? (
          branch({ folders: root.folders, notes: [] }, 0)
        ) : (
          <p className={styles.hint}>Rangez vos notes dans des dossiers.</p>
        )}

        <div className={styles.group}>
          <h2 className={styles.groupLabel} data-marked="">
            notes
          </h2>
        </div>
        {root.notes.length > 0 ? (
          branch({ folders: [], notes: root.notes }, 0)
        ) : (
          <p className={styles.hint}>
            {empty
              ? "Écrivez : la note se crée et s'enregistre toute seule."
              : "Toutes vos notes sont rangées."}
          </p>
        )}
      </nav>

      <div className={styles.foot}>
        <Link
          aria-current={pathname === "/notes/trash" ? "page" : undefined}
          aria-label="Corbeille"
          className={styles.tool}
          href="/notes/trash"
          onClick={closeDrawer}
          title={
            tree.trashCount > 0
              ? `Corbeille (${tree.trashCount})`
              : "Corbeille, vide"
          }
        >
          <Icon name="trash" />
        </Link>
        <Menu align="start" icon="settings" label="Réglages">
          <Preferences />
          <MenuSeparator />
          <MenuLink href="/notes/import" icon="download" onSelect={closeDrawer}>
            Importer de Notion
          </MenuLink>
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
