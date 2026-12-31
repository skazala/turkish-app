import { h, btn, replace } from '../ui.js';
import { createProfile, LEVELS, levelName, saveProfile } from '../profiles.js';
import { state } from '../state.js';
import { getIndex } from '../content.js';
import { selectProfile } from '../app.js';
import { go } from '../router.js';

const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// На iPhone додаток на головному екрані має окреме сховище від Safari,
// тому про встановлення кажемо до створення профілю.
export function installHint() {
  if (standalone()) return null;
  return h('aside.hint', h('b', 'Спершу додай на головний екран'),
    h('p', isIOS()
      ? 'У Safari натисни «Поділитися», далі «На початковий екран», і відкрий додаток звідти. Прогрес із вкладки Safari туди не переноситься.'
      : 'У меню браузера вибери «Встановити додаток» або «Додати на головний екран». Так він відкриватиметься без мережі.'));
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
  }, h('label', { for: 'name' }, 'Ім’я профілю'), name, h('button.btn.primary', { type: 'submit' }, 'Далі'));
  return h('div.screen.start', h('div.tile-band'), h('h1', first ? 'Турецька з історій' : 'Новий профіль'),
    first && h('p.lead', 'Коротка історія, з неї речення, з речень картки. Рівні А1–В1.'),
    first && installHint(), form,
    h('p.note', 'Прогрес зберігається лише на цьому пристрої й нікуди не надсилається.'),
    !first && h('a.btn.link', { href: '#/profiles' }, 'Скасувати'));
}

export async function setup() {
  const p = state.profile;
  const root = h('div.screen');
  const levels = () => replace(root, h('h1', `${p.name}, з чого почнемо?`),
    h('div.stack',
      btn('primary', 'Пройти тест рівня', () => go('test')),
      h('p.note', '20–30 запитань, приблизно 8 хвилин. Можна перервати й продовжити.'),
      h('h2', 'Або вибери рівень'),
      LEVELS.slice(0, 3).map((l) => btn('option', `${levelName(l)} — ${{ A1: 'починаю або знаю основи', A2: 'можу поговорити про прості речі', B1: 'пояснюю думки й розумію розповіді' }[l]}`, async () => {
        p.level = l;
        await saveProfile(p);
        go('choose-topics');
      }))));
  levels();
  return root;
}

export async function chooseTopics() {
  const p = state.profile;
  return h('div.screen', h('h1', 'Які теми потрібні?'), h('p', 'Вибір можна змінити будь-коли. Порядок вільний.'), topicPicker(p),
    h('div.lesson-foot', btn('primary', 'Готово', () => go('home'))));
}

export function topicPicker(p) {
  return h('div.stack', getIndex().topics.map((t) => h('label.pick', h('input', {
    type: 'checkbox', checked: p.topics.includes(t.id),
    onchange: (e) => {
      p.topics = e.target.checked ? [...p.topics, t.id] : p.topics.filter((x) => x !== t.id);
      saveProfile(p);
    },
  }), h('span', t.title), !t.file && h('small', 'готується'))));
}
