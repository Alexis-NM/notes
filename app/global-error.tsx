"use client";

import "@/styles/globals.scss";
import styles from "./notes/status.module.scss";

/**
 * A failure above every page, the root layout included (error.tsx files
 * cannot catch it): said plainly, with a way to try again.
 */
export default function GlobalError({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <html lang="fr">
      <body>
        <title>Notes</title>
        <main className={styles.page}>
          <h1 className={styles.title}>La page n'a pas pu s'afficher.</h1>
          <p className={styles.text}>
            Ce qui a été écrit sur cet appareil y reste gardé.{" "}
            <button className={styles.retry} onClick={retry} type="button">
              Réessayer
            </button>
          </p>
        </main>
      </body>
    </html>
  );
}
