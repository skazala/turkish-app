import { h, btn, iconButton, replace, tr, ask } from '../ui.js';
import * as S from '../session.js';
import * as db from '../db.js';
import { lookup, packOf, getPacks } from '../content.js';
import { currentItem, advance, requeue, dropUnit } from '../plan.js';
import { applyRating, resolve, KIND_NAMES } from '../cards.js';
import { Rating, intervals, formatInterval, State } from '../srs.js';
import { renderExercise, gapLine, listenButtons } from '../exercises.js';
import { renderDialogue } from '../dialogue.js';
import { phraseRow, wordRow, colored, autoplay, playButtons, unreviewed } from '../parts.js';
import { progressRow, loadProgress } from '../profiles.js';
import { state } from '../state.js';
import * as audio from '../audio.js';
import { nb } from '../text.js';
import { go } from '../router.js';

const SECTION = { cards: 'Картки', new: 'Нове', exercises: 'Вправи', talk: 'Слухання й мовлення' };
const IDLE = 90000; // довша пауза без дотиків не рахується як час уроку

export default async function lesson() {
  const pid = state.profile.id;
  let s = await S.load(pid);
  if (!s) { go('home'); return h('div'); }
  const refs = s.sections.flatMap((x) => (x.type === 'cards' ? [] : x.items));
  await getPacks([...new Set(refs.map((r) => r.split('/')[0]))]);
  const progress = await loadProgress(pid);

  const bar = h('div.progress', h('i'));
  const label = h('span.section-name');
  const skipBtn = btn('link', 'Пропустити', () => next(null));
  const body = h('div.lesson-body');
  const root = h('div.screen.lesson',
    h('header.lesson-top', iconButton('close', 'Перервати урок', pause), h('div.grow', label, bar), skipBtn), body);

  // --- Час уроку ---
  let last = Date.now(), touched = Date.now(), dirty = 0;
  const tick = () => {
    const now = Date.now();
    if (document.visibilityState === 'visible' && now - touched < IDLE) { s.elapsed += Math.min(now - last, 2000); dirty += now - last; }
    last = now;
    paint();
    if (dirty > 5000) { dirty = 0; S.save(s); }
  };
  const touch = () => { touched = Date.now(); };
  const hide = () => { if (document.visibilityState === 'hidden' && !s.finished) S.save(s); };
  const timer = setInterval(tick, 1000);
  document.addEventListener('pointerdown', touch);
  document.addEventListener('keydown', touch);
  document.addEventListener('visibilitychange', hide);
  root.cleanup = () => {
    clearInterval(timer);
    document.removeEventListener('pointerdown', touch);
    document.removeEventListener('keydown', touch);
    document.removeEventListener('visibilitychange', hide);
    audio.stop();
  };

  function paint() {
    const total = s.sections.reduce((n, x) => n + x.items.length, 0);
    const before = s.sections.slice(0, s.at).reduce((n, x) => n + x.items.length, 0) + s.item;
    const part = s.minutes ? s.elapsed / (s.minutes * 60000) : before / Math.max(1, total);
    bar.firstChild.style.width = `${Math.min(100, part * 100)}%`;
    const type = currentItem(s)?.type;
    label.textContent = s.kind === 'practice' ? s.title : s.kind === 'check' ? `Перевірка: ${Math.min(before + 1, total)} з ${total}` : SECTION[type] ?? '';
  }

  async function pause() {
    await S.save(s);
    go('home');
  }

  // Перехід далі разом зі збереженням результату однією транзакцією.
  async function next(result, extra = {}) {
    audio.stop();
    const item = currentItem(s);
    if (item && result === null && item.type === 'new') s = dropUnit(s, (ref) => { const x = lookup(ref); return x && `${x.pack}/${x.unit}` === item.ref; });
    s = advance(s);
    await S.save(s, extra);
    show();
  }

  function show() {
    paint();
    window.scrollTo(0, 0);
    if (s.finished) return finish();
    const item = currentItem(s);
    skipBtn.hidden = false;
    if (item.type === 'cards') return showCard(item.ref);
    const x = lookup(item.ref);
    if (!x) return next(null); // пакет недоступний без мережі
    if (item.type === 'new') return showUnit(x);
    if (x.nodes) return showDialogue(x);
    replace(body, renderExercise(x, (ok) => {
      const row = S.exResult(pid, x.ref, ok, progress.ex[x.ref]);
      progress.ex[x.ref] = row;
      s.stats = { ...s.stats, [ok ? 'right' : 'wrong']: s.stats[ok ? 'right' : 'wrong'] + 1 };
      next(ok, { progress: [row] });
    }));
  }

  // --- Картка ---
  async function showCard(id) {
    const card = await db.get('cards', id);
    if (!card) return next(null);
    const c = resolve(card);
    const heard = card.kind !== 'listen' || audio.canHear(c);
    const front = {
      tr: () => [h('p.big', tr(c.tr)), h('div.listen', playButtons(c))],
      uk: () => [h('p.big', c.uk)],
      listen: () => (heard ? [listenButtons(c)] : [h('p.big', tr(c.tr))]),
      gap: () => [c.gap ? gapLine(c.gap) : h('p.big', tr(c.tr)), h('p.uk', c.uk)],
    }[card.kind]();
    const answer = h('div.card-answer');
    const face = h('section.flash', { 'data-kind': card.kind }, h('p.task', `Картка ${KIND_NAMES[card.kind]}`), front, answer);
    const foot = h('div.lesson-foot', btn('primary', 'Показати відповідь', reveal));
    replace(body, face, foot);
    if (card.kind === 'tr' || (card.kind === 'listen' && heard)) autoplay(c);

    function reveal() {
      replace(answer,
        card.kind !== 'tr' && h('p.big', c.gap && card.kind === 'gap' ? colored(c.gap) : tr(c.tr)),
        card.kind !== 'uk' && card.kind !== 'gap' && h('p.uk.lead', c.uk),
        card.kind !== 'tr' && h('div.listen', playButtons(c)),
        c.ex && phraseRow({ ...c.ex }),
        c.unreviewed && unreviewed());
      if (card.kind === 'uk' || card.kind === 'gap') autoplay(c);
      const gaps = intervals(card.fsrs, Date.now());
      replace(foot, h('div.rates', [[Rating.Again, 'Знову', 'again'], [Rating.Hard, 'Важко', 'hard'], [Rating.Good, 'Добре', 'good'], [Rating.Easy, 'Легко', 'easy']]
        .map(([r, name, cls]) => h(`button.rate.${cls}`, { type: 'button', onclick: (e) => grade(r, e) }, h('b', name), h('small', formatInterval(gaps[r]))))));
    }

    let graded = false;
    function grade(r) {
      if (graded) return;
      graded = true;
      const { updated, review } = applyRating(card, r);
      if (updated.fsrs.state === State.Learning || updated.fsrs.state === State.Relearning) s = requeue(s, id);
      s.stats = { ...s.stats, cards: s.stats.cards + 1 };
      next(true, { cards: [updated], reviews: [review] });
    }
  }

  // --- Нова частина: історія, помітити форму, правило, слова ---
  function showUnit(u) {
    const pack = packOf(u.ref);
    const P = (id) => lookup(`${pack.id}/${id}`);
    const rule = u.rule && lookup(`${pack.id}/${u.rule}`);
    const steps = [
      () => [h('p.task', 'Послухай і зрозумій'), h('h2', u.title), u.scene && h('p.scene', u.scene), u.lines.map((l) => phraseRow(P(l.phrase), { who: l.who, hideUk: true }))],
      rule && (() => [h('p.task', 'Поміть у репліках'), h('h2', rule.title), h('p', nb(rule.short)), h('div.formula', rule.formula.map((f) => h('p.big', colored(f)))),
        (u.notice ?? []).map((id) => phraseRow(P(id))), h('p.note', 'Повна таблиця є в довіднику.')]),
      u.words?.length && (() => [h('p.task', 'Слова з цієї частини'), h('p', 'Познач плюсом ті, які хочеш повторювати.'), u.words.map((id) => wordRow(P(id)))]),
    ].filter(Boolean);
    const step = async (i) => {
      s.sub = i;
      S.save(s);
      window.scrollTo(0, 0);
      const lastStep = i === steps.length - 1;
      replace(body, h('section.unit', { 'data-ref': u.ref }, steps[i]()),
        h('div.lesson-foot', i > 0 && btn('quiet', 'Назад', () => step(i - 1)),
          btn('primary', lastStep ? 'Готово' : 'Далі', () => {
            if (!lastStep) return step(i + 1);
            const row = progressRow(pid, 'unit', u.ref, { at: Date.now() });
            progress.unit[u.ref] = row;
            next(true, { progress: [row] });
          })));
    };
    step(Math.min(s.sub ?? 0, steps.length - 1));
  }

  function showDialogue(d) {
    const row = progress.dlg[d.ref] ?? progressRow(pid, 'dlg', d.ref, { seen: {} });
    replace(body, renderDialogue(d, {
      saved: s.sub, seen: row.seen,
      onSave: (sub) => { s.sub = sub; S.save(s); },
      onSeen: () => db.put('progress', row),
      done: () => { row.at = Date.now(); progress.dlg[d.ref] = row; next(true, { progress: [row] }); },
    }));
  }

  async function finish() {
    skipBtn.hidden = true;
    await S.drop(pid);
    const { right, wrong, cards } = s.stats;
    let title = 'Урок завершено', text = null;
    if (s.kind === 'cards') title = cards ? 'Картки повторено' : 'Карток на сьогодні немає';
    if (s.kind === 'practice') title = 'Тренування завершено';
    if (s.kind === 'check') {
      const pass = right >= S.CHECK_PASS;
      title = pass ? 'Тему закрито' : 'Цю тему варто пройти';
      text = pass ? 'Вона позначена як знайома й більше не з’являтиметься в нових матеріалах.' : `Для закриття треба щонайменше ${S.CHECK_PASS} правильні відповіді з ${S.CHECK_SIZE}.`;
      if (pass) await db.put('progress', progressRow(pid, 'block', s.pack, { grammar: 'known', words: 'known', listening: 'known', source: 'check', at: Date.now() }));
    }
    if (!s.sections.some((x) => x.items.length) && s.kind === 'lesson') text = 'Для цього уроку ще немає матеріалу. Почни з уроку на 15 хвилин.';
    replace(body, h('section.finish', h('div.tile-star'), h('h1', title), text && h('p', text),
      h('dl.stats', cards > 0 && [h('dt', 'Карток'), h('dd', cards)], right + wrong > 0 && [h('dt', 'Правильних відповідей'), h('dd', `${right} з ${right + wrong}`)], s.elapsed > 30000 && [h('dt', 'Часу'), h('dd', `${Math.max(1, Math.round(s.elapsed / 60000))} хв`)]),
      btn('primary', 'На головну', () => go('home'))));
  }

  show();
  return root;
}

// Починає нову сесію. Якщо є незавершена, питає, що з нею робити.
export async function launch(create) {
  const old = await S.load(state.profile.id);
  if (old && !old.finished) {
    const a = await ask('Є незавершений урок', 'Результати вже виконаних вправ збережено в будь-якому разі.', [['Продовжити його', 'keep', 'primary'], ['Почати новий', 'new'], ['Скасувати', null]]);
    if (!a) return;
    if (a === 'keep') return go('lesson');
  }
  await create();
  go('lesson');
}
