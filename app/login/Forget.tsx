"use client";

import { useEffect } from "react";

/**
 * Reached from the private notes (a session ended, on this device or from
 * another): the page is loaded afresh, so that the notes the app kept in
 * memory for Back (Next.js hides the pages left rather than dropping them)
 * are gone.
 */
export function Forget() {
  useEffect(() => {
    if (sessionStorage.getItem("private")) {
      sessionStorage.removeItem("private");
      location.reload();
    }
  }, []);
  return null;
}
