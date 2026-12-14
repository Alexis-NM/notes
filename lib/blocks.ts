// The blocks offered after "/" in a note: what each one is called, the
// Markdown that types it, and the words that find it.

import { foldEmoji as fold } from "./emoji";

export type BlockKind =
  | "paragraph"
  | "h1"
  | "h2"
  | "h3"
  | "bullet"
  | "ordered"
  | "task"
  | "quote"
  | "code"
  | "rule"
  | "table";

export interface Block {
  kind: BlockKind;
  /** Its name in the list. */
  label: string;
  /** The Markdown that makes it as one types, shown beside its name. */
  markdown: string;
  /** More words that find it, in French and in English. */
  words: string;
}

export const BLOCKS: readonly Block[] = [
  {
    kind: "paragraph",
    label: "Texte",
    markdown: "",
    words: "paragraphe normal text",
  },
  { kind: "h1", label: "Titre 1", markdown: "#", words: "h1 grand heading" },
  { kind: "h2", label: "Titre 2", markdown: "##", words: "h2 moyen heading" },
  { kind: "h3", label: "Titre 3", markdown: "###", words: "h3 petit heading" },
  {
    kind: "bullet",
    label: "Liste à puces",
    markdown: "-",
    words: "puces bullet ul",
  },
  {
    kind: "ordered",
    label: "Liste numérotée",
    markdown: "1.",
    words: "numeros nombres ordered numbered ol",
  },
  {
    kind: "task",
    label: "Liste de tâches",
    markdown: "[ ]",
    words: "taches cases cocher todo checkbox",
  },
  { kind: "quote", label: "Citation", markdown: ">", words: "quote" },
  { kind: "code", label: "Code", markdown: "```", words: "bloc block" },
  {
    kind: "rule",
    label: "Séparateur",
    markdown: "---",
    words: "ligne filet trait divider hr",
  },
  {
    kind: "table",
    label: "Tableau",
    markdown: "",
    words: "table grille colonnes",
  },
];

/**
 * The blocks answering what is typed after "/", in their order, those whose
 * name starts with it first: every word typed must start a word of the
 * block's name or keywords.
 */
export function searchBlocks(query: string): Block[] {
  const terms = fold(query).split(" ").filter(Boolean);
  if (terms.length === 0) {
    return [...BLOCKS];
  }
  const matches = (block: Block) => {
    const words = fold(`${block.label} ${block.words}`).split(/[\s.]+/);
    return terms.every((term) => words.some((word) => word.startsWith(term)));
  };
  const found = BLOCKS.filter(matches);
  const first = (block: Block) =>
    fold(block.label).startsWith(terms.join(" ")) ? 0 : 1;
  return found.sort((a, b) => first(a) - first(b));
}

/**
 * The word typed after a slash at the end of `before` (the line up to the
 * cursor), empty right after it: a slash at the start of the line or after
 * a space. Not "14/12", not "https://", not "et/ou".
 */
export function slashQueryAt(before: string): string | null {
  const match = /(?:^|\s)\/([\p{L}\p{N}]{0,24})$/u.exec(before);
  return match ? match[1] : null;
}
