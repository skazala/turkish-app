import { t } from './i18n.js';
import { fsrs, createEmptyCard, Rating, State } from '../vendor/ts-fsrs/ts-fsrs.mjs';

export { Rating, State };

const make = (fuzz) => fsrs({
  request_retention: 0.9,
  maximum_interval: 365,
  enable_fuzz: fuzz,
  enable_short_term: true,
  learning_steps: ['10m'],
  relearning_steps: ['10m'],
});
const live = make(true);
const steady = make(false);

const DAY = 86400000;
const pack = (c) => ({ ...c, due: +c.due, last_review: c.last_review ? +c.last_review : null });
const unpack = (s) => {
  const c = { ...s, due: new Date(s.due) };
  if (s.last_review) c.last_review = new Date(s.last_review); else delete c.last_review;
  return c;
};

export const newState = (due) => pack(createEmptyCard(new Date(due)));

export function rate(state, rating, now, { fuzz = true } = {}) {
  const { card } = (fuzz ? live : steady).next(unpack(state), new Date(now), rating);
  return pack(card);
}

// Проміжки для чотирьох кнопок оцінки, у мілісекундах.
export function intervals(state, now) {
  const out = {};
  for (const r of [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy]) out[r] = rate(state, r, now, { fuzz: false }).due - now;
  return out;
}

export const retrievability = (state, now) =>
  state.state === State.New ? 0 : steady.get_retrievability(unpack(state), new Date(now), false);

export function endOfDay(now) { const d = new Date(now); d.setHours(23, 59, 59, 999); return +d; }
export function startOfDay(now) { const d = new Date(now); d.setHours(0, 0, 0, 0); return +d; }

const isStep = (c) => c.fsrs.state === State.Learning || c.fsrs.state === State.Relearning;

// Повторення рахуємо днями: картка на сьогоднішній вечір доступна вже зранку.
export const isDue = (card, now) => card.due <= (isStep(card) ? now : endOfDay(now));

// Черга на урок. З одного слова за день беремо лише один вид картки, щоб відповідь
// на першу не підказувала другу. Усе понад max лишається на наступні дні.
export function buildQueue(cards, now, max = Infinity) {
  const today = startOfDay(now);
  const seenToday = new Map();
  for (const c of cards) if (c.fsrs.last_review >= today) seenToday.set(c.note, c.id);

  const due = cards.filter((c) => isDue(c, now));
  const steps = due.filter(isStep).sort((a, b) => a.due - b.due);
  // Спершу ті, які ще легко врятувати: так за обмежений час зберігається найбільше.
  const reviews = due.filter((c) => c.fsrs.state === State.Review)
    .map((c) => [c, retrievability(c.fsrs, now)]).sort((a, b) => b[1] - a[1]).map(([c]) => c);
  const fresh = due.filter((c) => c.fsrs.state === State.New).sort((a, b) => a.due - b.due || a.createdAt - b.createdAt);

  const mixed = [];
  while (reviews.length || fresh.length) {
    mixed.push(...reviews.splice(0, 3));
    if (fresh.length) mixed.push(fresh.shift());
  }
  const notes = new Set();
  const queue = [];
  let postponed = 0;
  for (const c of [...steps, ...mixed]) {
    const other = seenToday.get(c.note);
    if (notes.has(c.note) || (other && other !== c.id)) continue;
    notes.add(c.note);
    if (queue.length < max) queue.push(c); else postponed++;
  }
  return { queue, postponed };
}

export function formatInterval(ms) {
  if (ms < 3600000) return t('{n} хв', { n: Math.max(1, Math.round(ms / 60000)) });
  if (ms < DAY) return t('{n} год', { n: Math.round(ms / 3600000) });
  const d = Math.round(ms / DAY);
  if (d < 30) return t('{n} дн', { n: d });
  if (d < 365) return t('{n} міс', { n: Math.round(d / 30) });
  return t('{n} р', { n: Math.round(d / 365) });
}
