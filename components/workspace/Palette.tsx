"use client";

import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { veilBars } from "@/lib/bars";
import styles from "./Palette.module.scss";

export interface PaletteItem {
  /** Under the label: a path, a snippet. */
  detail?: ReactNode;
  disabled?: boolean;
  id: string;
  /** Indentation, for a tree. */
  depth?: number;
  label: ReactNode;
}

/**
 * A field and the list it filters, over the page (a modal <dialog>): the
 * search, the choice of a folder. The arrows move in the list, Enter picks,
 * Escape or a click beside it closes it.
 */
interface PaletteProps {
  /** Shown when the list is empty. */
  empty: ReactNode;
  items: PaletteItem[];
  label: string;
  onClose: () => void;
  onPick: (item: PaletteItem) => void;
  onQuery: (query: string) => void;
  open: boolean;
  placeholder: string;
  query: string;
  /** Under the list: what is being looked for. */
  status?: ReactNode;
}

export function Palette(props: PaletteProps) {
  const { label, onClose, open } = props;
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) {
      return;
    }
    if (open && !element.open) {
      element.showModal();
    } else if (!open && element.open) {
      element.close();
    }
    return open ? veilBars() : undefined;
  }, [open]);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes the dialog, natively.
    <dialog
      aria-label={label}
      className={styles.palette}
      onClick={(event) => {
        // A click on the backdrop, outside the panel.
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      onClose={onClose}
      ref={dialog}
    >
      {/* Made afresh at each opening: the first item is active again. */}
      {open && <Panel {...props} />}
    </dialog>
  );
}

function Panel({
  empty,
  items,
  label,
  onPick,
  onQuery,
  placeholder,
  query,
  status,
}: PaletteProps) {
  const listId = useId();
  const [active, setActive] = useState(0);

  const enabled = items.filter((item) => !item.disabled);
  const index = Math.min(active, enabled.length - 1);
  const current = enabled[index];

  // The option reached with the arrows is brought into the list's view.
  const move = (step: number) => {
    if (enabled.length === 0) {
      return;
    }
    const next = (index + step + enabled.length) % enabled.length;
    setActive(next);
    document
      .getElementById(`${listId}-${enabled[next].id}`)
      ?.scrollIntoView({ block: "nearest" });
  };

  return (
    <div className={styles.panel}>
      <input
        aria-activedescendant={current ? `${listId}-${current.id}` : undefined}
        aria-autocomplete="list"
        aria-controls={listId}
        aria-expanded="true"
        aria-label={label}
        // biome-ignore lint/a11y/noAutofocus: the field of a modal dialog the user just opened (Palette), where focus belongs.
        autoFocus
        className={styles.field}
        enterKeyHint="go"
        onChange={(event) => {
          onQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            move(1);
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            move(-1);
          } else if (event.key === "Enter" && current) {
            event.preventDefault();
            onPick(current);
          }
        }}
        placeholder={placeholder}
        role="combobox"
        type="search"
        value={query}
      />
      {items.length > 0 ? (
        <div className={styles.list} id={listId} role="listbox">
          {items.map((item) => (
            // The keys are the field's (aria-activedescendant): the options
            // take clicks only.
            // biome-ignore lint/a11y/useKeyWithClickEvents: the field handles the arrows and Enter for the list.
            <div
              aria-disabled={item.disabled || undefined}
              aria-selected={item === current}
              className={styles.item}
              id={`${listId}-${item.id}`}
              key={item.id}
              onClick={() => !item.disabled && onPick(item)}
              onPointerMove={() => {
                const position = enabled.indexOf(item);
                if (position >= 0 && position !== active) {
                  setActive(position);
                }
              }}
              role="option"
              style={{ "--depth": item.depth ?? 0 } as CSSProperties}
              tabIndex={-1}
            >
              <span className={styles.label}>{item.label}</span>
              {item.detail && (
                <span className={styles.detail}>{item.detail}</span>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className={styles.empty}>{empty}</p>
      )}
      {status && <p className={styles.status}>{status}</p>}
    </div>
  );
}
