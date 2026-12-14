import localFont from "next/font/local";

// The faces of ondes.dev, served by the site itself (LICENCES.txt). The note
// keeps its own: the system's, or the serif or the mono of the settings.

// The interface: Archivo, variable in weight.
export const archivo = localFont({
  src: "./archivo-latin.woff2",
  variable: "--font-archivo",
  weight: "100 900",
});

// The label tape, for the name of the tool only, always in capitals: the
// licence allows subsetting for the web, not converting, so it stays a TTF
// with its copyright, cut down to the capitals.
export const impactLabel = localFont({
  adjustFontFallback: false,
  display: "block",
  src: "./impact-label-capitals.ttf",
  variable: "--font-impact-label",
  weight: "400",
});

// The marker: the headings and hints of the private space, loaded there
// only (app/notes/layout.tsx).
export const permanentMarker = localFont({
  adjustFontFallback: false,
  src: "./permanent-marker-latin.woff2",
  variable: "--font-permanent-marker",
  weight: "400",
});
