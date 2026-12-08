/* AskFirst service worker: caches the app shell only.
 * Videos (/feed/v/), posters, API calls and every other page on the site
 * pass straight through to the network and are never cached here. */
const CACHE = "cliff-shell-v1";
const SHELL = ["/feed/index.html", "/feed/manifest.json", "/feed/icon.png", "/feed/catalog.json"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("cliff-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network first, cached copy when offline. Keeps the catalogue and app always fresh online.
async function networkFirst(req, key) {
  const c = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) c.put(key, res.clone());
    return res;
  } catch (err) {
    const hit = await c.match(key);
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || req.headers.has("range")) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // The home page (rewritten to the feed app) and the feed app itself.
  if (req.mode === "navigate" && (url.pathname === "/" || url.pathname === "/feed/" || url.pathname === "/feed/index.html")) {
    e.respondWith(networkFirst(req, "/feed/index.html"));
    return;
  }
  if (SHELL.includes(url.pathname) && url.pathname !== "/feed/index.html") {
    e.respondWith(networkFirst(req, url.pathname));
  }
  // Everything else (videos, posters, /api/*, other pages): no respondWith, browser handles it.
});
