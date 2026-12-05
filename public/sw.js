// Service worker: lets the Delivery run page open with no signal (e.g. in an
// elevator or a dead zone on a high floor) in a normal browser tab.
//
// It only handles two kinds of requests; everything else goes to the network
// untouched:
// - The /deliveries page itself: network first (fresh data when there's
//   signal), falling back to the last copy saved here when there isn't.
// - The app's built code under /_next/static/: saved here the first time
//   it's loaded. Those file names change with every deploy, so a saved copy
//   is never stale.
//
// Taps made offline are NOT handled here — the page keeps those in the
// browser's localStorage and syncs them itself (src/app/(admin)/deliveries).

const CACHE = "delivery-run-v1";
const PAGE_FALLBACK = "/deliveries";
const NETWORK_TIMEOUT_MS = 4000;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Drop caches from older versions of this file.
      for (const name of await caches.keys()) {
        if (name !== CACHE) await caches.delete(name);
      }
      await self.clients.claim();
    })()
  );
});

// The page sends the code files it already loaded (before this worker was
// controlling it), so they're saved for the next offline open.
self.addEventListener("message", (event) => {
  if (event.data?.type !== "cache-urls" || !Array.isArray(event.data.urls)) return;
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(
        event.data.urls
          .filter((url) => new URL(url, self.location.origin).pathname.startsWith("/_next/static/"))
          .map((url) =>
            cache.match(url).then((hit) => hit || cache.add(url).catch(() => undefined))
          )
      )
    )
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate" && url.pathname.startsWith("/deliveries")) {
    event.respondWith(deliveriesPage(request));
  } else if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(staticFile(request));
  }
});

async function deliveriesPage(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetchWithTimeout(request, NETWORK_TIMEOUT_MS);
    // Only keep a real page — not a redirect to the sign-in page.
    const signedOut = response.redirected && new URL(response.url).pathname === "/login";
    if (response.ok && !signedOut) {
      await cache.put(request, response.clone());
      await cache.put(PAGE_FALLBACK, response.clone());
    }
    return response;
  } catch {
    // No signal: this exact page if saved, else the last Delivery run saved.
    const saved = (await cache.match(request)) || (await cache.match(PAGE_FALLBACK));
    return saved || new Response(OFFLINE_HTML, { headers: { "Content-Type": "text/html" } });
  }
}

async function staticFile(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

function fetchWithTimeout(request, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    fetch(request).then(
      (response) => {
        clearTimeout(timer);
        resolve(response);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

const OFFLINE_HTML = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Offline</title><body style="font-family:system-ui;padding:2rem;color:#5b3a29">
<h1 style="font-size:1.25rem">No signal</h1>
<p>Open the Delivery run once while you have signal, and it will keep working here offline.</p></body>`;
