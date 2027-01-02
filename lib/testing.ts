// For the tests: whether a text made to be slow is.

import { expect } from "bun:test";

/** What something takes of the processor, in milliseconds: the rest of a busy machine does not count. */
function spent(run: () => unknown): number {
  const before = process.cpuUsage();
  run();
  const { system, user } = process.cpuUsage(before);
  return (system + user) / 1000;
}

const LONG = 32_000;
const TIMES = 16;

/**
 * A text sixteen times longer takes some sixteen times longer; 256 times,
 * when each of its signs is tried against all the others.
 */
export function expectSteady(run: (length: number) => unknown) {
  const least = (length: number) =>
    Math.min(...Array.from({ length: 3 }, () => spent(() => run(length))));
  const short = least(LONG / TIMES);
  // Under some milliseconds, the clock says nothing.
  expect(least(LONG)).toBeLessThan(Math.max(20, 4 * TIMES * short));
}
