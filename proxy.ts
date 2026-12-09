import { type NextRequest, NextResponse } from "next/server";
import { readSession, SESSION_COOKIE } from "@/lib/auth";

// The optimistic check, on the cookie alone: without a session, the notes
// lead to /login; with one, the public page and /login lead to a new note,
// ready to type in. Data reads and Server Actions check the session in the
// database with verifySession() (lib/session.ts): this file alone protects
// nothing, and a cookie the database refuses is dropped (app/api/session),
// or this file would send /login straight back to the notes.
export async function proxy(request: NextRequest) {
  // Server Actions check the session themselves, and answer in their way.
  if (request.headers.has("next-action")) {
    return NextResponse.next();
  }
  const { pathname, search } = request.nextUrl;
  // Without a secret (not configured yet), the public page still works.
  const secret = process.env.SESSION_SECRET;
  const session = secret
    ? await readSession(request.cookies.get(SESSION_COOKIE)?.value, secret)
    : null;
  const inNotes = pathname === "/notes" || pathname.startsWith("/notes/");

  if (session === null) {
    if (!inNotes) {
      return NextResponse.next();
    }
    const login = new URL("/login", request.url);
    if (pathname !== "/notes") {
      login.searchParams.set("next", pathname + search);
    }
    return NextResponse.redirect(login);
  }
  if (pathname === "/" || pathname === "/login" || pathname === "/notes") {
    return NextResponse.redirect(
      new URL(`/notes/${crypto.randomUUID()}`, request.url),
    );
  }
  return NextResponse.next();
}

export const config = {
  // API routes check for themselves: a fetch expects 401, not a redirect.
  matcher: ["/", "/login", "/notes/:path*"],
};
