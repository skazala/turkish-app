import { t, count } from '../i18n.js';
import { h, btn, icon } from '../ui.js';
import * as S from '../session.js';
import { launch } from './lesson.js';
import { state } from '../state.js';
import { defaultMinutes, loadProgress, levelName } from '../profiles.js';
import { queueFor } from '../cards.js';
import { cardLimit } from '../plan.js';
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
    later.textContent = rest ? t('У цей урок увійде не більше {max} карток, решта {rest} перейде на наступні дні.', { max: cardLimit(minutes), rest }) : '';
  };
  const seg = h('div.segments', { role: 'radiogroup', 'aria-label': t('Тривалість уроку') }, [15, 20, 30].map((m) => h('label', h('input', {
    type: 'radio', name: 'minutes', value: String(m), checked: m === minutes, onchange: () => { minutes = m; paintLater(); },
  }), h('span', h('b', m), ` ${t('хв')}`))));
  paintLater();
  const hasPast = Object.keys(progress.unit).length > 0 || due > 0;

  return h('div.screen.home',
    h('header.home-top', h('a.avatar', { href: '#/profiles', class: `c${p.color}`, 'aria-label': t('Профіль: {name}. Змінити', { name: p.name }) }, p.name[0].toUpperCase()), h('div', h('b', p.name), h('span', t('рівень {level}', { level: levelName(p.level) })))),
    test && h('a.resume', { href: '#/test' }, h('span', h('b', t('Продовжити тест рівня')), t('Відповідей: {n}', { n: test.test.asked.length })), icon('next')),
    session && !session.finished && h('a.resume', { href: '#/lesson' }, h('span', h('b', t('Продовжити з того самого місця')), session.minutes ? t('Минуло {a} з {b} хв', { a: Math.floor(session.elapsed / 60000), b: session.minutes }) : session.title ?? (session.kind === 'cards' ? t('Картки') : t('Перевірка теми'))), icon('next')),
    h('section.today', h('div.tile-band'),
      h('p.eyebrow', pack ? (pack.isBlock ? t('Далі за програмою') : t('Далі за темою')) : t('Нового поки немає')),
      h('h1', pack ? pack.title : t('Повторення вивченого')),
      pack && h('p', units[0].title),
      seg, btn('primary', t('Почати урок'), () => launch(() => S.createLesson(p, minutes))), later,
      h('a.link', { href: '#/topics' }, t('Вибрати інше'))),
    h('a.daily-btn', { href: '#/daily' }, h('span', h('b', t('Фраза дня')), t('Сленг, вислів, віршик або мем')), icon('next')),
    h('div.quick',
      h('button.quick-btn', { type: 'button', disabled: !hasPast, onclick: () => launch(() => S.createLesson(p, 7)) }, h('b', t('Мало часу?')), h('span', hasPast ? t('7 хвилин повторення') : t('Відкриється після першого уроку'))),
      h('button.quick-btn', { type: 'button', disabled: !due, onclick: () => launch(() => S.createCardsOnly(p)) }, h('b', t('Лише картки')), h('span', due ? t('{cards} на сьогодні', { cards: count(due, 'картка', 'картки', 'карток') }) : t('На сьогодні немає')))));
}
