import { describe, expect, test } from "bun:test";
import { type Box, MARGIN, spotFor } from "./place";

const point = (left: number, top: number, height = 24): Box => ({
  bottom: top + height,
  left,
  right: left + 10,
  top,
});
const screen = (width: number, height: number, top = 0): Box => ({
  bottom: top + height,
  left: 0,
  right: width,
  top,
});
const LIST = { height: 376, width: 272 };

describe("a floating sheet", () => {
  test("goes under what opened it, over it near the bottom", () => {
    const seen = screen(1440, 900);
    expect(spotFor(point(300, 200), LIST, seen)).toMatchObject({
      left: 300,
      side: "below",
      top: 230,
    });
    const high = spotFor(point(300, 800), LIST, seen);
    expect(high.side).toBe("above");
    expect(high.top + LIST.height).toBe(794);
  });

  test("on a blank note with the keyboard up, goes under the line, shorter", () => {
    // An iPhone SE, 336 px of it under the keyboard: once cut off at the top.
    const spot = spotFor(point(24, 84), LIST, screen(375, 331));
    expect(spot.side).toBe("below");
    expect(spot.height).toBe(331 - MARGIN - 108 - 6);
  });

  test("goes beside when there is no room above nor below", () => {
    // A phone lying down, its keyboard up.
    const spot = spotFor(point(60, 90), LIST, screen(852, 183));
    expect(spot).toMatchObject({ left: 76, side: "beside", top: MARGIN });
    expect(spot.height).toBe(183 - 2 * MARGIN);
  });

  test("cut short, is cut through a line of it", () => {
    const cuts = [22, 66, 110, 154, 198, 242, 286];
    const list = { ...LIST, cuts };
    const seen = screen(375, 331);
    expect(spotFor(point(24, 84), list, seen).height).toBe(198);
    const high = spotFor(point(24, 260), list, seen);
    expect(high).toMatchObject({ height: 242, side: "above" });
    expect(high.top + high.height).toBe(254);
    // Whole, it is not.
    expect(spotFor(point(24, 84), list, screen(375, 900)).height).toBe(376);
  });

  test("does not cover what is typed for lack of room on its side", () => {
    // In the middle of a narrow line, with five lines of room over it.
    const spot = spotFor(point(190, 200), LIST, screen(375, 331));
    expect(spot.side).toBe("above");
    expect(spot.top + spot.height).toBe(194);
    expect(spot.height).toBe(194 - MARGIN);
  });

  test("keeps to the side asked for when it fits there", () => {
    const seen = screen(800, 800);
    const bar = { height: 40, width: 220 };
    expect(spotFor(point(90, 300), bar, seen, { above: true }).top).toBe(254);
    expect(spotFor(point(90, 30), bar, seen, { above: true }).side).toBe(
      "below",
    );
    const menu = spotFor(point(700, 60), bar, seen, { end: true });
    expect(menu.left + bar.width).toBe(710);
  });

  test("stays in sight when what opened it is scrolled out of it", () => {
    const seen = screen(393, 516);
    const bar = { height: 48, width: 280 };
    for (const y of [-900, -60, 560, 1400]) {
      for (const above of [false, true]) {
        const spot = spotFor(point(40, y), bar, seen, { above });
        expect(spot.top).toBeGreaterThanOrEqual(MARGIN);
        expect(spot.top + bar.height).toBeLessThanOrEqual(516 - MARGIN);
      }
    }
  });

  test("is whole in what can be seen, wherever it is opened, on any screen", () => {
    const sizes = [
      [320, 568],
      [375, 667],
      [393, 852],
      [430, 932],
      [852, 393],
      [820, 1180],
      [1440, 900],
    ];
    for (const [width, height] of sizes) {
      for (const keyboard of [0, 210, 336]) {
        // Slid up by Safari when its keyboard opens.
        for (const slid of [0, 90]) {
          const seen = screen(width, height - keyboard, slid);
          if (seen.bottom - seen.top < 120) {
            continue;
          }
          for (const sheet of [
            LIST,
            { height: 40, width: 222 },
            { height: 330, width: 240 },
          ]) {
            for (let x = 0; x <= width; x += width / 7) {
              // Under the keyboard too, or scrolled out over the top.
              for (let y = seen.top - 148; y <= seen.bottom + 370; y += 37) {
                for (const options of [{}, { above: true }, { end: true }]) {
                  const spot = spotFor(point(x, y), sheet, seen, options);
                  expect(spot.top).toBeGreaterThanOrEqual(seen.top);
                  expect(spot.top + spot.height).toBeLessThanOrEqual(
                    seen.bottom,
                  );
                  expect(spot.left).toBeGreaterThanOrEqual(0);
                  expect(spot.left + sheet.width).toBeLessThanOrEqual(width);
                  expect(spot.height).toBeGreaterThanOrEqual(40);
                }
              }
            }
          }
        }
      }
    }
  });
});
