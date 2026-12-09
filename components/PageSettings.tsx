"use client";

import { useEffect } from "react";
import {
  applySettings,
  parseSettings,
  SETTINGS_CHANGE,
  SETTINGS_KEY,
} from "@/lib/settings";

/**
 * Once the page is there: the color of the browser's bars, as the theme
 * chosen (the script of app/layout.tsx runs before those tags exist), and
 * the settings changed in another tab.
 */
export function PageSettings() {
  useEffect(() => {
    applySettings(parseSettings(localStorage.getItem(SETTINGS_KEY)));
    const onStorage = (event: StorageEvent) => {
      if (event.key === SETTINGS_KEY) {
        applySettings(parseSettings(event.newValue));
        // Then what follows them reads them from the page (subscribeSettings).
        window.dispatchEvent(new Event(SETTINGS_CHANGE));
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  return null;
}
