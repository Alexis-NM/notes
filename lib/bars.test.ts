import { describe, expect, test } from "bun:test";
import { between, shadeOf, THEME_COLORS, VEILED_COLORS } from "./bars";

const styles = await Bun.file(
  new URL("../styles/globals.scss", import.meta.url),
).text();

/** A color of the page, by day or at night, as its styles have it. */
function colorOf(mixin: "day" | "night", name: string): string {
  const colors = styles.slice(styles.indexOf(`@mixin ${mixin}`));
  return new RegExp(`--${name}: ([^;]+);`).exec(colors)?.[1] ?? "";
}

const long = (color: string) =>
  color.length === 4 ? color.replace(/[\da-f]/g, "$&$&") : color;

describe("the browser's bars", () => {
  test("have the color of the page", () => {
    expect(long(colorOf("day", "bg"))).toBe(THEME_COLORS.light);
    expect(long(colorOf("night", "bg"))).toBe(THEME_COLORS.dark);
  });

  test("and that of the page under the veil of a dialog", () => {
    for (const [mixin, theme] of [
      ["day", "light"],
      ["night", "dark"],
    ] as const) {
      const [, grey, veil] =
        /rgb\((\d+) \d+ \d+ \/ ([\d.]+)\)/.exec(colorOf(mixin, "scrim")) ?? [];
      const ink = Number(grey).toString(16).padStart(2, "0");
      expect(
        between(THEME_COLORS[theme], `#${ink}${ink}${ink}`, Number(veil)),
      ).toBe(VEILED_COLORS[theme]);
    }
  });

  test("are told a color again by way of another, which no one sees", () => {
    const { dark, light } = THEME_COLORS;
    for (const color of [
      dark,
      light,
      VEILED_COLORS.dark,
      VEILED_COLORS.light,
    ]) {
      const shade = shadeOf(color);
      expect(shade).not.toBe(color);
      const grey = (hex: string) => Number.parseInt(hex.slice(1, 3), 16);
      expect(Math.abs(grey(shade) - grey(color))).toBeLessThanOrEqual(2);
    }
  });

  test("go from a color to another with the page", () => {
    expect(between("#161616", "#ffffff", 0)).toBe("#161616");
    expect(between("#161616", "#ffffff", 1)).toBe("#ffffff");
    expect(between("#000000", "#ff8000", 0.5)).toBe("#804000");
  });
});
