import { assetQuery } from './assets.mjs';

const escape = value => String(value ?? '').replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const number = value => value.toLocaleString('en-US');
const route = novel => `novels/${novel.slug}/`;
const chapterRoute = chapter => `chapter-${chapter.number}/`;
const chapterTitle = chapter => chapter.label || `Chapter ${chapter.number}`;
const siteName = 'Central Archives';
const libraryTitle = `${siteName} | Read Web Novels Online`;
const synopsisSentences = new Intl.Segmenter('en', { granularity: 'sentence' });
export const siteUrl = 'https://shridhuu.github.io/Central-Archives/';
const libraryImage = {
  path: 'assets/library-preview.jpg',
  alt: 'Central Archives wordmark beside the covers of Renegade Immortal, Swallowed Star, and The King’s Avatar.',
};

function pageMetadata({ title, description, socialDescription = description, path, image, type = 'website' }) {
  const url = new URL(path, siteUrl).href;
  return `<meta name="description" content="${escape(description)}">
  <link rel="canonical" href="${url}">
  ${path ? `<meta property="og:site_name" content="${siteName}">` : ''}
  <meta property="og:type" content="${type}">
  <meta property="og:url" content="${url}">
  <meta property="og:title" content="${escape(title)}">
  <meta property="og:description" content="${escape(socialDescription)}">
  <meta property="og:image" content="${new URL(image.path, siteUrl).href}">
  ${image === libraryImage ? '<meta property="og:image:width" content="1200">\n  <meta property="og:image:height" content="630">' : ''}
  <meta property="og:image:alt" content="${escape(image.alt)}">
  <meta name="twitter:card" content="${image === libraryImage ? 'summary_large_image' : 'summary'}">
  <meta name="twitter:image:alt" content="${escape(image.alt)}">`;
}

const coverImage = novel => ({ path: `covers/${novel.cover}`, alt: novel.coverAlt });
const chapterDescription = (novel, chapter) => `Read ${chapterTitle(chapter)} of ${novel.title} by ${novel.author}.`;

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
const communityLinks = (prominent = false) =>
  `<a class="${prominent ? 'button button-outline' : 'text-link'}" href="https://discord.gg/FsVrXBJwmQ">${prominent ? 'Discord' : 'Join Discord'} ${icon('diagonal')}</a>
      <a class="${prominent ? 'button' : 'text-link'}" href="https://shridhuu.github.io/Donations/index.html">Donate ${icon('diagonal')}</a>`;
const brand = root => `<a class="brand" href="${root}">${icon('mark')}<span>${siteName}</span></a>`;
const back = (href, label) => `<a class="back-link" href="${href}">${icon('left')} ${label}</a>`;
const cover = (root, novel, lazy = false) =>
  `<img class="book-cover" src="${root}covers/${escape(novel.cover)}" alt="${escape(novel.coverAlt)}"${lazy ? ' loading="lazy"' : ''} width="300" height="450">`;
const settingsButton = reader =>
  `<button class="icon-button" type="button" data-open-settings aria-label="${reader ? 'Reading settings' : 'Appearance'}" title="${reader ? 'Reading settings' : 'Appearance'}" hidden>${reader ? '<span class="type-icon" aria-hidden="true">Aa</span>' : icon('sun')}</button>`;

function header(root, reader) {
  return `<header class="site-header" id="top"><div class="wrap header-inner">
    ${brand(root)}
    <nav aria-label="Main navigation" class="header-actions">
      ${reader
        ? `<a class="header-link" data-reader-index href="../#chapter-${reader.chapter.number}">${icon('list')} <span>Chapters</span></a>`
        : `<a class="header-link library-link" href="${root}#library">Library</a>
           <a class="header-link" href="${root}my-shelf/">My Shelf</a>
           <a class="header-link" data-global-resume aria-label="Continue reading" hidden><span class="resume-label">Continue reading</span><span class="resume-short-label">Resume</span></a>`}
      ${settingsButton(reader)}
    </nav>
    <nav class="header-support" aria-label="Community and support">${communityLinks(true)}</nav>
  </div>${reader ? '<div class="reading-progress" aria-hidden="true"><span data-progress-bar></span></div>' : ''}</header>`;
}

function footer(root, reader) {
  return `<footer class="site-footer"><div class="wrap footer-inner">
    ${brand(root)}
    <nav class="footer-links" aria-label="Archive">
      <a class="text-link" href="${root}updates/">New additions</a>
      ${reader ? '' : communityLinks()}
      <a class="text-link" href="#top">Back to top ${icon('up')}</a>
    </nav>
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
    </div></fieldset>
    <div class="settings-options">
      ${select('spacing', 'Line spacing', [['compact', 'Compact'], ['comfortable', 'Comfortable'], ['relaxed', 'Relaxed']])}
      ${select('width', 'Text width', [['narrow', 'Narrow'], ['standard', 'Standard'], ['wide', 'Wide']])}
      <label class="check-option"><input type="checkbox" data-setting="focus"> Focus mode</label>
      <label class="check-option"><input type="checkbox" data-setting="continuous"> Continuous reading</label>
    </div>` : ''}
  </dialog>`;
}

function layout({ root, title, description, socialDescription, path = '', image = libraryImage, type, view, main, reader }) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${pageMetadata({ title, description, socialDescription, path, image, type })}
  <title>${escape(title)}${path ? ` · ${siteName}` : ''}</title>
  <link rel="icon" href="${root}assets/mark.svg" type="image/svg+xml">
  <link rel="alternate" type="application/rss+xml" title="Central Archives additions" href="${root}feed.xml">
  <script>try{const pref=JSON.parse(localStorage.getItem('central-archives-reading-v1'))?.settings||JSON.parse(localStorage.getItem('inkbound-settings'));if(['paper','sepia','night'].includes(pref?.theme))document.documentElement.dataset.theme=pref.theme;if(Number.isInteger(pref?.size)&&pref.size>=16&&pref.size<=28)document.documentElement.style.setProperty('--reading-size',pref.size+'px')}catch{}</script>
  <link rel="stylesheet" href="${root}assets/main.css${assetQuery}">
  <script type="module" src="${root}assets/site.js${assetQuery}"></script>
</head>
<body class="${view}" data-root="${root}"${reader ? ` data-novel="${reader.novel.slug}" data-chapter="${reader.chapter.number}"` : ''}>
  <a class="skip-link" href="#main">Skip to content</a>
  ${header(root, reader)}
  ${main}
  ${footer(root, reader)}
  ${settings(reader)}
</body>
</html>`;
}

const stats = novel => `<p class="book-meta">${escape(novel.genre)} <span aria-hidden="true">·</span> ${number(novel.chapters.length)} chapters</p>`;
const search = (id, label, placeholder) =>
  `<label class="search" hidden>${icon('search')}<span class="sr-only">${label}</span><input id="${id}" type="search" placeholder="${placeholder}" autocomplete="off"></label>`;
const select = (setting, label, options) => `<label class="field">${label}<select data-setting="${setting}">
  ${options.map(([value, name]) => `<option value="${escape(value)}">${escape(name)}</option>`).join('')}
</select></label>`;
const shelfOptions = [['', 'Save to shelf'], ['planned', 'Plan to read'], ['reading', 'Reading'], ['finished', 'Finished']];
const filter = (name, label, options) => select(name, label, options);
const action = (name, label) => `<button type="button" class="button button-subtle" data-${name}>${label}</button>`;

export function libraryPage(novels, featured) {
  const root = './';
  const main = `<main id="main" class="wrap">
    <div class="library-intro">
      <h1>The library</h1>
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
      <a class="feature-art" href="${route(featured)}" aria-label="View ${escape(featured.title)}">${cover(root, featured)}</a>
    </section>
    <section class="continue-section" aria-labelledby="continue-title" data-continue hidden>
      <div class="section-heading"><h2 id="continue-title">Continue reading</h2><a class="text-link" href="my-shelf/">My Shelf ${icon('right')}</a></div>
      <ul class="continue-list" data-continue-list></ul>
    </section>
    <section class="shelf" id="library" aria-labelledby="library-title">
      <div class="section-heading">
        <div><h2 id="library-title">All novels</h2><p data-library-count aria-live="polite">${number(novels.length)} titles</p></div>
        ${search('library-search', 'Search novels', 'Search novels')}
      </div>
      <div class="filter-row" data-library-controls hidden>
        ${filter('sort', 'Sort by', [['archive','Archive order'],['az','Title A–Z'],['za','Title Z–A'],['added','Recently added'],['read','Last read'],['length','Most chapters']])}
        ${filter('author', 'Author', [['','All authors'], ...[...new Set(novels.map(book => book.author))].sort().map(author => [author, author])])}
        ${filter('genre', 'Genre', [['','All genres'], ...[...new Set(novels.map(book => book.genre))].sort().map(genre => [genre, genre])])}
        ${filter('status', 'Reading status', [['','All statuses'], ...shelfOptions.slice(1)])}
      </div>
      <div class="shelf-grid" data-library-grid>
        ${novels.map(novel => `<article class="shelf-book" data-book="${novel.slug}" data-title="${escape(novel.title)}" data-author="${escape(novel.author)}" data-genre="${escape(novel.genre)}" data-count="${novel.chapters.length}" data-added="${novel.added || 0}" data-library-book="${escape([novel.title, novel.author, novel.genre, ...(novel.aliases ?? []), ...(novel.authorAliases ?? [])].join(' '))}">
          <a class="shelf-cover" href="${route(novel)}" aria-label="View ${escape(novel.title)}">${cover(root, novel, true)}</a>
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
  const description = 'Browse web novels by title, author, or genre and read them chapter by chapter.';
  return layout({ root, title: libraryTitle, description, view: 'library-view', main });
}

export function novelPage(novel) {
  const root = '../../';
  const [opening] = synopsisSentences.segment(novel.description);
  const main = `<main id="main" class="wrap novel-main" data-novel-index="${novel.slug}"${Object.keys(novel.chapterAliases).length ? ` data-chapter-aliases="${escape(JSON.stringify(novel.chapterAliases))}"` : ''}>
    ${back(root, 'Library')}
    <div class="novel-masthead">
      <div class="novel-cover">${cover(root, novel)}</div>
      <div class="novel-copy">
        <h1>${escape(novel.title)}</h1>
        <p class="novel-author">${escape(novel.author)}</p>
        ${stats(novel)}
        ${novel.aliases?.length ? `<dl class="novel-aliases"><dt>Also known as</dt><dd>${novel.aliases.map(escape).join(' · ')}</dd></dl>` : ''}
        <p class="novel-description">${escape(novel.description)}</p>
        <div class="actions">
          <a class="button" href="${chapterRoute(novel.chapters[0])}" data-resume="${novel.slug}">Start reading ${icon('right')}</a>
          <a class="text-link" href="#chapters">Chapter list ${icon('list')}</a>
          <a class="text-link" data-listen-resume hidden>Resume listening ${icon('right')}</a>
        </div>
        <div class="shelf-actions" data-novel-shelf hidden>
          ${select('book-status', 'My Shelf', shelfOptions)}
          ${action('pin-book', 'Pin novel')}
          <p class="small-note" data-finished-count></p>
        </div>
        ${novel.related?.length ? `<div class="series-links">${novel.related.map(book => `<a class="text-link" href="../${book.slug}/">${escape(book.label)} ${icon('right')}</a>`).join('')}</div>` : ''}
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
      <div class="filter-row index-options" data-index-options hidden>
        ${filter('chapter-status', 'Show', [['','All chapters'],['unread','Unread'],['read','Read'],['bookmarked','Bookmarked']])}
        ${novel.volumes?.length ? filter('volume', 'Jump to', [['','Book or volume'], ...novel.volumes.map(volume => [volume.start, volume.label])]) : ''}
        <a class="text-link" data-next-unread hidden>Next unread ${icon('right')}</a>
      </div>
      <details class="text-search" data-text-search hidden>
        <summary>Search chapter text</summary>
        <form class="text-search-form">
          <label class="field">Search this novel<input type="search" name="query" maxlength="120" required placeholder="Find a name, phrase, or quote"></label>
          <label class="field">Search in<select name="scope"><option value="read">Read chapters</option><option value="all">Whole novel, including spoilers</option></select></label>
          <button class="button" type="submit">Search text</button>
        </form>
        <p class="small-note" role="status" data-text-search-status></p>
        <ol class="text-results" data-text-results></ol>
      </details>
      <ol class="index-list">
        ${novel.chapters.map(chapter => `<li id="chapter-${chapter.number}" value="${chapter.number}" data-chapter-row${chapter.displayNumber ? ` data-display-number="${chapter.displayNumber}"` : ''}>
          <a href="${chapterRoute(chapter)}"><span class="index-number">${escape(chapterTitle(chapter))}<span class="index-state" data-chapter-state></span></span>${chapter.title && chapter.title !== chapterTitle(chapter) ? `<span class="index-title">${escape(chapter.title)}</span>` : ''}${icon('right')}</a>
        </li>`).join('')}
      </ol>
      <p class="empty-state" data-index-empty hidden>No chapters match your search.</p>
      <div class="index-pages" data-index-pages hidden>
        <button class="button button-subtle" type="button" data-page-step="-1">${icon('left')} Previous</button>
        <span data-current-range></span>
        <button class="button button-subtle" type="button" data-page-step="1">Next ${icon('right')}</button>
      </div>
      <div class="sr-only" aria-live="polite" data-index-announcement></div>
      ${novel.titleSource ? `<p class="small-note chapter-title-credit">Chapter titles adapted from <a href="${escape(novel.titleSource.url)}">${escape(novel.titleSource.name)}</a> (<a href="${escape(novel.titleSource.licenseUrl)}">${escape(novel.titleSource.license)}</a>).</p>` : ''}
    </section>
  </main>`;
  return layout({
    root, title: novel.title, description: novel.description, path: route(novel), image: coverImage(novel), type: 'book',
    socialDescription: `${novel.author} · ${novel.genre}. ${opening.segment.trim()}`,
    view: 'novel-view', main,
  });
}

export function chapterPage(novel, chapter, index, translation = '') {
  const root = '../../../';
  const previous = novel.chapters[index - 1];
  const next = novel.chapters[index + 1];
  const heading = chapter.title || chapterTitle(chapter);
  const caption = chapterTitle(chapter);
  const issue = new URL('https://github.com/shridhuu/Central-Archives/issues/new');
  issue.searchParams.set('title', `${novel.title} — ${chapterTitle(chapter)}`);
  issue.searchParams.set('body', `Page: ${siteUrl}${route(novel)}${chapterRoute(chapter)}\n\nWhat needs fixing?\n`);
  const adjacent = (chapter, label, direction) => chapter
    ? `<a class="chapter-turn ${direction}" href="../${chapterRoute(chapter)}" rel="${direction === 'next' ? 'next' : 'prev'}" data-turn="${direction}">
       ${icon(direction === 'next' ? 'right' : 'left')}<span><small>${label}${chapter.label ? ` · ${escape(chapter.label)}` : ''}</small><strong>${escape(chapter.title || chapterTitle(chapter))}</strong></span></a>`
    : `<a class="chapter-turn ${direction}" href="../#chapters">${icon('list')}<span><small>Table of contents</small><strong>View chapters</strong></span></a>`;
  const main = `<main id="main" class="reader-main wrap">
    ${back('../', escape(novel.title))}
    <div data-reader-stream${Object.keys(novel.chapterAliases).length ? ` data-chapter-aliases="${escape(JSON.stringify(novel.chapterAliases))}"` : ''}>
    <section data-reader-entry data-number="${chapter.number}" data-title="${escape(heading)}"${chapter.label ? ` data-label="${escape(chapter.label)}"` : ''}>
    <article class="reading-page">
      <header class="chapter-heading">
        ${heading !== caption ? `<p class="chapter-label">${escape(caption)}</p>` : ''}
        <h1${heading.length > 72 ? ' class="long-heading"' : ''}>${escape(heading)}</h1>
        ${chapter.credits.length ? `<p class="chapter-credits">${chapter.credits.map(escape).join('<br>')}</p>` : ''}
      </header>
      <div class="reader-tools" data-reader-tools hidden>
        ${action('bookmark', 'Bookmark')}
        ${action('read-aloud', 'Read aloud')}
        <button type="button" class="button button-subtle" data-offline hidden>Save offline</button>
        ${translation ? `<label class="field" hidden>Reading language<select data-reading-language>
          <option value="english">English</option>
          <option value="bilingual">English + 中文</option>
          <option value="pinyin">English + 中文 + Pinyin</option>
        </select></label><span class="small-note" data-language-status role="status"></span>` : ''}
        <span class="small-note" data-reader-status role="status"></span>
      </div>
      <div class="chapter-text" data-chapter-text>
        ${chapter.paragraphs.map((paragraph, i) => `<p data-paragraph="${i}">${escape(paragraph)}</p>`).join('\n')}
      </div>
      ${translation ? `<script type="application/${translation === true ? 'json' : 'octet-stream'}" data-chapter-translation>${translation === true ? '' : translation}</script>` : ''}
      <div class="reader-end">
        <button type="button" class="button button-subtle" data-mark-read hidden>Mark as read</button>
        <a class="source-link" href="${escape(issue.href)}">Report a chapter issue ${icon('diagonal')}</a>
        ${!next && novel.related?.some(book => book.next) ? novel.related.filter(book => book.next).map(book => `<a class="text-link" href="../../${book.slug}/">${escape(book.label)} ${icon('right')}</a>`).join('') : ''}
      </div>
    </article>
    <nav class="chapter-navigation" aria-label="Chapter navigation">
      ${adjacent(previous, 'Previous chapter', 'prev')}
      ${adjacent(next, 'Next chapter', 'next')}
    </nav>
    <nav class="chapter-links" aria-label="Chapter community and support">${communityLinks()}</nav>
    </section>
    </div>
    <p class="stream-status small-note" data-reader-tail role="status"></p>
    <button class="button selection-button" type="button" data-highlight-selection hidden>Highlight selection</button>
    <dialog class="settings" data-passage-editor aria-labelledby="passage-title">
      <form data-passage-form>
        <h2 id="passage-title" data-passage-title>Bookmark</h2>
        <blockquote class="passage-quote" data-passage-quote hidden></blockquote>
        <label class="field">Private note <span class="small-note">(optional)</span><textarea name="note" maxlength="1000" rows="3"></textarea></label>
        <div class="dialog-actions"><button type="submit" class="button">Save</button>${action('remove-passage', 'Remove')}${action('close-passage', 'Cancel')}</div>
      </form>
    </dialog>
    <dialog class="settings" data-speech aria-labelledby="speech-title">
      <div class="settings-heading"><h2 id="speech-title">Read aloud</h2><form method="dialog"><button class="icon-button" aria-label="Close read aloud">${icon('close')}</button></form></div>
      <label class="field">Voice<select data-voice><option value="">System default</option></select></label>
      <label class="field">Speed<select data-speed><option value="0.75">0.75×</option><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="1.75">1.75×</option></select></label>
      <div class="dialog-actions">${action('play-speech', 'Play')}${action('pause-speech', 'Pause')}${action('stop-speech', 'Stop')}</div>
      <p class="small-note" data-speech-status role="status"></p>
    </dialog>
  </main>`;
  return layout({
    root, title: `${caption}${heading !== caption ? `: ${heading}` : ''} · ${novel.title}`,
    description: chapterDescription(novel, chapter), path: route(novel) + chapterRoute(chapter), image: coverImage(novel),
    view: 'reader-view', main, reader: { novel, chapter },
  });
}

export function chapterShell(novel, chapter, index, bundle) {
  const heading = chapter.title || chapterTitle(chapter);
  const previous = novel.chapters[index - 1];
  const next = novel.chapters[index + 1];
  const adjacent = (entry, rel) => entry ? `<link rel="${rel}" href="../${chapterRoute(entry)}">` : '';
  const title = heading === chapterTitle(chapter) ? `${heading} · ${novel.title}` : `${chapterTitle(chapter)}: ${heading} · ${novel.title}`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(title)} · ${siteName}</title>
${pageMetadata({ title, description: chapterDescription(novel, chapter), path: route(novel) + chapterRoute(chapter), image: coverImage(novel) })}
<link rel="stylesheet" href="../../../assets/main.css${assetQuery}">
<link rel="icon" href="../../../assets/mark.svg">
${adjacent(previous, 'prev')}${adjacent(next, 'next')}
<meta name="chapter-bundle" content="../search/${escape(bundle)}" data-number="${chapter.number}">
<script type="module" src="../../../assets/chapter-loader.js${assetQuery}"></script>
</head><body><main class="wrap"><p><a href="../#chapters">${escape(novel.title)}</a></p><h1>${escape(heading)}</h1>
<p data-chapter-loading role="status"></p><noscript><p>Enable JavaScript to open this chapter.</p></noscript></main></body></html>`;
}

export function shelfPage() {
  const root = '../';
  const main = `<main id="main" class="wrap shelf-page" data-personal-shelf>
    ${back(root, 'Library')}
    <div class="library-intro"><h1>My Shelf</h1><p>Your saved novels and reading activity.</p></div>
    <noscript><p>Enable JavaScript to view the reading data stored in this browser.</p></noscript>
    <section class="personal-group" aria-labelledby="saved-heading">
      <div class="section-heading"><h2 id="saved-heading">Saved novels</h2>
        <div data-shelf-filter hidden>${filter('shelf-status', 'Reading status', [['', 'All statuses'], ...shelfOptions.slice(1)])}</div>
      </div>
      <div class="personal-books" data-personal-books></div>
      <p class="small-note" data-shelf-empty><a href="../#library">Browse the library</a> to save a novel.</p>
    </section>
    <section class="personal-group" aria-labelledby="reading-heading">
      <div class="section-heading"><h2 id="reading-heading">Reading history</h2></div>
      <ul class="activity-list" data-history></ul><p class="small-note" data-history-empty>Chapters you open will appear here.</p>
    </section>
    <div class="personal-collections">
      <section class="personal-group" aria-labelledby="bookmarks-heading"><h2 id="bookmarks-heading">Bookmarks</h2><ul class="activity-list" data-bookmarks></ul><p class="small-note" data-bookmarks-empty>Bookmark a chapter to revisit it here.</p></section>
      <section class="personal-group" aria-labelledby="highlights-heading"><h2 id="highlights-heading">Highlights</h2><ul class="activity-list" data-highlights></ul><p class="small-note" data-highlights-empty>Select a passage in the reader to highlight it.</p></section>
      <section class="personal-group" aria-labelledby="offline-heading" data-offline-shelf hidden><h2 id="offline-heading">Offline chapters</h2><ul class="activity-list" data-offline-list></ul><p class="small-note" data-offline-empty>Save a chapter in the reader to open it offline.</p></section>
    </div>
    <section class="personal-group" aria-labelledby="backup-heading" data-backup hidden>
      <h2 id="backup-heading">Reading data</h2>
      <p class="small-note">Keep a copy of your reading activity, bookmarks, and settings. Restoring a backup adds its saved entries to this browser.</p>
      <div class="dialog-actions">${action('export-backup', 'Export backup')}<label class="field file-field">Restore backup<input type="file" accept=".json,application/json" data-import-backup></label></div>
      <p class="small-note" data-backup-status role="status"></p>
    </section>
  </main>`;
  return layout({ root, title: 'My Shelf', description: 'Find your bookmarks, highlights, and saved chapters on Central Archives.', path: 'my-shelf/', view: 'personal-view', main });
}

export function updatesPage(releases) {
  const root = '../';
  const main = `<main id="main" class="wrap updates-page">
    ${back(root, 'Library')}
    <div class="library-intro"><h1>New additions</h1><a class="text-link" href="../feed.xml">Follow via RSS ${icon('diagonal')}</a></div>
    ${releases.length ? `<ol class="release-list">${releases.map(release => `<li>
      <time datetime="${escape(release.date)}">${escape(new Date(release.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }))}</time>
      <div><h2><a href="../${route(release)}">${escape(release.title)}</a></h2><p>${number(release.count)} ${release.count === 1 ? 'chapter' : 'chapters'} added</p></div>
      <a class="text-link" href="../${route(release)}chapter-${release.first}/">Read ${escape(release.firstLabel || `chapter ${release.first}`)} ${icon('right')}</a>
    </li>`).join('')}</ol>` : '<p class="empty-state">Published additions will appear here.</p>'}
  </main>`;
  return layout({ root, title: 'New additions', description: 'See which novels and chapters have landed on Central Archives, and follow new arrivals by RSS.', path: 'updates/', view: 'updates-view', main });
}

export function notFoundPage(basePath = '') {
  const home = /^\/(?:[\w.-]+\/)*[\w.-]+\/?$/.test(basePath) ? `${basePath.replace(/\/$/, '')}/` : '/';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Page unavailable · ${siteName}</title>
  <style>body{margin:12vh auto;width:min(86%,36rem);background:#f5f2eb;color:#221e19;font:1.15rem/1.6 Georgia,serif}h1{font-size:clamp(2.5rem,7vw,4.5rem);line-height:1.05;font-weight:400}a{color:inherit}</style></head>
  <body><main><p>${siteName}</p><h1>This page is unavailable.</h1><a href="${home}">Return to the library</a></main>
  </body></html>`;
}
