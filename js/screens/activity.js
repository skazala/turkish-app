import { t, count, locale } from '../i18n.js';
import { h, icon } from '../ui.js';
import { header } from '../parts.js';
import { state } from '../state.js';
import { loadProgress } from '../profiles.js';
import { dayKey } from '../daily.js';
import { loadActivity, streak, shift, monday } from '../activity.js';

const WEEKS = 53;
const days = (n) => count(n, 'день', 'дні', 'днів');
const weekday = (i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: 'short' });
const cell = (d, cls = '') => h('i.cell', { class: `${d ? `l${d.level}` : ''} ${cls}` });

// Поточний тиждень на головному екрані.
export function weekStrip(active, now = new Date()) {
  const first = monday(now), today = dayKey(now);
  const week = Array.from({ length: 7 }, (_, i) => dayKey(shift(first, i)));
  const n = week.filter((d) => active[d]).length;
  return h('a.week', { href: '#/activity' },
    h('span', h('b', t('Мої заняття')), n ? t('Цього тижня: {days}', { days: days(n) }) : t('Цього тижня ще не було')),
    h('span.week-days', { 'aria-hidden': 'true' }, week.map((d, i) => h('span', cell(active[d], d === today ? 'now' : ''), h('small', weekday(i))))),
    icon('next'));
}

export default async function activity() {
  const p = state.profile;
  const active = await loadActivity(p.id, await loadProgress(p.id));
  const now = new Date(), today = dayKey(now);
  const first = shift(monday(now), -7 * (WEEKS - 1));
  const total = Object.keys(active).length;
  const month = Object.keys(active).filter((d) => d.startsWith(today.slice(0, 7))).length;
  const sum = (k) => Object.values(active).reduce((n, d) => n + d[k], 0);

  const about = h('p.day-about', { role: 'status' });
  const show = (key) => {
    const d = active[key];
    const name = new Date(`${key}T12:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
    about.textContent = `${name}: ${!d ? t('занять не було') : d.lessons ? `${count(d.lessons, 'заняття', 'заняття', 'занять')}, ${t('{n} хв', { n: d.minutes })}` : t('заняття було, тривалість не записано')}`;
    for (const x of grid.querySelectorAll('.cell')) x.classList.toggle('on', x.dataset.day === key);
  };
  const columns = Array.from({ length: WEEKS }, (_, w) => {
    const start = shift(first, w * 7);
    const starts = w === 0 ? start.getDate() <= 14 : start.getDate() <= 7;
    return h('div.col', h('small', starts ? start.toLocaleDateString(locale, { month: 'short' }).replace('.', '') : ''),
      Array.from({ length: 7 }, (_, i) => {
        const key = dayKey(shift(start, i));
        if (key > today) return h('i.cell.later');
        const el = cell(active[key], key === today ? 'now' : '');
        el.dataset.day = key;
        return el;
      }));
  });
  const grid = h('div.year', { role: 'img', 'aria-label': t('Днів із заняттями за весь час: {n}', { n: total }), onclick: (e) => { const k = e.target.dataset?.day; if (k) show(k); } }, columns);
  show(today);
  requestAnimationFrame(() => { grid.scrollLeft = grid.scrollWidth; });

  return h('div.screen', header(t('Мої заняття'), '#/home'),
    h('div.calendar', h('div.col.names', { 'aria-hidden': 'true' }, h('small', ''), Array.from({ length: 7 }, (_, i) => h('small', i % 2 ? '' : weekday(i)))), grid),
    h('div.legend', { 'aria-hidden': 'true' }, h('small', t('Менше')), [null, 1, 2, 3, 4].map((level) => cell(level && { level })), h('small', t('Більше'))),
    about, h('p.note', t('Торкнися дня, щоб побачити подробиці. Що насиченіша клітинка, то довше ти займаєшся.')),
    h('dl.stats', [[t('Поспіль'), days(streak(active, now))], [t('Цього місяця'), days(month)], [t('За весь час'), days(total)], [t('Завершено занять'), sum('lessons')], [t('Хвилин разом'), sum('minutes')]].map(([k, v]) => [h('dt', k), h('dd', v)])));
}
