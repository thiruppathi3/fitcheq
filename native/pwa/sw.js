// Service worker: lets the web app open from the home screen without a network and start fast.
// It caches only the app itself (the page and its scripts, fonts and images from this site). It never touches other sites,
// so sign-in, gym data (Supabase) and crash reports always go straight to the network and no personal data is stored here.
// A page you open while online is always fetched fresh; the saved copy is used only when the network fails or is slow (3 s).
const CACHE = 'fitcheq-app-v1';
const SCOPE = self.registration.scope;                       // the folder this file is in, e.g. https://fitcheq.inraasolution.com/
const SHELL = SCOPE;                                         // the app's one page, saved under this key whatever address was opened
const OWN_PAGES = ['demo/', 'start/'];                       // static pages that are not the app
const SLOW_MS = 3000, KEEP_FILES = 80;

self.addEventListener('install', (event) => { event.waitUntil(precache().then(() => self.skipWaiting())); });
self.addEventListener('activate', (event) => { event.waitUntil(dropOldCaches().then(() => self.clients.claim())); });

self.addEventListener('fetch', (event) => {
  const { request } = event, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || !url.href.startsWith(SCOPE)) return;
  if (OWN_PAGES.some((p) => url.href.startsWith(SCOPE + p))) return;
  if (request.mode === 'navigate') event.respondWith(openPage(request));
  else if (isStatic(url)) event.respondWith(cacheFirst(request));
});

const isStatic = (url) => /\/(_expo|assets|icons)\//.test(url.pathname);

// saves the page and the files it names, so the first launch after installing already works offline
async function precache() {
  const cache = await caches.open(CACHE);
  const page = await fetch(SHELL, { cache: 'reload' });
  if (!page.ok) throw new Error('app page not available');
  const html = await page.clone().text();
  await cache.put(SHELL, page);
  const files = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => new URL(m[1], SCOPE)).filter((u) => u.origin === location.origin && isStatic(u));
  await Promise.all(files.map((u) => cache.add(u.href).catch(() => {})));
}

async function openPage(request) {
  const cache = await caches.open(CACHE);
  const network = fetch(request);
  network.then((r) => { if (isAppPage(r)) cache.put(SHELL, r.clone()); }, () => {});
  const saved = () => cache.match(SHELL);
  const slow = new Promise((resolve) => setTimeout(() => resolve(saved().then((r) => r || network)), SLOW_MS));
  try { return await Promise.race([network, slow]); } catch { return (await saved()) || Response.error(); }
}

// the host answers a reload on a deep link with the app page and status 404, so that counts as the app too
const isAppPage = (r) => r.status < 500 && (r.headers.get('content-type') || '').includes('text/html');

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const r = await fetch(request);
  if (r.ok) { cache.put(request, r.clone()); trim(cache); }
  return r;
}

// a page that is still open may ask for older files, so files are not dropped on each release, only the oldest once there are too many
async function trim(cache) {
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - KEEP_FILES)).filter((k) => k.url !== SHELL).map((k) => cache.delete(k)));
}

async function dropOldCaches() { for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k); }
