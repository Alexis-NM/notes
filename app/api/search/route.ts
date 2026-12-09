import { isFromThisSite } from "@/lib/auth";
import { searchNotes } from "@/lib/db";
import { QUERY_MAX } from "@/lib/notes";
import { hasSession } from "@/lib/session";

/** Far more than a query of QUERY_MAX characters needs, in JSON. */
const BODY_MAX = 2000;

/**
 * POST /api/search, `{ "q": "…" }`: the notes holding the words, for the
 * search of the sidebar. The words travel in the body, never in the address,
 * which logs and histories keep. A read, so a route handler rather than a
 * Server Action, which would wait behind the saves. Only from the site's
 * own pages.
 */
export async function POST(request: Request) {
  if (!isFromThisSite(request)) {
    return new Response(null, { status: 403 });
  }
  if (!(await hasSession())) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = await request.text();
  const query = body.length <= BODY_MAX ? wordsOf(body) : "";
  if (!query || query.length > QUERY_MAX) {
    return Response.json([]);
  }
  return Response.json(await searchNotes(query), {
    headers: { "Cache-Control": "private, no-store" },
  });
}

function wordsOf(body: string): string {
  try {
    const { q } = JSON.parse(body) as { q?: unknown };
    return typeof q === "string" ? q.trim() : "";
  } catch {
    return "";
  }
}
