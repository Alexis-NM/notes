import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

/**
 * /notes opens a new note. proxy.ts already sends there; this page is for a
 * request it did not see.
 */
export default function NewNotePage() {
  return (
    <Suspense>
      <FreshNote />
    </Suspense>
  );
}

async function FreshNote(): Promise<null> {
  await connection();
  redirect(`/notes/${crypto.randomUUID()}`);
}
