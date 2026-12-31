import { shuffle } from './random.js';

// Розподіл хвилин за тривалістю уроку (таблиця з CLAUDE.md).
export const PLANS = {
  7: { cards: 3, new: 0, exercises: 4, talk: 0 },
  15: { cards: 4, new: 3, exercises: 5, talk: 3 },
  20: { cards: 5, new: 4, exercises: 7, talk: 4 },
  30: { cards: 6, new: 5, exercises: 9, talk: 10 },
};

export const MIN = 60000;
const CARD_SECONDS = 9; // з запасом: межу однаково тримає час, а не кількість

export const cardLimit = (minutes) => Math.floor((PLANS[minutes].cards * 60) / CARD_SECONDS);

// pool: [{ref, est, last, wrong, fresh, first}]. Спершу щойно відкрита історія, потім вправи до щойно вивченого, далі
// ті, де була помилка, далі ще не роблені, далі найдавніші.
export function pickItems(pool, minutes, rng = Math.random) {
  const rank = (x) => (x.first ? -1 : x.fresh ? 0 : x.wrong ? 1 : x.last ? 3 : 2);
  const sorted = shuffle(pool, rng).sort((a, b) => rank(a) - rank(b) || (a.last ?? 0) - (b.last ?? 0));
  const out = [];
  let left = minutes * 60 * 1.4;
  for (const x of sorted) {
    if (left <= 0) break;
    out.push(x);
    left -= x.est ?? 25;
  }
  return out;
}

export function planLesson({ minutes, queue, units = [], exercises = [], talks = [], rng }) {
  const p = PLANS[minutes];
  // В уроках від 15 хвилин картки ніколи не беруть більше третини часу.
  const cardMin = minutes >= 15 ? Math.min(p.cards, minutes / 3) : p.cards;
  const sections = [{ type: 'cards', budget: cardMin * MIN, items: queue.map((c) => c.id) }];

  const chosen = [];
  if (p.new) {
    let left = p.new;
    for (const u of units) {
      if (chosen.length && left < u.minutes) break;
      chosen.push(u);
      left -= u.minutes;
    }
    // На початку теми карток і вправ ще обмаль: у довшому уроці беремо другу частину, щоб він не був порожній.
    const ready = [...exercises, ...talks].filter((x) => x.done || chosen.some((u) => u.ref === x.unit)).reduce((n, x) => n + (x.est ?? 25), 0);
    if (minutes >= 20 && chosen.length === 1 && units[1] && ready < (p.exercises + p.talk) * 60) chosen.push(units[1]);
    sections.push({ type: 'new', budget: p.new * MIN, items: chosen.map((u) => u.ref) });
  }
  // Вправи до нової частини беремо лише тоді, коли ця частина є в уроці.
  const taught = new Set(chosen.map((u) => u.ref));
  const usable = (x) => x.done || taught.has(x.unit);
  const mark = (x) => ({ ...x, fresh: taught.has(x.unit) });
  sections.push({ type: 'exercises', budget: p.exercises * MIN, items: pickItems(exercises.filter(usable).map(mark), p.exercises, rng).map((x) => x.ref) });
  if (p.talk) sections.push({ type: 'talk', budget: p.talk * MIN, items: pickItems(talks.filter(usable).map(mark), p.talk, rng).map((x) => x.ref) });
  return sections;
}

// --- Рух уроком. Чисті функції над записом сесії. ---

export const currentItem = (s) => {
  const sec = s.sections[s.at];
  return sec ? { type: sec.type, ref: sec.items[s.item] } : null;
};

function enter(s) {
  // Час, який не забрав попередній розділ, дістається наступним. Якщо попередній
  // затягнувся, розділ однаково отримує щонайменше половину свого часу.
  const planned = s.sections.slice(0, s.at + 1).reduce((n, x) => n + (x.budget ?? 0), 0);
  const sec = s.sections[s.at];
  sec.end = sec.budget == null ? null : Math.max(planned, s.elapsed + sec.budget / 2);
}

function settle(s) {
  while (s.at < s.sections.length && s.item >= s.sections[s.at].items.length) {
    s.at++;
    s.item = 0;
    if (s.at < s.sections.length) enter(s);
  }
  s.finished = s.at >= s.sections.length;
  return s;
}

export function begin(session) {
  const s = { ...session, at: 0, item: 0, elapsed: 0, sub: null, finished: false };
  if (s.sections.length) enter(s);
  return settle(s);
}

export function advance(session) {
  const s = { ...session, sections: session.sections.map((x) => ({ ...x })), item: session.item + 1, sub: null };
  const sec = s.sections[s.at];
  if (sec.end != null && s.elapsed >= sec.end) s.item = sec.items.length;
  return settle(s);
}

// Картку, яку забули, показуємо ще раз за кілька інших.
export function requeue(session, ref, gap = 4) {
  const s = { ...session, sections: session.sections.map((x) => ({ ...x, items: [...x.items] })) };
  const { items } = s.sections[s.at];
  items.splice(Math.min(items.length, s.item + 1 + gap), 0, ref);
  return s;
}

export function dropUnit(session, isOfUnit) {
  return { ...session, sections: session.sections.map((x, i) => (i <= session.at ? x : { ...x, items: x.items.filter((r) => !isOfUnit(r)) })) };
}
