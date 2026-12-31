import { audioUrl } from './content.js';

// Звук: спершу готовий mp3 (якщо він є), інакше турецький голос пристрою.
// На iPhone звук дозволено лише після дотику, тому перший дотик «відмикає» обидва шляхи.
const synth = globalThis.speechSynthesis ?? null;
const player = typeof Audio === 'undefined' ? null : new Audio();
// Без цього iPhone у беззвучному режимі глушить і навчальний звук.
try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* старий Safari */ }

const SILENCE = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==';

let unlocked = false;
let voice = null;
let current = null; // посилання тримаємо, бо Safari може прибрати фразу під час звучання
let token = 0;
const listeners = new Set();
const notify = () => listeners.forEach((f) => f());

// Голос і повільний темп вибирають у розділі «Ще». Вибір діє на весь пристрій.
const pref = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const setPref = (k, v) => { try { localStorage.setItem(k, v); } catch { /* приватний режим */ } };
// words: кожне слово окремо, з паузами. Працює, навіть якщо голос не зважає на швидкість.
const TEMPOS = { mild: 0.6, slow: 0.4, words: 0.6 };
export const slowTempo = () => (pref('slow-tempo') in TEMPOS ? pref('slow-tempo') : 'slow');
export const setSlowTempo = (v) => setPref('slow-tempo', v);

const turkish = () => (synth?.getVoices() ?? []).filter((v) => /^tr([-_]|$)/i.test(v.lang));
export const voices = () => turkish().map((v) => ({ id: v.voiceURI, name: v.name }));
export const voiceId = () => voice?.voiceURI;
export function setVoice(id) { setPref('voice', id); pickVoice(); }

function pickVoice() {
  const voices = synth?.getVoices() ?? [];
  const tr = turkish();
  const score = (v) => (v.voiceURI === pref('voice') ? 100 : 0) + (v.localService ? 4 : 0) + (/premium|enhanced|gelişmiş|покращен/i.test(v.name + v.voiceURI) ? 2 : 0) + (v.default ? 1 : 0);
  const next = tr.sort((a, b) => score(b) - score(a))[0] ?? null;
  if (next?.voiceURI !== voice?.voiceURI || (voices.length && !next)) { voice = next; notify(); }
}
if (synth) {
  pickVoice();
  synth.addEventListener?.('voiceschanged', pickVoice);
  // Safari не завжди повідомляє про появу голосів.
  for (const ms of [300, 1200, 4000]) setTimeout(pickVoice, ms);
}

// 'ok' | 'missing' (турецького голосу немає) | 'unknown' (список порожній) | 'none'
export function voiceStatus() {
  if (!synth) return 'none';
  if (voice) return 'ok';
  return synth.getVoices().length ? 'missing' : 'unknown';
}
export const voiceName = () => voice && `${voice.name} (${voice.lang})`;
export const isUnlocked = () => unlocked;
export const canHear = (item) => !!item?.audio || ['ok', 'unknown'].includes(voiceStatus());
export const onVoiceChange = (f) => { listeners.add(f); return () => listeners.delete(f); };

function unlock() {
  if (unlocked) return;
  unlocked = true;
  try {
    if (synth && !synth.speaking && !synth.pending) {
      // Не пробіл: на порожній фразі iPhone може зависнути й далі мовчати.
      const u = new SpeechSynthesisUtterance('a');
      u.volume = 0;
      synth.speak(u);
    }
    if (player && player.paused) { player.src = SILENCE; player.play().catch(() => {}); }
  } catch { /* звук просто запуститься з кнопки */ }
}
if (typeof document !== 'undefined') {
  // Слухаємо на фазі спливання: якщо дотик був по кнопці звуку, вона встигне зіграти сама.
  for (const ev of ['click', 'keydown']) document.addEventListener(ev, unlock);
}

// Повертає true, якщо довелося перервати голос.
export function stop() {
  token++;
  const busy = !!synth && (synth.speaking || synth.pending);
  if (busy) synth.cancel();
  if (player && !player.paused) player.pause();
  return busy;
}

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Одна спроба. 'silent' — телефон прийняв фразу, але так і не почав читати.
function utter(text, slow, my, chosen) {
  return new Promise((ok) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'tr-TR';
    if (chosen) u.voice = chosen;
    u.rate = slow ? TEMPOS[slowTempo()] : 0.95;
    let started = false;
    u.onstart = () => { started = true; };
    u.onend = () => ok('ok');
    u.onerror = (e) => ok(['interrupted', 'canceled'].includes(e.error) ? 'stopped' : 'failed');
    current = u;
    synth.resume();
    synth.speak(u);
    unlocked = true;
    setTimeout(() => { if (!started) ok(my === token ? 'silent' : 'stopped'); }, 2500);
  });
}

async function speak(text, slow, my, interrupted) {
  if (!slow || slowTempo() !== 'words') return speakOnce(text, slow, my, interrupted);
  let r = 'ok';
  for (const w of text.split(/\s+/).filter((x) => /\p{L}|\d/u.test(x))) {
    r = await speakOnce(w, true, my, interrupted);
    if (r !== 'ok') return r;
    interrupted = false;
    await pause(250);
    if (my !== token) return 'stopped';
  }
  return r;
}

async function speakOnce(text, slow, my, interrupted) {
  if (['none', 'missing'].includes(voiceStatus())) return 'no-voice';
  // Safari губить фразу, сказану відразу після cancel().
  if (interrupted) { await pause(80); if (my !== token) return 'stopped'; }
  const first = await utter(text, slow, my, voice);
  if (!['silent', 'failed'].includes(first) || my !== token) return first === 'silent' ? 'stopped' : first;
  // Друга спроба без вибраного голосу: телефон сам візьме свій турецький.
  synth.cancel();
  await pause(80);
  if (my !== token) return 'stopped';
  const second = await utter(text, slow, my, null);
  return second === 'silent' ? 'failed' : second;
}

// Короткий сигнал через звичайний програвач. Показує, чи проблема лише в голосі.
export function beep() {
  stop();
  if (!player) return Promise.resolve('failed');
  const rate = 8000, n = rate * 0.6;
  const b = new DataView(new ArrayBuffer(44 + n * 2));
  const put = (at, s) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
  put(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); put(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); put(36, 'data'); b.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, Math.sin((i / rate) * 2 * Math.PI * (i < n / 2 ? 523 : 659)) * 9000 * Math.min(1, i / 200, (n - i) / 200), true);
  const url = URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' }));
  return new Promise((ok) => {
    const end = (r) => { URL.revokeObjectURL(url); ok(r); };
    player.playbackRate = 1;
    player.onended = () => end('ok');
    player.onerror = () => end('failed');
    player.onpause = null;
    player.src = url;
    unlocked = true;
    player.play().catch(() => end('failed'));
  });
}

function playFile(file, slowed, my) {
  return new Promise((ok) => {
    player.src = audioUrl(file);
    player.playbackRate = slowed ? 0.75 : 1;
    player.onended = () => ok('ok');
    player.onerror = () => ok('failed');
    player.onpause = () => { if (my !== token) ok('stopped'); };
    player.play().catch(() => ok('failed'));
  });
}

// item: фраза з пакета або { tr }. Повертає 'ok' | 'stopped' | 'failed' | 'no-voice'.
export async function play(item, { slow = false } = {}) {
  const interrupted = stop();
  const my = token;
  const file = item.audio && (slow ? item.audio.slow ?? item.audio.normal : item.audio.normal);
  if (file && player) {
    const r = await playFile(file, slow && !item.audio.slow, my);
    if (r !== 'failed') return r;
  }
  return speak(item.tr, slow, my, interrupted);
}
