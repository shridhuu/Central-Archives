import { changeBook, state } from './state.js';

export function setupAnnotations(stream, slug, announce) {
  const dialog = document.querySelector('[data-passage-editor]');
  const form = dialog.querySelector('form');
  const title = dialog.querySelector('[data-passage-title]');
  const quote = dialog.querySelector('[data-passage-quote]');
  const note = form.elements.note;
  const remove = dialog.querySelector('[data-remove-passage]');
  const selectionButton = document.querySelector('[data-highlight-selection]');
  let draft;
  let selected;

  function paint(entry) {
    const book = state().books[slug];
    const chapter = Number(entry.dataset.number);
    const bookmarked = Boolean(book?.bookmarks[chapter]);
    const button = entry.querySelector('[data-bookmark]');
    button.textContent = bookmarked ? 'Edit bookmark' : 'Bookmark';
    button.setAttribute('aria-pressed', String(bookmarked));
    const groups = new Map();
    for (const item of book?.highlights[chapter] || []) {
      if (!groups.has(item.paragraph)) groups.set(item.paragraph, []);
      groups.get(item.paragraph).push(item);
    }
    for (const p of entry.querySelectorAll('[data-paragraph]')) {
      const marks = groups.get(Number(p.dataset.paragraph));
      if (!marks && !p.querySelector('mark')) continue;
      const text = p.textContent;
      const fragment = document.createDocumentFragment();
      let offset = 0;
      for (const item of (marks || []).sort((a, b) => a.start - b.start)) {
        if (item.start < offset || text.slice(item.start, item.end) !== item.quote) continue;
        const mark = document.createElement('mark');
        mark.id = 'highlight-' + item.id;
        mark.tabIndex = 0;
        mark.setAttribute('role', 'button');
        mark.setAttribute('aria-label', 'Edit highlight: ' + item.quote);
        mark.dataset.highlight = item.id;
        mark.textContent = item.quote;
        fragment.append(text.slice(offset, item.start), mark);
        offset = item.end;
      }
      fragment.append(text.slice(offset));
      p.replaceChildren(fragment);
    }
  }

  function edit(entry, item, type) {
    draft = { entry, item, type };
    title.textContent = type === 'bookmark' ? 'Bookmark' : 'Highlight';
    note.value = item?.note || '';
    quote.hidden = type !== 'highlight';
    quote.textContent = item?.quote || '';
    remove.hidden = !item?.at;
    selectionButton.hidden = true;
    window.getSelection().removeAllRanges();
    dialog.showModal();
  }

  function save(deleting) {
    const { entry, type, item } = draft;
    const number = Number(entry.dataset.number);
    const noteText = note.value.trim();
    const saved = changeBook(slug, book => {
      if (type === 'bookmark') {
        if (deleting) delete book.bookmarks[number];
        else book.bookmarks[number] = { title: entry.dataset.title, note: noteText, at: Date.now() };
        return;
      }
      const marks = (book.highlights[number] || []).filter(mark => mark.id !== item.id);
      if (!deleting) marks.push({ ...item, title: entry.dataset.title, note: noteText, at: Date.now() });
      if (marks.length) book.highlights[number] = marks;
      else delete book.highlights[number];
    });
    dialog.close();
    paint(entry);
    announce(entry, saved ? (deleting ? 'Removed.' : 'Saved to My Shelf.') : 'Browser storage is full or unavailable.');
  }

  function openExisting(mark) {
    const entry = mark.closest('[data-reader-entry]');
    const match = state().books[slug]?.highlights[entry.dataset.number]?.find(item => item.id === mark.dataset.highlight);
    if (match) edit(entry, match, 'highlight');
  }

  stream.addEventListener('click', event => {
    const mark = event.target.closest('[data-highlight]');
    const bookmark = event.target.closest('[data-bookmark]');
    if (mark && window.getSelection().isCollapsed) openExisting(mark);
    if (bookmark) {
      const entry = bookmark.closest('[data-reader-entry]');
      edit(entry, state().books[slug]?.bookmarks[entry.dataset.number], 'bookmark');
    }
  });
  stream.addEventListener('keydown', event => {
    if (event.target.matches('[data-highlight]') && ['Enter', ' '].includes(event.key)) {
      event.preventDefault();
      openExisting(event.target);
    }
  });
  form.addEventListener('submit', event => { event.preventDefault(); save(false); });
  remove.addEventListener('click', () => save(true));
  dialog.querySelector('[data-close-passage]').addEventListener('click', () => dialog.close());

  function onSelection() {
    const sel = window.getSelection();
    selectionButton.hidden = true;
    if (!sel?.rangeCount || sel.isCollapsed || dialog.open || sel.toString().length > 1000) return;
    const range = sel.getRangeAt(0);
    const paragraphAt = node => (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement)?.closest('p[data-paragraph]');
    const p = paragraphAt(range.startContainer);
    if (!p || p !== paragraphAt(range.endContainer) || !stream.contains(p)) return;
    const quote = range.toString();
    if (!quote.trim()) return;
    const prefix = new Range();
    prefix.selectNodeContents(p);
    prefix.setEnd(range.startContainer, range.startOffset);
    const start = prefix.toString().length;
    selected = {
      entry: p.closest('[data-reader-entry]'),
      item: { paragraph: Number(p.dataset.paragraph), start, end: start + quote.length, quote },
    };
    selectionButton.hidden = false;
  }

  document.addEventListener('selectionchange', onSelection);
  selectionButton.addEventListener('pointerdown', event => event.preventDefault());
  selectionButton.addEventListener('click', () => {
    if (!selected) return;
    const { entry, item } = selected;
    const existing = state().books[slug]?.highlights[entry.dataset.number]?.find(mark =>
      mark.paragraph === item.paragraph && mark.end > item.start && mark.start < item.end);
    const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), value => value.toString(16).padStart(2, '0')).join('');
    edit(entry, existing || { ...item, id }, 'highlight');
  });

  function restoreHash() {
    if (!location.hash.startsWith('#highlight-')) return;
    document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: 'center' });
  }

  window.addEventListener('hashchange', restoreHash);
  return { paint, restoreHash };
}
