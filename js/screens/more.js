import { t, count, lang, setLang } from '../i18n.js';
import { h, btn, replace, toast, ask } from '../ui.js';
import { header, STATUS_NAMES } from '../parts.js';
import { state } from '../state.js';
import * as P from '../profiles.js';
import * as db from '../db.js';
import * as C from '../content.js';
import { saveToFile, readFile, restore } from '../backup.js';
import { voiceStatus, voiceName, voices, voiceId, setVoice, slowTempo, setSlowTempo, play, beep, stop, onVoiceChange } from '../audio.js';
import { blockMap, levelSelect } from './test.js';
import { installHint } from './start.js';
import { selectProfile } from '../app.js';
import { isIOS } from '../device.js';
import { go } from '../router.js';

export async function profiles() {
  const list = await P.listProfiles();
  return h('div.screen', header(t('Профілі'), state.profile ? '#/home' : null),
    h('div.list', list.map((p) => h('button.list-row', { type: 'button', onclick: async () => { await selectProfile(p); go('home'); } },
      h('span.avatar', { class: `c${p.color}` }, p.name[0].toUpperCase()), h('span', h('b', p.name), h('small', t('рівень {level}', { level: P.levelName(p.level) }))), p.id === state.profile?.id && h('span.status', t('зараз'))))),
    h('a.btn.primary', { href: '#/profile-new' }, t('Додати профіль')));
}

const choice = (label, list, now, onPick) => h('label.field', h('span', label), h('select', { onchange: (e) => onPick(e.target.value) },
  list.map(([value, name]) => h('option', { value, selected: value === now }, name))));

export async function more() {
  const p = state.profile;
  const minutes = (key, values, label) => h('label.field', h('span', label), h('select', { onchange: (e) => { p.settings[key] = Number(e.target.value); P.saveProfile(p); } },
    values.map((m) => h('option', { value: String(m), selected: p.settings[key] === m }, t('{n} хв', { n: m })))));
  const name = h('input', { value: p.name, maxlength: '40', autocomplete: 'off', onchange: (e) => { const v = e.target.value.trim(); if (v) { p.name = v; P.saveProfile(p); } else e.target.value = p.name; } });

  const voice = h('div.stack');
  const outcome = h('p', { role: 'status' });
  const check = (run, good, bad) => async () => { outcome.textContent = t('Запускаю…'); const r = await run(); if (r !== 'stopped') outcome.textContent = r === 'ok' ? good : bad; };
  const paintVoice = () => {
    const status = voiceStatus();
    const tests = ['ok', 'unknown'].includes(status);
    replace(voice,
      h('p', { ok: t('Турецький голос: {name}', { name: voiceName() }), unknown: t('Телефон не повідомив, які голоси має.'), missing: t('Турецького голосу немає, тому вправи на слух пропускаються.'), none: t('Цей браузер не вміє читати вголос.') }[status]),
      tests && h('p.note', t('Натисни обидві кнопки. «Голос» читає турецькою, «сигнал» грає звичайний звук.')),
      voices().length > 1 && choice(t('Голос'), voices().map((v) => [v.id, v.name]), voiceId(), setVoice),
      tests && choice(t('Кнопка «Повільно»'), [['mild', t('Трохи повільніше')], ['slow', t('Повільно')], ['words', t('По словах')]], slowTempo(), setSlowTempo),
      tests && btn('quiet', t('Послухати повільно'), check(() => play({ tr: 'Yarın sabah birlikte kahvaltı yapalım mı?' }, { slow: true }), '', t('Голос не запустився. Переглянь поради нижче.'))),
      h('div.row',
        tests && btn('quiet', t('Перевірити голос'), check(() => play({ tr: 'Yarın sabah birlikte kahvaltı yapalım mı?' }), t('Голос: телефон прочитав фразу. Якщо її не чути, переглянь поради нижче.'), t('Голос не запустився. Переглянь поради нижче.'))),
        btn('quiet', t('Перевірити сигнал'), check(beep, t('Сигнал зіграно.'), t('Сигнал не запустився.')))),
      outcome,
      tests && h('p.note', t('Інші турецькі голоси можна завантажити в налаштуваннях телефона. Якщо телефон дозволить, вони з’являться тут після перезапуску додатка.')),
      h('b', t('Якщо не чути')),
      h('ul.tips', (isIOS() ? [
        t('Вимкни беззвучний режим: перемикач або кнопка дії збоку, чи дзвіночок у Центрі керування.'),
        t('Поки звучить фраза, збільш гучність кнопками збоку.'),
        t('Від’єднай навушники й колонки Bluetooth: звук може йти туди.'),
        t('Додай турецький голос: Параметри → Доступність → «Читання й мовлення» або «Усний вміст» → Голоси → Турецька. Потім закрий додаток і відкрий знову.'),
      ] : [
        t('Збільш гучність мультимедіа, а не дзвінка.'),
        t('Від’єднай навушники й колонки Bluetooth: звук може йти туди.'),
        t('Додай турецький голос: Налаштування → Синтез мовлення → Google → Установити голосові дані → турецька. Потім закрий додаток і відкрий знову.'),
      ]).map((x) => h('li', x))));
  };
  paintVoice();

  const downloads = h('div.list');
  const paintDownloads = async () => replace(downloads, await Promise.all(C.available().map(async (e) => {
    const ok = await C.isDownloaded(e.id);
    const status = h('span.status', ok ? t('на пристрої') : '');
    return h('div.list-row', h('span', h('b', e.title)), status, !ok && btn('quiet', t('Завантажити'), async (ev) => {
      ev.currentTarget.disabled = true;
      try { await C.download(e.id, (a, b) => { status.textContent = t('{a} з {b}', { a, b }); }); } catch { toast(t('Не вдалося завантажити. Перевір мережу.')); }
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
      const text = [plan.added.length && t('Буде додано: {names}.', { names: names(plan.added) }), plan.replaced.length && t('Буде замінено прогрес: {names}.', { names: names(plan.replaced) })].filter(Boolean).join(' ');
      if (!(await ask(t('Відновити з файлу?'), text, [[t('Відновити'), true, 'primary'], [t('Скасувати'), null]]))) return;
      await restore(plan);
      await selectProfile(await db.get('profiles', plan.data.profiles.some((x) => x.id === p.id) ? p.id : plan.data.profiles[0].id));
      toast(t('Прогрес відновлено'));
      go('home');
    } catch (e) { toast(e.message || t('Не вдалося відновити.')); }
  }

  const root = h('div.screen', header(t('Ще')),
    installHint(),
    h('h2', t('Профіль')), h('label.field', h('span', t('Ім’я')), name), levelSelect(p),
    minutes('weekday', [15, 20], t('Урок у будні')), minutes('weekend', [15, 20, 30], t('Урок у вихідні')),
    h('div.stack', h('a.btn.quiet', { href: '#/choose-topics' }, t('Мої теми')), h('a.btn.quiet', { href: '#/profiles' }, t('Інші профілі')), h('a.btn.quiet', { href: '#/test' }, t('Пройти тест рівня'))),
    h('h2', t('Вигляд і мова')),
    choice(t('Тема'), [['auto', t('Як у телефоні')], ['light', t('Світла')], ['dark', t('Темна')]], window.appTheme.get(), window.appTheme.set),
    choice(t('Мова кнопок'), [['uk', 'Українська'], ['en', 'English']], lang, setLang),
    lang === 'en' && h('p.note', t('Переклади фраз і пояснення граматики залишаються українською.')),
    h('h2', t('Карта блоків')), h('p.note', t('Торкнися блока, щоб відкрити його або закрити перевіркою.')), await blockMap(p.id),
    h('h2', t('Резервна копія')), h('p', t('Файл містить усі профілі з цього пристрою. Зберігай його час від часу.')),
    h('div.stack', btn('primary', t('Зберегти у файл'), async () => { const r = await saveToFile(); if (r === 'downloaded') toast(t('Файл збережено в завантаженнях')); }), btn('quiet', t('Відновити з файлу'), () => file.click()), file),
    h('h2', t('Звук')), voice,
    h('h2', t('Без мережі')), downloads,
    h('h2', t('Про тексти')), h('p.note', t('Турецькі тексти ще не вичитав носій мови, тому в них можуть бути помилки.')),
    h('h2', t('Видалення')), btn('danger', t('Видалити цей профіль'), async () => {
      const cards = (await db.byProfile('cards', p.id)).length;
      if (!(await ask(t('Видалити профіль «{name}»?', { name: p.name }), t('Зникнуть {cards} і весь прогрес. Повернути їх можна буде лише з файлу копії.', { cards: count(cards, 'картка', 'картки', 'карток') }), [[t('Видалити назавжди'), true, 'danger'], [t('Скасувати'), null]]))) return;
      await db.deleteProfileData(p.id);
      const rest = await P.listProfiles();
      await selectProfile(rest[0] ?? null);
      go(rest.length ? 'profiles' : 'profile-new');
    }));
  const off = onVoiceChange(paintVoice);
  root.cleanup = () => { off(); stop(); };
  return root;
}
export { STATUS_NAMES };
