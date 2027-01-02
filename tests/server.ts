// The app the tests are run on: the one compiled last (`bun run build`), on a
// database of its own (database.ts), behind HTTPS.

import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hashPassword } from "@/lib/auth";
import { temporaryDatabase } from "./database";
import { APP_PORT, HTTPS, HTTPS_PORT } from "./places";
import { NOTES_KEY, PASSWORD, SESSION_SECRET, TOTP_SECRET } from "./secrets";

const database = await temporaryDatabase("notes_ui");

const app = spawn(
  "bunx",
  ["next", "start", "--port", `${APP_PORT}`, "--hostname", "127.0.0.1"],
  {
    env: {
      ...database.env,
      NEXT_TELEMETRY_DISABLED: "1",
      NOTES_KEY,
      SESSION_SECRET,
      SITE_PASSWORD_HASH: await hashPassword(PASSWORD),
      SITE_TOTP_SECRET: TOTP_SECRET,
    },
    stdio: "inherit",
  },
);

// A certificate for the time of the tests, which nothing else trusts.
const dir = mkdtempSync(join(tmpdir(), "notes-ui-"));
const [key, cert] = [join(dir, "key"), join(dir, "cert")];
execFileSync(
  "openssl",
  [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-days",
    "2",
    "-subj",
    "/CN=localhost",
    "-keyout",
    key,
    "-out",
    cert,
  ],
  { stdio: "ignore" },
);

/**
 * Online, the app knows at which address it is asked; started by itself, only
 * its own. What the page asks of the API is said to come from there
 * (isFromThisSite, lib/auth.ts); from anywhere else, it stays so. And where
 * the app sends the page on to is behind the relay as well.
 */
const OWN = `https://localhost:${APP_PORT}`;
const originOf = ({ headers, url }: http.IncomingMessage) =>
  url?.startsWith("/api/") && headers.origin === HTTPS ? { origin: OWN } : {};
const locationOf = ({ headers: { location } }: http.IncomingMessage) =>
  location ? { location: location.replace(OWN, HTTPS) } : {};

const relay = https
  .createServer(
    { cert: readFileSync(cert), key: readFileSync(key) },
    (request, response) => {
      const onward = http.request(
        {
          headers: {
            ...request.headers,
            ...originOf(request),
            "x-forwarded-proto": "https",
          },
          host: "127.0.0.1",
          method: request.method,
          path: request.url,
          port: APP_PORT,
        },
        (answer) => {
          response.writeHead(answer.statusCode ?? 502, {
            ...answer.headers,
            ...locationOf(answer),
          });
          answer.pipe(response);
        },
      );
      onward.on("error", () => {
        response.writeHead(502);
        response.end();
      });
      request.pipe(onward);
      response.on("close", () => onward.destroy());
    },
  )
  .listen(HTTPS_PORT, "127.0.0.1");
rmSync(dir, { recursive: true });

let stopping = false;
async function stop(code = 0) {
  if (stopping) {
    return;
  }
  stopping = true;
  relay.close();
  app.kill();
  await database.drop().catch(() => {});
  process.exit(code);
}
process.on("SIGTERM", () => stop());
process.on("SIGINT", () => stop());
app.on("exit", (code) => stop(code ?? 1));
