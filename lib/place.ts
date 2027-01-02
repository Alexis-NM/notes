// Where a floating sheet goes (a menu, a list, the bubble of a link): beside
// what opened it, and always whole in what can be seen of the page, which on a
// phone is little while its keyboard is up.

export interface Box {
  bottom: number;
  left: number;
  right: number;
  top: number;
}

/** The least room left between a sheet and the edges of what can be seen. */
export const MARGIN = 8;
/** Between a sheet and what opened it. */
const GAP = 6;
/** With less than this above and below, a sheet that is taller goes beside. */
const TOO_SHORT = 200;
/** And with less than this, over what opened it, rather than nowhere. */
const HARDLY = 90;

export interface Sheet {
  /**
   * The heights it is best cut short at, from the least: through a line of
   * it, so that one sees that it goes on.
   */
  cuts?: readonly number[];
  height: number;
  width: number;
}

export interface Spot {
  /** Its own, or less when it has to scroll. */
  height: number;
  left: number;
  side: "above" | "below" | "beside";
  top: number;
}

const clamp = (value: number, least: number, most: number) =>
  Math.max(least, Math.min(value, most));

/** How tall a sheet is in that much room. */
const tallIn = ({ cuts, height }: Sheet, room: number) =>
  height <= room ? height : (cuts?.findLast((cut) => cut <= room) ?? room);

/**
 * Under its anchor, or over it: on the side asked for when it fits there, on
 * the other when it fits only there, else where there is the most room. On
 * the side of it when neither has much (a phone lying down, its keyboard
 * up). `end` lines up their right edges rather than their left ones.
 */
export function spotFor(
  anchor: Box,
  sheet: Sheet,
  seen: Box,
  { above = false, end = false } = {},
): Spot {
  const top = seen.top + MARGIN;
  const bottom = seen.bottom - MARGIN;
  const least = seen.left + MARGIN;
  const most = seen.right - MARGIN - sheet.width;
  // Between the edges, even when what opened it is out of them.
  const room = {
    above: clamp(anchor.top - GAP, top, bottom) - top,
    below: bottom - clamp(anchor.bottom + GAP, top, bottom),
  };
  const sides = above
    ? (["above", "below"] as const)
    : (["below", "above"] as const);
  const side =
    sides.find((side) => sheet.height <= room[side]) ??
    (room[sides[1]] > room[sides[0]] ? sides[1] : sides[0]);

  if (room[side] < Math.min(sheet.height, TOO_SHORT)) {
    const beside = [anchor.right + GAP, anchor.left - GAP - sheet.width].find(
      (left) => left >= least && left <= most,
    );
    if (beside !== undefined || room[side] < HARDLY) {
      const height = tallIn(sheet, Math.max(0, bottom - top));
      return {
        height,
        left: beside ?? clamp(anchor.left, least, most),
        side: "beside",
        top: clamp(anchor.top, top, bottom - height),
      };
    }
  }
  const height = tallIn(sheet, room[side]);
  return {
    height,
    left: clamp(end ? anchor.right - sheet.width : anchor.left, least, most),
    side,
    // Scrolled out of sight, what opened it does not take it along.
    top: clamp(
      side === "above" ? anchor.top - GAP - height : anchor.bottom + GAP,
      top,
      bottom - height,
    ),
  };
}
