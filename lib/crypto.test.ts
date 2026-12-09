import { describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { isSealed, keyFrom, place, seal, unseal } from "./crypto";

const key = randomBytes(32);
const other = randomBytes(32);
const id = "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
const where = place.noteContent(id);

describe("seal and unseal", () => {
  test("give the text back, and never show it sealed", () => {
    const text = "# Santé\n\nRendez-vous chez le médecin, code 4521 ✓";
    const sealed = seal(text, where, key);
    expect(isSealed(sealed)).toBe(true);
    expect(sealed).not.toContain("Santé");
    expect(sealed).not.toContain("4521");
    expect(unseal(sealed, where, { current: key })).toBe(text);
  });

  test("seal the same text differently each time", () => {
    expect(seal("x", where, key)).not.toBe(seal("x", where, key));
  });

  test("seal an empty text too", () => {
    expect(unseal(seal("", where, key), where, { current: key })).toBe("");
  });

  test("refuse a value moved to another note or another column", () => {
    const sealed = seal("secret", where, key);
    const elsewhere = place.noteContent("2c9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed");
    expect(() => unseal(sealed, elsewhere, { current: key })).toThrow();
    expect(() =>
      unseal(sealed, place.noteTitle(id), { current: key }),
    ).toThrow();
  });

  test("refuse a value altered in any way", () => {
    const sealed = seal("secret", where, key);
    const [format, iv, tag, data] = sealed.split(".");
    const flip = (part: string) => {
      const bytes = Buffer.from(part, "base64url");
      bytes[0] ^= 1;
      return bytes.toString("base64url");
    };
    for (const altered of [
      [format, flip(iv), tag, data],
      [format, iv, flip(tag), data],
      [format, iv, tag, flip(data)],
      // A tag cut short would make forging easier.
      [format, iv, tag.slice(0, 8), data],
      ["v2", iv, tag, data],
    ]) {
      expect(() =>
        unseal(altered.join("."), where, { current: key }),
      ).toThrow();
    }
  });

  test("refuse plain text and garbage, without echoing them", () => {
    for (const value of ["", "secret", "v1.", "v1.a.b", "v1.a.b.c.d"]) {
      expect(() => unseal(value, where, { current: key })).toThrow(
        /^(?!.*secret)/,
      );
    }
  });

  test("open with the previous key while the key is being replaced", () => {
    const sealed = seal("old", where, other);
    expect(() => unseal(sealed, where, { current: key })).toThrow();
    expect(unseal(sealed, where, { current: key, previous: other })).toBe(
      "old",
    );
  });
});

describe("keyFrom", () => {
  test("wants 32 bytes in base64", () => {
    expect(keyFrom(randomBytes(32).toString("base64"), "K").length).toBe(32);
    expect(() => keyFrom(undefined, "K")).toThrow("K is not set.");
    expect(() => keyFrom(randomBytes(16).toString("base64"), "K")).toThrow(
      "32 bytes",
    );
  });
});
