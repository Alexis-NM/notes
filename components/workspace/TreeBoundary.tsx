"use client";

import { catchError, type ErrorInfo } from "next/error";
import styles from "./Sidebar.module.scss";

/**
 * The tree is read by the layout, which app/notes/error.tsx does not wrap:
 * when it cannot be read (the database unreachable, most often), the
 * sidebar says so and offers to try again, while the note stays.
 */
export const SidebarBoundary = catchError(
  (_props: object, { retry }: ErrorInfo) => (
    <>
      <div className={styles.head}>
        <span className={styles.brand}>notes</span>
      </div>
      <div className={styles.failed} role="alert">
        <p>Les dossiers n'ont pas pu être chargés.</p>
        <button onClick={() => retry()} type="button">
          Réessayer
        </button>
      </div>
    </>
  ),
);

/** The dialogs that read the tree show nothing then: the sidebar says it. */
export const DialogsBoundary = catchError(() => null);
