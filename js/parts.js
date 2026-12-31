import { h, icon, iconButton, tr, toast, btn } from './ui.js';
import { parseMarkup } from './text.js';
import * as audio from './audio.js';
import { addItem } from './cards.js';
import { levelIndex, levelName } from './profiles.js';
import { state } from './state.js';

const SOUND_ERRORS = {
  'no-voice': 'На цьому пристрої немає турецького голосу. Як додати, написано в розділі «Ще».',
  failed: 'Звук не запустився. Торкнися кнопки ще раз.',
};

export async function playItem(item, opts) {
  const r = await audio.play(item, opts);
  if (SOUND_ERRORS[r]) toast(SOUND_ERRORS[r]);
  return r;
}

// Самостійний запуск після переходу на екран: без повідомлень, бо поруч завжди є кнопка.
export const autoplay = (item, opts) => { if (audio.isUnlocked()) audio.play(item, opts); };

export const playButtons = (item) => [
  iconButton('play', 'Слухати', () => playItem(item)),
  iconButton('slow', 'Слухати повільно', () => playItem(item, { slow: true })),
];

export const colored = (markup) => h('span.tr', { lang: 'tr' }, parseMarkup(markup).map((p) => (p.c ? h('span', { class: `sfx c${p.c}` }, p.text) : p.text)));

export const unreviewed = () => h('span.unreviewed', { title: 'Носій мови ще не перевірив цей текст' }, 'не вичитано');

export function levelMark(item) {
  if (!item.level || levelIndex(item.level) <= levelIndex(state.profile.level)) return null;
  return h('span.level-mark', levelName(item.level));
}

export function addButton(item) {
  const have = () => state.cardRefs.has(item.ref);
  const el = iconButton(have() ? 'check' : 'add', have() ? 'Уже в картках' : 'Додати в картки', async () => {
    if (have()) return toast('Уже є в картках');
    await addItem(state.profile.id, item);
    state.cardRefs.add(item.ref);
    el.replaceChildren(icon('check'));
    el.setAttribute('aria-label', 'Уже в картках');
    el.classList.add('on');
    toast('Додано в картки');
  });
  if (have()) el.classList.add('on');
  return el;
}

// Фраза на весь екран: показати співрозмовнику.
export function showFull(item) {
  const d = h('dialog.full',
    h('div.full-top', iconButton('close', 'Закрити', () => { d.close(); d.remove(); })),
    h('p.full-text', { lang: 'tr' }, item.tr),
    h('p.full-uk', item.uk),
    h('div.full-actions', btn('primary', 'Слухати', () => playItem(item)), btn('quiet', 'Повільно', () => playItem(item, { slow: true }))));
  d.addEventListener('close', () => { audio.stop(); d.remove(); });
  document.body.append(d);
  d.showModal();
}

export function phraseRow(item, { markup, hideUk = false, who } = {}) {
  const harder = levelMark(item);
  const uk = h('div', { hidden: hideUk }, h('p.uk', item.uk), harder && item.note && h('p.note', item.note));
  return h('div.phrase', { 'data-ref': item.ref },
    who && h('p.who', who, item.reviewed === false && unreviewed()),
    h('p.phrase-tr', markup || item.mark ? colored(markup ?? item.mark) : tr(item.tr), harder),
    uk,
    h('div.phrase-tools',
      playButtons(item),
      item.ref && addButton(item),
      iconButton('show', 'Показати на весь екран', () => showFull(item)),
      hideUk && btn('link', 'Переклад', (e) => { uk.hidden = !uk.hidden; e.currentTarget.textContent = uk.hidden ? 'Переклад' : 'Сховати'; }),
      !who && item.reviewed === false && unreviewed()));
}

export const wordRow = (w) => h('div.word',
  h('div', tr(w.tr, 'word-tr'), h('span.uk', w.uk), w.reviewed === false && unreviewed()),
  h('div.word-tools', iconButton('play', 'Слухати', () => playItem(w)), addButton(w)));

export const header = (title, back) => h('header.bar', back && h('a.icon-btn', { href: back, 'aria-label': 'Назад' }, icon('back')), h('h1', title));

export const STATUS_NAMES = { known: 'знайомо', partial: 'частково', new: 'нове', unchecked: 'не перевірено' };
export const SKILL_NAMES = { grammar: 'граматика', words: 'слова', listening: 'слухання' };
