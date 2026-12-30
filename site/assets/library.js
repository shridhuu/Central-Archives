import { backup, bookUrl, catalog, chapterUrl, change, changeBook, count, emptyBook, normalized, recentSpots, restoreBackup, root, state, statusOf, statuses } from './state.js';
import { offlineSupported, offlineChapters, removeOffline } from './offline.js';
import { setupTextSearch } from './search.js';

const sortText = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
const activityDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const get = (parent, field) => parent.querySelector('[data-' + field + ']');
const canonicalChapter = (aliases, number) => aliases?.[number] ?? number;
const hasChapter = (book, number) => book?.chapters.includes(canonicalChapter(book.aliases, number));
const displayChapter = (book, number) => book.labels?.[number] || 'Chapter ' + count(number);

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function link(text, href, className = 'text-link') {
  const node = element('a', text, className);
  node.href = href;
  return node;
}

function cover(file, existing) {
  const node = existing ? existing.cloneNode() : element('img');
  if (!existing) node.src = new URL('covers/' + file, root);
  node.alt = '';
  node.loading = 'lazy';
  return node;
}

export function setupLibrary(grid) {
  const search = document.querySelector('#library-search');
  const controls = get(document, 'library-controls');
  const [sort, author, genre, filter] = controls.querySelectorAll('select');
  const books = Array.from(grid.children, (node, index) => ({
    node, index, ...node.dataset,
    genres: (node.dataset.genres ?? node.dataset.genre).split('|'),
    keywords: normalized(node.dataset.libraryBook),
  }));
  const bySlug = new Map(books.map(book => [book.book, book]));
  const titleOrder = (a, b) => sortText.compare(a.title, b.title);
  const continuation = get(document, 'continue-list');
  let resumeLabels;

  function render() {
    const s = state();
    const terms = normalized(search.value).split(/\s+/).filter(Boolean);
    const orders = {
      az: titleOrder,
      za: (a, b) => titleOrder(b, a),
      added: (a, b) => Number(b.added) - Number(a.added) || titleOrder(a, b),
      read: (a, b) => (s.spots[b.book]?.at || 0) - (s.spots[a.book]?.at || 0) || Number(Boolean(s.spots[b.book])) - Number(Boolean(s.spots[a.book])) || titleOrder(a, b),
      length: (a, b) => Number(b.count) - Number(a.count) || titleOrder(a, b),
    };
    let visible = 0;
    for (const book of books.sort(orders[sort.value] || ((a, b) => a.index - b.index))) {
      const matches = terms.every(term => book.keywords.includes(term)) && (!author.value || book.author === author.value) &&
        (!genre.value || book.genres.includes(genre.value)) && (!filter.value || statusOf(s, book.book) === filter.value);
      if (matches) visible++;
      book.node.hidden = !matches;
      grid.append(book.node);
    }
    get(document, 'library-count').textContent = count(visible) + (visible === 1 ? ' title' : ' titles');
    get(document, 'library-empty').hidden = visible !== 0;
  }

  function refresh() {
    const s = state();
    sort.value = Array.from(sort.options).some(option => option.value === s.sort) ? s.sort : 'archive';
    const entries = recentSpots(s).filter(([slug]) => bySlug.has(slug) && statusOf(s, slug) !== 'finished').slice(0, 4);
    if (entries.length && !resumeLabels) {
      resumeLabels = catalog().then(books => new Map(books.map(book => [book.slug, book.labels]))).catch(() => {
        resumeLabels = undefined;
        return new Map();
      });
    }
    continuation.replaceChildren(...entries.map(([slug, spot]) => {
      const book = bySlug.get(slug);
      const item = element('li');
      const resume = link('', chapterUrl(slug, spot.chapter, '#resume'), 'continue-book');
      const text = element('span');
      const suffix = ' · ' + Math.round(spot.position * 100) + '% into chapter';
      const note = element('span', 'Chapter ' + count(spot.chapter) + suffix, 'small-note');
      resumeLabels.then(labels => {
        const label = labels.get(slug)?.[spot.chapter];
        if (label) note.textContent = label + suffix;
      });
      text.append(element('strong', book.title), note);
      resume.append(cover('', book.node.querySelector('img')), text);
      item.append(resume);
      return item;
    }));
    get(document, 'continue').hidden = !entries.length;
    render();
  }

  controls.hidden = false;
  search.closest('label').hidden = false;
  search.addEventListener('input', render);
  controls.addEventListener('change', event => {
    if (event.target === sort) change(s => { s.sort = sort.value; });
    render();
  });
  window.addEventListener('pageshow', refresh);
  window.addEventListener('storage', refresh);
  refresh();
}

function paintPin(button, pinned) {
  button.textContent = pinned ? 'Unpin novel' : 'Pin novel';
  button.setAttribute('aria-pressed', String(pinned));
}

export function setupNovel(main) {
  const slug = main.dataset.novelIndex;
  const aliases = JSON.parse(main.dataset.chapterAliases || '{}');
  const panel = get(main, 'novel-shelf');
  const listen = get(main, 'listen-resume');
  const status = panel.querySelector('select');
  const pin = get(panel, 'pin-book');
  const search = main.querySelector('#chapter-search');
  const index = main.querySelector('.chapter-index');
  const range = get(index, 'range');
  const filter = index.querySelector('[data-setting="chapter-status"]');
  const volume = index.querySelector('[data-setting="volume"]');
  const nextUnread = get(index, 'next-unread');
  const pages = get(index, 'index-pages');
  const previous = pages.querySelector('[data-page-step="-1"]');
  const next = pages.querySelector('[data-page-step="1"]');
  const rows = Array.from(index.querySelectorAll('[data-chapter-row]'), node => {
    const label = node.querySelector('.index-number').textContent;
    const fraction = label.match(/^Chapter (\d+\.\d+)$/)?.[1];
    return {
      node, number: node.value, display: Number(node.dataset.displayNumber ?? fraction ?? node.value),
      sectionChapter: label.match(/^(?:Volume|Book) \d+ · Chapter (\d+(?:\.\d+)?)$/)?.[1],
      marker: get(node, 'chapter-state'),
      title: normalized((node.querySelector('.index-title')?.textContent || '') + ' ' + label),
    };
  });
  const hasSections = rows.some(row => row.sectionChapter);
  const size = 40;
  let group = 0;

  function render() {
    const s = state();
    const book = s.books[slug] || emptyBook();
    const read = new Set(book.finished.map(number => canonicalChapter(aliases, number)));
    const bookmarked = new Set(Object.keys(book.bookmarks).map(number => canonicalChapter(aliases, Number(number))));
    if (listen) {
      const saved = book.listening;
      const valid = saved && rows.some(row => row.number === canonicalChapter(aliases, saved.chapter));
      if (valid) listen.href = chapterUrl(slug, saved.chapter, '#listen');
      listen.hidden = !valid;
    }
    status.value = statusOf(s, slug);
    paintPin(pin, book.pinned);
    const completed = rows.filter(row => read.has(row.number)).length;
    get(panel, 'finished-count').textContent = count(completed) + ' of ' + count(rows.length) + ' chapters read';
    const spot = s.spots[slug]?.chapter;
    const current = canonicalChapter(aliases, spot);
    const savedIndex = rows.findIndex(row => row.number === current);
    const nextIndex = savedIndex < 0 ? rows.findIndex(row => row.number >= (current ?? 0)) : savedIndex;
    const unread = row => !read.has(row.number);
    const resume = rows.slice(Math.max(0, nextIndex)).find(unread) || rows.find(unread);
    if (resume) nextUnread.href = resume.number === current
      ? chapterUrl(slug, spot, '#resume') : chapterUrl(slug, resume.number);
    nextUnread.hidden = !resume;

    const query = normalized(search.value);
    const numeric = query.match(/^(?:(?:chapter|ch\.?)\s*)?(\d+(?:\.\d+)?)$/);
    const terms = query.split(/\s+/);
    const matching = rows.filter(row => {
      const readChapter = read.has(row.number);
      const bookmark = bookmarked.has(row.number);
      const marker = [readChapter && 'Read', bookmark && 'Bookmarked'].filter(Boolean).join(' · ');
      if (row.marker.textContent !== marker) row.marker.textContent = marker;
      const numberMatch = !numeric ? false : hasSections
        ? row.sectionChapter === numeric[1] || row.sectionChapter?.startsWith(numeric[1] + '.')
        : row.display === Number(numeric[1]);
      return (filter.value !== 'read' || readChapter) && (filter.value !== 'unread' || !readChapter) &&
        (filter.value !== 'bookmarked' || bookmark) &&
        (numeric ? numberMatch : terms.every(term => row.title.includes(term)));
    });
    const rangeCount = Math.ceil(matching.length / size);
    group = Math.max(0, Math.min(group, rangeCount - 1));
    const groups = [];
    for (let i = 0; i < matching.length; i += size) {
      const first = matching[i].display;
      const last = matching[Math.min(i + size, matching.length) - 1].display;
      groups.push(first === last ? count(first) : count(first) + '–' + count(last));
    }
    const visible = new Set(matching.slice(group * size, (group + 1) * size));
    for (const row of rows) row.node.hidden = !visible.has(row);
    range.replaceChildren(...groups.map((label, i) => new Option((hasSections ? 'Entries ' : 'Ch. ') + label, i)));
    range.value = String(group);
    range.closest('label').hidden = rangeCount <= 1;
    pages.hidden = rangeCount <= 1;
    previous.disabled = group === 0;
    next.disabled = group + 1 >= rangeCount;
    get(index, 'current-range').textContent = groups[group] || '';
    get(index, 'index-status').textContent = count(matching.length) + (query || filter.value ? ' matching' : '') + (matching.length === 1 ? ' chapter' : ' chapters');
    get(index, 'index-announcement').textContent = groups.length
      ? 'Showing ' + (hasSections ? 'entries ' : 'chapters ') + groups[group] : 'No matching chapters';
    get(index, 'index-empty').hidden = matching.length > 0;
  }

  function showChapter(hash) {
    const match = hash.match(/^#chapter-(\d+)$/);
    const number = match && canonicalChapter(aliases, Number(match[1]));
    const target = rows.findIndex(row => row.number === number);
    if (target < 0) return render();
    search.value = '';
    filter.value = '';
    group = Math.floor(target / size);
    render();
    requestAnimationFrame(() => rows[target].node.scrollIntoView({ block: 'start' }));
  }

  function resetPage() {
    group = 0;
    render();
  }

  status.addEventListener('change', () => {
    changeBook(slug, book => { book.status = status.value; });
    render();
  });
  pin.addEventListener('click', () => {
    changeBook(slug, book => { book.pinned = !book.pinned; });
    render();
  });
  search.closest('label').hidden = false;
  panel.hidden = false;
  get(index, 'index-options').hidden = false;
  search.addEventListener('input', resetPage);
  filter.addEventListener('change', resetPage);
  volume?.addEventListener('change', () => {
    if (volume.value === '') return;
    const hash = '#chapter-' + volume.value;
    volume.value = '';
    if (location.hash !== hash) history.replaceState(history.state, '', hash);
    showChapter(hash);
  });
  range.addEventListener('change', () => { group = Number(range.value); render(); });
  pages.addEventListener('click', event => {
    const step = event.target.closest('[data-page-step]');
    if (!step) return;
    group += Number(step.dataset.pageStep);
    render();
    index.scrollIntoView();
  });
  window.addEventListener('hashchange', () => showChapter(location.hash));
  window.addEventListener('pageshow', event => { if (event.persisted) render(); });
  window.addEventListener('storage', render);
  showChapter(location.hash);
  setupTextSearch(get(index, 'text-search'), slug, aliases);
}

function activityItem(book, item, type) {
  const row = element('li');
  const chapter = displayChapter(book, item.chapter);
  const hash = type === 'highlights' ? '#highlight-' + item.id : '';
  row.append(element('span', book.title, 'small-note'), link(chapter + (item.title && item.title !== chapter ? ' · ' + item.title : ''), chapterUrl(book.slug, item.chapter, hash)));
  if (item.quote) row.append(element('blockquote', item.quote));
  if (item.note) row.append(element('p', item.note, 'activity-note'));
  if (item.at) {
    const time = element('time', activityDate.format(item.at), 'small-note');
    time.dateTime = new Date(item.at).toISOString();
    row.append(time);
  }
  return row;
}

export async function setupShelf(shelf) {
  const filter = shelf.querySelector('[data-setting="shelf-status"]');
  const list = get(shelf, 'personal-books');
  const empty = get(shelf, 'shelf-empty');
  const emptyPrompt = [...empty.childNodes];
  const message = get(shelf, 'backup-status');
  const input = get(shelf, 'import-backup');
  let books;
  get(shelf, 'backup').hidden = false;
  get(shelf, 'export-backup').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([backup()], { type: 'application/json' }));
    const download = link('', url, '');
    download.download = 'central-archives-backup.json';
    download.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('Choose a backup under 10 MB.');
      restoreBackup(await file.text());
      document.dispatchEvent(new Event('reading-data-restored'));
      render();
      message.textContent = 'Backup restored.';
    } catch (error) {
      message.textContent = error instanceof SyntaxError ? 'That file is not a valid backup.' : error.message;
    }
    input.value = '';
  });

  function row(book, s) {
    const entry = s.books[book.slug] || emptyBook();
    const spot = s.spots[book.slug];
    const node = element('article', '', 'personal-book');
    const art = link('', bookUrl(book.slug), 'personal-cover');
    art.setAttribute('aria-label', book.title);
    art.append(cover(book.cover));
    const info = element('div');
    const heading = element('h3');
    heading.append(link(book.title, bookUrl(book.slug), ''));
    const read = new Set(entry.finished.filter(number => hasChapter(book, number))
      .map(number => canonicalChapter(book.aliases, number))).size;
    info.append(heading, element('p', count(read) + ' of ' + count(book.count) + ' chapters read', 'small-note'));
    const resumes = element('div', '', 'shelf-resume');
    if (spot && hasChapter(book, spot.chapter)) {
      resumes.append(link('Resume ' + displayChapter(book, spot.chapter), chapterUrl(book.slug, spot.chapter, '#resume')));
    }
    const listened = entry.listening;
    if (listened && hasChapter(book, listened.chapter)) resumes.append(link('Resume listening', chapterUrl(book.slug, listened.chapter, '#listen')));
    if (resumes.childElementCount) info.append(resumes);
    const controls = element('div', '', 'shelf-actions');
    const label = element('label', 'Status', 'field');
    const status = element('select');
    status.setAttribute('aria-label', 'Reading status for ' + book.title);
    status.add(new Option('Choose status', ''));
    for (const [value, title] of Object.entries(statuses)) status.add(new Option(title, value));
    status.value = statusOf(s, book.slug);
    status.addEventListener('change', () => {
      changeBook(book.slug, record => { record.status = status.value; });
      render();
      list.querySelector('[data-book="' + book.slug + '"] select')?.focus();
    });
    label.append(status);
    const pin = element('button', '', 'button button-subtle');
    pin.type = 'button';
    paintPin(pin, entry.pinned);
    pin.addEventListener('click', () => {
      changeBook(book.slug, record => { record.pinned = !record.pinned; });
      render();
      list.querySelector('[data-book="' + book.slug + '"] button')?.focus();
    });
    controls.append(label, pin);
    node.dataset.book = book.slug;
    node.append(art, info, controls);
    return node;
  }

  function render() {
    if (!books) return;
    const s = state();
    const saved = Object.values(books).filter(book => statusOf(s, book.slug) || s.books[book.slug]?.pinned);
    const selected = saved.filter(book => !filter.value || statusOf(s, book.slug) === filter.value);
    selected.sort((a, b) => Number(Boolean(s.books[b.slug]?.pinned)) - Number(Boolean(s.books[a.slug]?.pinned)) || sortText.compare(a.title, b.title));
    list.replaceChildren(...selected.map(book => row(book, s)));
    empty.hidden = selected.length > 0;
    if (saved.length) empty.textContent = 'No novels match this status.';
    else empty.replaceChildren(...emptyPrompt);
    const items = { history: s.history.slice(0, 30), bookmarks: [], highlights: [] };
    for (const [slug, book] of Object.entries(s.books)) {
      for (const [chapter, bookmark] of Object.entries(book.bookmarks)) items.bookmarks.push({ slug, chapter: Number(chapter), ...bookmark });
      for (const [chapter, marks] of Object.entries(book.highlights)) {
        for (const mark of marks) items.highlights.push({ slug, chapter: Number(chapter), ...mark });
      }
    }
    for (const [type, records] of Object.entries(items)) {
      const valid = records.filter(item => hasChapter(books[item.slug], item.chapter)).sort((a, b) => b.at - a.at);
      get(shelf, type).replaceChildren(...valid.map(item => activityItem(books[item.slug], item, type)));
      get(shelf, type + '-empty').hidden = valid.length !== 0;
    }
  }

  try {
    books = Object.fromEntries((await catalog()).map(book => [book.slug, book]));
  } catch (error) {
    empty.textContent = error.message;
    return;
  }
  get(shelf, 'shelf-filter').hidden = false;
  filter.addEventListener('change', render);
  window.addEventListener('storage', render);
  window.addEventListener('pageshow', event => { if (event.persisted) { render(); renderOffline(); } });
  render();
  renderOffline();

  async function renderOffline() {
    if (!offlineSupported) return;
    const panel = get(shelf, 'offline-shelf');
    const list = get(shelf, 'offline-list');
    const empty = get(shelf, 'offline-empty');
    panel.hidden = false;
    try {
      const records = (await offlineChapters()).filter(({ slug, chapter }) => hasChapter(books[slug], chapter));
      list.replaceChildren(...records.map(record => {
        const item = activityItem(books[record.slug], record, 'offline');
        const remove = element('button', 'Remove download', 'button button-subtle');
        remove.type = 'button';
        remove.addEventListener('click', async () => {
          try { await removeOffline(record.url); await renderOffline(); }
          catch { empty.textContent = 'The offline copy could not be removed.'; empty.hidden = false; }
        });
        item.append(remove);
        return item;
      }));
      empty.hidden = Boolean(records.length);
      empty.textContent = 'Save a chapter in the reader to open it offline.';
    } catch {
      empty.textContent = 'Offline storage is unavailable in this browser.';
      empty.hidden = false;
    }
  }
}
