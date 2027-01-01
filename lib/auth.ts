// Login to the private notes: one password, whose scrypt hash is in
// SITE_PASSWORD_HASH, a code made from SITE_TOTP_SECRET (lib/totp.ts), and
// a session cookie signed with SESSION_SECRET, whose session lives in the
// database (lib/session.ts). Changing SESSION_SECRET logs every device out.
// The pure parts live here: proxy.ts and the tests use them without the
// database.

import {
  createHash,
  createHmac,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from "node:crypto";

// ---------------------------------------------------------------------------
// Password

interface ScryptParams {
  /** log2 of scrypt's N. */
  cost: number;
  keyLength: number;
  p: number;
  r: number;
}

/** 32 MiB of memory per hash: slow to guess, quick enough to log in. */
const SCRYPT: ScryptParams = { cost: 15, r: 8, p: 1, keyLength: 32 };

const deriveKey = (password: string, salt: Buffer, params: ScryptParams) =>
  new Promise<Buffer>((resolve, reject) => {
    scrypt(
      password,
      salt,
      params.keyLength,
      { N: 2 ** params.cost, r: params.r, p: params.p, maxmem: 2 ** 26 },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });

/** `scrypt:<cost>:<r>:<p>:<salt>:<key>`, hex: no `$`, which .env files expand. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt, SCRYPT);
  const { cost, r, p } = SCRYPT;
  return ["scrypt", cost, r, p, salt.toString("hex"), key.toString("hex")].join(
    ":",
  );
}

/** A hash as hashPassword writes it: a 16-byte salt and a 32-byte key, in hex. */
const HASH =
  /^scrypt:(\d{1,2}):(\d{1,2}):(\d{1,2}):([0-9a-f]{32}):([0-9a-f]{64})$/;

/**
 * Compares in constant time, with the parameters stored in the hash. A hash
 * cut short or damaged is refused: its key would be shorter, down to an empty
 * one that any password matches.
 */
export async function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
  const parts = HASH.exec(hash.trim());
  if (!parts) {
    throw new Error("SITE_PASSWORD_HASH is malformed.");
  }
  const [, cost, r, p, salt, key] = parts;
  const expected = Buffer.from(key, "hex");
  const actual = await deriveKey(password, Buffer.from(salt, "hex"), {
    cost: Number(cost),
    r: Number(r),
    p: Number(p),
    keyLength: expected.length,
  });
  return timingSafeEqual(actual, expected);
}

/** Longer is refused before hashing, which would cost the server for nothing. */
const MAX_PASSWORD_LENGTH = 1024;

export function checkPassword(password: string): Promise<boolean> {
  const hash = process.env.SITE_PASSWORD_HASH;
  if (!hash) {
    throw new Error("SITE_PASSWORD_HASH is not set.");
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return Promise.resolve(false);
  }
  return verifyPassword(password, hash);
}

// ---------------------------------------------------------------------------
// A failed login

/** What the checks take, and some room. */
const FAILURE_TURN = 1500;

/**
 * How long a failed login still waits, after checks that took `spent` ms.
 * They are not the same whatever was wrong: a right password is noted in the
 * database, one too long is not even hashed. Every failure is answered at the
 * end of the same turn, or of a later one when the database was slow, so that
 * its time says nothing of the password.
 */
export const failureWait = (spent: number): number =>
  Math.max(1, Math.ceil(spent / FAILURE_TURN)) * FAILURE_TURN - spent;

// ---------------------------------------------------------------------------
// Session cookie: `<expiry in ms>.<token>.<HMAC-SHA256 of both, base64url>`.
// The token names the session's row in the database, by its SHA-256 (see
// lib/session.ts): logging out deletes the row, and the cookie, even copied,
// no longer opens anything. The signature lets proxy.ts check a cookie
// without the database; the database has the last word, and a cookie it
// refuses is dropped (app/api/session).

/** `__Host-`: only this exact host can set it, not another *.ondes.dev. */
export const SESSION_COOKIE = "__Host-session";

const DAY = 86_400_000;
/**
 * The longest a session lasts: its cookie is set once, for that long, and
 * never prolonged. The database ends it sooner, after 30 days unused
 * (lib/queries.ts, touchSession).
 */
export const SESSION_MAX = 90 * DAY;

export function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error("SESSION_SECRET is not set.");
  }
  return secret;
}

const encoder = new TextEncoder();

const hmacKey = (secret: string) =>
  crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );

/** 32 random bytes: the session, as only its cookie holds it. */
export const newToken = () => randomBytes(32).toString("base64url");

/** What the database keeps of a token: its SHA-256, which opens nothing. */
export const tokenId = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export async function signSession(
  expiresAt: number,
  token: string,
  secret: string,
): Promise<string> {
  const payload = `${expiresAt}.${token}`;
  const signature = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(secret),
    encoder.encode(payload),
  );
  return `${payload}.${Buffer.from(signature).toString("base64url")}`;
}

const DIGITS = /^\d+$/;
const TOKEN = /^[\w-]{43}$/;

export interface SessionCookie {
  expiresAt: number;
  token: string;
}

/** The expiry and token of a genuine, unexpired session cookie, null otherwise. */
export async function readSession(
  value: string | undefined,
  secret: string,
  now = Date.now(),
): Promise<SessionCookie | null> {
  const [expiry, token, signature, ...rest] = value?.split(".") ?? [];
  if (
    !(
      expiry &&
      token &&
      signature &&
      DIGITS.test(expiry) &&
      TOKEN.test(token)
    ) ||
    rest.length > 0
  ) {
    return null;
  }
  // crypto.subtle.verify compares in constant time.
  const genuine = await crypto.subtle.verify(
    "HMAC",
    await hmacKey(secret),
    Buffer.from(signature, "base64url"),
    encoder.encode(`${expiry}.${token}`),
  );
  const expiresAt = Number(expiry);
  return genuine && expiresAt > now ? { expiresAt, token } : null;
}

export const sessionCookie = async (token: string, now = Date.now()) => {
  const expiresAt = now + SESSION_MAX;
  return {
    name: SESSION_COOKIE,
    value: await signSession(expiresAt, token, sessionSecret()),
    httpOnly: true,
    secure: true,
    sameSite: "lax" as const,
    path: "/",
    expires: new Date(expiresAt),
  };
};

/** A `__Host-` cookie is only replaced with the same attributes. */
export const expiredSessionCookie = () => ({
  name: SESSION_COOKIE,
  value: "",
  httpOnly: true,
  secure: true,
  sameSite: "lax" as const,
  path: "/",
  expires: new Date(0),
});

/**
 * Whether a request comes from one of the site's own pages: a browser says
 * where a request that changes something comes from, and another site's page
 * cannot say it is this one. Anything else is refused, such as no Origin, or
 * the "null" a sandboxed page sends.
 */
export function isFromThisSite(request: Request): boolean {
  const origin = request.headers.get("origin");
  return (
    origin !== null &&
    URL.canParse(origin) &&
    new URL(origin).host === new URL(request.url).host
  );
}

/**
 * "Safari sur iPhone": what the list of devices shows of a session. Only
 * this is kept of the browser's description.
 */
export function deviceLabel(userAgent: string | null): string {
  const agent = userAgent ?? "";
  const browser = /Edg\//.test(agent)
    ? "Edge"
    : /Firefox\/|FxiOS/.test(agent)
      ? "Firefox"
      : /Chrome\/|CriOS/.test(agent)
        ? "Chrome"
        : /Safari\//.test(agent)
          ? "Safari"
          : "Navigateur";
  const system = /iPhone/.test(agent)
    ? "iPhone"
    : /iPad/.test(agent)
      ? "iPad"
      : /Android/.test(agent)
        ? "Android"
        : /Mac OS X|Macintosh/.test(agent)
          ? "Mac"
          : /Windows/.test(agent)
            ? "Windows"
            : /Linux/.test(agent)
              ? "Linux"
              : "";
  return system ? `${browser} sur ${system}` : browser;
}

// ---------------------------------------------------------------------------
// Where to go once logged in

/** Where the notes open: proxy.ts sends this on to a new note. */
export const HOME = "/notes";

/**
 * The page asked for before logging in (`?next=`), if it is one of the
 * private notes: never another site (`//evil.example`, `/\evil.example`),
 * which an open redirect would send the browser to.
 */
export function afterLogin(next: unknown): string {
  if (
    typeof next === "string" &&
    next.length <= 200 &&
    /^\/notes(\/[\w-]*)*(\?[\w=&-]*)?$/.test(next)
  ) {
    return next;
  }
  return HOME;
}

/**
 * The client's address, to slow down guessing from one place. Vercel sets
 * x-forwarded-for itself and drops any the client sent.
 */
export function clientAddress(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (forwarded || headers.get("x-real-ip") || "local").slice(0, 64);
}

/**
 * What the failed logins keep of an address: a keyed hash, enough to count
 * the attempts from one place, not to know where it is.
 */
export const addressKey = (address: string, secret: string) =>
  createHmac("sha256", secret).update(address).digest("hex").slice(0, 32);
