// Draws the app's icon: the "n" of notes in ink, run over with ondes.dev's
// highlighter, on a white sheet. Writes public/icon.svg (the browser's
// tab) and the PNGs of the home screens from the same drawing. Run again
// after changing it: bun run generate-icons
import { writeFile } from "node:fs/promises";
import { ImageResponse } from "next/og";
import { createElement as h } from "react";

const INK = "#0a0a0a";
const PAPER = "#ffffff";
const HIGHLIGHT = "#e8ff00";

/**
 * The drawing, on a 512 grid: a stroke of highlighter across the foot of a
 * bold "n", drawn for the icon rather than set in a font.
 */
const DRAWING = [
  `<rect x="96" y="259" width="320" height="108" fill="${HIGHLIGHT}" transform="rotate(-4 256 313)"/>`,
  `<path fill="${INK}" d="M150 355V151h62v32c16-24 42-38 74-38 50 0 76 32 76 84v126h-62V241c0-28-12-42-36-42-28 0-52 20-52 52v104z"/>`,
].join("");

/**
 * The whole icon. A maskable one keeps its drawing inside the middle 80%,
 * which any mask shape leaves visible; the PNGs fill their square (the
 * home screen rounds it), the tab's icon is rounded here.
 */
function icon({ maskable = false, rounded = false } = {}) {
  const drawing = maskable
    ? `<g transform="translate(51.2 51.2) scale(0.8)">${DRAWING}</g>`
    : DRAWING;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><title>Notes</title><rect width="512" height="512"${rounded ? ' rx="96"' : ""} fill="${PAPER}"/>${drawing}</svg>`;
}

await writeFile(
  new URL("../public/icon.svg", import.meta.url),
  `${icon({ rounded: true })}\n`,
);
console.log("public/icon.svg");

const PNGS = [
  { file: "apple-touch-icon.png", maskable: false, size: 180 },
  { file: "icon-192.png", maskable: false, size: 192 },
  { file: "icon-512.png", maskable: false, size: 512 },
  { file: "icon-maskable-512.png", maskable: true, size: 512 },
];

for (const { file, maskable, size } of PNGS) {
  const source = `data:image/svg+xml;base64,${Buffer.from(icon({ maskable })).toString("base64")}`;
  const image = new ImageResponse(
    h("img", { height: size, src: source, width: size }),
    { height: size, width: size },
  );
  await writeFile(
    new URL(`../public/${file}`, import.meta.url),
    Buffer.from(await image.arrayBuffer()),
  );
  console.log(`public/${file}`);
}
