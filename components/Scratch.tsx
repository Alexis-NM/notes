"use client";

import { useCallback, useEffect, useRef } from "react";
import { DayNight } from "./DayNight";
import {
  copyMarkdown,
  downloadMarkdown,
  exportPdf,
  readyPdf,
} from "./download";
import { Editor, type EditorHandle } from "./editor/Editor";
import { Label } from "./Label";
import { Menu, MenuItem, MenuLink, MenuSeparator } from "./Menu";
import { Preferences } from "./Preferences";
import styles from "./Scratch.module.scss";
import { useToast } from "./Toast";
import { UndoArrows, useSteps } from "./UndoArrows";
import { useTypingFade } from "./useTypingFade";
import { useUndoRemoval } from "./useUndoRemoval";

/** Where the visitor's note lives: this browser only. */
export const SCRATCH_KEY = "scratch";

const readScratch = () => {
  try {
    return localStorage.getItem(SCRATCH_KEY) ?? "";
  } catch {
    return "";
  }
};

/**
 * The public page: one note, kept by the browser until it is erased. Nothing
 * leaves the visitor's device.
 */
export function Scratch() {
  const page = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorHandle>(null);
  // Kept once the editor is gone, unlike a ref React empties: what is
  // saved on leaving is read through it.
  const keepEditor = useCallback((handle: EditorHandle | null) => {
    if (handle) {
      editor.current = handle;
    }
  }, []);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [toast, showToast, clearToast] = useToast();
  const [steps, tellSteps] = useSteps();
  const removal = useUndoRemoval(showToast, clearToast, () =>
    editor.current?.undo(),
  );
  useTypingFade(page);

  /** Typed and not yet kept: only then is the browser's copy written. */
  const pending = useRef(false);

  // Refs only: the same function from one render to the next.
  const save = useCallback(() => {
    clearTimeout(saveTimer.current);
    if (!(pending.current && editor.current)) {
      return;
    }
    pending.current = false;
    const markdown = editor.current.markdown();
    try {
      if (markdown) {
        localStorage.setItem(SCRATCH_KEY, markdown);
      } else {
        localStorage.removeItem(SCRATCH_KEY);
      }
    } catch {
      // Private browsing, or full: the note stays on the screen.
    }
  }, []);

  // Saved also when the page goes away (tab closed, app left, another page
  // of the site), if something typed waits.
  useEffect(() => {
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", save);
    return () => {
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", save);
      save();
    };
  }, [save]);

  // Written in another tab of this browser: shown here, unless typing here.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === SCRATCH_KEY && !document.hasFocus()) {
        editor.current?.replace(event.newValue ?? "");
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const withText = (run: (markdown: string) => void) => {
    const markdown = editor.current?.markdown() ?? "";
    if (markdown) {
      run(markdown);
    } else {
      showToast("La note est vide.");
    }
  };

  return (
    <div className={styles.page} ref={page}>
      <header className={styles.bar}>
        <span className={styles.brand}>
          <Label>Notes</Label>
          <span className={styles.domain}>.ondes.dev</span>
        </span>
        <div className={styles.tools}>
          <UndoArrows
            onStep={(step) => editor.current?.step(step)}
            steps={steps}
          />
          <Menu icon="more" label="Menu de la note" onToggle={readyPdf}>
            <MenuItem
              icon="copy"
              onSelect={() =>
                withText(async (markdown) => {
                  if (!(await copyMarkdown(markdown))) {
                    showToast("Le Markdown n'a pas pu être copié.");
                    return;
                  }
                  showToast("Markdown copié.");
                })
              }
            >
              Copier le Markdown
            </MenuItem>
            <MenuItem
              icon="download"
              onSelect={() => withText(downloadMarkdown)}
            >
              Télécharger (.md)
            </MenuItem>
            <MenuItem
              icon="page"
              onSelect={() =>
                withText(async (markdown) => {
                  if (!(await exportPdf(markdown))) {
                    showToast("Le PDF n'a pas pu être fait.");
                  }
                })
              }
            >
              Exporter en PDF
            </MenuItem>
            <MenuItem
              icon="trash"
              onSelect={() =>
                withText(() => {
                  editor.current?.clear();
                  showToast("Note effacée.", {
                    label: "Annuler",
                    run: () => editor.current?.undo(),
                  });
                })
              }
            >
              Effacer la note
            </MenuItem>
            <MenuSeparator />
            <Preferences />
            <MenuSeparator />
            <MenuLink href="/login" icon="folder">
              Connexion
            </MenuLink>
          </Menu>
          <DayNight />
        </div>
      </header>
      <main className={styles.main}>
        <h1 className={styles.title}>Notes, une page blanche</h1>
        <Editor
          autoFocus
          initial={readScratch}
          label="Note"
          onChange={({ remote, steps }) => {
            tellSteps(steps);
            if (!remote) {
              removal.typed();
              pending.current = true;
              clearTimeout(saveTimer.current);
              saveTimer.current = setTimeout(save, 300);
            }
          }}
          onRemoved={removal.removed}
          placeholder="Écrivez, ou collez du Markdown."
          ref={keepEditor}
        />
      </main>
      {toast}
    </div>
  );
}
