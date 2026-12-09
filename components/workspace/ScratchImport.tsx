"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { saveNote } from "@/app/notes/actions";
import { SCRATCH_KEY } from "@/components/Scratch";
import { titleOf } from "@/lib/notes";
import { useWorkspace } from "./context";
import styles from "./ScratchImport.module.scss";

const LATER = "scratch-later";
const CHANGE = "scratch-change";

function subscribe(callback: () => void) {
  window.addEventListener(CHANGE, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(CHANGE, callback);
    window.removeEventListener("storage", callback);
  };
}

const readScratch = () => localStorage.getItem(SCRATCH_KEY) ?? "";
const readLater = () => sessionStorage.getItem(LATER) === "1";

/**
 * The note of the public page, written on this device before logging in:
 * offered as a private note, once per visit.
 */
export function ScratchImport() {
  const router = useRouter();
  const { noteSaved, toast } = useWorkspace();
  const scratch = useSyncExternalStore(subscribe, readScratch, () => "");
  const later = useSyncExternalStore(subscribe, readLater, () => true);
  const [busy, setBusy] = useState(false);

  if (!scratch.trim() || later) {
    return null;
  }

  const take = async () => {
    setBusy(true);
    const id = crypto.randomUUID();
    try {
      const result = await saveNote({
        content: scratch,
        folderId: null,
        id,
        version: 0,
      });
      if (result.status !== "saved") {
        throw new Error(result.status);
      }
      localStorage.removeItem(SCRATCH_KEY);
      window.dispatchEvent(new Event(CHANGE));
      noteSaved({
        folderId: null,
        id,
        title: result.title,
        updatedAt: result.updatedAt,
      });
      router.push(`/notes/${id}`);
    } catch {
      toast("Le brouillon n'a pas pu être ajouté à vos notes.");
    } finally {
      setBusy(false);
    }
  };

  const title = titleOf(scratch);
  return (
    <section
      aria-label="Brouillon de la page blanche"
      className={styles.banner}
    >
      <p className={styles.text}>
        La page blanche de cet appareil garde un brouillon
        {title ? <> : « {title} »</> : null}.
      </p>
      <div className={styles.actions}>
        <button
          className={styles.take}
          disabled={busy}
          onClick={take}
          type="button"
        >
          L'ajouter à mes notes
        </button>
        <button
          className={styles.later}
          onClick={() => {
            sessionStorage.setItem(LATER, "1");
            window.dispatchEvent(new Event(CHANGE));
          }}
          type="button"
        >
          Plus tard
        </button>
      </div>
    </section>
  );
}
