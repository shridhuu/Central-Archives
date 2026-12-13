import { root } from './state.js';
import { readChapter } from './chapter-data.js';

export const offlineSupported = 'serviceWorker' in navigator && 'caches' in window;
const cacheName = 'central-archives-downloads-' + root.pathname;
let registration;

export function registerOffline() {
  if (offlineSupported) registration ||= navigator.serviceWorker.register(new URL('sw.js', root), { updateViaCache: 'none' }).catch(() => null);
  return registration;
}

function chapterPath(href) {
  const url = new URL(href, location.href);
  url.hash = '';
  url.search = '';
  return url.href;
}

export async function offlineChapters() {
  if (!offlineSupported) throw new Error('Offline storage is unavailable.');
  if (!(await caches.has(cacheName))) return [];
  const cache = await caches.open(cacheName);
  return (await cache.keys()).flatMap(request => {
    const pathname = new URL(request.url).pathname.slice(root.pathname.length);
    const parts = pathname.match(/^novels\/([a-z0-9-]+)\/chapter-(\d+)\/$/);
    return parts ? [{ slug: parts[1], chapter: Number(parts[2]), url: request.url }] : [];
  });
}

export async function saveOffline(href) {
  if (!(await registerOffline())) throw new Error('Offline storage is unavailable.');
  await new Promise((resolve, reject) => {
    const deadline = setTimeout(() => reject(new Error('Offline setup did not finish.')), 15000);
    navigator.serviceWorker.ready.then(() => { clearTimeout(deadline); resolve(); });
  });
  const url = chapterPath(href);
  const response = await fetch(url, { cache: 'reload' });
  if (!response.ok || response.redirected) throw new Error('Could not download this chapter.');
  const chapter = await readChapter(response, url);
  if (!chapter.querySelector('[data-reader-entry]')) throw new Error('Could not read this chapter.');
  const cache = await caches.open(cacheName);
  await cache.put(url, new Response('<!doctype html>\n' + chapter.documentElement.outerHTML, {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  }));
}

export async function removeOffline(href) {
  const cache = await caches.open(cacheName);
  await cache.delete(chapterPath(href));
}
