import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FORMAT_VERSION, makeBackup, parseBackup, upgradeStores } from '../js/format.js';
import { newState, rate, buildQueue, isDue, intervals, Rating, State } from '../js/srs.js';
import { PLANS, planLesson, begin, advance, currentItem, requeue, cardLimit, MIN } from '../js/plan.js';
import { expandSuffix, matchRule, compareAnswer, parseMarkup, normalize } from '../js/text.js';
import { startTest, nextQuestion, answer, result, isDone, MIN_QUESTIONS, MAX_QUESTIONS } from '../js/leveltest.js';
import { pickVariant } from '../js/dialogue.js';
import { pickDaily, dayKey } from '../js/daily.js';
import { seeded } from '../js/random.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../content/${f}`, import.meta.url), 'utf8'));
const DAY = 86400000;
const NOW = +new Date(2026, 11, 30, 10);

const profile = (id) => ({ id, name: id, level: 'A1', topics: [], settings: {} });
const stores = (n) => {
  const ids = Array.from({ length: n }, (_, i) => `p${i}`);
  return { meta: [], profiles: ids.map(profile), cards: ids.map((id) => ({ id: `${id}|c`, profileId: id, due: 1, fsrs: {}, snap: {} })), progress: [], sessions: [], reviews: [] };
};

test('копія зберігає будь-яку кількість профілів', () => {
  const back = parseBackup(JSON.stringify(makeBackup(stores(50))));
  assert.equal(back.profiles.length, 50);
  assert.equal(back.cards.length, 50);
});

test('чужий, пошкоджений і новіший файл не приймається', () => {
  assert.throws(() => parseBackup('abc'), /не вдалося прочитати/);
  assert.throws(() => parseBackup('{"a":1}'), /не файл копії/);
  assert.throws(() => parseBackup(JSON.stringify({ ...makeBackup(stores(1)), format: FORMAT_VERSION + 1 })), /новішою/);
  const orphan = stores(1);
  orphan.cards.push({ id: 'x', profileId: 'нема', due: 1, fsrs: {}, snap: {} });
  assert.throws(() => parseBackup(JSON.stringify(makeBackup(orphan))), /без профілю/);
});

test('оновлення формату проходить усі кроки по черзі', () => {
  const up = { 2: (d) => ({ ...d, log: ['2'] }), 4: (d) => ({ ...d, log: [...d.log, '4'] }) };
  assert.deepEqual(upgradeStores({}, 1, 4, up).log, ['2', '4']);
  assert.deepEqual(upgradeStores({ log: ['2'] }, 3, 4, up).log, ['2', '4']);
});

const mk = (id, over = {}) => ({ id, note: over.note ?? id, due: NOW, createdAt: 0, fsrs: newState(NOW), ...over });
const learned = (id, daysAgo, over) => {
  const at = NOW - daysAgo * DAY;
  const fsrs = rate(newState(at), Rating.Good, at, { fuzz: false });
  return mk(id, { fsrs, due: fsrs.due, ...over });
};

test('FSRS: забуте повертається за хвилини, знайоме за дні', () => {
  const iv = intervals(newState(NOW), NOW);
  assert.ok(iv[Rating.Again] <= 10 * MIN);
  assert.ok(iv[Rating.Good] >= DAY);
  assert.ok(iv[Rating.Easy] > iv[Rating.Good]);
  const s = rate(newState(NOW), Rating.Good, NOW, { fuzz: false });
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s, 'стан переживає збереження у файл');
  const later = rate(s, Rating.Good, s.due, { fuzz: false });
  assert.ok(later.due - s.due > s.due - NOW, 'проміжки ростуть');
});

test('картка на сьогоднішній вечір доступна зранку, завтрашня ні', () => {
  const c = learned('a', 1);
  assert.ok(isDue({ ...c, due: +new Date(2026, 11, 30, 23) }, NOW));
  assert.ok(!isDue({ ...c, due: +new Date(2026, 11, 31, 0, 5) }, NOW));
});

test('черга: обмеження, один вид слова за день, решта відкладається', () => {
  const cards = Array.from({ length: 100 }, (_, i) => learned(`c${i}`, 20));
  const { queue, postponed } = buildQueue(cards, NOW, cardLimit(15));
  assert.equal(queue.length, cardLimit(15));
  assert.equal(postponed, 100 - queue.length);
  const pair = [learned('w|tr', 20, { note: 'w' }), learned('w|uk', 20, { note: 'w' })];
  assert.equal(buildQueue(pair, NOW).queue.length, 1);
  const reviewed = { ...pair[0], fsrs: { ...pair[0].fsrs, last_review: NOW - 1000 }, due: NOW + 5 * DAY };
  assert.equal(buildQueue([reviewed, pair[1]], NOW).queue.length, 0);
});

test('розподіл хвилин збігається з тривалістю, картки не більше третини', () => {
  for (const [m, p] of Object.entries(PLANS)) {
    assert.equal(p.cards + p.new + p.exercises + p.talk, Number(m));
    if (m >= 15) assert.ok(planLesson({ minutes: Number(m), queue: [] })[0].budget <= (m * MIN) / 3);
  }
});

const ex = (n, unit, done) => Array.from({ length: n }, (_, i) => ({ ref: `${unit}-${i}`, unit, est: 25, done }));

test('вправи беруться лише до вивченого або до нового в цьому уроці', () => {
  const units = [{ ref: 'u1', minutes: 3 }, { ref: 'u2', minutes: 3 }];
  const exercises = [...ex(5, 'u1', false), ...ex(5, 'u2', false), ...ex(5, 'u0', true)];
  const long = planLesson({ minutes: 15, queue: [], units, exercises, rng: seeded(1) });
  assert.deepEqual(long.map((s) => s.type), ['cards', 'new', 'exercises', 'talk']);
  assert.deepEqual(long[1].items, ['u1']);
  assert.ok(long[2].items.every((r) => !r.startsWith('u2')));
  assert.ok(long[2].items[0].startsWith('u1'), 'спершу вправи до нового');
  const short = planLesson({ minutes: 7, queue: [], units, exercises, rng: seeded(1) });
  assert.deepEqual(short.map((s) => s.type), ['cards', 'exercises']);
  assert.ok(short[1].items.every((r) => r.startsWith('u0')));
});

function run(session, seconds) {
  let s = session, spent = {}, guard = 0;
  while (!s.finished && guard++ < 1000) {
    const { type } = currentItem(s);
    s = { ...s, elapsed: s.elapsed + seconds(type) * 1000 };
    spent[type] = (spent[type] ?? 0) + seconds(type);
    s = advance(s);
  }
  return { s, spent };
}

test('урок тримається часу, картки зупиняються на своїй межі', () => {
  for (const minutes of [15, 20, 30]) {
    const sections = planLesson({ minutes, queue: ex(200, 'c', true).map((x) => ({ id: x.ref })), units: [{ ref: 'u', minutes: 3 }], exercises: ex(200, 'a', true), talks: ex(200, 't', true), rng: seeded(2) });
    const { s, spent } = run(begin({ sections }), (t) => (t === 'new' ? 180 : 25));
    assert.ok(s.finished);
    assert.ok(spent.cards <= (minutes * 60) / 3 + 25, `картки ${spent.cards}`);
    assert.ok(s.elapsed / MIN <= minutes * 1.15, `урок ${s.elapsed / MIN}`);
  }
});

test('порожні розділи пропускаються, забута картка повертається пізніше', () => {
  let s = begin({ sections: [{ type: 'cards', items: [] }, { type: 'exercises', items: ['a'] }] });
  assert.equal(currentItem(s).ref, 'a');
  assert.ok(advance(s).finished);
  assert.ok(begin({ sections: [{ type: 'cards', items: [] }] }).finished);
  s = advance(requeue(begin({ sections: [{ type: 'cards', items: ['a', 'b', 'c'] }] }), 'a'));
  assert.deepEqual(s.sections[0].items, ['a', 'b', 'c', 'a']);
  assert.equal(currentItem(s).ref, 'b');
});

test('суфікси: розгортання і пошук', () => {
  assert.deepEqual(expandSuffix('-(y)Abil').sort(), ['abil', 'ebil', 'yabil', 'yebil']);
  assert.ok(expandSuffix('-DAn').includes('ten'));
  const rule = { title: 'Можливість', suffixes: ['-(y)Abil'] };
  for (const q of ['-ebil', 'ebil', '-yabil', '-ebilirim', 'можлив']) assert.ok(matchRule(rule, q) > 0, q);
  assert.equal(matchRule(rule, '-iyor'), 0);
  assert.ok(matchRule(read('blocks/a2-1.json').rules[0], '-ın') > 0);
});

test('порівняння відповідей враховує турецькі літери', () => {
  assert.equal(normalize('IŞIK İyi'), 'ışık iyi');
  assert.equal(compareAnswer('geç kalma', 'Geç kalma!'), 'exact');
  assert.equal(compareAnswer('gec kalma', 'Geç kalma!'), 'letters');
  assert.equal(compareAnswer('geç kal', 'Geç kalma!'), 'wrong');
  assert.deepEqual(parseMarkup('ev{im:1}{de:2}').map((p) => p.c), [0, 1, 2]);
});

test('співрозмовник не повторює попередню відповідь', () => {
  for (let last = 0; last < 3; last++) for (let i = 0; i < 50; i++) assert.notEqual(pickVariant(3, last), last);
  assert.equal(pickVariant(1, 0), 0);
});

test('фраза дня: стала протягом дня, без повторів, не складніша за рівень', () => {
  const items = Object.entries(read('daily.json').phrases).map(([id, x]) => ({ id, ...x }));
  for (const level of ['A1', 'A2', 'B1']) {
    const fit = items.filter((x) => x.level <= level).length;
    const days = {};
    for (let i = 0; i < fit; i++) {
      const day = dayKey(new Date(2027, 0, 1 + i));
      days[day] = pickDaily(items, level, days, day, 5);
      assert.equal(pickDaily(items, level, days, day, 9), days[day]);
      assert.ok(items.find((x) => x.id === days[day]).level <= level);
    }
    assert.equal(new Set(Object.values(days)).size, fit);
    assert.equal(items.find((x) => x.id === days['2027-01-01']).level, level, 'спершу свій рівень');
    assert.equal(pickDaily(items, level, days, '2028-01-01', 5), days['2027-01-01'], 'далі найдавніша');
  }
});

// --- Тест рівня на вигаданих учнях ---
const { blocks } = read('index.json');
const { questions } = read('leveltest.json');
function simulate(edge, rng, skills = ['grammar', 'words', 'listening']) {
  let t = startTest(blocks, skills);
  let first;
  for (let q; (q = nextQuestion(t, questions, rng));) {
    first ??= q;
    const i = blocks.findIndex((b) => b.id === q.block);
    t = answer(t, q, i < edge ? rng() < 0.95 : rng() < 0.15);
  }
  return { t, first, r: result(t) };
}

test('тест рівня: 20–30 запитань, без повторів, старт на межі А1 і А2', () => {
  const rng = seeded(7);
  for (let edge = 0; edge <= blocks.length; edge++) for (const skills of [['grammar', 'words', 'listening'], ['grammar', 'words']]) {
    const { t, first } = simulate(edge, rng, skills);
    assert.ok(t.asked.length >= MIN_QUESTIONS && t.asked.length <= MAX_QUESTIONS, `${edge}: ${t.asked.length}`);
    assert.equal(new Set(t.asked.map((a) => a.id)).size, t.asked.length);
    assert.ok(['a1-5', 'a1-6', 'a2-1', 'a2-2'].includes(first.block), first.block);
    assert.ok(isDone(t));
  }
});

test('тест рівня знаходить межу з точністю близько двох блоків', () => {
  const rng = seeded(11);
  let miss = 0, n = 0;
  for (let edge = 0; edge <= blocks.length; edge++) for (let k = 0; k < 20; k++) {
    const { r } = simulate(edge, rng);
    const found = blocks.findIndex((b) => b.id === r.startBlock);
    miss += Math.abs(found - Math.min(edge, blocks.length - 1));
    n++;
  }
  console.log('середня похибка, блоків:', (miss / n).toFixed(2));
  assert.ok(miss / n < 1.5);
  assert.equal(simulate(0, seeded(3)).r.level, 'A1');
  assert.equal(simulate(18, seeded(3)).r.level, 'B1');
  assert.equal(simulate(8, seeded(3), ['grammar', 'words']).r.map['a1-1'].listening, 'unchecked');
});

test('кожен напис інтерфейсу має англійський переклад з тими самими змінними', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  const en = (await import('../js/en.js')).default;
  const js = new URL('../js/', import.meta.url);
  const src = readdirSync(js, { recursive: true }).filter((f) => f.endsWith('.js') && f !== 'en.js').map((f) => readFileSync(new URL(f, js), 'utf8')).join('\n');
  const used = [...src.matchAll(/\bt\('([^']*)'/g)].map((m) => m[1]);
  assert.ok(used.length > 200);
  assert.deepEqual([...new Set(used)].filter((k) => !en[k]), [], 'немає перекладу');
  assert.deepEqual(Object.keys(en).filter((k) => !src.includes(`'${k}'`)), [], 'зайві переклади');
  const vars = (x) => [...x.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const [k, v] of Object.entries(en)) { assert.deepEqual(vars(v), vars(k), k); assert.ok(!/[а-яіїєґ]/i.test(v), v); }
});

test('історія відкривається після своїх частин і стоїть першою, доки не прочитана', async () => {
  const { pickStory } = await import('../js/session.js');
  const story = (pack, id, after) => ({ ref: `${pack}/${id}`, pack, after });
  const packs = [{ stories: [story('a', 's1', ['u1']), story('a', 's2', ['u1', 'u2'])] }, { stories: [story('b', 's1', ['u1'])] }];
  const unit = { 'a/u1': 1, 'b/u1': 1 };
  assert.equal(pickStory(packs, { unit: {}, story: {} }), null);
  assert.equal(pickStory(packs, { unit, story: {} }, 'b').ref, 'b/s1');
  assert.equal(pickStory(packs, { unit, story: { 'b/s1': { at: 5 } } }, 'b').ref, 'a/s1');
  const old = pickStory(packs, { unit, story: { 'b/s1': { at: 5 }, 'a/s1': { at: 9 } } });
  assert.deepEqual([old.ref, old.first], ['b/s1', false]);
  const talks = [...ex(20, 't', true), { ...pickStory(packs, { unit, story: {} }) }];
  assert.equal(planLesson({ minutes: 15, queue: [], talks, rng: seeded(3) }).at(-1).items[0], 'a/s1');
});

test('опановано: частини, розмови, історії й 80% вправ свого рівня', async () => {
  const { goals } = await import('../js/mastery.js');
  const pack = { id: 'p', units: [{ id: 'u1', ref: 'p/u1', level: 'A1' }, { id: 'u2', ref: 'p/u2', level: 'A2' }],
    exercises: Array.from({ length: 10 }, (_, i) => ({ ref: `p/e${i}`, unit: i < 5 ? 'u1' : 'u2', type: 'choice' })),
    dialogues: [{ ref: 'p/d1', unit: 'u1' }], stories: [{ ref: 'p/s1', after: ['u1'] }, { ref: 'p/s2', after: ['u1', 'u2'] }] };
  const progress = { unit: {}, ex: {}, dlg: {}, story: {} };
  const start = goals(pack, progress, 'A1', 'A1');
  assert.deepEqual([start.units.need, start.exercises.need, start.stories.need, start.mastered], [1, 4, 1, false]);
  assert.ok(start.lessons >= 1);
  progress.unit['p/u1'] = {}; progress.dlg['p/d1'] = { at: 1 }; progress.story['p/s1'] = {};
  for (let i = 0; i < 3; i++) progress.ex[`p/e${i}`] = { ok: true };
  progress.ex['p/e3'] = { ok: false };
  assert.equal(goals(pack, progress, 'A1', 'A1').mastered, false);
  progress.ex['p/e3'].ok = true;
  assert.deepEqual([goals(pack, progress, 'A1', 'A1').mastered, goals(pack, progress, 'A1', 'A1').lessons], [true, 0]);
  assert.equal(goals(pack, progress, 'A2', 'A1').mastered, false);
});

test('урок теми бере матеріал лише з неї, урок програми лише з програми', async () => {
  const { inScope } = await import('../js/session.js');
  const refs = ['veteriner/w1', 'seramik/w1', 'a1-1/w1', 'a1-2/w1', 'own/x'];
  const pick = (pack) => refs.filter(inScope(pack, (id) => ['veteriner', 'seramik'].includes(id)));
  assert.deepEqual(pick({ id: 'veteriner' }), ['veteriner/w1']);
  assert.deepEqual(pick({ id: 'a1-2', isBlock: true }), ['a1-1/w1', 'a1-2/w1', 'own/x']);
  assert.deepEqual(pick(null), refs);
});

test('календар: час із записів, давні дні з карток і вправ, дні поспіль', async () => {
  const { activeDays, streak } = await import('../js/activity.js');
  const at = (m, d) => +new Date(2026, m, d, 12);
  const days = activeDays({ unit: {}, dlg: {}, story: {}, ex: { a: { ref: 'a', at: at(11, 28) } }, day: { '2026-12-30': { ref: '2026-12-30', lessons: 2, ms: 21 * 60000 } } },
    [...Array(80).fill({ at: at(11, 29) }), { at: at(11, 30) }, { at: at(11, 20) }]);
  assert.deepEqual(days, { '2026-12-28': { lessons: 0, minutes: 0, level: 1 }, '2026-12-29': { lessons: 0, minutes: 0, level: 2 }, '2026-12-30': { lessons: 2, minutes: 21, level: 3 }, '2026-12-20': { lessons: 0, minutes: 0, level: 1 } });
  assert.equal(streak(days, new Date(2026, 11, 30, 23)), 3);
  assert.equal(streak(days, new Date(2026, 11, 31, 9)), 3, 'сьогодні ще попереду');
  assert.equal(streak(days, new Date(2027, 0, 1)), 0);
});

test('у перевірці теми немає запитань за сюжетом, а запитань вистачає', async () => {
  const { checkable } = await import('../js/exercises.js');
  const index = read('index.json');
  for (const e of [...index.blocks, ...index.topics].filter((x) => x.file)) {
    const ok = read(e.file).exercises.filter((x) => x.type !== 'listen' && checkable(x));
    assert.ok(ok.length >= 15, `${e.id}: ${ok.length}`);
    assert.ok(ok.every((x) => !x.context));
  }
});

test('перший довгий урок теми бере другу частину, коли вправ обмаль', () => {
  const units = ['u0', 'u1', 'u2'].map((ref) => ({ ref, minutes: 3 }));
  const few = units.flatMap((u) => Array.from({ length: 8 }, (_, i) => ({ ref: `${u.ref}/${i}`, unit: u.ref, est: 25 })));
  const fresh = (minutes, exercises) => planLesson({ minutes, queue: [], units, exercises, rng: seeded(1) })[1].items;
  assert.deepEqual([15, 20, 30].map((m) => fresh(m, few).length), [1, 2, 2]);
  assert.deepEqual(fresh(20, [...few, ...ex(60, 'old', true)]), ['u0']);
});

test('нове береться за рівнем профілю, легші блоки лише за прогалинами', async () => {
  const { sourceOrder } = await import('../js/session.js');
  const blocks = [['a1-1', 'A1'], ['a1-2', 'A1'], ['a2-1', 'A2'], ['a2-2', 'A2'], ['b1-1', 'B1']].map(([id, level]) => ({ id, level }));
  const order = (p, block = {}) => sourceOrder({ level: 'A2', topics: [], focus: null, ...p }, { block }, { blocks }, () => true);
  const known = { grammar: 'known', words: 'known', listening: 'known' };
  assert.deepEqual(order({}), ['a2-1', 'a2-2', 'b1-1', 'a1-1', 'a1-2']);
  assert.deepEqual(order({}, { 'a1-1': known, 'a1-2': { ...known, words: 'partial' }, 'a2-1': known }), ['a1-2', 'a2-2', 'b1-1']);
  assert.deepEqual(order({ level: 'A1', topics: ['okul'], focus: 'a2-2' }), ['a2-2', 'okul', 'a1-1', 'a1-2', 'a2-1', 'b1-1']);
});
