import {
  deleteFolder,
  restoreFolder,
  restoreNote,
  trashNote,
} from "@/app/notes/actions";
import type { Folder, NoteSummary, Tree } from "@/lib/notes";
import type { DeletedFolder } from "@/lib/queries";
import { wholeFolder } from "@/lib/workspace";
import { useWorkspace } from "./context";
import { openNotes } from "./openNotes";

/** What saves those of these notes that are open here. */
const saversOf = (notes: NoteSummary[]) =>
  notes.flatMap((note) => openNotes.get(note.id) ?? []);

/** Their last words first: the trash refuses what comes after. */
const saveOpen = (notes: NoteSummary[]) =>
  Promise.all(saversOf(notes).map((saver) => saver.flush()));

/** Back from the trash, they are written in again. */
const reopen = (notes: NoteSummary[]) => {
  for (const saver of saversOf(notes)) {
    saver.restored();
  }
};

/**
 * Deletions in one click: nothing is asked before, a toast takes them back
 * after. What is deleted is in the trash anyway.
 */
export function useDeletions() {
  const { change, toast } = useWorkspace();

  return {
    /** A note, first, and those known inside it, which go with it. */
    trash(notes: NoteSummary[], onUndo?: () => void) {
      const [note, ...inside] = notes;
      change(
        { id: note.id, type: "trashNote" },
        async () => {
          await saveOpen(notes);
          await trashNote(note.id);
        },
        "La note n'a pas pu aller à la corbeille.",
      );
      toast(
        inside.length > 0
          ? "Note mise à la corbeille, avec celles qu'elle contient."
          : "Note mise à la corbeille.",
        {
          label: "Annuler",
          run: () => {
            change(
              { notes, type: "restoreNote" },
              async () => {
                await restoreNote(note.id);
                reopen(notes);
              },
              "La note n'a pas pu revenir.",
            );
            onUndo?.();
          },
        },
      );
    },

    /** A folder with all it holds: its notes go to the trash. */
    remove(tree: Tree, folder: Folder) {
      const { folders, notes } = wholeFolder(tree, folder.id);
      let deletion: Promise<DeletedFolder> | undefined;
      change(
        { id: folder.id, type: "deleteFolder" },
        async () => {
          deletion = saveOpen(notes).then(() => deleteFolder(folder.id));
          await deletion;
        },
        "Le dossier n'a pas pu être supprimé.",
      );
      toast(
        notes.length > 0
          ? "Dossier supprimé, ses notes sont à la corbeille."
          : "Dossier supprimé.",
        {
          label: "Annuler",
          run: () =>
            change(
              { folders, notes, type: "restoreFolder" },
              // As the server had it: another device may have added to it.
              // As it was here when it says nothing of it, being asked twice
              // (its first answer lost on the way).
              async () => {
                if (deletion) {
                  const gone = await deletion;
                  await restoreFolder(
                    gone.folders.length > 0 ? gone : { folders, notes },
                  );
                  reopen(notes);
                }
              },
              "Le dossier n'a pas pu revenir.",
            ),
        },
      );
    },
  };
}
