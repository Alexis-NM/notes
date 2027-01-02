"use client";

import { useCallback, useState } from "react";
import { Icon } from "./Icon";
import styles from "./UndoArrows.module.scss";

/** Whether there is something to undo, and to do again. */
export interface Steps {
  redo: boolean;
  undo: boolean;
}

const ARROWS = [
  { label: "Annuler la modification", step: "undo", title: "Annuler (⌘Z)" },
  {
    label: "Rétablir la modification",
    step: "redo",
    title: "Rétablir (⇧⌘Z)",
  },
] as const;

/** What the editor tells of its history, drawn again only when it changes. */
export function useSteps() {
  const [steps, setSteps] = useState<Steps>({ redo: false, undo: false });
  const tell = useCallback(
    (next: Steps) =>
      setSteps((current) =>
        current.redo === next.redo && current.undo === next.undo
          ? current
          : next,
      ),
    [],
  );
  return [steps, tell] as const;
}

/**
 * Undo and redo under the finger, in the bar of a note: a phone has no keys
 * for them. They come with the first change, a blank page staying blank.
 */
export function UndoArrows({
  onStep,
  steps,
}: {
  onStep: (step: keyof Steps) => void;
  steps: Steps;
}) {
  if (!(steps.redo || steps.undo)) {
    return null;
  }
  return (
    // Pressed, they leave the focus where it is, and a phone's keyboard up.
    // biome-ignore lint/a11y/noStaticElementInteractions: only keeps the focus; what is pressed is a button.
    <div
      className={styles.arrows}
      onMouseDown={(event) => event.preventDefault()}
    >
      {ARROWS.map(({ label, step, title }) => (
        <button
          // Not `disabled`, which would let the press through to the page.
          aria-disabled={!steps[step]}
          aria-label={label}
          className={styles.arrow}
          key={step}
          onClick={() => steps[step] && onStep(step)}
          title={title}
          type="button"
        >
          <Icon name={step} />
        </button>
      ))}
    </div>
  );
}
