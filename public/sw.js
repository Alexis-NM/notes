// The service worker of notes.ondes.dev (registered by
// components/ServiceWorker.tsx). Without network, the installed app opens the
// public page, which keeps its note in the browser: what is written there is
// offered to the private notes once back online (ScratchImport). The private
// pages are never kept here: they only come from the server.

const STATIC = "static";
const PAGES = "pages";
const OFFLINE_PAGE = "/";
/** The kept copy of the public page is fetched again after this long. */
const STALE_AFTER = 6 * 60 * 60 * 1000;
/** The files kept, at most: the oldest go first. */
const STATIC_MAX = 300;

self.addEventListener("install", (event) => {
  event.waitUntil(keepOfflinePage());
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key !== STATIC && key !== PAGES) {
          await caches.delete(key);
        }
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) {
    return;
  }
  // Files named after their content never change: the kept copy is right.
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (request.mode === "navigate") {
    event.respondWith(navigate(event, url));
  }
});

async function cacheFirst(request) {
  const cache = await caches.open(STATIC);
  const kept = await cache.match(request);
  if (kept) {
    return kept;
  }
  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone());
    await trim(cache);
  }
  return response;
}

async function trim(cache) {
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - STATIC_MAX))) {
    await cache.delete(key);
  }
}

/** A page: from the network; without it, the public page kept. */
async function navigate(event, url) {
  try {
    const response = await fetch(event.request);
    event.waitUntil(refreshOfflinePage());
    return response;
  } catch (error) {
    const kept = await (await caches.open(PAGES)).match(OFFLINE_PAGE);
    if (!kept) {
      throw error;
    }
    // Another address shows the public page under its own: it is sent
    // there, so that the address and the page agree.
    return url.pathname === OFFLINE_PAGE
      ? kept
      : Response.redirect(OFFLINE_PAGE, 302);
  }
}

/**
 * Keeps the public page, as a visitor gets it (without the session cookie,
 * which would lead to the private notes), with the files it loads.
 */
async function keepOfflinePage() {
  const response = await fetch(OFFLINE_PAGE, {
    cache: "no-store",
    credentials: "omit",
  });
  if (!response.ok || response.redirected) {
    return;
  }
  const html = await response.clone().text();
  const files = [
    ...new Set(
      [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map(
        (match) => match[1],
      ),
    ),
  ];
  const statics = await caches.open(STATIC);
  await Promise.all(
    files.map((file) =>
      statics.add(file).catch(() => {
        // Fetched again when needed.
      }),
    ),
  );
  const headers = new Headers(response.headers);
  headers.set("x-kept-at", String(Date.now()));
  await (await caches.open(PAGES)).put(
    OFFLINE_PAGE,
    new Response(html, { headers, status: response.status }),
  );
}

async function refreshOfflinePage() {
  const kept = await (await caches.open(PAGES)).match(OFFLINE_PAGE);
  const keptAt = Number(kept?.headers.get("x-kept-at") ?? 0);
  if (Date.now() - keptAt > STALE_AFTER) {
    await keepOfflinePage().catch(() => {
      // Kept as it was.
    });
  }
}
