import { fileName, titleOf } from "@/lib/notes";

/** Saves the note as a Markdown file, named after its title. */
export function downloadMarkdown(markdown: string) {
  const url = URL.createObjectURL(
    new Blob([`${markdown}\n`], { type: "text/markdown;charset=utf-8" }),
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
    await navigator.clipboard.writeText(markdown);
    return true;
  } catch {
    return false;
  }
}
