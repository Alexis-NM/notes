"use client";

import Link from "next/link";
import {
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Icon, type IconName } from "./Icon";
import styles from "./Menu.module.scss";
import { usePlaced } from "./place";

const ITEMS = '[role^="menuitem"]:not([disabled])';

/** On a phone, a text that has the focus has the keyboard up with it. */
const writing = () =>
  matchMedia("(pointer: coarse)").matches &&
  document.activeElement instanceof HTMLElement &&
  document.activeElement.isContentEditable;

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
  onToggle,
  trigger: triggerProps,
}: {
  align?: "start" | "end";
  children: ReactNode;
  className?: string;
  icon: IconName;
  label: string;
  onToggle?: (open: boolean) => void;
  /** More for its button: one that can also be dragged, say. */
  trigger?: ComponentProps<"button">;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  // Closed when its page is hidden (<Activity>): a menu found open on
  // coming back to a page is no help (Next.js, preserving-ui-state guide).
  useLayoutEffect(() => {
    const popover = menu.current;
    return () => popover?.hidePopover();
  }, []);

  // React takes a row out of the page, then puts it back, to move another up
  // the list: its menu closes without a word. Shown again before it takes its
  // place, and before anyone sees it.
  const shown = useRef(false);
  useLayoutEffect(() => {
    const popover = menu.current;
    if (shown.current && popover && !popover.matches(":popover-open")) {
      popover.showPopover();
      for (const animation of popover.getAnimations()) {
        animation.finish();
      }
      if (document.activeElement === document.body) {
        popover.focus({ preventScroll: true });
      }
    }
  });

  // Once its items are there, before it shows (Menu.module.scss): empty, its
  // size is not known.
  usePlaced(
    menu,
    open ? () => trigger.current?.getBoundingClientRect() ?? null : null,
    { end: align === "end" },
  );

  // Then the focus: on its first item from the keyboard, else on the menu,
  // where the arrows find it. Not while writing on a phone, whose keyboard
  // would fold, and the page move with it: the text then keeps the focus,
  // and Escape, which it would keep to itself, is heard before it.
  useEffect(() => {
    if (!open) {
      return;
    }
    if (writing()) {
      const close = (event: globalThis.KeyboardEvent) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          menu.current?.hidePopover();
        }
      };
      window.addEventListener("keydown", close, true);
      return () => window.removeEventListener("keydown", close, true);
    }
    const first =
      document.documentElement.dataset.keyboard !== undefined &&
      menu.current?.querySelector<HTMLElement>(ITEMS);
    (first || menu.current)?.focus({ preventScroll: true });
  }, [open]);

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
        // From the menu itself, the last one.
        go(Math.max(at, 0) - 1);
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
        {...triggerProps}
        type="button"
      >
        <Icon name={icon} />
      </button>
      <div
        aria-label={label}
        className={styles.menu}
        id={id}
        onBeforeToggle={(event) => {
          shown.current = event.newState === "open";
        }}
        onKeyDown={navigate}
        // Pressing an item leaves the focus, and the keyboard of a phone,
        // where they are.
        onMouseDown={(event) => event.preventDefault()}
        onToggle={(event) => {
          setOpen(event.newState === "open");
          onToggle?.(event.newState === "open");
        }}
        popover="auto"
        ref={menu}
        role="menu"
        tabIndex={-1}
      >
        {open && children}
      </div>
    </>
  );
}

/** Closes the menu holding this element. */
const closeMenu = (element: HTMLElement) =>
  element.closest<HTMLElement>("[popover]")?.hidePopover();

/** An action of a menu. */
export function MenuItem({
  children,
  disabled,
  icon,
  onSelect,
}: {
  children: ReactNode;
  disabled?: boolean;
  icon?: IconName;
  onSelect: () => void;
}) {
  return (
    <button
      className={styles.item}
      disabled={disabled}
      onClick={(event) => {
        closeMenu(event.currentTarget);
        onSelect();
      }}
      role="menuitem"
      type="button"
    >
      {icon && <Icon name={icon} />}
      <span>{children}</span>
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
