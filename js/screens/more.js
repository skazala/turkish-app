import { h, btn, replace, toast, ask } from '../ui.js';
import { header, STATUS_NAMES } from '../parts.js';
import { state } from '../state.js';
import * as P from '../profiles.js';
import * as db from '../db.js';
import * as C from '../content.js';
import { saveToFile, readFile, restore } from '../backup.js';
import { voiceStatus, play, onVoiceChange } from '../audio.js';
import { blockMap, levelSelect } from './test.js';
import { installHint } from './start.js';
import { selectProfile } from '../app.js';
import { plural } from '../text.js';
import { go } from '../router.js';

export async function profiles() {
  const list = await P.listProfiles();
  return h('div.screen', header('Профілі', state.profile ? '#/home' : null),
    h('div.list', list.map((p) => h('button.list-row', { type: 'button', onclick: async () => { await selectProfile(p); go('home'); } },
      h('span.avatar', { class: `c${p.color}` }, p.name[0].toUpperCase()), h('span', h('b', p.name), h('small', `рівень ${P.levelName(p.level)}`)), p.id === state.profile?.id && h('span.status', 'зараз')))),
    h('a.btn.primary', { href: '#/profile-new' }, 'Додати профіль'));
}

export async function more() {
  const p = state.profile;
  const minutes = (key, values, label) => h('label.field', h('span', label), h('select', { onchange: (e) => { p.settings[key] = Number(e.target.value); P.saveProfile(p); } },
    values.map((m) => h('option', { value: String(m), selected: p.settings[key] === m }, `${m} хв`))));
  const name = h('input', { value: p.name, maxlength: '40', autocomplete: 'off', onchange: (e) => { const v = e.target.value.trim(); if (v) { p.name = v; P.saveProfile(p); } else e.target.value = p.name; } });

  const voice = h('div');
  const paintVoice = () => replace(voice, {
    ok: () => [h('p', 'Турецький голос є.'), btn('quiet', 'Перевірити звук', async () => { if ((await play({ tr: 'Merhaba! Nasılsın?' })) === 'failed') toast('Звук не запустився. Спробуй ще раз.'); })],
    unknown: () => [h('p', 'Пристрій не повідомив, які голоси має. Перевір на слух.'), btn('quiet', 'Перевірити звук', () => play({ tr: 'Merhaba! Nasılsın?' }))],
    missing: () => [h('p', 'Турецького голосу немає, тому вправи на слух пропускаються.'), h('p.note', 'iPhone: Параметри → Доступність → Усний вміст → Голоси → Турецька.'), h('p.note', 'Android: Налаштування → Синтез мовлення → Google → Установити голосові дані → турецька.')],
    none: () => h('p', 'Цей браузер не вміє читати вголос.'),
  }[voiceStatus()]());
  paintVoice();

  const downloads = h('div.list');
  const paintDownloads = async () => replace(downloads, await Promise.all(C.available().map(async (e) => {
    const ok = await C.isDownloaded(e.id);
    const status = h('span.status', ok ? 'на пристрої' : '');
    return h('div.list-row', h('span', h('b', e.title)), status, !ok && btn('quiet', 'Завантажити', async (ev) => {
      ev.currentTarget.disabled = true;
      try { await C.download(e.id, (a, b) => { status.textContent = `${a} з ${b}`; }); } catch { toast('Не вдалося завантажити. Перевір мережу.'); }
      paintDownloads();
    }));
  })));
  await paintDownloads();

  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: onFile });
  async function onFile() {
    const f = file.files[0];
    file.value = '';
    if (!f) return;
    try {
      const plan = await readFile(f);
      const names = (l) => l.map((x) => x.name).join(', ');
      const text = [plan.added.length && `Буде додано: ${names(plan.added)}.`, plan.replaced.length && `Буде замінено прогрес: ${names(plan.replaced)}.`].filter(Boolean).join(' ');
      if (!(await ask('Відновити з файлу?', text, [['Відновити', true, 'primary'], ['Скасувати', null]]))) return;
      await restore(plan);
      await selectProfile(await db.get('profiles', plan.data.profiles.some((x) => x.id === p.id) ? p.id : plan.data.profiles[0].id));
      toast('Прогрес відновлено');
      go('home');
    } catch (e) { toast(e.message || 'Не вдалося відновити.'); }
  }

  const root = h('div.screen', header('Ще'),
    installHint(),
    h('h2', 'Профіль'), h('label.field', h('span', 'Ім’я'), name), levelSelect(p),
    minutes('weekday', [15, 20], 'Урок у будні'), minutes('weekend', [15, 20, 30], 'Урок у вихідні'),
    h('div.stack', h('a.btn.quiet', { href: '#/choose-topics' }, 'Мої теми'), h('a.btn.quiet', { href: '#/profiles' }, 'Інші профілі'), h('a.btn.quiet', { href: '#/test' }, 'Пройти тест рівня')),
    h('h2', 'Карта блоків'), h('p.note', 'Торкнися блока, щоб відкрити його або закрити перевіркою.'), await blockMap(p.id),
    h('h2', 'Резервна копія'), h('p', 'Файл містить усі профілі з цього пристрою. Зберігай його час від часу.'),
    h('div.stack', btn('primary', 'Зберегти у файл', async () => { const r = await saveToFile(); if (r === 'downloaded') toast('Файл збережено в завантаженнях'); }), btn('quiet', 'Відновити з файлу', () => file.click()), file),
    h('h2', 'Звук'), voice,
    h('h2', 'Без мережі'), downloads,
    h('h2', 'Видалення'), btn('danger', 'Видалити цей профіль', async () => {
      const cards = (await db.byProfile('cards', p.id)).length;
      if (!(await ask(`Видалити профіль «${p.name}»?`, `Зникнуть ${cards} ${plural(cards, 'картка', 'картки', 'карток')} і весь прогрес. Повернути їх можна буде лише з файлу копії.`, [['Видалити назавжди', true, 'danger'], ['Скасувати', null]]))) return;
      await db.deleteProfileData(p.id);
      const rest = await P.listProfiles();
      await selectProfile(rest[0] ?? null);
      go(rest.length ? 'profiles' : 'profile-new');
    }));
  root.cleanup = onVoiceChange(paintVoice);
  return root;
}
export { STATUS_NAMES };
