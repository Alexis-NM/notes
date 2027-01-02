"use client";

import { useEffect } from "react";
import { colorBars, DARK } from "@/lib/bars";
import {
  applySettings,
  parseSettings,
  SETTINGS_CHANGE,
  SETTINGS_KEY,
} from "@/lib/settings";

/**
 * While the page is there: the settings changed in another tab, and the
 * browser's bars, which follow the system when it turns to night or day.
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
    const system = matchMedia(DARK);
    const onSystem = () => colorBars();
    window.addEventListener("storage", onStorage);
    system.addEventListener("change", onSystem);
    return () => {
      window.removeEventListener("storage", onStorage);
      system.removeEventListener("change", onSystem);
    };
  }, []);
  return null;
}
