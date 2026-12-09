// The reader's settings: theme, face and size of the text. Kept by each
// browser (localStorage, key "settings"), set on <html> as data attributes
// before the first paint (SETTINGS_SCRIPT), read by styles/globals.scss.

export type Theme = "system" | "light" | "dark";
export type Font = "sans" | "serif" | "mono";
export type Size = "s" | "m" | "l";

export interface Settings {
  font: Font;
  size: Size;
  theme: Theme;
}

export const SETTINGS_KEY = "settings";

/** The color of the browser's bars, as the page's background. */
export const THEME_COLORS = { dark: "#161616", light: "#ffffff" } as const;

const pick = <T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T => (allowed.includes(value as T) ? (value as T) : fallback);

export function parseSettings(value: string | null): Settings {
  let raw: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(value ?? "{}");
    raw = parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    // Damaged: the defaults.
  }
  return {
    font: pick(raw.font, ["sans", "serif", "mono"], "sans"),
    size: pick(raw.size, ["s", "m", "l"], "m"),
    theme: pick(raw.theme, ["system", "light", "dark"], "system"),
  };
}

/**
 * Before the first paint (app/layout.tsx), so that nothing flashes: the
 * settings, and on a computer the sidebar left closed.
 */
export const SETTINGS_SCRIPT = `(()=>{try{var s=JSON.parse(localStorage.getItem("${SETTINGS_KEY}")||"{}"),r=document.documentElement;if(s.theme==="light"||s.theme==="dark")r.dataset.theme=s.theme;if(s.font==="serif"||s.font==="mono")r.dataset.font=s.font;if(s.size==="s"||s.size==="l")r.dataset.size=s.size;if(localStorage.getItem("sidebar")==="closed")r.dataset.sidebar="closed"}catch(e){}})()`;

/**
 * Dispatched once the settings are set on the page: changed here
 * (updateSettings), or in another tab (components/PageSettings.tsx).
 */
export const SETTINGS_CHANGE = "settingschange";

/** Follows the settings, once they are set on the page. */
export function subscribeSettings(callback: () => void) {
  window.addEventListener(SETTINGS_CHANGE, callback);
  return () => window.removeEventListener(SETTINGS_CHANGE, callback);
}

/**
 * The settings as set on the page: the one source, which holds even when the
 * browser could not keep them (private browsing, storage full).
 */
export function currentSettings(): Settings {
  const { font, size, theme } = document.documentElement.dataset;
  return {
    font: pick(font, ["sans", "serif", "mono"], "sans"),
    size: pick(size, ["s", "m", "l"], "m"),
    theme: pick(theme, ["system", "light", "dark"], "system"),
  };
}

/** Changes settings: set on the page, and kept by the browser if it can. */
export function updateSettings(change: Partial<Settings>) {
  const next = { ...currentSettings(), ...change };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // Private browsing: applied for this page only.
  }
  applySettings(next);
  window.dispatchEvent(new Event(SETTINGS_CHANGE));
}

/** Sets the settings on the page, the browser's bars included. */
export function applySettings(settings: Settings) {
  const root = document.documentElement;
  const set = (name: string, value: string, fallback: string) => {
    if (value === fallback) {
      delete root.dataset[name];
    } else {
      root.dataset[name] = value;
    }
  };
  set("theme", settings.theme, "system");
  set("font", settings.font, "sans");
  set("size", settings.size, "m");
  for (const meta of document.querySelectorAll<HTMLMetaElement>(
    'meta[name="theme-color"]',
  )) {
    const night =
      settings.theme === "dark" ||
      (settings.theme === "system" && meta.media.includes("dark"));
    meta.content = night ? THEME_COLORS.dark : THEME_COLORS.light;
  }
}
