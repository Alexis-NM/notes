// Notes are sealed before they reach the database: AES-256-GCM, with a key
// only the server holds (NOTES_KEY, in Vercel). Whoever reads the database
// (a leaked connection string, a backup, a branch, Neon's console) reads
// nothing but noise. Each value is bound to its place, the row and the column
// it belongs to: moved elsewhere, it no longer opens.

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** The format, in front of every sealed value: `v1.<iv>.<tag>.<data>`. */
const FORMAT = "v1";
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

/** The key to seal with, and the one before it while it is being replaced. */
export interface Keys {
  current: Buffer;
  previous?: Buffer;
}

/** A key as the environment holds it: 32 random bytes, in base64. */
export function keyFrom(value: string | undefined, name: string): Buffer {
  if (!value) {
    throw new Error(`${name} is not set.`);
  }
  const key = Buffer.from(value.trim(), "base64");
  if (key.length !== 32) {
    throw new Error(`${name} must hold 32 bytes, in base64.`);
  }
  return key;
}

/** The keys of the environment: NOTES_KEY, and NOTES_KEY_PREVIOUS if set. */
export function keysFromEnvironment(): Keys {
  return {
    current: keyFrom(process.env.NOTES_KEY, "NOTES_KEY"),
    previous: process.env.NOTES_KEY_PREVIOUS
      ? keyFrom(process.env.NOTES_KEY_PREVIOUS, "NOTES_KEY_PREVIOUS")
      : undefined,
  };
}

/** Where a value lives, authenticated with it. */
export const place = {
  folderName: (id: string) => `folder:${id}:name`,
  noteContent: (id: string) => `note:${id}:content`,
  noteTitle: (id: string) => `note:${id}:title`,
};

export function seal(plain: string, where: string, key: Buffer): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", key, iv, {
    authTagLength: TAG_LENGTH,
  });
  cipher.setAAD(Buffer.from(where, "utf8"));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [
    FORMAT,
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    data.toString("base64url"),
  ].join(".");
}

export const isSealed = (value: string) => value.startsWith(`${FORMAT}.`);

function openWith(parts: Buffer[], where: string, key: Buffer): string {
  const [iv, tag, data] = parts;
  const decipher = createDecipheriv("aes-256-gcm", key, iv, {
    authTagLength: TAG_LENGTH,
  });
  decipher.setAAD(Buffer.from(where, "utf8"));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString(
    "utf8",
  );
}

/**
 * The text of a sealed value. Throws, without ever saying what the value
 * holds, when it is not sealed, damaged, moved from its place, or sealed
 * with a key the server no longer has.
 */
export function unseal(value: string, where: string, keys: Keys): string {
  const [format, iv, tag, data, ...rest] = value.split(".");
  const parts = [iv, tag, data].map((part) =>
    Buffer.from(part ?? "", "base64url"),
  );
  if (
    format !== FORMAT ||
    data === undefined ||
    rest.length > 0 ||
    parts[0].length !== IV_LENGTH ||
    parts[1].length !== TAG_LENGTH
  ) {
    throw new Error(`Not a sealed value (${where}).`);
  }
  for (const key of [keys.current, keys.previous]) {
    if (!key) {
      continue;
    }
    try {
      return openWith(parts, where, key);
    } catch {
      // The other key, if any.
    }
  }
  throw new Error(`A sealed value does not open (${where}).`);
}
