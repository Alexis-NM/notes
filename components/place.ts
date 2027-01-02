import {
  type RefObject,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
} from "react";
import { type Box, type Spot, spotFor } from "@/lib/place";

// What can be seen of the page, and the sheets that float over it: where
// each goes is decided in lib/place.ts, from what is measured here.

/** Zoomed in with two fingers: what shows moves about inside the page. */
const zoomed = (seen: VisualViewport) => seen.scale > 1.01;

/** What a phone's keyboard covers of the page, where it does not shrink it. */
function covered(): number {
  const seen = window.visualViewport;
  const page = Math.max(
    window.innerHeight,
    document.documentElement.clientHeight,
  );
  return seen ? Math.max(0, page - seen.height * seen.scale) : 0;
}

/**
 * What can be seen of the window, in its coordinates: on a phone, less than
 * all of it while the keyboard is up. Zoomed in, all that the keyboard
 * leaves, wherever one looks.
 */
export function visibleArea(): Box & { height: number } {
  const seen = window.visualViewport;
  const right = document.documentElement.clientWidth;
  if (!seen || zoomed(seen)) {
    const height = window.innerHeight - covered();
    return { bottom: height, height, left: 0, right, top: 0 };
  }
  const { height, offsetTop: top } = seen;
  return { bottom: top + height, height, left: 0, right, top };
}

/** A smaller difference is a bar of the browser, not a keyboard. */
const KEYBOARD_MIN = 120;

/**
 * Where a phone's keyboard covers the page instead of shrinking it (Safari
 * before 27.3 ignores `interactive-widget`, app/layout.tsx), what the styles
 * need to know of it, on <html>: how much it covers (`--keyboard`), the top
 * and the height of what shows (`--seen-top`, `--seen-height`), and what is
 * hidden under it (`--hidden-below`). None of them without a keyboard.
 */
export function measureKeyboard() {
  const { style } = document.documentElement;
  const px = (value: number) => `${Math.round(value)}px`;
  const keyboard = covered();
  const { bottom, height, top } = visibleArea();
  const facts = {
    "--hidden-below": px(Math.max(0, window.innerHeight - bottom)),
    "--keyboard": px(keyboard),
    "--seen-height": px(height),
    "--seen-top": px(top),
  };
  for (const [name, value] of Object.entries(facts)) {
    if (keyboard <= KEYBOARD_MIN) {
      style.removeProperty(name);
    } else if (style.getPropertyValue(name) !== value) {
      style.setProperty(name, value);
    }
  }
}

/** Measures it as it comes and goes. Returns how to stop. */
export function followKeyboard(): () => void {
  const seen = window.visualViewport;
  seen?.addEventListener("resize", measureKeyboard);
  seen?.addEventListener("scroll", measureKeyboard);
  return () => {
    seen?.removeEventListener("resize", measureKeyboard);
    seen?.removeEventListener("scroll", measureKeyboard);
  };
}

/** A line of a sheet, which it can be cut through: not a rule between two. */
const LINE_MIN = 24;

interface Placing {
  /** Over what opened it, rather than under, when it fits there. */
  above?: boolean;
  /** Its right edge on that of what opened it. */
  end?: boolean;
  /** Kept clear at the top of what shows: the bar of the page. */
  under?: number;
}

/** Puts a sheet beside its anchor, whole in what can be seen. */
function put(
  sheet: HTMLElement,
  anchor: Box,
  { under = 0, ...options }: Placing,
): Spot["side"] {
  const { style } = sheet;
  // As tall as it would be, before it is cut short; where it was scrolled.
  const { scrollTop } = sheet;
  style.maxHeight = "";
  const { offsetHeight: height, offsetWidth: width } = sheet;
  const cuts = ([...sheet.children] as HTMLElement[])
    .filter((line) => line.offsetHeight >= LINE_MIN)
    .map((line) => line.offsetTop + line.offsetHeight / 2);
  const seen = visibleArea();
  // Of the page it belongs to: not under the sidebar beside it.
  const page = sheet.closest("main")?.getBoundingClientRect();
  const spot = spotFor(
    anchor,
    { cuts, height, width },
    {
      bottom: seen.bottom,
      left: Math.max(seen.left, page?.left ?? 0),
      right: Math.min(seen.right, page?.right ?? seen.right),
      top: seen.top + under,
    },
    options,
  );
  // From the corner of the text it scrolls with, or of the window.
  const from = sheet.offsetParent?.getBoundingClientRect();
  style.left = `${spot.left - (from?.left ?? 0)}px`;
  style.top = `${spot.top - (from?.top ?? 0)}px`;
  if (spot.height < height) {
    style.maxHeight = `${spot.height}px`;
  }
  sheet.scrollTop = scrollTop;
  return spot.side;
}

/**
 * Keeps a floating sheet beside what opened it (`anchorOf`: none while it is
 * closed), as its content changes, and as a phone's keyboard comes and goes.
 * It stays on its side of it while it fits there: a list that gets shorter
 * as one types does not jump over the line.
 */
export function usePlaced(
  sheet: RefObject<HTMLElement | null>,
  anchorOf: (() => Box | null) | null,
  options: Placing = {},
) {
  const open = anchorOf !== null;
  const side = useRef<Spot["side"] | null>(null);
  const place = useEffectEvent(() => {
    const element = sheet.current;
    const anchor = element && anchorOf?.();
    if (!(element && anchor)) {
      side.current = null;
      return;
    }
    const above =
      side.current === "above" || side.current === "below"
        ? side.current === "above"
        : options.above;
    side.current = put(element, anchor, { ...options, above });
  });

  useLayoutEffect(() => place());

  useEffect(() => {
    if (!open) {
      return;
    }
    const onResize = () => place();
    // A sheet of the window follows what opened it; one of the text scrolls
    // with it.
    const onScroll = (event: Event) => {
      const element = sheet.current;
      if (
        element?.offsetParent === null &&
        !(event.target instanceof Node && element.contains(event.target))
      ) {
        place();
      }
    };
    const seen = window.visualViewport;
    seen?.addEventListener("resize", onResize);
    seen?.addEventListener("scroll", onResize);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      seen?.removeEventListener("resize", onResize);
      seen?.removeEventListener("scroll", onResize);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, sheet]);
}
