import { t } from '../i18n.js';
import { h, btn, toast, icon } from '../ui.js';
import * as C from '../content.js';
import * as S from '../session.js';
import * as db from '../db.js';
import { launch } from './lesson.js';
import { state } from '../state.js';
import { header, wordRow, phraseRow, factBox, STATUS_NAMES } from '../parts.js';
import { loadProgress, saveProfile, levelName, isKnown, progressRow } from '../profiles.js';
import { checkable } from '../exercises.js';
import { goals, isOpen } from '../mastery.js';
import { go } from '../router.js';

export async function topics() {
  const p = state.profile;
  const progress = await loadProgress(p.id);
  const idx = C.getIndex();
  const row = (e) => {
    const done = Object.keys(progress.unit).filter((r) => r.startsWith(`${e.id}/`)).length;
    const status = !e.file ? t('готується') : isKnown(progress.block[e.id]) ? STATUS_NAMES.known : progress.mastered[e.id]?.level === p.level ? t('опановано') : done ? t('пройдено частин: {n}', { n: done }) : '';
    return h('a.list-row', { href: `#/pack/${e.id}`, class: e.file ? '' : 'soon' }, h('span', h('b', e.code ? `${e.code}  ${e.title}` : e.title), h('small', e.about)), h('span.status', status), icon('next'));
  };
  const mine = idx.topics.filter((t) => p.topics.includes(t.id));
  const rest = idx.topics.filter((t) => !p.topics.includes(t.id));
  // Теми з полем group стоять під власним заголовком, решта разом.
  const groups = [...new Set(rest.map((x) => x.group ?? ''))].sort((a, b) => !!a - !!b);
  return h('div.screen', header(t('Теми і програма')),
    h('p.note', t('Порядок вільний: будь-яку тему можна почати зараз.')),
    mine.length > 0 && [h('h2', t('Мої теми')), h('div.list', mine.map(row))],
    groups.map((g) => [h('h2', g || (mine.length ? t('Інші теми') : t('Теми'))), h('div.list', rest.filter((x) => (x.group ?? '') === g).map(row))]),
    h('a.btn.quiet', { href: '#/choose-topics' }, t('Змінити мої теми')),
    h('h2', t('Програма А1–В1')), h('div.list', idx.blocks.map(row)));
}

export async function pack(id) {
  const p = state.profile;
  const e = C.entry(id);
  if (!e) return h('div.screen', header(t('Не знайдено'), '#/topics'));
  const title = e.code ? `${e.code} ${e.title}` : e.title;
  if (!e.file) return h('div.screen', header(title, '#/topics'), h('p', e.about), h('p.note', t('Цей розділ ще готується.')));
  const pk = await C.getPack(id).catch(() => null);
  if (!pk) return h('div.screen', header(title, '#/topics'), h('p', t('Цього розділу ще немає на пристрої. Відкрий його один раз із мережею.')));
  const progress = await loadProgress(p.id);
  const status = progress.block[id];
  const known = isKnown(status);

  const focus = btn(p.focus === id ? 'quiet' : 'primary', p.focus === id ? t('Це твій поточний матеріал') : t('Вчити в уроках'), async () => {
    p.focus = id;
    await saveProfile(p);
    toast(t('Уроки тепер будуть звідси'));
    go('home');
  }, { disabled: p.focus === id });
  const checks = pk.exercises.filter(checkable).length;

  return h('div.screen', header(title, '#/topics'), h('p', e.about),
    h('div.stack', focus,
      known ? btn('quiet', t('Відкрити знову'), async () => {
        await db.put('progress', progressRow(p.id, 'block', id, { grammar: 'new', words: 'new', listening: 'new', source: 'manual', at: Date.now() }));
        go(`pack/${id}`);
      }) : checks >= S.CHECK_SIZE && btn('quiet', t('Уже знаю: перевірка з 5 запитань'), () => launch(() => S.createCheck(p, id)))),
    progressTo(goals(pk, progress, p.level), p.level),
    h('h2', t('Частини')),
    h('div.list', pk.units.map((u) => h('button.list-row', {
      type: 'button',
      onclick: () => launch(() => startUnit(p, u, pk)),
    }, h('span', h('b', u.title), h('small', u.scene ?? '')), h('span.status', progress.unit[u.ref] ? t('пройдено') : levelName(u.level ?? e.level)), icon('next')))),
    pk.dialogues.length > 0 && [h('h2', t('Розмови')), h('div.list', pk.dialogues.map((d) => h('button.list-row', { type: 'button', onclick: () => launch(() => S.createPractice(p, [d.ref], d.title)) },
      h('span', h('b', d.title), h('small', d.scene)), h('span.status', levelName(d.level ?? e.level)), icon('next'))))],
    pk.stories.length > 0 && [h('h2', t('Історії')), h('p.note', t('Цілий текст зі слів і фраз, які вже були в частинах.')), h('div.list', pk.stories.map((s) => h('button.list-row', { type: 'button', onclick: () => launch(() => S.createPractice(p, [s.ref], s.title)) },
      h('span', h('b', s.title), h('small', isOpen(s, progress) ? s.scene : t('Краще після частин: {list}', { list: s.after.map((u) => pk.units.findIndex((x) => x.id === u) + 1).join(', ') }))), h('span.status', progress.story[s.ref] ? t('прочитано') : levelName(s.level)), icon('next'))))],
    pk.rules.length > 0 && [h('h2', t('Граматика')), h('div.list', pk.rules.map((r) => h('a.list-row', { href: `#/rule/${r.ref}` }, h('span', h('b', r.title)), icon('next'))))],
    pk.phrasebook?.length > 0 && [h('h2', t('Фрази напохваті')), pk.phrasebook.map((x) => phraseRow(pk.phrases[x]))],
    pk.units.some((u) => u.fact) && [h('h2', t('Цікаво знати')), pk.units.filter((u) => u.fact).map((u) => factBox(u.fact, pk))],
    h('h2', t('Слова')), Object.values(pk.words).map(wordRow));
}

// Що лишилося, щоб сказати «цю тему я знаю».
function progressTo(g, level) {
  const rows = [['units', t('Частини')], ['exercises', t('Вправи без помилок')], ['dialogues', t('Розмови')], ['stories', t('Історії')]].filter(([k]) => g[k].need);
  return h('section.goals',
    h('h2', g.mastered ? t('Опановано на рівні {level}', { level: levelName(level) }) : t('До «опановано» на рівні {level}', { level: levelName(level) })),
    rows.map(([k, name]) => h('div.goal', h('span', name), h('span.status', t('{a} з {b}', { a: g[k].done, b: g[k].need })), h('div.progress', h('i', { style: `width:${(g[k].done / g[k].need) * 100}%` })))),
    !g.mastered && h('p.note', t('Лишилося приблизно уроків по 20 хвилин: {n}.', { n: g.lessons })));
}

// Окрема частина поза уроком: історія, потім її вправи.
async function startUnit(p, u, pk) {
  const { begin } = await import('../plan.js');
  const { playable } = await import('../exercises.js');
  const ex = pk.exercises.filter((x) => x.unit === u.id && playable(x)).map((x) => x.ref);
  const session = begin({ id: p.id, profileId: p.id, kind: 'practice', title: u.title, startedAt: Date.now(), stats: { right: 0, wrong: 0, cards: 0 }, sections: [{ type: 'new', items: [u.ref] }, { type: 'exercises', items: ex }] });
  return S.save(session);
}
