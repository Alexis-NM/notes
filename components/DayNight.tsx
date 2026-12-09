"use client";

import { useSyncExternalStore } from "react";
import { subscribeSettings, updateSettings } from "@/lib/settings";
import styles from "./DayNight.module.scss";

const DARK = "(prefers-color-scheme: dark)";

/** Night: chosen, or the system's while nothing is (styles/globals.scss). */
function isNight() {
  const theme = document.documentElement.dataset.theme;
  return theme === "dark" || (theme !== "light" && matchMedia(DARK).matches);
}

function subscribe(onChange: () => void) {
  const system = matchMedia(DARK);
  system.addEventListener("change", onChange);
  const unsubscribe = subscribeSettings(onChange);
  return () => {
    system.removeEventListener("change", onChange);
    unsubscribe();
  };
}

// A quarter turn, remembered: from then on the system is no longer
// followed. The page dims in one cross-fade around the knob, which keeps
// turning in front of it (styles/globals.scss).
function turn() {
  const theme = isNight() ? "light" : "dark";
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!still && "startViewTransition" in document) {
    document.startViewTransition(() => updateSettings({ theme }));
  } else {
    updateSettings({ theme });
  }
}

/**
 * The day and night knob of ondes.dev (its components/JourNuit.tsx), the
 * same drawing, smaller and without its words: two notches, day at twelve
 * o'clock and night at three, like a Braun radio's selector. Its position is
 * drawn by the CSS from the theme on <html>, so it is right from the first
 * paint.
 */
export function DayNight() {
  const night = useSyncExternalStore(subscribe, isNight, () => false);
  return (
    <button
      aria-checked={night}
      aria-label="Nuit"
      className={styles.dayNight}
      onClick={turn}
      role="switch"
      title="Jour ou nuit"
      type="button"
    >
      <svg aria-hidden="true" className={styles.knob} viewBox="-24 -24 48 48">
        <path className={styles.travel} d="M0 -21.5 A21.5 21.5 0 0 1 21.5 0" />
        <path className={styles.notches} d="M0 -23.5 V-19.5 M19.5 0 H23.5" />
        <g className={styles.dial}>
          <circle className={styles.body} r="16" />
          <circle className={styles.knurl} r="15.1" />
          <path className={styles.pointer} d="M0 -5 V-12" />
        </g>
      </svg>
    </button>
  );
}
