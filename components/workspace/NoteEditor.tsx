"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOffline } from "next/offline";
import {
  Fragment,
  Suspense,
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { restoreNote, saveNote } from "@/app/notes/actions";
import {
  copyMarkdown,
  downloadMarkdown,
  exportPdf,
  readyPdf,
} from "@/components/download";
import { Editor, type EditorHandle } from "@/components/editor/Editor";
import { Menu, MenuItem, MenuSeparator } from "@/components/Menu";
import { UndoArrows, useSteps } from "@/components/UndoArrows";
import { useTypingFade } from "@/components/useTypingFade";
import { useUndoRemoval } from "@/components/useUndoRemoval";
import {
  type Note,
  type NoteSummary,
  notePath,
  type Place,
  ROOT,
  titleOf,
  UNTITLED,
} from "@/lib/notes";
import { browserDrafts, conflictCopy, fateOf, NoteSaver } from "@/lib/saver";
import { pathTo } from "@/lib/workspace";
import { useTree, useWorkspace } from "./context";
import { useDeletions } from "./deletions";
import styles from "./NoteEditor.module.scss";
import { NotesInside } from "./NotesInside";
import { openNotes, recovering } from "./openNotes";
import { isOutdated, reload } from "./outdated";
import { PageBar } from "./PageBar";
import { SaveStatus } from "./SaveStatus";
import { ScratchImport } from "./ScratchImport";
import { BookKeeper, useNoteBook } from "./useNoteBook";

const NO_LINKS: ReadonlySet<string> = new Set();

/**
 * A note being written: saved as it is typed (lib/saver.ts), kept on the
 * device until the server has it, and never written over a version saved
 * meanwhile on another device without asking.
 */
export function NoteEditor({ note }: { note: Note }) {
  const router = useRouter();
  const {
    change,
    clearToast,
    goTo,
    here,
    live,
    move,
    newNote,
    noteSaved,
    toast,
  } = useWorkspace();
  const { trash: throwAway } = useDeletions();
  const page = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorHandle>(null);
  // Kept once the editor is gone, unlike a ref React empties: what is
  // saved on leaving is read through it.
  const keepEditor = useCallback((handle: EditorHandle | null) => {
    if (handle) {
      editor.current = handle;
    }
  }, []);
  /** The copy of a conflict is on its way: one, however many clicks. */
  const copying = useRef(false);
  const [edited, setEdited] = useState(false);
  const [steps, tellSteps] = useSteps();
  const offline = useOffline();
  const { folderId, parentId } = note;
  const place: Place = { folderId, parentId };

  const [saver] = useState(
    () =>
      new NoteSaver({
        content: note.content,
        drafts: browserDrafts(),
        id: note.id,
        isOutdated,
        onSaved: (saved) => {
          noteSaved({
            ...place,
            id: note.id,
            title: saved.title,
            updatedAt: saved.updatedAt,
          });
        },
        place,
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
  const book = useNoteBook(note.id, saver);
  const [linked, setLinked] = useState(NO_LINKS);
  const removal = useUndoRemoval(toast, clearToast, () =>
    editor.current?.undo(),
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

  // While this note shows, a new one goes beside it.
  useEffect(() => {
    here.current = { folderId, parentId };
    return () => {
      here.current = ROOT;
    };
  }, [here, folderId, parentId]);

  /** A draft left by an earlier visit, if there is one. */
  const recoverDraft = useEffectEvent(() => {
    const drafts = browserDrafts();
    const draft = drafts.get(note.id);
    if (!draft) {
      return;
    }
    // The text shown: the note's, or, on a page shown again, as it was left.
    const shown = editor.current?.markdown() ?? note.content;
    const stored = { content: note.content, version: saver.version };
    switch (fateOf(draft, stored, shown)) {
      case "forget":
        drafts.delete(note.id);
        break;
      case "take":
        editor.current?.replace(draft.content);
        setEdited(true);
        saver.edited();
        break;
      case "wait":
        router.refresh();
        break;
      case "copy":
        // Once, however often this runs before the server answers.
        if (!recovering.has(note.id)) {
          recovering.add(note.id);
          void saveNote({
            content: conflictCopy(draft.content, new Date()),
            folderId: draft.folderId,
            id: crypto.randomUUID(),
            parentId: draft.parentId,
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
  });

  // Each time the note shows (the component is keyed by its id, and
  // <Activity> runs this again when the page comes back): a draft left by
  // an earlier visit is taken back, what waits is saved, and what is typed
  // is saved when the page goes away or the network comes back.
  // biome-ignore lint/correctness/useExhaustiveDependencies: on showing only, with the values of then.
  useEffect(() => {
    openNotes.set(note.id, saver);
    recoverDraft();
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
    if (saver.status === "saved") {
      // One made from this version, when the page was an old copy of it.
      recoverDraft();
    }
  }, [saver, note.content, note.updatedAt, note.version]);

  // The tab's title stays "Notes": the browser keeps each page's title in
  // its history, synced to other devices, where logging out cannot reach.

  const summary = (): NoteSummary => ({
    ...place,
    id: note.id,
    title: titleOf(editor.current?.markdown() ?? note.content),
    updatedAt: note.updatedAt,
  });

  const trash = () => {
    const kept = summary();
    throwAway([kept, ...book.inside()], () => goTo(notePath(note.id)));
    // On to what held it, or to a new note where it was.
    if (parentId) {
      goTo(notePath(parentId));
    } else {
      newNote(place);
    }
  };

  const restore = () => {
    change(
      { notes: [summary()], type: "restoreNote" },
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
    if (!theirs || copying.current) {
      return;
    }
    copying.current = true;
    const id = crypto.randomUUID();
    try {
      const copy = await saveNote({ ...place, content: mine, id, version: 0 });
      if (copy.status !== "saved") {
        throw new Error(copy.status);
      }
      noteSaved({
        ...place,
        id,
        title: copy.title,
        updatedAt: copy.updatedAt,
      });
      editor.current?.replace(theirs.content);
      saver.accept(theirs);
      toast("Votre version est dans une nouvelle note.", {
        label: "L'ouvrir",
        run: () => goTo(notePath(id)),
      });
    } catch {
      toast("Votre version n'a pas pu être copiée.");
    } finally {
      copying.current = false;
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
            <Breadcrumb place={place} />
          </Suspense>
        }
      >
        {!trashed && (
          <UndoArrows
            onStep={(step) => editor.current?.step(step)}
            steps={steps}
          />
        )}
        <SaveStatus edited={edited} offline={offline} status={status} />
        <Menu icon="more" label="Menu de la note" onToggle={readyPdf}>
          <MenuItem icon="compose" onSelect={() => newNote(place)}>
            Nouvelle note
          </MenuItem>
          <MenuItem
            disabled={!created || trashed}
            icon="noteInside"
            onSelect={() => newNote({ folderId: null, parentId: note.id })}
          >
            Nouvelle note à l'intérieur
          </MenuItem>
          <MenuItem
            disabled={!created || trashed}
            icon="folderMove"
            onSelect={() => move({ id: note.id, kind: "note", place })}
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
          <MenuItem
            icon="page"
            onSelect={() =>
              withText(async (markdown) => {
                if (!(await exportPdf(markdown, (id) => book.titleOf(id)))) {
                  toast("Le PDF n'a pas pu être fait.");
                }
              })
            }
          >
            Exporter en PDF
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
      {status === "tooLong" && (
        <div className={styles.notice} role="alert">
          <p>
            Cette note est trop longue pour être enregistrée : elle reste gardée
            sur cet appareil. Retirez-en une partie, une image par exemple.
          </p>
        </div>
      )}
      {status === "outdated" && (
        <div className={styles.notice} role="alert">
          <p>
            L'app a été mise à jour. Ce que vous écrivez reste gardé sur cet
            appareil, et s'enregistrera une fois la page rechargée.
          </p>
          <div className={styles.choices}>
            <button className={styles.choice} onClick={reload} type="button">
              Recharger la page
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
        <Suspense>
          <BookKeeper book={book} />
        </Suspense>
        <Editor
          after={
            <Suspense>
              <NotesInside id={note.id} linked={linked} />
            </Suspense>
          }
          autoFocus={note.version === 0}
          editable={!trashed}
          initial={() => note.content}
          label="Note"
          notes={book}
          onChange={({ remote, steps }) => {
            tellSteps(steps);
            if (!remote) {
              removal.typed();
              setEdited(true);
              saver.edited();
            }
          }}
          onLinks={setLinked}
          onRemoved={removal.removed}
          placeholder="Écrivez, ou collez du Markdown."
          ref={keepEditor}
        />
      </main>
    </div>
  );
}

/** Where the note is: its folders, then the notes it is inside, which open. */
function Breadcrumb({ place }: { place: Place }) {
  const tree = useTree();
  return pathTo(tree, place).map((step, index) => (
    <Fragment key={step.id}>
      {index > 0 && <span aria-hidden="true"> / </span>}
      {step.kind === "note" ? (
        <Link className={styles.up} href={notePath(step.id)}>
          {step.name || UNTITLED}
        </Link>
      ) : (
        <span>{step.name}</span>
      )}
    </Fragment>
  ));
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
