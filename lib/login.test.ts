import { beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { hashPassword } from "./auth";
import { withEnvironment } from "./testing";
import { base32Encode, hotp, stepAt } from "./totp";

// The login (app/login/actions.ts), without its page nor its database: who
// gets in, and that nothing says what was wrong.

const PASSWORD = "le bon mot de passe";
const SECRET = Buffer.from("12345678901234567890");

/** What the database answers, and what it was asked. */
const database = {
  asked: [] as string[],
  codeFree: true,
  letThrough: true,
  mayCheckCode: true,
};
const answers = (name: string, answer: () => unknown) => async () => {
  database.asked.push(name);
  return answer();
};
mock.module("server-only", () => ({}));
mock.module("next/headers", () => ({ headers: async () => new Headers() }));
mock.module("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`to ${to}`);
  },
}));
mock.module("@/lib/db", () => ({
  endLoginAttempt: answers("end", () => undefined),
  passwordWasRight: answers("password right", () => database.mayCheckCode),
  startLoginAttempt: answers("start", () => database.letThrough),
  takeTotpStep: answers("code taken", () => database.codeFree),
}));
mock.module("@/lib/session", () => ({
  startSession: answers("session", () => undefined),
}));
const { login } = await import("../app/login/actions");
const { quietlyRun } = await import("./connection");

describe("the login", () => {
  const step = stepAt(Date.now());
  const code = hotp(SECRET, step);
  const wrongCode = hotp(SECRET, step + 50);
  const environment = {
    NODE_ENV: "production",
    SESSION_SECRET: "s".repeat(64),
    SITE_PASSWORD_HASH: "",
    SITE_TOTP_SECRET: base32Encode(SECRET),
  };

  beforeEach(async () => {
    environment.SITE_PASSWORD_HASH ||= await hashPassword(PASSWORD);
    Object.assign(database, {
      asked: [],
      codeFree: true,
      letThrough: true,
      mayCheckCode: true,
    });
  });

  /** What it answers, or where it leads; and how long it waited to say no. */
  async function tried(
    fields: Record<string, string>,
    more: Record<string, string | undefined> = {},
  ) {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) {
      form.set(name, value);
    }
    const waits: number[] = [];
    const timer = spyOn(globalThis, "setTimeout").mockImplementation(((
      run: () => void,
      ms: number,
    ) => {
      waits.push(ms);
      run();
    }) as unknown as typeof setTimeout);
    let answer: unknown;
    try {
      await withEnvironment({ ...environment, ...more }, async () => {
        const start = performance.now();
        answer = await login({ error: null }, form).catch(
          (error: Error) => error.message,
        );
        waits.push(performance.now() - start);
      });
    } finally {
      timer.mockRestore();
    }
    return { answer, waits };
  }

  test("opens with the password and the code, on the page asked for", async () => {
    const right = { code, password: PASSWORD };
    const { answer } = await tried({ ...right, next: "/notes/trash" });
    expect(answer).toBe("to /notes/trash");
    expect(database.asked).toEqual([
      "start",
      "password right",
      "code taken",
      "end",
      "session",
    ]);
    // Nowhere else than in the notes.
    const { answer: home } = await tried({ ...right, next: "//evil.example" });
    expect(home).toMatch(/^to \/notes\/[\da-f-]{36}$/);
  });

  test("answers the same, as late, whatever is wrong", async () => {
    const long = "x".repeat(2000);
    for (const [name, fields, state] of [
      ["the code", { code: wrongCode, password: PASSWORD }, {}],
      ["the password", { code, password: "un autre" }, {}],
      ["a password too long", { code, password: long }, {}],
      ["both", { code: wrongCode, password: "un autre" }, {}],
      ["nothing typed", {}, {}],
      [
        "a code used already",
        { code, password: PASSWORD },
        { codeFree: false },
      ],
      [
        "too many codes today",
        { code, password: PASSWORD },
        { mayCheckCode: false },
      ],
    ] as const) {
      Object.assign(database, {
        asked: [],
        codeFree: true,
        mayCheckCode: true,
      });
      Object.assign(database, state);
      const { answer, waits } = await tried(fields as Record<string, string>);
      expect(answer, name).toEqual({ error: "wrong" });
      // The attempt stays counted, and no session is opened.
      expect(database.asked, name).not.toContain("end");
      expect(database.asked, name).not.toContain("session");
      // What it waited and what it took make a whole turn.
      const [wait, spent] = waits;
      expect(Math.abs(wait + spent - 1500), name).toBeLessThan(250);
    }
  });

  test("checks no password once too many were tried", async () => {
    database.letThrough = false;
    const { answer } = await tried({ code, password: PASSWORD });
    expect(answer).toEqual({ error: "blocked" });
    expect(database.asked).toEqual(["start"]);
  });

  test("lets no one in when the site has lost the secret of its code", async () => {
    const without = { SITE_TOTP_SECRET: undefined };
    const { answer } = await tried({ code, password: PASSWORD }, without);
    expect(answer).toEqual({ error: "closed" });
    expect(database.asked).toEqual([]);
  });
});

describe("an error of the database", () => {
  test("is told by its code, without what it was about", async () => {
    const said = spyOn(console, "error").mockImplementation(() => {});
    try {
      const failing = quietlyRun("Saving a note", async () => {
        throw Object.assign(new Error("value too long: Carnet secret"), {
          code: "22001",
          detail: "Failing row contains (Carnet secret).",
        });
      });
      const error = await failing.catch((caught: Error) => caught);
      expect(error).toEqual(new Error("Saving a note failed."));
      expect(said.mock.calls).toEqual([
        ["[notes] Saving a note failed (22001)."],
      ]);
    } finally {
      said.mockRestore();
    }
  });
});
