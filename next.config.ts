import type { NextConfig } from "next";

// Without nonces, which need every page rendered at request time: the public
// page stays static. What it closes: loading or calling anything outside the
// site (no remote image either: a note's images hosted elsewhere are not
// loaded, see components/editor/nodeViews.ts), sending a form elsewhere, and
// showing the site in a frame.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  // React's development build needs eval.
  `script-src 'self' 'unsafe-inline'${
    process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""
  }`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "media-src 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/** On every response. */
const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
  // HTTPS only, for two years, here and below (Vercel serves HTTPS anyway).
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains",
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  // The notes' addresses stay out of the requests made from them.
  { key: "Referrer-Policy", value: "same-origin" },
  {
    key: "Permissions-Policy",
    value:
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
  },
  // Another site's window keeps no hold on this one, and cannot load its
  // responses into its own pages.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
];

/**
 * On the private pages and the API: never kept by the browser (on disk, or
 * in its back-forward cache) nor by anything on the way, never indexed.
 */
const PRIVATE_HEADERS = [
  { key: "Cache-Control", value: "private, no-store, max-age=0" },
  { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  // In development, away from the trash, at the foot of the sidebar.
  devIndicators: { position: "bottom-right" },
  partialPrefetching: true,
  poweredByHeader: false,
  // Nothing to transform, and the Hobby plan counts transformations.
  images: { unoptimized: true },
  // Lets every SCSS module load the tokens and mixins with `@use "styles"`.
  sassOptions: { loadPaths: [import.meta.dirname] },
  // In development, the terminal would print each Server Action's
  // arguments: the notes being saved. Never.
  logging: { serverFunctions: false },
  experimental: {
    // A note saved whole: up to 500,000 characters (lib/notes.ts).
    serverActions: { bodySizeLimit: "2mb" },
    // Offline, navigations and saves wait for the network instead of failing
    // (see components/workspace/NoteEditor.tsx's status).
    useOffline: true,
  },
  headers: async () => [
    { source: "/(.*)", headers: SECURITY_HEADERS },
    { source: "/notes", headers: PRIVATE_HEADERS },
    { source: "/notes/:path*", headers: PRIVATE_HEADERS },
    { source: "/login", headers: PRIVATE_HEADERS },
    { source: "/api/:path*", headers: PRIVATE_HEADERS },
    {
      // Always the latest service worker.
      source: "/sw.js",
      headers: [
        { key: "Cache-Control", value: "no-cache" },
        { key: "Content-Type", value: "application/javascript; charset=utf-8" },
      ],
    },
  ],
};

export default nextConfig;
