import { change, changeBook, chapterUrl, count, state } from './state.js';

function chunkEnd(text, start) {
  const limit = 220;
  if (text.length - start <= limit) return text.length;
  const sample = text.slice(start, start + limit);
  const sentence = Array.from(sample.matchAll(/[.!?…]["')\]]*\s+/g)).at(-1);
  if (sentence?.index >= 100) return start + sentence.index + sentence[0].length;
  const space = sample.search(/\s+\S*$/);
  return start + (space >= 100 ? space + 1 : limit);
}

// A saved highlight can split a paragraph across several text nodes. Measure
// the spoken character without changing those nodes or the reader's selection.
function lineAt(paragraph, offset) {
  const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (offset >= node.length) {
      offset -= node.length;
      continue;
    }
    const range = new Range();
    range.setStart(node, offset);
    range.setEnd(node, offset + 1);
    const rect = range.getBoundingClientRect();
    const height = parseFloat(getComputedStyle(paragraph).lineHeight);
    const y = rect.top + rect.height / 2 - paragraph.getBoundingClientRect().top;
    return { top: Math.floor(y / height) * height, height };
  }
}

// A voice without word events only tells us when the utterance ends. Give it
// one displayed line at a time until it demonstrates word timing support.
function lineEnd(paragraph, text, start, end, top) {
  if (lineAt(paragraph, end - 1).top === top) return end;
  let lo = start + 1;
  let hi = end - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (lineAt(paragraph, mid).top === top) lo = mid + 1;
    else hi = mid;
  }
  // Avoid splitting a word at a hyphen, a soft wrap or a surrogate pair.
  while (lo < end && !/\s/.test(text[lo - 1]) && !/\s/.test(text[lo])) lo++;
  while (lo < text.length && /\s/.test(text[lo])) lo++;
  return lo;
}

function makePlayer(header) {
  // Older offline chapters may still include the modal.
  document.querySelector('dialog[data-speech]')?.remove();
  const player = document.createElement('section');
  player.hidden = true;
  player.className = 'speech-player wrap';
  player.dataset.speech = '';
  player.setAttribute('aria-label', 'Read aloud');
  player.innerHTML = `
    <div class="speech-controls">
      <button class="icon-button" data-play-speech aria-label="Play" title="Play">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M6 3v18l15-9z"/></svg>
      </button>
      <button class="icon-button" data-pause-speech aria-label="Pause" title="Pause" hidden>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M5 4h5v16H5zm9 0h5v16h-5z"/></svg>
      </button>
      <p class="small-note" data-speech-status role="status"></p>
      <button class="button button-subtle" data-speech-options aria-controls="speech-options" aria-expanded="true" title="Voice and speed">
        <span data-rate></span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 7h6m4 0h10M2 17h10m4 0h6M8 3v8m8 2v8"/></svg>
      </button>
      <button class="icon-button" data-stop-speech aria-label="Stop and close read aloud" title="Stop and close read aloud">
        <svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m5 5 14 14M5 19 19 5"/></svg>
      </button>
    </div>
    <div id="speech-options">
      <label class="field">Voice<select data-voice></select></label>
      <label class="field">Speed<select data-speed>${[.75, 1, 1.25, 1.5, 1.75].map(rate => '<option value="' + rate + '">' + rate + '×</option>').join('')}</select></label>
      <button class="button button-subtle" data-restart-speech>Start chapter over</button>
      <a class="text-link" data-resume-speech>Resume saved listening position</a>
    </div>`;
  header.append(player);
  return player;
}

export function setupSpeech(stream, slug, loadNext) {
  const supported = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  if (!supported) return { supported };
  const synth = window.speechSynthesis;
  const header = document.querySelector('.site-header');
  const player = makePlayer(header);
  const voice = player.querySelector('[data-voice]');
  const speed = player.querySelector('[data-speed]');
  const status = player.querySelector('[data-speech-status]');
  const play = player.querySelector('[data-play-speech]');
  const pause = player.querySelector('[data-pause-speech]');
  const stop = player.querySelector('[data-stop-speech]');
  const restart = player.querySelector('[data-restart-speech]');
  const resumeLink = player.querySelector('[data-resume-speech]');
  const toggle = player.querySelector('[data-speech-options]');
  const options = player.querySelector('#speech-options');
  const timedVoices = new Set();
  let highlighted;

  function expand(show) {
    options.hidden = !show;
    toggle.setAttribute('aria-expanded', String(show));
    player.querySelector('[data-rate]').textContent = speed.value + '×';
    toggle.setAttribute('aria-label', 'Voice and speed, ' + speed.value + '×');
  }

  function clearLine() {
    highlighted?.style.removeProperty('--spoken-top');
    highlighted?.classList.remove('speaking');
    highlighted = null;
  }

  function follow() {
    const paragraph = cursor.paragraphs[cursor.paragraph];
    if (!paragraph) return;
    const { top, height } = lineAt(paragraph, cursor.offset);
    if (paragraph !== highlighted) {
      clearLine();
      highlighted = paragraph;
      paragraph.classList.add('speaking');
    }
    paragraph.style.setProperty('--spoken-top', top + 'px');
    const y = paragraph.getBoundingClientRect().top + top;
    const above = header.getBoundingClientRect().bottom;
    const space = innerHeight - above;
    const margin = Math.min(space * .16, 2 * height);
    if (y < above + margin || y + height > innerHeight - margin) {
      scrollBy(0, y - above - (space - height) * .32);
    }
    return top;
  }

  let voices = [];
  let cursor;
  let running;
  let utterance;
  let lastSaved;
  let continuing = false;
  let finished = false;

  function loadVoices() {
    const prior = voice.value;
    voices = synth.getVoices();
    voice.replaceChildren(new Option('System default', ''), ...voices.map(item => new Option(item.name + ' (' + item.lang + ')', item.voiceURI)));
    voice.value = voices.some(item => item.voiceURI === prior) ? prior : '';
  }

  function buttons(message) {
    const focused = document.activeElement;
    play.hidden = Boolean(running);
    play.title = finished ? 'Play again' : continuing ? 'Resume listening' : 'Play';
    play.setAttribute('aria-label', play.title);
    pause.hidden = !running;
    if (focused === play || focused === pause) (running ? pause : play).focus({ preventScroll: true });
    restart.hidden = Boolean(running) || !(cursor?.paragraph || cursor?.offset);
    const prior = !running && state().books[slug]?.listening;
    resumeLink.hidden = Boolean(running) || !prior || prior.chapter === cursor?.chapter;
    if (!resumeLink.hidden) {
      resumeLink.href = chapterUrl(slug, prior.chapter, '#listen');
    }
    if (status.textContent !== message) status.textContent = message;
  }

  function save() {
    const { chapter, paragraph, offset } = cursor;
    if (lastSaved?.chapter === chapter && lastSaved.paragraph === paragraph && lastSaved.offset === offset) return true;
    const position = { chapter, paragraph, offset, at: Date.now() };
    const stored = changeBook(slug, book => { book.listening = position; });
    if (stored) lastSaved = position;
    return stored;
  }

  function halt(message, paused = false) {
    const saved = !running || save();
    running?.abort();
    running = null;
    if (utterance) {
      utterance = null;
      synth.cancel();
    }
    buttons(saved ? message : message + ' This browser could not save your position.');
    if (paused && highlighted) follow();
    else clearLine();
  }

  function setChapter(node, paragraph = 0, offset = 0) {
    const paragraphs = [...node.querySelectorAll('[data-paragraph]')];
    const index = Number.isInteger(paragraph) && paragraph >= 0 && paragraph <= paragraphs.length ? paragraph : 0;
    const start = Number.isInteger(offset) && offset > 0 && offset < (paragraphs[index]?.textContent.length || 0) ? offset : 0;
    const chapter = Number(node.dataset.number);
    cursor = { node, chapter, label: node.dataset.label || 'Chapter ' + count(chapter), paragraphs, paragraph: index, offset: start };
  }

  function position() {
    return cursor.label + ' · Paragraph ' + (cursor.paragraph + 1) + '/' + cursor.paragraphs.length;
  }

  async function speak(signal) {
    save();
    if (cursor.paragraph === cursor.paragraphs.length) {
      clearLine();
      buttons('Loading the next chapter…');
      let next;
      try {
        next = await loadNext(cursor.node, signal);
      } catch {
        if (!signal.aborted) halt('Could not load the next chapter. Try again when you are online.');
        return;
      }
      if (signal.aborted) return;
      if (!next) {
        running = null;
        continuing = false;
        finished = true;
        changeBook(slug, book => {
          if (book.listening?.chapter === cursor.chapter && book.listening.paragraph === cursor.paragraph) book.listening = null;
        });
        lastSaved = null;
        buttons('End of the novel.');
        return;
      }
      setChapter(next);
      return speak(signal);
    }

    buttons(position());
    const paragraph = cursor.paragraphs[cursor.paragraph];
    const text = paragraph.textContent;
    const start = cursor.offset;
    const top = follow();
    const key = voice.value;
    const limit = chunkEnd(text, start);
    const end = timedVoices.has(key) ? limit : lineEnd(paragraph, text, start, limit, top);
    const current = new SpeechSynthesisUtterance(text.slice(start, end));
    current.voice = voices.find(item => item.voiceURI === voice.value) || null;
    current.lang = current.voice?.lang || 'en';
    current.rate = Number(speed.value) || 1;
    utterance = current;
    current.onboundary = event => {
      if (utterance !== current || !Number.isInteger(event.charIndex)) return;
      const offset = start + event.charIndex;
      if (offset <= cursor.offset || offset >= end) return;
      if (event.name !== 'sentence') timedVoices.add(key);
      cursor.offset = offset;
      follow();
      if (Date.now() - (lastSaved?.at || 0) > 2000) save();
    };
    current.onend = () => {
      if (utterance !== current) return;
      utterance = null;
      cursor.offset = end;
      if (end === text.length) {
        cursor.paragraph++;
        cursor.offset = 0;
      }
      speak(signal);
    };
    current.onerror = () => {
      if (utterance === current) halt('Could not play this voice. Try another voice.');
    };
    try {
      synth.speak(current);
    } catch {
      halt('Could not play this voice. Try another voice.');
    }
  }

  function start() {
    if (running) return;
    if (finished) setChapter(cursor.node);
    finished = false;
    expand(false);
    running = new AbortController();
    continuing = true;
    speak(running.signal);
  }

  function open(node) {
    if (!player.hidden && node === cursor.node) {
      expand(true);
      (running ? pause : play).focus({ preventScroll: true });
      return;
    }
    if (!player.hidden) halt('Stopped.');
    const saved = state().books[slug]?.listening;
    continuing = saved?.chapter === Number(node.dataset.number);
    finished = false;
    lastSaved = null;
    const above = header.getBoundingClientRect().bottom;
    const visible = Array.from(node.querySelectorAll('[data-paragraph]')).findIndex(p => p.getBoundingClientRect().bottom > above + 20);
    setChapter(node, continuing ? saved.paragraph : Math.max(0, visible), continuing ? saved.offset : 0);
    loadVoices();
    speed.value = String(state().settings.rate);
    if (!speed.value) speed.value = '1';
    player.hidden = false;
    expand(true);
    buttons(cursor.paragraph < cursor.paragraphs.length ? (continuing ? 'Resume ' : '') + position() : 'Continue after ' + cursor.label);
    play.focus({ preventScroll: true });
  }

  function close() {
    halt('Stopped.');
    player.hidden = true;
    cursor.node.querySelector('[data-read-aloud]').focus({ preventScroll: true });
  }

  stream.addEventListener('click', event => {
    const button = event.target.closest('[data-read-aloud]');
    if (button) open(button.closest('[data-reader-entry]'));
  });
  play.addEventListener('click', start);
  pause.addEventListener('click', () => halt(highlighted ? 'Paused · ' + position() : 'Paused.', true));
  stop.addEventListener('click', close);
  toggle.addEventListener('click', () => expand(options.hidden));
  restart.addEventListener('click', () => {
    setChapter(cursor.node);
    start();
    pause.focus({ preventScroll: true });
  });
  speed.addEventListener('change', () => {
    change(s => { s.settings.rate = Number(speed.value); });
    expand(true);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !player.hidden && !document.querySelector('dialog[open]')) close();
  });
  const observer = new ResizeObserver(() => { if (highlighted) follow(); });
  observer.observe(header);
  observer.observe(stream);
  window.addEventListener('resize', () => { if (highlighted) follow(); });
  window.addEventListener('pagehide', () => halt('Stopped.'));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && running) save();
    if (!document.hidden && highlighted) follow();
  });
  synth.addEventListener('voiceschanged', loadVoices);
  return { supported, open };
}
