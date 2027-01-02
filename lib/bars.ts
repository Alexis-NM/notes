// The bars of the browser, and on a phone the band around its camera: always
// the color of the page under them. One tag says it (theme-color), made by
// the script of app/layout.tsx and kept here: those Next.js would write
// follow the system, not the theme chosen, and come back at each page.

/** The page's background (--bg, styles/globals.scss). */
export const THEME_COLORS = { dark: "#161616", light: "#ffffff" } as const;

/** The same under the veil of a dialog (--scrim). */
export const VEILED_COLORS = { dark: "#0a0a0a", light: "#bababa" } as const;

export const DARK = "(prefers-color-scheme: dark)";

/** Night: chosen, or the system's while nothing is (styles/globals.scss). */
export function isNight() {
  const { theme } = document.documentElement.dataset;
  return theme === "dark" || (theme !== "light" && matchMedia(DARK).matches);
}

const channels = (color: string) =>
  [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16));

/** A color on the way from one to another: `part` of it, from 0 to 1. */
export function between(from: string, to: string, part: number): string {
  const end = channels(to);
  return `#${channels(from)
    .map((value, i) =>
      Math.round(value + (end[i] - value) * part)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** The tag, made again if the page lost it. */
function tag(): HTMLMetaElement {
  const found = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );
  if (found) {
    return found;
  }
  const made = document.createElement("meta");
  made.name = "theme-color";
  document.head.append(made);
  return made;
}

let veiled = false;
let frame = 0;

/**
 * Gives the bars the color of the page, as it is now: at once, or over
 * `fade` milliseconds, at the pace of the page (ease-in-out).
 */
export function colorBars(fade = 0) {
  const meta = tag();
  const colors = veiled ? VEILED_COLORS : THEME_COLORS;
  const to = isNight() ? colors.dark : colors.light;
  const from = meta.content;
  cancelAnimationFrame(frame);
  if (fade === 0 || !/^#[\da-f]{6}$/.test(from)) {
    meta.content = to;
    return;
  }
  const start = performance.now();
  const step = (now: number) => {
    const part = Math.min(1, Math.max(0, (now - start) / fade));
    meta.content = between(from, to, part * part * (3 - 2 * part));
    if (part < 1) {
      frame = requestAnimationFrame(step);
    }
  };
  frame = requestAnimationFrame(step);
}

/** A shade away from a color: no eye tells them apart. */
export const shadeOf = (color: string) => between(color, "#808080", 0.01);

/** The time for a color to be heard, before another. */
const HEARD = 120;

/**
 * Says the color again. Coming back to the app on an iPhone, from a site
 * opened in a note say, the band has the color it was installed with, and
 * only hears of another one: a shade away, then the right one.
 */
export function colorBarsAgain() {
  const meta = tag();
  if (/^#[\da-f]{6}$/.test(meta.content)) {
    cancelAnimationFrame(frame);
    meta.content = shadeOf(meta.content);
  }
  setTimeout(colorBars, HEARD);
}

/** While a dialog covers the page. Returns how to lift the veil. */
export function veilBars(): () => void {
  veiled = true;
  colorBars();
  return () => {
    veiled = false;
    colorBars();
  };
}
