import { chapterUrl, changeBook, savePosition, state } from './state.js';
import { setupAnnotations } from './annotations.js';
import { setupSpeech } from './speech.js';
import { setupBilingual } from './bilingual.js';
import { readChapter } from './chapter-data.js';
import { offlineChapters, offlineSupported, removeOffline, saveOffline } from './offline.js';

export function setupReader(stream) {
  const slug = document.body.dataset.novel;
  const aliases = JSON.parse(stream.dataset.chapterAliases || '{}');
  const canonical = number => aliases[number] ?? number;
  const isRead = number => (state().books[slug]?.finished || []).some(chapter => canonical(chapter) === canonical(number));
  const novelTitle = document.querySelector('.reader-main > .back-link').textContent.trim();
  const progress = document.querySelector('[data-progress-bar]');
  const index = document.querySelector('[data-reader-index]');
  const tail = document.querySelector('[data-reader-tail]');
  const entries = [];
  const downloads = new Set();
  const speech = setupSpeech(stream, slug, async (node, signal, direction) => {
    const next = await loadAdjacent(node, signal, direction);
    if (!next || signal.aborted) return null;
    const entry = await attach(next, direction === 'prev');
    // Going back lands on the last paragraph. Let the player scroll there
    // directly instead of first jumping to the beginning of that chapter.
    if (!signal.aborted && direction === 'next') {
      const top = document.querySelector('.site-header').getBoundingClientRect().bottom;
      scrollBy(0, entry.node.getBoundingClientRect().top - top);
      refresh();
    }
    return entry.node;
  });
  const showLanguage = setupBilingual(stream);
  const openListening = speech.supported && location.hash === '#listen';
  const annotations = setupAnnotations(stream, slug, announce);
  let active;
  let ready = false;
  let timer;
  let frame;
  let loading = false;
  let failed = false;
  let continuous = state().settings.continuous;
  let previousScroll;
  let readingMotion = false;
  let trackingReading = !openListening;
  const unmarked = new Set();

  function announce(node, message) {
    node.querySelector('[data-reader-status]').textContent = message;
  }

  function syncControls(entry) {
    const button = entry.node.querySelector('[data-mark-read]');
    const read = isRead(entry.number);
    button.textContent = read ? 'Mark as unread' : 'Mark as read';
    button.setAttribute('aria-pressed', String(read));
    button.hidden = false;
    const download = entry.node.querySelector('[data-offline]');
    const saved = downloads.has(entry.number);
    download.textContent = saved ? 'Remove offline copy' : 'Save offline';
    download.setAttribute('aria-pressed', String(saved));
    download.hidden = !offlineSupported;
  }

  function add(node, prepend = false) {
    const entry = {
      node,
      number: Number(node.dataset.number),
      title: node.dataset.title,
      text: node.querySelector('[data-chapter-text]'),
      next: node.querySelector('[data-turn="next"]'),
    };
    if (prepend) entries.unshift(entry);
    else entries.push(entry);
    node.querySelector('[data-reader-tools]').hidden = false;
    node.querySelector('[data-read-aloud]').hidden = !speech.supported;
    annotations.paint(node);
    syncControls(entry);
    return entry;
  }

  active = add(stream.querySelector('[data-reader-entry]'));
  const initial = active;
  const initialLanguage = showLanguage?.(initial.node);
  const saved = state().spots[slug];

  function refreshControls() {
    for (const entry of entries) {
      annotations.paint(entry.node);
      syncControls(entry);
    }
    if (offlineSupported) offlineChapters().then(items => {
      downloads.clear();
      for (const item of items) if (item.slug === slug) downloads.add(item.chapter);
      for (const entry of entries) syncControls(entry);
    }).catch(() => {});
  }

  function dimensions(entry) {
    const start = entry === entries[0] ? 0 : Math.max(0, entry.node.offsetTop - 80);
    const end = Math.max(start, entry.text.getBoundingClientRect().bottom + scrollY - innerHeight + 36);
    return { start, end };
  }

  function position(entry) {
    const { start, end } = dimensions(entry);
    return end > start ? Math.max(0, Math.min(1, (scrollY - start) / (end - start))) : 0;
  }

  function save(opened = false) {
    if (!ready || !trackingReading) return;
    clearTimeout(timer);
    savePosition(slug, active.number, active.title, position(active), opened);
  }

  function setActive(entry) {
    if (entry === active) return;
    active = entry;
    const title = entry.node.dataset.label || 'Chapter ' + entry.number;
    document.title = title + (entry.title === title ? '' : ': ' + entry.title) + ' · ' + novelTitle + ' · Central Archives';
    history.replaceState(history.state, '', chapterUrl(slug, entry.number));
    index.href = '../#chapter-' + entry.number;
    save(true);
  }

  function setRead(entry, read, notify) {
    const chapter = canonical(entry.number);
    const result = changeBook(slug, book => {
      const finished = book.finished.filter(number => canonical(number) !== chapter);
      book.finished = read ? [...finished, chapter] : finished;
    });
    if (!read) unmarked.add(chapter);
    if (notify) announce(entry.node, result ? (read ? 'Chapter marked as read.' : 'Chapter marked as unread.') : 'Browser storage is full or unavailable.');
    syncControls(entry);
  }

  function update() {
    frame = undefined;
    const headerBottom = document.querySelector('.site-header').getBoundingClientRect().bottom;
    const entry = entries.findLast(item => item.node.getBoundingClientRect().top < headerBottom + 54) || entries[0];
    setActive(entry);
    const ratio = position(active);
    const bottom = active.text.getBoundingClientRect().bottom;
    progress.style.transform = 'scaleX(' + ratio + ')';

    if (readingMotion && bottom < innerHeight - 30 && ratio >= .98 && !unmarked.has(canonical(active.number)) &&
        !isRead(active.number)) setRead(active, true, false);

    readingMotion = false;
    clearTimeout(timer);
    timer = setTimeout(save, 180);
    if (continuous && tail.getBoundingClientRect().top - innerHeight < 360) appendNext();
  }

  async function loadAdjacent(node, signal, direction = 'next') {
    const href = node.querySelector('[data-turn="' + direction + '"]')?.getAttribute('href');
    if (!href) return null;
    const current = chapterUrl(slug, Number(node.dataset.number));
    const url = new URL(href, current);
    if (url.origin !== location.origin || !url.pathname.startsWith(new URL('../', current).pathname)) {
      throw new Error('Unexpected chapter link.');
    }
    const loaded = entries.find(entry => url.href === chapterUrl(slug, entry.number));
    if (loaded) return loaded.node;
    const response = await fetch(url, { signal });
    if (!response.ok || response.redirected) throw new Error('Chapter could not load.');
    const parsed = await readChapter(response, url, signal);
    const next = parsed.querySelector('[data-reader-entry]');
    if (!next || parsed.body.dataset.novel !== slug || url.href !== chapterUrl(slug, Number(next.dataset.number))) {
      throw new Error('Unexpected chapter.');
    }
    return next;
  }

  // Narration and continuous reading can request the same chapter concurrently.
  async function attach(next, prepend = false) {
    const existing = entries.find(entry => entry.number === Number(next.dataset.number));
    if (existing) return existing;
    const heading = next.querySelector('h1');
    const subheading = document.createElement('h2');
    subheading.className = heading.className;
    subheading.textContent = heading.textContent;
    heading.replaceWith(subheading);
    if (prepend) stream.prepend(next);
    else stream.append(next);
    const entry = add(next, prepend);
    await showLanguage?.(next);
    return entry;
  }

  async function appendNext() {
    const last = entries.at(-1);
    if (loading || failed || !last.next) return;
    loading = true;
    tail.textContent = 'Loading next chapter…';
    try {
      const next = await loadAdjacent(last.node);
      if (continuous && next) await attach(next);
    } catch {
      if (continuous) {
        failed = true;
        tail.textContent = 'Could not load the next chapter here. Use the chapter link to open it.';
      }
    } finally {
      if (!failed) tail.textContent = '';
      loading = false;
    }
  }

  function refresh() {
    if (!ready || frame !== undefined) return;
    frame = requestAnimationFrame(update);
  }

  stream.addEventListener('click', async event => {
    const control = event.target.closest('[data-mark-read], [data-offline], [data-turn="next"]');
    if (!control) return;
    const entry = entries.find(item => item.node === control.closest('[data-reader-entry]'));
    if (control.matches('[data-mark-read]')) {
      setRead(entry, !isRead(entry.number), true);
    } else if (control.matches('[data-offline]')) {
      control.disabled = true;
      const remove = downloads.has(entry.number);
      try {
        const url = chapterUrl(slug, entry.number);
        if (remove) {
          await removeOffline(url);
          downloads.delete(entry.number);
        } else {
          await saveOffline(url);
          downloads.add(entry.number);
        }
        announce(entry.node, remove ? 'Offline copy removed.' : 'Available offline from My Shelf.');
      } catch {
        announce(entry.node, 'Could not update offline storage. Try again while online.');
      }
      control.disabled = false;
      syncControls(entry);
    } else {
      if (entry.text.getBoundingClientRect().bottom <= innerHeight && !unmarked.has(canonical(entry.number)) &&
          !isRead(entry.number)) setRead(entry, true, false);
      const opened = entries[entries.indexOf(entry) + 1];
      if (continuous && opened && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
        event.preventDefault();
        opened.node.scrollIntoView();
      }
    }
  });

  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        document.querySelector('dialog[open]') || event.target.closest('input, textarea, select, [contenteditable]') ||
        window.getSelection()?.toString()) return;
    const direction = { ArrowLeft: 'prev', ArrowRight: 'next' }[event.key];
    if (!direction) return;
    const link = active.node.querySelector('[data-turn="' + direction + '"]');
    if (link) {
      event.preventDefault();
      const adjacent = entries[entries.indexOf(active) + (direction === 'next' ? 1 : -1)];
      if (continuous && adjacent) adjacent.node.scrollIntoView();
      else location.assign(link.href);
    }
  });

  window.addEventListener('scroll', () => {
    if (ready && !trackingReading && Math.abs(scrollY - previousScroll) > 1 && !document.querySelector('[data-speech]:not([hidden])')) {
      trackingReading = true;
      save(true);
    }
    if (ready && trackingReading && scrollY > previousScroll + 1) readingMotion = true;
    previousScroll = scrollY;
    refresh();
  }, { passive: true });
  window.addEventListener('resize', refresh);
  window.addEventListener('pagehide', () => save());
  window.addEventListener('pageshow', event => { if (event.persisted) { refreshControls(); refresh(); } });
  window.addEventListener('storage', refreshControls);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  document.addEventListener('reader-preferences', () => {
    continuous = state().settings.continuous;
    failed = false;
    tail.textContent = '';
    refresh();
  });

  refreshControls();
  Promise.all([document.fonts.ready, initialLanguage]).then(() => requestAnimationFrame(() => {
    if (location.hash === '#resume') {
      if (saved?.chapter === initial.number) scrollTo(0, saved.position * dimensions(initial).end);
      history.replaceState(history.state, '', location.pathname + location.search);
    } else if (openListening) {
      speech.open(initial.node);
      history.replaceState(history.state, '', location.pathname + location.search);
    } else {
      annotations.restoreHash();
    }
    previousScroll = scrollY;
    ready = true;
    save(true);
    refresh();
  }));
}
