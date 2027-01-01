// Seals what the database holds in clear (rows written before encryption,
// see migrations/0002_security.sql), and seals again with NOTES_KEY what was
// sealed with NOTES_KEY_PREVIOUS (a key being replaced). Then checks that
// everything is sealed and opens. Idempotent: run it again at will.
//   bun run seal-notes
// Replacing the key: put the old one in NOTES_KEY_PREVIOUS and the new one
// in NOTES_KEY (`openssl rand -base64 32`), and deploy, so that the site
// writes with the new one. Then run this, twice: what was saved meanwhile is
// sealed again too. Only then remove NOTES_KEY_PREVIOUS (README.md).
import { Client } from "@neondatabase/serverless";
import {
  isSealed,
  keysFromEnvironment,
  place,
  seal,
  unseal,
} from "../lib/crypto";
import { reachLocalDatabase } from "../lib/neon";

const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) {
  throw new Error("DATABASE_URL_UNPOOLED or DATABASE_URL must be set.");
}
reachLocalDatabase(url);
const keys = keysFromEnvironment();

/** The value sealed with the current key, whatever it was. */
function resealed(value: string, where: string): string {
  const plain = isSealed(value) ? unseal(value, where, keys) : value;
  return seal(plain, where, keys.current);
}

/** Whether the value opens with the current key alone. */
function current(value: string, where: string): boolean {
  try {
    unseal(value, where, { current: keys.current });
    return true;
  } catch {
    return false;
  }
}

const client = new Client(url);
await client.connect();
try {
  await client.query("begin");
  let changed = 0;
  const notes = await client.query<{
    content: string;
    id: string;
    title: string;
  }>("select id, title, content from notes for update");
  for (const note of notes.rows) {
    const title = place.noteTitle(note.id);
    const content = place.noteContent(note.id);
    if (current(note.title, title) && current(note.content, content)) {
      continue;
    }
    await client.query(
      "update notes set title = $1, content = $2 where id = $3",
      [resealed(note.title, title), resealed(note.content, content), note.id],
    );
    changed++;
  }
  const folders = await client.query<{ id: string; name: string }>(
    "select id, name from folders for update",
  );
  for (const folder of folders.rows) {
    const where = place.folderName(folder.id);
    if (current(folder.name, where)) {
      continue;
    }
    await client.query("update folders set name = $1 where id = $2", [
      resealed(folder.name, where),
      folder.id,
    ]);
    changed++;
  }
  // Every row is sealed now: the constraints hold for the old rows too.
  await client.query(
    "alter table notes validate constraint notes_title_sealed",
  );
  await client.query(
    "alter table notes validate constraint notes_content_sealed",
  );
  await client.query(
    "alter table folders validate constraint folders_name_sealed",
  );
  await client.query("commit");
  console.log(
    changed > 0 ? `Sealed ${changed} rows.` : "Everything was already sealed.",
  );
} catch (error) {
  await client.query("rollback");
  throw error;
} finally {
  await client.end();
}
