import { dayKey } from './daily.js';
import { progressId, progressRow } from './profiles.js';
import { SECONDS } from './exercises.js';
import { DIALOGUE_SECONDS, STORY_SECONDS } from './mastery.js';
import { lookup } from './content.js';
import * as db from './db.js';

// Дні занять. Завершене заняття додається в запис дня. Дні, коли таких записів ще не було,
// відновлюємо з часу карток і вправ, тому календар показує й те, що було раніше.
export async function record(pid, session, now = new Date()) {
  const { right, wrong, cards } = session.stats;
  if (!right && !wrong && !cards && session.elapsed < 20000) return;
  const day = dayKey(now);
  const old = await db.get('progress', progressId(pid, 'day', day));
  await db.put('progress', progressRow(pid, 'day', day, { lessons: (old?.lessons ?? 0) + 1, ms: (old?.ms ?? 0) + session.elapsed }));
}

const typical = { unit: () => 180, dlg: () => DIALOGUE_SECONDS, story: () => STORY_SECONDS, ex: (ref) => SECONDS[lookup(ref)?.type] ?? 25 };

// { '2027-01-01': { lessons, minutes, level } }, level від 1 до 4 — насиченість клітинки.
export function activeDays(progress, reviews) {
  const days = {};
  const day = (key) => (days[key] ??= { lessons: 0, minutes: 0, guess: 0 });
  for (const r of reviews) day(dayKey(new Date(r.at))).guess += 9;
  for (const [kind, seconds] of Object.entries(typical)) {
    for (const r of Object.values(progress[kind] ?? {})) if (r.at) day(dayKey(new Date(r.at))).guess += seconds(r.ref);
  }
  for (const r of Object.values(progress.day ?? {})) Object.assign(day(r.ref), { lessons: r.lessons, minutes: Math.max(1, Math.round(r.ms / 60000)) });
  for (const d of Object.values(days)) {
    const m = Math.max(d.minutes, d.guess / 60);
    d.level = m >= 30 ? 4 : m >= 20 ? 3 : m >= 10 ? 2 : 1;
    delete d.guess;
  }
  return days;
}

export const shift = (date, n) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
export const monday = (date) => shift(date, -((date.getDay() + 6) % 7));

// Днів поспіль. Сьогоднішній день ще не закінчився, тому без нього лік не обривається.
export function streak(days, now = new Date()) {
  let n = 0;
  for (let d = days[dayKey(now)] ? now : shift(now, -1); days[dayKey(d)]; d = shift(d, -1)) n++;
  return n;
}

export async function loadActivity(pid, progress) {
  return activeDays(progress, await db.byProfile('reviews', pid));
}
