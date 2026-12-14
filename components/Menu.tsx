"use client";

import Link from "next/link";
import {
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type ToggleEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Icon, type IconName } from "./Icon";
import styles from "./Menu.module.scss";
import { keepInside, MARGIN, pageWidth } from "./place";

const ITEMS = '[role^="menuitem"]:not([disabled])';

/**
 * A button opening a menu in the top layer (the Popover API): a click
 * outside or Escape closes it and gives the focus back to the button, the
 * arrows move from item to item. Its items are only rendered while it is
 * open: a sidebar of many notes holds many menus.
 */
export function Menu({
  align = "end",
  children,
  className,
  icon,
  label,
  onOpen,
}: {
  align?: "start" | "end";
  children: ReactNode;
  className?: string;
  icon: IconName;
  label: string;
  onOpen?: () => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  // Where a menu aligned on the start of its button wants its left edge.
  const start = useRef<number | null>(null);

  // Closed when its page is hidden (<Activity>): a menu found open on
  // coming back to a page is no help (Next.js, preserving-ui-state guide).
  useLayoutEffect(() => {
    const popover = menu.current;
    return () => popover?.hidePopover();
  }, []);

  // Once its items are there, before they show: inside the window.
  useLayoutEffect(() => {
    if (open && menu.current) {
      keepInside(menu.current, start.current);
    }
  }, [open]);

  // Then the first one takes the focus.
  useEffect(() => {
    if (open) {
      menu.current?.querySelector<HTMLElement>(ITEMS)?.focus();
    }
  }, [open]);

  // Placed before it shows: under the button, or above it when the button
  // sits in the lower part of the window (the sidebar's foot); its right
  // edge on the button's for "end"; for "start", against the left of the
  // window until its width is known (keepInside); never taller than the
  // room it has.
  const place = (event: ToggleEvent<HTMLDivElement>) => {
    const button = trigger.current;
    const popover = menu.current;
    if (event.newState !== "open" || !(button && popover)) {
      return;
    }
    onOpen?.();
    const anchor = button.getBoundingClientRect();
    const style = popover.style;
    if (anchor.bottom > window.innerHeight * 0.6) {
      style.top = "auto";
      style.bottom = `${window.innerHeight - anchor.top + 4}px`;
      style.maxHeight = `${anchor.top - 12}px`;
    } else {
      style.bottom = "auto";
      style.top = `${anchor.bottom + 4}px`;
      style.maxHeight = `${window.innerHeight - anchor.bottom - 12}px`;
    }
    if (align === "end") {
      start.current = null;
      style.left = "auto";
      style.right = `${Math.max(MARGIN, pageWidth() - anchor.right)}px`;
    } else {
      start.current = anchor.left;
      style.right = "auto";
      style.left = `${MARGIN}px`;
    }
  };

  const navigate = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = [
      ...(menu.current?.querySelectorAll<HTMLElement>(ITEMS) ?? []),
    ];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const go = (index: number) => {
      event.preventDefault();
      items[(index + items.length) % items.length]?.focus();
    };
    switch (event.key) {
      case "ArrowDown":
        go(at + 1);
        break;
      case "ArrowUp":
        go(at - 1);
        break;
      case "Home":
        go(0);
        break;
      case "End":
        go(items.length - 1);
        break;
      case "Tab":
        menu.current?.hidePopover();
        break;
    }
  };

  return (
    <>
      <button
        aria-haspopup="menu"
        aria-label={label}
        className={[styles.trigger, className].filter(Boolean).join(" ")}
        data-open={open || undefined}
        popoverTarget={id}
        ref={trigger}
        title={label}
        type="button"
      >
        <Icon name={icon} />
      </button>
      <div
        aria-label={label}
        className={styles.menu}
        id={id}
        onBeforeToggle={place}
        onKeyDown={navigate}
        onToggle={(event) => setOpen(event.newState === "open")}
        popover="auto"
        ref={menu}
        role="menu"
      >
        {open && children}
      </div>
    </>
  );
}

/** Closes the menu holding this element. */
const closeMenu = (element: HTMLElement) =>
  element.closest<HTMLElement>("[popover]")?.hidePopover();

/**
 * An action of a menu. With `confirm`, a first click asks, in place, and a
 * second acts: for what cannot be undone.
 */
export function MenuItem({
  children,
  confirm,
  disabled,
  icon,
  onSelect,
}: {
  children: ReactNode;
  confirm?: string;
  disabled?: boolean;
  icon?: IconName;
  onSelect: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const select = (event: MouseEvent<HTMLButtonElement>) => {
    if (confirm && !asking) {
      setAsking(true);
      return;
    }
    closeMenu(event.currentTarget);
    setAsking(false);
    onSelect();
  };
  return (
    <button
      className={styles.item}
      data-asking={asking || undefined}
      disabled={disabled}
      onBlur={() => setAsking(false)}
      onClick={select}
      role="menuitem"
      type="button"
    >
      {icon && <Icon name={icon} />}
      <span>{asking ? confirm : children}</span>
    </button>
  );
}

/** A link of a menu, to another page of the site. */
export function MenuLink({
  children,
  href,
  icon,
  onSelect,
}: {
  children: ReactNode;
  href: string;
  icon?: IconName;
  onSelect?: () => void;
}) {
  return (
    <Link
      className={styles.item}
      href={href}
      onClick={(event) => {
        closeMenu(event.currentTarget);
        onSelect?.();
      }}
      prefetch={false}
      role="menuitem"
    >
      {icon && <Icon name={icon} />}
      <span>{children}</span>
    </Link>
  );
}

/** Choices of which one is on, shown side by side: theme, face, size. */
export function MenuChoice<T extends string>({
  label,
  onChange,
  options,
  value,
}: {
  label: string;
  onChange: (value: T) => void;
  options: { label: string; value: T }[];
  value: T;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: an ARIA menu's group of radio items, not a form.
    <div aria-label={label} className={styles.choice} role="group">
      <span aria-hidden="true" className={styles.choiceLabel}>
        {label}
      </span>
      <div className={styles.choiceOptions}>
        {options.map((option) => (
          <button
            aria-checked={option.value === value}
            className={styles.option}
            key={option.value}
            onClick={() => onChange(option.value)}
            role="menuitemradio"
            type="button"
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function MenuSeparator() {
  return <hr className={styles.separator} />;
}
