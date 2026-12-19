// SERVICE WORKER (Module 5)
//  - caches the app files so the app opens offline
//  - caches the latest item list (network first, saved copy when offline)
//  - Background Sync: sends posts made offline when the connection returns
importScripts('/idb.js');

const CACHE = 'findit-v11';
const APP_FILES = [
  '/',
  '/index.html',
  '/styles.css',
  '/app.js',
  '/idb.js',
  '/privacy-notice.js',
  '/modules/browse.js',
  '/modules/post.js',
  '/modules/stories.js',
  '/modules/image-tools.js',
  '/vendor/supabase.js',
  '/manifest.webmanifest',
  '/icons/logo.png',
  '/icons/evsu-logo.png',
  '/images/campus.jpg',
  '/fonts/dm-sans-latin-400-normal.woff2',
  '/fonts/dm-sans-latin-500-normal.woff2',
  '/fonts/dm-sans-latin-600-normal.woff2',
  '/fonts/dm-sans-latin-700-normal.woff2',
  '/fonts/poppins-latin-600-normal.woff2',
  '/fonts/poppins-latin-700-normal.woff2',
  '/fonts/poppins-latin-800-normal.woff2',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(APP_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch (err) {
    const saved = await cache.match(request);
    if (saved) return saved;
    throw err;
  }
}

async function appFile(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request, { ignoreSearch: true });
  const update = fetch(request)
    .then((response) => { if (response.ok) cache.put(request, response.clone()); return response; })
    .catch(() => null);
  return saved || (await update) || Response.error();
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // never touch Supabase / Google requests

  if (url.pathname === '/api/items' && !url.search) {
    event.respondWith(networkFirst(request)); // the public item list: saved for offline browsing
    return;
  }
  if (url.pathname === '/api/config') {
    event.respondWith(networkFirst(request));
    return;
  }
  if (url.pathname.startsWith('/api/')) return; // search, contact, my posts: always live

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('/index.html'))
    );
    return;
  }
  event.respondWith(appFile(request));
});

// Background Sync: the browser fires this when the connection comes back.
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-outbox') {
    event.waitUntil(
      FindItDB.flushOutbox().then(async (result) => {
        if (result.sent) {
          const clients = await self.clients.matchAll({ includeUncontrolled: true });
          clients.forEach((c) => c.postMessage({ type: 'outbox-flushed', sent: result.sent }));
        }
      })
    ); // if this throws, the browser retries later
  }
});
