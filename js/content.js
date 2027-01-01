import { lang } from './i18n.js';

// Завантаження вмісту. Код нічого не знає про конкретні блоки й теми:
// усе береться з content/index.json. Кожен пакет лежить у власному кеші «pack:<id>».
const ROOT = new URL('../content/', import.meta.url);
const hasCaches = 'caches' in globalThis;

// Окремі файли поза блоками й темами.
const SINGLE = ['leveltest', 'daily'];

let index = null;
const packs = new Map();

const inPack = (id) => (hasCaches ? caches.open(`pack:${id}`) : null);
const packUrl = (e) => new URL(`${e.file}?v=${e.rev}`, ROOT).href;

async function fetchWithin(url, ms, opts = {}) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res;
}

export async function loadIndex() {
  if (index) return index;
  index = named(await readIndex());
  return index;
}

// Назви блоків і тем мовою інтерфейсу.
function named(idx) {
  if (lang !== 'en') return idx;
  for (const e of [...idx.blocks, ...idx.topics]) Object.assign(e, { title: e.title_en ?? e.title, about: e.about_en ?? e.about, ...(e.group && { group: e.group_en ?? e.group }), ...(e.code && { code: e.code.replace('А', 'A').replace('В', 'B') }) });
  return idx;
}

async function readIndex() {
  const url = new URL('index.json', ROOT).href;
  try {
    const fresh = await (await fetchWithin(url, 4000, { cache: 'no-cache' })).json();
    (await inPack('index'))?.put(url, new Response(JSON.stringify(fresh)));
    return fresh;
  } catch (e) {
    const saved = hasCaches && (await caches.match(url));
    if (!saved) throw e;
    return saved.json();
  }
}

export const getIndex = () => index;
export const entries = () => [...index.blocks, ...index.topics];
export const entry = (id) => entries().find((e) => e.id === id) ?? null;
export const available = () => entries().filter((e) => e.file);

async function fetchPack(e) {
  const cache = await inPack(e.id);
  const url = packUrl(e);
  const hit = await cache?.match(url);
  if (hit) return hit.json();
  try {
    const res = await fetchWithin(url, 10000);
    const json = await res.json();
    if (cache) {
      const old = (await cache.keys()).filter((r) => r.url.split('?')[0] === url.split('?')[0]);
      await cache.put(url, new Response(JSON.stringify(json)));
      for (const r of old) if (r.url !== url) await cache.delete(r);
    }
    return json;
  } catch (err) {
    const older = await cache?.match(url, { ignoreSearch: true });
    if (older) return older.json();
    throw err;
  }
}

function prepare(raw, e) {
  const p = { units: [], dialogues: [], stories: [], exercises: [], rules: [], words: {}, phrases: {}, ...raw, id: e.id };
  p.title = e.title;
  p.isBlock = !!getIndex().blocks.find((b) => b.id === e.id);
  for (const [id, x] of Object.entries(p.phrases)) Object.assign(x, { id, ref: `${p.id}/${id}`, pack: p.id });
  for (const [id, x] of Object.entries(p.words)) Object.assign(x, { id, ref: `${p.id}/${id}`, pack: p.id, isWord: true });
  for (const kind of ['units', 'dialogues', 'stories', 'exercises', 'rules']) for (const x of p[kind]) Object.assign(x, { ref: `${p.id}/${x.id}`, pack: p.id });
  return p;
}

export async function getPack(id) {
  if (packs.has(id)) return packs.get(id);
  const e = SINGLE.includes(id) ? { id, title: '', ...index[id] } : entry(id);
  if (!e?.file) return null;
  const raw = await fetchPack(e);
  const p = id === 'leveltest' ? raw : prepare(raw, e);
  packs.set(id, p);
  return p;
}

// Пакети, які вдалося відкрити. Без мережі це ті, що вже на пристрої.
export async function getPacks(ids) {
  const list = await Promise.all(ids.map((id) => getPack(id).catch(() => null)));
  return list.filter(Boolean);
}
export const allPacks = () => getPacks(available().map((e) => e.id));

// "a2-1/p3" -> фраза, слово, вправа, частина, діалог або правило. Пакет має бути відкритий.
export function lookup(ref) {
  const [pid, id] = ref.split('/');
  const p = packs.get(pid);
  if (!p) return null;
  return p.phrases[id] ?? p.words[id] ?? ['units', 'dialogues', 'stories', 'exercises', 'rules'].reduce((r, k) => r ?? p[k].find((x) => x.id === id), null) ?? null;
}
export const packOf = (ref) => packs.get(ref.split('/')[0]);

// --- Завантаження на пристрій ---
const audioFiles = (p) => [...Object.values(p.phrases), ...Object.values(p.words)].flatMap((x) => Object.values(x.audio ?? {}));
export const audioUrl = (file) => new URL(file, ROOT).href;

export async function isDownloaded(id) {
  if (!hasCaches) return false;
  const e = entry(id);
  const cache = await inPack(id);
  const text = await cache.match(packUrl(e), { ignoreSearch: true });
  if (!text) return false;
  const have = new Set((await cache.keys()).map((r) => r.url));
  return audioFiles(prepare(await text.json(), e)).every((f) => have.has(audioUrl(f)));
}

export async function download(id, onProgress) {
  const p = await getPack(id);
  const cache = await inPack(id);
  if (!cache) return;
  const files = audioFiles(p);
  let n = 0;
  for (const f of files) {
    if (!(await cache.match(audioUrl(f)))) await cache.put(audioUrl(f), await fetchWithin(audioUrl(f), 30000));
    onProgress?.(++n, files.length);
  }
}
