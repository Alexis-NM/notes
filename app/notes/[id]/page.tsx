import { notFound } from "next/navigation";
import { NoteHolder } from "@/components/workspace/NoteHolder";
import { noteById, orUnread } from "@/lib/db";
import { isId, type Place } from "@/lib/notes";

/** One waits for a note, the one before still there (app/notes/layout.tsx). */
export const instant = false;

/**
 * A note. One that does not exist yet is a new one, at this address: its
 * first letter creates it (`?folder=` places it in a folder, `?in=` in
 * another note).
 */
export default async function NotePage({
  params,
  searchParams,
}: PageProps<"/notes/[id]">) {
  const { id } = await params;
  if (!isId(id)) {
    notFound();
  }
  const [note, query] = await Promise.all([
    orUnread(noteById(id)),
    searchParams,
  ]);
  const parentId = isId(query.in) && query.in !== id ? query.in : null;
  const place: Place = {
    folderId: !parentId && isId(query.folder) ? query.folder : null,
    parentId,
  };
  return (
    <NoteHolder
      key={id}
      note={
        note ?? {
          ...place,
          content: "",
          id,
          title: "",
          trashed: false,
          updatedAt: 0,
          version: 0,
        }
      }
    />
  );
}
