const escape = value => String(value ?? '').replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const number = value => value.toLocaleString('en-US');
const route = novel => `novels/${novel.slug}/`;
const chapterRoute = chapter => `chapter-${chapter.number}/`;
const chapterTitle = chapter => `Chapter ${chapter.number}`;
const siteName = 'Central Archives';

const icons = {
  mark: '<path d="M12 6.4c-3-2.7-6.2-3.1-9-2v13c3-1 6-.6 9 2 3-2.6 6-3 9-2v-13c-2.8-1.1-6-.7-9 2Zm0 0v13"/><path d="M6 8.2c1-.1 2 .1 3 .7m-3 3.2c1-.1 2 .1 3 .7m6-3.9c1-.6 2-.8 3-.7m-3 4.6c1-.6 2-.8 3-.7"/>',
  right: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  left: '<path d="M20 12H5m6-6-6 6 6 6"/>',
  up: '<path d="M12 20V5M6 11l6-6 6 6"/>',
  diagonal: '<path d="M6 18 18 6M8 6h10v10"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19m0-14-1.4 1.4M6.4 17.6 5 19"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
};
const icon = name => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const brand = root => `<a class="brand" href="${root}">${icon('mark')}<span>${siteName}</span></a>`;
const back = (href, label) => `<a class="back-link" href="${href}">${icon('left')} ${label}</a>`;
const cover = (root, novel, lazy = false) =>
  `<img class="book-cover" src="${root}covers/${escape(novel.cover)}" alt="${escape(novel.title)} cover"${lazy ? ' loading="lazy"' : ''} width="300" height="450">`;
const settingsButton = reader =>
  `<button class="icon-button" type="button" data-open-settings aria-label="${reader ? 'Reading settings' : 'Appearance'}" title="${reader ? 'Reading settings' : 'Appearance'}" hidden>${reader ? '<span class="type-icon" aria-hidden="true">Aa</span>' : icon('sun')}</button>`;

function header(root, reader) {
  return `<header class="site-header" id="top"><div class="wrap header-inner">
    ${brand(root)}
    <nav aria-label="Main navigation" class="header-actions">
      ${reader
        ? `<a class="header-link" href="../#chapter-${reader.chapter.number}">${icon('list')} <span>Chapters</span></a>`
        : `<a class="header-link library-link" href="${root}#library">Library</a>
           <a class="header-link" data-global-resume aria-label="Continue reading" hidden><span class="resume-label">Continue reading</span><span class="resume-short-label">Resume</span></a>`}
      ${settingsButton(reader)}
    </nav>
  </div>${reader ? '<div class="reading-progress" aria-hidden="true"><span data-progress-bar></span></div>' : ''}</header>`;
}

function footer(root) {
  return `<footer class="site-footer"><div class="wrap footer-inner">
    ${brand(root)}<a class="text-link" href="#top">Back to top ${icon('up')}</a>
  </div></footer>`;
}

function settings(reader) {
  return `<dialog class="settings" aria-labelledby="settings-title" data-settings>
    <div class="settings-heading"><h2 id="settings-title">${reader ? 'Reading settings' : 'Appearance'}</h2>
    <form method="dialog"><button class="icon-button" aria-label="Close settings">${icon('close')}</button></form></div>
    <fieldset><legend>Theme</legend><div class="theme-options">
      <button type="button" data-theme-option="paper">Paper</button>
      <button type="button" data-theme-option="sepia">Sepia</button>
      <button type="button" data-theme-option="night">Night</button>
    </div></fieldset>
    ${reader ? `<fieldset><legend>Text size</legend><div class="size-options">
      <button type="button" aria-label="Decrease text size" data-size-step="-1">A−</button>
      <output data-size-output aria-live="polite"></output>
      <button type="button" aria-label="Increase text size" data-size-step="1">A+</button>
    </div></fieldset>` : ''}
  </dialog>`;
}

function layout({ root, title, description, view, main, reader }) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${escape(description)}">
  <title>${escape(title)} · ${siteName}</title>
  <link rel="icon" href="${root}assets/mark.svg" type="image/svg+xml">
  <script>try{const pref=JSON.parse(localStorage.getItem('inkbound-settings'));if(['paper','sepia','night'].includes(pref?.theme))document.documentElement.dataset.theme=pref.theme;if(Number.isInteger(pref?.size)&&pref.size>=16&&pref.size<=28)document.documentElement.style.setProperty('--reading-size',pref.size+'px')}catch{}</script>
  <link rel="stylesheet" href="${root}assets/main.css">
  <script src="${root}assets/site.js" defer></script>
</head>
<body class="${view}" data-root="${root}"${reader ? ` data-novel="${reader.novel.slug}" data-chapter="${reader.chapter.number}"` : ''}>
  <a class="skip-link" href="#main">Skip to content</a>
  ${header(root, reader)}
  ${main}
  ${footer(root)}
  ${settings(reader)}
</body>
</html>`;
}

const stats = novel => `<p class="book-meta">${escape(novel.genre)} <span aria-hidden="true">·</span> ${number(novel.chapters.length)} chapters</p>`;
const search = (id, label, placeholder) =>
  `<label class="search" hidden>${icon('search')}<span class="sr-only">${label}</span><input id="${id}" type="search" placeholder="${placeholder}" autocomplete="off"></label>`;

export function libraryPage(novels, featured) {
  const root = './';
  const main = `<main id="main" class="wrap">
    <div class="library-intro">
      <h1>The library</h1>
      <p>An online collection of fantasy and science fiction.</p>
    </div>
    <section class="feature" aria-labelledby="featured-title">
      <div class="feature-copy">
        <h2 id="featured-title">${escape(featured.title)}</h2>
        <p class="feature-author">${escape(featured.author)}</p>
        <p class="feature-description">${escape(featured.description)}</p>
        <div class="actions">
          <a class="button button-feature" href="${route(featured)}${chapterRoute(featured.chapters[0])}" data-resume="${featured.slug}">Start reading ${icon('right')}</a>
          <a class="text-link feature-link" href="${route(featured)}">View novel ${icon('diagonal')}</a>
        </div>
      </div>
      <a class="feature-art" href="${route(featured)}">${cover(root, featured)}</a>
    </section>
    <section class="shelf" id="library" aria-labelledby="library-title">
      <div class="section-heading">
        <div><h2 id="library-title">All novels</h2><p>${number(novels.length)} titles</p></div>
        ${search('library-search', 'Search novels', 'Search novels')}
      </div>
      <div class="shelf-grid">
        ${novels.map(novel => `<article class="shelf-book" data-library-book="${escape([novel.title, novel.author, novel.genre, ...(novel.aliases || [])].join(' '))}">
          <a class="shelf-cover" href="${route(novel)}">${cover(root, novel, true)}</a>
          <div class="shelf-copy">
            <h3><a href="${route(novel)}">${escape(novel.title)}</a></h3>
            <p class="book-author">${escape(novel.author)}</p>
            ${stats(novel)}
            <a class="text-link" href="${route(novel)}">View chapters ${icon('right')}</a>
          </div>
        </article>`).join('')}
      </div>
      <p class="empty-state" data-library-empty role="status" hidden>No novels match your search.</p>
    </section>
  </main>`;
  return layout({ root, title: 'The library', description: `Read fantasy and science fiction on ${siteName}.`, view: 'library-view', main });
}

export function novelPage(novel) {
  const root = '../../';
  const main = `<main id="main" class="wrap novel-main">
    ${back(root, 'Library')}
    <div class="novel-masthead">
      <div class="novel-cover">${cover(root, novel)}</div>
      <div class="novel-copy">
        <h1>${escape(novel.title)}</h1>
        <p class="novel-author">${escape(novel.author)}</p>
        ${stats(novel)}
        <p class="novel-description">${escape(novel.description)}</p>
        <div class="actions">
          <a class="button" href="${chapterRoute(novel.chapters[0])}" data-resume="${novel.slug}">Start reading ${icon('right')}</a>
          <a class="text-link" href="#chapters">Chapter list ${icon('list')}</a>
        </div>
        ${novel.source ? `<a class="source-link" href="${escape(novel.source)}">Publisher edition ${icon('diagonal')}</a>` : ''}
      </div>
    </div>
    <section class="chapter-index" id="chapters" aria-labelledby="chapters-title">
      <div class="section-heading">
        <div><h2 id="chapters-title">Chapters</h2><p data-index-status>${number(novel.chapters.length)} chapters</p></div>
        <div class="index-filters">
          ${search('chapter-search', 'Search by chapter title or number', 'Title or chapter number')}
          <label class="range-label" hidden><span class="sr-only">Chapter range</span><select data-range></select></label>
        </div>
      </div>
      ${novel.editionNote ? `<p class="edition-note">${escape(novel.editionNote)}</p>` : ''}
      <ol class="index-list">
        ${novel.chapters.map(chapter => `<li id="chapter-${chapter.number}" value="${chapter.number}" data-chapter-row>
          <a href="${chapterRoute(chapter)}"><span class="index-number">${chapterTitle(chapter)}</span>${chapter.title ? `<span class="index-title">${escape(chapter.title)}</span>` : ''}${icon('right')}</a>
        </li>`).join('')}
      </ol>
      <p class="empty-state" data-index-empty hidden>No chapters match your search.</p>
      <div class="index-pages" data-index-pages hidden>
        <button class="button button-subtle" type="button" data-page-step="-1">${icon('left')} Previous</button>
        <span data-current-range></span>
        <button class="button button-subtle" type="button" data-page-step="1">Next ${icon('right')}</button>
      </div>
      <div class="sr-only" aria-live="polite" data-index-announcement></div>
    </section>
  </main>`;
  return layout({ root, title: novel.title, description: novel.description, view: 'novel-view', main });
}

export function chapterPage(novel, chapter, index) {
  const root = '../../../';
  const previous = novel.chapters[index - 1];
  const next = novel.chapters[index + 1];
  const heading = chapter.title || chapterTitle(chapter);
  const adjacent = (chapter, label, direction) => chapter
    ? `<a class="chapter-turn ${direction}" href="../${chapterRoute(chapter)}" rel="${direction === 'next' ? 'next' : 'prev'}" data-turn="${direction}">
       ${icon(direction === 'next' ? 'right' : 'left')}<span><small>${label}</small><strong>${escape(chapter.title || chapterTitle(chapter))}</strong></span></a>`
    : `<a class="chapter-turn ${direction}" href="../#chapters">${icon('list')}<span><small>Table of contents</small><strong>View chapters</strong></span></a>`;
  const main = `<main id="main" class="reader-main wrap">
    ${back('../', escape(novel.title))}
    <article class="reading-page">
      <header class="chapter-heading">
        ${chapter.title ? `<p class="chapter-label">${chapterTitle(chapter)}</p>` : ''}
        <h1${heading.length > 72 ? ' class="long-heading"' : ''}>${escape(heading)}</h1>
        ${chapter.credits.length ? `<p class="chapter-credits">${chapter.credits.map(escape).join('<br>')}</p>` : ''}
      </header>
      <div class="chapter-text" data-chapter-text>
        ${chapter.paragraphs.map(paragraph => `<p>${escape(paragraph)}</p>`).join('\n')}
      </div>
    </article>
    <nav class="chapter-navigation" aria-label="Chapter navigation">
      ${adjacent(previous, 'Previous chapter', 'prev')}
      ${adjacent(next, 'Next chapter', 'next')}
    </nav>
  </main>`;
  return layout({
    root, title: `${chapterTitle(chapter)}${chapter.title ? `: ${chapter.title}` : ''} · ${novel.title}`,
    description: `Read ${chapterTitle(chapter).toLowerCase()} of ${novel.title} by ${novel.author}.`,
    view: 'reader-view', main, reader: { novel, chapter },
  });
}

export function notFoundPage(basePath = '') {
  const home = /^\/(?:[\w.-]+\/)*[\w.-]+\/?$/.test(basePath) ? `${basePath.replace(/\/$/, '')}/` : '/';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Page unavailable · ${siteName}</title>
  <style>body{margin:12vh auto;width:min(86%,36rem);background:#f5f2eb;color:#221e19;font:1.15rem/1.6 Georgia,serif}h1{font-size:clamp(2.5rem,7vw,4.5rem);line-height:1.05;font-weight:400}a{color:inherit}</style></head>
  <body><main><p>${siteName}</p><h1>This page is unavailable.</h1><a href="${home}">Return to the library</a></main>
  </body></html>`;
}
