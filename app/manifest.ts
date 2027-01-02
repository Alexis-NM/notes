import type { MetadataRoute } from "next";
import { THEME_COLORS } from "@/lib/bars";

/**
 * Installable: on an iPhone from Safari (Share, then "Add to Home Screen"), on
 * a Mac from Safari (File, then "Add to Dock") or a Chromium browser
 * (Install). It opens on a new note when logged in (proxy.ts), on the
 * public page otherwise.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Notes",
    short_name: "Notes",
    description: "Une page blanche pour écrire vite, qui accepte le Markdown.",
    lang: "fr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: THEME_COLORS.light,
    // No theme_color: an iPhone keeps it from the installation, and goes back
    // to it, white over a page at night (lib/bars.ts says it instead).
    // Right-click on the installed app's icon, on a computer.
    shortcuts: [
      { name: "Nouvelle note", url: "/notes" },
      { name: "Corbeille", url: "/notes/trash" },
    ],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
