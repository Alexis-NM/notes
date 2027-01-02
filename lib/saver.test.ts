import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import type { SaveResult } from "./notes";
import { ROOT } from "./notes";
import {
  browserDrafts,
  conflictCopy,
  type Draft,
  fateOf,
  flushDrafts,
  markOf,
  NoteSaver,
  type SaveRequest,
  type SaverOptions,
} from "./saver";

/** A clock moved by hand, which Date.now() tells too, and its timers. */
function handClock() {
  let now = Date.parse("2026-12-08T10:00:00Z");
  let last = 0;
  const due = new Map<number, { at: number; run: () => void }>();
  setSystemTime(now);
  /** That many milliseconds later; each timer rings at its time. */
  const pass = async (ms: number) => {
    const end = now + ms;
    for (;;) {
      const [next] = [...due]
        .filter(([, { at }]) => at <= end)
        .toSorted(([, a], [, b]) => a.at - b.at);
      if (!next) {
        break;
      }
      const [handle, { at, run }] = next;
      due.delete(handle);
      now = at;
      setSystemTime(now);
      run();
      await settle();
    }
    now = end;
    setSystemTime(now);
  };
  return {
    timers: {
      clear: (handle: unknown) => due.delete(handle as number),
      set: (run: () => void, ms: number) => {
        last++;
        due.set(last, { at: now + ms, run });
        return last;
      },
    },
    pass,
    pending: () => due.size,
    /** To the next time something rings. */
    run: () =>
      pass(Math.max(0, ...[...due.values()].map(({ at }) => at - now))),
  };
}
afterEach(() => setSystemTime());

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The storage of a browser, holding that much at most. */
function memoryStorage(room = Number.POSITIVE_INFINITY) {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    removeItem: (key: string) => values.delete(key),
    setItem: (key: string, value: string) => {
      if (value.length > room) {
        throw new DOMException("Full.", "QuotaExceededError");
      }
      values.set(key, value);
    },
  } as unknown as Storage;
  return { storage, values };
}

/** The drafts, as the browser keeps them. */
const draftsIn = (room?: number) => {
  const { storage } = memoryStorage(room);
  return browserDrafts(() => storage);
};

/** A server holding one note, answering as lib/db.ts's saveNote does. */
function fakeServer(initial?: { content: string; version: number }) {
  const notes = new Map<
    string,
    { content: string; trashed: boolean; version: number }
  >();
  const requests: SaveRequest[] = [];
  let offline = false;
  let unheard = false;
  let clock = 1000;
  const answer = (request: SaveRequest): SaveResult => {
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
  };
  return {
    notes,
    requests,
    /** It does what it is asked, and its answer never arrives. */
    setUnheard: (value: boolean) => {
      unheard = value;
    },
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
      const result = answer(request);
      if (unheard) {
        throw new TypeError("Load failed");
      }
      return result;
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
  const clock = handClock();
  const drafts = draftsIn();
  let text = options.content ?? "";
  const events: string[] = [];
  const saver = new NoteSaver({
    content: text,
    drafts,
    id: ID,
    onConflict: () => events.push("conflict"),
    onSaved: ({ created }) => events.push(created ? "created" : "saved"),
    onTrashed: () => events.push("trashed"),
    place: ROOT,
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
      { ...ROOT, content: "Hello", id: ID, version: 0 },
    ]);
    expect(saver.status).toBe("saved");
    expect(saver.version).toBe(1);
    type("Hello world");
    await clock.run();
    expect(server.requests[1].version).toBe(1);
    expect(server.notes.get(ID)?.content).toBe("Hello world");
    expect(events).toEqual(["created", "saved"]);
  });

  test("waits for a pause, but not for more than four seconds", async () => {
    const { clock, server, type } = setup();
    type("a");
    await clock.pass(699);
    expect(server.requests).toHaveLength(0);
    await clock.pass(1);
    expect(server.requests).toHaveLength(1);
    // Typed without a pause: a letter every half second.
    for (let letter = 1; letter <= 8; letter++) {
      type("a".repeat(1 + letter));
      await clock.pass(500);
      expect(server.requests, `${letter / 2} s`).toHaveLength(
        letter < 8 ? 1 : 2,
      );
    }
    expect(server.requests[1].content).toBe("a".repeat(9));
  });

  test("tries again after 2 seconds, then twice as long, up to 30", async () => {
    const { clock, saver, server, type } = setup();
    server.setOffline(true);
    type("a");
    await clock.pass(700);
    let sent = 1;
    for (const wait of [2, 4, 8, 16, 30, 30]) {
      await clock.pass(wait * 1000 - 1);
      expect(server.requests, `before ${wait} s`).toHaveLength(sent);
      await clock.pass(1);
      sent++;
      expect(server.requests, `after ${wait} s`).toHaveLength(sent);
    }
    server.setOffline(false);
    await clock.pass(30_000);
    expect(saver.status).toBe("saved");
    // And from the start, the next time.
    server.setOffline(true);
    type("ab");
    await clock.pass(700);
    await clock.pass(1999);
    expect(server.requests).toHaveLength(sent + 2);
    await clock.pass(1);
    expect(server.requests).toHaveLength(sent + 3);
  });

  test("sends where a new note goes, and asks nothing once it is left", async () => {
    const place = { folderId: ID, parentId: null };
    const { clock, saver, server, type } = setup({ place });
    type("rangée");
    await clock.run();
    expect(server.requests).toEqual([
      { ...place, content: "rangée", id: ID, version: 0 },
    ]);
    type("rangée, puis");
    saver.dispose();
    await clock.pass(60_000);
    expect(server.requests).toHaveLength(1);
  });

  test("saves all the same when the browser has no room for a draft", async () => {
    const { clock, saver, server, type } = setup({ drafts: draftsIn(10) });
    type("plus long que la place");
    await clock.run();
    expect(saver.status).toBe("saved");
    expect(server.notes.get(ID)?.content).toBe("plus long que la place");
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
    expect(drafts.get(ID)?.content).toBe("offline text");
    server.setOffline(false);
    await clock.run();
    expect(saver.status).toBe("saved");
    expect(drafts.get(ID)).toBeNull();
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

  test("goes on from the other version, when told to take it", async () => {
    const server = fakeServer({ content: "base", version: 1 });
    const options = { content: "base", server, version: 1 };
    const { clock, drafts, saver, type } = setup(options);
    await server.save({ ...ROOT, content: "theirs", id: ID, version: 1 });
    type("mine");
    await clock.run();
    const theirs = saver.conflict;
    expect(drafts.get(ID)?.content).toBe("mine");
    if (theirs) {
      saver.accept(theirs);
    }
    expect(saver.status).toBe("saved");
    expect(saver.conflict).toBeNull();
    expect(drafts.get(ID)).toBeNull();
    type("theirs, and more");
    await clock.run();
    expect(server.notes.get(ID)).toMatchObject({
      content: "theirs, and more",
      version: 3,
    });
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
  const [A, B, COPY] = [1, 2, 9].map(
    (n) => `${n}c1c7c4e-8f0a-4b6e-9d3a-1f2e3d4c5b6a`,
  );
  const IN_FOLDER = { folderId: B, parentId: null };

  /** Drafts sent to a server holding those notes. */
  function left(
    drafts: Record<string, Partial<Draft>>,
    held: Record<string, { content: string; version: number }> = {},
  ) {
    const server = fakeServer();
    for (const [id, note] of Object.entries(held)) {
      server.notes.set(id, { ...note, trashed: false });
    }
    const store = draftsIn();
    for (const [id, draft] of Object.entries(drafts)) {
      store.set(id, { ...ROOT, content: "Tapé", version: 1, ...draft });
    }
    return {
      drafts: store,
      flush: (options: Partial<Parameters<typeof flushDrafts>[0]> = {}) =>
        flushDrafts({
          drafts: store,
          newId: () => COPY,
          now: () => new Date(2026, 11, 8, 10, 0),
          open: () => false,
          save: server.save,
          ...options,
        }),
      server,
    };
  }

  test("saves what was made from the version there is", async () => {
    const { drafts, flush, server } = left(
      { [A]: { version: 2 }, [B]: { version: 0 } },
      { [A]: { content: "Avant", version: 2 } },
    );
    expect(await flush()).toEqual({ created: 0, saved: 2 });
    expect(server.notes.get(A)).toMatchObject({ content: "Tapé", version: 3 });
    expect(server.notes.get(B)).toMatchObject({ content: "Tapé", version: 1 });
    expect(drafts.all()).toEqual({});
  });

  test("keeps beside it, as a copy, what the note has moved on from", async () => {
    const { drafts, flush, server } = left(
      { [A]: { ...IN_FOLDER, version: 4 } },
      { [A]: { content: "Ailleurs", version: 5 } },
    );
    expect(await flush()).toEqual({ created: 1, saved: 0 });
    expect(server.notes.get(A)?.content).toBe("Ailleurs");
    expect(server.requests.at(-1)).toEqual({
      ...IN_FOLDER,
      content: conflictCopy("Tapé", new Date(2026, 11, 8, 10, 0)),
      id: COPY,
      version: 0,
    });
    expect(server.notes.get(COPY)?.content).toMatch(
      /^> Copie gardée le 08\/12\/2026 10:00 : .*\n\nTapé$/,
    );
    expect(drafts.all()).toEqual({});
  });

  test("makes no copy of what the server has already", async () => {
    const { drafts, flush, server } = left(
      { [A]: { version: 1 } },
      { [A]: { content: "Tapé", version: 2 } },
    );
    expect(await flush()).toEqual({ created: 0, saved: 1 });
    expect([...server.notes.keys()]).toEqual([A]);
    expect(drafts.all()).toEqual({});
  });

  test("makes a copy of what was typed in a note thrown away or gone", async () => {
    for (const trashed of [true, false]) {
      const { drafts, flush, server } = left(
        { [A]: { version: 1 } },
        trashed ? { [A]: { content: "Avant", version: 1 } } : {},
      );
      const note = server.notes.get(A);
      if (note) {
        note.trashed = true;
      }
      expect(await flush()).toEqual({ created: 1, saved: 0 });
      expect(server.notes.get(COPY)?.content).toEndWith("\n\nTapé");
      expect(drafts.all()).toEqual({});
    }
  });

  test("keeps what cannot be sent, or whose copy is refused", async () => {
    const offline = left({ [A]: {} });
    offline.server.setOffline(true);
    expect(await offline.flush()).toEqual({ created: 0, saved: 0 });
    expect(offline.drafts.get(A)?.content).toBe("Tapé");

    const refused = left({ [A]: {} });
    const save = async (): Promise<SaveResult> => ({ status: "trashed" });
    expect(await refused.flush({ save })).toEqual({ created: 0, saved: 0 });
    expect(refused.drafts.get(A)?.content).toBe("Tapé");
  });

  test("leaves those an editor holds, or another sender; then gives its turn", async () => {
    const { drafts, flush, server } = left({ [A]: {}, [B]: { version: 0 } });
    const sending = new Set([A]);
    const nothing = { created: 0, saved: 0 };
    expect(await flush({ open: (id) => id === B, sending })).toEqual(nothing);
    expect(server.requests).toHaveLength(0);
    expect(Object.keys(drafts.all())).toEqual([A, B]);
    // Sent or not, it lets the next one try.
    server.setOffline(true);
    sending.clear();
    await flush({ sending });
    expect(sending.size).toBe(0);
    server.setOffline(false);
    expect(await flush({ sending })).toEqual({ created: 1, saved: 1 });
    expect(sending.size).toBe(0);
  });
});

describe("browserDrafts", () => {
  const draft = { ...ROOT, content: "x", version: 1 };

  test("keeps drafts under one key, and removes it when empty", () => {
    const { storage, values } = memoryStorage();
    const drafts = browserDrafts(() => storage);
    drafts.set(ID, draft);
    expect(drafts.get(ID)).toEqual(draft);
    expect(JSON.parse(values.get("drafts") ?? "{}")).toEqual({ [ID]: draft });
    drafts.delete(ID);
    expect(values.has("drafts")).toBe(false);
  });

  test("survives a damaged value, and a full storage", () => {
    const { storage, values } = memoryStorage(200);
    const drafts = browserDrafts(() => storage);
    values.set("drafts", "{not json");
    expect(drafts.all()).toEqual({});
    drafts.set(ID, draft);
    drafts.set(ID, { ...draft, content: "trop long".repeat(50) });
    // The last that had room.
    expect(drafts.get(ID)).toEqual(draft);
  });

  test("leaves out damaged entries, which go at the next write", () => {
    const { storage, values } = memoryStorage();
    const other = "2c1c7c4e-8f0a-4b6e-9d3a-1f2e3d4c5b6a";
    const entries = {
      [ID]: { content: "kept", folderId: null, version: 2 },
      "not-an-id": { content: "x", folderId: null, version: 1 },
      [other]: { content: 42, folderId: null, version: 1 },
    };
    values.set("drafts", JSON.stringify(entries));
    const drafts = browserDrafts(() => storage);
    expect(Object.keys(drafts.all())).toEqual([ID]);
    // Kept before notes could hold others: it has no parent.
    expect(drafts.get(ID)).toEqual({ ...ROOT, content: "kept", version: 2 });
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
      drafts: draftsIn(),
      id: ID,
      place: ROOT,
      read: () => text,
      save: server.save,
      timers: handClock().timers,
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
  test("sends, once it is back, what was typed meanwhile", async () => {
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

  test("sends nothing once it is back, when nothing was typed", async () => {
    const server = fakeServer({ content: "x", version: 1 });
    const { clock, saver } = setup({ content: "x", server, version: 1 });
    saver.restored();
    await clock.pass(10_000);
    expect(saver.status).toBe("saved");
    expect(server.requests).toHaveLength(0);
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
    expect(drafts.all()).toEqual({});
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
    drafts.delete(ID);
    server.setOffline(false);
    await clock.run();
    await saver.flush();
    expect(server.requests).toHaveLength(sent);
    expect(drafts.all()).toEqual({});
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
    expect(drafts.get(ID)?.content).toBe("a long text typed offline");
    server.answer();
    await settle();
    // Saved from version 1 now, and the draft follows it.
    expect(drafts.get(ID)?.version).toBe(1);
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

describe("NoteSaver, when the text reads otherwise without being typed", () => {
  test("takes the newer version instead of a false conflict", () => {
    // A note linked in it has a new title: its text is written with it.
    let text = "Voir [Courses](/notes/x)";
    const saver = new NoteSaver({
      content: text,
      drafts: draftsIn(),
      id: ID,
      place: ROOT,
      read: () => text,
      save: fakeServer().save,
      timers: handClock().timers,
      version: 2,
    });
    text = "Voir [Marché](/notes/x)";
    const theirs = { content: "Voir ici", updatedAt: 9, version: 3 };
    expect(saver.receive(theirs)).toBe("show");
    expect(saver.status).toBe("saved");
    // Typed since, it is one.
    saver.edited();
    const newer = { content: "Voir là", updatedAt: 10, version: 4 };
    expect(saver.receive(newer)).toBe("ignore");
    expect(saver.status).toBe("conflict");
  });
});

describe("NoteSaver, when nothing can be sent for now", () => {
  const LONG = "x".repeat(500_001);

  test("keeps in the browser a text too long, then saves it once shortened", async () => {
    const { clock, drafts, saver, server, type } = setup();
    type(LONG);
    await clock.run();
    expect(saver.status).toBe("tooLong");
    expect(server.requests).toHaveLength(0);
    expect(drafts.get(ID)?.content).toBe(LONG);
    // Not tried again by itself: nothing would change.
    expect(clock.pending()).toBe(0);
    type("court");
    await clock.run();
    expect(saver.status).toBe("saved");
    expect(drafts.get(ID)).toBeNull();
  });

  test("keeps in the browser what is typed during a conflict", async () => {
    const server = fakeServer({ content: "L'autre", version: 4 });
    const { clock, drafts, saver, type } = setup({ server, version: 3 });
    type("Un");
    await clock.run();
    expect(saver.status).toBe("conflict");
    type("Un, puis deux");
    await clock.run();
    expect(drafts.get(ID)).toMatchObject({
      content: "Un, puis deux",
      version: 3,
    });
    type("Un, puis deux, puis trois");
    // Leaving the page, before any pause.
    await saver.flush();
    expect(drafts.get(ID)?.content).toBe("Un, puis deux, puis trois");
    expect(server.requests).toHaveLength(1);
    saver.close();
    type("Une fois déconnecté");
    await saver.flush();
    expect(drafts.get(ID)?.content).toBe("Un, puis deux, puis trois");
  });

  test("stops asking once the page is older than the site", async () => {
    const outdated = new Error("Unknown action");
    const requests: SaveRequest[] = [];
    const { clock, drafts, saver, type } = setup({
      isOutdated: (error) => error === outdated,
      save: async (request) => {
        requests.push(request);
        throw outdated;
      },
    });
    type("Un");
    await clock.run();
    expect(saver.status).toBe("outdated");
    expect(clock.pending()).toBe(0);
    type("Un, deux");
    await clock.run();
    expect(requests).toHaveLength(1);
    expect(drafts.get(ID)?.content).toBe("Un, deux");
  });

  test("asks again when another save, at the same moment, was not seen yet", async () => {
    // Both made from version 3: the database answers what it held before.
    const answers: SaveResult[] = [
      { content: "Avant", status: "conflict", updatedAt: 1, version: 3 },
      { content: "L'autre", status: "conflict", updatedAt: 2, version: 4 },
    ];
    const { clock, saver, type } = setup({
      save: async () => answers.shift() as SaveResult,
      version: 3,
    });
    type("Le mien");
    await clock.run();
    expect(saver.status).toBe("pending");
    await clock.run();
    expect(saver.conflict).toMatchObject({ content: "L'autre", version: 4 });
  });
});

describe("a draft left by an earlier visit", () => {
  const draft = { ...ROOT, content: "Tapé", version: 3 };
  const note = { content: "Avant", version: 3 };

  test("is taken back, unless the note has changed since", () => {
    expect(fateOf(draft, note, "Avant")).toBe("take");
    expect(fateOf(draft, { ...note, version: 4 }, "Avant")).toBe("copy");
  });

  test("is forgotten once the server has it, whatever its version", () => {
    // Saved, but the answer never came; its links read otherwise since.
    const saved = { content: "Tapé", version: 4 };
    expect(fateOf(draft, saved, "Tapé autrement")).toBe("forget");
  });

  test("waits for the note when the page is an old copy of it", () => {
    expect(fateOf(draft, { ...note, version: 1 }, "Avant")).toBe("wait");
    expect(fateOf(draft, note, "Tapé")).toBe("keep");
  });

  test("may be longer than a note, and then is not sent", async () => {
    const long = { ...ROOT, content: "x".repeat(600_000), version: 1 };
    const drafts = draftsIn();
    drafts.set(ID, long);
    expect(drafts.get(ID)).toEqual(long);
    const { save, requests } = fakeServer();
    const options = { drafts, newId: () => ID, open: () => false, save };
    expect(await flushDrafts(options)).toEqual({ created: 0, saved: 0 });
    expect(requests).toHaveLength(0);
    expect(drafts.get(ID)).toEqual(long);
  });
});

describe("a save whose answer is lost (a phone put away in the middle)", () => {
  test("is known as its own: no conflict with what was typed since", async () => {
    const { clock, drafts, events, saver, server, type } = setup();
    server.setUnheard(true);
    type("un");
    await clock.run();
    expect(saver.status).toBe("retrying");
    expect(server.notes.get(ID)).toMatchObject({ content: "un", version: 1 });
    type("un deux");
    await clock.run();
    type("un deux trois");
    server.setUnheard(false);
    await clock.run();
    await settle();
    expect(events).toEqual(["saved"]);
    expect(saver.status).toBe("saved");
    expect(server.notes.get(ID)?.content).toBe("un deux trois");
    expect(drafts.all()).toEqual({});
  });

  test("is known as done when nothing was typed since", async () => {
    const { clock, drafts, events, saver, server, type } = setup();
    server.setUnheard(true);
    type("un");
    await clock.run();
    expect(saver.status).toBe("retrying");
    server.setUnheard(false);
    await clock.run();
    expect(saver.status).toBe("saved");
    expect(saver.version).toBe(1);
    expect(events).not.toContain("conflict");
    expect(server.notes.get(ID)).toMatchObject({ content: "un", version: 1 });
    expect(drafts.all()).toEqual({});
  });

  test("is known as its own when the note is read again first", async () => {
    const { clock, events, saver, server, type } = setup();
    server.setUnheard(true);
    type("un");
    await clock.run();
    type("un deux");
    server.setUnheard(false);
    const shown = saver.receive({ content: "un", updatedAt: 1, version: 1 });
    expect(shown).toBe("ignore");
    await clock.run();
    await settle();
    expect(events).toEqual(["saved"]);
    expect(server.notes.get(ID)).toMatchObject({
      content: "un deux",
      version: 2,
    });
  });

  test("is undone on the server too, when what it sent is erased", async () => {
    const server = fakeServer({ content: "Liste", version: 3 });
    const { clock, events, saver, type } = setup({
      content: "Liste",
      server,
      version: 3,
    });
    server.setUnheard(true);
    type("Liste secret");
    await clock.run();
    expect(server.notes.get(ID)?.content).toBe("Liste secret");
    server.setUnheard(false);
    type("Liste");
    await clock.run();
    await settle();
    expect(server.notes.get(ID)).toMatchObject({
      content: "Liste",
      version: 5,
    });
    expect(saver.status).toBe("saved");
    expect(events).toEqual(["saved"]);
  });

  test("still tells the change of another device", async () => {
    const { clock, events, saver, server, type } = setup();
    server.setUnheard(true);
    type("un");
    await clock.run();
    server.setUnheard(false);
    await server.save({ ...ROOT, content: "ailleurs", id: ID, version: 1 });
    type("un deux");
    await clock.run();
    await settle();
    expect(events).toEqual(["conflict"]);
    expect(saver.conflict?.content).toBe("ailleurs");
  });

  test("leaves a draft that follows from it at the next visit", async () => {
    const { clock, drafts, saver, server, type } = setup();
    server.setUnheard(true);
    type("un");
    void clock.run();
    type("un deux");
    // The page goes away while the first save is under way.
    void saver.flush();
    const draft = drafts.get(ID);
    expect(draft).toMatchObject({ content: "un deux", version: 0 });
    await settle();
    await settle();
    server.setUnheard(false);
    saver.dispose();

    const held = { content: "un", version: 1 };
    expect(server.notes.get(ID)).toMatchObject(held);
    expect(draft && fateOf(draft, held, "un")).toBe("take");
    const other = { content: "ailleurs", version: 1 };
    expect(draft && fateOf(draft, other, "ailleurs")).toBe("copy");

    // Or, if the note is not opened, sent back without a copy.
    const left = draftsIn();
    if (draft) {
      left.set(ID, draft);
    }
    const sent = await flushDrafts({
      drafts: left,
      newId: () => crypto.randomUUID(),
      open: () => false,
      save: (request) => server.save(request),
    });
    expect(sent).toEqual({ created: 0, saved: 1 });
    expect(server.notes.size).toBe(1);
    expect(server.notes.get(ID)).toMatchObject({
      content: "un deux",
      version: 2,
    });
    expect(server.requests.at(-1)).not.toHaveProperty("sent");
  });

  test("its text is known again by a short mark", () => {
    const texts = Array.from({ length: 3000 }, (_, i) => `note ${i}`);
    const marks = new Set([...texts, "", "a", "b", "ab", "ba"].map(markOf));
    expect(marks.size).toBe(3005);
    expect(markOf("été 🍞")).toBe(markOf("été 🍞"));
    // One letter changed, wherever it is in a long one.
    const long = "Une phrase de tous les jours. ".repeat(170);
    const changed = Array.from(
      { length: long.length },
      (_, at) => `${long.slice(0, at)}#${long.slice(at + 1)}`,
    );
    expect(new Set([long, ...changed].map(markOf)).size).toBe(long.length + 1);
  });
});
