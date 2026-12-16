const key = 'central-archives-reading-v1';
export const emptyBook = () => ({ status: '', pinned: false, finished: [], bookmarks: {}, highlights: {}, listening: null });
export const defaults = { theme: 'paper', size: 20, spacing: 'comfortable', width: 'standard', focus: false, continuous: false, autoplay: false, rate: 1 };
export const speechRates = [.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3];
export const statuses = { planned: 'Plan to read', reading: 'Reading', finished: 'Finished' };
export const root = new URL(document.body.dataset.root, location.href);
export const count = n => Number(n).toLocaleString('en-US');
export const isChapter = n => Number.isSafeInteger(n) && n >= 0;
const isSlug = s => typeof s === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s) && s !== 'constructor' && s !== 'prototype';
const finite = (n, low, high) => typeof n === 'number' && Number.isFinite(n) && n >= low && n <= high;
const strings = (s, max) => typeof s === 'string' ? s.slice(0, max) : '';
const entries = value => value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value) : [];
const isoTime = n => finite(n, 0, 8640000000000000) ? n : 0;
export const bookUrl = slug => new URL(`novels/${slug}/`, root).href;
export const chapterUrl = (slug, n, hash = '') => new URL(`chapter-${n}/${hash}`, bookUrl(slug)).href;
export const statusOf = (s, slug) => s.books[slug]?.status || (s.spots[slug] || s.books[slug]?.listening ? 'reading' : '');

function stored(name) {
  try { return JSON.parse(localStorage.getItem(name)); } catch { return null; }
}

function preferences(p = {}) {
  return {
    theme: ['paper', 'sepia', 'night'].includes(p.theme) ? p.theme : defaults.theme,
    size: Number.isInteger(p.size) && finite(p.size, 16, 28) ? p.size : defaults.size,
    spacing: ['compact', 'comfortable', 'relaxed'].includes(p.spacing) ? p.spacing : defaults.spacing,
    width: ['narrow', 'standard', 'wide'].includes(p.width) ? p.width : defaults.width,
    focus: p.focus === true,
    continuous: p.continuous === true,
    autoplay: p.autoplay === true,
    chapterLanguage: ['bilingual', 'pinyin'].includes(p.chapterLanguage) ? p.chapterLanguage : 'english',
    rate: speechRates.includes(p.rate) ? p.rate : defaults.rate,
  };
}

function validSpots(raw) {
  return Object.fromEntries(entries(raw).filter(([slug, spot]) => isSlug(slug) && isChapter(spot?.chapter)).map(([slug, spot]) => [
    slug, {
      chapter: spot.chapter, position: finite(spot.position, 0, 1) ? spot.position : 0,
      at: isoTime(spot.at), title: strings(spot.title, 500),
    },
  ]));
}

function initial() {
  const old = stored('inkbound-progress');
  const spots = validSpots(old?.novels);
  if (isSlug(old?.latest) && spots[old.latest]) spots[old.latest].at = 1;
  return { settings: preferences(stored('inkbound-settings') || {}), spots, books: {}, history: [], sort: 'archive' };
}

let memory;
let volatile = false;

export function state() {
  return (volatile && memory) || stored(key) || memory || (memory = initial());
}

export function change(edit) {
  const next = state();
  edit(next);
  memory = next;
  try {
    localStorage.setItem(key, JSON.stringify(next));
    volatile = false;
    return true;
  } catch {
    volatile = true;
    return false;
  }
}

export function changeBook(slug, edit) {
  return change(s => edit(s.books[slug] ||= emptyBook()));
}

export function recentSpots(s = state()) {
  return Object.entries(s.spots).sort((a, b) => b[1].at - a[1].at);
}

function recentHistory(items) {
  const seen = new Set();
  return items.sort((a, b) => b.at - a.at).filter(item => {
    const id = `${item.slug}/${item.chapter}`;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  }).slice(0, 150);
}

export function savePosition(slug, chapter, title, position, opened) {
  change(s => {
    const old = s.spots[slug];
    const at = opened || old?.chapter !== chapter || Math.abs(old.position - position) >= .005 ? Date.now() : old.at;
    s.spots[slug] = { chapter, title, position, at };
    if (opened) {
      s.history = recentHistory([{ slug, chapter, title, at }, ...s.history]);
    }
  });
}

export function backup() {
  return JSON.stringify({ format: 'central-archives', version: 1, data: state() }, null, 2);
}

function chapterEntries(items) {
  return entries(items).filter(([n]) => /^\d+$/.test(n) && isChapter(Number(n)));
}

function cleanBook(raw) {
  const fields = emptyBook();
  fields.status = Object.keys(statuses).includes(raw.status) ? raw.status : '';
  fields.pinned = raw.pinned === true;
  const { listening } = raw;
  if (isChapter(listening?.chapter) && isChapter(listening.paragraph) && isChapter(listening.offset)) {
    const { chapter, paragraph, offset, at } = listening;
    fields.listening = { chapter, paragraph, offset, at: isoTime(at) };
    if (listening.heading === true) fields.listening.heading = true;
  }
  fields.finished = Array.isArray(raw.finished) ? [...new Set(raw.finished.filter(isChapter))] : [];
  fields.bookmarks = Object.fromEntries(chapterEntries(raw.bookmarks).filter(([, item]) => item && typeof item === 'object').map(([n, item]) => [n, {
    title: strings(item.title, 500), note: strings(item.note, 1000), at: isoTime(item.at),
  }]));
  fields.highlights = Object.fromEntries(chapterEntries(raw.highlights).filter(([, list]) => Array.isArray(list)).map(([n, list]) => [
    n, list.filter(item => item && /^[a-f0-9-]{16,40}$/.test(item.id) && isChapter(item.paragraph) && isChapter(item.start) &&
      isChapter(item.end) && item.end > item.start && typeof item.quote === 'string' && item.quote.length && item.quote.length <= 1000)
      .map(item => ({ id: item.id, paragraph: item.paragraph, start: item.start, end: item.end, quote: item.quote,
        title: strings(item.title, 500), note: strings(item.note, 1000), at: isoTime(item.at) })),
  ]));
  return fields;
}

export function restoreBackup(raw) {
  const file = JSON.parse(raw);
  const data = file?.data;
  if (file?.format !== 'central-archives' || file.version !== 1 || !data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Choose a Central Archives backup file.');
  }
  const spots = validSpots(data.spots);
  const books = entries(data.books).filter(([slug, raw]) => isSlug(slug) && raw && typeof raw === 'object');
  const history = Array.isArray(data.history) ? data.history.filter(item => isSlug(item?.slug) && isChapter(item.chapter))
    .map(item => ({ slug: item.slug, chapter: item.chapter, title: strings(item.title, 500), at: isoTime(item.at) })) : [];
  const saved = change(s => {
    for (const [slug, spot] of Object.entries(spots)) if (!s.spots[slug] || spot.at > s.spots[slug].at) s.spots[slug] = spot;
    for (const [slug, raw] of books) {
      const incoming = cleanBook(raw);
      const current = s.books[slug] ||= emptyBook();
      current.status ||= incoming.status;
      current.pinned ||= incoming.pinned;
      if (incoming.listening && (!current.listening || incoming.listening.at > current.listening.at)) current.listening = incoming.listening;
      current.finished = [...new Set([...current.finished, ...incoming.finished])];
      current.bookmarks = { ...incoming.bookmarks, ...current.bookmarks };
      for (const [n, list] of Object.entries(incoming.highlights)) {
        const prior = current.highlights[n] ||= [];
        const byId = new Map(list.map(item => [item.id, item]));
        for (const item of prior) byId.set(item.id, item);
        current.highlights[n] = [...byId.values()];
      }
    }
    s.history = recentHistory([...s.history, ...history]);
    if (data.settings && typeof data.settings === 'object') s.settings = preferences(data.settings);
  });
  if (!saved) throw new Error('Browser storage is full or unavailable. Keep your backup file and try again.');
}

export async function catalog() {
  const response = await fetch(new URL('catalog.json', root));
  if (!response.ok) throw new Error('The catalog could not be loaded.');
  return response.json();
}

export function normalized(text) {
  return text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[‘’]/g, "'").trim();
}
