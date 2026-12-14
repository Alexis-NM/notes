import { describe, expect, test } from "bun:test";
import { emojiQueryAt, foldEmoji, parseEmoji, searchEmoji } from "./emoji";
import { EMOJI_DATA } from "./emoji-data";

const entries = parseEmoji(EMOJI_DATA);
const first = (query: string) => searchEmoji(entries, query)[0]?.emoji;
const found = (query: string) =>
  searchEmoji(entries, query, 20).map((emoji) => emoji.emoji);

describe("foldEmoji", () => {
  test("reads without case, accents or ligatures", () => {
    expect(foldEmoji("Cœur ÉTOILÉ")).toBe("coeur etoile");
    expect(foldEmoji("drapeau : France")).toBe("drapeau : france");
  });
});

describe("the data", () => {
  test("holds the emojis keyboards offer, as they type them", () => {
    expect(entries.length).toBeGreaterThan(1800);
    const emojis = new Set(entries.map((entry) => entry.emoji));
    expect(emojis.has("❤️")).toBe(true);
    expect(emojis.has("❤")).toBe(false);
    expect(emojis.has("🇫🇷")).toBe(true);
    expect(emojis.has("👩‍💻")).toBe(true);
    expect(emojis.has("#️⃣")).toBe(true);
    // Neither the skin tones of another nor plain symbols.
    expect(emojis.has("👍🏽")).toBe(false);
    expect(emojis.has("{")).toBe(false);
  });
});

describe("searchEmoji", () => {
  test("finds by the French name or keyword first", () => {
    expect(first("pain")).toBe("🍞");
    expect(first("coeur")).toBe("❤️");
    expect(first("idée")).toBe("💡");
    expect(first("feu")).toBe("🔥");
    expect(first("rire")).toBe("😂");
  });

  test("finds by the English name too", () => {
    expect(found("thumbs")).toContain("👍");
    expect(found("rocket")).toContain("🚀");
    expect(first("thumbs_up")).toBe("👍");
  });

  test("finds a flag by its country", () => {
    expect(found("france")).toContain("🇫🇷");
  });

  test("gives nothing for nothing", () => {
    expect(searchEmoji(entries, "")).toEqual([]);
    expect(searchEmoji(entries, "zzqx")).toEqual([]);
  });

  test("gives at most the limit, with names to show", () => {
    const list = searchEmoji(entries, "visage", 8);
    expect(list).toHaveLength(8);
    expect(list[0].name).toBeTruthy();
  });
});

describe("emojiQueryAt", () => {
  test("reads a colon and two letters or more, at a word's start", () => {
    expect(emojiQueryAt(":pa")).toBe(":pa");
    expect(emojiQueryAt("Acheter du pain :pai")).toBe(":pai");
    expect(emojiQueryAt("(:coeur")).toBe(":coeur");
    expect(emojiQueryAt("Bravo :thumbs_up")).toBe(":thumbs_up");
  });

  test("leaves times, addresses, French colons and smileys alone", () => {
    expect(emojiQueryAt(":p")).toBeNull();
    expect(emojiQueryAt("à 12:30")).toBeNull();
    expect(emojiQueryAt("https://exemple")).toBeNull();
    expect(emojiQueryAt("Note : bla")).toBeNull();
    expect(emojiQueryAt("Note :")).toBeNull();
    expect(emojiQueryAt("Super :)")).toBeNull();
    expect(emojiQueryAt("mot:cle")).toBeNull();
  });
});
