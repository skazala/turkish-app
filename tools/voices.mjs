// Проби турецьких голосів Google: npm run voices
// Ключ береться лише зі змінної середовища GOOGLE_TTS_KEY. Файли йдуть у export/voices, у репозиторій не потрапляють.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const key = process.env.GOOGLE_TTS_KEY;
if (!key) { console.error('Немає ключа: задай GOOGLE_TTS_KEY.'); process.exit(1); }
const TEXT = 'Merhaba, kedim dünden beri yemek yemiyor. Yarın sabah gelebilir miyiz?';
const out = join(import.meta.dirname, '../export/voices');
mkdirSync(out, { recursive: true });

async function api(path, body) {
  const res = await fetch(`https://texttospeech.googleapis.com/v1/${path}`, {
    method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000),
    headers: { 'X-Goog-Api-Key': key, 'Content-Type': 'application/json' },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${res.status} ${data.error?.message ?? ''}`.replaceAll(key, '…'));
  return data;
}

const kind = (n) => ['Chirp3-HD', 'Chirp-HD', 'Neural2', 'Studio', 'Wavenet', 'Standard'].find((k) => n.toLowerCase().includes(k.toLowerCase()));
let voices;
try {
  voices = (await api('voices?languageCode=tr-TR')).voices.filter((v) => kind(v.name)); // решта не має безкоштовного обсягу
} catch (e) { console.error('Google не відповів:', e.message); process.exit(1); }

const rows = [], queue = [...voices];
async function worker() {
  for (let v; (v = queue.shift());) {
    const row = { name: v.name, kind: kind(v.name), gender: v.ssmlGender, files: {} };
    rows.push(row);
    for (const [tempo, speakingRate] of [['normal', 1], ['slow', 0.7]]) {
      try {
        const r = await api('text:synthesize', { input: { text: TEXT }, voice: { languageCode: 'tr-TR', name: v.name }, audioConfig: { audioEncoding: 'MP3', ...(tempo === 'slow' && { speakingRate }) } });
        row.files[tempo] = `${v.name}-${tempo}.mp3`;
        writeFileSync(join(out, row.files[tempo]), Buffer.from(r.audioContent, 'base64'));
      } catch (e) { console.error(`${v.name}, ${tempo}: ${e.message}`); }
    }
  }
}
await Promise.all(Array.from({ length: 5 }, worker));

const order = ['Chirp3-HD', 'Chirp-HD', 'Studio', 'Neural2', 'Wavenet', 'Standard'];
rows.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.name.localeCompare(b.name));
const player = (f) => (f ? `<audio controls preload="none" src="${f}"></audio>` : 'немає');
const table = (g, title) => `<h2>${title}</h2><table><tr><th>Голос<th>Звичайно<th>Повільно</tr>${rows.filter((r) => r.gender === g).map((r) => `<tr><td>${r.name.replace('tr-TR-', '')}<td>${player(r.files.normal)}<td>${player(r.files.slow)}</tr>`).join('')}</table>`;
writeFileSync(join(out, 'index.html'), `<!doctype html><html lang="uk"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Проби голосів</title>
<style>:root{color-scheme:light dark}body{font:17px/1.5 system-ui;max-width:900px;margin:24px auto;padding:0 16px}td,th{padding:6px 12px 6px 0;text-align:left}audio{height:36px;width:260px;max-width:40vw}</style>
<h1>Проби голосів</h1><p lang="tr">${TEXT}</p>${table('FEMALE', 'Жіночі')}${table('MALE', 'Чоловічі')}</html>`);
const made = rows.reduce((n, r) => n + Object.keys(r.files).length, 0);
console.log(`Голосів: ${rows.length}, файлів: ${made} з ${rows.length * 2}, символів: ${made * TEXT.length}. Відкрий ${join(out, 'index.html')}`);
if (made < rows.length * 2) process.exitCode = 1;
