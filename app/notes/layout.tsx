import type { Metadata } from "next";
import { Suspense } from "react";
import { permanentMarker } from "@/app/fonts/fonts";
import { NoteSkeleton } from "@/components/workspace/NoteEditor";
import { Workspace } from "@/components/workspace/Workspace";
import { orUnread, workspaceTree } from "@/lib/db";

/**
 * The first page sent has its sidebar and its bar, before any note is read:
 * the build fails if it comes out blank. Going to a note waits for it
 * ([id]/page.tsx).
 */
export const instant = true;

export const metadata: Metadata = {
  robots: { follow: false, index: false },
};

/**
 * The private notes. The tree of the sidebar is read alongside the page,
 * not before it: the note shows without waiting for it. Their headings and
 * hints are written in marker, a face loaded here only. No spell checking,
 * in the notes nor in what searches them: some browsers send what is typed to
 * an online service to check it.
 *
 * The boundary is here, not in the page of a note, so that it stays from note
 * to note: the one on screen leaves when the other is there, without a wait
 * drawn in between.
 */
export default function NotesLayout({ children }: LayoutProps<"/notes">) {
  return (
    <div
      className={permanentMarker.variable}
      spellCheck={false}
      style={{ display: "contents" }}
    >
      <Workspace tree={orUnread(workspaceTree())}>
        <Suspense fallback={<NoteSkeleton />}>{children}</Suspense>
      </Workspace>
    </div>
  );
}
