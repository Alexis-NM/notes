// The second factor of the login (RFC 6238): a 6-digit code that changes
// every 30 seconds, made by the owner's password manager or authenticator
// from a secret shared with the server (SITE_TOTP_SECRET, in base32). A
// stolen password alone opens nothing.

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

/** Spaces, dashes, case and padding aside, as authenticators show secrets. */
export function base32Decode(text: string): Buffer {
  const clean = text.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const index = ALPHABET.indexOf(char);
    if (index < 0) {
      throw new Error("Not base32.");
    }
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** RFC 4226: the code of a counter. */
export function hotp(secret: Buffer, counter: number, digits = 6): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac("sha1", secret).update(message).digest();
  const offset = mac[mac.length - 1] & 0xf;
  const code = (mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits;
  return String(code).padStart(digits, "0");
}

const STEP_SECONDS = 30;

export const stepAt = (now: number) => Math.floor(now / 1000 / STEP_SECONDS);

/**
 * The step a code belongs to, if it is the code of now or of the step
 * before or after (clocks drift); null otherwise. Each step is used once
 * (see takeTotpStep in lib/queries.ts).
 */
export function matchingStep(
  secret: Buffer,
  code: string,
  now = Date.now(),
): number | null {
  const digits = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(digits)) {
    return null;
  }
  const current = stepAt(now);
  let found: number | null = null;
  // Every candidate is compared, in constant time, whatever matches first.
  for (const step of [current - 1, current, current + 1]) {
    if (timingSafeEqual(Buffer.from(hotp(secret, step)), Buffer.from(digits))) {
      found ??= step;
    }
  }
  return found;
}

/** A new secret: 20 random bytes, as authenticators expect them. */
export const newSecret = () => base32Encode(randomBytes(20));

/** The setup address an authenticator reads (pasted, or from a QR code). */
export function otpauthUri(secret: string, account: string, issuer: string) {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({
    algorithm: "SHA1",
    digits: "6",
    issuer,
    period: String(STEP_SECONDS),
    secret,
  });
  return `otpauth://totp/${label}?${params}`;
}

/**
 * Whether the password alone may open the notes, when no secret is set: where
 * the app is developed. Not on the site itself, where a secret missing is a
 * mistake, which would take the second factor away without a word.
 */
export const opensWithoutCode = (environment = process.env.NODE_ENV) =>
  environment !== "production";

/** The secret of the environment, or null without one (see opensWithoutCode). */
export function totpSecret(): Buffer | null {
  const value = process.env.SITE_TOTP_SECRET;
  if (!value) {
    return null;
  }
  const secret = base32Decode(value);
  if (secret.length < 16) {
    throw new Error("SITE_TOTP_SECRET is too short: 16 bytes at least.");
  }
  return secret;
}
