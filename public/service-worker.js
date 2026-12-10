const CACHE_PREFIX = 'notes-prototype-';
const build = new URL(self.location.href).searchParams.get('build') || 'local';
const CACHE = `${CACHE_PREFIX}${build.replace(/[^a-zA-Z0-9._-]/g, '-')}`;
const SHELL = ['/', '/manifest.webmanifest', '/apple-touch-icon.png'];
const NAVIGATION_TIMEOUT_MS = 2_000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    fetch('/offline-assets.json', { cache: 'no-store' })
      .then((response) => {
        if (!response.ok) throw new Error('Offline asset manifest unavailable');
        return response.json();
      })
      .then((assets) =>
        caches.open(CACHE).then((cache) => cache.addAll([...SHELL, ...assets])),
      ),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function cachedShell() {
  return caches.match('/', { cacheName: CACHE }).catch(() => undefined);
}

async function navigationResponse(request) {
  const network = fetch(request);
  let timeoutId;
  const fallback = new Promise((resolve) => {
    timeoutId = setTimeout(resolve, NAVIGATION_TIMEOUT_MS);
  }).then(cachedShell);

  try {
    const response = await Promise.race([network, fallback]);
    return response ?? (await network);
  } catch {
    return (await cachedShell()) ?? Response.error();
  } finally {
    clearTimeout(timeoutId);
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname === '/login' ||
    url.pathname === '/login.css' ||
    url.pathname === '/healthz'
  )
    return;

  if (request.mode === 'navigate') {
    event.respondWith(navigationResponse(request));
    return;
  }

  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        }),
    ),
  );
});
