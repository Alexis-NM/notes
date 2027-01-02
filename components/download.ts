import { trimMarkdown } from "@/lib/markdown/serializer";
import { fileName, titleOf } from "@/lib/notes";

/** Gives a file to keep, under that name. */
export function download(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Saves the note as a Markdown file, named after its title. */
export function downloadMarkdown(markdown: string) {
  download(
    new Blob([`${trimMarkdown(markdown)}\n`], {
      type: "text/markdown;charset=utf-8",
    }),
    fileName(titleOf(markdown)),
  );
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

/**
 * Makes the note a PDF: whether it could. What makes it is not loaded
 * before (components/pdf.ts), but for the menu it is asked from
 * (`readyPdf`): a phone shares only what follows a tap closely.
 */
export async function exportPdf(
  markdown: string,
  titleOfNote?: (id: string) => string | null | undefined,
): Promise<boolean> {
  try {
    const pdf = await import("./pdf");
    await pdf.exportPdf(markdown, titleOfNote);
    return true;
  } catch {
    return false;
  }
}

/** To call as its menu opens. */
export const readyPdf = (open: boolean) => {
  if (open) {
    import("./pdf").catch(() => {});
  }
};
