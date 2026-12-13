import { openChapter } from './chapter-data.js';

const status = document.querySelector('[data-chapter-loading]');
const timer = setTimeout(() => { status.textContent = 'Loading chapter…'; }, 250);
try {
  const page = await openChapter(document, location.href);
  const entry = page.querySelector('script[type="module"]');
  const script = document.createElement('script');
  script.type = 'module';
  script.src = entry.getAttribute('src');
  entry.remove();
  document.replaceChild(document.adoptNode(page.documentElement), document.documentElement);
  document.head.append(script);
} catch {
  status.textContent = 'Could not load this chapter. ';
  const retry = document.createElement('button');
  retry.className = 'button button-subtle';
  retry.textContent = 'Try again';
  retry.addEventListener('click', () => location.reload());
  status.append(retry);
} finally {
  clearTimeout(timer);
}
