import { h, btn, iconButton, replace, tr } from '../ui.js';
import * as db from '../db.js';
import * as T from '../leveltest.js';
import { getIndex, getPack } from '../content.js';
import { options, listenButtons } from '../exercises.js';
import { autoplay, SKILL_NAMES, STATUS_NAMES } from '../parts.js';
import { voiceStatus, stop } from '../audio.js';
import { SKILLS, LEVELS, levelName, progressRow, saveProfile, loadProgress } from '../profiles.js';
import { state } from '../state.js';
import { go } from '../router.js';

export default async function test() {
  const pid = state.profile.id;
  const root = h('div.screen.lesson');
  root.cleanup = stop;
  const { questions } = await getPack('leveltest');
  const id = `${pid}|test`; // запис поруч з уроком, щоб тест теж можна було перервати
  const saved = await db.get('sessions', id);
  let t = saved?.test ?? null;

  const intro = () => replace(root, h('header.bar', h('h1', 'Тест рівня')),
    h('p', 'Запитання стають складнішими або простішими залежно від відповідей. Якщо не знаєш, так і відповідай: це точніше, ніж угадувати.'),
    h('div.stack',
      voiceStatus() !== 'none' && voiceStatus() !== 'missing' ? btn('primary', 'Почати зі слуханням', () => begin(SKILLS))
        : h('p.note', 'На пристрої немає турецького голосу, тому слухання не перевірятиметься.'),
      btn('quiet', 'Почати без слухання', () => begin(SKILLS.filter((s) => s !== 'listening'))),
      h('a.btn.link', { href: '#/setup' }, 'Пропустити тест')));

  function begin(skills) { t = T.startTest(getIndex().blocks, skills); ask(); }

  function ask() {
    const q = T.nextQuestion(t, questions);
    if (!q) return finish();
    const reply = async (ok) => {
      stop();
      t = T.answer(t, q, ok);
      await db.put('sessions', { id, profileId: pid, test: t });
      ask();
    };
    const n = t.asked.length;
    const pick = options(q.options, reply, { lang: q.optionsLang ?? 'tr' });
    replace(root,
      h('header.lesson-top', iconButton('close', 'Перервати тест', () => go('home')), h('div.grow', h('span.section-name', `Запитання ${n + 1}, усього 20–30`), h('div.progress', h('i', { style: `width:${(n / T.MAX_QUESTIONS) * 100}%` })))),
      h('section.exercise', { 'data-q': q.id }, h('p.task', q.q), q.say ? listenButtons({ tr: q.say }) : q.tr && h('p.big', tr(q.tr)), pick, btn('link', 'Не знаю', () => reply(false))));
    window.scrollTo(0, 0);
    if (q.say) autoplay({ tr: q.say });
  }

  async function finish() {
    const r = T.result(t);
    const p = state.profile;
    p.level = r.level;
    const progress = await loadProgress(pid);
    const now = Date.now();
    // Блоки, закриті перевіркою, тест не відкриває знову.
    const rows = Object.entries(r.map).filter(([b]) => progress.block[b]?.source !== 'check').map(([b, x]) => progressRow(pid, 'block', b, { ...x, source: 'test', at: now }));
    await db.write({ put: { progress: rows, profiles: [p] }, del: { sessions: [id] } });
    const first = p.topics.length === 0;
    replace(root, h('header.bar', h('h1', 'Результат')), h('p.lead', `Твій рівень зараз: ${levelName(r.level)}`),
      levelSelect(p), await blockMap(pid),
      h('div.lesson-foot', btn('primary', first ? 'Вибрати теми' : 'На головну', () => go(first ? 'choose-topics' : 'home'))));
    window.scrollTo(0, 0);
  }

  if (t) ask(); else intro();
  return root;
}

export function levelSelect(p) {
  return h('label.field', h('span', 'Рівень'), h('select', { onchange: (e) => { p.level = e.target.value; saveProfile(p); } },
    LEVELS.slice(0, 3).map((l) => h('option', { value: l, selected: l === p.level }, levelName(l)))));
}

export async function blockMap(pid) {
  const progress = await loadProgress(pid);
  return h('div.map', h('div.map-row.map-head', h('span', 'Блок'), SKILLS.map((s) => h('span', SKILL_NAMES[s]))),
    getIndex().blocks.map((b) => {
      const row = progress.block[b.id];
      return h('a.map-row', { href: `#/pack/${b.id}` }, h('span', h('b', b.code), ` ${b.title}`),
        SKILLS.map((s) => { const v = row?.[s] ?? 'unchecked'; return h('span.dot', { class: v }, STATUS_NAMES[v]); }));
    }));
}
