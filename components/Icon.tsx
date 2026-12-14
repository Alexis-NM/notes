import type { ComponentProps } from "react";

// The few icons of the site, drawn for it on a 24 grid with one stroke:
// inline, sized by the font size, colored by the text color.
const PATHS = {
  chevron: "M9.5 6.5 15 12l-5.5 5.5",
  compose:
    "M12.5 4.5h-6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-6M17.6 3.9a1.6 1.6 0 0 1 2.5 2.5L12 14.5l-3.3.8.8-3.3z",
  copy: "M8.5 8.5h11v11h-11zM15.5 8.5v-4h-11v11h4",
  download: "M12 4.5v10M7.5 10.5 12 15l4.5-4.5M5 19.5h14",
  external:
    "M13.5 4.5h6v6M19.5 4.5 11 13M17 13.5v5a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h5",
  folder:
    "M3.5 7.5a2 2 0 0 1 2-2h3.8l2 2h7.2a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z",
  folderMove:
    "M3.5 7.5a2 2 0 0 1 2-2h3.8l2 2h7.2a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2zM9 13.5h6M13 11.5l2 2-2 2",
  folderPlus:
    "M3.5 7.5a2 2 0 0 1 2-2h3.8l2 2h7.2a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2zM12 10.5v6M9 13.5h6",
  logout:
    "M14 4.5h4a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5h-4M10 16l4-4-4-4M14 12H4.5",
  menu: "M4.5 7h15M4.5 12h15M4.5 17h15",
  more: "M6 12h.01M12 12h.01M18 12h.01",
  pencil: "M14.5 5.5l4 4L8.5 19.5h-4v-4zM12.5 7.5l4 4",
  search: "M10.5 4.5a6 6 0 1 1 0 12 6 6 0 0 1 0-12zM15 15l4.5 4.5",
  settings: "M5 7.5h6M15 7.5h4M5 16.5h2M11 16.5h8M13 5.5v4M9 14.5v4",
  shield:
    "M12 3.5l7 2.8v5.4c0 4.1-2.9 7.6-7 8.8-4.1-1.2-7-4.7-7-8.8V6.3zM9 12l2.2 2.2L15.5 10",
  smile:
    "M12 4.5a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15zM9.5 9.75v1M14.5 9.75v1M8.75 14a3.75 3.75 0 0 0 6.5 0",
  sidebar:
    "M5 5h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM9.5 5v14",
  trash: "M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10 10.5v6M14 10.5v6",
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
      strokeWidth={name === "more" ? 2.75 : 1.5}
      viewBox="0 0 24 24"
      width="1em"
      {...props}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
