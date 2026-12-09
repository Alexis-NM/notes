"use client";

import type { ReactNode } from "react";
import { DayNight } from "@/components/DayNight";
import { Icon } from "@/components/Icon";
import { useWorkspace } from "./context";
import styles from "./PageBar.module.scss";

/**
 * The bar above a note or the trash: the button of the sidebar (a drawer on
 * a phone), where one is, the day and night knob, and the page's actions.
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
      <DayNight />
      <div className={styles.actions}>{children}</div>
    </header>
  );
}
