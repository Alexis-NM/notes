// Where a floating sheet goes (a menu, the icons of a note): under or above
// what opened it, and always whole inside the window.

/** The least room left between a floating sheet and the edges of the window. */
export const MARGIN = 8;

/**
 * What can be seen of the window, in its coordinates: on a phone, less than
 * all of it while the keyboard is up. Zoomed in, all of it, wherever one
 * looks.
 */
export function visibleArea(): { bottom: number; height: number; top: number } {
  const seen = window.visualViewport;
  if (!seen || seen.scale > 1.01) {
    return { bottom: window.innerHeight, height: window.innerHeight, top: 0 };
  }
  return {
    bottom: seen.offsetTop + seen.height,
    height: seen.height,
    top: seen.offsetTop,
  };
}

/** The width of the page as laid out. */
export const pageWidth = () => document.documentElement.clientWidth;

/**
 * Once its content is there and its width is known: its left edge on the
 * opener's (`from`), as far as the window leaves room, and never past an
 * edge. A sheet opened near one (the settings, at the foot of the drawer on
 * a phone) would otherwise go past it, and on a phone the page would zoom
 * out to show it.
 */
export function keepInside(popover: HTMLElement, from: number | null) {
  const box = popover.getBoundingClientRect();
  const room = pageWidth() - MARGIN;
  if (from !== null || box.left < MARGIN || box.right > room) {
    popover.style.right = "auto";
    popover.style.left = `${Math.max(MARGIN, Math.min(from ?? box.left, room - box.width))}px`;
  }
}

/** What a sheet opens from: the box of a button, a word, an icon. */
export interface Anchor {
  bottom: number;
  left: number;
  top: number;
}

/**
 * A fixed sheet, shown and measured, under its anchor, or above it when the
 * room below is short and the room above is not; its left edge on the
 * anchor's.
 */
export function placeAt(popover: HTMLElement, anchor: Anchor) {
  const style = popover.style;
  const height = popover.offsetHeight;
  const below = window.innerHeight - anchor.bottom - MARGIN;
  const above = anchor.top - MARGIN;
  style.bottom = "auto";
  style.top =
    height + 6 > below && above > below
      ? `${Math.max(MARGIN, anchor.top - 6 - height)}px`
      : `${anchor.bottom + 6}px`;
  keepInside(popover, anchor.left);
}
