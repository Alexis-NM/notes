import { randomBytes } from "node:crypto";
import { defineConfig, type Project } from "@playwright/test";
import { HTTPS, SESSION_FILE } from "./tests/places";
import { SCREENS, type Screen } from "./tests/screens";

// The interface, used as it will be: on phones with their keyboard up, on
// tablets, on computers, in Safari's engine and in Chrome's. Against the
// compiled app, on a database of its own (tests/server.ts):
//   docker compose up -d && bun run build && bun run test:ui

/** Of this run alone: the password and the keys come from it (tests/secrets.ts). */
process.env.UI_SECRET ??= randomBytes(32).toString("hex");

const on = (
  screen: Screen,
  browserName: "chromium" | "webkit",
  testMatch: string[],
): Project => ({
  dependencies: ["login"],
  name: `${screen} (${browserName})`,
  testMatch,
  use: {
    ...SCREENS[screen],
    browserName,
    launchOptions:
      browserName === "chromium"
        ? // Of the service worker too, whose errors would be the page's.
          { args: ["--ignore-certificate-errors"] }
        : {},
    storageState: SESSION_FILE,
  },
});

/** Everything, on one screen of each kind. */
const ALL = ["*.spec.ts"];
/** What depends on the room there is, on those with the least. */
const ROOM = ["floating.spec.ts", "layout.spec.ts"];
/** With more room than others, only what the page makes of it. */
const PAGE = ["layout.spec.ts"];

export default defineConfig({
  expect: { timeout: 7000 },
  forbidOnly: !!process.env.CI,
  fullyParallel: true,
  outputDir: "test-results",
  projects: [
    {
      name: "login",
      teardown: "last",
      testMatch: "login.setup.ts",
      use: { ...SCREENS.laptop, browserName: "webkit" },
    },
    {
      name: "last",
      testMatch: "last.teardown.ts",
      use: {
        ...SCREENS.phone,
        browserName: "webkit",
        storageState: SESSION_FILE,
      },
    },
    on("phone", "webkit", ALL),
    on("desktop", "chromium", ALL),
    on("laptop", "webkit", [...ROOM, "typing.spec.ts"]),
    on("smallest", "webkit", ROOM),
    on("small", "webkit", ROOM),
    on("large", "webkit", PAGE),
    on("lying", "webkit", ROOM),
    on("tablet", "webkit", ROOM),
    on("tabletLying", "webkit", ROOM),
    on("wide", "chromium", PAGE),
  ],
  reporter: process.env.CI ? [["github"], ["list"]] : [["line"]],
  retries: process.env.CI ? 1 : 0,
  testDir: "tests",
  // For a whole test, on a slow machine: a step that hangs is told in 7 s.
  timeout: 60_000,
  use: {
    actionTimeout: 7000,
    baseURL: HTTPS,
    ignoreHTTPSErrors: true,
    locale: "fr-FR",
    screenshot: "only-on-failure",
    // What led to a failure, seen step by step (`bunx playwright show-trace`).
    trace: process.env.CI ? "on-first-retry" : "off",
  },
  webServer: {
    command: "bun tests/server.ts",
    gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
    ignoreHTTPSErrors: true,
    stdout: "pipe",
    timeout: 60_000,
    url: `${HTTPS}/login`,
  },
  workers: process.env.CI ? 4 : "50%",
});
