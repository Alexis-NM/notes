"use client";

import { useCallback, useRef, useState } from "react";
import styles from "./Toast.module.scss";

interface Toast {
  action?: { label: string; run: () => void };
  id: number;
  message: string;
}

/**
 * A short message at the bottom of the screen, with an action when there is
 * one to undo: `[region, show]`. The region is always there, so that screen
 * readers announce what appears in it.
 */
export function useToast() {
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const show = useCallback((message: string, action?: Toast["action"]) => {
    clearTimeout(timer.current);
    const id = Date.now();
    setToast({ action, id, message });
    timer.current = setTimeout(
      () => setToast((current) => (current?.id === id ? null : current)),
      action ? 8000 : 3000,
    );
  }, []);

  const region = (
    <div aria-live="polite" className={styles.region} role="status">
      {toast && (
        <div className={styles.toast} key={toast.id}>
          <span>{toast.message}</span>
          {toast.action && (
            <button
              className={styles.action}
              onClick={() => {
                toast.action?.run();
                setToast(null);
              }}
              type="button"
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );

  return [region, show] as const;
}
