import { t } from './i18n.js';
import * as db from './db.js';
import { getPack } from './content.js';
import { levelIndex, progressId, progressRow } from './profiles.js';
import { shuffle, seeded } from './random.js';

export const KINDS = { slang: t('Сленг'), saying: t('Вислів'), rhyme: t('Віршик'), meme: t('Мем'), sentence: t('Речення') };

export function dayKey(now = new Date()) {
  const two = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

// days: { '2026-12-31': id }. Сьогоднішній вибір не змінюється до кінця дня.
// Спершу фрази рівня профілю, далі легші. Коли закінчаться, повертаються найдавніші.
export function pickDaily(items, level, days, today, seed = 1) {
  const ids = new Set(items.map((x) => x.id));
  if (ids.has(days[today])) return days[today];
  const fit = items.filter((x) => levelIndex(x.level) <= levelIndex(level));
  if (!fit.length) return null;
  const last = {};
  for (const d of Object.keys(days).sort()) last[days[d]] = d;
  const yesterday = Object.keys(days).filter((d) => d < today).sort().at(-1);
  const kindOf = (id) => items.find((x) => x.id === id)?.kind;
  const prev = kindOf(days[yesterday]);
  const fresh = shuffle(fit, seeded(seed)).filter((x) => !last[x.id])
    .sort((a, b) => levelIndex(b.level) - levelIndex(a.level) || (a.kind === prev) - (b.kind === prev));
  if (fresh.length) return fresh[0].id;
  return [...fit].sort((a, b) => last[a.id].localeCompare(last[b.id]))[0].id;
}

const seedOf = (s) => [...s].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 7);

export async function todayPhrase(profile) {
  const pack = await getPack('daily');
  const days = (await db.get('progress', progressId(profile.id, 'daily', 'days')))?.days ?? {};
  const today = dayKey();
  const id = pickDaily(Object.values(pack.phrases), profile.level, days, today, seedOf(profile.id));
  if (days[today] !== id) {
    days[today] = id;
    await db.put('progress', progressRow(profile.id, 'daily', 'days', { days }));
  }
  const past = Object.keys(days).filter((d) => d < today).sort().reverse().map((d) => ({ day: d, item: pack.phrases[days[d]] })).filter((x) => x.item);
  return { item: pack.phrases[id], past };
}
