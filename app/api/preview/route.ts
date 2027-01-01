import { isFromThisSite } from "@/lib/auth";
import { noteById } from "@/lib/db";
import { excerptOf, isId } from "@/lib/notes";
import { hasSession } from "@/lib/session";

/** More than an id needs, in JSON. */
const BODY_MAX = 200;

/**
 * POST /api/preview, `{ "id": "…" }`: the start of a note, in Markdown, for
 * the preview of a link to it. A read, so a route handler rather than a
 * Server Action, which would wait behind the saves. Only from the site's own
 * pages.
 */
export async function POST(request: Request) {
  if (!isFromThisSite(request)) {
    return new Response(null, { status: 403 });
  }
  if (!(await hasSession())) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = await request.text();
  const id = body.length <= BODY_MAX ? idOf(body) : null;
  const note = id ? await noteById(id) : null;
  if (!note) {
    return Response.json({ error: "missing" }, { status: 404 });
  }
  return Response.json(
    { start: excerptOf(note.content) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

function idOf(body: string): string | null {
  try {
    const { id } = JSON.parse(body) as { id?: unknown };
    return isId(id) ? id : null;
  } catch {
    return null;
  }
}
