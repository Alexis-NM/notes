import type { Metadata } from "next";
import { permanentMarker } from "@/app/fonts/fonts";
import { Workspace } from "@/components/workspace/Workspace";
import { workspaceTree } from "@/lib/db";

export const metadata: Metadata = {
  robots: { follow: false, index: false },
};

/**
 * The private notes. The tree of the sidebar is read alongside the page,
 * not before it: the note shows without waiting for it. Their headings and
 * hints are written in marker, a face loaded here only.
 */
export default function NotesLayout({ children }: LayoutProps<"/notes">) {
  return (
    <div className={permanentMarker.variable} style={{ display: "contents" }}>
      <Workspace tree={workspaceTree()}>{children}</Workspace>
    </div>
  );
}
