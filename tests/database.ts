// A database for the time of some tests, beside the one of development, on
// the local server (docker-compose.yml): empty at the start, with the tables
// of migrations/, and dropped at the end.

import { execFileSync } from "node:child_process";
import { neon } from "@neondatabase/serverless";
import { LOCAL_DATABASE_HOST, reachLocalDatabase } from "../lib/neon";

const at = (name: string) =>
  `postgres://postgres:postgres@${LOCAL_DATABASE_HOST}:5432/${name}`;

/** Only ever on the local server, whatever the environment says. */
export async function temporaryDatabase(name: string) {
  const url = at(name);
  reachLocalDatabase(url);
  const server = neon(at("postgres"));
  const drop = () =>
    server.query(`drop database if exists ${name} with (force)`);
  await drop();
  await server.query(`create database ${name}`);
  const env = {
    ...process.env,
    DATABASE_URL: url,
    DATABASE_URL_UNPOOLED: url,
  };
  execFileSync("bun", ["scripts/migrate.ts"], { env });
  return { drop, env };
}
