"use client";

import { useMemo, useState } from "react";
import { moveFolder, moveNote } from "@/app/notes/actions";
import { fold } from "@/lib/notes";
import { contents, folderPath, subtree } from "@/lib/workspace";
import { useTree, useWorkspace } from "./context";
import { Palette, type PaletteItem } from "./Palette";

/** What is being moved, and where it is now. */
export type MoveTarget =
  | { folderId: string | null; id: string; kind: "note" }
  | { id: string; kind: "folder"; parentId: string | null };

const ROOT = "root";

/**
 * "Déplacer…": every folder, as a tree, and the root first. Where the thing
 * already is, and for a folder itself and its subfolders, cannot be picked.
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
    const here = target.kind === "note" ? target.folderId : target.parentId;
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
            disabled: folder.id === here,
            id: folder.id,
            label: folder.name,
          });
        }
        walk(folder.id, depth + 1);
      }
    };
    if (!needle) {
      list.push({ disabled: here === null, id: ROOT, label: "À la racine" });
    }
    walk(null, needle ? 0 : 1);
    return list;
  }, [target, tree, query]);

  const close = () => {
    setQuery("");
    onClose();
  };

  return (
    <Palette
      empty="Aucun dossier de ce nom."
      items={items}
      label={
        target?.kind === "folder" ? "Déplacer le dossier" : "Déplacer la note"
      }
      onClose={close}
      onPick={(item) => {
        if (!target) {
          return;
        }
        const to = item.id === ROOT ? null : item.id;
        close();
        if (target.kind === "note") {
          change(
            { folderId: to, id: target.id, type: "moveNote" },
            () => moveNote(target.id, to),
            "La note n'a pas pu être déplacée.",
          );
        } else {
          change(
            { id: target.id, parentId: to, type: "moveFolder" },
            () => moveFolder(target.id, to),
            "Le dossier n'a pas pu être déplacé.",
          );
        }
      }}
      onQuery={setQuery}
      open={target !== null}
      placeholder="Vers quel dossier ?"
      query={query}
    />
  );
}
