import { t, locale } from '../i18n.js';
import { h, btn } from '../ui.js';
import { state } from '../state.js';
import { todayPhrase, KINDS } from '../daily.js';
import { header, playItem, playButtons, addButton, phraseRow, showFull, unreviewed } from '../parts.js';
import { iconButton } from '../ui.js';
import { stop } from '../audio.js';
import { nb } from '../text.js';

const dayName = (d) => new Date(`${d}T12:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long' });

export default async function daily() {
  const { item, past } = await todayPhrase(state.profile);
  const root = h('div.screen', header(t('Фраза дня'), '#/home'),
    h('article.daily', { class: item.kind, 'data-ref': item.ref },
      h('p.daily-kind', KINDS[item.kind], item.reviewed === false && unreviewed()),
      item.pic && h('p.daily-pic', { 'aria-hidden': 'true' }, item.pic),
      h('p.daily-tr', { lang: 'tr' }, item.tr),
      h('p.daily-uk', item.uk),
      h('div.listen', btn('primary', t('Слухати'), () => playItem(item)), btn('quiet', t('Повільно'), () => playItem(item, { slow: true }))),
      h('p', nb(item.note)),
      item.ex && phraseRow({ ...item.ex }),
      h('div.phrase-tools', addButton(item), iconButton('show', t('Показати на весь екран'), () => showFull(item)))),
    past.length > 0 && [h('h2', t('Попередні дні')), h('div', past.map(({ day, item: x }) => h('div.word',
      h('div', h('small', dayName(day)), h('span.tr.word-tr.lines', { lang: 'tr' }, x.tr), h('span.uk.lines', x.uk)),
      h('div.word-tools', playButtons(x), addButton(x)))))]);
  root.cleanup = stop;
  return root;
}
