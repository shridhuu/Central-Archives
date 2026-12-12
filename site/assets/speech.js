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

export function setupSpeech(stream, slug, loadNext) {
  const supported = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  if (!supported) return { supported };
  const synth = window.speechSynthesis;
  const dialog = document.querySelector('[data-speech]');
  const voice = dialog.querySelector('[data-voice]');
  const speed = dialog.querySelector('[data-speed]');
  const status = dialog.querySelector('[data-speech-status]');
  const play = dialog.querySelector('[data-play-speech]');
  const pause = dialog.querySelector('[data-pause-speech]');
  const stop = dialog.querySelector('[data-stop-speech]');
  const restart = document.createElement('button');
  restart.type = 'button';
  restart.className = 'button button-subtle';
  restart.textContent = 'Start chapter over';
  restart.dataset.restartSpeech = '';
  play.parentElement.append(restart);
  const resumeLink = document.createElement('a');
  resumeLink.className = 'text-link';
  dialog.append(resumeLink);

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
    play.disabled = Boolean(running) || finished;
    play.textContent = continuing ? 'Resume listening' : 'Play';
    pause.disabled = !running;
    stop.disabled = !running;
    restart.hidden = Boolean(running) || !(cursor?.paragraph || cursor?.offset);
    const prior = state().books[slug]?.listening;
    resumeLink.hidden = Boolean(running) || !prior || prior.chapter === cursor?.chapter;
    if (!resumeLink.hidden) {
      resumeLink.href = chapterUrl(slug, prior.chapter, '#listen');
      resumeLink.textContent = 'Resume listening from chapter ' + count(prior.chapter);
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

  function halt(message) {
    const saved = !running || save();
    running?.abort();
    running = null;
    if (utterance) {
      utterance = null;
      synth.cancel();
    }
    buttons(saved ? message : message + ' This browser could not save your position.');
  }

  function setChapter(node, paragraph = 0, offset = 0) {
    const text = Array.from(node.querySelectorAll('[data-paragraph]'), p => p.textContent);
    const index = Number.isInteger(paragraph) && paragraph >= 0 && paragraph <= text.length ? paragraph : 0;
    const start = Number.isInteger(offset) && offset > 0 && offset < (text[index]?.length || 0) ? offset : 0;
    cursor = { node, chapter: Number(node.dataset.number), text, paragraph: index, offset: start };
  }

  async function speak(signal) {
    save();
    if (cursor.paragraph === cursor.text.length) {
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

    const text = cursor.text[cursor.paragraph];
    const start = cursor.offset;
    const end = chunkEnd(text, start);
    const current = new SpeechSynthesisUtterance(text.slice(start, end));
    current.voice = voices.find(item => item.voiceURI === voice.value) || null;
    current.lang = current.voice?.lang || 'en';
    current.rate = Number(speed.value) || 1;
    utterance = current;
    current.onboundary = event => {
      if (utterance !== current || !Number.isInteger(event.charIndex)) return;
      const offset = start + event.charIndex;
      if (offset <= cursor.offset || offset >= end) return;
      cursor.offset = offset;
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
    buttons('Chapter ' + count(cursor.chapter) + ' · Paragraph ' + (cursor.paragraph + 1) + ' of ' + cursor.text.length);
    try {
      synth.speak(current);
    } catch {
      halt('Could not play this voice. Try another voice.');
    }
  }

  function start() {
    if (running || finished) return;
    running = new AbortController();
    continuing = true;
    speak(running.signal);
  }

  function open(node) {
    if (dialog.open) return;
    if (running) halt('Stopped.');
    const saved = state().books[slug]?.listening;
    continuing = saved?.chapter === Number(node.dataset.number);
    finished = false;
    lastSaved = null;
    const header = document.querySelector('.site-header').getBoundingClientRect().bottom;
    const visible = Array.from(node.querySelectorAll('[data-paragraph]')).findIndex(p => p.getBoundingClientRect().bottom > header + 20);
    setChapter(node, continuing ? saved.paragraph : Math.max(0, visible), continuing ? saved.offset : 0);
    loadVoices();
    speed.value = String(state().settings.rate);
    if (!speed.value) speed.value = '1';
    const chapter = 'chapter ' + count(cursor.chapter);
    const paragraph = cursor.paragraph < cursor.text.length ? ', paragraph ' + (cursor.paragraph + 1) : '';
    buttons((continuing ? 'Resume ' : 'Start ') + chapter + paragraph + '.');
    dialog.showModal();
  }

  stream.addEventListener('click', event => {
    const button = event.target.closest('[data-read-aloud]');
    if (button) open(button.closest('[data-reader-entry]'));
  });
  play.addEventListener('click', start);
  pause.addEventListener('click', () => halt('Paused.'));
  stop.addEventListener('click', () => halt('Stopped.'));
  restart.addEventListener('click', () => {
    setChapter(cursor.node);
    finished = false;
    start();
  });
  speed.addEventListener('change', () => { change(s => { s.settings.rate = Number(speed.value); }); });
  dialog.addEventListener('close', () => { if (!dialog.open) halt('Stopped.'); });
  window.addEventListener('pagehide', () => halt('Stopped.'));
  document.addEventListener('visibilitychange', () => { if (document.hidden && running) save(); });
  synth.addEventListener('voiceschanged', loadVoices);
  return { supported, open };
}
