"use client";

import { useState } from "react";
import type { Unread } from "@/lib/db";
import type { Note } from "@/lib/notes";
import { NoteEditor } from "./NoteEditor";

/**
 * The note of the page, as last read: read again in vain, on coming back to
 * the tab, the one on screen stays, with its cursor and all it can undo.
 */
export function NoteHolder({ note }: { note: Note | Unread }) {
  const [last, setLast] = useState(note);
  if (note !== "unread" && note !== last) {
    setLast(note);
  }
  const shown = note === "unread" ? last : note;
  if (shown === "unread") {
    // Said by app/notes/error.tsx, which offers to try again.
    throw new Error("The note could not be read.");
  }
  return <NoteEditor note={shown} />;
}
