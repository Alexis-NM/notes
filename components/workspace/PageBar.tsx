"use client";

import type { ReactNode } from "react";
import { DayNight } from "@/components/DayNight";
import { Icon } from "@/components/Icon";
import { useWorkspace } from "./context";
import styles from "./PageBar.module.scss";

/**
 * The bar above a note or the trash: the button of the sidebar (a drawer on
 * a phone), the page's actions, and in the corner, always at the same
 * place, the day and night knob.
 */
export function PageBar({
  children,
  title,
}: {
  children?: ReactNode;
  title?: ReactNode;
}) {
  const { toggleSidebar } = useWorkspace();
  return (
    <header className={styles.bar}>
      <button
        aria-label="Afficher ou masquer les notes"
        className={styles.toggle}
        onClick={toggleSidebar}
        title="Notes (⌘\)"
        type="button"
      >
        <Icon className={styles.phone} name="menu" />
        <Icon className={styles.computer} name="sidebar" />
      </button>
      <div className={styles.title}>{title}</div>
      <div className={styles.actions}>{children}</div>
      <DayNight />
    </header>
  );
}
