// Applies the SQL files of migrations/ that have not run yet, in name order,
// each in its own transaction. Run with `bun run migrate`: Bun loads
// .env.local, filled by `vercel env pull` (or copied from env.example for
// the local database).
import { readdir, readFile } from "node:fs/promises";
import { Client } from "@neondatabase/serverless";
import { reachLocalDatabase } from "../lib/neon";

// Schema changes go through a direct connection, not the pooler.
const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) {
  throw new Error("DATABASE_URL_UNPOOLED or DATABASE_URL must be set.");
}
reachLocalDatabase(url);

const dir = new URL("../migrations/", import.meta.url);
const files = (await readdir(dir))
  .filter((name) => /^\d{4}_[\w-]+\.sql$/.test(name))
  .sort();

const client = new Client(url);
await client.connect();
try {
  await client.query(`
    create table if not exists migrations (
      name text primary key,
      applied_at timestamptz not null default now()
    )
  `);
  const { rows } = await client.query<{ name: string }>(
    "select name from migrations",
  );
  const applied = new Set(rows.map((row) => row.name));
  const pending = files.filter((name) => !applied.has(name));

  for (const name of pending) {
    const text = await readFile(new URL(name, dir), "utf8");
    await client.query("begin");
    try {
      await client.query(text);
      await client.query("insert into migrations (name) values ($1)", [name]);
      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      throw error;
    }
    console.log(`Applied ${name}`);
  }
  console.log(
    pending.length > 0 ? "Database up to date." : "Nothing to apply.",
  );
} finally {
  await client.end();
}
