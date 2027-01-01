import type { SaveStatus as Status } from "@/lib/saver";
import styles from "./SaveStatus.module.scss";

type Mark = "none" | "check" | "off" | "alert";

/** What the bar shows of the saving: its words, and the mark in the cloud. */
function saveState(
  status: Status,
  offline: boolean,
  edited: boolean,
): { label: string; mark: Mark } | null {
  switch (status) {
    case "conflict":
      return {
        label: "Conflit : la note n'est plus enregistrée",
        mark: "alert",
      };
    case "outdated":
    case "tooLong":
      return {
        label: "Non enregistré · gardé sur cet appareil",
        mark: "alert",
      };
    case "trashed":
      // Said above the note, with what to do.
      return null;
    case "retrying":
      if (!offline) {
        return {
          label: "Le serveur ne répond pas · gardé sur cet appareil",
          mark: "off",
        };
      }
  }
  if (offline) {
    return {
      label: edited ? "Hors ligne · gardé sur cet appareil" : "Hors ligne",
      mark: "off",
    };
  }
  if (!edited) {
    return null;
  }
  return status === "saved"
    ? { label: "Enregistré", mark: "check" }
    : { label: "Enregistrement…", mark: "none" };
}

/** The cloud, drawn like the icons of components/Icon.tsx. */
const CLOUD =
  "M6.75 18.5A3.5 3.5 0 0 1 6.28 11.53A5 5 0 1 1 16.23 10.53A4 4 0 1 1 16.75 18.5z";

const MARKS: Record<Mark, string | null> = {
  none: null,
  check: "M9.5 14.25l2 2 3.5-3.5",
  off: "M4.5 5l15 15",
  alert: "M12 11.25v2.5M12 16h.01",
};

/**
 * The saving, as a cloud in the bar: empty while what is typed waits, a
 * check once the server has it, struck through offline. Its words show on
 * hover and are read by screen readers.
 */
export function SaveStatus({
  edited,
  offline,
  status,
}: {
  edited: boolean;
  offline: boolean;
  status: Status;
}) {
  const state = saveState(status, offline, edited);
  if (!state) {
    return null;
  }
  const mark = MARKS[state.mark];
  return (
    <span
      aria-label={state.label}
      className={styles.status}
      role="img"
      title={state.label}
    >
      <svg
        aria-hidden="true"
        fill="none"
        height="1em"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.5}
        viewBox="0 0 24 24"
        width="1em"
      >
        <path d={CLOUD} />
        {mark && (
          <path
            className={styles.mark}
            d={mark}
            key={state.mark}
            strokeWidth={state.mark === "alert" ? 2 : 1.5}
          />
        )}
      </svg>
    </span>
  );
}
