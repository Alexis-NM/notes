import { useRef } from "react";
import type { useToast } from "./Toast";

/**
 * Offers to undo what was just deleted from a menu of the note, until
 * something else is typed: undoing would then take that back instead.
 */
export function useUndoRemoval(
  toast: ReturnType<typeof useToast>[1],
  clearToast: ReturnType<typeof useToast>[2],
  undo: () => void,
) {
  const offered = useRef(false);
  return {
    removed(what: string) {
      const over = () => {
        offered.current = false;
      };
      toast(what, {
        label: "Annuler",
        otherwise: over,
        run: () => {
          over();
          undo();
        },
      });
      offered.current = true;
    },
    typed() {
      if (offered.current) {
        clearToast();
      }
    },
  };
}
