import { bookUrl, chapterUrl, count, normalized, state } from './state.js';
import { loadJson } from './chapter-data.js';

function excerpt(text, phrase) {
  for (const paragraph of text.split('\n\n')) {
    const line = paragraph.replace(/\s+/g, ' ').trim();
    const offset = normalized(line).indexOf(phrase);
    if (offset < 0) continue;
    const words = line.split(' ');
    let before = 0;
    let position = 0;
    for (; before < words.length - 1; before++) {
      position += normalized(words[before]).length + 1;
      if (position > offset) break;
    }
    const first = Math.max(0, before - 10);
    const end = Math.min(words.length, before + Math.max(17, phrase.split(' ').length + 8));
    return (first ? '…' : '') + words.slice(first, end).join(' ') + (end < words.length ? '…' : '');
  }
  return '';
}

export function setupTextSearch(details, slug, aliases = {}) {
  const form = details.querySelector('form');
  const results = details.querySelector('[data-text-results]');
  const status = details.querySelector('[data-text-search-status]');
  const base = new URL('search/', bookUrl(slug));
  let manifest;
  let lastRequest;
  details.hidden = false;

  form.addEventListener('change', event => {
    if (event.target.name !== 'scope') return;
    lastRequest?.abort();
    results.replaceChildren();
    status.textContent = '';
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    lastRequest?.abort();
    const controller = new AbortController();
    lastRequest = controller;
    const { signal } = controller;
    results.replaceChildren();
    const data = new FormData(form);
    const phrase = normalized(data.get('query')).replace(/\s+/g, ' ');
    const readOnly = data.get('scope') === 'read';
    const read = new Set((state().books[slug]?.finished || []).map(number => aliases[number] ?? number));
    if (!phrase) {
      status.textContent = 'Enter a name, phrase, or quote.';
      return;
    }
    if (readOnly && !read.size) {
      status.textContent = 'Mark a chapter as read to include it in your search.';
      return;
    }
    status.textContent = 'Searching…';
    try {
      manifest ||= await loadJson(new URL('index.json', base), signal);
      const shards = manifest.filter(shard => !readOnly || shard.chapters.some(n => read.has(n)));
      const matches = [];
      const limit = 40;
      const batchSize = 4;
      for (let i = 0; i < shards.length && matches.length <= limit; i += batchSize) {
        const batch = await Promise.all(shards.slice(i, i + batchSize).map(({ file }) =>
          loadJson(new URL(file, base), signal)));
        for (const [number, title, body, label, , translation] of batch.flat()) {
          if (readOnly && !read.has(number)) continue;
          if (matches.length > limit) break;
          const chinese = translation ? [translation.heading[0], ...translation.passages.map(([, text]) => text)] : [];
          const text = chinese.length ? [body, ...chinese].join('\n\n') : body;
          const snippet = excerpt(text, phrase);
          if (snippet || normalized(title).includes(phrase)) matches.push({ number, title, snippet, label });
        }
      }
      if (signal.aborted) return;
      results.replaceChildren(...matches.slice(0, limit).map(({ number, title, snippet, label }) => {
        const item = document.createElement('li');
        const link = document.createElement('a');
        link.className = 'text-link';
        link.href = chapterUrl(slug, number);
        const caption = label || 'Chapter ' + count(number);
        link.textContent = caption + (title && title !== caption ? ' · ' + title : '');
        item.append(link);
        if (snippet) {
          const p = document.createElement('p');
          p.textContent = snippet;
          item.append(p);
        }
        return item;
      }));
      status.textContent = matches.length > limit ? 'Showing the first ' + limit + ' matching chapters. Try a longer phrase to narrow the results.' :
        matches.length ? count(matches.length) + (matches.length === 1 ? ' matching chapter' : ' matching chapters') :
        (readOnly ? 'No matches in your read chapters.' : 'No matching chapters.');
    } catch {
      if (!signal.aborted) status.textContent = 'Search could not load. Try again when you are online.';
    }
  });
}
