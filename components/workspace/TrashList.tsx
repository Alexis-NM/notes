"use client";

import Link from "next/link";
import { useOptimistic, useTransition } from "react";
import {
  deleteNoteForever,
  emptyTrash,
  restoreNote,
} from "@/app/notes/actions";
import { ConfirmButton } from "@/components/ConfirmButton";
import type { TrashedNote } from "@/lib/notes";
import { useWorkspace } from "./context";
import { PageBar } from "./PageBar";
import styles from "./TrashList.module.scss";

const day = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long" });

/** The trash: restore a note, delete it for good, or empty it all. */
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
      { note, type: "restoreNote" },
      () => restoreNote(note.id),
      "La note n'a pas pu revenir.",
    );
  };

  const destroy = (note: TrashedNote) => {
    startTransition(async () => {
      hide(note.id);
      try {
        await deleteNoteForever(note.id);
      } catch {
        toast("La note n'a pas pu être supprimée.");
      }
    });
  };

  const empty = () => {
    startTransition(async () => {
      hide(null);
      try {
        await emptyTrash();
      } catch {
        toast("La corbeille n'a pas pu être vidée.");
      }
    });
  };

  return (
    <div className={styles.page}>
      <PageBar title={<h1>Corbeille</h1>}>
        {shown.length > 0 && (
          <ConfirmButton
            className={styles.empty}
            confirm="Tout supprimer pour de bon ?"
            onConfirm={empty}
          >
            Vider la corbeille
          </ConfirmButton>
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
                <Link className={styles.title} href={`/notes/${note.id}`}>
                  {note.title || (
                    <span className={styles.untitled}>Sans titre</span>
                  )}
                </Link>
                <time
                  className={styles.date}
                  dateTime={new Date(note.deletedAt).toISOString()}
                  suppressHydrationWarning
                >
                  supprimée le {day.format(note.deletedAt)}
                </time>
                <div className={styles.actions}>
                  <button
                    className={styles.action}
                    onClick={() => restore(note)}
                    type="button"
                  >
                    Restaurer
                  </button>
                  <ConfirmButton
                    className={styles.action}
                    confirm="Pour de bon ?"
                    onConfirm={() => destroy(note)}
                  >
                    Supprimer
                  </ConfirmButton>
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
