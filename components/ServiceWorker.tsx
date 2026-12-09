"use client";

import { useEffect } from "react";

/**
 * Registers public/sw.js, which keeps the public page and its files for when
 * the network is gone. Not in development, where its files keep their names
 * from one change to the next: a worker left by `bun start` on the same
 * address would serve stale code, so it is removed.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) {
      return;
    }
    if (process.env.NODE_ENV !== "production") {
      navigator.serviceWorker.getRegistrations().then((registrations) => {
        for (const registration of registrations) {
          void registration.unregister();
        }
      });
      return;
    }
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(() => {
        // Without it, the site works online.
      });
  }, []);
  return null;
}
