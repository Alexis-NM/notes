import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NoteSkeleton } from "@/components/workspace/NoteEditor";
import { NoteHolder } from "@/components/workspace/NoteHolder";
import { noteById, orUnread } from "@/lib/db";
import { isId, type Place } from "@/lib/notes";

/**
 * A note. One that does not exist yet is a new one, at this address: its
 * first letter creates it (`?folder=` places it in a folder, `?in=` in
 * another note).
 */
export default function NotePage({
  params,
  searchParams,
}: PageProps<"/notes/[id]">) {
  return (
    <Suspense fallback={<NoteSkeleton />}>
      <NoteLoader params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function NoteLoader({
  params,
  searchParams,
}: Pick<PageProps<"/notes/[id]">, "params" | "searchParams">) {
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
