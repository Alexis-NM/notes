import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NoteEditor, NoteSkeleton } from "@/components/workspace/NoteEditor";
import { noteById } from "@/lib/db";
import { isId } from "@/lib/notes";

/**
 * A note. One that does not exist yet is a new one, at this address: its
 * first letter creates it (`?folder=` places it in a folder).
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
  const [note, query] = await Promise.all([noteById(id), searchParams]);
  const folder =
    typeof query.folder === "string" && isId(query.folder)
      ? query.folder
      : null;
  return (
    <NoteEditor
      folderId={folder}
      key={id}
      note={
        note ?? {
          content: "",
          folderId: folder,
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
