import type { NoteSaver } from "@/lib/saver";

/** The notes open in an editor of this page, with the saver that sends them. */
export const openNotes = new Map<string, NoteSaver>();

/**
 * Leftover drafts being sent from this page, by an editor or by the
 * Workspace's sweep: one sender each, or a draft would become two copies.
 */
export const recovering = new Set<string>();
