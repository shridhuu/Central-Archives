const settingsKey = 'inkbound-settings';
const progressKey = 'inkbound-progress';
const root = document.body.dataset.root;
const page = document.documentElement;
const format = new Intl.NumberFormat('en-US');

function readStorage(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) || {};
  } catch {
    return {};
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Reading and settings still work for this page when browser storage is disabled.
  }
}

const themes = ['paper', 'sepia', 'night'];
const stored = readStorage(settingsKey);
const preferences = {
  theme: themes.includes(stored.theme) ? stored.theme : 'paper',
  size: Number.isInteger(stored.size) && stored.size >= 16 && stored.size <= 28 ? stored.size : 20,
};
const dialog = document.querySelector('[data-settings]');
const settingsButton = document.querySelector('[data-open-settings]');
const themeButtons = [...dialog.querySelectorAll('[data-theme-option]')];
const sizeButtons = [...dialog.querySelectorAll('[data-size-step]')];
const sizeOutput = dialog.querySelector('[data-size-output]');

function applyPreferences() {
  page.dataset.theme = preferences.theme;
  page.style.setProperty('--reading-size', `${preferences.size}px`);
  for (const button of themeButtons) {
    button.setAttribute('aria-pressed', String(preferences.theme === button.dataset.themeOption));
  }
  if (sizeOutput) sizeOutput.textContent = `${preferences.size} px`;
  for (const button of sizeButtons) {
    const nextSize = preferences.size + Number(button.dataset.sizeStep);
    button.disabled = nextSize < 16 || nextSize > 28;
  }
}

applyPreferences();
settingsButton.hidden = false;
settingsButton.addEventListener('click', () => dialog.showModal());
dialog.addEventListener('click', event => {
  if (event.target !== dialog) return;
  const bounds = dialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) {
    dialog.close();
  }
});
for (const button of themeButtons) {
  button.addEventListener('click', () => {
    preferences.theme = button.dataset.themeOption;
    applyPreferences();
    writeStorage(settingsKey, preferences);
  });
}
for (const button of sizeButtons) {
  button.addEventListener('click', () => {
    preferences.size += Number(button.dataset.sizeStep);
    applyPreferences();
    writeStorage(settingsKey, preferences);
  });
}

function isChapterNumber(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function resumeUrl(slug, records) {
  if (typeof slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return '';
  const chapter = records[slug]?.chapter;
  return isChapterNumber(chapter) ? `${root}novels/${slug}/chapter-${chapter}/#resume` : '';
}

function updateResumeLinks() {
  const progress = readStorage(progressKey);
  const records = progress.novels || {};
  const globalLink = document.querySelector('[data-global-resume]');
  const latest = resumeUrl(progress.latest, records);
  if (globalLink && latest) {
    globalLink.href = latest;
    globalLink.hidden = false;
  }
  for (const link of document.querySelectorAll('[data-resume]')) {
    const url = resumeUrl(link.dataset.resume, records);
    if (url) {
      link.href = url;
      link.firstChild.textContent = 'Continue reading ';
    }
  }
}

updateResumeLinks();
window.addEventListener('pageshow', updateResumeLinks);

const normalize = value => value.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[‘’]/g, "'").trim();

const librarySearch = document.querySelector('#library-search');
if (librarySearch) {
  const books = [...document.querySelectorAll('[data-library-book]')];
  const empty = document.querySelector('[data-library-empty]');
  const filter = () => {
    const terms = normalize(librarySearch.value).split(/\s+/).filter(Boolean);
    for (const book of books) {
      const keywords = normalize(book.dataset.libraryBook);
      book.hidden = !terms.every(term => keywords.includes(term));
    }
    empty.hidden = books.some(book => !book.hidden);
  };
  librarySearch.closest('label').hidden = false;
  librarySearch.addEventListener('input', filter);
  window.addEventListener('pageshow', filter);
  filter();
}

function setupIndex(search) {
  const size = 40;
  const rows = [...document.querySelectorAll('[data-chapter-row]')].map(element => ({
    element,
    number: Number(element.id.slice('chapter-'.length)),
    title: normalize(element.querySelector('.index-title')?.textContent || ''),
  }));
  const index = document.querySelector('.chapter-index');
  const status = document.querySelector('[data-index-status]');
  const announcement = document.querySelector('[data-index-announcement]');
  const range = document.querySelector('[data-range]');
  const pages = document.querySelector('[data-index-pages]');
  const currentRange = document.querySelector('[data-current-range]');
  const previous = pages.querySelector('[data-page-step="-1"]');
  const next = pages.querySelector('[data-page-step="1"]');
  const empty = document.querySelector('[data-index-empty]');
  const rangeCount = Math.ceil(rows.length / size);
  let group = 0;

  const label = group => {
    const first = rows[group * size].number;
    const last = rows[Math.min(rows.length, (group + 1) * size) - 1].number;
    return first === last ? format.format(first) : `${format.format(first)}–${format.format(last)}`;
  };
  for (let index = 0; index < rangeCount; index += 1) {
    range.add(new Option(`Ch. ${label(index)}`, index));
  }

  function render() {
    const query = normalize(search.value);
    const numeric = query.match(/^(?:(?:chapter|ch\.?)\s*)?(\d+)$/);
    const terms = query.split(/\s+/);
    let total = 0;
    for (const [index, row] of rows.entries()) {
      const matches = query
        ? (numeric ? row.number === Number(numeric[1]) : terms.every(term => row.title.includes(term)))
        : Math.floor(index / size) === group;
      row.element.hidden = !matches;
      if (matches) total += 1;
    }
    range.value = String(group);
    range.disabled = Boolean(query);
    pages.hidden = Boolean(query) || rangeCount <= 1;
    empty.hidden = total > 0;
    previous.disabled = group === 0;
    next.disabled = group === rangeCount - 1;
    currentRange.textContent = label(group);
    status.textContent = query
      ? `${format.format(total)} ${total === 1 ? 'result' : 'results'}`
      : `${format.format(rows.length)} chapters`;
    announcement.textContent = query ? status.textContent : `Showing chapters ${label(group)}`;
  }

  function showLinkedChapter() {
    const position = rows.findIndex(row => `#${row.element.id}` === location.hash);
    if (position < 0) {
      render();
      return;
    }
    search.value = '';
    group = Math.floor(position / size);
    render();
    requestAnimationFrame(() => rows[position].element.scrollIntoView());
  }

  search.closest('label').hidden = false;
  range.closest('label').hidden = rangeCount <= 1;
  search.addEventListener('input', render);
  range.addEventListener('change', () => {
    group = Number(range.value);
    render();
  });
  for (const button of [previous, next]) {
    button.addEventListener('click', () => {
      group += Number(button.dataset.pageStep);
      render();
      index.scrollIntoView();
    });
  }
  window.addEventListener('hashchange', showLinkedChapter);
  showLinkedChapter();
}

const chapterSearch = document.querySelector('#chapter-search');
if (chapterSearch) setupIndex(chapterSearch);

function setupReader(text) {
  const slug = document.body.dataset.novel;
  const chapter = Number(document.body.dataset.chapter);
  const progressBar = document.querySelector('[data-progress-bar]');
  let saveTimer;
  let ready = false;

  function readingDistance() {
    return Math.max(0, text.getBoundingClientRect().bottom + window.scrollY - window.innerHeight + 36);
  }

  function readingPosition() {
    const distance = readingDistance();
    return distance ? Math.min(1, Math.max(0, window.scrollY / distance)) : 0;
  }

  function save() {
    if (!ready) return;
    const records = readStorage(progressKey).novels || {};
    records[slug] = { chapter, position: readingPosition() };
    writeStorage(progressKey, { latest: slug, novels: records });
  }

  function update() {
    progressBar.style.transform = `scaleX(${readingPosition()})`;
    if (ready) {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(save, 140);
    }
  }

  const oldLocation = readStorage(progressKey).novels?.[slug];
  const shouldResume = location.hash === '#resume';
  const restore = () => {
    if (shouldResume) {
      if (oldLocation?.chapter === chapter && Number.isFinite(oldLocation.position)) {
        const position = Math.min(1, Math.max(0, oldLocation.position));
        window.scrollTo(0, position * readingDistance());
      }
      history.replaceState(history.state, '', location.pathname + location.search);
    }
    ready = true;
    update();
    save();
  };

  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  window.addEventListener('pagehide', save);
  window.addEventListener('pageshow', event => {
    if (event.persisted) update();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) save();
  });
  document.fonts.ready.then(() => requestAnimationFrame(restore));

  const turns = {
    ArrowLeft: document.querySelector('[data-turn="prev"]'),
    ArrowRight: document.querySelector('[data-turn="next"]'),
  };
  document.addEventListener('keydown', event => {
    if (dialog.open || event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
        event.shiftKey || event.target.closest('input,textarea,select,[contenteditable]') || window.getSelection()?.toString()) return;
    const link = turns[event.key];
    if (link) {
      event.preventDefault();
      location.assign(link.href);
    }
  });
}

const chapterText = document.querySelector('[data-chapter-text]');
if (chapterText) setupReader(chapterText);
