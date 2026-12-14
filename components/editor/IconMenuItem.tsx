"use client";

import { MenuItem } from "@/components/Menu";
import type { EditorHandle } from "./Editor";

/**
 * "Ajouter une icône", or "Changer l'icône", in a note's menu: the way to it
 * on a touch screen, where nothing hovers over the first line. Read when the
 * menu opens; nothing when the note takes no icon.
 */
export function IconMenuItem({
  getEditor,
}: {
  getEditor: () => EditorHandle | null;
}) {
  const editor = getEditor();
  const icon = editor?.icon();
  if (!editor || icon === undefined) {
    return null;
  }
  return (
    <MenuItem icon="smile" onSelect={() => editor.chooseIcon()}>
      {icon ? "Changer l'icône" : "Ajouter une icône"}
    </MenuItem>
  );
}
