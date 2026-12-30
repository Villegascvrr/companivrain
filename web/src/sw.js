// So that the app opens from the home screen of a phone, also with no signal. It keeps the app and nothing of the brain:
// what you have read is kept by the app itself, if you asked it to remember you. GitHub is never answered from here.
// vite.config.ts writes the list of files when it builds the page.
const FILES = [];

// The same address can hold other pages with their own caches, so this one has the name of where it lives and touches no other.
const CACHE = `companivrain ${self.registration.scope}`;
const HOME = self.registration.scope;
const WAIT_MS = 3000;
const ours = new Set(FILES.map((f) => new URL(f, HOME).href));

self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.put(HOME, await fetch(HOME, { cache: "reload" }));
      // In assets/ the name of a file changes with what it says, so the ones that are there are good.
      for (const url of ours) if (!url.includes("/assets/") || !(await cache.match(url))) await cache.add(url);
    })(),
  ),
);
// Only when no page of the version before is open, so none is left without its files.
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      for (const r of await cache.keys()) if (r.url !== HOME && !ours.has(r.url)) await cache.delete(r);
      await self.clients.claim();
    })(),
  ),
);

const page = async (request) => {
  const cache = await caches.open(CACHE);
  const asked = fetch(request).then((r) => {
    if (r.ok) void cache.put(HOME, r.clone());
    return r;
  });
  const slow = new Promise((done) => setTimeout(done, WAIT_MS));
  return (await Promise.race([asked.catch(() => undefined), slow])) ?? (await cache.match(HOME)) ?? asked;
};

self.addEventListener("fetch", (e) => {
  const { request } = e;
  const url = new URL(request.url);
  url.hash = url.search = "";
  if (request.method !== "GET") return;
  if (request.mode === "navigate") {
    if (url.href === HOME || url.href === `${HOME}index.html`) e.respondWith(page(request));
  } else if (ours.has(url.href)) e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(url.href)) ?? fetch(request)));
});
