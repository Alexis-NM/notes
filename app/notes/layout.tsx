import type { Metadata } from "next";
import { permanentMarker } from "@/app/fonts/fonts";
import { Workspace } from "@/components/workspace/Workspace";
import { orUnread, workspaceTree } from "@/lib/db";

export const metadata: Metadata = {
  robots: { follow: false, index: false },
};

/**
 * The private notes. The tree of the sidebar is read alongside the page,
 * not before it: the note shows without waiting for it. Their headings and
 * hints are written in marker, a face loaded here only. No spell checking,
 * in the notes nor in what searches them: some browsers send what is typed to
 * an online service to check it.
 */
export default function NotesLayout({ children }: LayoutProps<"/notes">) {
  return (
    <div
      className={permanentMarker.variable}
      spellCheck={false}
      style={{ display: "contents" }}
    >
      <Workspace tree={orUnread(workspaceTree())}>{children}</Workspace>
    </div>
  );
}
