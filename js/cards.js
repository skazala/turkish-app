import { t } from './i18n.js';
import * as db from './db.js';
import { lookup } from './content.js';
import { newId } from './profiles.js';
import { newState, rate, buildQueue, startOfDay } from './srs.js';

export const KIND_NAMES = { tr: t('з турецької'), uk: t('з української'), listen: t('на слух'), gap: t('пропущений суфікс') };
const DAY = 86400000;

// Знімок тексту лежить у самій картці, тому вона працює, навіть якщо пакета немає.
function snapshot(item) {
  const snap = { tr: item.tr, uk: item.uk };
  if (item.audio) snap.audio = item.audio;
  if (item.isWord) {
    const p = lookup(`${item.pack}/${item.phrase}`);
    if (p) snap.ex = { tr: p.tr, uk: p.uk, ...(p.audio && { audio: p.audio }) };
  }
  if (item.ex) snap.ex = item.ex;
  if (item.gap) snap.gap = item.gap;
  if (!item.reviewed) snap.unreviewed = true;
  return snap;
}

const kindsFor = (item) => (item.isWord ? ['tr', 'uk', 'listen'] : item.gap ? ['gap', 'listen'] : ['tr', 'listen']);

function makeCards(profileId, src, kinds, snap, extra = {}) {
  const now = Date.now();
  const note = `${profileId}|${src}`;
  // Різні види однієї картки з'являються в різні дні.
  return kinds.map((kind, i) => {
    const due = i === 0 ? now : startOfDay(now) + i * DAY + DAY / 2;
    return { id: `${note}|${kind}`, profileId, note, src, kind, due, fsrs: newState(due), snap, createdAt: now, ...extra };
  });
}

export const cardsOf = (pid) => db.byProfile('cards', pid);
export const hasCards = (cards, ref) => cards.some((c) => c.src === ref);

export async function addItem(profileId, item) {
  const cards = makeCards(profileId, item.ref, kindsFor(item), snapshot(item));
  // Наявної картки не чіпаємо, щоб не стерти її розклад.
  const fresh = [];
  for (const c of cards) if (!(await db.get('cards', c.id))) fresh.push(c);
  if (fresh.length) await db.write({ put: { cards: fresh } });
  return fresh.length;
}

export async function addOwn(profileId, { tr, uk, exTr, exUk }) {
  const snap = { tr, uk, ex: { tr: exTr, uk: exUk } };
  const cards = makeCards(profileId, `own/${newId()}`, ['tr', 'uk', 'listen'], snap, { own: true });
  await db.write({ put: { cards } });
}

export async function removeNote(cards, src) {
  await db.write({ del: { cards: cards.filter((c) => c.src === src).map((c) => c.id) } });
}

// Свіжий текст із пакета важливіший за знімок: так виправлення доходять до старих карток.
export function resolve(card) {
  if (card.own) return card.snap;
  const item = lookup(card.src);
  return item ? snapshot(item) : card.snap;
}

export function applyRating(card, rating, now = Date.now()) {
  const fsrs = rate(card.fsrs, rating, now);
  const updated = { ...card, fsrs, due: fsrs.due };
  const review = { id: newId(), profileId: card.profileId, card: card.id, rating, at: now, state: card.fsrs.state };
  return { updated, review };
}

export const queueFor = async (pid, max) => buildQueue(await cardsOf(pid), Date.now(), max);
