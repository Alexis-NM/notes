import { trimMarkdown } from "@/lib/markdown/serializer";
import { fileName, titleOf } from "@/lib/notes";

/** Saves the note as a Markdown file, named after its title. */
export function downloadMarkdown(markdown: string) {
  const url = URL.createObjectURL(
    new Blob([`${trimMarkdown(markdown)}\n`], {
      type: "text/markdown;charset=utf-8",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName(titleOf(markdown));
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Puts the note's Markdown on the clipboard: whether the browser let it. */
export async function copyMarkdown(markdown: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(trimMarkdown(markdown));
    return true;
  } catch {
    return false;
  }
}

/** How long the browser has to open its print sheet. */
const PRINT_WAIT = 1000;

/**
 * Opens the browser's print sheet, where the note is saved as a PDF (its
 * pages are laid out in styles/globals.scss, @page): whether it opened. Installed on
 * an iPhone, the app asks in vain on some versions of iOS.
 */
export function printNote(): Promise<boolean> {
  return new Promise((resolve) => {
    let opened = false;
    const onOpen = () => {
      opened = true;
    };
    window.addEventListener("beforeprint", onOpen, { once: true });
    window.print();
    setTimeout(() => {
      window.removeEventListener("beforeprint", onOpen);
      resolve(opened);
    }, PRINT_WAIT);
  });
}
