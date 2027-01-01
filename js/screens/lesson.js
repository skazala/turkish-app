import { t } from '../i18n.js';
import { h, btn, iconButton, replace, tr, ask, badge, follow } from '../ui.js';
import * as S from '../session.js';
import * as db from '../db.js';
import { lookup, packOf, getPacks } from '../content.js';
import { currentItem, advance, requeue, dropUnit } from '../plan.js';
import { applyRating, resolve } from '../cards.js';
import { Rating, intervals, formatInterval, State } from '../srs.js';
import { renderExercise, gapLine, listenButtons } from '../exercises.js';
import { renderDialogue } from '../dialogue.js';
import { renderStory } from '../story.js';
import { goals } from '../mastery.js';
import { record } from '../activity.js';
import { phraseRow, wordRow, factBox, colored, autoplay, playButtons, unreviewed } from '../parts.js';
import { progressRow, loadProgress } from '../profiles.js';
import { state } from '../state.js';
import * as audio from '../audio.js';
import { nb } from '../text.js';
import { go } from '../router.js';

const SECTION = { cards: t('Картки'), new: t('Нове'), exercises: t('Вправи'), talk: t('Слухання й мовлення') };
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
  const skipBtn = btn('link', t('Пропустити'), () => next(null));
  const body = h('div.lesson-body');
  const root = h('div.screen.lesson',
    h('header.lesson-top', iconButton('close', t('Перервати урок'), pause), h('div.grow', label, bar), skipBtn), body);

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
    label.textContent = s.kind === 'practice' ? s.title : s.kind === 'check' ? t('Перевірка: {a} з {b}', { a: Math.min(before + 1, total), b: total }) : SECTION[type] ?? '';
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
    if (x.text) return showStory(x);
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
    // Що робити з карткою: відповідь дають подумки або вголос, потім оцінюють себе.
    const [what, how] = {
      tr: [t('Згадай, що це означає'), t('Скажи переклад подумки або вголос, потім перевір себе.')],
      uk: [t('Згадай, як це турецькою'), t('Скажи вголос, потім перевір себе.')],
      listen: [t('Послухай і згадай, що це означає'), t('Скажи переклад подумки або вголос, потім перевір себе.')],
      gap: [t('Згадай пропущений суфікс'), t('Скажи всю фразу вголос, потім перевір себе.')],
    }[card.kind === 'listen' && !heard ? 'tr' : card.kind];
    const prompt = h('div.prompt', h('p.do', what), h('p.note', how));
    const answer = h('div.card-answer');
    const face = h('section.flash', { 'data-kind': card.kind }, prompt, front, answer);
    const foot = h('div.lesson-foot', btn('primary', t('Показати відповідь'), reveal));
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
      replace(prompt, h('p.do', t('Чи легко було згадати?')), h('p.note', t('Від цього залежить, коли картка повернеться. Якщо не вийшло, натисни «Знову».')));
      replace(foot, h('div.rates', [[Rating.Again, t('Знову'), 'again'], [Rating.Hard, t('Важко'), 'hard'], [Rating.Good, t('Добре'), 'good'], [Rating.Easy, t('Легко'), 'easy']]
        .map(([r, name, cls]) => h(`button.rate.${cls}`, { type: 'button', onclick: (e) => grade(r, e) }, h('b', name), h('small', formatInterval(gaps[r]))))));
      follow(answer);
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
      () => [h('p.task', t('Послухай і зрозумій')), h('h2', u.title), u.scene && h('p.scene', u.scene), u.lines.map((l) => phraseRow(P(l.phrase), { who: l.who, hideUk: true }))],
      rule && (() => [h('p.task', t('Поміть у репліках')), h('h2', rule.title), h('p', nb(rule.short)), h('div.formula', rule.formula.map((f) => h('p.big', colored(f)))),
        (u.notice ?? []).map((id) => phraseRow(P(id))), h('p.note', t('Повна таблиця є в довіднику.'))]),
      u.fact && (() => [h('p.task', t('Цікаво знати')), factBox(u.fact, pack)]),
      u.words?.length && (() => [h('p.task', t('Слова з цієї частини')), h('p', t('Познач плюсом ті, які хочеш повторювати.')), u.words.map((id) => wordRow(P(id)))]),
    ].filter(Boolean);
    const step = async (i) => {
      s.sub = i;
      S.save(s);
      window.scrollTo(0, 0);
      const lastStep = i === steps.length - 1;
      replace(body, h('section.unit', { 'data-ref': u.ref }, steps[i]()),
        h('div.lesson-foot', i > 0 && btn('quiet', t('Назад'), () => step(i - 1)),
          btn('primary', lastStep ? t('Готово') : t('Далі'), () => {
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

  function showStory(x) {
    replace(body, renderStory(x, {
      saved: s.sub,
      onSave: (sub) => { s.sub = sub; S.save(s); },
      done: () => { const row = progressRow(pid, 'story', x.ref, { at: Date.now() }); progress.story[x.ref] = row; next(true, { progress: [row] }); },
    }));
  }

  // Розділи цього уроку, які щойно опановано на рівні профілю.
  async function newlyMastered() {
    const { level } = state.profile;
    const out = [];
    for (const id of new Set(refs.map((r) => r.split('/')[0]))) {
      const p = packOf(id);
      if (!p?.units?.length || progress.mastered[id]?.level === level || !goals(p, progress, level).mastered) continue;
      await db.put('progress', progressRow(pid, 'mastered', id, { level, at: Date.now() }));
      out.push(p.title);
    }
    return out;
  }

  async function finish() {
    root.querySelector('.lesson-top').hidden = true;
    await record(pid, s);
    await S.drop(pid);
    const mastered = await newlyMastered();
    const { right, wrong, cards } = s.stats;
    let title = t('Урок завершено'), text = null;
    if (s.kind === 'cards') title = cards ? t('Картки повторено') : t('Карток на сьогодні немає');
    if (s.kind === 'practice') title = t('Тренування завершено');
    if (s.kind === 'check') {
      const pass = right >= S.CHECK_PASS;
      title = pass ? t('Тему закрито') : t('Цю тему варто пройти');
      text = pass ? t('Вона позначена як знайома й більше не з’являтиметься в нових матеріалах.') : t('Для закриття треба щонайменше {a} правильні відповіді з {b}.', { a: S.CHECK_PASS, b: S.CHECK_SIZE });
      if (pass) await db.put('progress', progressRow(pid, 'block', s.pack, { grammar: 'known', words: 'known', listening: 'known', source: 'check', at: Date.now() }));
    }
    if (!s.sections.some((x) => x.items.length) && s.kind === 'lesson') text = t('Для цього уроку ще немає матеріалу. Почни з уроку на 15 хвилин.');
    replace(body, h('section.finish', badge(), h('h1', title), text && h('p', text), mastered.map((x) => h('p.verdict.ok', t('Опановано: {title}', { title: x }))),
      h('dl.stats', cards > 0 && [h('dt', t('Карток')), h('dd', cards)], right + wrong > 0 && [h('dt', t('Правильних відповідей')), h('dd', t('{a} з {b}', { a: right, b: right + wrong }))], s.elapsed > 30000 && [h('dt', t('Часу')), h('dd', t('{n} хв', { n: Math.max(1, Math.round(s.elapsed / 60000)) }))]),
      btn('primary', t('На головну'), () => go('home'))));
  }

  show();
  return root;
}

// Починає нову сесію. Якщо є незавершена, питає, що з нею робити.
export async function launch(create) {
  const old = await S.load(state.profile.id);
  if (old && !old.finished) {
    const a = await ask(t('Є незавершений урок'), t('Результати вже виконаних вправ збережено в будь-якому разі.'), [[t('Продовжити його'), 'keep', 'primary'], [t('Почати новий'), 'new'], [t('Скасувати'), null]]);
    if (!a) return;
    if (a === 'keep') return go('lesson');
  }
  await create();
  go('lesson');
}
