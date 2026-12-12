import { change, state } from './state.js';

export function setupSpeech(stream) {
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
  let voices = [];
  let paragraphs = [];
  let index = 0;
  let utterance;
  let paused = false;

  function loadVoices() {
    const prior = voice.value;
    voices = synth.getVoices();
    voice.replaceChildren(new Option('System default', ''), ...voices.map(item => new Option(item.name + ' (' + item.lang + ')', item.voiceURI)));
    voice.value = voices.some(item => item.voiceURI === prior) ? prior : '';
  }

  function buttons(message) {
    play.disabled = Boolean(utterance) && !paused;
    pause.disabled = !utterance || paused;
    stop.disabled = !utterance;
    play.textContent = paused ? 'Resume' : 'Play';
    status.textContent = message;
  }

  function cancel() {
    utterance = null;
    paused = false;
    synth.cancel();
    buttons('Stopped.');
  }

  function speak() {
    if (!paragraphs[index]) {
      cancel();
      index = 0;
      buttons('End of chapter.');
      return;
    }
    const current = new SpeechSynthesisUtterance(paragraphs[index].textContent);
    current.voice = voices.find(item => item.voiceURI === voice.value) || null;
    current.lang = current.voice?.lang || 'en';
    current.rate = Number(speed.value);
    utterance = current;
    current.onend = () => {
      if (utterance !== current) return;
      index++;
      speak();
    };
    current.onerror = () => {
      if (utterance !== current) return;
      cancel();
      buttons('Could not play this voice. Try another voice.');
    };
    synth.speak(current);
    buttons('Reading paragraph ' + (index + 1) + ' of ' + paragraphs.length + '.');
  }

  stream.addEventListener('click', event => {
    const button = event.target.closest('[data-read-aloud]');
    if (!button) return;
    const entry = button.closest('[data-reader-entry]');
    paragraphs = Array.from(entry.querySelectorAll('[data-paragraph]'));
    const header = document.querySelector('.site-header').getBoundingClientRect().bottom;
    index = Math.max(0, paragraphs.findIndex(p => p.getBoundingClientRect().bottom > header + 20));
    loadVoices();
    speed.value = String(state().settings.rate);
    buttons('Start at paragraph ' + (index + 1) + '.');
    dialog.showModal();
  });
  play.addEventListener('click', () => {
    if (!paused) return speak();
    paused = false;
    synth.resume();
    buttons('Reading paragraph ' + (index + 1) + ' of ' + paragraphs.length + '.');
  });
  pause.addEventListener('click', () => {
    synth.pause();
    paused = true;
    buttons('Paused.');
  });
  speed.addEventListener('change', () => { change(s => { s.settings.rate = Number(speed.value); }); });
  stop.addEventListener('click', cancel);
  dialog.addEventListener('close', cancel);
  window.addEventListener('pagehide', cancel);
  synth.addEventListener('voiceschanged', loadVoices);
  return { supported };
}
