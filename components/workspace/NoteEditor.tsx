"use client";

import { useRouter } from "next/navigation";
import { useOffline } from "next/offline";
import {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { restoreNote, saveNote, trashNote } from "@/app/notes/actions";
import { copyMarkdown, downloadMarkdown } from "@/components/download";
import { Editor, type EditorHandle } from "@/components/editor/Editor";
import { Menu, MenuItem, MenuSeparator } from "@/components/Menu";
import { useTypingFade } from "@/components/useTypingFade";
import { WordCount } from "@/components/WordCount";
import { type Note, type NoteSummary, titleOf } from "@/lib/notes";
import {
  browserDrafts,
  conflictCopy,
  NoteSaver,
  type SaveStatus,
} from "@/lib/saver";
import { folderPath } from "@/lib/workspace";
import { useTree, useWorkspace } from "./context";
import styles from "./NoteEditor.module.scss";
import { openNotes, recovering } from "./openNotes";
import { PageBar } from "./PageBar";
import { ScratchImport } from "./ScratchImport";

/** What the bar says of the saving. */
function statusText(status: SaveStatus, offline: boolean, edited: boolean) {
  switch (status) {
    case "conflict":
      return "Conflit";
    case "trashed":
      return "Dans la corbeille";
    case "retrying":
      return "Hors ligne · gardé sur cet appareil";
  }
  if (offline) {
    return edited ? "Hors ligne · gardé sur cet appareil" : "Hors ligne";
  }
  if (!edited) {
    return "";
  }
  return status === "saved" ? "Enregistré" : "Enregistrement…";
}

/**
 * A note being written: saved as it is typed (lib/saver.ts), kept on the
 * device until the server has it, and never written over a version saved
 * meanwhile on another device without asking.
 */
export function NoteEditor({
  folderId,
  note,
}: {
  /** For a new note: the folder it goes in. */
  folderId: string | null;
  note: Note;
}) {
  const router = useRouter();
  const { change, live, move, newNote, noteSaved, toast } = useWorkspace();
  const page = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorHandle>(null);
  // Kept once the editor is gone, unlike a ref React empties: what is
  // saved on leaving is read through it.
  const keepEditor = useCallback((handle: EditorHandle | null) => {
    if (handle) {
      editor.current = handle;
    }
  }, []);
  const wordsTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [words, setWords] = useState<number | null>(null);
  const [edited, setEdited] = useState(false);
  const offline = useOffline();
  const folder = note.version === 0 ? folderId : note.folderId;

  const [saver] = useState(
    () =>
      new NoteSaver({
        content: note.content,
        drafts: browserDrafts(),
        folderId: folder,
        id: note.id,
        onSaved: (saved) => {
          noteSaved({
            folderId: folder,
            id: note.id,
            title: saved.title,
            updatedAt: saved.updatedAt,
          });
        },
        read: () => editor.current?.markdown() ?? "",
        save: saveNote,
        version: note.version,
      }),
  );
  const status = useSyncExternalStore(
    saver.subscribe,
    saver.getStatus,
    () => "saved" as const,
  );
  const trashed = note.trashed || status === "trashed";
  // The note exists on the server once saved: read from the saver, which
  // says when that changes.
  const created = useSyncExternalStore(
    saver.subscribe,
    () => saver.version > 0,
    () => note.version > 0,
  );
  useTypingFade(page);

  // Each time the note shows (the component is keyed by its id, and
  // <Activity> runs this again when the page comes back): a draft left by
  // an earlier visit is taken back, what waits is saved, and what is typed
  // is saved when the page goes away or the network comes back.
  // biome-ignore lint/correctness/useExhaustiveDependencies: on showing only, with the values of then.
  useEffect(() => {
    openNotes.set(note.id, saver);
    // The text shown: the note's, or, on a page shown again, as it was left.
    const shown = editor.current?.markdown() ?? note.content;
    const drafts = browserDrafts();
    const draft = drafts.get(note.id);
    if (draft && draft.content !== shown) {
      if (draft.version === saver.version) {
        editor.current?.replace(draft.content);
        setEdited(true);
        saver.edited();
      } else if (draft.version < saver.version && !recovering.has(note.id)) {
        // Made from a version since replaced: kept as a new note, once,
        // however often this runs before the server answers.
        recovering.add(note.id);
        void saveNote({
          content: conflictCopy(draft.content, new Date()),
          folderId: draft.folderId,
          id: crypto.randomUUID(),
          version: 0,
        })
          .then((result) => {
            if (result.status === "saved") {
              drafts.delete(note.id);
              toast(
                "Une version gardée sur cet appareil est devenue une nouvelle note.",
              );
              router.refresh();
            }
          })
          .catch(() => {
            // Offline: the draft stays for the next visit.
          })
          .finally(() => recovering.delete(note.id));
      }
    }
    // Back to a page left with something waiting (a save that failed, a
    // pause cut short): saved now.
    if (saver.status !== "saved") {
      void saver.flush();
    }
    // Shown from an old copy of the page (Back, past the pages Next.js
    // keeps): read again if the note was saved since.
    if ((live.get(note.id)?.updatedAt ?? 0) > note.updatedAt) {
      router.refresh();
    }

    const leave = () => void saver.flush();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        leave();
      }
    };
    window.addEventListener("pagehide", leave);
    window.addEventListener("online", leave);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      openNotes.delete(note.id);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("online", leave);
      document.removeEventListener("visibilitychange", onVisibility);
      // Saved on leaving. Its timer stops once that is done, unless the
      // page showed again meanwhile and the saver is at work for it.
      void saver.flush().finally(() => {
        if (openNotes.get(note.id) !== saver) {
          saver.dispose();
        }
      });
    };
  }, []);

  // The note read again (coming back to the page): shown if it changed
  // elsewhere and nothing waits here, else a conflict.
  useEffect(() => {
    const shown = saver.receive({
      content: note.content,
      updatedAt: note.updatedAt,
      version: note.version,
    });
    if (shown === "show") {
      editor.current?.replace(note.content);
    }
  }, [saver, note.content, note.updatedAt, note.version]);

  // The tab's title stays "Notes": the browser keeps each page's title in
  // its history, synced to other devices, where logging out cannot reach.

  const summary = (): NoteSummary => ({
    folderId: folder,
    id: note.id,
    title: titleOf(editor.current?.markdown() ?? note.content),
    updatedAt: note.updatedAt,
  });

  const trash = () => {
    const kept = summary();
    void saver.flush();
    change(
      { id: note.id, type: "trashNote" },
      () => trashNote(note.id),
      "La note n'a pas pu aller à la corbeille.",
    );
    newNote(null);
    toast("Note mise à la corbeille.", {
      label: "Annuler",
      run: () => {
        change(
          { note: kept, type: "restoreNote" },
          () => restoreNote(note.id),
          "La note n'a pas pu revenir.",
        );
        router.push(`/notes/${note.id}`);
      },
    });
  };

  const restore = () => {
    change(
      { note: summary(), type: "restoreNote" },
      async () => {
        await restoreNote(note.id);
        saver.restored();
      },
      "La note n'a pas pu revenir.",
    );
  };

  const keepBoth = async () => {
    const theirs = saver.conflict;
    const mine = editor.current?.markdown() ?? "";
    if (!theirs) {
      return;
    }
    const id = crypto.randomUUID();
    try {
      const copy = await saveNote({
        content: mine,
        folderId: folder,
        id,
        version: 0,
      });
      if (copy.status !== "saved") {
        throw new Error(copy.status);
      }
      noteSaved({
        folderId: folder,
        id,
        title: copy.title,
        updatedAt: copy.updatedAt,
      });
      editor.current?.replace(theirs.content);
      saver.accept(theirs);
      toast("Votre version est dans une nouvelle note.", {
        label: "L'ouvrir",
        run: () => router.push(`/notes/${id}`),
      });
    } catch {
      toast("Votre version n'a pas pu être copiée.");
    }
  };

  const withText = (run: (markdown: string) => void) => {
    const markdown = editor.current?.markdown() ?? "";
    if (markdown) {
      run(markdown);
    } else {
      toast("La note est vide.");
    }
  };

  return (
    <div className={styles.page} ref={page}>
      <PageBar
        title={
          <Suspense>
            <Breadcrumb folderId={folder} />
          </Suspense>
        }
      >
        <span className={styles.status}>
          {statusText(status, offline, edited)}
        </span>
        <WordCount words={words} />
        <Menu icon="more" label="Menu de la note">
          <MenuItem icon="compose" onSelect={() => newNote(folder)}>
            Nouvelle note
          </MenuItem>
          <MenuItem
            disabled={!created}
            icon="folderMove"
            onSelect={() =>
              move({ folderId: folder, id: note.id, kind: "note" })
            }
          >
            Déplacer…
          </MenuItem>
          <MenuSeparator />
          <MenuItem
            icon="copy"
            onSelect={() =>
              withText(async (markdown) =>
                toast(
                  (await copyMarkdown(markdown))
                    ? "Markdown copié."
                    : "Le Markdown n'a pas pu être copié.",
                ),
              )
            }
          >
            Copier le Markdown
          </MenuItem>
          <MenuItem icon="download" onSelect={() => withText(downloadMarkdown)}>
            Télécharger (.md)
          </MenuItem>
          <MenuSeparator />
          <MenuItem
            disabled={!created || trashed}
            icon="trash"
            onSelect={trash}
          >
            Mettre à la corbeille
          </MenuItem>
        </Menu>
      </PageBar>
      <ScratchImport />

      {status === "conflict" && (
        <div className={styles.notice} role="alert">
          <p>
            Cette note a changé sur un autre appareil pendant que vous écriviez.
          </p>
          <div className={styles.choices}>
            <button
              className={styles.choice}
              onClick={() => saver.keepMine()}
              type="button"
            >
              Garder la mienne
            </button>
            <button
              className={styles.choice}
              onClick={() => {
                const theirs = saver.conflict;
                if (theirs) {
                  editor.current?.replace(theirs.content);
                  saver.accept(theirs);
                }
              }}
              type="button"
            >
              Prendre l'autre
            </button>
            <button className={styles.choice} onClick={keepBoth} type="button">
              Garder les deux
            </button>
          </div>
        </div>
      )}
      {trashed && (
        <div className={styles.notice} role="status">
          <p>Cette note est dans la corbeille.</p>
          <div className={styles.choices}>
            <button className={styles.choice} onClick={restore} type="button">
              La restaurer
            </button>
          </div>
        </div>
      )}

      <main className={styles.main}>
        <Editor
          autoFocus={note.version === 0}
          editable={!trashed}
          initial={() => note.content}
          label="Note"
          onChange={({ remote }) => {
            clearTimeout(wordsTimer.current);
            wordsTimer.current = setTimeout(
              () => setWords(editor.current?.words() ?? 0),
              remote ? 0 : 150,
            );
            if (!remote) {
              setEdited(true);
              saver.edited();
            }
          }}
          placeholder="Écrivez, ou collez du Markdown."
          ref={keepEditor}
        />
      </main>
    </div>
  );
}

/** Where the note is: its folders, from the root. */
function Breadcrumb({ folderId }: { folderId: string | null }) {
  const tree = useTree();
  const path = folderPath(tree.folders, folderId);
  return path.length > 0 ? path.map((folder) => folder.name).join(" / ") : null;
}

/** While the note arrives: its bar, and the place of its text. */
export function NoteSkeleton() {
  return (
    <div className={styles.page}>
      <PageBar />
      <main aria-busy="true" className={styles.main}>
        <div className={styles.skeleton}>
          <span />
          <span />
          <span />
        </div>
      </main>
    </div>
  );
}
