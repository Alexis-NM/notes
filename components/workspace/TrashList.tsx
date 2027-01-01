"use client";

import Link from "next/link";
import { useOptimistic, useTransition } from "react";
import {
  deleteForever,
  eraseNotes,
  restoreNote,
  undoDelete,
} from "@/app/notes/actions";
import { notePath, type TrashedNote, UNTITLED } from "@/lib/notes";
import { useWorkspace } from "./context";
import { PageBar } from "./PageBar";
import styles from "./TrashList.module.scss";

const day = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long" });

/** What went to the trash inside a note: ", avec les 2 notes qu'elle contient". */
const withInside = (inside: number) =>
  inside > 0
    ? `, avec ${inside === 1 ? "la note qu'elle contient" : `les ${inside} notes qu'elle contient`}`
    : "";

/**
 * The trash: restore a note, delete it for good, or empty it all. A
 * deletion is erased once its message, which can take it back, has gone.
 */
export function TrashList({ notes }: { notes: TrashedNote[] | null }) {
  const { change, toast } = useWorkspace();
  const [, startTransition] = useTransition();
  const [shown, hide] = useOptimistic<TrashedNote[], string | null>(
    notes ?? [],
    (current, id) =>
      id === null ? [] : current.filter((note) => note.id !== id),
  );

  const restore = (note: TrashedNote) => {
    startTransition(() => hide(note.id));
    change(
      { notes: [note], type: "restoreNote" },
      () => restoreNote(note.id),
      "La note n'a pas pu revenir.",
    );
  };

  const takeBack = (gone: string[]) =>
    startTransition(async () => {
      try {
        await undoDelete(gone);
      } catch {
        // Nothing has erased them yet: the same ones can be asked for again.
        toast("Ce qui a été supprimé n'a pas pu revenir.", {
          label: "Réessayer",
          run: () => takeBack(gone),
        });
      }
    });

  /** One note, or all of them with null. */
  const destroy = (id: string | null) => {
    startTransition(async () => {
      hide(id);
      try {
        const gone = await deleteForever(id);
        toast(id ? "Note supprimée pour de bon." : "Corbeille vidée.", {
          label: "Annuler",
          otherwise: () => void eraseNotes(gone).catch(() => {}),
          run: () => takeBack(gone),
        });
      } catch {
        toast(
          id
            ? "La note n'a pas pu être supprimée."
            : "La corbeille n'a pas pu être vidée.",
        );
      }
    });
  };

  return (
    <div className={styles.page}>
      <PageBar title={<h1>Corbeille</h1>}>
        {shown.length > 0 && (
          <button
            className={styles.empty}
            onClick={() => destroy(null)}
            type="button"
          >
            Vider la corbeille
          </button>
        )}
      </PageBar>
      <main aria-busy={notes === null} className={styles.main}>
        <p className={styles.lead}>
          Les notes supprimées y restent 30 jours, puis disparaissent.
        </p>
        {notes !== null && shown.length === 0 && (
          <p className={styles.none}>La corbeille est vide.</p>
        )}
        {shown.length > 0 && (
          <ul className={styles.list}>
            {shown.map((note) => (
              <li className={styles.item} key={note.id}>
                <Link className={styles.title} href={notePath(note.id)}>
                  {note.title || (
                    <span className={styles.untitled}>{UNTITLED}</span>
                  )}
                </Link>
                <time
                  className={styles.date}
                  dateTime={new Date(note.deletedAt).toISOString()}
                  suppressHydrationWarning
                >
                  supprimée le {day.format(note.deletedAt)}
                  {withInside(note.inside)}
                </time>
                <div className={styles.actions}>
                  <button
                    aria-label={`Restaurer : ${note.title || UNTITLED}`}
                    className={styles.action}
                    onClick={() => restore(note)}
                    type="button"
                  >
                    Restaurer
                  </button>
                  <button
                    aria-label={`Supprimer pour de bon : ${note.title || UNTITLED}`}
                    className={styles.action}
                    onClick={() => destroy(note.id)}
                    title="Supprimer pour de bon"
                    type="button"
                  >
                    Supprimer
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
