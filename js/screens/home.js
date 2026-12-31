import { h, btn, icon } from '../ui.js';
import * as S from '../session.js';
import { launch } from './lesson.js';
import { state } from '../state.js';
import { defaultMinutes, loadProgress, levelName } from '../profiles.js';
import { queueFor } from '../cards.js';
import { cardLimit } from '../plan.js';
import { plural } from '../text.js';
import { go } from '../router.js';
import * as db from '../db.js';

export default async function home() {
  const p = state.profile;
  const [session, progress, { queue }, test] = await Promise.all([S.load(p.id), loadProgress(p.id), queueFor(p.id), db.get('sessions', `${p.id}|test`)]);
  const { pack, units } = await S.nextUnits(p, progress);
  let minutes = defaultMinutes(p);
  const due = queue.length;
  const later = h('p.note');
  const paintLater = () => {
    const rest = Math.max(0, due - cardLimit(minutes));
    later.textContent = rest ? `У цей урок увійде не більше ${cardLimit(minutes)} карток, решта ${rest} перейде на наступні дні.` : '';
  };
  const seg = h('div.segments', { role: 'radiogroup', 'aria-label': 'Тривалість уроку' }, [15, 20, 30].map((m) => h('label', h('input', {
    type: 'radio', name: 'minutes', value: String(m), checked: m === minutes, onchange: () => { minutes = m; paintLater(); },
  }), h('span', h('b', m), ' хв'))));
  paintLater();
  const hasPast = Object.keys(progress.unit).length > 0 || due > 0;

  return h('div.screen.home',
    h('header.home-top', h('a.avatar', { href: '#/profiles', class: `c${p.color}`, 'aria-label': `Профіль: ${p.name}. Змінити` }, p.name[0].toUpperCase()), h('div', h('b', p.name), h('span', `рівень ${levelName(p.level)}`))),
    test && h('a.resume', { href: '#/test' }, h('span', h('b', 'Продовжити тест рівня'), `Відповідей: ${test.test.asked.length}`), icon('next')),
    session && !session.finished && h('a.resume', { href: '#/lesson' }, h('span', h('b', 'Продовжити з того самого місця'), session.minutes ? `Минуло ${Math.floor(session.elapsed / 60000)} з ${session.minutes} хв` : session.title ?? (session.kind === 'cards' ? 'Картки' : 'Перевірка теми')), icon('next')),
    h('section.today', h('div.tile-band'),
      h('p.eyebrow', pack ? (pack.isBlock ? 'Далі за програмою' : 'Далі за темою') : 'Нового поки немає'),
      h('h1', pack ? pack.title : 'Повторення вивченого'),
      pack && h('p', units[0].title),
      seg, btn('primary', 'Почати урок', () => launch(() => S.createLesson(p, minutes))), later,
      h('a.link', { href: '#/topics' }, 'Вибрати інше')),
    h('a.daily-btn', { href: '#/daily' }, h('span', h('b', 'Фраза дня'), 'Сленг, вислів, віршик або мем'), icon('next')),
    h('div.quick',
      h('button.quick-btn', { type: 'button', disabled: !hasPast, onclick: () => launch(() => S.createLesson(p, 7)) }, h('b', 'Мало часу?'), h('span', hasPast ? '7 хвилин повторення' : 'Відкриється після першого уроку')),
      h('button.quick-btn', { type: 'button', disabled: !due, onclick: () => launch(() => S.createCardsOnly(p)) }, h('b', 'Лише картки'), h('span', due ? `${due} ${plural(due, 'картка', 'картки', 'карток')} на сьогодні` : 'На сьогодні немає'))));
}
