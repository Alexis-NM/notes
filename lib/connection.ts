import "server-only";
import { neon } from "@neondatabase/serverless";
import { keysFromEnvironment } from "./crypto";
import { reachLocalDatabase } from "./neon";
import type { Db } from "./queries";

let connection: Db | null = null;

/**
 * The database and the keys of the notes, made at the first query (not when
 * the module loads: a build, or a preview without secrets, needs neither).
 * Queries go over HTTP: one round trip each, or one for a whole
 * `sql.transaction([...])`.
 */
export function db(): Db {
  if (!connection) {
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error("DATABASE_URL is not set.");
    }
    reachLocalDatabase(url);
    connection = { keys: keysFromEnvironment(), sql: neon(url) };
  }
  return connection;
}

/**
 * A database error as it may be logged: its code, never its message or its
 * detail, which can quote the row it was about. The error the caller gets
 * says nothing more.
 */
function quietly(error: unknown, what: string): Error {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code: unknown }).code)
      : "unknown";
  console.error(`[notes] ${what} failed (${code}).`);
  return new Error(`${what} failed.`);
}

/** Runs a query; if it fails, the error goes through quietly(). */
export async function quietlyRun<T>(
  what: string,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw quietly(error, what);
  }
}
