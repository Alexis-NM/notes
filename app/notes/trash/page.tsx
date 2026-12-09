import type { Metadata } from "next";
import { Suspense } from "react";
import { TrashList } from "@/components/workspace/TrashList";
import { trashedNotes } from "@/lib/db";

export const metadata: Metadata = { title: "Corbeille" };

export default function TrashPage() {
  return (
    <Suspense fallback={<TrashList notes={null} />}>
      <Trash />
    </Suspense>
  );
}

async function Trash() {
  return <TrashList notes={await trashedNotes()} />;
}
