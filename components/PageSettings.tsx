"use client";

import { useEffect } from "react";
import { colorBars, colorBarsAgain, DARK } from "@/lib/bars";
import {
  applySettings,
  parseSettings,
  SETTINGS_CHANGE,
  SETTINGS_KEY,
} from "@/lib/settings";

/** When, after coming back: what covered the app takes its time to leave. */
const BACK = [50, 700, 1800];
/** At the first touch after that long, too: not every return is told. */
const DOUBT = 5000;

/**
 * While the page is there: the settings changed in another tab, and the
 * browser's bars, which follow the system when it turns to night or day, and
 * are told their color again when one comes back to the app.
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
    let timers: ReturnType<typeof setTimeout>[] = [];
    let told = 0;
    const onBack = () => {
      if (document.visibilityState === "visible") {
        told = Date.now();
        timers.forEach(clearTimeout);
        timers = BACK.map((ms) => setTimeout(colorBarsAgain, ms));
      }
    };
    const onTouch = () => {
      if (Date.now() - told > DOUBT) {
        told = Date.now();
        colorBarsAgain();
      }
    };
    onBack();
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", onBack);
    window.addEventListener("focus", onBack);
    window.addEventListener("touchstart", onTouch, { passive: true });
    document.addEventListener("visibilitychange", onBack);
    system.addEventListener("change", onSystem);
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", onBack);
      window.removeEventListener("focus", onBack);
      window.removeEventListener("touchstart", onTouch);
      document.removeEventListener("visibilitychange", onBack);
      system.removeEventListener("change", onSystem);
    };
  }, []);
  return null;
}
