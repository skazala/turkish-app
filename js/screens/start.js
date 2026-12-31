import { t, lang, setLang } from '../i18n.js';
import { h, btn, replace } from '../ui.js';
import { createProfile, LEVELS, levelName, saveProfile } from '../profiles.js';
import { state } from '../state.js';
import { getIndex } from '../content.js';
import { selectProfile } from '../app.js';
import { standalone, isIOS } from '../device.js';
import { go } from '../router.js';


// На iPhone додаток на головному екрані має окреме сховище від Safari,
// тому про встановлення кажемо до створення профілю.
export function installHint() {
  if (standalone()) return null;
  return h('aside.hint', h('b', t('Спершу додай на головний екран')),
    h('p', isIOS()
      ? t('У Safari натисни «Поділитися», далі «На початковий екран», і відкрий додаток звідти. Прогрес із вкладки Safari туди не переноситься.')
      : t('У меню браузера вибери «Встановити додаток» або «Додати на головний екран». Так він відкриватиметься без мережі.')));
}

export async function profileNew() {
  const first = !state.profile;
  const name = h('input', { id: 'name', maxlength: '40', autocomplete: 'off', required: true });
  const form = h('form.stack', {
    onsubmit: async (e) => {
      e.preventDefault();
      if (!name.value.trim()) return;
      const p = await createProfile({ name: name.value });
      navigator.storage?.persist?.();
      await selectProfile(p);
      go('setup');
    },
  }, h('label', { for: 'name' }, t('Ім’я профілю')), name, h('button.btn.primary', { type: 'submit' }, t('Далі')));
  return h('div.screen.start', h('div.tile-band'), h('h1', first ? t('Турецька з історій') : t('Новий профіль')),
    first && h('p.lead', t('Коротка історія, з неї речення, з речень картки. Рівні А1–В1.')),
    first && installHint(), form,
    h('p.note', t('Прогрес зберігається лише на цьому пристрої й нікуди не надсилається.')),
    first && btn('link', lang === 'en' ? 'Українська' : 'English', () => setLang(lang === 'en' ? 'uk' : 'en')),
    !first && h('a.btn.link', { href: '#/profiles' }, t('Скасувати')));
}

export async function setup() {
  const p = state.profile;
  const root = h('div.screen');
  const levels = () => replace(root, h('h1', t('{name}, з чого почнемо?', { name: p.name })),
    h('div.stack',
      btn('primary', t('Пройти тест рівня'), () => go('test')),
      h('p.note', t('20–30 запитань, приблизно 8 хвилин. Можна перервати й продовжити.')),
      h('h2', t('Або вибери рівень')),
      LEVELS.slice(0, 3).map((l) => btn('option', `${levelName(l)} — ${{ A1: t('починаю або знаю основи'), A2: t('можу поговорити про прості речі'), B1: t('пояснюю думки й розумію розповіді') }[l]}`, async () => {
        p.level = l;
        await saveProfile(p);
        go('choose-topics');
      }))));
  levels();
  return root;
}

export async function chooseTopics() {
  const p = state.profile;
  return h('div.screen', h('h1', t('Які теми потрібні?')), h('p', t('Вибір можна змінити будь-коли. Порядок вільний.')), topicPicker(p),
    h('div.lesson-foot', btn('primary', t('Готово'), () => go('home'))));
}

export function topicPicker(p) {
  return h('div.stack', getIndex().topics.map((x) => h('label.pick', h('input', {
    type: 'checkbox', checked: p.topics.includes(x.id),
    onchange: (e) => {
      p.topics = e.target.checked ? [...p.topics, x.id] : p.topics.filter((id) => id !== x.id);
      saveProfile(p);
    },
  }), h('span', x.title), !x.file && h('small', t('готується')))));
}
