// Draws the app's icon: a sheet of paper on ink, one of its lines run over
// with ondes.dev's highlighter. public/icon.svg is the same drawing, for the
// browser's tab. Run again after changing it: bun run generate-icons
import { writeFile } from "node:fs/promises";
import { ImageResponse } from "next/og";
import { createElement as h } from "react";

const INK = "#0a0a0a";
const PAPER = "#ffffff";
const HIGHLIGHT = "#e8ff00";

/** The lines of the sheet, as widths on a 512 grid. */
const LINES = [152, 120, 136, 88];

function drawing(size: number, maskable: boolean) {
  // A maskable icon keeps its drawing inside the middle 80%, which any
  // mask shape leaves visible.
  const unit = (size / 512) * (maskable ? 0.8 : 1);
  const u = (value: number) => value * unit;
  return h(
    "div",
    {
      style: {
        alignItems: "center",
        background: INK,
        display: "flex",
        height: "100%",
        justifyContent: "center",
        width: "100%",
      },
    },
    h(
      "div",
      {
        style: {
          background: PAPER,
          borderRadius: u(10),
          display: "flex",
          flexDirection: "column",
          gap: u(30),
          height: u(296),
          padding: `${u(52)}px ${u(40)}px`,
          position: "relative",
          width: u(232),
        },
      },
      h("div", {
        style: {
          background: HIGHLIGHT,
          height: u(44),
          left: u(28),
          position: "absolute",
          top: u(93),
          transform: "rotate(-2deg)",
          width: u(176),
        },
      }),
      ...LINES.map((width) =>
        h("div", {
          key: width,
          style: {
            background: INK,
            borderRadius: u(3),
            height: u(22),
            width: u(width),
          },
        }),
      ),
    ),
  );
}

const ICONS = [
  { file: "apple-touch-icon.png", maskable: false, size: 180 },
  { file: "icon-192.png", maskable: false, size: 192 },
  { file: "icon-512.png", maskable: false, size: 512 },
  { file: "icon-maskable-512.png", maskable: true, size: 512 },
];

for (const { file, maskable, size } of ICONS) {
  const image = new ImageResponse(drawing(size, maskable), {
    height: size,
    width: size,
  });
  await writeFile(
    new URL(`../public/${file}`, import.meta.url),
    Buffer.from(await image.arrayBuffer()),
  );
  console.log(`public/${file}`);
}
