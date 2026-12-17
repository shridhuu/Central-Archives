import { bookUrl, catalog, chapterUrl, count, normalized } from './state.js';
import { loadJson } from './chapter-data.js';

function caption(label, title) {
  return title && title !== label ? label + ': ' + title : label;
}

async function chapterRows(slug) {
  try {
    return await loadJson(new URL('chapters.json.gz', bookUrl(slug)));
  } catch {
    // The offline shell includes chapter numbers even for older downloads.
    const book = (await catalog()).find(item => item.slug === slug);
    return book.chapters.map(number => [number, book.labels?.[number]]);
  }
}

export function setupChapterMenu(slug, canonical) {
  const header = document.querySelector('.header-inner');
  const trigger = header.querySelector('[data-reader-index]');
  const book = document.querySelector('.reader-main > .back-link');
  const trail = document.createElement('nav');
  trail.className = 'reader-location';
  trail.setAttribute('aria-label', 'Reading location');
  trail.innerHTML = `<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>
    <button type="button" data-current-chapter><span></span></button>`;
  book.textContent = book.textContent.trim();
  book.title = book.textContent;
  book.className = 'reader-book';
  trail.prepend(book);
  const current = trail.querySelector('button');
  header.querySelector('.brand').after(trail);

  // Keep the mobile support links visible at the top without pinning a
  // third row above the reading area throughout the chapter.
  const support = header.querySelector('.header-support');
  const narrow = matchMedia('(max-width: 54rem)');
  function placeSupport() {
    support.classList.toggle('wrap', narrow.matches);
    if (narrow.matches) header.parentElement.after(support);
    else header.append(support);
  }
  narrow.addEventListener('change', placeSupport);
  placeSupport();

  const panel = document.createElement('nav');
  panel.className = 'chapter-menu';
  panel.id = 'reader-chapters';
  panel.hidden = true;
  panel.tabIndex = -1;
  panel.setAttribute('aria-label', 'Chapter list');
  panel.innerHTML = `
    <div class="chapter-menu-heading">
      <strong>Chapters</strong><span class="small-note" role="status"></span>
      <button type="button" class="icon-button" aria-label="Close chapter list">
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 5 14 14M5 19 19 5" stroke="currentColor" stroke-width="1.7"/></svg>
      </button>
    </div>
    <input type="search" aria-label="Find a chapter by title or number" placeholder="Title or chapter number" autocomplete="off">
    <div class="chapter-menu-list"></div>`;
  const main = document.querySelector('.reader-main');
  const siteHeader = header.parentElement;
  const list = panel.querySelector('.chapter-menu-list');
  const search = panel.querySelector('input');
  const status = panel.querySelector('[role="status"]');
  const isOpen = () => !panel.hidden;
  let opener;
  let active;
  let rows;
  let loading;
  let selected;

  // Keep the controls in view between the narrator and the page footer.
  function fitPanel() {
    if (narrow.matches || !isOpen()) return;
    const top = siteHeader.offsetHeight;
    const bottom = Math.min(innerHeight, main.getBoundingClientRect().bottom);
    panel.style.setProperty('--reader-header-height', top + 'px');
    panel.style.setProperty('--panel-space', (bottom - top) + 'px');
  }

  function placePanel() {
    if (narrow.matches) siteHeader.append(panel);
    else main.prepend(panel);
    fitPanel();
    if (isOpen()) select(!search.value);
  }
  narrow.addEventListener('change', placePanel);
  placePanel();
  new ResizeObserver(fitPanel).observe(siteHeader);
  window.addEventListener('resize', fitPanel);

  function select(center) {
    selected?.removeAttribute('aria-current');
    selected = rows?.find(row => row.number === active)?.link;
    if (!selected) return;
    selected.setAttribute('aria-current', 'page');
    if (center && !selected.hidden) {
      list.scrollTop = selected.offsetTop - (list.clientHeight - selected.offsetHeight) / 2;
    }
  }

  function filter() {
    if (!rows) return;
    const query = normalized(search.value).replace(/(\d),(?=\d{3}\b)/g, '$1');
    const numeric = query.match(/^(?:(?:chapter|ch\.?)\s*)?(\d+(?:\.\d+)?)$/);
    const terms = query.split(/\s+/);
    let matches = 0;
    for (const row of rows) {
      const show = numeric ? row.display === Number(numeric[1]) : terms.every(term => row.text.includes(term));
      if (row.link.hidden !== !show) row.link.hidden = !show;
      if (show) matches++;
    }
    status.textContent = !matches ? 'No matches' : query ? count(matches) + ' of ' + count(rows.length) : count(rows.length);
    list.scrollTop = 0;
    select(!query);
  }

  async function load() {
    if (loading) return;
    loading = true;
    status.textContent = 'Loading…';
    try {
      const chapters = await chapterRows(slug);
      const fragment = document.createDocumentFragment();
      rows = chapters.map(([number, name, title]) => {
        const label = name || 'Chapter ' + number;
        const link = document.createElement('a');
        link.href = chapterUrl(slug, number);
        const tag = document.createElement('span');
        tag.textContent = label;
        link.append(tag);
        if (title && title !== label) link.append(document.createTextNode(title));
        fragment.append(link);
        const display = Number(label.match(/(?:^|· )Chapter (\d+(?:\.\d+)?)$/i)?.[1] ?? number);
        return { number, display, link, text: normalized(caption(label, title)) };
      });
      list.replaceChildren(fragment);
      if (isOpen()) filter();
    } catch {
      status.textContent = 'Unable to load chapters';
      const retry = document.createElement('button');
      retry.className = 'button button-subtle';
      retry.textContent = 'Try again';
      retry.onclick = load;
      list.replaceChildren(retry);
    } finally {
      loading = false;
    }
  }

  function setOpen(open) {
    // Reflowing a long chapter can move the current passage by several screens.
    const top = siteHeader.getBoundingClientRect().bottom;
    const anchor = scrollY > 0 && [...main.querySelectorAll('.chapter-heading, .reader-tools, .chapter-text p, .chapter-navigation')]
      .find(node => node.getBoundingClientRect().bottom > top);
    const offset = anchor && anchor.getBoundingClientRect().top - top;
    panel.hidden = !open;
    for (const button of document.querySelectorAll('[aria-controls="reader-chapters"]')) {
      button.setAttribute('aria-expanded', String(open));
    }
    if (anchor) {
      scrollBy(0, anchor.getBoundingClientRect().top - siteHeader.getBoundingClientRect().bottom - offset);
    }
    if (open) {
      fitPanel();
      window.addEventListener('scroll', fitPanel, { passive: true });
    } else {
      window.removeEventListener('scroll', fitPanel);
    }
  }

  function close(restore = false) {
    if (!isOpen()) return;
    setOpen(false);
    if (restore) opener.focus({ preventScroll: true });
  }

  function bind(button) {
    button.setAttribute('aria-controls', panel.id);
    button.setAttribute('aria-expanded', String(isOpen()));
    button.addEventListener('click', event => {
      event.preventDefault();
      if (isOpen()) return close();
      opener = button;
      setOpen(true);
      search.value = '';
      if (rows) filter();
      else load();
      (event.detail && matchMedia('(pointer: coarse)').matches ? panel : search).focus({ preventScroll: true });
    });
  }
  bind(current);
  bind(trigger);
  panel.querySelector('button').addEventListener('click', () => close(true));
  search.addEventListener('input', filter);
  panel.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (link === selected) event.preventDefault();
    close(link === selected);
  });
  panel.addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target === search && search.value.trim()) {
      list.querySelector('a:not([hidden])')?.click();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const links = [...list.querySelectorAll('a:not([hidden])')];
      const index = links.indexOf(event.target);
      const target = index < 0 ? (links.includes(selected) ? selected : links[0])
        : links[index + (event.key === 'ArrowDown' ? 1 : -1)];
      (target || search).focus();
    }
  });
  document.addEventListener('keydown', event => {
    if (isOpen() && event.key === 'Escape' && !document.querySelector('dialog[open]')) {
      event.preventDefault();
      close(true);
    }
  });

  function addHeading(node) {
    for (const heading of node.querySelectorAll('.chapter-heading :is(h1,h2,.chapter-label)')) {
      const button = document.createElement('button');
      button.type = 'button';
      button.title = 'Browse chapters';
      button.textContent = heading.textContent;
      heading.replaceChildren(button);
      bind(button);
    }
  }

  function setActive(entry) {
    active = canonical(entry.number);
    const text = caption(entry.node.dataset.label || 'Chapter ' + entry.number, entry.title);
    current.querySelector('span').textContent = text;
    current.title = text;
    if (isOpen()) select(!search.value);
    return text;
  }

  return { addHeading, setActive, isOpen };
}
