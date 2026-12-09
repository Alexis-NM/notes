import { isFromThisSite } from "@/lib/auth";
import { endSession } from "@/lib/session";

/**
 * POST /api/logout: ends this device's session (its row and its cookie) and
 * asks the browser to drop what it kept of the pages (Clear-Site-Data). The
 * page then empties the browser's storage of the notes and reloads
 * (components/workspace/logOut.ts). Only from the site's own pages.
 */
export async function POST(request: Request) {
  if (!isFromThisSite(request)) {
    return new Response(null, { status: 403 });
  }
  await endSession();
  return new Response(null, {
    headers: { "Cache-Control": "no-store", "Clear-Site-Data": '"cache"' },
    status: 204,
  });
}
