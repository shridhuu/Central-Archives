import { change, state } from './state.js';

const han = /\p{Unified_Ideograph}|[〇\uF900-\uFAFF]/u;

function translatedText([text, input]) {
  const note = document.createElement('p');
  note.lang = 'zh-Hans';
  note.className = 'chapter-translation';
  const syllables = input.split(' ');
  let index = 0;
  let plain = '';
  for (const character of text) {
    const syllable = han.test(character) ? syllables[index++] : '';
    if (!syllable) {
      plain += character;
      continue;
    }
    if (plain) note.append(plain);
    plain = '';
    const ruby = document.createElement('ruby');
    const rt = document.createElement('rt');
    rt.lang = 'zh-Latn-pinyin';
    rt.textContent = syllable;
    ruby.append(character, rt);
    note.append(ruby);
  }
  if (plain) note.append(plain);
  return note;
}

export function setupBilingual(stream) {
  if (!stream.querySelector('[data-reading-language]')) return;
  const rendered = new WeakMap();
  const supported = stream.querySelector('[data-chapter-translation]')?.type === 'application/json'
    || typeof DecompressionStream === 'function';
  let language = supported ? state().settings.chapterLanguage || 'english' : 'english';

  function render(entry) {
    const input = entry.querySelector('[data-reading-language]');
    if (!input) return;
    input.closest('label').hidden = !supported;
    input.value = language;
    stream.dataset.chapterLanguage = language;
    if (language === 'english') return;
    if (rendered.has(entry)) return rendered.get(entry);

    const status = entry.querySelector('[data-language-status]');
    const payload = entry.querySelector('[data-chapter-translation]');
    status.textContent = 'Loading Chinese text…';
    const pending = Promise.resolve().then(async () => {
      let translation;
      if (payload.type === 'application/json') {
        translation = JSON.parse(payload.textContent);
      } else {
        const bytes = Uint8Array.from(atob(payload.textContent), character => character.charCodeAt(0));
        const decoded = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
        translation = await new Response(decoded).json();
      }
      const { heading, passages } = translation;
      const text = entry.querySelector('[data-chapter-text]');
      const english = [...text.querySelectorAll('[data-paragraph]')];
      const title = translatedText(heading);
      title.classList.add('translated-heading');
      entry.querySelector('.chapter-heading').append(title);
      for (const [before, paragraph, pinyin] of passages) {
        text.insertBefore(translatedText([paragraph, pinyin]), english[before] || null);
      }
      status.textContent = '';
    }).catch(() => {
      rendered.delete(entry);
      status.textContent = 'The Chinese text could not be shown. Choose English or try again.';
    });
    rendered.set(entry, pending);
    return pending;
  }

  stream.addEventListener('change', event => {
    if (!event.target.matches('[data-reading-language]')) return;
    language = event.target.value;
    change(saved => { saved.settings.chapterLanguage = language; });
    for (const entry of stream.querySelectorAll('[data-reader-entry]')) render(entry);
  });
  return render;
}
