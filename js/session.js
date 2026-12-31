import * as db from './db.js';
import * as content from './content.js';
import { available, allPacks, getIndex, entry, lookup } from './content.js';
import { loadProgress, progressRow, isKnown, levelIndex } from './profiles.js';
import { cardsOf } from './cards.js';
import { buildQueue } from './srs.js';
import { planLesson, begin, cardLimit, pickItems } from './plan.js';
import { goals, isOpen, STORY_SECONDS, DIALOGUE_SECONDS } from './mastery.js';
import { SECONDS, TALK, CHECKABLE, playable } from './exercises.js';

export const CHECK_SIZE = 5;
export const CHECK_PASS = 4;

// Звідки брати нове: обраний матеріал, теми профілю, блоки програми. Легші за рівень профілю блоки
// стоять попереду, лише якщо тест показав у них прогалини, інакше чекають наприкінці.
export function sourceOrder(profile, progress, { blocks } = getIndex(), has = (id) => !!entry(id)?.file) {
  const easy = (b) => levelIndex(b.level) < levelIndex(profile.level);
  const gaps = blocks.filter((b) => easy(b) && progress.block[b.id] && !isKnown(progress.block[b.id]));
  const ids = [profile.focus, ...profile.topics, ...gaps.map((b) => b.id), ...blocks.filter((b) => !easy(b)).map((b) => b.id), ...blocks.map((b) => b.id)];
  return [...new Set(ids)].filter((id) => id && has(id) && (id === profile.focus || !isKnown(progress.block[id])));
}

// Спершу частини не складніші за рівень профілю (в обраному вручну матеріалі будь-які), потім решта.
// Тема, де частини вже пройдено, лишається поточною, доки її не опановано: тоді units порожній.
export async function nextUnits(profile, progress) {
  const packs = await content.getPacks(sourceOrder(profile, progress));
  const fits = (pack, u) => pack.id === profile.focus || levelIndex(u.level ?? entry(pack.id).level) <= levelIndex(profile.level);
  for (const all of [false, true]) {
    for (const pack of packs) {
      const left = pack.units.filter((u) => !progress.unit[u.ref] && (all || fits(pack, u)));
      if (left.length) return { pack, units: left };
      if (!all && !pack.isBlock && !goals(pack, progress, profile.level).mastered) return { pack, units: [] };
    }
  }
  return { pack: null, units: [] };
}

// Межі уроку: урок теми складається лише з неї, урок програми з блоків програми, власних карток і фраз дня.
export const inScope = (pack, isTopic = (id) => !!entry(id) && getIndex().topics.some((x) => x.id === id)) => (ref) => {
  const id = ref.split('/')[0];
  return !pack || (pack.isBlock ? !isTopic(id) : id === pack.id);
};

const unitOf = (pack, x) => (x.unit ? `${pack.id}/${x.unit}` : null);

// Одна історія на урок: спершу непрочитана (з обраного матеріалу раніше), далі найдавніше прочитана.
export function pickStory(packs, progress, focus) {
  const open = packs.flatMap((p) => p.stories).filter((s) => isOpen(s, progress));
  const at = (s) => progress.story[s.ref]?.at ?? 0;
  const s = open.sort((a, b) => at(a) - at(b) || (b.pack === focus) - (a.pack === focus))[0];
  return s ? { ref: s.ref, est: STORY_SECONDS, last: at(s) || undefined, first: !at(s), done: true } : null;
}

function pools(packs, progress, focus) {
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
      talks.push({ ref: d.ref, unit, est: DIALOGUE_SECONDS, last: progress.dlg[d.ref]?.at, wrong: false, done: !!progress.unit[unit] });
    }
  }
  const story = pickStory(packs, progress, focus);
  if (story) talks.push(story);
  return { exercises, talks };
}

export async function createLesson(profile, minutes) {
  const progress = await loadProgress(profile.id);
  const next = await nextUnits(profile, progress);
  const mine = inScope(next.pack);
  const packs = (await allPacks()).filter((p) => mine(p.id));
  const { queue } = buildQueue((await cardsOf(profile.id)).filter((c) => mine(c.src)), Date.now(), cardLimit(minutes));
  const { exercises, talks } = pools(packs, progress, next.pack?.id);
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
