import { audioUrl } from './content.js';

// Звук: спершу готовий mp3 (якщо він є), інакше турецький голос пристрою.
// На iPhone звук дозволено лише після дотику, тому перший дотик «відмикає» обидва шляхи.
const synth = globalThis.speechSynthesis ?? null;
const player = typeof Audio === 'undefined' ? null : new Audio();
const SILENCE = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==';

let unlocked = false;
let voice = null;
let current = null; // посилання тримаємо, бо Safari може прибрати фразу під час звучання
let token = 0;
const listeners = new Set();
const notify = () => listeners.forEach((f) => f());

function pickVoice() {
  const voices = synth?.getVoices() ?? [];
  const tr = voices.filter((v) => /^tr([-_]|$)/i.test(v.lang));
  const score = (v) => (v.localService ? 4 : 0) + (/premium|enhanced|gelişmiş|покращен/i.test(v.name + v.voiceURI) ? 2 : 0) + (v.default ? 1 : 0);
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
export const isUnlocked = () => unlocked;
export const canHear = (item) => !!item?.audio || ['ok', 'unknown'].includes(voiceStatus());
export const onVoiceChange = (f) => { listeners.add(f); return () => listeners.delete(f); };

function unlock() {
  if (unlocked) return;
  unlocked = true;
  try {
    if (synth && !synth.speaking) {
      const u = new SpeechSynthesisUtterance(' ');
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

export function stop() {
  token++;
  if (synth && (synth.speaking || synth.pending)) synth.cancel();
  if (player && !player.paused) player.pause();
}

function speak(text, slow, my) {
  return new Promise((ok) => {
    const status = voiceStatus();
    if (status === 'none' || status === 'missing') return ok('no-voice');
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'tr-TR';
    if (voice) u.voice = voice;
    u.rate = slow ? 0.6 : 0.95;
    let started = false;
    u.onstart = () => { started = true; };
    u.onend = () => ok('ok');
    u.onerror = (e) => ok(['interrupted', 'canceled'].includes(e.error) ? 'stopped' : 'failed');
    current = u;
    synth.resume();
    synth.speak(u);
    setTimeout(() => { if (!started && my === token) ok('failed'); }, 4000);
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
  stop();
  const my = token;
  const file = item.audio && (slow ? item.audio.slow ?? item.audio.normal : item.audio.normal);
  if (file && player) {
    const r = await playFile(file, slow && !item.audio.slow, my);
    if (r !== 'failed') return r;
  }
  return speak(item.tr, slow, my);
}
