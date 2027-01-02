// What an iPhone does, and no browser driven from a script: its keyboard over
// the page, its keys, its zoom. Measured on a real one, which stays the judge:
// what is to be tried there by hand is in README.md ("Sur un vrai iPhone").

/**
 * What the keyboard takes of a screen, over its keys the bar of words and
 * the one of Safari ("OK") included.
 */
export const keyboardOf = (height: number, width: number) => {
  if (Math.min(height, width) > 700) {
    return height > width ? 390 : 470;
  }
  return height < width ? 236 : height > 700 ? 381 : 304;
};

/** In the page, before anything of it runs: what an iPhone does of it. */
export function asOnAPhone() {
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
      const field = document.activeElement?.closest("input, textarea");
      const node = field ?? getSelection()?.focusNode;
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
  // It zooms in on a field whose letters are under 16px, and stays so.
  window.addEventListener("focusin", ({ target }) => {
    const field = target as HTMLElement;
    const { fontSize } = getComputedStyle(field);
    if (
      field.matches('input, textarea, [contenteditable="true"]') &&
      Number.parseFloat(fontSize) < 16
    ) {
      const name = field.getAttribute("aria-label") ?? field.tagName;
      console.error(`Safari zooms in on "${name}", in ${fontSize}.`);
    }
  });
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
export function pressReturn(shift: boolean) {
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
