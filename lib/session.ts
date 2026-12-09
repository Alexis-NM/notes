import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import {
  deviceLabel,
  expiredSessionCookie,
  newToken,
  readSession,
  SESSION_COOKIE,
  sessionCookie,
  sessionSecret,
  tokenId,
} from "./auth";
import { db, quietlyRun } from "./connection";
import * as queries from "./queries";

// The session as the server sees it: a genuine cookie (lib/auth.ts) whose
// row is still in the database. proxy.ts only looks at the cookie; this
// file has the last word, in every data read and Server Action.

async function cookieSession() {
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  return readSession(value, sessionSecret());
}

/** The session of the request, if it is open: its id (the token's SHA-256). */
async function currentSession(): Promise<{ id: string } | null> {
  // Checked against the time of the actual request, never while prerendering.
  await connection();
  const session = await cookieSession();
  if (!session) {
    return null;
  }
  const id = tokenId(session.token);
  const open = await quietlyRun("Checking the session", () =>
    queries.touchSession(db(), id),
  );
  return open ? { id } : null;
}

/**
 * The real check, whatever proxy.ts did: every data read and Server Action
 * goes through it (lib/db.ts). Without an open session, to /login; through
 * app/api/session when the cookie still looks right, ended from another
 * device or over: proxy.ts would send /login straight back here.
 */
export const verifySession = cache(async () => {
  const session = await currentSession();
  if (!session) {
    redirect((await cookieSession()) ? "/api/session" : "/login");
  }
  return session;
});

/** The same check for route handlers, which answer 401 rather than redirect. */
export const hasSession = async () => (await currentSession()) !== null;

/** For the login action: a new session, for this device. */
export async function startSession() {
  const token = newToken();
  const device = deviceLabel((await headers()).get("user-agent"));
  await quietlyRun("Opening a session", () =>
    queries.createSession(db(), { device, id: tokenId(token) }),
  );
  (await cookies()).set(await sessionCookie(token));
}

/** Ends this device's session: its row goes, and its cookie. */
export async function endSession() {
  const session = await cookieSession();
  if (session) {
    await quietlyRun("Closing the session", () =>
      queries.endSession(db(), tokenId(session.token)),
    );
  }
  (await cookies()).set(expiredSessionCookie());
}
