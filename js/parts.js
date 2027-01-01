import { t } from './i18n.js';
import { h, icon, iconButton, tr, toast, btn } from './ui.js';
import { parseMarkup, nb } from './text.js';
import { isIOS } from './device.js';
import * as audio from './audio.js';
import { addItem } from './cards.js';
import { levelIndex, levelName } from './profiles.js';
import { state } from './state.js';

const SOUND_ERRORS = {
  'no-voice': t('На цьому пристрої немає турецького голосу. Як додати, написано в розділі «Ще».'),
  failed: t('Звук не запустився. Як виправити, написано в розділі «Ще».'),
};

// Про беззвучний режим браузер не знає, тому один раз підказуємо самі.
function hintOnce() {
  try {
    if (!isIOS() || localStorage.getItem('sound-hint')) return;
    localStorage.setItem('sound-hint', '1');
    toast(t('Не чути? Вимкни беззвучний режим iPhone.'));
  } catch { /* приватний режим */ }
}

export async function playItem(item, opts) {
  hintOnce();
  const r = await audio.play(item, opts);
  if (SOUND_ERRORS[r]) toast(SOUND_ERRORS[r]);
  return r;
}

// Самостійний запуск після переходу на екран: без повідомлень, бо поруч завжди є кнопка.
export const autoplay = (item, opts) => { if (audio.isUnlocked()) audio.play(item, opts); };

export const playButtons = (item) => [
  iconButton('play', t('Слухати'), () => playItem(item)),
  iconButton('slow', t('Слухати повільно'), () => playItem(item, { slow: true })),
];

export const colored = (markup) => h('span.tr', { lang: 'tr' }, parseMarkup(markup).map((p) => (p.c ? h('span', { class: `sfx c${p.c}` }, p.text) : p.text)));

export const unreviewed = () => h('span.unreviewed', { title: t('Носій мови ще не перевірив цей текст') }, t('не вичитано'));

export function levelMark(item) {
  if (!item.level || levelIndex(item.level) <= levelIndex(state.profile.level)) return null;
  return h('span.level-mark', levelName(item.level));
}

export function addButton(item) {
  const have = () => state.cardRefs.has(item.ref);
  const el = iconButton(have() ? 'check' : 'add', have() ? t('Уже в картках') : t('Додати в картки'), async () => {
    if (have()) return toast(t('Уже є в картках'));
    await addItem(state.profile.id, item);
    state.cardRefs.add(item.ref);
    el.replaceChildren(icon('check'));
    el.setAttribute('aria-label', t('Уже в картках'));
    el.classList.add('on');
    toast(t('Додано в картки'));
  });
  if (have()) el.classList.add('on');
  return el;
}

// Фраза на весь екран: показати співрозмовнику.
export function showFull(item) {
  const d = h('dialog.full',
    h('div.full-top', iconButton('close', t('Закрити'), () => { d.close(); d.remove(); })),
    h('p.full-text', { lang: 'tr' }, item.tr),
    h('p.full-uk', item.uk),
    h('div.full-actions', btn('primary', t('Слухати'), () => playItem(item)), btn('quiet', t('Повільно'), () => playItem(item, { slow: true }))));
  d.addEventListener('close', () => { audio.stop(); d.remove(); });
  document.body.append(d);
  d.showModal();
}

// «i» справа: показує й ховає переклад.
export const infoButton = (uk) => iconButton('info', t('Переклад'), (e) => {
  uk.hidden = !uk.hidden;
  e.currentTarget.setAttribute('aria-expanded', String(!uk.hidden));
}, { class: 'info', 'aria-expanded': 'false' });

export function phraseRow(item, { markup, hideUk = false, who } = {}) {
  const harder = levelMark(item);
  const uk = h('div', { hidden: hideUk }, h('p.uk', { lang: 'uk' }, item.uk), harder && item.note && h('p.note', item.note));
  return h('div.phrase', { 'data-ref': item.ref },
    who && h('p.who', who, item.reviewed === false && unreviewed()),
    h('p.phrase-tr', markup || item.mark ? colored(markup ?? item.mark) : tr(item.tr), harder),
    uk,
    h('div.phrase-tools',
      playButtons(item),
      item.ref && addButton(item),
      iconButton('show', t('Показати на весь екран'), () => showFull(item)),
      hideUk && infoButton(uk),
      !who && item.reviewed === false && unreviewed()));
}

// Факт про країну: пояснення українською й турецьке речення до нього.
export const factBox = (fact, pack) => h('div.fact', h('p', nb(fact.text)), phraseRow(pack.phrases[fact.phrase]));

export const wordRow = (w) => h('div.word',
  h('div', tr(w.tr, 'word-tr'), h('span.uk', { lang: 'uk' }, w.uk), w.reviewed === false && unreviewed()),
  h('div.word-tools', iconButton('play', t('Слухати'), () => playItem(w)), addButton(w)));

export const header = (title, back) => h('header.bar', back && h('a.icon-btn', { href: back, 'aria-label': t('Назад') }, icon('back')), h('h1', title));

export const STATUS_NAMES = { known: t('знайомо'), partial: t('частково'), new: t('нове'), unchecked: t('не перевірено') };
export const SKILL_NAMES = { grammar: t('граматика'), words: t('слова'), listening: t('слухання') };
