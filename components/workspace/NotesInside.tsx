"use client";

import Link from "next/link";
import { Icon } from "@/components/Icon";
import { notePath, splitIcon, UNTITLED } from "@/lib/notes";
import { useTree, useWorkspace } from "./context";
import styles from "./NotesInside.module.scss";

/**
 * Under a note, those inside it, in the order of the sidebar: only those the
 * text does not already link, so that none is out of reach, and none shows
 * twice.
 */
export function NotesInside({
  id,
  linked,
}: {
  id: string;
  linked: ReadonlySet<string>;
}) {
  const tree = useTree();
  const { newNote } = useWorkspace();
  const inside = tree.notes.filter(
    (note) => note.parentId === id && !linked.has(note.id),
  );
  if (inside.length === 0) {
    return null;
  }
  return (
    <section
      aria-label="Notes dans cette note"
      className={styles.inside}
      data-after=""
    >
      <h2 className={styles.heading}>dans cette note</h2>
      <ul className={styles.list}>
        {inside.map((note) => {
          const { icon, name } = splitIcon(note.title);
          return (
            <li key={note.id}>
              <Link className={styles.note} href={notePath(note.id)}>
                <span className={styles.icon}>
                  {icon ?? <Icon name="noteLink" />}
                </span>
                <span className={styles.name}>{name || UNTITLED}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <button
        className={styles.add}
        onClick={() => newNote({ folderId: null, parentId: id })}
        type="button"
      >
        <Icon name="plus" />
        Nouvelle note ici
      </button>
    </section>
  );
}
