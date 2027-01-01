import { describe, expect, test } from "bun:test";
import {
  addressKey,
  afterLogin,
  clientAddress,
  deviceLabel,
  failureWait,
  HOME,
  hashPassword,
  isFromThisSite,
  newToken,
  readSession,
  SESSION_MAX,
  sessionCookie,
  signSession,
  tokenId,
  verifyPassword,
} from "./auth";

const SECRET = "s".repeat(64);
const NOW = 1_795_000_000_000;
const DAY = 86_400_000;

describe("hashPassword and verifyPassword", () => {
  test("accept the password, refuse any other", async () => {
    const hash = await hashPassword("correct horse battery staple");
    expect(hash).toMatch(/^scrypt:15:8:1:[0-9a-f]{32}:[0-9a-f]{64}$/);
    expect(await verifyPassword("correct horse battery staple", hash)).toBe(
      true,
    );
    expect(await verifyPassword("correct horse battery stapl", hash)).toBe(
      false,
    );
    expect(await verifyPassword("", hash)).toBe(false);
  });

  test("salt each hash", async () => {
    expect(await hashPassword("same")).not.toBe(await hashPassword("same"));
  });

  test("throw on a malformed hash rather than letting anyone in", async () => {
    const hash = await hashPassword("x");
    const [salt, key] = hash.split(":").slice(4);
    for (const malformed of [
      "",
      "bcrypt:1:2:3:aa:bb",
      // A key that is not hex would be read as empty, which any password matches.
      `scrypt:15:8:1:${salt}:zz`,
      `scrypt:15:8:1:${salt}:${"z".repeat(64)}`,
      // Cut short: fewer bytes to guess.
      hash.slice(0, -2),
      `scrypt:15:8:1:${salt.slice(2)}:${key}`,
      `${hash}:00`,
      `scrypt:15:8::${salt}:${key}`,
    ]) {
      await expect(verifyPassword("x", malformed)).rejects.toThrow("malformed");
    }
  });

  test("accept a hash pasted with a line break after it", async () => {
    const hash = await hashPassword("x");
    expect(await verifyPassword("x", `${hash}\n`)).toBe(true);
  });
});

describe("failureWait", () => {
  test("ends every failure at the same time, whatever its checks took", () => {
    for (const spent of [0, 12, 180, 420.5, 1499, 1500]) {
      expect(spent + failureWait(spent)).toBe(1500);
    }
  });

  test("gives a slow database a whole turn more, never something between", () => {
    for (const spent of [1500.1, 1900, 2999]) {
      expect(spent + failureWait(spent)).toBeCloseTo(3000);
    }
    expect(failureWait(3000)).toBe(0);
  });
});

describe("session cookies", () => {
  const token = newToken();

  test("read back the expiry and the token of a genuine cookie", async () => {
    const cookie = await signSession(NOW + DAY, token, SECRET);
    expect(await readSession(cookie, SECRET, NOW)).toEqual({
      expiresAt: NOW + DAY,
      token,
    });
  });

  test("refuse an expired cookie", async () => {
    const cookie = await signSession(NOW, token, SECRET);
    expect(await readSession(cookie, SECRET, NOW)).toBeNull();
  });

  test("refuse a cookie signed with another secret", async () => {
    const cookie = await signSession(NOW + DAY, token, "another secret");
    expect(await readSession(cookie, SECRET, NOW)).toBeNull();
  });

  test("refuse a pushed-back expiry, and another token", async () => {
    const cookie = await signSession(NOW + DAY, token, SECRET);
    const [, , signature] = cookie.split(".");
    expect(
      await readSession(
        `${NOW + 365 * DAY}.${token}.${signature}`,
        SECRET,
        NOW,
      ),
    ).toBeNull();
    expect(
      await readSession(`${NOW + DAY}.${newToken()}.${signature}`, SECRET, NOW),
    ).toBeNull();
  });

  test("refuse anything else", async () => {
    for (const value of [
      undefined,
      "",
      ".",
      "..",
      "abc.def.ghi",
      `${NOW + DAY}`,
      `${NOW + DAY}.${token}`,
      `${NOW + DAY}.${token}.`,
      `${NOW + DAY}.short.${"A".repeat(43)}`,
      `${NOW + DAY}.${token}.a.b`,
      `-1.${token}.${"A".repeat(43)}`,
    ]) {
      expect(await readSession(value, SECRET, NOW)).toBeNull();
    }
  });

  test("keep only a token's hash in the database", () => {
    expect(newToken()).toMatch(/^[\w-]{43}$/);
    expect(newToken()).not.toBe(newToken());
    expect(tokenId(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(tokenId(token)).not.toContain(token);
    expect(tokenId(token)).toBe(tokenId(token));
  });

  test("set a cookie once, for 90 days at most", async () => {
    const secret = process.env.SESSION_SECRET;
    process.env.SESSION_SECRET = SECRET;
    try {
      const cookie = await sessionCookie(token, NOW);
      expect(SESSION_MAX).toBe(90 * DAY);
      expect(cookie.expires.getTime()).toBe(NOW + SESSION_MAX);
      expect(cookie).toMatchObject({
        httpOnly: true,
        name: "__Host-session",
        path: "/",
        sameSite: "lax",
        secure: true,
      });
      expect(await readSession(cookie.value, SECRET, NOW + 89 * DAY)).toEqual({
        expiresAt: NOW + SESSION_MAX,
        token,
      });
      expect(await readSession(cookie.value, SECRET, NOW + 90 * DAY)).toBe(
        null,
      );
    } finally {
      // Assigning undefined would leave the text "undefined".
      if (secret === undefined) {
        delete process.env.SESSION_SECRET;
      } else {
        process.env.SESSION_SECRET = secret;
      }
    }
  });
});

describe("isFromThisSite", () => {
  const from = (origin?: string) =>
    isFromThisSite(
      new Request("https://notes.example/api/logout", {
        method: "POST",
        headers: origin === undefined ? {} : { origin },
      }),
    );

  test("accepts the site's own pages", () => {
    expect(from("https://notes.example")).toBe(true);
  });

  test("refuses another site, another host of the same domain, and no origin", () => {
    expect(from("https://evil.example")).toBe(false);
    expect(from("https://other.notes.example")).toBe(false);
    expect(from("https://notes.example:8443")).toBe(false);
    expect(from()).toBe(false);
    expect(from("null")).toBe(false);
    expect(from("")).toBe(false);
  });
});

describe("afterLogin", () => {
  const id = "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";

  test("goes back to the private page asked for", () => {
    expect(afterLogin("/notes")).toBe("/notes");
    expect(afterLogin(`/notes/${id}`)).toBe(`/notes/${id}`);
    expect(afterLogin("/notes/trash")).toBe("/notes/trash");
    expect(afterLogin(`/notes/${id}?folder=${id}`)).toBe(
      `/notes/${id}?folder=${id}`,
    );
  });

  test("never leaves the notes, whatever is asked", () => {
    for (const next of [
      null,
      undefined,
      42,
      "",
      "/",
      "/login",
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "/notes//evil.example",
      "/notes/../login",
      "/notesevil",
      `/notes/${"a".repeat(300)}`,
      "/notes#x",
    ]) {
      expect(afterLogin(next)).toBe(HOME);
    }
  });
});

describe("addresses and devices", () => {
  test("clientAddress takes the first forwarded address", () => {
    expect(
      clientAddress(
        new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }),
      ),
    ).toBe("203.0.113.7");
    expect(clientAddress(new Headers({ "x-real-ip": "198.51.100.2" }))).toBe(
      "198.51.100.2",
    );
    expect(clientAddress(new Headers())).toBe("local");
  });

  test("addressKey keeps a keyed hash, not the address", () => {
    const key = addressKey("203.0.113.7", SECRET);
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(key).not.toContain("203");
    expect(addressKey("203.0.113.7", SECRET)).toBe(key);
    expect(addressKey("203.0.113.7", "other")).not.toBe(key);
  });

  test("deviceLabel names the browser and the system", () => {
    expect(
      deviceLabel(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("Safari sur iPhone");
    expect(
      deviceLabel(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36",
      ),
    ).toBe("Chrome sur Mac");
    expect(
      deviceLabel(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 Edg/142.0.0.0",
      ),
    ).toBe("Edge sur Windows");
    expect(deviceLabel(null)).toBe("Navigateur");
  });
});
