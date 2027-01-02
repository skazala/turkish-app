// Повний прохід у браузері. Потрібен Playwright (у репозиторій не входить):
// PLAYWRIGHT_DIR=/шлях/до/папки/з/node_modules node tests/e2e.mjs chromium|webkit [частина|all] [папка для знімків]
// Частини незалежні: у кожної свій сервер, своя копія сайту й чистий браузер. «all» запускає їх разом.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { cpSync, rmSync, mkdtempSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(join(process.env.PLAYWRIGHT_DIR ?? process.cwd(), 'x.js'));
const pw = require('playwright');
const name = process.argv[2] ?? 'chromium';
const part = process.argv[3] ?? 'all';
const shots = process.argv[4];
const index = JSON.parse(readFileSync(join(import.meta.dirname, '../content/index.json'), 'utf8'));
const rest = [...index.blocks, ...index.topics].filter((e) => e.file && !['a2-1', 'veteriner'].includes(e.id)).map((e) => e.id);
const REST = Array.from({ length: Math.ceil(rest.length / 3) }, (_, i) => rest.slice(i * 3, i * 3 + 3));
const PARTS = ['lesson', 'cards', 'profiles', 'backup', 'offline', 'quiet', 'texts', 'vet', 'look', 'scope', 'follow', 'variants', 'days', 'kitchen', ...REST.map((_, i) => `rest${i + 1}`)];
if (part === 'all') {
  // Не більше дев'яти браузерів одночасно, щоб не перевантажувати комп'ютер.
  const codes = [], queue = [...PARTS];
  await Promise.all(Array.from({ length: 9 }, async () => {
    for (let x; (x = queue.shift());) codes.push(await new Promise((ok) => {
      spawn(process.execPath, [import.meta.filename, name, x, ...(shots ? [shots] : [])], { stdio: 'inherit' }).once('exit', ok);
    }));
  }));
  process.exit(codes.some(Boolean) ? 1 : 0);
}
if (shots) mkdirSync(shots, { recursive: true });

// Працюємо з копією, щоб перевірити й оновлення додатка.
const site = mkdtempSync(join(tmpdir(), 'turkish-app-'));
cpSync(join(import.meta.dirname, '..'), site, { recursive: true, filter: (p) => !/(\/\.git|node_modules|\/export)(\/|$)/.test(p) });
const port = Number(process.env.E2E_PORT) || ((name === 'webkit' ? 8190 : 8090) + PARTS.indexOf(part));
let server;
const up = () => new Promise((ok) => { server = spawn('node', [join(site, 'tools/serve.mjs')], { env: { ...process.env, PORT: port } }); server.stdout.once('data', ok); server.stderr.once('data', (d) => { console.error(String(d)); process.exit(1); }); });
process.on('exit', () => { server?.kill(); rmSync(site, { recursive: true, force: true }); });
const down = () => new Promise((ok) => { server.once('exit', ok); server.kill(); });
await up();
const URL0 = `http://localhost:${port}/turkish-app/`;

const browser = await pw[name].launch({ timeout: 15000 });
const errors = [];
async function context({ voice = true, ...opts } = {}) {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, locale: 'uk-UA', ...opts });
  await c.addInitScript((voice) => {
    // Підставний голос: записує, що й коли просили прочитати.
    window.spoken = [];
    const list = voice ? [{ lang: 'en-US', name: 'Eng', voiceURI: 'en', localService: true }, { lang: 'tr-TR', name: 'Yelda', voiceURI: 'tr', localService: true }] : [{ lang: 'en-US', name: 'Eng', voiceURI: 'en', localService: true }];
    const synth = { speaking: false, pending: false, getVoices: () => list, addEventListener() {}, resume() {}, cancel() {}, speak(u) { if (u.volume !== 0) window.spoken.push({ text: u.text, rate: u.rate, voice: u.voice?.lang, active: navigator.userActivation?.hasBeenActive }); setTimeout(() => { u.onstart?.(); u.onend?.(); }, 5); } };
    Object.defineProperty(window, 'speechSynthesis', { value: synth });
    window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  }, voice);
  c.setDefaultTimeout(6000);
  const page = await c.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|cannot load|ERR_|FetchEvent|Could not connect/.test(m.text())) errors.push(`console: ${m.text()}`); });
  return { c, page };
}
const step = (t) => console.log(`[${name}/${part}] ${t}`);
const clean = async (page, n) => {
  const text = await page.locator('body').innerText();
  assert.ok(!/undefined|\bnull\b|NaN|\[object/.test(text), `${n}: зайвий напис на екрані\n${text.slice(0, 300)}`);
};
const shot = async (page, n) => {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(wide <= 0, `${n}: ширше за екран на ${wide}px`);
  await clean(page, n);
  if (shots) await page.screenshot({ path: join(shots, `${name}-${n}.png`) });
};
const click = (page, text, scope = '') => page.locator(`${scope} button:visible, ${scope} a:visible`).filter({ hasText: text }).first().click();
const nav = async (page, h) => { await page.evaluate((x) => { const t = `#/${x}`; if (location.hash === t) dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = t; }, h); await page.waitForTimeout(250); };

async function newProfile(page, who, level = /^А2/) {
  await page.fill('#name', who);
  await click(page, 'Далі');
  await click(page, level);
  await page.waitForSelector('.pick');
  await click(page, 'Готово');
  await page.waitForSelector('.home');
}

// Проходить поточну сесію до кінця так, як це робила б людина. until зупиняє раніше.
async function play(page, opts = {}) {
  const { until, wrong } = opts;
  const log = [];
  let missed = 0;
  for (let i = 0; i < 300; i++) {
    if (await page.locator('.finish').count()) return log;
    if (until && (await until(log))) return log;
    const kind = await page.evaluate(() => {
      const q = (s) => document.querySelector(s);
      if (q('.verdict .btn.primary')) return 'next';
      if (q('.flash')) return q('.rates') ? 'rate' : 'reveal';
      if (q('.unit')) return 'unit';
      if (q('.dialogue')) return 'dialogue';
      if (q('.story')) return 'story';
      return q('.exercise')?.dataset.type;
    });
    const stamp = await page.evaluate(() => document.querySelector('.lesson-body')?.innerHTML.length);
    log.push(kind);
    await clean(page, kind);
    try {
    if (kind === 'next') await page.locator('.verdict .btn.primary').click();
    else if (kind === 'reveal') await click(page, 'Показати відповідь');
    else if (kind === 'rate') await page.locator('.rate.good').click();
    else if (kind === 'unit') await page.locator('.lesson-foot .btn.primary').click();
    else if (kind === 'dialogue') {
      const o = page.locator('.dlg-stage .option:enabled');
      const primary = page.locator('.dlg-stage .btn.primary').filter({ hasNotText: 'Слухати' });
      if (await primary.count()) await primary.last().click(); else await o.first().click();
    } else if (kind === 'story') {
      const o = page.locator('.story .option[data-ok]:enabled');
      if (await o.count()) await o.click(); else await page.locator('.story .btn.primary').last().click();
    } else if (['choice', 'gap', 'listen'].includes(kind)) await page.locator(wrong ? '.option:not([data-ok])' : '.option[data-ok]').first().click();
    else if (kind === 'order') { while (await page.locator('.order-bank .chip').count()) await page.locator('.order-bank .chip').first().click(); await click(page, 'Перевірити'); }
    else if (kind === 'type') { await page.fill('.answer', 'gec kalma'); await click(page, 'Перевірити'); }
    else if (kind === 'say') { await click(page, 'Показати зразок'); await click(page, 'Вийшло'); }
    else await page.waitForTimeout(40);
    } catch (e) { if (!/Timeout/.test(e.message) || ++missed > 2) throw e; log.pop(); }
    // чекаємо, доки екран зміниться
    await page.waitForFunction((n) => document.querySelector('.lesson-body')?.innerHTML.length !== n, stamp, { timeout: 400 }).catch(() => {});
  }
  throw new Error(`урок не завершився: ${log.slice(-12)}`);
}
const dbAll = (page, store) => page.evaluate(async (s) => (await import('./js/db.js')).all(s), store);

// Кожен крок розмови каже, що робити; підказка про хід розмови є лише на початку.
async function walkSteps(page, id) {
  await page.locator('.how').waitFor();
  const want = id === 'veteriner' ? 3 : 2; // в інших розмовах вибору репліки на початку може не бути
  const seen = new Set();
  for (let i = 0; i < 12 && seen.size < want; i++) {
    const does = page.locator('.dlg-stage .do');
    if (await does.count()) {
      const text = await does.first().textContent();
      if (/Вибери, що хочеш/.test(text)) {
        const row = page.locator('.option-row').first();
        assert.equal(await row.locator('.uk').isVisible(), false, 'спершу лише турецькою');
        await row.locator('.info').click();
        assert.equal(await row.locator('.uk').isVisible(), true);
      }
      if (/повтори/.test(text)) assert.equal(await page.locator('.dlg-stage .uk').isVisible(), false);
      if (!seen.has(text)) { seen.add(text); await shot(page, `24-${id}-talk${seen.size}`); }
    }
    const primary = page.locator('.dlg-stage .btn.primary').filter({ hasNotText: 'Слухати' });
    if (await primary.count()) await primary.last().click(); else await page.locator('.dlg-stage .option:enabled').first().click();
    await page.waitForTimeout(30);
  }
  assert.equal(seen.size, want, [...seen].join('; '));
  assert.equal(await page.locator('.how').count(), 0, 'підказка зникає після першої репліки');
}

// Проходить кожну частину й кожну розмову розділу (розмови двічі: відповіді різні).
async function walkPack(page, id) {
  step(`усі частини й розмови: ${id}`);
  const open = async (list, i, wait) => {
    await nav(page, `pack/${id}`);
    await page.waitForSelector('.list-row');
    await page.locator('.list').nth(list).locator('.list-row').nth(i).click();
    await page.waitForSelector(wait);
  };
  await nav(page, `pack/${id}`);
  await page.waitForSelector('.list-row');
  const [units, talks] = [await page.locator('.list').nth(0).locator('.list-row').count(), await page.locator('.list').nth(1).locator('.list-row').count()];
  assert.ok(units >= 4 && talks >= 3);
  for (let i = 0; i < units; i++) { await open(0, i, '.unit'); if (i === 2) await shot(page, `23-${id}`); await play(page); }
  for (let i = 0; i < talks * 2; i++) { await open(1, i % talks, '.dialogue'); if (!i) await walkSteps(page, id); await play(page); }
  const stories = page.locator('.list').nth(2).locator('.list-row');
  await nav(page, `pack/${id}`);
  await page.waitForSelector('.goals');
  const n = index.topics.some((t) => t.id === id) ? await stories.count() : 0;
  if (index.topics.some((t) => t.id === id)) assert.ok(n >= 2, 'у темі є історії');
  for (let i = 0; i < n; i++) {
    await open(2, i, '.story');
    if (!i) {
      await page.locator('.sent').nth(1).click();
      assert.equal(await page.locator('.story-text .phrase .uk').isVisible(), true, 'дотик до речення показує переклад');
      await shot(page, `25-${id}-story`);
      const from = await page.evaluate(() => window.spoken.length);
      await click(page, 'Слухати все');
      const total = await page.locator('.sent').count();
      await page.waitForFunction((k) => window.spoken.length >= k, from + total);
      await click(page, 'До запитань');
      await shot(page, `26-${id}-question`);
    }
    await play(page);
  }
  await nav(page, `pack/${id}`);
  await page.waitForSelector('.goals');
  await shot(page, `27-${id}-goals`);
}

// Найнижча потрібна кнопка видна повністю, коли прокручування закінчилося.
const inView = async (page, sel, what) => {
  const ok = await page.waitForFunction((sel) => { const el = [...document.querySelectorAll(sel)].at(-1); if (!el) return false; const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }, sel, { timeout: 2500 }).then(() => true, () => false);
  assert.ok(ok, `${what}: кнопку не видно без прокручування`);
};
const RUN = {
  async follow() {
  for (const [size, viewport] of Object.entries({ планшет: { width: 1000, height: 750 }, телефон: { width: 390, height: 844 }, малий: { width: 360, height: 640 } })) {
    step(`розмова й історія самі прокручуються: ${size}`);
    const { c, page } = await context({ viewport });
    await page.goto(URL0);
    await page.waitForSelector('#name');
    await newProfile(page, 'Перший');
    for (const [list, sel] of [['dialogues', '.dlg-stage'], ['stories', '.story']]) {
      const pack = JSON.parse(readFileSync(join(site, 'content/topics/veteriner.json'), 'utf8'));
      await nav(page, 'pack/veteriner');
      await click(page, pack[list].at(-1).title);
      await page.waitForSelector(sel);
      if (list === 'stories') {
        await page.locator('.sent').last().click();
        await inView(page, '.story-text .phrase .phrase-tools', 'переклад речення');
        await click(page, 'До запитань');
      }
      for (let i = 0; i < 60 && !(await page.locator('.finish').count()); i++) {
        const log = await page.locator('.dlg-line').count();
        const option = page.locator(`${sel} .option[data-ok]:enabled, .dlg-stage .option-row .option`).first();
        const primary = page.locator(`${sel} .btn.primary`).filter({ hasNotText: 'Слухати' });
        if (await primary.count()) {
          if (log || list === 'stories') await inView(page, `${sel} .btn.primary`, `${size}, крок ${i}`);
          if (size === 'планшет' && (await page.locator('.verdict').count())) await shot(page, '30-dialogue-end');
          await primary.last().click();
        } else await option.click();
        await page.waitForTimeout(40);
        const more = page.locator('.dlg-stage .variants > .btn');
        if (size !== 'телефон' && (await more.count())) {
          await more.click();
          assert.equal(await page.locator('.dlg-stage .variants .phrase').count(), 2);
          await page.evaluate(() => { window.spoken = []; });
          await inView(page, `${sel} .btn.primary`, `${size}, крок ${i}, інші варіанти`);
          // Натискаємо без миші Playwright: вона сама прокручує сторінку перед натисканням.
          await page.locator('.dlg-stage .variants [aria-label="Слухати"]').last().evaluate((b) => b.click());
          assert.ok((await page.evaluate(() => window.spoken.at(-1).text)).length > 3);
        }
      }
      assert.ok(await page.locator('.finish').count(), 'дійшли до кінця');
    }
    await c.close();
  }
  },
  async variants() {
  const { page } = await context({ viewport: { width: 1000, height: 750 } });
  await page.goto(URL0);
  await page.waitForSelector('#name');
  await newProfile(page, 'Перший');
  step('після вправи на слух можна почути й інші варіанти');
  await page.evaluate(async () => {
    const S = await import('./js/session.js');
    const { state } = await import('./js/state.js');
    await S.createPractice(state.profile, ['veteriner/x20'], 'Проба');
    location.hash = '#/lesson';
  });
  await page.locator('.option[data-ok]').click();
  await click(page, 'Почути інші варіанти');
  assert.deepEqual(await page.locator('.variants .phrase-tr').allTextContents(), ['Yarın kontrole gelin.', 'Bir ay sonra kontrole gelin.']);
  await inView(page, '.verdict > .btn.primary', 'після варіантів');
  await shot(page, '35-variants');
  await page.locator('.variants [aria-label="Слухати"]').last().click();
  assert.equal(await page.evaluate(() => window.spoken.at(-1).text), 'Bir ay sonra kontrole gelin.');
  await page.locator('.variants [aria-label="Додати в картки"]').first().click();
  await page.waitForTimeout(150);
  const cards = (await dbAll(page, 'cards')).filter((x) => x.src === 'veteriner/x20~0');
  assert.deepEqual(cards.map((x) => x.snap.tr), ['Yarın kontrole gelin.', 'Yarın kontrole gelin.']);
  await nav(page, 'cards');
  assert.match(await page.locator('.screen').innerText(), /Yarın kontrole gelin/);
  await shot(page, '36-variant-card');
  await nav(page, 'home');
  await click(page, 'Лише картки');
  await click(page, 'Почати новий', 'dialog[open]');
  await page.waitForSelector('.flash');
  assert.match(await page.locator('.flash').innerText(), /Yarın kontrole gelin/);
  },
  async kitchen() {
  const { page } = await context();
  await page.goto(URL0);
  await page.waitForSelector('#name');
  await newProfile(page, 'Перший');
  step('«Турецька кухня»: група, факт у частині й на сторінці теми');
  await nav(page, 'topics');
  assert.match(await page.locator('.screen').innerText(), /Школа й друзі[^]*Про Туреччину\s+Турецька кухня[^]*Історія та культура[^]*Видатні люди[^]*Програма/);
  await shot(page, '40-topics');
  await nav(page, 'pack/mutfak');
  assert.equal(await page.locator('.fact').count(), 6);
  await shot(page, '41-kitchen');
  await nav(page, 'pack/tarih');
  assert.equal(await page.locator('.fact').count(), 6);
  await shot(page, '44-history');
  await nav(page, 'pack/unluler');
  assert.equal(await page.locator('.fact').count(), 6);
  await shot(page, '45-people');
  await nav(page, 'pack/mutfak');
  await click(page, 'Сніданок на чотирнадцять тарілок');
  await page.waitForSelector('.unit');
  await shot(page, '42-kitchen-unit');
  await click(page, 'Далі', '.lesson-foot');
  assert.match(await page.locator('.unit').innerText(), /Цікаво знати[^]*kahvaltı/);
  await shot(page, '43-fact');
  await play(page);
  },
  async days() {
  const { page } = await context();
  await page.goto(URL0);
  await page.waitForSelector('#name');
  await newProfile(page, 'Перший');
  step('календар занять');
  assert.match(await page.locator('.week').innerText(), /ще не було/);
  await nav(page, 'pack/a2-1');
  await click(page, 'Уже знаю');
  await page.waitForSelector('.exercise');
  const asked = (await dbAll(page, 'sessions')).find((x) => x.kind === 'check').sections[0].items;
  const story = JSON.parse(readFileSync(join(site, 'content/blocks/a2-1.json'), 'utf8')).exercises.filter((x) => x.context).map((x) => `a2-1/${x.id}`);
  assert.ok(asked.length === 5 && asked.every((x) => !story.includes(x)));
  await play(page);
  await nav(page, 'home');
  assert.match(await page.locator('.week').innerText(), /1 день/);
  await page.locator('.week').scrollIntoViewIfNeeded();
  await shot(page, '31-home-week');
  // Минулі дні: як у людини, що займається кілька місяців.
  await page.evaluate(async () => {
    const { progressRow } = await import('./js/profiles.js');
    const { dayKey } = await import('./js/daily.js');
    const { state } = await import('./js/state.js');
    const db = await import('./js/db.js');
    for (let i = 1; i < 120; i++) if (i < 5 || i % 7 < 4) { const d = new Date(); d.setDate(d.getDate() - i); await db.put('progress', progressRow(state.profile.id, 'day', dayKey(d), { lessons: 1 + (i % 2), ms: (5 + (i * 7) % 33) * 60000 })); }
  });
  await nav(page, 'activity');
  await page.waitForSelector('.year');
  assert.match(await page.locator('.stats').innerText(), /5 днів/);
  await page.waitForTimeout(200);
  assert.ok(await page.evaluate(() => { const g = document.querySelector('.year').getBoundingClientRect(), c = document.querySelector('.cell.now').getBoundingClientRect(); return c.right <= g.right + 1; }), 'сьогодні видно одразу');
  await page.locator('.cell.l2').last().click();
  assert.match(await page.locator('.day-about').innerText(), /занят.*хв/);
  await shot(page, '32-activity');
  await page.evaluate(() => window.appTheme.set('dark'));
  await shot(page, '33-activity-dark');
  await page.setViewportSize({ width: 1000, height: 750 });
  await shot(page, '34-activity-tablet');
  },
  async scope() {
  const { page } = await context();
  await page.goto(URL0);
  await page.waitForSelector('#name');
  await newProfile(page, 'Перший');
  step('після кераміки урок ветеринара складається лише з ветеринара');
  // Наче пройдено частини теми: рядки прогресу й картки з'являються так само, як після уроку.
  const study = (id, units) => page.evaluate(async ([id, units]) => {
    const { getPack } = await import('./js/content.js');
    const { addItem } = await import('./js/cards.js');
    const { progressRow } = await import('./js/profiles.js');
    const { state } = await import('./js/state.js');
    const db = await import('./js/db.js');
    const p = await getPack(id);
    for (const u of p.units.slice(0, units)) {
      await db.put('progress', progressRow(state.profile.id, 'unit', u.ref, { at: Date.now() }));
      for (const w of u.words.slice(0, 4)) await addItem(state.profile.id, p.words[w]);
    }
    return p.units.length;
  }, [id, units]);
  const session = async (minutes) => {
    await nav(page, 'home');
    if (minutes === 7) await click(page, 'Мало часу?');
    else { await page.locator(`.segments label:has(input[value="${minutes}"])`).click(); await click(page, 'Почати урок'); }
    await page.locator('dialog[open], .lesson-body > *').first().waitFor();
    if (await page.locator('dialog[open]').count()) await click(page, 'Почати новий', 'dialog[open]');
    await page.waitForSelector('.lesson-body > *');
    const s = (await dbAll(page, 'sessions')).find((x) => x.kind === 'lesson');
    const refs = s.sections.flatMap((x) => x.items.map((r) => (x.type === 'cards' ? r.split('|')[1] : r).split('/')[0]));
    console.log(`  ${minutes} хв: ${s.sections.map((x) => `${x.type} ${x.items.length}`).join(', ')}`);
    return { s, from: [...new Set(refs)] };
  };
  await study('seramik', 2);
  await nav(page, 'pack/veteriner');
  await click(page, 'Вчити в уроках');
  await page.waitForSelector('.home');
  assert.ok(await page.locator('.quick-btn').first().isDisabled(), 'у новій темі ще нема що повторювати');
  assert.match(await page.locator('.quick-btn').nth(1).innerText(), /з усіх тем/);
  await shot(page, '28-home-topic');
  for (const m of [15, 20, 30]) assert.deepEqual((await session(m)).from, ['veteriner'], `перший урок, ${m} хв`);
  await study('veteriner', 2);
  for (const m of [7, 15, 20, 30]) {
    const { s, from } = await session(m);
    assert.deepEqual(from, ['veteriner'], `другий урок, ${m} хв`);
    assert.ok(s.sections[0].items.length, 'картки теми є в уроці');
  }
  step('частини пройдено, тему ще не опановано: урок лишається в темі');
  await study('veteriner', 99);
  await nav(page, 'home');
  assert.match(await page.locator('.today').innerText(), /ветеринара[^]*Закріплення/i);
  await shot(page, '29-home-practice');
  assert.deepEqual((await session(20)).from, ['veteriner']);
  step('урок програми не бере нічого з тем');
  await nav(page, 'pack/a1-1');
  await click(page, 'Вчити в уроках');
  await page.waitForSelector('.home');
  assert.ok((await session(20)).from.every((x) => /^[ab]\d-/.test(x)), 'лише блоки програми');
  },
  async lesson() {
  const { page } = await context();
  step('перший запуск і профіль');
  await page.goto(URL0);
  await page.waitForSelector('#name');
  await shot(page, '01-start');
  await newProfile(page, 'Перший');
  await shot(page, '02-home');
  assert.ok(await page.locator('.quick-btn').first().isDisabled(), '«Мало часу?» закрито, доки нема що повторювати');

  step('урок на 15 хвилин: нова частина, пауза, продовження');
  // У вихідні типова тривалість 30 хвилин, тому обираємо 15 явно.
  await page.locator('input[name=minutes][value="15"]').check({ force: true });
  await click(page, 'Почати урок');
  await page.waitForSelector('.unit');
  await page.locator('.phrase [aria-label="Слухати"]').first().click();
  await page.locator('.phrase [aria-label="Слухати повільно"]').first().click();
  let spoken = (await page.evaluate(() => window.spoken)).filter((x) => x.text.trim());
  assert.equal(spoken.at(-2).text, 'Mert, misafirler geliyor!');
  assert.equal(spoken.at(-1).voice, 'tr-TR');
  assert.ok(spoken.at(-1).rate < spoken.at(-2).rate, 'повільно справді повільніше');
  await shot(page, '03-story');
  await click(page, 'Далі', '.lesson-foot');
  await shot(page, '04-rule');
  await click(page, 'Далі', '.lesson-foot');
  for (let i = 0; i < 3; i++) await page.locator('.word [aria-label="Додати в картки"]').first().click();
  await page.waitForTimeout(150);
  await shot(page, '05-words');
  await page.locator('[aria-label="Перервати урок"]').click();
  await page.waitForSelector('.resume');
  await page.reload();
  await click(page, 'Продовжити з того самого місця');
  await page.waitForSelector('.unit .word');
  await click(page, 'Готово');
  await page.waitForSelector('.exercise');
  await shot(page, '06-exercise');
  await page.locator('.exercise').waitFor();
  const before = await page.locator('.exercise').getAttribute('data-ref');
  await page.locator('[aria-label="Перервати урок"]').click();
  await page.waitForSelector('.home');
  await page.reload();
  await click(page, 'Продовжити з того самого місця');
  assert.equal(await page.locator('.exercise').getAttribute('data-ref'), before, 'та сама вправа після паузи');
  await click(page, 'Пропустити');
  let grabbed = {};
  const log = await play(page, { until: async (l) => { const k = l.at(-1); if (k && !grabbed[k]) { grabbed[k] = 1; await shot(page, `07-after-${k}`); } return false; } });
  await shot(page, '08-finish');
  assert.ok(log.includes('dialogue'), 'у 15-хвилинному уроці є розмова');
  await click(page, 'На головну');

  },
  async cards() {
  const { page } = await context();
  await page.goto(URL0);
  await page.waitForSelector('#name');
  await newProfile(page, 'Перший');
  step('картки');
  await page.evaluate(async () => {
    const { getPack } = await import('./js/content.js');
    const { addItem } = await import('./js/cards.js');
    const { state } = await import('./js/state.js');
    const p = await getPack('a2-1');
    for (const w of ['w1', 'w2', 'w3']) await addItem(state.profile.id, p.words[w]);
  });
  await nav(page, 'home');
  await shot(page, '09-home-after');
  await click(page, 'Лише картки');
  await page.waitForSelector('.flash');
  const asked = await page.locator('.prompt .do').textContent();
  assert.match(asked, /Згадай|згадай/);
  await shot(page, '10-card-front');
  await click(page, 'Показати відповідь');
  assert.match(await page.locator('.prompt .do').textContent(), /Чи легко/);
  await shot(page, '10-card');
  await page.locator('.rate.again').click();
  const cardsLog = await play(page);
  assert.equal(cardsLog.filter((x) => x === 'rate').length, 3, 'дві інші картки й забута ще раз');
  let cards = await dbAll(page, 'cards');
  assert.equal(cards.length, 9);
  assert.equal(cards.filter((x) => x.fsrs.reps > 0).length, 3);
  await click(page, 'На головну');

  step('власна картка й перевірка теми');
  await nav(page, 'card-new');
  for (const [k, v] of Object.entries({ tr: 'kedi', uk: 'кішка', exTr: 'Kedi uyuyor.', exUk: 'Кішка спить.' })) await page.fill(`[name=${k}]`, v);
  await click(page, 'Створити');
  await page.waitForSelector('.word');
  await shot(page, '11-cards');
  await nav(page, 'pack/a2-1');
  await page.waitForTimeout(200);
  await shot(page, '12-pack');
  await click(page, 'Уже знаю');
  await play(page, { wrong: true });
  assert.match(await page.locator('.finish h1').textContent(), /варто пройти/);
  await nav(page, 'pack/a2-1');
  await click(page, 'Уже знаю');
  await page.waitForSelector('.exercise');
  // «order» складається навмання, тому за потреби повторюємо
  for (let i = 0; i < 12; i++) {
    await play(page);
    if (/закрито/.test(await page.locator('.finish h1').textContent())) break;
    await nav(page, 'pack/a2-1');
    await click(page, 'Уже знаю');
    await page.waitForSelector('.exercise');
  }
  assert.match(await page.locator('.finish h1').textContent(), /закрито/);

  step('довідник');
  await nav(page, 'reference');
  await page.fill('.search', '-meyin');
  await page.waitForTimeout(100);
  await page.fill('.search', '-ın');
  await page.waitForTimeout(100);
  assert.ok(await page.locator('.list-row').count() >= 1);
  await page.fill('.search', '-elim');
  await page.waitForTimeout(100);
  assert.match(await page.locator('.list-row').first().textContent(), /разом/);
  await page.fill('.search', 'наказ');
  await page.waitForTimeout(100);
  await click(page, 'Наказовий');
  await page.waitForSelector('.rule table');
  await shot(page, '13-rule');
  await page.locator('[aria-label="Показати на весь екран"]').first().click();
  await page.waitForSelector('.full[open]');
  await shot(page, '14-show');
  await page.locator('.full [aria-label="Закрити"]').click();

  },
  async texts() {
  const { page } = await context();
  await page.goto(URL0);
  await page.waitForSelector('#name');
  await newProfile(page, 'Перший');
  step('фраза дня');
  await nav(page, 'home');
  await click(page, 'Фраза дня');
  await page.waitForSelector('.daily');
  const phrase = await page.locator('.daily').getAttribute('data-ref');
  await shot(page, '19-daily');
  await page.locator('.daily [aria-label="Додати в картки"]').click();
  await page.waitForTimeout(150);
  await page.reload();
  await page.waitForSelector('.daily');
  assert.equal(await page.locator('.daily').getAttribute('data-ref'), phrase);
  assert.ok((await dbAll(page, 'cards')).some((x) => x.src === phrase));

  await walkPack(page, 'a2-1');
  },
  async vet() {
  const { page } = await context();
  await page.goto(URL0);
  await page.waitForSelector('#name');
  await newProfile(page, 'Перший', /^А1/);
  await walkPack(page, 'veteriner');
  },
  // Решта розділів: по кілька в одній частині, щоб кожна вкладалася в хвилину.
  ...Object.fromEntries(REST.map((ids, i) => [`rest${i + 1}`, async () => {
    const { page } = await context();
    await page.goto(URL0);
    await page.waitForSelector('#name');
    await newProfile(page, 'Перший');
    for (const id of ids) await walkPack(page, id);
  }])),
  async profiles() {
  const { page } = await context();
  await page.goto(URL0);
  await page.waitForSelector('#name');
  await newProfile(page, 'Перший');
  step('багато профілів, окремий прогрес');
  for (let i = 2; i <= 9; i++) {
    await nav(page, 'profile-new');
    await newProfile(page, `Профіль ${i}`, /^А1/);
  }
  assert.equal((await dbAll(page, 'profiles')).length, 9);
  await nav(page, 'cards');
  assert.equal(await page.locator('.word').count(), 0, 'новий профіль не бачить чужих карток');
  await nav(page, 'profiles');
  await shot(page, '15-profiles');

  step('тест рівня з перервою');
  await nav(page, 'test');
  await click(page, 'зі слуханням');
  for (let i = 0; i < 40 && !(await page.locator('.map').count()); i++) {
    if (i === 5) { await shot(page, '16-test'); await page.reload(); await page.waitForSelector('.exercise'); assert.match(await page.locator('.section-name').textContent(), /Запитання 6/); }
    const block = Number((await page.locator('.exercise').getAttribute('data-q')).replace('b1', '3').replace('a', '').replace(/^(\d)-(\d).*/, '$1$2'));
    if (block <= 23) await page.locator('.option[data-ok]').click(); else await click(page, 'Не знаю');
    await page.waitForTimeout(60);
  }
  await page.waitForSelector('.map');
  await shot(page, '17-map');
  assert.match(await page.locator('.lead').textContent(), /А2/);

  },
  async backup() {
  const { page } = await context();
  await page.goto(URL0);
  await page.waitForSelector('#name');
  await newProfile(page, 'Перший');
  step('копія у файл і відновлення');
  await page.evaluate(async () => {
    const { getPack } = await import('./js/content.js');
    const { addItem } = await import('./js/cards.js');
    const { state } = await import('./js/state.js');
    const p = await getPack('a2-1');
    for (const w of ['w1', 'w2', 'w3', 'w4']) await addItem(state.profile.id, p.words[w]);
  });
  await nav(page, 'profile-new');
  await newProfile(page, 'Профіль 2');
  const backup = await page.evaluate(async () => JSON.stringify(await (await import('./js/backup.js')).exportAll()));
  const owner = JSON.parse(backup).stores.profiles.find((p) => p.name === 'Перший').id;
  await nav(page, 'profiles');
  await click(page, 'Перший');
  await page.waitForSelector('.home');
  await nav(page, 'more');
  await page.waitForTimeout(300);
  await shot(page, '18-more');
  await click(page, 'Видалити цей профіль');
  await click(page, 'Видалити назавжди');
  await page.waitForTimeout(400);
  assert.equal((await dbAll(page, 'cards')).length, 0);
  assert.equal((await dbAll(page, 'profiles')).length, 1);
  await click(page, 'Профіль 2');
  await page.waitForSelector('.home');
  await nav(page, 'more');
  await page.setInputFiles('input[type=file]', { name: 'copy.json', mimeType: 'application/json', buffer: Buffer.from(backup) });
  await page.waitForSelector('dialog.ask');
  assert.match(await page.locator('dialog.ask p').textContent(), /додано: Перший/);
  await click(page, 'Відновити', 'dialog.ask');
  await page.waitForSelector('.home');
  assert.equal((await dbAll(page, 'profiles')).length, 2);
  assert.equal((await dbAll(page, 'cards')).filter((x) => x.profileId === owner).length, 12);
  await page.evaluate(() => { location.hash = '#/more'; });
  await page.waitForSelector('input[type=file]', { state: 'attached' });
  await page.setInputFiles('input[type=file]', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await page.waitForSelector('.toast');
  assert.match(await page.locator('.toast').textContent(), /не файл копії/);

  step('оновлення формату бази зберігає дані');
  const kept = await page.evaluate(async () => {
    const { openDb } = await import('./js/db.js');
    const wait = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    const a = await openDb({ name: 'probe', version: 1 });
    await wait(a.transaction('profiles', 'readwrite').objectStore('profiles').put({ id: 'x', name: 'Старе' }));
    a.close();
    const b = await openDb({ name: 'probe', version: 2, upgrades: { 2: (d) => ({ ...d, profiles: d.profiles.map((p) => ({ ...p, extra: 1 })) }) } });
    const row = await wait(b.transaction('profiles').objectStore('profiles').get('x'));
    b.close();
    let broken = null;
    try { await openDb({ name: 'probe', version: 3, upgrades: { 3: () => { throw new Error('зламано'); } } }); } catch (e) { broken = e.name; }
    const c2 = await openDb({ name: 'probe', version: 2 });
    const after = await wait(c2.transaction('profiles').objectStore('profiles').get('x'));
    c2.close();
    let newer = null;
    try { await openDb({ name: 'probe', version: 1 }); } catch (e) { newer = e.constructor.name; }
    indexedDB.deleteDatabase('probe');
    return { row, broken, after, newer };
  });
  assert.deepEqual(kept.row, { id: 'x', name: 'Старе', extra: 1 });
  assert.ok(kept.broken, 'невдале оновлення скасовано');
  assert.equal(kept.after.name, 'Старе');
  assert.equal(kept.newer, 'NewerDataError');
  errors.splice(0, errors.length, ...errors.filter((e) => !/зламано/.test(e)));

  },
  async offline() {
  const { page } = await context();
  await page.goto(URL0);
  await page.waitForSelector('#name');
  await newProfile(page, 'Перший');
  step('без мережі: сервер вимкнено');
  await page.evaluate(() => navigator.serviceWorker.ready);
  assert.equal(await page.locator('.update').count(), 0, 'перший запуск не є оновленням');
  await page.waitForTimeout(500);
  await down();
  await nav(page, 'home');
  await page.reload();
  await page.waitForSelector('.home', { timeout: 15000 });
  for (const h of ['topics', 'pack/a2-1', 'pack/veteriner', 'daily', 'reference', 'rule/a2-1/r3', 'cards', 'more', 'test']) {
    await nav(page, h);
    await page.waitForTimeout(150);
    assert.equal(await page.getByText('Не вдалося').count() + await page.getByText('ще немає на пристрої').count(), 0, `без мережі не відкрився ${h}`);
  }
  await nav(page, 'pack/a2-1');
  await click(page, 'Гості йдуть');
  await page.waitForSelector('.unit');
  await play(page);

  step('оновлення додатка: пропозиція, згода, дані цілі');
  writeFileSync(join(site, 'css/app.css'), `${readFileSync(join(site, 'css/app.css'), 'utf8')}\nbody{--updated:1}\n`);
  execFileSync('node', [join(site, 'tools/stamp.mjs')]);
  await up();
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
  await page.waitForSelector('.update', { state: 'attached' });
  assert.equal(await page.locator('.update').isVisible(), false, 'під час уроку оновлення не пропонуємо');
  await nav(page, 'home');
  await Promise.all([page.waitForEvent('load'), click(page, 'Оновити', '.update')]);
  await page.waitForSelector('.home');
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--updated').trim()), '1');
  assert.equal((await dbAll(page, 'profiles')).length, 1);

  },
  async quiet() {
  step('без турецького голосу, темна тема, вузький екран');
  const b = await context({ voice: false, colorScheme: 'dark', viewport: { width: 320, height: 640 } });
  await b.page.goto(URL0);
  await b.page.waitForSelector('#name');
  await newProfile(b.page, 'Тиша');
  await shot(b.page, '20-dark-home');
  await click(b.page, 'Почати урок');
  await b.page.waitForSelector('.unit');
  await shot(b.page, '21-dark-story');
  const quiet = await play(b.page);
  assert.ok(!quiet.includes('listen'), 'без голосу немає вправ на слух');
  for (const h of ['more', 'rule/a2-1/r1', 'pack/a2-1']) { await nav(b.page, h); await b.page.waitForTimeout(200); await shot(b.page, `22-dark-${h.split('/')[0]}`); }
  assert.deepEqual((await b.page.evaluate(() => window.spoken)).filter((x) => x.text.trim()), [], 'чужим голосом турецьку не читаємо');
  await b.c.close();

  },
  async look() {
  const { page } = await context();
  // Українське лишається тільки в навчальному вмісті: усе інше має бути англійською.
  const english = async (n) => {
    const left = await page.evaluate(() => {
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const out = [];
      while (w.nextNode()) if (/[а-яіїєґ]/i.test(w.currentNode.data) && !['OPTION', 'NOSCRIPT'].includes(w.currentNode.parentNode.tagName) && w.currentNode.data !== 'Українська') out.push(w.currentNode.data);
      for (const el of document.querySelectorAll('[aria-label],[placeholder],[title]')) for (const a of ['aria-label', 'placeholder', 'title']) if (/[а-яіїєґ]/i.test(el.getAttribute(a) ?? '')) out.push(el.getAttribute(a));
      return out;
    });
    assert.deepEqual(left, [], `${n}: не перекладено`);
    await shot(page, `30-en-${n}`);
  };
  step('англійська: перемикач на першому екрані');
  await page.goto(URL0);
  await page.waitForSelector('#name');
  await Promise.all([page.waitForEvent('load'), click(page, 'English')]);
  await page.waitForSelector('#name');
  await english('start');
  await page.fill('#name', 'Test');
  await click(page, 'Next');
  await page.waitForSelector('.option');
  await english('setup');
  await click(page, /^A2/);
  await page.waitForSelector('.pick');
  await english('choose');
  await click(page, 'Done');
  await page.waitForSelector('.home');
  for (const x of ['topics', 'cards', 'card-new', 'profiles', 'profile-new', 'test']) { await nav(page, x); await page.waitForTimeout(150); if (x !== 'profile-new') await english(x); }
  await nav(page, 'home');
  await shot(page, '31-en-home');
  await nav(page, 'more');
  await page.waitForSelector('.map');
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');

  step('теми: темна, світла, як у телефоні');
  const theme = () => page.evaluate(() => [document.documentElement.dataset.theme, getComputedStyle(document.body).backgroundColor, document.querySelector('meta[name=theme-color]').content]);
  const pick = (v) => page.locator('select').filter({ has: page.locator(`option[value=${v}]`) }).selectOption(v);
  await pick('dark');
  assert.deepEqual(await theme(), ['dark', 'rgb(13, 26, 38)', '#0d1a26']);
  await shot(page, '32-dark-more');
  await page.reload();
  await page.waitForSelector('.map');
  assert.equal((await theme())[0], 'dark', 'вибір пережив перезапуск');
  await nav(page, 'home');
  await shot(page, '33-dark-home');
  await nav(page, 'more');
  await page.waitForSelector('.map');
  await pick('auto');
  assert.equal((await theme())[0], 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(100);
  assert.equal((await theme())[0], 'dark');
  await pick('light');
  assert.equal((await theme())[0], 'light', 'світла тримається й на темному телефоні');

  step('звук: перевірка, поради, запасна спроба');
  await click(page, 'Test the voice');
  await page.getByText('the phone read the phrase').waitFor();
  assert.ok(await page.locator('.tips li').count() >= 3, 'поради видно завжди');
  await click(page, 'Test the beep');
  await page.getByText(/^The beep (was played|didn’t start)/).waitFor();
  await page.evaluate(() => {
    window.tries = [];
    speechSynthesis.speak = (u) => { window.tries.push(u.voice?.name ?? null); if (!u.voice) setTimeout(() => { u.onstart(); u.onend(); }, 5); };
  });
  await click(page, 'Test the voice');
  await page.getByText('the phone read the phrase').waitFor();
  assert.deepEqual(await page.evaluate(() => window.tries), ['Yelda', null], 'якщо голос мовчить, пробуємо без нього');
  await page.evaluate(() => { speechSynthesis.speak = () => {}; });
  await click(page, 'Test the voice');
  await page.getByText('The voice didn’t start').waitFor();

  step('вибір голосу й повільного темпу');
  await page.reload();
  await page.waitForSelector('.map');
  await page.evaluate(() => { speechSynthesis.getVoices().push({ lang: 'tr-TR', name: 'Cem', voiceURI: 'cem', localService: true }); });
  await nav(page, 'home');
  await nav(page, 'more');
  await page.waitForSelector('.map');
  await pick('cem');
  await click(page, 'Listen slowly');
  await page.waitForTimeout(100);
  let said = (await page.evaluate(() => window.spoken)).at(-1);
  assert.equal(said.rate, 0.4);
  await pick('words');
  const count = await page.evaluate(() => window.spoken.length);
  await click(page, 'Listen slowly');
  await page.waitForFunction((n) => window.spoken.length === n + 6, count);
  assert.equal(await page.evaluate(() => localStorage.getItem('voice')), 'cem');
  await click(page, 'Listen slowly');
  await page.waitForTimeout(80);
  await click(page, 'Test the voice');
  await page.waitForTimeout(700);
  said = (await page.evaluate(() => window.spoken)).at(-1);
  assert.equal(said.rate, 0.95, 'нова фраза зупиняє читання по словах');
  assert.equal(await page.getByText('didn’t start').count(), 0, 'перерване читання не є помилкою');
  await page.locator('.tips').scrollIntoViewIfNeeded();
  await shot(page, '35-sound');

  step('чотири різні значки наприкінці');
  const seen = await page.evaluate(async () => {
    const { badge } = await import('./js/ui.js');
    const box = document.createElement('div');
    box.id = 'badges';
    box.style.cssText = 'position:fixed;inset:0;z-index:99;background:var(--ground);display:grid;grid-template-columns:1fr 1fr;align-content:center';
    for (let i = 0; i < 4; i++) box.append(badge());
    document.body.append(box);
    return [...box.children].map((x) => x.dataset.name);
  });
  assert.equal(new Set(seen).size, 4);
  await page.screenshot({ path: join(shots ?? site, `${name}-36-badges.png`) });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await page.screenshot({ path: join(shots ?? site, `${name}-37-badges-dark.png`) });
  await page.evaluate(() => { document.getElementById('badges').remove(); });

  step('назад на українську');
  await Promise.all([page.waitForEvent('load'), pick('uk')]);
  await page.waitForSelector('.map');
  assert.match(await page.locator('h1').first().textContent(), /Ще/);
  await shot(page, '34-uk-more');
  },
};

try {
  await RUN[part]();
  assert.deepEqual(errors, []);
  console.log(`[${name}/${part}] усе гаразд`);
} catch (e) {
  console.error(`[${name}/${part}] ПОМИЛКА`, e.message.slice(0, 1500), '\n', e.stack?.split('\n').filter((l) => l.includes('e2e.mjs')).slice(0, 4).join('\n'), '\n', errors);
  if (shots) for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: join(shots, `${name}-${part}-FAIL.png`) }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
}
