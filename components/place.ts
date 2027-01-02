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

/** The window, keyboard or not: some browsers take it off one, or the other. */
const pageHeight = () =>
  Math.max(window.innerHeight, document.documentElement.clientHeight);

/** What a phone's keyboard covers of the page, where it does not shrink it. */
function covered(): number {
  const seen = window.visualViewport;
  return seen ? Math.max(0, pageHeight() - seen.height * seen.scale) : 0;
}

/** A smaller difference is a bar of the browser, not a keyboard. */
export const KEYBOARD_MIN = 120;
/** Whether a phone's keyboard is over the page. */
export const keyboardUp = () => covered() > KEYBOARD_MIN;

/**
 * On a phone, a finger has just put the cursor in a text: its keyboard comes
 * up, and everything moves. What opens by itself there waits for it.
 */
export const beforeKeyboard = () =>
  matchMedia("(pointer: coarse)").matches && !keyboardUp();

let mark: HTMLElement | null = null;

/**
 * The top of the window, as boxes are counted (getBoundingClientRect): what
 * is fixed or sticks to it counts from there. It is 0, but on an iPhone with
 * its keyboard up: Safari slides the page under its window to show the line
 * being written, and counts boxes from the top of what shows, not of the
 * window as others do (WebKit bug 306779). Something fixed there tells.
 */
export function windowTop(): number {
  if (!mark?.isConnected) {
    mark = document.createElement("div");
    mark.dataset.mark = "";
    mark.style.cssText = "position:fixed;top:0;left:0;visibility:hidden";
    document.body.append(mark);
  }
  return mark.getBoundingClientRect().top;
}

/**
 * What a phone's keyboard leaves of the screen, by its width (a phone is held
 * both ways): at the least since it came up, and the times before. It tells
 * of itself in several goes, its keys, then the bars over them, sometimes
 * once one has typed: counted so, it is whole from the first, or what floats,
 * and the text, would move at each.
 */
const left = {
  before: new Map<number, number>(),
  now: new Map<number, number>(),
};

/** The first time, a little less than it leaves of any phone. */
function leftOnceWhole(seen: VisualViewport): number {
  const height = pageHeight();
  return (
    left.before.get(Math.round(seen.width)) ??
    height * (height > seen.width ? 0.46 : 0.36)
  );
}

function heightOver(seen: VisualViewport): number {
  const width = Math.round(seen.width);
  if (!keyboardUp()) {
    for (const [width, height] of left.now) {
      left.before.set(width, height);
    }
    left.now.clear();
    return seen.height;
  }
  const least = Math.min(seen.height, left.now.get(width) ?? seen.height);
  left.now.set(width, least);
  return Math.min(least, leftOnceWhole(seen));
}

/** The top of what shows, as boxes are counted. */
const shownTop = (seen: VisualViewport) =>
  keyboardUp() && windowTop() > -1 ? seen.offsetTop : 0;

/** The tallest the window has been, by its width. */
const tallest = new Map<number, number>();

/** Whether it is shorter by a keyboard: some browsers shrink it for theirs. */
function madeRoom(): boolean {
  const [height, width] = [pageHeight(), window.innerWidth];
  const most = Math.max(height, tallest.get(width) ?? 0);
  tallest.set(width, most);
  return most - height > KEYBOARD_MIN;
}

/** On a phone, a text that has the focus has its keyboard up, told or not. */
export const writing = () =>
  matchMedia("(pointer: coarse)").matches &&
  document.activeElement instanceof HTMLElement &&
  document.activeElement.isContentEditable;

/**
 * What can be seen of the page, as boxes are counted: on a phone, less than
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
  const height = heightOver(seen);
  const top = shownTop(seen);
  return { bottom: top + height, height, left: 0, right, top };
}

/**
 * Where a phone's keyboard covers the page instead of shrinking it (Safari
 * before 27.3 ignores `interactive-widget`, app/layout.tsx), what the styles
 * need to know of it, on <html>: how much it covers (`--keyboard`), and in
 * the window, where what is fixed is: the top and the height of what shows
 * (`--seen-top`, `--seen-height`), and what is hidden under the keyboard
 * (`--hidden-below`). None of them without a keyboard.
 */
export function measureKeyboard() {
  madeRoom();
  const { style } = document.documentElement;
  const px = (value: number) => `${Math.round(Math.max(0, value))}px`;
  const { height, top } = visibleArea();
  const down = top - windowTop();
  const facts = {
    "--hidden-below": px(pageHeight() - down - height),
    "--keyboard": px(pageHeight() - height),
    "--seen-height": px(height),
    "--seen-top": px(down),
  };
  for (const [name, value] of Object.entries(facts)) {
    if (!keyboardUp()) {
      style.removeProperty(name);
    } else if (style.getPropertyValue(name) !== value) {
      style.setProperty(name, value);
    }
  }
}

/** Safari slides the page after it has told of its keyboard, without a word. */
export const SETTLED = 320;

/**
 * Calls back when what shows of the page changes, and again once it has
 * settled. Returns how to stop.
 */
export function followView(onChange: () => void): () => void {
  const seen = window.visualViewport;
  let settled: ReturnType<typeof setTimeout> | undefined;
  const change = () => {
    onChange();
    clearTimeout(settled);
    settled = setTimeout(onChange, SETTLED);
  };
  seen?.addEventListener("resize", change);
  seen?.addEventListener("scroll", change);
  window.addEventListener("resize", change);
  return () => {
    clearTimeout(settled);
    seen?.removeEventListener("resize", change);
    seen?.removeEventListener("scroll", change);
    window.removeEventListener("resize", change);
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

/** A sheet in its place. */
interface Put {
  /** Placed over a keyboard, which may leave it more room as it goes. */
  keyboard: boolean;
  /** From the corner of what opened it. */
  left: number;
  side: Spot["side"];
  top: number;
  /** Its size when it is not cut short: another one asks for another place. */
  whole: string;
}

/** The size of a sheet, were it not cut short. */
function wholeOf(sheet: HTMLElement): string {
  const { scrollTop, style } = sheet;
  const { maxHeight } = style;
  style.maxHeight = "";
  const whole = `${sheet.offsetWidth} ${sheet.offsetHeight}`;
  style.maxHeight = maxHeight;
  sheet.scrollTop = scrollTop;
  return whole;
}

/** Puts a sheet beside its anchor, whole in what can be seen. */
function put(
  sheet: HTMLElement,
  anchor: Box,
  { under = 0, ...options }: Placing,
): Put {
  const { style } = sheet;
  // As tall as it would be, before it is cut short; where it was scrolled.
  const { scrollTop } = sheet;
  style.maxHeight = "";
  const { offsetHeight: height, offsetWidth: width } = sheet;
  const cuts = ([...sheet.children] as HTMLElement[])
    .filter((line) => line.offsetHeight >= LINE_MIN)
    .map((line) => line.offsetTop + line.offsetHeight / 2);
  const seen = visibleArea();
  // A keyboard not told yet counts too, unless the page is to slide for it.
  const view = window.visualViewport;
  const told = keyboardUp() || madeRoom();
  const coming = view && writing() && !told && leftOnceWhole(view);
  const bottom =
    coming && anchor.bottom < coming
      ? Math.min(coming, seen.bottom)
      : seen.bottom;
  // Of the page it belongs to: not under the sidebar beside it.
  const page = sheet.closest("main")?.getBoundingClientRect();
  const spot = spotFor(
    anchor,
    { cuts, height, width },
    {
      bottom,
      left: Math.max(seen.left, page?.left ?? 0),
      right: Math.min(seen.right, page?.right ?? seen.right),
      top: seen.top + under,
    },
    options,
  );
  // From the corner of the text it scrolls with, or of the window.
  const from = sheet.offsetParent?.getBoundingClientRect();
  style.left = `${spot.left - (from?.left ?? 0)}px`;
  style.top = `${spot.top - (from?.top ?? windowTop())}px`;
  if (spot.height < height) {
    style.maxHeight = `${spot.height}px`;
  }
  sheet.scrollTop = scrollTop;
  return {
    keyboard: keyboardUp() || writing(),
    left: spot.left - anchor.left,
    side: spot.side,
    top: spot.top - anchor.top,
    whole: `${width} ${height}`,
  };
}

/**
 * Whether it can stay as it is: whole still, and where it was put. Once there,
 * it does not move: neither as the page is drawn again, nor as the keyboard
 * comes in several goes; only if it would be hidden, or to have back the room
 * of a keyboard that has gone.
 */
function holds(sheet: HTMLElement, anchor: Box, was: Put): boolean {
  const box = sheet.getBoundingClientRect();
  const { top } = visibleArea();
  const shown = window.visualViewport?.height ?? window.innerHeight;
  const near = (a: number, b: number) => Math.abs(a - b) < 5;
  return (
    box.top >= top &&
    box.bottom <= top + shown &&
    near(box.left, anchor.left + was.left) &&
    near(box.top, anchor.top + was.top) &&
    was.keyboard === (keyboardUp() || writing())
  );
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
  const last = useRef<Put | null>(null);
  /** `drawn`: what it holds may have changed, not only what is around it. */
  const place = useEffectEvent((drawn: boolean) => {
    const element = sheet.current;
    const anchor = element && anchorOf?.();
    if (!(element && anchor)) {
      last.current = null;
      return;
    }
    const was = last.current;
    if (
      was &&
      holds(element, anchor, was) &&
      !(drawn && wholeOf(element) !== was.whole)
    ) {
      return;
    }
    const above =
      was === null || was.side === "beside"
        ? options.above
        : was.side === "above";
    last.current = put(element, anchor, { ...options, above });
  });

  useLayoutEffect(() => place(true));

  useEffect(() => {
    if (!open) {
      return;
    }
    const stop = followView(() => place(false));
    // A sheet of the window follows what opened it; one of the text scrolls
    // with it.
    const onScroll = (event: Event) => {
      const element = sheet.current;
      if (
        element?.offsetParent === null &&
        !(event.target instanceof Node && element.contains(event.target))
      ) {
        place(false);
      }
    };
    window.addEventListener("scroll", onScroll, true);
    return () => {
      stop();
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, sheet]);
}
