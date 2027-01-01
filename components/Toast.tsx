"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./Toast.module.scss";

interface Toast {
  action?: {
    label: string;
    /** When the message goes, or gives way to another, without the action. */
    otherwise?: () => void;
    run: () => void;
  };
  id: number;
  message: string;
}

/** How long a message stays: longer when there is something to undo. */
const STAY = { action: 8000, message: 3000 };

/**
 * A short message at the bottom of the screen, with an action when there is
 * one to undo: `[region, show, clear]`. It waits while the mouse or the focus
 * is on it. The region is always there, so that screen readers announce what
 * appears in it.
 */
export function useToast() {
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The way out of the message shown, if its action is never run. */
  const otherwise = useRef<(() => void) | undefined>(undefined);
  const button = useRef<HTMLButtonElement>(null);

  const clear = useCallback(() => {
    clearTimeout(timer.current);
    const last = otherwise.current;
    otherwise.current = undefined;
    setToast(null);
    last?.();
  }, []);

  const countDown = useCallback(
    (stay: number) => {
      clearTimeout(timer.current);
      timer.current = setTimeout(clear, stay);
    },
    [clear],
  );

  const show = useCallback(
    (message: string, action?: Toast["action"]) => {
      clear();
      setToast({ action, id: Date.now(), message });
      otherwise.current = action?.otherwise;
      countDown(action ? STAY.action : STAY.message);
    },
    [clear, countDown],
  );

  // What was pressed from the keyboard may have gone with what it deleted,
  // and the focus with it: undoing it is then one key away.
  useEffect(() => {
    if (
      toast?.action &&
      document.activeElement === document.body &&
      document.documentElement.dataset.keyboard !== undefined
    ) {
      button.current?.focus();
    }
  }, [toast]);

  const hold = () => clearTimeout(timer.current);
  const release = () => toast && countDown(STAY.message);

  const region = (
    <div aria-live="polite" className={styles.region} role="status">
      {toast && (
        // biome-ignore lint/a11y/noStaticElementInteractions: it waits while one looks at it; nothing to press but its button.
        <div
          className={styles.toast}
          key={toast.id}
          onBlur={release}
          onFocus={hold}
          onPointerEnter={hold}
          onPointerLeave={release}
        >
          <span>{toast.message}</span>
          {toast.action && (
            <button
              className={styles.action}
              onClick={() => {
                otherwise.current = undefined;
                clear();
                toast.action?.run();
              }}
              ref={button}
              type="button"
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );

  return [region, show, clear] as const;
}
