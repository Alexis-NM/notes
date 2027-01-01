"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  addressKey,
  afterLogin,
  checkPassword,
  clientAddress,
  failureWait,
  HOME,
  sessionSecret,
} from "@/lib/auth";
import {
  endLoginAttempt,
  passwordWasRight,
  startLoginAttempt,
  takeTotpStep,
} from "@/lib/db";
import { startSession } from "@/lib/session";
import { matchingStep, opensWithoutCode, totpSecret } from "@/lib/totp";

export interface LoginState {
  /** "closed": the site lacks the secret of the code, and lets no one in. */
  error: "blocked" | "closed" | "wrong" | null;
}

/**
 * The password and the code. Both are checked every time, and a failure
 * never says which one was wrong, neither in words nor by how long it takes:
 * no answer tells a guesser that the password was right. (That ten wrong
 * codes a day close the login does, in the end: see README.md.)
 */
export async function login(
  _state: LoginState,
  form: FormData,
): Promise<LoginState> {
  const start = performance.now();
  const secret = totpSecret();
  if (secret === null && !opensWithoutCode()) {
    return { error: "closed" };
  }
  const address = addressKey(clientAddress(await headers()), sessionSecret());
  // Counted before it is checked, in turn with the others (lib/queries.ts):
  // attempts sent together cannot all slip under the limit.
  const attempt = crypto.randomUUID();
  if (!(await startLoginAttempt({ address, id: attempt }))) {
    return { error: "blocked" };
  }
  const password = form.get("password");
  const code = form.get("code");
  const passwordRight =
    typeof password === "string" && (await checkPassword(password));
  // With the right password, only the code is left to guess: few such
  // attempts a day get their code checked, and the answer stays the same.
  const codeChecked =
    secret !== null &&
    typeof code === "string" &&
    (!passwordRight || (await passwordWasRight(attempt)));
  const step = codeChecked ? matchingStep(secret, code) : null;
  const codeRight = secret === null || step !== null;
  // A code works once: its step is taken only for a full success.
  const allowed =
    passwordRight && codeRight && (step === null || (await takeTotpStep(step)));
  if (!allowed) {
    // The attempt stays counted, as a failure.
    const wait = failureWait(performance.now() - start);
    await new Promise((resolve) => setTimeout(resolve, wait));
    return { error: "wrong" };
  }
  await endLoginAttempt(attempt);
  await startSession();
  // Straight to a new note: the client router would follow proxy.ts's
  // redirect from /notes without showing its address.
  const next = afterLogin(form.get("next"));
  redirect(next === HOME ? `${HOME}/${crypto.randomUUID()}` : next);
}
