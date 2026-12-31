import * as db from './db.js';
import * as content from './content.js';
import { available, allPacks, getIndex, entry, lookup } from './content.js';
import { loadProgress, progressRow, isKnown } from './profiles.js';
import { cardsOf } from './cards.js';
import { buildQueue } from './srs.js';
import { planLesson, begin, cardLimit, pickItems } from './plan.js';
import { SECONDS, TALK, CHECKABLE, playable } from './exercises.js';

export const CHECK_SIZE = 5;
export const CHECK_PASS = 4;

// Звідки брати нове: обраний матеріал, далі теми профілю, далі блоки програми по черзі.
export function sourceOrder(profile, progress) {
  const ids = [profile.focus, ...profile.topics, ...getIndex().blocks.map((b) => b.id)];
  return [...new Set(ids)].filter((id) => id && entry(id)?.file && (id === profile.focus || !isKnown(progress.block[id])));
}

export async function nextUnits(profile, progress) {
  for (const id of sourceOrder(profile, progress)) {
    const pack = await content.getPack(id).catch(() => null);
    const left = pack?.units.filter((u) => !progress.unit[u.ref]) ?? [];
    if (left.length) return { pack, units: left };
  }
  return { pack: null, units: [] };
}

const unitOf = (pack, x) => (x.unit ? `${pack.id}/${x.unit}` : null);

function pools(packs, progress) {
  const exercises = [], talks = [];
  for (const pack of packs) {
    for (const ex of pack.exercises) {
      if (!playable(ex)) continue;
      const row = progress.ex[ex.ref];
      const unit = unitOf(pack, ex);
      const item = { ref: ex.ref, unit, est: SECONDS[ex.type], last: row?.at, wrong: row && !row.ok, done: !!progress.unit[unit] };
      (TALK.includes(ex.type) ? talks : exercises).push(item);
    }
    for (const d of pack.dialogues) {
      const unit = unitOf(pack, d);
      talks.push({ ref: d.ref, unit, est: 120, last: progress.dlg[d.ref]?.at, wrong: false, done: !!progress.unit[unit] });
    }
  }
  return { exercises, talks };
}

export async function createLesson(profile, minutes) {
  const progress = await loadProgress(profile.id);
  const packs = await allPacks();
  const next = await nextUnits(profile, progress);
  const { queue } = buildQueue(await cardsOf(profile.id), Date.now(), cardLimit(minutes));
  const { exercises, talks } = pools(packs, progress);
  // «Мало часу?» не має окремого слухання, тож короткі вправи на слух ідуть разом з іншими.
  const pool = minutes === 7 ? [...exercises, ...talks.filter((t) => t.est < 60)] : exercises;
  const sections = planLesson({
    minutes, queue, exercises: pool, talks,
    units: next.units.map((u) => ({ ref: u.ref, minutes: u.minutes ?? 3 })),
  });
  return save(begin({ id: profile.id, profileId: profile.id, kind: 'lesson', minutes, sections, startedAt: Date.now(), stats: { right: 0, wrong: 0, cards: 0 } }));
}

export async function createCardsOnly(profile) {
  const { queue } = buildQueue(await cardsOf(profile.id), Date.now());
  return save(begin({ id: profile.id, profileId: profile.id, kind: 'cards', sections: [{ type: 'cards', items: queue.map((c) => c.id) }], startedAt: Date.now(), stats: { right: 0, wrong: 0, cards: 0 } }));
}

// Перевірка на 5 запитань, якою закривають знайому тему.
export async function createCheck(profile, packId) {
  const pack = await content.getPack(packId);
  const pool = pack.exercises.filter((x) => CHECKABLE.includes(x.type) && playable(x)).map((x) => ({ ref: x.ref, est: 1 }));
  const items = pickItems(pool, 100).slice(0, CHECK_SIZE).map((x) => x.ref);
  return save(begin({ id: profile.id, profileId: profile.id, kind: 'check', pack: packId, sections: [{ type: 'exercises', items }], startedAt: Date.now(), stats: { right: 0, wrong: 0, cards: 0 } }));
}

// Вільне тренування: вправи однієї сторінки довідника, однієї частини або один діалог.
export async function createPractice(profile, items, title) {
  return save(begin({ id: profile.id, profileId: profile.id, kind: 'practice', title, sections: [{ type: 'exercises', items }], startedAt: Date.now(), stats: { right: 0, wrong: 0, cards: 0 } }));
}

export async function save(session, extra = {}) {
  await db.write({ put: { sessions: [session], ...extra } });
  return session;
}
export const load = (pid) => db.get('sessions', pid);
export const drop = (pid) => db.del('sessions', pid);

export const exResult = (pid, ref, ok, old) => progressRow(pid, 'ex', ref, { ok, at: Date.now(), right: (old?.right ?? 0) + (ok ? 1 : 0), wrong: (old?.wrong ?? 0) + (ok ? 0 : 1) });

export const ruleExercises = (rule) => content.packOf(rule.ref).exercises.filter((x) => x.rule === rule.id && playable(x)).map((x) => x.ref);
export { available, lookup };
