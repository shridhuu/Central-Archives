import { chapterUrl, change, recentSpots, state } from './state.js';
import { setupLibrary, setupNovel, setupShelf } from './library.js';
import { setupReader } from './reader.js';

const page = document.documentElement;
const dialog = document.querySelector('[data-settings]');
const openSettings = document.querySelector('[data-open-settings]');
const nightToggle = document.querySelector('[data-night-toggle]');
let lightTheme = 'paper';
const reader = document.body.classList.contains('reader-view');

function applyPreferences() {
  const prefs = state().settings;
  page.dataset.theme = prefs.theme;
  if (nightToggle) {
    const night = prefs.theme === 'night';
    if (!night) lightTheme = prefs.theme;
    nightToggle.setAttribute('aria-pressed', String(night));
    nightToggle.title = night ? 'Turn off night mode' : 'Turn on night mode';
    nightToggle.hidden = false;
  }
  page.dataset.spacing = prefs.spacing;
  page.dataset.width = prefs.width;
  page.classList.toggle('focus-reading', reader && prefs.focus);
  page.style.setProperty('--reading-size', prefs.size + 'px');
  for (const button of dialog.querySelectorAll('[data-theme-option]')) {
    button.setAttribute('aria-pressed', String(prefs.theme === button.dataset.themeOption));
  }
  for (const button of dialog.querySelectorAll('[data-size-step]')) {
    const next = prefs.size + Number(button.dataset.sizeStep);
    button.disabled = next < 16 || next > 28;
  }
  const output = dialog.querySelector('[data-size-output]');
  if (output) output.textContent = prefs.size + ' px';
  for (const control of dialog.querySelectorAll('[data-setting]')) {
    const value = prefs[control.dataset.setting];
    if (control.type === 'checkbox') control.checked = value;
    else control.value = value;
  }
}

function setPreference(name, value) {
  change(s => { s.settings[name] = value; });
  applyPreferences();
  document.dispatchEvent(new Event('reader-preferences'));
}

function updateResumeLinks() {
  const current = state();
  const global = document.querySelector('[data-global-resume]');
  const latest = recentSpots(current)[0];
  if (global) {
    if (latest) global.href = chapterUrl(latest[0], latest[1].chapter, '#resume');
    global.hidden = !latest;
  }
  for (const link of document.querySelectorAll('[data-resume]')) {
    link.dataset.start ||= link.getAttribute('href');
    const slug = link.dataset.resume;
    const spot = current.spots[slug];
    link.href = spot ? chapterUrl(slug, spot.chapter, '#resume') : link.dataset.start;
    link.firstChild.textContent = spot ? 'Continue reading ' : 'Start reading ';
  }
}

openSettings.hidden = false;
nightToggle?.addEventListener('click', () => {
  setPreference('theme', page.dataset.theme === 'night' ? lightTheme : 'night');
});
openSettings.addEventListener('click', () => dialog.showModal());
dialog.addEventListener('click', event => {
  const bounds = dialog.getBoundingClientRect();
  if (event.target === dialog && (event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom)) dialog.close();
});
dialog.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (button?.dataset.themeOption) setPreference('theme', button.dataset.themeOption);
  if (button?.dataset.sizeStep) setPreference('size', state().settings.size + Number(button.dataset.sizeStep));
});
dialog.addEventListener('change', event => {
  const control = event.target;
  if (control.dataset.setting) setPreference(control.dataset.setting, control.type === 'checkbox' ? control.checked : control.value);
});

function refreshChrome() {
  applyPreferences();
  updateResumeLinks();
}

refreshChrome();
window.addEventListener('pageshow', refreshChrome);
window.addEventListener('storage', refreshChrome);
document.addEventListener('reading-data-restored', refreshChrome);

const grid = document.querySelector('[data-library-grid]');
const novel = document.querySelector('[data-novel-index]');
const shelf = document.querySelector('[data-personal-shelf]');
if (grid) setupLibrary(grid);
if (novel) setupNovel(novel);
if (shelf) setupShelf(shelf);
if (reader) setupReader(document.querySelector('[data-reader-stream]'));
