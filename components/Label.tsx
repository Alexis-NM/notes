import type { ComponentProps } from "react";
import styles from "./Label.module.scss";

/**
 * The label tape of ondes.dev (its components/Etiquette.tsx), for the name
 * of the tool and nothing else: white letters on black tape, in capitals,
 * on one line. The text stays as written for screen readers.
 */
export function Label({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      className={[styles.label, className].filter(Boolean).join(" ")}
      {...props}
    />
  );
}
