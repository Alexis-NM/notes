// Saving a note as it is typed. A pause in the typing (or a few seconds of
// it) saves; one save at a time, made from the version last saved, so that a
// change made meanwhile on another device comes back as a conflict instead
// of being overwritten. Until the server has it, the text is kept in the
// browser (a draft): a closed tab, a lost connection or a crash lose nothing,
// and the drafts left over are sent at the next visit (flushDrafts).

import {
  isContent,
  isId,
  isIdOrNull,
  isVersion,
  type SaveResult,
} from "./notes";

export interface SaveRequest {
  content: string;
  folderId: string | null;
  id: string;
  /** 0 creates the note. */
  version: number;
}

export type Save = (request: SaveRequest) => Promise<SaveResult>;

/** A note's text not yet on the server, and the version it was made from. */
export interface Draft {
  content: string;
  folderId: string | null;
  version: number;
}

export interface DraftStore {
  all(): Record<string, Draft>;
  delete(id: string): void;
  get(id: string): Draft | null;
  set(id: string, draft: Draft): void;
}

/** What the server holds when it is not what the editor was made from. */
export interface Theirs {
  content: string;
  updatedAt: number;
  version: number;
}

export type SaveStatus =
  /** Everything typed is on the server. */
  | "saved"
  /** Typed, waiting for a pause. */
  | "pending"
  | "saving"
  /** The last save failed (network, server): kept in the browser, tried again. */
  | "retrying"
  /** Stopped until the conflict is settled (resolveWith…). */
  | "conflict"
  /** Stopped: the note went to the trash on another device. */
  | "trashed";

export interface SaverOptions {
  content: string;
  drafts: DraftStore;
  folderId: string | null;
  id: string;
  onConflict?: (theirs: Theirs) => void;
  onSaved?: (saved: {
    created: boolean;
    title: string;
    updatedAt: number;
    version: number;
  }) => void;
  onTrashed?: () => void;
  /** The editor's Markdown, now. */
  read: () => string;
  save: Save;
  /** For tests: setTimeout and clearTimeout. */
  timers?: {
    clear: (handle: unknown) => void;
    set: (run: () => void, ms: number) => unknown;
  };
  /** The note's version on the server, 0 if not created yet. */
  version: number;
}

/** A pause this long saves. */
export const PAUSE = 700;
/** Typing without a pause saves at least this often. */
const MAX_WAIT = 4000;
const RETRY_FIRST = 2000;
const RETRY_MAX = 30_000;

export class NoteSaver {
  status: SaveStatus = "saved";
  /** The version on the server, as far as this editor knows. */
  version: number;
  /** What the server holds, as far as this editor knows. */
  private saved: string;
  /** Being sent: what the server will hold if it says yes. */
  private sending: string | null = null;
  /** The save under way, and the one it calls for: awaited by flush(). */
  private running: Promise<void> | null = null;
  private timer: unknown = null;
  private firstChange = 0;
  private again = false;
  /** Typed since the last save: without it, nothing is ever sent. */
  private dirty = false;
  private retry = 0;
  private theirs: Theirs | null = null;
  /** Stopped for good: the device is logging out. */
  private closed = false;
  private readonly listeners = new Set<() => void>();
  private readonly timers;

  constructor(private readonly options: SaverOptions) {
    this.version = options.version;
    this.saved = options.content;
    this.timers = options.timers ?? {
      clear: (handle: unknown) =>
        clearTimeout(handle as ReturnType<typeof setTimeout>),
      set: (run: () => void, ms: number) => setTimeout(run, ms),
    };
  }

  // For useSyncExternalStore.
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getStatus = () => this.status;

  /** The other version, while in conflict. */
  get conflict(): Theirs | null {
    return this.theirs;
  }

  private setStatus(status: SaveStatus) {
    if (this.status !== status) {
      this.status = status;
      for (const listener of this.listeners) {
        listener();
      }
    }
  }

  private get stopped() {
    return (
      this.closed || this.status === "conflict" || this.status === "trashed"
    );
  }

  /** Called on each change typed: saves at the next pause. */
  edited() {
    this.dirty = true;
    if (this.stopped) {
      return;
    }
    const now = Date.now();
    this.firstChange ||= now;
    this.schedule(Math.min(PAUSE, MAX_WAIT - (now - this.firstChange)));
    if (this.status === "saved") {
      this.setStatus("pending");
    }
  }

  private schedule(ms: number) {
    if (this.timer !== null) {
      this.timers.clear(this.timer);
    }
    this.timer = this.timers.set(
      () => {
        this.timer = null;
        void this.flush();
      },
      Math.max(0, ms),
    );
  }

  /**
   * Saves now what the editor holds, if the server does not have it yet:
   * when leaving the note, the page, or when the connection comes back.
   */
  async flush(): Promise<void> {
    if (this.timer !== null) {
      this.timers.clear(this.timer);
      this.timer = null;
    }
    this.firstChange = 0;
    if (this.stopped) {
      return;
    }
    if (this.sending !== null) {
      // A save is under way, and offline it waits for the network: what is
      // typed meanwhile is kept in the browser, and saved once it answers.
      this.keepDraft(this.options.read());
      this.again = true;
      await this.running;
      return;
    }
    if (!this.dirty) {
      // Nothing typed: whatever the editor holds is not sent (an editor
      // going away must never empty a note).
      return;
    }
    const content = this.options.read();
    if (content === this.saved) {
      this.dirty = false;
      this.options.drafts.delete(this.options.id);
      this.setStatus("saved");
      return;
    }
    this.keepDraft(content);
    const running = this.sendThenAgain(content);
    this.running = running;
    try {
      await running;
    } finally {
      if (this.running === running) {
        this.running = null;
      }
    }
  }

  /** Kept in the browser until the server has it, from the version known. */
  private keepDraft(content: string) {
    if (this.dirty) {
      this.options.drafts.set(this.options.id, {
        content,
        folderId: this.options.folderId,
        version: this.version,
      });
    }
  }

  private async sendThenAgain(content: string) {
    await this.send(content);
    if (this.again) {
      this.again = false;
      await this.flush();
    }
  }

  private async send(content: string) {
    this.sending = content;
    this.setStatus("saving");
    let result: SaveResult;
    try {
      result = await this.options.save({
        content,
        folderId: this.options.folderId,
        id: this.options.id,
        version: this.version,
      });
    } catch {
      this.sending = null;
      this.again = false;
      this.retry = this.retry
        ? Math.min(RETRY_MAX, this.retry * 2)
        : RETRY_FIRST;
      this.setStatus("retrying");
      this.schedule(this.retry);
      return;
    }
    this.sending = null;
    this.retry = 0;
    switch (result.status) {
      case "saved": {
        const created = this.version === 0;
        this.version = result.version;
        this.markSaved(content);
        this.options.onSaved?.({
          created,
          title: result.title,
          updatedAt: result.updatedAt,
          version: result.version,
        });
        return;
      }
      case "conflict":
        if (result.content === content) {
          // The same text, saved by another tab or an earlier attempt.
          this.version = result.version;
          this.markSaved(content);
          return;
        }
        this.theirs = {
          content: result.content,
          updatedAt: result.updatedAt,
          version: result.version,
        };
        this.again = false;
        this.setStatus("conflict");
        this.options.onConflict?.(this.theirs);
        return;
      case "trashed":
        this.again = false;
        this.setStatus("trashed");
        this.options.onTrashed?.();
        return;
      case "missing":
        // Deleted for good elsewhere while it was open here: what is
        // typed creates it again.
        this.version = 0;
        this.again = true;
        return;
    }
  }

  private markSaved(content: string) {
    this.saved = content;
    const draft = this.options.drafts.get(this.options.id);
    if (draft?.content === content) {
      this.options.drafts.delete(this.options.id);
    } else if (draft) {
      // Typed during the save: the draft now follows from this version, or
      // it would come back as a conflict at the next visit.
      this.options.drafts.set(this.options.id, {
        ...draft,
        version: this.version,
      });
    }
    if (this.timer === null && this.options.read() === content) {
      this.dirty = false;
      this.setStatus("saved");
    } else {
      this.setStatus("pending");
    }
  }

  /**
   * The server's version, read again (on coming back to the page). Answers
   * whether the editor should show it: only when it is newer and nothing
   * typed here is waiting. Newer while something is waiting: a conflict.
   */
  receive(theirs: Theirs): "show" | "ignore" {
    if (theirs.version <= this.version || this.stopped) {
      return "ignore";
    }
    if (theirs.content === this.sending || theirs.content === this.saved) {
      // This editor's own save, read back before it answered.
      this.version = theirs.version;
      return "ignore";
    }
    if (this.status === "saved" && this.options.read() === this.saved) {
      this.accept(theirs);
      return "show";
    }
    this.theirs = theirs;
    this.again = false;
    this.setStatus("conflict");
    this.options.onConflict?.(theirs);
    return "ignore";
  }

  /** Takes the server's version: the editor now shows `theirs.content`. */
  accept(theirs: Theirs) {
    this.version = theirs.version;
    this.saved = theirs.content;
    this.theirs = null;
    this.dirty = false;
    this.options.drafts.delete(this.options.id);
    this.setStatus("saved");
  }

  /** Settles a conflict by saving this editor's text over the other one. */
  async keepMine() {
    if (!this.theirs) {
      return;
    }
    this.version = this.theirs.version;
    // The server holds their text: whatever this editor shows is sent, even
    // the text this editor had saved before.
    this.saved = this.theirs.content;
    this.theirs = null;
    this.dirty = true;
    this.setStatus("pending");
    await this.flush();
  }

  /** The trashed note is back: saving starts again, with what waits. */
  restored() {
    this.setStatus(this.dirty ? "pending" : "saved");
    void this.flush();
  }

  /** Stops the timer, when the editor goes away (after a flush). */
  dispose() {
    if (this.timer !== null) {
      this.timers.clear(this.timer);
      this.timer = null;
    }
  }

  /**
   * Stops for good, keeping nothing more, not even in the browser: the
   * device is logging out (components/workspace/logOut.ts), and what is
   * typed or left unsaved from now on is dropped.
   */
  close() {
    this.closed = true;
    this.dispose();
  }
}

// ---------------------------------------------------------------------------
// Drafts left over from an earlier visit

/** The first lines of a copy kept from a conflict, so that it is found. */
export function conflictCopy(content: string, date: Date): string {
  const when = date.toLocaleString("fr-FR", {
    dateStyle: "short",
    timeStyle: "short",
  });
  return `> Copie gardée le ${when} : cette version n'a pas pu remplacer celle d'un autre appareil.\n\n${content}`;
}

/**
 * Sends the drafts no open editor holds: saved when the note has not moved
 * on, kept as a new note (a copy) when it has. A draft that cannot be sent
 * stays for the next visit. Answers the notes created.
 */
export async function flushDrafts(options: {
  drafts: DraftStore;
  newId: () => string;
  now?: () => Date;
  open: (id: string) => boolean;
  save: Save;
  /** Drafts being sent, from here or elsewhere: one sender each. */
  sending?: Set<string>;
}): Promise<{ created: number; saved: number }> {
  const { drafts, newId, open, save } = options;
  const now = options.now ?? (() => new Date());
  const sending = options.sending ?? new Set<string>();
  let created = 0;
  let saved = 0;
  for (const [id, draft] of Object.entries(drafts.all())) {
    if (open(id) || sending.has(id)) {
      continue;
    }
    sending.add(id);
    try {
      const result = await save({ id, ...draft });
      if (
        result.status === "saved" ||
        (result.status === "conflict" && result.content === draft.content)
      ) {
        saved++;
      } else {
        const copy = await save({
          content: conflictCopy(draft.content, now()),
          folderId: draft.folderId,
          id: newId(),
          version: 0,
        });
        if (copy.status !== "saved") {
          continue;
        }
        created++;
      }
      drafts.delete(id);
    } catch {
      // Offline or failing: tried again at the next visit.
    } finally {
      sending.delete(id);
    }
  }
  return { created, saved };
}

/** What localStorage holds is checked like any input. */
function isDraft(value: unknown): value is Draft {
  if (!value || typeof value !== "object") {
    return false;
  }
  const draft = value as Record<string, unknown>;
  return (
    isContent(draft.content) &&
    isIdOrNull(draft.folderId) &&
    isVersion(draft.version)
  );
}

/**
 * Drafts kept in localStorage, under one key. The storage is asked for at
 * each call, so that the store can be made while rendering on the server.
 */
export function browserDrafts(
  storage: () => Storage = () => localStorage,
  key = "drafts",
): DraftStore {
  const read = (): Record<string, Draft> => {
    try {
      const value: unknown = JSON.parse(storage().getItem(key) ?? "{}");
      if (!value || typeof value !== "object") {
        return {};
      }
      // A damaged entry is left out, and goes at the next write.
      return Object.fromEntries(
        Object.entries(value).filter(
          ([id, draft]) => isId(id) && isDraft(draft),
        ),
      );
    } catch {
      return {};
    }
  };
  const write = (all: Record<string, Draft>) => {
    try {
      if (Object.keys(all).length === 0) {
        storage().removeItem(key);
      } else {
        storage().setItem(key, JSON.stringify(all));
      }
    } catch {
      // Full: the server copy still goes out.
    }
  };
  return {
    all: read,
    delete(id) {
      const all = read();
      if (id in all) {
        delete all[id];
        write(all);
      }
    },
    get: (id) => read()[id] ?? null,
    set(id, draft) {
      write({ ...read(), [id]: draft });
    },
  };
}
