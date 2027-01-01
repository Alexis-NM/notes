"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef } from "react";
import { saveNote } from "@/app/notes/actions";
import type { NoteBook, NoteChoice } from "@/components/editor/noteBook";
import { schema } from "@/lib/markdown/schema";
import { serializeMarkdown } from "@/lib/markdown/serializer";
import {
  type NoteSummary,
  newNotePath,
  notePath,
  type Tree,
} from "@/lib/notes";
import type { NoteSaver } from "@/lib/saver";
import { findNotes, pathName, wholeNote } from "@/lib/workspace";
import { useTreeIfRead, useWorkspace } from "./context";

const { nodes } = schema;

/** How many notes the list after "[[" offers. */
const OFFERED = 7;

/** A NoteBook and the way to keep it up to date. */
export interface LiveNoteBook extends NoteBook {
  /** The notes inside the one open, at any depth. */
  inside(): NoteSummary[];
  update(tree: Tree): void;
}

/**
 * The notes as the editor of one of them sees them (noteBook.ts). Kept
 * outside React: the editor's own nodes listen to it. BookKeeper brings it
 * the tree, once that has arrived, and each time it changes.
 */
export function useNoteBook(self: string, saver: NoteSaver): LiveNoteBook {
  const router = useRouter();
  const { noteSaved, toast } = useWorkspace();
  const page = useRef({ noteSaved, router, toast });
  useEffect(() => {
    page.current = { noteSaved, router, toast };
  }, [noteSaved, router, toast]);

  return useMemo(() => {
    let tree: Tree | null = null;
    let titles = new Map<string, string>();
    /** Created here, and not in the tree yet. */
    const created = new Map<string, string>();
    /** Those on their way to the server: opened too soon, they would be blank. */
    const creating = new Map<string, Promise<void>>();
    const listeners = new Set<() => void>();
    const previews = new Map<string, Promise<string | null>>();
    const tell = () => {
      for (const listener of listeners) {
        listener();
      }
    };

    return {
      create(title) {
        const id = crypto.randomUUID();
        created.set(id, title);
        const creation = (async () => {
          try {
            // Once its link is in the text (the caller puts it there next),
            // this note first: the new one goes inside it.
            await Promise.resolve();
            await saver.flush();
            const place = { folderId: null, parentId: self };
            const result = await saveNote({
              ...place,
              content: serializeMarkdown(
                nodes.doc.create(
                  null,
                  nodes.heading.create(null, schema.text(title)),
                ),
              ),
              id,
              version: 0,
            });
            if (result.status !== "saved") {
              throw new Error(result.status);
            }
            page.current.noteSaved({
              ...place,
              id,
              title: result.title,
              updatedAt: result.updatedAt,
            });
          } catch {
            created.delete(id);
            tell();
            page.current.toast(
              "La note n'a pas pu être créée. Un clic sur son lien l'écrira.",
            );
          }
        })().finally(() => creating.delete(id));
        creating.set(id, creation);
        return id;
      },
      inside: () => (tree ? wholeNote(tree.notes, self).slice(1) : []),
      find(query) {
        const others = tree?.notes.filter((note) => note.id !== self) ?? [];
        return findNotes(others, query, OFFERED).map(
          (note): NoteChoice => ({
            id: note.id,
            path: tree ? pathName(tree, note) : "",
            title: note.title,
          }),
        );
      },
      open(id, apart = false) {
        if (apart) {
          window.open(notePath(id), "_blank", "noopener,noreferrer");
          return;
        }
        const show = () => page.current.router.push(notePath(id));
        const creation = creating.get(id);
        if (creation) {
          void creation.then(() =>
            created.has(id) || titles.has(id) ? show() : this.openNew(id),
          );
        } else {
          show();
        }
      },
      openNew(id) {
        page.current.router.push(
          newNotePath(id, { folderId: null, parentId: self }),
        );
      },
      pathOf(id) {
        const note = tree?.notes.find((candidate) => candidate.id === id);
        return tree && note ? pathName(tree, note) : "";
      },
      preview(id) {
        const note = tree?.notes.find((candidate) => candidate.id === id);
        // Asked again once the note has changed.
        const key = `${id} ${note?.updatedAt ?? 0}`;
        const known = previews.get(key);
        if (known) {
          return known;
        }
        const asked = fetch("/api/preview", {
          body: JSON.stringify({ id }),
          headers: { "Content-Type": "application/json" },
          method: "POST",
        })
          .then(async (response) => {
            if (!response.ok) {
              throw new Error(String(response.status));
            }
            return ((await response.json()) as { start: string }).start;
          })
          .catch(() => {
            // Offline, most often: the next time may be better.
            previews.delete(key);
            return null;
          });
        previews.set(key, asked);
        return asked;
      },
      subscribe(listener) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      titleOf(id) {
        const title = titles.get(id) ?? created.get(id);
        return title === undefined && tree ? null : title;
      },
      update(next) {
        tree = next;
        titles = new Map(next.notes.map((note) => [note.id, note.title]));
        for (const id of created.keys()) {
          if (titles.has(id)) {
            created.delete(id);
          }
        }
        tell();
      },
    };
  }, [self, saver]);
}

/** Brings the tree to a book, without the note waiting for it. */
export function BookKeeper({ book }: { book: LiveNoteBook }) {
  const tree = useTreeIfRead();
  useEffect(() => {
    if (tree !== "unread") {
      book.update(tree);
    }
  }, [book, tree]);
  return null;
}
