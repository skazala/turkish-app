import { h, icon, replace, btn, iconButton } from './ui.js';
import { state } from './state.js';
import { getActive, listProfiles, setActive } from './profiles.js';
import { NewerDataError } from './db.js';
import { cardsOf } from './cards.js';
import { loadIndex, allPacks, getPack } from './content.js';
import { parseRoute, go } from './router.js';
import home from './screens/home.js';
import lesson from './screens/lesson.js';
import test from './screens/test.js';
import { profileNew, setup, chooseTopics } from './screens/start.js';
import { topics, pack } from './screens/topics.js';
import { reference, rule } from './screens/reference.js';
import daily from './screens/daily.js';
import { cards, cardNew } from './screens/cards.js';
import { more, profiles } from './screens/more.js';

const SCREENS = {
  home, daily, lesson, test, setup, topics, pack, reference, rule, cards, more, profiles,
  'profile-new': profileNew, 'choose-topics': chooseTopics, 'card-new': cardNew,
};
const TABS = [['home', 'Сьогодні', 'home'], ['topics', 'Теми', 'topics'], ['reference', 'Довідник', 'book'], ['cards', 'Картки', 'cards'], ['more', 'Ще', 'more']];
const PARENT = { daily: 'home', pack: 'topics', rule: 'reference', 'card-new': 'cards' };
const NO_TABS = ['lesson', 'test', 'setup', 'profile-new', 'choose-topics', 'profiles'];

const main = document.getElementById('app');
const nav = document.getElementById('tabs');
let shown = null;
let turn = 0;

export async function selectProfile(p) {
  state.profile = p;
  if (p) await setActive(p.id);
  state.cardRefs = new Set(p ? (await cardsOf(p.id)).map((c) => c.src) : []);
}

async function render() {
  const my = ++turn;
  let [name, ...args] = parseRoute();
  if (!state.profile && !['profile-new', 'profiles'].includes(name)) name = (await listProfiles()).length ? 'profiles' : 'profile-new';
  if (!SCREENS[name]) name = 'home';
  shown?.cleanup?.();
  shown = null;
  let el;
  try {
    el = await SCREENS[name](...args);
  } catch (e) {
    console.error(e);
    el = h('div.screen', h('h1', 'Не вдалося відкрити'), h('p', 'Прогрес збережено. Спробуй відкрити цей екран ще раз.'), btn('primary', 'На головну', () => go('home')));
  }
  if (my !== turn) return el.cleanup?.();
  shown = el;
  replace(main, el);
  const tab = PARENT[name] ?? name;
  nav.hidden = NO_TABS.includes(name);
  document.body.classList.toggle('with-tabs', !nav.hidden);
  replace(nav, TABS.map(([id, label, ic]) => h('a', { href: `#/${id}`, 'aria-current': tab === id ? 'page' : null }, icon(ic), h('span', label))));
  scrollTo(0, 0);
}

// Оновлення ставиться лише після згоди, щоб не перервати урок.
function watchUpdates(reg) {
  const offer = (worker) => {
    document.querySelector('.update')?.remove();
    document.body.append(h('div.update', { role: 'status' }, h('span', 'Є нова версія. Прогрес збережеться.'), btn('quiet', 'Оновити', () => worker.postMessage('activate')),
      iconButton('close', 'Пізніше', (e) => e.currentTarget.parentNode.remove())));
  };
  if (reg.waiting && reg.active) offer(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    if (!reg.active) return; // найперше встановлення, оновлювати ще нічого
    w.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
}

async function start() {
  if ('serviceWorker' in navigator) {
    let had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload(); had = true; });
    navigator.serviceWorker.register('sw.js').then(watchUpdates).catch((e) => console.warn('Без service worker', e));
  }
  try {
    await loadIndex();
    await selectProfile(await getActive());
  } catch (e) {
    console.error(e);
    replace(main, h('div.screen', h('h1', e instanceof NewerDataError ? 'Потрібне оновлення' : 'Не вдалося запустити'),
      h('p', e instanceof NewerDataError ? 'Прогрес на пристрої збережено новішою версією додатка. Він цілий. Закрий додаток, увімкни мережу й відкрий знову.' : 'Для першого запуску потрібна мережа. Перевір з’єднання та спробуй ще раз.'),
      btn('primary', 'Спробувати ще раз', () => location.reload())));
    return;
  }
  addEventListener('hashchange', render);
  await render();
  // Тексти всіх розділів маленькі: зберігаємо їх одразу, щоб довідник працював без мережі.
  allPacks();
  for (const id of ['leveltest', 'daily']) getPack(id).catch(() => {});
}
start();
