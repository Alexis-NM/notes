// Writes lib/emoji-data.ts, the emojis offered after ":" in a note, from
// the names and keywords Unicode gives them in French and in English (CLDR,
// annotations and derived annotations). Run again for a new CLDR release:
// bun run generate-emoji
import { writeFile } from "node:fs/promises";

const CLDR = "49.0.0";
const SOURCE = `https://raw.githubusercontent.com/unicode-org/cldr-json/${CLDR}`;

type Annotations = Record<string, { default?: string[]; tts?: string[] }>;

async function get(path: string): Promise<Response> {
  const response = await fetch(`${SOURCE}/${path}`);
  if (!response.ok) {
    throw new Error(`${path}: ${response.status}`);
  }
  return response;
}

async function annotations(language: string): Promise<Annotations> {
  const [base, derived] = await Promise.all([
    get(
      `cldr-json/cldr-annotations-full/annotations/${language}/annotations.json`,
    ).then((response) => response.json()),
    get(
      `cldr-json/cldr-annotations-derived-full/annotationsDerived/${language}/annotations.json`,
    ).then((response) => response.json()),
  ]);
  // The base first: its order is Unicode's, faces first.
  return {
    ...base.annotations.annotations,
    ...derived.annotationsDerived.annotations,
  };
}

const SKIN_TONE = /[\u{1F3FB}-\u{1F3FF}]/u;

/**
 * As a keyboard types it: U+FE0F after a character that reads as text by
 * default, so that it shows as a picture (CLDR leaves it out).
 */
function qualify(sequence: string): string {
  const points = [...sequence];
  let out = "";
  points.forEach((point, i) => {
    const next = points[i + 1];
    out += point;
    if (/^[#*0-9]$/.test(point) && next === "⃣") {
      out += "\uFE0F";
    } else if (
      /\p{Extended_Pictographic}/u.test(point) &&
      !/\p{Emoji_Presentation}/u.test(point) &&
      next !== "️" &&
      !(next && SKIN_TONE.test(next))
    ) {
      out += "\uFE0F";
    }
  });
  return out;
}

/** Unicode's list of emojis that keyboards offer (a sequence each). */
// biome-ignore lint/complexity/useRegexLiterals: the v flag, which this project's TypeScript target does not know yet.
const RGI = new RegExp("^\\p{RGI_Emoji}$", "v");

/** An emoji keyboards offer: not a symbol, not a skin tone of another. */
const isOffered = (emoji: string) => RGI.test(emoji) && !SKIN_TONE.test(emoji);

/** Tabs and line breaks hold the data together: none inside a value. */
const clean = (text: string) => text.replace(/[\t\n|]+/g, " ").trim();

const [french, english, licence] = await Promise.all([
  annotations("fr"),
  annotations("en"),
  get("LICENSE").then((response) => response.text()),
]);

const lines: string[] = [];
const seen = new Set<string>();
for (const [key, fr] of Object.entries(french)) {
  const emoji = isOffered(key) ? key : qualify(key);
  const name = fr.tts?.[0];
  if (!(isOffered(emoji) && name) || seen.has(emoji)) {
    continue;
  }
  seen.add(emoji);
  const en = english[key] ?? {};
  const nameEn = en.tts?.[0] ?? "";
  const words = (list: string[] | undefined, without: string) =>
    [...new Set((list ?? []).map(clean))]
      .filter((word) => word && word !== clean(without))
      .join("|");
  lines.push(
    [
      emoji,
      clean(name),
      words(fr.default, name),
      clean(nameEn),
      words(en.default, nameEn),
    ].join("\t"),
  );
}

const notice = licence
  .trim()
  .split("\n")
  .map((line) => ` * ${line}`.trimEnd())
  .join("\n");

await writeFile(
  new URL("../lib/emoji-data.ts", import.meta.url),
  `/**
 * The emojis offered after ":" in a note, one a line: the emoji, its name
 * and keywords in French, then in English (keywords between "|"), between
 * tabs. Written by scripts/generate-emoji.ts from Unicode CLDR ${CLDR}
 * (annotations and derived annotations), under this licence:
 *
${notice}
 */
export const EMOJI_DATA = ${JSON.stringify(lines.join("\n"))};
`,
);
console.log(`lib/emoji-data.ts: ${lines.length} emojis`);
