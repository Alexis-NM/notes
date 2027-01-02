import { describe, expect, test } from "bun:test";
import { withEnvironment } from "./testing";
import {
  base32Decode,
  base32Encode,
  hotp,
  matchingStep,
  newSecret,
  opensWithoutCode,
  otpauthUri,
  stepAt,
  totpSecret,
} from "./totp";

// RFC 6238, appendix B: the SHA-1 secret, and the 8-digit codes at given times.
const RFC_SECRET = Buffer.from("12345678901234567890", "ascii");

describe("hotp", () => {
  test("gives RFC 4226's codes", () => {
    const expected = ["755224", "287082", "359152", "969429", "338314"];
    expected.forEach((code, counter) => {
      expect(hotp(RFC_SECRET, counter)).toBe(code);
    });
  });

  test("gives RFC 6238's codes", () => {
    for (const [seconds, code] of [
      [59, "94287082"],
      [1111111109, "07081804"],
      [1234567890, "89005924"],
      [2000000000, "69279037"],
    ] as const) {
      expect(hotp(RFC_SECRET, stepAt(seconds * 1000), 8)).toBe(code);
    }
  });
});

describe("matchingStep", () => {
  const secret = RFC_SECRET;
  const now = 1_795_000_000_000;
  const step = stepAt(now);

  test("accepts the code of now and of the steps around it", () => {
    expect(matchingStep(secret, hotp(secret, step), now)).toBe(step);
    expect(matchingStep(secret, hotp(secret, step - 1), now)).toBe(step - 1);
    expect(matchingStep(secret, hotp(secret, step + 1), now)).toBe(step + 1);
    expect(
      matchingStep(
        secret,
        ` ${hotp(secret, step).slice(0, 3)} ${hotp(secret, step).slice(3)} `,
        now,
      ),
    ).toBe(step);
  });

  test("refuses older codes, other secrets and anything else", () => {
    expect(matchingStep(secret, hotp(secret, step - 2), now)).toBeNull();
    expect(
      matchingStep(base32Decode(newSecret()), hotp(secret, step), now),
    ).toBeNull();
    for (const code of ["", "12345", "1234567", "abcdef", "12345a"]) {
      expect(matchingStep(secret, code, now)).toBeNull();
    }
  });
});

describe("base32", () => {
  test("goes there and back, spaces and case aside", () => {
    const bytes = Buffer.from("hello, world!");
    const text = base32Encode(bytes);
    expect(text).toBe("NBSWY3DPFQQHO33SNRSCC");
    expect(base32Decode(text.toLowerCase().replace(/(.{4})/g, "$1 "))).toEqual(
      bytes,
    );
    // Every letter of it, each in its place (RFC 4648).
    const all = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    expect(base32Decode(all).toString("hex")).toBe(
      "00443214c74254b635cf84653a56d7c675be77df",
    );
    expect(base32Encode(base32Decode(all))).toBe(all);
    for (const wrong of ["0", "1", "8", "9", "A!", "É"]) {
      expect(() => base32Decode(wrong), wrong).toThrow("Not base32.");
    }
  });

  test("makes 20-byte secrets", () => {
    expect(base32Decode(newSecret()).length).toBe(20);
  });
});

describe("the secret of the environment", () => {
  test("without one, the site stays closed; where it is developed, it opens", async () => {
    await withEnvironment({ SITE_TOTP_SECRET: undefined }, async () => {
      expect(totpSecret()).toBeNull();
    });
    expect(opensWithoutCode("production")).toBe(false);
    expect(opensWithoutCode("development")).toBe(true);
    expect(opensWithoutCode("test")).toBe(true);
  });

  test("is refused when it is too short to hold", async () => {
    const of = (length: number) => base32Encode(RFC_SECRET.subarray(0, length));
    await withEnvironment({ SITE_TOTP_SECRET: of(15) }, async () => {
      expect(() => totpSecret()).toThrow("too short");
    });
    await withEnvironment({ SITE_TOTP_SECRET: of(16) }, async () => {
      expect(totpSecret()).toEqual(RFC_SECRET.subarray(0, 16));
    });
  });
});

describe("otpauthUri", () => {
  test("names the account and the issuer", () => {
    const uri = otpauthUri("ABC", "owner", "notes.ondes.dev");
    expect(uri).toStartWith("otpauth://totp/notes.ondes.dev%3Aowner?");
    expect(new URL(uri).searchParams.get("secret")).toBe("ABC");
    expect(new URL(uri).searchParams.get("issuer")).toBe("notes.ondes.dev");
  });
});
