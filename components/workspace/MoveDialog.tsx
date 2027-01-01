"use client";

import { useMemo, useState } from "react";
import { moveFolder, moveNote } from "@/app/notes/actions";
import { fold, type Place, ROOT, UNTITLED } from "@/lib/notes";
import {
  contents,
  findNotes,
  folderPath,
  pathName,
  subtree,
} from "@/lib/workspace";
import { useTree, useWorkspace } from "./context";
import { Palette, type PaletteItem } from "./Palette";

/** What is being moved, and where it is now. */
export type MoveTarget =
  | { id: string; kind: "note"; place: Place }
  | { id: string; kind: "folder"; parentId: string | null };

const AT_ROOT = "root";
/** How many notes a search offers to go into. */
const NOTES = 20;

/**
 * "Déplacer…": every folder, as a tree, and the root first; for a note, a
 * search also finds the notes it can go into. Where the thing already is,
 * and itself with what it holds, cannot be picked.
 */
export function MoveDialog({
  onClose,
  target,
}: {
  onClose: () => void;
  target: MoveTarget | null;
}) {
  const tree = useTree();
  const { change } = useWorkspace();
  const [query, setQuery] = useState("");

  const items = useMemo((): PaletteItem[] => {
    if (!target) {
      return [];
    }
    const from =
      target.kind === "note"
        ? target.place
        : { folderId: target.parentId, parentId: null };
    const inside =
      target.kind === "folder"
        ? subtree(tree.folders, target.id)
        : new Set<string>();
    const needle = fold(query.trim()).folded;
    const map = contents(tree);
    const list: PaletteItem[] = [];
    const walk = (parentId: string | null, depth: number) => {
      for (const folder of map.get(parentId)?.folders ?? []) {
        if (inside.has(folder.id)) {
          continue;
        }
        const matches = !needle || fold(folder.name).folded.includes(needle);
        if (matches) {
          list.push({
            depth: needle ? 0 : depth,
            detail: needle
              ? folderPath(tree.folders, folder.parentId)
                  .map((f) => f.name)
                  .join(" / ") || undefined
              : undefined,
            disabled: folder.id === from.folderId,
            id: folder.id,
            label: folder.name,
          });
        }
        walk(folder.id, depth + 1);
      }
    };
    if (!needle) {
      list.push({
        disabled: (from.folderId ?? from.parentId) === null,
        id: AT_ROOT,
        label: "À la racine",
      });
    }
    walk(null, needle ? 0 : 1);
    if (target.kind === "note" && needle) {
      const own = subtree(tree.notes, target.id);
      const others = tree.notes.filter((note) => !own.has(note.id));
      for (const note of findNotes(others, query, NOTES)) {
        list.push({
          detail: `Dans la note${prefixed(pathName(tree, note))}`,
          disabled: note.id === from.parentId,
          id: note.id,
          label: note.title || UNTITLED,
        });
      }
    }
    return list;
  }, [target, tree, query]);

  const close = () => {
    setQuery("");
    onClose();
  };

  return (
    <Palette
      empty={
        target?.kind === "folder"
          ? "Aucun dossier de ce nom."
          : "Aucun dossier ni note de ce nom."
      }
      items={items}
      label={
        target?.kind === "folder" ? "Déplacer le dossier" : "Déplacer la note"
      }
      onClose={close}
      onPick={(item) => {
        if (!target) {
          return;
        }
        close();
        if (target.kind === "note") {
          const to: Place =
            item.id === AT_ROOT
              ? ROOT
              : tree.folders.some((folder) => folder.id === item.id)
                ? { folderId: item.id, parentId: null }
                : { folderId: null, parentId: item.id };
          change(
            { id: target.id, place: to, type: "moveNote" },
            () => moveNote(target.id, to),
            "La note n'a pas pu être déplacée.",
          );
        } else {
          const to = item.id === AT_ROOT ? null : item.id;
          change(
            { id: target.id, parentId: to, type: "moveFolder" },
            () => moveFolder(target.id, to),
            "Le dossier n'a pas pu être déplacé.",
          );
        }
      }}
      onQuery={setQuery}
      open={target !== null}
      placeholder={
        target?.kind === "folder"
          ? "Vers quel dossier ?"
          : "Vers quel dossier, ou dans quelle note ?"
      }
      query={query}
    />
  );
}

const prefixed = (path: string) => (path ? ` · ${path}` : "");
