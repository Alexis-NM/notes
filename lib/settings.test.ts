import { describe, expect, test } from "bun:test";
import { parseSettings, type Settings } from "./settings";

describe("parseSettings", () => {
  test("reads what the browser kept", () => {
    expect(parseSettings('{"font":"serif","size":"l","theme":"dark"}')).toEqual(
      { font: "serif", size: "l", theme: "dark" },
    );
  });

  test("falls back on the defaults, value by value", () => {
    const defaults: Settings = { font: "sans", size: "m", theme: "system" };
    expect(parseSettings(null)).toEqual(defaults);
    expect(parseSettings("{not json")).toEqual(defaults);
    expect(parseSettings("[]")).toEqual(defaults);
    expect(parseSettings('{"font":"comic","size":"m","theme":"dark"}')).toEqual(
      {
        ...defaults,
        theme: "dark",
      },
    );
  });
});
