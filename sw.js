// Рядки між позначками пише tools/stamp.mjs. Після змін у коді: npm run stamp
/* stamp */
const VERSION = '87444bbb48';
const SHELL = [
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
  'js/activity.js',
  'js/app.js',
  'js/audio.js',
  'js/backup.js',
  'js/cards.js',
  'js/content.js',
  'js/daily.js',
  'js/db.js',
  'js/device.js',
  'js/dialogue.js',
  'js/en.js',
  'js/exercises.js',
  'js/format.js',
  'js/i18n.js',
  'js/leveltest.js',
  'js/mastery.js',
  'js/parts.js',
  'js/plan.js',
  'js/profiles.js',
  'js/random.js',
  'js/router.js',
  'js/screens/activity.js',
  'js/screens/cards.js',
  'js/screens/daily.js',
  'js/screens/home.js',
  'js/screens/lesson.js',
  'js/screens/more.js',
  'js/screens/reference.js',
  'js/screens/start.js',
  'js/screens/test.js',
  'js/screens/topics.js',
  'js/session.js',
  'js/srs.js',
  'js/state.js',
  'js/story.js',
  'js/text.js',
  'js/theme.js',
  'js/ui.js',
  'vendor/ts-fsrs/ts-fsrs.mjs'
];
/* /stamp */

const SHELL_CACHE = `shell-${VERSION}`;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))));
});

// Прибираємо лише старий код. Завантажені блоки (pack:*) і прогрес не чіпаємо.
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('shell-') && k !== SHELL_CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'activate') self.skipWaiting(); });

// Safari просить звук частинами, і відповідь із кешу треба нарізати вручну.
async function partial(res, range) {
  const buf = await res.arrayBuffer();
  const m = /bytes=(\d*)-(\d*)/.exec(range);
  const start = m[1] ? Number(m[1]) : Math.max(0, buf.byteLength - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), buf.byteLength - 1) : buf.byteLength - 1;
  if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${buf.byteLength}` } });
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    headers: { 'Content-Type': res.headers.get('Content-Type') ?? 'audio/mpeg', 'Content-Range': `bytes ${start}-${end}/${buf.byteLength}`, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes' },
  });
}

async function content(req) {
  // Перелік розділів і версії файлів беремо з мережі; збереження робить js/content.js.
  if (req.url.endsWith('/content/index.json')) return fetch(req);
  const hit = await caches.match(req.url);
  const range = req.headers.get('range');
  if (hit) return range ? partial(hit, range) : hit;
  return fetch(req);
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.href.startsWith(self.registration.scope)) return;
  if (url.href.startsWith(`${self.registration.scope}content/`)) return e.respondWith(content(e.request));
  e.respondWith((async () => {
    const cache = await caches.open(SHELL_CACHE);
    const hit = e.request.mode === 'navigate' ? await cache.match('index.html') : await cache.match(e.request, { ignoreSearch: true });
    return hit ?? fetch(e.request);
  })());
});
