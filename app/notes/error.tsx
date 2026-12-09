"use client";

import styles from "./status.module.scss";

/** The notes could not be read: the database asleep or unreachable, most often. */
export default function NotesError({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Les notes n'ont pas pu être chargées.</h1>
      <p className={styles.text}>
        Ce qui a été écrit sur cet appareil y reste gardé.{" "}
        <button className={styles.retry} onClick={retry} type="button">
          Réessayer
        </button>
      </p>
    </main>
  );
}
