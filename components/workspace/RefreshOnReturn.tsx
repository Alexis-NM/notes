"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Long enough to skip a glance elsewhere, short enough to catch a change made on the phone. */
const MIN_AWAY_MS = 2000;

/**
 * Reads the page again when coming back to it (the PWA reopened, the tab or
 * the window brought back): a note or a folder changed on another device
 * shows. One read per return; no polling, which would keep the database
 * awake. From backlog.ondes.dev.
 */
export function RefreshOnReturn() {
  const router = useRouter();

  useEffect(() => {
    let awaySince: number | null = null;
    const leave = () => {
      awaySince ??= Date.now();
    };
    const come = () => {
      if (document.visibilityState !== "visible" || awaySince === null) {
        return;
      }
      const away = Date.now() - awaySince;
      awaySince = null;
      if (away >= MIN_AWAY_MS) {
        router.refresh();
      }
    };
    const onVisibility = () =>
      document.visibilityState === "hidden" ? leave() : come();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", leave);
    window.addEventListener("focus", come);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", leave);
      window.removeEventListener("focus", come);
    };
  }, [router]);

  return null;
}
