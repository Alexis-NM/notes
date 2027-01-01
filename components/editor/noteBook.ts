/** A note another can link to. */
export interface NoteChoice {
  id: string;
  /** Where it is, in words: "Maison / Cuisine". */
  path: string;
  title: string;
}

/**
 * The private notes as the editor needs them, for the links between them.
 * The page tells it what changes (components/workspace/useNoteBook.tsx); on
 * the public page, there is none.
 */
export interface NoteBook {
  /** A new note with this title, inside the one open; its id. */
  create(title: string): string;
  /** The notes answering a few words of their title, but the one open. */
  find(query: string): NoteChoice[];
  /** Opens a note here, or in a tab of its own. */
  open(id: string, apart?: boolean): void;
  /** Opens a note not written yet, inside the one open. */
  openNew(id: string): void;
  pathOf(id: string): string;
  /** The start of a note, in Markdown; null when it cannot be read. */
  preview(id: string): Promise<string | null>;
  subscribe(listener: () => void): () => void;
  /** Its title now; null when it is not there, undefined until it is known. */
  titleOf(id: string): string | null | undefined;
}
