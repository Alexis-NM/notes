import type { ComponentProps } from "react";

// The few icons of the site, drawn for it on a 24 grid with one stroke:
// inline, sized by the font size, colored by the text color.
const PATHS = {
  arrowDown: "M12 5v14M6 13l6 6 6-6",
  arrowLeft: "M19 12H5M11 6l-6 6 6 6",
  arrowRight: "M5 12h14M13 6l6 6-6 6",
  arrowUp: "M12 19V5M6 11l6-6 6 6",
  bulletList: "M10 7h9.5M10 12h9.5M10 17h9.5M5 7h.5M5 12h.5M5 17h.5",
  chevron: "M9.5 6.5 15 12l-5.5 5.5",
  code: "M9 8l-4 4 4 4M15 8l4 4-4 4",
  columns: "M4.5 5.5h6v13h-6zM13.5 5.5h6v13h-6z",
  columns3: "M4.5 5.5h3.5v13H4.5zM10.25 5.5h3.5v13h-3.5zM16 5.5h3.5v13H16z",
  compose:
    "M12.5 4.5h-6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-6M17.6 3.9a1.6 1.6 0 0 1 2.5 2.5L12 14.5l-3.3.8.8-3.3z",
  copy: "M8.5 8.5h11v11h-11zM15.5 8.5v-4h-11v11h4",
  download: "M12 4.5v10M7.5 10.5 12 15l4.5-4.5M5 19.5h14",
  external:
    "M13.5 4.5h6v6M19.5 4.5 11 13M17 13.5v5a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h5",
  link: "M10.5 13.5a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-1 1M13.5 10.5a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l1-1",
  folder:
    "M3.5 7.5a2 2 0 0 1 2-2h3.8l2 2h7.2a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z",
  folderMove:
    "M3.5 7.5a2 2 0 0 1 2-2h3.8l2 2h7.2a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2zM9 13.5h6M13 11.5l2 2-2 2",
  folderPlus:
    "M3.5 7.5a2 2 0 0 1 2-2h3.8l2 2h7.2a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2zM12 10.5v6M9 13.5h6",
  grip: "M9.5 6.5h.01M14.5 6.5h.01M9.5 12h.01M14.5 12h.01M9.5 17.5h.01M14.5 17.5h.01",
  logout:
    "M14 4.5h4a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5h-4M10 16l4-4-4-4M14 12H4.5",
  menu: "M4.5 7h15M4.5 12h15M4.5 17h15",
  more: "M6 12h.01M12 12h.01M18 12h.01",
  noteInside:
    "M5.5 4.5v7a3 3 0 0 0 3 3h2M8.5 12l2.5 2.5L8.5 17M14 9.5h5.5v10H14z",
  noteLink: "M5 12h12M12 6.5l5.5 5.5-5.5 5.5",
  numberList:
    "M10 7h9.5M10 12h9.5M10 17h9.5M4.5 5.5l1.25-.75V9M4.25 14.25a1.25 1.25 0 1 1 2.1.9l-2.1 2.6h2.5",
  quote: "M5.5 5.5v13M10 8h8.5M10 12h8.5M10 16h5.5",
  page: "M6 4.5h8l4 4v11H6zM14 4.5v4h4M9 12.5h6M9 16h6",
  plus: "M12 5.5v13M5.5 12h13",
  redo: "M15 5l4.5 4.5L15 14M19.5 9.5H10a5 5 0 0 0 0 10h3.5",
  rule: "M4.5 12h15",
  pencil: "M14.5 5.5l4 4L8.5 19.5h-4v-4zM12.5 7.5l4 4",
  search: "M10.5 4.5a6 6 0 1 1 0 12 6 6 0 0 1 0-12zM15 15l4.5 4.5",
  settings: "M5 7.5h6M15 7.5h4M5 16.5h2M11 16.5h8M13 5.5v4M9 14.5v4",
  shield:
    "M12 3.5l7 2.8v5.4c0 4.1-2.9 7.6-7 8.8-4.1-1.2-7-4.7-7-8.8V6.3zM9 12l2.2 2.2L15.5 10",
  table: "M4.5 5.5h15v13h-15zM4.5 10h15M12 10v8.5",
  taskList:
    "M4.5 5.5h4v4h-4zM4.5 14.5h4v4h-4zM5.5 16.75l1 1 1.5-2M11.5 7.5h8M11.5 16.5h8",
  text: "M6 7V5.5h12V7M12 5.5v13M9.5 18.5h5",
  smile:
    "M12 4.5a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15zM9.5 9.75v1M14.5 9.75v1M8.75 14a3.75 3.75 0 0 0 6.5 0",
  sidebar:
    "M5 5h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM9.5 5v14",
  trash: "M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10 10.5v6M14 10.5v6",
  undo: "M9 5 4.5 9.5 9 14M4.5 9.5H14a5 5 0 0 1 0 10h-3.5",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  ...props
}: { name: IconName } & ComponentProps<"svg">) {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="1em"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={name === "more" || name === "grip" ? 2.75 : 1.5}
      viewBox="0 0 24 24"
      width="1em"
      {...props}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
