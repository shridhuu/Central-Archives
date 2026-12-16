const root = new URL(self.registration.scope);
const prefix = 'central-archives-shell-' + root.pathname;
const assetQuery = '__ASSET_QUERY__';
const version = prefix + '-v-' + assetQuery.slice(3);
const downloads = 'central-archives-downloads-' + root.pathname;
const shell = [
  './', 'my-shelf/', 'catalog.json', 'assets/main.css', 'assets/literata.woff2', 'assets/mark.svg',
  'favicon.ico', 'favicon.svg', 'apple-touch-icon.png',
  'assets/site.js', 'assets/state.js', 'assets/library.js', 'assets/search.js', 'assets/reader.js',
  'assets/annotations.js', 'assets/speech.js', 'assets/offline.js', 'assets/bilingual.js',
  'assets/chapter-loader.js', 'assets/chapter-data.js', 'assets/chapter-menu.js', 'assets/fflate.js',
];
const addresses = new Set(shell.map(path => new URL(path, root).href));
function shellAddress(path) {
  const url = new URL(path, root);
  if (/\/assets\/[^/]+\.(?:js|css)$/.test(url.pathname)) url.search = assetQuery;
  return url;
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(version);
    await cache.addAll(shell.map(path => new Request(shellAddress(path), { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix + '-v') && key !== version) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) return;
  url.search = '';
  const isShell = addresses.has(url.href);
  const chapter = /^novels\/[a-z0-9-]+\/chapter-\d+\/$/.test(url.pathname.slice(root.pathname.length));
  if (!isShell && !chapter) return;
  const cachedAddress = isShell ? shellAddress(url) : url;
  event.respondWith((async () => {
    try {
      // A saved chapter includes its text. The browser's HTTP cache can contain only its loading page.
      const response = await fetch(event.request, chapter ? { cache: 'reload' } : undefined);
      if (response.ok && isShell && !response.redirected && event.request.url === cachedAddress.href) {
        try { await (await caches.open(version)).put(cachedAddress.href, response.clone()); } catch {}
      }
      if (response.ok || response.status < 500) return response;
      const saved = await caches.match(cachedAddress.href, { cacheName: isShell ? version : downloads });
      return saved || response;
    } catch {
      const saved = await caches.match(cachedAddress.href, { cacheName: isShell ? version : downloads });
      if (saved) return saved;
      if (event.request.mode === 'navigate') {
        return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Chapter unavailable offline</title><main><h1>Chapter unavailable offline</h1><p>Open a downloaded chapter from <a href="' + new URL('my-shelf/', root).pathname + '">My Shelf</a>.</p></main>', {
          status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      }
      return Response.error();
    }
  })());
});
