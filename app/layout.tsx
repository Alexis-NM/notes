import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Source_Serif_4 } from "next/font/google";
import { archivo, impactLabel } from "@/app/fonts/fonts";
import { KeyboardFocus } from "@/components/KeyboardFocus";
import { PageSettings } from "@/components/PageSettings";
import { PhoneKeyboard } from "@/components/PhoneKeyboard";
import { ServiceWorker } from "@/components/ServiceWorker";
import { SETTINGS_SCRIPT, THEME_COLORS } from "@/lib/settings";
import "@/styles/globals.scss";

// The interface speaks Archivo, the name is on label tape (app/fonts). The
// note's sans is the system's own (styles/globals.scss); its serif and mono
// load only if chosen.
const serif = Source_Serif_4({
  preload: false,
  subsets: ["latin"],
  variable: "--font-serif",
});
const mono = JetBrains_Mono({
  preload: false,
  subsets: ["latin"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: { default: "Notes", template: "%s · Notes" },
  description:
    "Une page blanche pour écrire vite. Elle accepte le Markdown : collez-le, il s'affiche mis en forme.",
  applicationName: "Notes",
  // Installed from Safari, it opens full screen.
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Notes" },
  formatDetection: { telephone: false },
  icons: {
    apple: "/apple-touch-icon.png",
    icon: [
      { type: "image/svg+xml", url: "/icon.svg" },
      { sizes: "192x192", type: "image/png", url: "/icon-192.png" },
    ],
  },
};

export const viewport: Viewport = {
  // The keyboard of a phone shrinks the page rather than covering the note.
  interactiveWidget: "resizes-content",
  themeColor: [
    { color: THEME_COLORS.light, media: "(prefers-color-scheme: light)" },
    { color: THEME_COLORS.dark, media: "(prefers-color-scheme: dark)" },
  ],
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      className={[
        archivo.variable,
        impactLabel.variable,
        serif.variable,
        mono.variable,
      ].join(" ")}
      lang="fr"
      suppressHydrationWarning
      // Never offered for translation: a translation sends the page's text,
      // note titles included, to an online service.
      translate="no"
    >
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: a constant script, needed before the first paint. */}
        <script dangerouslySetInnerHTML={{ __html: SETTINGS_SCRIPT }} />
      </head>
      <body>
        {children}
        <KeyboardFocus />
        <PhoneKeyboard />
        <PageSettings />
        <ServiceWorker />
      </body>
    </html>
  );
}
