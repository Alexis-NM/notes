// The app the tests are run on: the one compiled last (`bun run build`), on a
// database of its own beside the one of development (docker-compose.yml),
// made empty at the start and dropped at the end, behind HTTPS.

import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { neon } from "@neondatabase/serverless";
import { hashPassword } from "@/lib/auth";
import { LOCAL_DATABASE_HOST, reachLocalDatabase } from "@/lib/neon";
import { APP_PORT, HTTPS, HTTPS_PORT } from "./places";
import { NOTES_KEY, PASSWORD, SESSION_SECRET, TOTP_SECRET } from "./secrets";

const DATABASE = "notes_ui";
const at = (name: string) =>
  `postgres://postgres:postgres@${LOCAL_DATABASE_HOST}:5432/${name}`;

// Only ever the local server, whatever the environment says.
reachLocalDatabase(at(DATABASE));
const server = neon(at("notes"));
const drop = () =>
  server.query(`drop database if exists ${DATABASE} with (force)`);

const env = {
  ...process.env,
  DATABASE_URL: at(DATABASE),
  DATABASE_URL_UNPOOLED: at(DATABASE),
  NEXT_TELEMETRY_DISABLED: "1",
  NOTES_KEY,
  SESSION_SECRET,
  SITE_PASSWORD_HASH: await hashPassword(PASSWORD),
  SITE_TOTP_SECRET: TOTP_SECRET,
};

await drop();
await server.query(`create database ${DATABASE}`);
execFileSync("bun", ["scripts/migrate.ts"], { env, stdio: "inherit" });

const app = spawn(
  "bunx",
  ["next", "start", "--port", `${APP_PORT}`, "--hostname", "127.0.0.1"],
  { env, stdio: "inherit" },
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
 * (isFromThisSite, lib/auth.ts); from anywhere else, it stays so.
 */
const originOf = ({ headers, url }: http.IncomingMessage) =>
  url?.startsWith("/api/") && headers.origin === HTTPS
    ? { origin: `https://localhost:${APP_PORT}` }
    : {};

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
          response.writeHead(answer.statusCode ?? 502, answer.headers);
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
  await drop().catch(() => {});
  process.exit(code);
}
process.on("SIGTERM", () => stop());
process.on("SIGINT", () => stop());
app.on("exit", (code) => stop(code ?? 1));
