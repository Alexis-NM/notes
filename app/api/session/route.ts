import { NextResponse } from "next/server";
import { expiredSessionCookie } from "@/lib/auth";
import { hasSession } from "@/lib/session";

/**
 * GET /api/session: where a page goes when the database no longer knows its
 * session (ended from another device, or over) while the cookie still looks
 * right to proxy.ts, which would send /login straight back to the notes.
 * The cookie is dropped here, then on to /login. Only once the database has
 * said so: a link from elsewhere ends nothing.
 */
export async function GET(request: Request) {
  if (await hasSession()) {
    return NextResponse.redirect(new URL("/notes", request.url), 303);
  }
  const response = NextResponse.redirect(new URL("/login", request.url), 303);
  response.cookies.set(expiredSessionCookie());
  return response;
}
