import { describe, expect, test } from "bun:test";
import type { SaveResult } from "./notes";
import {
  browserDrafts,
  type Draft,
  type DraftStore,
  flushDrafts,
  NoteSaver,
  type SaveRequest,
  type SaverOptions,
} from "./saver";

/** Timers run by hand: `run()` fires every one due. */
function manualTimers() {
  let next = 0;
  const due = new Map<number, () => void>();
  return {
    timers: {
      clear: (handle: unknown) => due.delete(handle as number),
      set: (run: () => void) => {
        next++;
        due.set(next, run);
        return next;
      },
    },
    pending: () => due.size,
    async run() {
      const runs = [...due.values()];
      due.clear();
      for (const run of runs) {
        run();
      }
      await settle();
    },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function memoryDrafts(): DraftStore & { map: Map<string, Draft> } {
  const map = new Map<string, Draft>();
  return {
    map,
    all: () => Object.fromEntries(map),
    delete: (id) => map.delete(id),
    get: (id) => map.get(id) ?? null,
    set: (id, draft) => map.set(id, draft),
  };
}

/** A server holding one note, answering as lib/db.ts's saveNote does. */
function fakeServer(initial?: { content: string; version: number }) {
  const notes = new Map<
    string,
    { content: string; trashed: boolean; version: number }
  >();
  const requests: SaveRequest[] = [];
  let offline = false;
  let clock = 1000;
  return {
    notes,
    requests,
    setOffline: (value: boolean) => {
      offline = value;
    },
    seed(id: string) {
      if (initial) {
        notes.set(id, { ...initial, trashed: false });
      }
    },
    save: async (request: SaveRequest): Promise<SaveResult> => {
      requests.push(request);
      await settle();
      if (offline) {
        throw new TypeError("Failed to fetch");
      }
      clock++;
      const note = notes.get(request.id);
      if (!note) {
        if (request.version !== 0) {
          return { status: "missing" };
        }
        notes.set(request.id, {
          content: request.content,
          trashed: false,
          version: 1,
        });
        return {
          status: "saved",
          title: request.content,
          updatedAt: clock,
          version: 1,
        };
      }
      if (note.trashed) {
        return { status: "trashed" };
      }
      if (note.version !== request.version) {
        return {
          content: note.content,
          status: "conflict",
          updatedAt: clock,
          version: note.version,
        };
      }
      note.content = request.content;
      note.version++;
      return {
        status: "saved",
        title: request.content,
        updatedAt: clock,
        version: note.version,
      };
    },
  };
}

const ID = "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";

function setup(
  options: Partial<SaverOptions> & {
    server?: ReturnType<typeof fakeServer>;
  } = {},
) {
  const server = options.server ?? fakeServer();
  server.seed(ID);
  const clock = manualTimers();
  const drafts = memoryDrafts();
  let text = options.content ?? "";
  const events: string[] = [];
  const saver = new NoteSaver({
    content: text,
    drafts,
    folderId: null,
    id: ID,
    onConflict: () => events.push("conflict"),
    onSaved: ({ created }) => events.push(created ? "created" : "saved"),
    onTrashed: () => events.push("trashed"),
    read: () => text,
    save: server.save,
    timers: clock.timers,
    version: 0,
    ...options,
  });
  return {
    clock,
    drafts,
    events,
    saver,
    server,
    type(value: string) {
      text = value;
      saver.edited();
    },
  };
}

describe("NoteSaver", () => {
  test("creates the note at the first pause, then saves from its version", async () => {
    const { clock, events, saver, server, type } = setup();
    type("H");
    type("Hello");
    expect(saver.status).toBe("pending");
    expect(server.requests).toHaveLength(0);
    await clock.run();
    expect(server.requests).toEqual([
      { content: "Hello", folderId: null, id: ID, version: 0 },
    ]);
    expect(saver.status).toBe("saved");
    expect(saver.version).toBe(1);
    type("Hello world");
    await clock.run();
    expect(server.requests[1].version).toBe(1);
    expect(server.notes.get(ID)?.content).toBe("Hello world");
    expect(events).toEqual(["created", "saved"]);
  });

  test("sends nothing when the text is back to what the server holds", async () => {
    const server = fakeServer({ content: "same", version: 3 });
    const { clock, saver, type } = setup({
      content: "same",
      server,
      version: 3,
    });
    type("samex");
    type("same");
    await clock.run();
    expect(server.requests).toHaveLength(0);
    expect(saver.status).toBe("saved");
  });

  test("keeps a draft until the server has the text", async () => {
    const { clock, drafts, saver, server, type } = setup();
    server.setOffline(true);
    type("offline text");
    await clock.run();
    expect(saver.status).toBe("retrying");
    expect(drafts.map.get(ID)?.content).toBe("offline text");
    server.setOffline(false);
    await clock.run();
    expect(saver.status).toBe("saved");
    expect(drafts.map.has(ID)).toBe(false);
    expect(server.notes.get(ID)?.content).toBe("offline text");
  });

  test("saves once more what was typed during a save", async () => {
    const { clock, saver, server, type } = setup();
    type("one");
    const first = saver.flush();
    type("one two");
    await saver.flush();
    await first;
    await settle();
    await clock.run();
    expect(server.notes.get(ID)?.content).toBe("one two");
    expect(saver.status).toBe("saved");
    expect(server.requests.length).toBeLessThanOrEqual(2);
  });

  test("stops on a conflict, then saves over it when told to", async () => {
    const server = fakeServer({ content: "base", version: 1 });
    const { clock, events, saver, type } = setup({
      content: "base",
      server,
      version: 1,
    });
    server.notes.set(ID, {
      content: "from the phone",
      trashed: false,
      version: 2,
    });
    type("from the computer");
    await clock.run();
    expect(saver.status).toBe("conflict");
    expect(saver.conflict?.content).toBe("from the phone");
    expect(events).toContain("conflict");
    type("from the computer, more");
    await clock.run();
    expect(server.notes.get(ID)?.content).toBe("from the phone");
    await saver.keepMine();
    expect(server.notes.get(ID)?.content).toBe("from the computer, more");
    expect(saver.status).toBe("saved");
  });

  test("takes the other version when nothing waits here", () => {
    const { saver } = setup({ content: "base", version: 1 });
    expect(saver.receive({ content: "newer", updatedAt: 5, version: 2 })).toBe(
      "show",
    );
    expect(saver.version).toBe(2);
    expect(saver.receive({ content: "older", updatedAt: 1, version: 1 })).toBe(
      "ignore",
    );
  });

  test("turns a newer version into a conflict when something waits here", () => {
    const { saver, type } = setup({ content: "base", version: 1 });
    type("typing");
    expect(saver.receive({ content: "newer", updatedAt: 5, version: 2 })).toBe(
      "ignore",
    );
    expect(saver.status).toBe("conflict");
  });

  test("stops when the note was trashed elsewhere", async () => {
    const server = fakeServer({ content: "x", version: 1 });
    const { clock, events, saver, type } = setup({
      content: "x",
      server,
      version: 1,
    });
    const note = server.notes.get(ID);
    if (note) {
      note.trashed = true;
    }
    type("xy");
    await clock.run();
    expect(saver.status).toBe("trashed");
    expect(events).toEqual(["trashed"]);
  });

  test("creates the note again when it was deleted for good elsewhere", async () => {
    const { clock, saver, server, type } = setup({ content: "x", version: 4 });
    type("still typing");
    await clock.run();
    await settle();
    expect(server.notes.get(ID)?.content).toBe("still typing");
    expect(saver.version).toBe(1);
  });
});

describe("flushDrafts", () => {
  test("saves drafts made from the current version, copies the others", async () => {
    const server = fakeServer();
    server.notes.set("a", { content: "old a", trashed: false, version: 2 });
    server.notes.set("b", {
      content: "b moved on",
      trashed: false,
      version: 5,
    });
    const drafts = memoryDrafts();
    drafts.set("a", { content: "new a", folderId: null, version: 2 });
    drafts.set("b", { content: "my b", folderId: null, version: 4 });
    drafts.set("c", { content: "open c", folderId: null, version: 1 });
    let ids = 0;
    const result = await flushDrafts({
      drafts,
      newId: () => `copy-${++ids}`,
      now: () => new Date("2026-12-08T10:00:00Z"),
      open: (id) => id === "c",
      save: server.save,
    });
    expect(result).toEqual({ created: 1, saved: 1 });
    expect(server.notes.get("a")?.content).toBe("new a");
    expect(server.notes.get("b")?.content).toBe("b moved on");
    expect(server.notes.get("copy-1")?.content).toContain("my b");
    expect(server.notes.get("copy-1")?.content).toStartWith(
      "> Copie gardée le",
    );
    expect([...drafts.map.keys()]).toEqual(["c"]);
  });

  test("leaves the drafts another sender is sending", async () => {
    const drafts = memoryDrafts();
    drafts.set(ID, { content: "draft", folderId: null, version: 0 });
    const requests: SaveRequest[] = [];
    const sending = new Set([ID]);
    await flushDrafts({
      drafts,
      newId: () => crypto.randomUUID(),
      open: () => false,
      save: async (request) => {
        requests.push(request);
        return { status: "saved", title: "", updatedAt: 1, version: 1 };
      },
      sending,
    });
    expect(requests).toHaveLength(0);
    expect(drafts.map.has(ID)).toBe(true);
  });

  test("keeps the drafts it cannot send", async () => {
    const server = fakeServer();
    server.setOffline(true);
    const drafts = memoryDrafts();
    drafts.set("a", { content: "x", folderId: null, version: 0 });
    const result = await flushDrafts({
      drafts,
      newId: () => "never",
      open: () => false,
      save: server.save,
    });
    expect(result).toEqual({ created: 0, saved: 0 });
    expect(drafts.map.has("a")).toBe(true);
  });
});

describe("browserDrafts", () => {
  test("keeps drafts under one key, and removes it when empty", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      removeItem: (key: string) => values.delete(key),
      setItem: (key: string, value: string) => values.set(key, value),
    } as unknown as Storage;
    const drafts = browserDrafts(() => storage);
    drafts.set(ID, { content: "x", folderId: null, version: 1 });
    expect(drafts.get(ID)?.content).toBe("x");
    expect(JSON.parse(values.get("drafts") ?? "{}")[ID].version).toBe(1);
    drafts.delete(ID);
    expect(values.has("drafts")).toBe(false);
  });

  test("survives a damaged value", () => {
    const storage = {
      getItem: () => "{not json",
      removeItem: () => {},
      setItem: () => {},
    } as unknown as Storage;
    expect(browserDrafts(() => storage).all()).toEqual({});
  });

  test("leaves out damaged entries, which go at the next write", () => {
    const other = "2c1c7c4e-8f0a-4b6e-9d3a-1f2e3d4c5b6a";
    const values = new Map([
      [
        "drafts",
        JSON.stringify({
          [ID]: { content: "kept", folderId: null, version: 2 },
          "not-an-id": { content: "x", folderId: null, version: 1 },
          [other]: { content: 42, folderId: null, version: 1 },
        }),
      ],
    ]);
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      removeItem: (key: string) => values.delete(key),
      setItem: (key: string, value: string) => values.set(key, value),
    } as unknown as Storage;
    const drafts = browserDrafts(() => storage);
    expect(Object.keys(drafts.all())).toEqual([ID]);
    drafts.delete(ID);
    expect(values.has("drafts")).toBe(false);
  });
});

describe("NoteSaver never sends what was not typed", () => {
  test("an editor going away, empty, does not empty the note", async () => {
    const server = fakeServer({ content: "precious", version: 2 });
    let text = "precious";
    const saver = new NoteSaver({
      content: "precious",
      drafts: memoryDrafts(),
      folderId: null,
      id: ID,
      read: () => text,
      save: server.save,
      timers: manualTimers().timers,
      version: 2,
    });
    server.seed(ID);
    text = "";
    await saver.flush();
    expect(server.requests).toHaveLength(0);
    expect(server.notes.get(ID)?.content).toBe("precious");
  });
});

describe("NoteSaver after the trash", () => {
  test("is saved again once restored, typed or not", async () => {
    const server = fakeServer({ content: "x", version: 1 });
    const { clock, saver, type } = setup({ content: "x", server, version: 1 });
    const note = server.notes.get(ID);
    if (note) {
      note.trashed = true;
    }
    type("xy");
    await clock.run();
    expect(saver.status).toBe("trashed");
    if (note) {
      note.trashed = false;
    }
    saver.restored();
    await settle();
    await settle();
    expect(saver.status).toBe("saved");
    expect(server.notes.get(ID)?.content).toBe("xy");
  });
});

describe("NoteSaver once closed (logging out)", () => {
  test("keeps nothing more, neither on the server nor in the browser", async () => {
    const { clock, drafts, saver, server, type } = setup();
    type("typed before logging out");
    saver.close();
    // The page going away flushes, and a timer may still be due.
    await saver.flush();
    await clock.run();
    type("typed after");
    await saver.flush();
    await clock.run();
    expect(server.requests).toHaveLength(0);
    expect(drafts.map.size).toBe(0);
  });

  test("does not try again a save that failed", async () => {
    const { clock, drafts, saver, server, type } = setup();
    server.setOffline(true);
    type("offline text");
    await clock.run();
    expect(saver.status).toBe("retrying");
    const sent = server.requests.length;
    // logOut.ts empties the browser's storage once the savers are closed.
    saver.close();
    drafts.map.clear();
    server.setOffline(false);
    await clock.run();
    await saver.flush();
    expect(server.requests).toHaveLength(sent);
    expect(drafts.map.size).toBe(0);
  });
});

describe("NoteSaver while a save waits (offline, the save waits for the network)", () => {
  /** A server that has not answered yet: `answer()` lets it. */
  function waitingServer() {
    const requests: SaveRequest[] = [];
    let answer: (() => void) | null = null;
    return {
      requests,
      answer: () => answer?.(),
      save: (request: SaveRequest) => {
        requests.push(request);
        return new Promise<SaveResult>((resolve) => {
          answer = () =>
            resolve({
              status: "saved",
              title: request.content,
              updatedAt: 1,
              version: request.version + 1,
            });
        });
      },
    };
  }

  test("keeps in the browser what is typed meanwhile, from the right version", async () => {
    const server = waitingServer();
    const { clock, drafts, saver, type } = setup({ save: server.save });
    type("a");
    await clock.run();
    expect(server.requests).toHaveLength(1);
    type("a long text typed offline");
    await clock.run();
    // The page may close now: nothing typed is lost.
    expect(drafts.map.get(ID)?.content).toBe("a long text typed offline");
    server.answer();
    await settle();
    // Saved from version 1 now, and the draft follows it.
    expect(drafts.map.get(ID)?.version).toBe(1);
    await settle();
    expect(server.requests.at(-1)).toMatchObject({
      content: "a long text typed offline",
      version: 1,
    });
    expect(saver.status).toBe("saving");
  });

  test("flush() waits for the save under way, and the one it calls for", async () => {
    const server = waitingServer();
    const { clock, saver, type } = setup({ save: server.save });
    type("one");
    await clock.run();
    type("one two");
    let done = false;
    const flushed = saver.flush().then(() => {
      done = true;
    });
    await settle();
    expect(done).toBe(false);
    server.answer();
    await settle();
    expect(done).toBe(false);
    server.answer();
    await flushed;
    expect(saver.status).toBe("saved");
  });
});

describe("NoteSaver after a conflict", () => {
  test("sends its text when told to keep it, even the text saved before", async () => {
    const server = fakeServer({ content: "mine", version: 1 });
    const { clock, saver, type } = setup({
      content: "mine",
      server,
      version: 1,
    });
    // Changed elsewhere meanwhile.
    const note = server.notes.get(ID);
    if (note) {
      note.content = "theirs";
      note.version = 2;
    }
    type("mine, more");
    await clock.run();
    expect(saver.status).toBe("conflict");
    // Back to the text this editor had saved, then kept over theirs.
    type("mine");
    await saver.keepMine();
    expect(server.notes.get(ID)?.content).toBe("mine");
    expect(saver.status).toBe("saved");
  });
});
