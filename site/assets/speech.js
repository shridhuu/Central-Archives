import { change, changeBook, chapterUrl, count, speechRates, state } from './state.js';

const segmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('en', { granularity: 'sentence' }) : null;

// Use the full paragraph even when playback resumes within a sentence or
// the speech engine needs several utterances to finish it.
function sentencesIn(paragraph) {
  const text = paragraph.textContent.replace(/[\r\n]/g, ' ').trimEnd();
  const parts = segmenter ? segmenter.segment(text)
    : text.matchAll(/.+?(?:[.!?…]+["'”’)]*(?=\s|$)|[。！？]+[”’」』]*|$)\s*/gu);
  const sentences = [];
  let start = 0;
  for (const part of parts) {
    const segment = part.segment ?? part[0];
    const trimmed = segment.trimEnd();
    const end = part.index + trimmed.length;
    if (end < text.length && /\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St)\.$/i.test(trimmed)) continue;
    sentences.push({ start, end });
    start = part.index + segment.length;
  }
  return sentences;
}

// Personal highlights can split the sentence across several text nodes.
// Leave those nodes and the reader's own text selection untouched.
function textRange(paragraph, start, end) {
  const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
  const range = new Range();
  let offset = 0;
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const limit = offset + node.length;
    if (start >= offset && start < limit) range.setStart(node, start - offset);
    if (end <= limit) {
      range.setEnd(node, end - offset);
      return range;
    }
    offset = limit;
  }
}

const nativeHighlight = Boolean(window.CSS?.highlights && window.Highlight);

function paintSentence(paragraph, range) {
  if (nativeHighlight) {
    CSS.highlights.set('spoken-sentence', new Highlight(range));
    return;
  }
  // Older browsers can paint the same fragments behind the text.
  const box = paragraph.getBoundingClientRect();
  const backgrounds = Array.from(range.getClientRects(), rect =>
    `linear-gradient(var(--spoken-fill), var(--spoken-fill)) ${rect.left - box.left}px ${rect.top - box.top}px / ${rect.width}px ${rect.height}px no-repeat`);
  paragraph.style.background = backgrounds.join(', ');
}

// Keep normal paragraphs intact. Bound long utterances for speech engines
// that time out, preferring sentence and clause endings over arbitrary cuts.
function speechEnd(text, start) {
  const limit = 240;
  if (text.length - start <= limit) return text.length;
  const sample = text.slice(start, start + limit);
  for (const pattern of [/[.!?…]["'”’)]*\s+|[。！？]/g, /[,;:—]\s+/g, /\s+/g]) {
    const match = Array.from(sample.matchAll(pattern)).at(-1);
    if (match && match.index > 0) return start + match.index + match[0].length;
  }
  return start + limit - Number(/[\uDC00-\uDFFF]/.test(text[start + limit]));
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
      <button class="icon-button" data-prev-speech aria-label="Previous paragraph" title="Previous paragraph">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M4 5h2v14H4zm16 0L8 12l12 7z"/></svg>
      </button>
      <button class="icon-button" data-play-speech aria-label="Play" title="Play">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M6 3v18l15-9z"/></svg>
      </button>
      <button class="icon-button" data-pause-speech aria-label="Pause" title="Pause" hidden>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M5 4h5v16H5zm9 0h5v16h-5z"/></svg>
      </button>
      <button class="icon-button" data-next-speech aria-label="Next paragraph" title="Next paragraph">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M18 5h2v14h-2zM4 5l12 7-12 7z"/></svg>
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
      <label class="field">Speed<select data-speed>${speechRates.map(rate => '<option value="' + rate + '">' + rate + '×</option>').join('')}</select></label>
      <label class="check-option"><input type="checkbox" data-speech-autoplay> Autoplay next chapter</label>
      <button class="button button-subtle" data-restart-speech>Start chapter over</button>
      <a class="text-link" data-resume-speech>Resume saved listening position</a>
    </div>`;
  header.append(player);
  return player;
}

export function setupSpeech(stream, slug, loadAdjacent) {
  const supported = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  if (!supported) return { supported };
  const synth = window.speechSynthesis;
  const header = document.querySelector('.site-header');
  const player = makePlayer(header);
  const voice = player.querySelector('[data-voice]');
  const speed = player.querySelector('[data-speed]');
  const autoplay = player.querySelector('[data-speech-autoplay]');
  const status = player.querySelector('[data-speech-status]');
  const play = player.querySelector('[data-play-speech]');
  const pause = player.querySelector('[data-pause-speech]');
  const previous = player.querySelector('[data-prev-speech]');
  const next = player.querySelector('[data-next-speech]');
  const stop = player.querySelector('[data-stop-speech]');
  const restart = player.querySelector('[data-restart-speech]');
  const resumeLink = player.querySelector('[data-resume-speech]');
  const toggle = player.querySelector('[data-speech-options]');
  const options = player.querySelector('#speech-options');
  let highlighted;
  let highlightedOffset;
  let sentences;
  let activeSentence;
  let activeRange;
  const annotations = new MutationObserver(() => {
    // Saving or deleting a note rebuilds the paragraph's text nodes.
    activeRange = null;
    refreshHighlight();
  });

  function expand(show) {
    options.hidden = !show;
    toggle.setAttribute('aria-expanded', String(show));
    player.querySelector('[data-rate]').textContent = speed.value + '×';
    toggle.setAttribute('aria-label', 'Voice and speed, ' + speed.value + '×');
    refreshHighlight();
  }

  function clearHighlight() {
    annotations.disconnect();
    if (nativeHighlight) CSS.highlights.delete('spoken-sentence');
    else highlighted?.style.removeProperty('background');
    highlighted?.classList.remove('speaking');
    activeSentence = null;
    activeRange = null;
    sentences = null;
    highlighted = null;
  }

  function follow(paragraph = cursor.paragraph === -1 ? cursor.heading : cursor.paragraphs[cursor.paragraph], offset = cursor.offset) {
    if (!paragraph) return;
    highlightedOffset = offset;
    if (paragraph !== highlighted) {
      clearHighlight();
      highlighted = paragraph;
      paragraph.classList.add('speaking');
      if (paragraph !== cursor.heading) {
        sentences = sentencesIn(paragraph);
        annotations.observe(paragraph, { childList: true });
      }
    }
    if (paragraph === cursor.heading) {
      const top = header.getBoundingClientRect().bottom;
      scrollBy(0, cursor.node.getBoundingClientRect().top - top - 24);
      return;
    }
    const sentence = sentences.findLast(item => item.start <= offset);
    if (!sentence) return;
    if (activeSentence !== sentence || !activeRange) {
      activeSentence = sentence;
      activeRange = textRange(paragraph, sentence.start, sentence.end);
      paintSentence(paragraph, activeRange);
    }
    const above = header.getBoundingClientRect().bottom;
    const space = innerHeight - above;
    let rect = activeRange.getBoundingClientRect();
    // Keep the whole sentence in view. For a sentence taller than the
    // viewport, scroll with the spoken word while keeping the same highlight.
    if (rect.height > space) rect = textRange(paragraph, offset, offset + 1).getBoundingClientRect();
    const margin = Math.min(36, (space - rect.height) * .2);
    if (rect.top < above + margin || rect.bottom > innerHeight - margin) {
      scrollBy(0, rect.top - above - (space - rect.height) * .32);
    }
  }

  let voices = [];
  let cursor;
  let running;
  let seeking;
  let utterance;
  let estimateTimer;
  const wordDurations = new Map();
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
    const atEnd = cursor && cursor.paragraph === cursor.paragraphs.length;
    play.title = finished ? 'Play again' : atEnd ? 'Play next chapter' : continuing ? 'Resume listening' : 'Play';
    play.setAttribute('aria-label', play.title);
    pause.hidden = !running;
    play.disabled = Boolean(seeking);
    previous.disabled = Boolean(seeking) || !cursor || (cursor.paragraph === -1 && !cursor.node.querySelector('[data-turn="prev"]'));
    next.disabled = Boolean(seeking) || !cursor || (running && atEnd) ||
      (cursor.paragraph >= cursor.paragraphs.length - 1 && !cursor.node.querySelector('[data-turn="next"]'));
    if (focused === play || focused === pause) (running ? pause : play).focus({ preventScroll: true });
    restart.hidden = Boolean(running || seeking) || !cursor || cursor.paragraph === -1;
    const prior = !running && state().books[slug]?.listening;
    resumeLink.hidden = Boolean(running) || !prior || prior.chapter === cursor?.chapter;
    if (!resumeLink.hidden) {
      resumeLink.href = chapterUrl(slug, prior.chapter, '#listen');
    }
    if (status.textContent !== message) status.textContent = message;
  }

  function save() {
    const { chapter, offset } = cursor;
    const paragraph = Math.max(0, cursor.paragraph);
    const heading = cursor.paragraph === -1;
    if (lastSaved?.chapter === chapter && lastSaved.paragraph === paragraph && lastSaved.offset === offset && lastSaved.heading === heading) return true;
    const position = { chapter, paragraph, offset, heading, at: Date.now() };
    const stored = changeBook(slug, book => { book.listening = position; });
    if (stored) lastSaved = position;
    return stored;
  }

  function interrupt() {
    clearTimeout(estimateTimer);
    seeking?.abort();
    seeking = null;
    running?.abort();
    running = null;
    if (utterance) {
      utterance = null;
      synth.cancel();
    }
  }

  function halt(message, paused = false) {
    const saved = !running || save();
    interrupt();
    buttons(saved ? message : message + ' This browser could not save your position.');
    if (paused && highlighted) follow();
    else clearHighlight();
  }

  // -1 represents the heading internally. Keep saved paragraph indices
  // zero-based so existing listening positions still point to the same text.
  function setChapter(node, paragraph = -1, offset = 0) {
    const paragraphs = [...node.querySelectorAll('[data-paragraph]')];
    const index = Number.isInteger(paragraph) && paragraph >= 0 && paragraph <= paragraphs.length ? paragraph : -1;
    const start = Number.isInteger(offset) && offset > 0 && offset < (paragraphs[index]?.textContent.length || 0) ? offset : 0;
    const chapter = Number(node.dataset.number);
    const label = node.dataset.label || 'Chapter ' + count(chapter);
    const heading = node.querySelector('.chapter-heading');
    const title = node.dataset.title;
    const intro = !title || title === label ? label : label + '. ' + title;
    cursor = { node, chapter, label, heading, intro, paragraphs, paragraph: index, offset: start };
  }

  function position() {
    if (cursor.paragraph === -1) return cursor.label + ' · Title';
    if (cursor.paragraph === cursor.paragraphs.length) return 'End of ' + cursor.label;
    return cursor.label + ' · Paragraph ' + (cursor.paragraph + 1) + '/' + cursor.paragraphs.length;
  }

  async function skip(step) {
    const playing = Boolean(running);
    interrupt();
    if (playing) running = new AbortController();
    const target = cursor.paragraph + step;
    if (target < -1 || target >= cursor.paragraphs.length) {
      const direction = step < 0 ? 'prev' : 'next';
      const request = new AbortController();
      seeking = request;
      buttons(step < 0 ? 'Loading the previous chapter…' : 'Loading the next chapter…');
      try {
        const node = await loadAdjacent(cursor.node, request.signal, direction);
        if (request.signal.aborted) return;
        if (!node) throw new Error('Missing chapter.');
        seeking = null;
        setChapter(node);
        if (step < 0) cursor.paragraph = cursor.paragraphs.length - 1;
      } catch {
        if (!request.signal.aborted) halt('Could not load that chapter. Try again when you are online.');
        return;
      }
    } else {
      cursor.paragraph = target;
      cursor.offset = 0;
    }
    finished = false;
    continuing = true;
    if (playing) {
      clearHighlight();
      speak(running.signal);
    } else {
      const saved = save();
      buttons('Paused · ' + position() + (saved ? '' : ' · Could not save your position.'));
      follow();
    }
  }

  async function speak(signal, advance = false) {
    save();
    if (cursor.paragraph === cursor.paragraphs.length) {
      clearHighlight();
      if (!advance && !autoplay.checked && cursor.node.querySelector('[data-turn="next"]')) {
        halt('End of ' + cursor.label + ' · Press play for the next chapter.');
        return;
      }
      buttons('Loading the next chapter…');
      let next;
      try {
        next = await loadAdjacent(cursor.node, signal, 'next');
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

    // Keep the previous position visible until the voice starts.
    buttons(highlighted ? status.textContent : position());
    const title = cursor.paragraph === -1;
    const text = title ? cursor.intro : cursor.paragraphs[cursor.paragraph].textContent;
    const start = cursor.offset;
    const end = title ? text.length : speechEnd(text, start);
    // Preserve string offsets for word events while removing hard wraps.
    const current = new SpeechSynthesisUtterance(text.slice(start, end).replace(/[\r\n]/g, ' '));
    current.voice = voices.find(item => item.voiceURI === voice.value) || null;
    current.lang = current.voice?.lang || 'en';
    current.rate = Number(speed.value) || 1;
    utterance = current;
    // Some voices only report start/end. Estimate the visual position
    // between those events, learning the selected voice's pace as it plays.
    // Reported word positions always take priority over the estimate.
    const key = voice.value + ':' + current.rate;
    const words = title ? [] : Array.from(current.text.matchAll(/\S+/g));
    const ms = wordDurations.get(key) ?? 340 / current.rate;
    let startedAt;
    let estimateOrigin;
    let lastBoundary = -1;
    function estimate() {
      if (utterance !== current || lastBoundary > 0) return;
      const elapsed = performance.now() - estimateOrigin;
      const index = Math.min(words.length - 1, Math.floor(elapsed / ms));
      if (index > 0) {
        cursor.offset = start + words[index].index;
        follow();
      }
      if (index + 1 < words.length) estimateTimer = setTimeout(estimate, (index + 1) * ms - elapsed);
    }
    function begin() {
      if (utterance !== current || startedAt !== undefined) return;
      startedAt = performance.now();
      estimateOrigin = startedAt;
      if (status.textContent !== position()) buttons(position());
      follow();
      if (words.length > 1) estimateTimer = setTimeout(estimate, ms);
    }
    current.onstart = begin;
    current.onboundary = event => {
      if (utterance !== current || !Number.isInteger(event.charIndex) || event.charIndex <= lastBoundary) return;
      begin();
      if (title) return;
      let offset = start + event.charIndex;
      if (offset >= end) return;
      if (event.name === 'sentence') {
        // Sentence-only voices can correct our estimated word position.
        const index = words.findIndex(word => word.index >= event.charIndex);
        if (index < 0) return;
        offset = start + words[index].index;
        estimateOrigin = performance.now() - index * ms;
      } else {
        lastBoundary = event.charIndex;
        if (lastBoundary > 0) clearTimeout(estimateTimer);
      }
      cursor.offset = offset;
      if (offset !== highlightedOffset) follow();
      if (Date.now() - (lastSaved?.at || 0) > 2000) save();
    };
    current.onend = () => {
      if (utterance !== current) return;
      clearTimeout(estimateTimer);
      if (startedAt !== undefined && words.length >= 8) {
        const observed = (performance.now() - startedAt) / words.length;
        if (observed > ms * .5 && observed < ms * 2) wordDurations.set(key, ms * .6 + observed * .4);
      }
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
    if (running || seeking) return;
    if (finished) setChapter(cursor.node);
    finished = false;
    expand(false);
    running = new AbortController();
    continuing = true;
    speak(running.signal, true);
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
    if (continuing && !saved.heading) setChapter(node, saved.paragraph, saved.offset);
    else setChapter(node);
    loadVoices();
    autoplay.checked = state().settings.autoplay === true;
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
  previous.addEventListener('click', () => skip(-1));
  next.addEventListener('click', () => skip(1));
  stop.addEventListener('click', close);
  toggle.addEventListener('click', () => expand(options.hidden));
  autoplay.addEventListener('change', () => { change(s => { s.settings.autoplay = autoplay.checked; }); });
  restart.addEventListener('click', () => {
    setChapter(cursor.node);
    start();
    pause.focus({ preventScroll: true });
  });
  function changePlayback(event) {
    if (event.target === speed) {
      change(s => { s.settings.rate = Number(speed.value); });
      expand(true);
    }
    if (!utterance) return;
    // An active utterance keeps its initial rate. Reissue from the last
    // spoken word, or the estimated word if the voice has no word events.
    interrupt();
    running = new AbortController();
    speak(running.signal);
  }
  speed.addEventListener('change', changePlayback);
  voice.addEventListener('change', changePlayback);
  document.addEventListener('keydown', event => {
    if (!event.defaultPrevented && event.key === 'Escape' && !player.hidden && !document.querySelector('dialog[open]')) close();
  });
  function refreshHighlight() {
    if (!nativeHighlight) activeRange = null;
    if (highlighted) follow(highlighted, highlightedOffset);
  }
  const observer = new ResizeObserver(refreshHighlight);
  observer.observe(header);
  observer.observe(stream);
  window.addEventListener('resize', refreshHighlight);
  window.addEventListener('pagehide', () => halt('Stopped.'));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && running) save();
    if (!document.hidden) refreshHighlight();
  });
  synth.addEventListener('voiceschanged', loadVoices);
  return { supported, open };
}
