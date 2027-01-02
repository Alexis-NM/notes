// What the tests share.

import { expect } from "bun:test";

/** With these variables for the time of a test, then as before. */
export async function withEnvironment(
  variables: Record<string, string | undefined>,
  run: () => Promise<void>,
) {
  const set = (values: Record<string, string | undefined>) => {
    for (const name of Object.keys(variables)) {
      if (values[name] === undefined) {
        // Assigning undefined would leave the text "undefined".
        delete process.env[name];
      } else {
        process.env[name] = values[name];
      }
    }
  };
  const before = { ...process.env };
  set(variables);
  try {
    await run();
  } finally {
    set(before);
  }
}

/** What it takes of the processor, in milliseconds: others do not count. */
function spent(run: () => unknown): number {
  const before = process.cpuUsage();
  run();
  const { system, user } = process.cpuUsage(before);
  return (system + user) / 1000;
}

const LONG = 32_000;
const TIMES = 16;
/** Under that many milliseconds no one would notice, whatever the growth. */
const UNNOTICED = 100;

/**
 * A text sixteen times longer takes some sixteen times longer; 256 times,
 * when each of its signs is tried against all the others.
 */
export function expectSteady(run: (length: number) => unknown) {
  const least = (length: number) =>
    Math.min(...Array.from({ length: 3 }, () => spent(() => run(length))));
  const long = least(LONG);
  if (long > UNNOTICED) {
    expect(long).toBeLessThan(4 * TIMES * least(LONG / TIMES));
  }
}
