// The emojis offered after ":" in a note: found by their names and keywords,
// in French first, then in English (the data of lib/emoji-data.ts, from
// Unicode CLDR).

export interface Emoji {
  emoji: string;
  /** Its French name, as the list shows it. */
  name: string;
}

interface Entry extends Emoji {
  /** Its place in Unicode's order, faces first. */
  order: number;
  /** Folded: the French name, its words, its keywords; then the English. */
  fr: { name: string; words: string[]; keys: string[] };
  en: { name: string; words: string[]; keys: string[] };
}

/** What `:` looks for: lowercase, without accents, "œ" as "oe". */
export const foldEmoji = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .replace(/’/g, "'")
    .replace(/\s+/g, " ")
    .trim();

const words = (text: string) => text.split(/[\s:,.()'-]+/).filter(Boolean);

/** Words of a note-taker's French that Unicode does not give. */
const MORE: Record<string, string[]> = {
  "✅": ["valide", "fait", "termine", "oui"],
  "✔️": ["valide", "fait"],
  "❌": ["non", "faux", "annule"],
  "👍": ["ok", "top", "bien", "valide"],
  "🔥": ["top", "urgent"],
  "📅": ["date", "rdv", "rendez-vous", "agenda"],
  "🗓️": ["rdv", "agenda"],
  "⏰": ["rappel", "heure"],
  "❓": ["question"],
  "❗": ["important"],
  "⚠️": ["important", "danger"],
  "📌": ["important", "a retenir"],
  "🚧": ["en cours", "chantier"],
  "⏳": ["en cours", "attente"],
};

/** The data, read once: a line an emoji, its fields between tabs. */
export function parseEmoji(data: string): Entry[] {
  return data.split("\n").map((line, order) => {
    const [emoji, name, keys, nameEn, keysEn] = line.split("\t");
    const fr = foldEmoji(name);
    const en = foldEmoji(nameEn ?? "");
    return {
      emoji,
      en: {
        keys: (keysEn ?? "").split("|").filter(Boolean).map(foldEmoji),
        name: en,
        words: words(en),
      },
      fr: {
        keys: [...(keys ?? "").split("|"), ...(MORE[emoji] ?? [])]
          .filter(Boolean)
          .map(foldEmoji),
        name: fr,
        words: words(fr),
      },
      name,
      order,
    };
  });
}

/**
 * The ones people use most, ahead of others that answer almost as well:
 * ":coeur" gives the red heart before the anatomical one, named "cœur".
 */
const COMMON = new Set(
  [
    ..."❤️👍😂🔥✅❌⚠️💡📌📝🎉🙏😊😍🤔👀🚀⭐📅✨💪👏🙂😉😅😢😭😡👋👌🤝💬📎🔗📍🏠🛒☕🎂🎁📚💼💰🚗✈️🌞❄️🌈🐶🐱⏰🔔🔒🔑📞💻📱🎵⚽🏆✔️❓❗💯",
  ].filter((char) => !/[️‍]/.test(char)),
);
const common = (emoji: string) => COMMON.has(emoji.replace(/️/g, ""));

/** How well an entry answers one word of the query; 0: not at all. */
function score(entry: Entry, term: string): number {
  const { en, fr } = entry;
  if (fr.name === term) {
    return 100;
  }
  if (fr.name.startsWith(term)) {
    return 90;
  }
  if (fr.keys.includes(term)) {
    return 80;
  }
  if (fr.words.some((word) => word.startsWith(term))) {
    return 75;
  }
  if (fr.keys.some((key) => key.startsWith(term))) {
    return 70;
  }
  if (en.name === term) {
    return 65;
  }
  if (en.words.includes(term)) {
    return 62;
  }
  if (en.name.startsWith(term) || en.words.some((w) => w.startsWith(term))) {
    return 60;
  }
  if (en.keys.includes(term)) {
    return 55;
  }
  if (en.keys.some((key) => key.startsWith(term))) {
    return 50;
  }
  if (term.length >= 3) {
    if (fr.name.includes(term) || fr.keys.some((key) => key.includes(term))) {
      return 30;
    }
    if (en.name.includes(term) || en.keys.some((key) => key.includes(term))) {
      return 20;
    }
  }
  return 0;
}

/**
 * The emojis answering a query, best first: every word of it ("_" between
 * words, as in ":thumbs_up") must find something.
 */
export function searchEmoji(
  entries: readonly Entry[],
  query: string,
  limit = 8,
): Emoji[] {
  const terms = foldEmoji(query.replace(/_/g, " ")).split(" ").filter(Boolean);
  if (terms.length === 0) {
    return [];
  }
  const found: { entry: Entry; score: number }[] = [];
  for (const entry of entries) {
    let total = 0;
    for (const term of terms) {
      const points = score(entry, term);
      if (points === 0) {
        total = 0;
        break;
      }
      total += points;
    }
    if (total > 0) {
      found.push({ entry, score: total + (common(entry.emoji) ? 15 : 0) });
    }
  }
  // At the same score, the shortest name is the closest to the query.
  return found
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.entry.name.length - b.entry.name.length ||
        a.entry.order - b.entry.order,
    )
    .slice(0, limit)
    .map(({ entry }) => ({ emoji: entry.emoji, name: entry.name }));
}

/**
 * The query being typed after a colon, at the end of `before` (the text of
 * the line up to the cursor): a colon at the start of the line or after a
 * space or an opening mark, then two letters or more. Not "12:30", not
 * "https://", not "Note : …".
 */
export function emojiQueryAt(before: string): string | null {
  const match = /(?:^|[\s([{«"'“])(:([\p{L}\p{N}_+'’-]{2,32}))$/u.exec(before);
  return match ? match[1] : null;
}
