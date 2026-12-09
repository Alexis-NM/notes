import type { Metadata } from "next";
import { Workspace } from "@/components/workspace/Workspace";
import { workspaceTree } from "@/lib/db";

export const metadata: Metadata = {
  robots: { follow: false, index: false },
};

/**
 * The private notes. The tree of the sidebar is read alongside the page,
 * not before it: the note shows without waiting for it.
 */
export default function NotesLayout({ children }: LayoutProps<"/notes">) {
  return <Workspace tree={workspaceTree()}>{children}</Workspace>;
}
