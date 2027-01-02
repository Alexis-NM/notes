import {
  test as base,
  expect,
  type Locator,
  type Page,
} from "@playwright/test";
import { asOnAPhone, keyboardOf, pressReturn } from "./iphone";
import { HTTPS } from "./places";

// The app as the tests use it: a note open, its text, its keys, what was
// saved of it. Whatever a test is about, an error the browser tells of fails
// it, and so does something of the notes let out of them (App.errors).

/** The keys a test names by a sign; anything else is typed as it is. */
const KEYS: Record<string, string> = {
  "←": "Shift+Tab",
  "↑": "ArrowUp",
  "→": "Tab",
  "↓": "ArrowDown",
  "⇠": "ArrowLeft",
  "⇢": "ArrowRight",
  "⌫": "Backspace",
  "⎋": "Escape",
  "⏎": "Enter",
  "⇧⏎": "Shift+Enter",
};

const ID = /^[\da-f-]{36}$/;
/**
 * What may be asked for in an address, which histories and logs keep: the
 * place of a note, never a word of it.
 */
const ASKED: Record<string, RegExp> = {
  _rsc: /^[\w-]*$/,
  folder: ID,
  in: ID,
  next: /^\/notes(\/[\w-]+)?$/,
};

export class App {
  /** The note as the server last said it has it. */
  saved: string | null = null;
  readonly errors: string[] = [];
  /** Those a test brings about; and a word that an older Safari ignores. */
  readonly expected = [/interactive-widget/];
  /** What was asked for and did not come: no error, if the page was left. */
  cut: string[] = [];

  constructor(
    readonly page: Page,
    /** A touch screen: a finger, and a keyboard over the page. */
    readonly touch: boolean,
  ) {
    const tell = (error: string) => {
      if (/Load failed|Failed to fetch|^\[object Event\]$/.test(error)) {
        this.cut.push(error);
      } else if (!this.expected.some((known) => known.test(error))) {
        this.errors.push(error);
      }
    };
    page.on("domcontentloaded", () => {
      this.cut = [];
    });
    page.on("pageerror", (error) => tell(error.stack || error.message));
    page.on("console", (message) => {
      if (message.type() === "error") {
        tell(message.text());
      }
    });
    page.on("request", (request) => {
      const { origin, protocol, searchParams } = new URL(request.url());
      if (protocol === "https:" && origin !== HTTPS) {
        tell(`Asked of another site: ${origin}`);
      }
      for (const [name, value] of searchParams) {
        if (!ASKED[name]?.test(value)) {
          tell(`In an address: ${name}=${value}`);
        }
      }
    });
    page.on("requestfinished", async (request) => {
      if (request.method() !== "POST" || !request.headers()["next-action"]) {
        return;
      }
      const content = /"content":("(?:[^"\\]|\\.)*")/.exec(
        request.postData() ?? "",
      );
      // Sent is not saved: the server may have another version.
      const answer =
        content &&
        (await request
          .response()
          .then((response) => response?.text())
          .catch(() => null));
      if (answer?.includes('"status":"saved"')) {
        this.saved = JSON.parse(content?.[1] ?? "null");
      }
    });
  }

  /** The text of the page open: one left behind is only hidden. */
  get text(): Locator {
    return this.page.locator(".ProseMirror:visible");
  }

  /** A new note, holding that. Its address. */
  async open(markdown = "", query = ""): Promise<string> {
    const path = `/notes/${crypto.randomUUID()}`;
    await this.page.goto(`${path}${query}`);
    await expect(this.text).toBeEditable();
    if (markdown) {
      await this.paste(markdown);
    }
    return path;
  }

  /** Pastes a text where the cursor is, as Markdown. */
  async paste(text: string, type = "text/plain") {
    await this.text.evaluate(
      (editor, [text, type]) => {
        const clipboardData = new DataTransfer();
        clipboardData.setData(type, text);
        (editor as HTMLElement).focus();
        editor.dispatchEvent(
          new ClipboardEvent("paste", {
            bubbles: true,
            cancelable: true,
            clipboardData,
          }),
        );
      },
      [text, type],
    );
  }

  /** A finger, or a click. */
  press(target: Locator) {
    return this.touch ? target.tap() : target.click();
  }

  /** Puts the cursor at the end of what holds that text, or of the note. */
  async write(at?: string | RegExp) {
    const line = at
      ? this.text.locator("p, h1, h2, h3, li, td, th, pre", { hasText: at })
      : this.text;
    await this.press(line.last());
    await expect(this.text).toBeFocused();
    // Just after it takes the focus, the editor puts back at its place a
    // cursor sent to the start of the note, as some browsers do.
    await this.page.waitForTimeout(250);
    if (at) {
      await line.last().evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        range.collapse(false);
        getSelection()?.removeAllRanges();
        getSelection()?.addRange(range);
      });
    }
  }

  /** Puts the cursor before or after some words, or selects them. */
  async select(words: string, side: "after" | "all" | "before" = "all") {
    await this.text.evaluate(
      (text, [words, side]) => {
        const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const at = walker.currentNode.textContent?.indexOf(words) ?? -1;
          if (at >= 0) {
            const [start, end] = [at, at + words.length];
            (text as HTMLElement).focus();
            getSelection()?.setBaseAndExtent(
              walker.currentNode,
              side === "after" ? end : start,
              walker.currentNode,
              side === "before" ? start : end,
            );
            return;
          }
        }
        throw new Error(`"${words}" is not in the note.`);
      },
      [words, side],
    );
    // The editor reads the selection once the browser has told of it.
    await this.page.waitForTimeout(30);
  }

  /** Types, letter by letter; the signs of KEYS press a key. */
  async type(...keys: string[]) {
    const { keyboard } = this.page;
    for (const key of keys) {
      if (this.touch && /^⇧?⏎$/.test(key)) {
        await this.page.evaluate(pressReturn, key !== "⏎");
      } else if (KEYS[key]) {
        await keyboard.press(KEYS[key]);
      } else if (/^⌘/.test(key)) {
        const keys = key.slice(1).replace("⇧", "Shift+");
        await keyboard.press(`ControlOrMeta+${keys}`);
      } else {
        for (const letter of key) {
          // A phone puts letters in; it does not tell its keys.
          await (this.touch
            ? keyboard.insertText(letter)
            : keyboard.type(letter));
        }
      }
    }
  }

  /**
   * On a phone, its keyboard comes up, or goes; `short` of that much, its bars
   * not being there. Where the page is at once, slid by Safari.
   */
  async keyboard(up = true, short = 0): Promise<number> {
    if (!this.touch) {
      return 0;
    }
    const { height = 0, width = 0 } = this.page.viewportSize() ?? {};
    const at = await this.page.evaluate(
      (taken) => {
        window.dispatchEvent(new CustomEvent("keyboard", { detail: taken }));
        return scrollY;
      },
      up ? keyboardOf(height, width) - short : 0,
    );
    // The app then looks whether the line being written is in sight (caret.ts).
    await this.page.waitForTimeout(700);
    return at;
  }

  menu(label: string): Locator {
    return this.page.getByRole("button", { exact: true, name: label });
  }

  /** The sidebar, opened where it is a drawer. */
  async sidebar(): Promise<Locator> {
    const sidebar = this.page.getByRole("complementary");
    if (!(await sidebar.isVisible())) {
      await this.press(this.menu("Afficher ou masquer les notes"));
      await expect(sidebar).toBeVisible();
    }
    return sidebar;
  }

  /** Away for long enough, then back (RefreshOnReturn.tsx). */
  async comeBack() {
    await this.page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await this.page.waitForTimeout(2100);
    await this.page.evaluate(() => window.dispatchEvent(new Event("focus")));
  }

  /** Opens a menu, then does what one of its lines says. */
  async choose(label: string, line: string) {
    await this.press(this.menu(label));
    await this.press(
      this.page.getByRole("menuitem", { exact: true, name: line }),
    );
  }

  /** The note is saved, as that. */
  async expectSaved(markdown: string) {
    await expect.poll(() => this.saved).toBe(markdown);
  }

  /** The note at this address, read again until the server has that. */
  async expectThere(path: string, words: string) {
    await expect(async () => {
      await this.page.goto(path);
      await expect(this.text).toContainText(words, { timeout: 1500 });
    }).toPass();
  }

  /** What the cloud of the bar says of the note, in these very words. */
  async expectState(words: string | RegExp) {
    await expect(
      this.page.getByRole("img", { exact: true, name: words }),
    ).toBeVisible();
  }

  /** What one types stays in sight, out from under a list. */
  async expectClearOfCursor(target: Locator) {
    await expect
      .poll(() =>
        target.evaluate((element) => {
          // A copy: the range itself moves the cursor.
          const range = getSelection()?.getRangeAt(0).cloneRange();
          let cursor = range?.getBoundingClientRect();
          const letter =
            range?.startContainer.childNodes[range.startOffset - 1];
          if (range && !cursor?.height && letter) {
            // Safari says nothing of a cursor after the only letter of a line.
            range.selectNode(letter);
            cursor = range.getBoundingClientRect();
          }
          if (!cursor?.height) {
            return "no cursor";
          }
          const box = element.getBoundingClientRect();
          const clear =
            box.bottom <= cursor.top + 1 ||
            box.top >= cursor.bottom - 1 ||
            box.right <= cursor.left ||
            box.left >= cursor.right;
          return clear ? "clear" : "over the cursor";
        }),
      )
      .toBe("clear");
  }

  /**
   * Whole in what can be seen: of the page, and of what the keyboard leaves
   * of it, with nothing over it. And the page does not scroll sideways.
   */
  async expectInSight(target: Locator) {
    await expect(target).toBeVisible();
    await expect
      .poll(() =>
        target.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const shown = window.visualViewport?.height ?? window.innerHeight;
          const wide = document.documentElement;
          const out = {
            above: -box.top,
            below: box.bottom - shown,
            left: -box.left,
            right: box.right - wide.clientWidth,
            sideways: wide.scrollWidth - wide.clientWidth,
          };
          const sides = Object.entries(out)
            .filter(([, by]) => by > 1)
            .map(([side, by]) => `${side}: ${Math.round(by)}px`);
          // Nor under something else: looked for near its corners.
          const covered = [
            [box.left + 4, box.top + 4],
            [box.right - 4, box.top + 4],
            [box.left + 4, box.bottom - 4],
            [box.right - 4, box.bottom - 4],
          ].filter(([x, y]) => {
            const there = document.elementFromPoint(x, y);
            return !(element.contains(there) || there?.contains(element));
          });
          return covered.length > 0 ? [...sides, "covered"] : sides;
        }),
      )
      .toEqual([]);
  }
}

/** A page of the app, and at the end of the test, all it had to say. */
async function tried(
  page: Page,
  hasTouch: boolean,
  use: (app: App) => Promise<void>,
) {
  if (hasTouch) {
    await page.addInitScript(asOnAPhone);
  }
  const app = new App(page, hasTouch);
  await use(app);
  expect([...app.errors, ...(page.isClosed() ? [] : app.cut)]).toEqual([]);
  if (!page.isClosed() && /\/notes\/[\da-f-]{36}/.test(page.url())) {
    // Nor anything of the note in the title, kept by the history.
    expect(await page.title()).toBe("Notes");
  }
}

export const test = base.extend<{
  app: App;
  /** The same notes, open on another device. */
  other: App;
}>({
  app: ({ hasTouch, page }, use) => tried(page, hasTouch, use),
  other: async ({ browser, hasTouch }, use) => {
    const context = await browser.newContext();
    await tried(await context.newPage(), hasTouch, use);
    await context.close();
  },
});

export { expect };
