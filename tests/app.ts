import {
  test as base,
  expect,
  type Locator,
  type Page,
} from "@playwright/test";

// The app as the tests use it: a note open, its text, its keys, what was
// saved of it; and on a phone, its keyboard, which no browser driven from a
// script opens.

/**
 * What the keyboard takes of a screen, over its keys the bar of words and
 * the one of Safari ("OK") included.
 */
const keyboardOf = (height: number, width: number) => {
  if (Math.min(height, width) > 700) {
    return height > width ? 390 : 470;
  }
  return height < width ? 236 : height > 700 ? 381 : 304;
};

/** In the page, before anything of it runs: what an iPhone does of it. */
function asOnAPhone() {
  const seen = window.visualViewport;
  const height = Object.getOwnPropertyDescriptor(
    VisualViewport.prototype,
    "height",
  )?.get;
  if (!(seen && height)) {
    return;
  }
  // The keyboard covers the page, which is told by what it leaves of it.
  let keyboard = 0;
  Object.defineProperty(seen, "height", {
    configurable: true,
    get: () => height.call(seen) - keyboard,
  });
  // To show the line being written, Safari slides the page under its window,
  // what is fixed there with it; and it counts boxes from the top of what
  // shows, not of the window (WebKit bug 306779).
  let slid = 0;
  let last = 0;
  Object.defineProperty(seen, "offsetTop", {
    configurable: true,
    get: () => slid,
  });
  const slide = (to: number) => {
    slid = Math.max(0, Math.min(to, keyboard));
    last = window.scrollY;
    document.documentElement.style.setProperty("--slid", `${-slid}px`);
  };
  let stopped: ReturnType<typeof setTimeout>;
  window.addEventListener("scroll", () => {
    if (keyboard > 0) {
      slide(slid + window.scrollY - last);
      // Told once it has stopped (WebKit bug 218465).
      clearTimeout(stopped);
      stopped = setTimeout(() => seen.dispatchEvent(new Event("scroll")), 100);
    }
  });
  window.addEventListener("keyboard", (event) => {
    const before = keyboard;
    keyboard = (event as CustomEvent<number>).detail;
    document.body.style.paddingBottom = `${keyboard}px`;
    if (keyboard === 0) {
      slide(0);
    } else if (before === 0) {
      last = window.scrollY;
      const node = getSelection()?.focusNode;
      const line = node instanceof Element ? node : node?.parentElement;
      const bottom = line?.getBoundingClientRect().bottom ?? 0;
      const hidden = Math.min(bottom, height.call(seen)) + 7 - seen.height;
      if (hidden > 0) {
        window.scrollBy(0, hidden);
        slide(hidden);
      }
    }
    seen.dispatchEvent(new Event("resize"));
  });
  // It has no mouse: none of the moves a computer makes up after a scroll.
  for (const move of ["pointermove", "pointerover", "mousemove", "mouseover"]) {
    window.addEventListener(
      move,
      (event) => {
        if (!(event instanceof PointerEvent && event.pointerType === "touch")) {
          event.stopImmediatePropagation();
        }
      },
      true,
    );
  }
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    /* The scroll bars of a computer, over what is at the edge, take its taps. */
    ::-webkit-scrollbar { display: none }
    [data-mark], [popover], dialog, aside, [role="status"] {
      translate: 0 var(--slid, 0px);
    }
    header { top: var(--slid, 0px) !important }
  `);
  document.adoptedStyleSheets = [sheet];
}

/**
 * The Return key of an iPhone: the key is told, then Safari splits the line
 * by itself, unless it is stopped (components/editor/safari.ts).
 */
function pressReturn(shift: boolean) {
  const key = (type: string) => {
    const event = new KeyboardEvent(type, {
      bubbles: true,
      cancelable: true,
      code: "Enter",
      key: "Enter",
      shiftKey: shift,
    });
    Object.defineProperty(event, "keyCode", { get: () => 13 });
    return document.activeElement?.dispatchEvent(event);
  };
  if (key("keydown")) {
    document.execCommand(shift ? "insertLineBreak" : "insertParagraph");
  }
  key("keyup");
}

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

export class App {
  /** The note as the server last had it. */
  saved: string | null = null;
  readonly errors: string[] = [];

  constructor(
    readonly page: Page,
    /** A touch screen: a finger, and a keyboard over the page. */
    readonly touch: boolean,
  ) {
    // A request cut off because its page is left, or offline, is no error;
    // nor is a word of the viewport that an older Safari does not know.
    const cut =
      /Load failed|Failed to fetch|Failed to load resource: net::|^\[object Event\]$|interactive-widget/;
    const tell = (error: string) => {
      if (!cut.test(error)) {
        this.errors.push(error);
      }
    };
    page.on("pageerror", (error) => tell(error.stack || error.message));
    page.on("console", (message) => {
      if (message.type() === "error") {
        tell(message.text());
      }
    });
    page.on("requestfinished", (request) => {
      if (request.method() !== "POST" || !request.headers()["next-action"]) {
        return;
      }
      const content = /"content":("(?:[^"\\]|\\.)*")/.exec(
        request.postData() ?? "",
      );
      if (content) {
        this.saved = JSON.parse(content[1]);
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

  /** On a phone, its keyboard comes up, or goes; taller by `more`. */
  async keyboard(up = true, more = 0) {
    if (this.touch) {
      const { height = 0, width = 0 } = this.page.viewportSize() ?? {};
      await this.page.evaluate(
        (taken) =>
          window.dispatchEvent(new CustomEvent("keyboard", { detail: taken })),
        up ? keyboardOf(height, width) + more : 0,
      );
      // The line being written comes back in sight (caret.ts), in one slide.
      await this.page.waitForTimeout(700);
    }
  }

  menu(label: string): Locator {
    return this.page.getByRole("button", { exact: true, name: label });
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

  /** What one types stays in sight, out from under a list. */
  async expectClearOfCursor(target: Locator) {
    await expect
      .poll(() =>
        target.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const cursor = getSelection()?.getRangeAt(0).getBoundingClientRect();
          return (
            !cursor ||
            box.bottom <= cursor.top + 1 ||
            box.top >= cursor.bottom - 1 ||
            box.right <= cursor.left ||
            box.left >= cursor.right
          );
        }),
      )
      .toBe(true);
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

export const test = base.extend<{ app: App }>({
  app: async ({ hasTouch, page }, use) => {
    if (hasTouch) {
      await page.addInitScript(asOnAPhone);
    }
    const app = new App(page, hasTouch);
    await use(app);
    expect(app.errors).toEqual([]);
  },
});

export { expect };
