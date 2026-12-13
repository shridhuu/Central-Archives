import { gunzipSync } from './fflate.js';

export async function loadJson(url, signal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('Could not load reading data.');
  if (!url.pathname.endsWith('.gz')) return response.json();
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes[0] !== 31 || bytes[1] !== 139) {
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  if (typeof DecompressionStream === 'function') {
    const decoded = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(decoded).json();
  }
  return JSON.parse(new TextDecoder().decode(gunzipSync(bytes)));
}

const parser = new DOMParser();
let lastBundle;

export async function openChapter(stub, pageUrl, signal) {
  const reference = stub.querySelector('meta[name="chapter-bundle"]');
  if (!reference) return stub;
  const url = new URL(reference.content, pageUrl);
  const records = lastBundle?.url === url.href ? lastBundle.records : await loadJson(url, signal);
  lastBundle = { url: url.href, records };
  const record = records.find(([number]) => number === Number(reference.dataset.number));
  if (!record) throw new Error('Chapter is missing from its reading data.');
  const [, , text, , frame, translation] = record;
  const page = parser.parseFromString(frame, 'text/html');
  const body = page.querySelector('[data-chapter-text]');
  const nodes = text.split('\n\n').map((paragraph, index) => {
    const p = page.createElement('p');
    p.dataset.paragraph = index;
    p.textContent = paragraph;
    return p;
  });
  body.append(...nodes);
  if (translation) {
    page.querySelector('[data-chapter-translation]').textContent = JSON.stringify(translation).replace(/</g, '\\u003c');
  }
  return page;
}

export async function readChapter(response, pageUrl, signal) {
  const page = parser.parseFromString(await response.text(), 'text/html');
  return openChapter(page, pageUrl, signal);
}
