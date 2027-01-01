// Перевіряє файли вмісту: npm run check. Один файл: node tools/validate.mjs blocks/a1-1.json
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { plain } from '../js/text.js';

const root = join(import.meta.dirname, '../content');
const read = (f) => JSON.parse(readFileSync(join(root, f), 'utf8'));
const errors = [];
const TYPES = ['choice', 'gap', 'order', 'listen', 'type', 'say'];
const LEVELS = ['A1', 'A2', 'B1', 'B2'];

const index = read('index.json');
if (process.argv[2]) {
  checkPack(read(process.argv[2]), (m) => errors.push(m));
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
  console.log('файл у порядку');
  process.exit(0);
}
const ids = new Set();
for (const e of [...index.blocks, ...index.topics]) {
  const bad = (m) => errors.push(`${e.id}: ${m}`);
  if (!/^[a-z0-9-]+$/.test(e.id) || ids.has(e.id)) bad('поганий або повторений id');
  ids.add(e.id);
  if (!e.title || !e.about) bad('немає назви чи опису');
  if (e.file) checkPack(read(e.file), bad);
}

function checkPack(p, bad) {
  const all = new Set();
  const own = (id) => { if (all.has(id) || !/^[a-z0-9]+$/i.test(id)) bad(`id ${id} повторюється або має зайві знаки`); all.add(id); };
  const phrase = (id, where) => { if (!p.phrases[id]) bad(`${where}: немає фрази ${id}`); };
  for (const [id, x] of [...Object.entries(p.phrases), ...Object.entries(p.words)]) {
    own(id);
    if (!x.tr || !x.uk) bad(`${id}: немає тексту чи перекладу`);
    if (/[а-яіїєґ]/i.test(x.tr)) bad(`${id}: кирилиця в турецькому тексті`);
    if (/[А-Яа-яІіЇїЄєҐґ][A-Za-z]|[A-Za-z][А-Яа-яІіЇїЄєҐґ]/.test(x.uk)) bad(`${id}: змішані абетки в перекладі`);
    if (/'/.test(x.tr + x.uk)) bad(`${id}: апостроф має бути ’`);
    if (typeof x.reviewed !== 'boolean') bad(`${id}: немає позначки reviewed`);
    for (const k of ['mark', 'gap']) if (x[k] && plain(x[k]) !== x.tr) bad(`${id}: ${k} не збігається з текстом`);
    if (x.gap && (x.gap.match(/\{/g) ?? []).length !== 1) bad(`${id}: у gap має бути один пропуск`);
    if (x.level && !LEVELS.includes(x.level)) bad(`${id}: невідомий рівень`);
    if (x.level && !x.note) bad(`${id}: складніша фраза без пояснення note`);
  }
  const texts = Object.values(p.phrases).map((x) => x.tr);
  if (new Set(texts).size !== texts.length) bad(`однакові фрази: ${texts.filter((t, i) => texts.indexOf(t) !== i).join(' | ')}`);
  for (const [id, w] of Object.entries(p.words)) phrase(w.phrase, id);
  const units = new Set(p.units.map((u) => u.id));
  const rules = new Set((p.rules ?? []).map((r) => r.id));
  for (const u of p.units) {
    own(u.id);
    u.lines.forEach((l) => phrase(l.phrase, u.id));
    (u.notice ?? []).forEach((x) => phrase(x, u.id));
    (u.words ?? []).forEach((w) => { if (!p.words[w]) bad(`${u.id}: немає слова ${w}`); });
    if (u.fact) { phrase(u.fact.phrase, `${u.id} fact`); if (!u.fact.text) bad(`${u.id}: факт без тексту`); }
    if (u.rule && !rules.has(u.rule)) bad(`${u.id}: немає правила ${u.rule}`);
  }
  for (const r of p.rules ?? []) {
    own(r.id);
    for (const k of ['title', 'short', 'gist', 'formula', 'tables', 'examples']) if (!r[k]?.length) bad(`${r.id}: немає ${k}`);
    if (r.examples.length < 6 || r.examples.length > 8) bad(`${r.id}: прикладів має бути 6–8`);
    r.examples.forEach((x) => phrase(x, r.id));
    for (const t of r.tables) {
      if (typeof t.reviewed !== 'boolean') bad(`${r.id}: таблиця без позначки reviewed`);
      if (t.rows.some((row) => row.length !== t.head.length)) bad(`${r.id}: нерівні рядки таблиці`);
    }
  }
  for (const u of p.units) {
    const kinds = (p.exercises ?? []).filter((x) => x.unit === u.id).map((x) => x.type);
    for (const k of TYPES) if (!kinds.includes(k)) bad(`${u.id}: немає вправи ${k}`);
    if (kinds.length < 8) bad(`${u.id}: вправ менше восьми`);
  }
  const translated = (id, uk, tr) => { if (tr?.length !== uk?.length || tr.some((x) => !x || /[а-яіїєґ]/i.test(x))) bad(`${id}: неправильні варіанти без турецького тексту`); };
  for (const x of p.exercises ?? []) {
    own(x.id);
    if (x.type === 'order' && (p.phrases[x.phrase]?.tr.split(/\s+/).length ?? 0) < 3) bad(`${x.id}: закоротке речення для order`);
    if (x.type === 'choice' && !x.q) bad(`${x.id}: немає запитання`);
    // Українські варіанти без турецького тексту в запитанні: відповідь можна знати лише з історії.
    if (x.type === 'choice' && x.optionsLang === 'uk' && !x.context && !/«[^»]*[a-zçğıöşü]{2}[^»]*»/i.test(x.q)) bad(`${x.id}: запитання за сюжетом потребує "context": true`);
    if (!TYPES.includes(x.type)) bad(`${x.id}: невідомий тип ${x.type}`);
    if (!units.has(x.unit)) bad(`${x.id}: немає частини ${x.unit}`);
    if (x.rule && !rules.has(x.rule)) bad(`${x.id}: немає правила ${x.rule}`);
    if (x.type !== 'choice' || x.phrase) phrase(x.phrase, x.id);
    if (x.type === 'listen') translated(x.id, x.options, x.optionsTr);
    if (['choice', 'gap', 'listen'].includes(x.type)) {
      if (!(x.options?.length >= 2)) bad(`${x.id}: замало варіантів`);
      const p0 = p.phrases[x.phrase];
      const list = [...x.options, ...(x.type === 'listen' ? [p0?.uk] : x.type === 'gap' ? [p0?.gap?.match(/\{([^:}]*)/)?.[1]] : [])];
      if (list.includes(undefined) || new Set(list).size !== list.length) bad(`${x.id}: варіанти повторюються або немає gap`);
    }
  }
  for (const d of p.dialogues ?? []) {
    own(d.id);
    if (!units.has(d.unit)) bad(`${d.id}: немає частини ${d.unit}`);
    const seen = new Set();
    const walk = (n) => {
      if (n == null || seen.has(n)) return;
      seen.add(n);
      const node = d.nodes[n];
      if (!node) return bad(`${d.id}: немає вузла ${n}`);
      if (node.distractors) translated(`${d.id}/${n}`, node.distractors, node.distractorsTr);
      const list = node.who === 'me' ? node.options : node.variants;
      if (!list?.length) return bad(`${d.id}/${n}: порожній вузол`);
      if (node.who === 'them' && list.length < 2) bad(`${d.id}/${n}: співрозмовнику треба щонайменше 2 відповіді`);
      list.forEach((o) => { phrase(o.phrase, `${d.id}/${n}`); walk(o.next); });
    };
    walk(d.start);
    for (const n of Object.keys(d.nodes)) if (!seen.has(n)) bad(`${d.id}: до вузла ${n} не можна дійти`);
  }
  for (const s of p.stories ?? []) {
    own(s.id);
    if (!s.title || !s.scene || !LEVELS.includes(s.level)) bad(`${s.id}: потрібні назва, опис і рівень`);
    if (!s.after?.length || s.after.some((u) => !units.has(u))) bad(`${s.id}: немає частини, після якої відкривається історія`);
    s.text.flat().forEach((x) => phrase(x, s.id));
    if (s.text.flat().length < 8) bad(`${s.id}: закоротка історія`);
    if (!(s.questions?.length >= 3)) bad(`${s.id}: треба щонайменше 3 запитання`);
    for (const q of s.questions ?? []) if (!q.q || new Set(q.options).size < 3) bad(`${s.id}: у запитанні замало варіантів`);
  }
  (p.phrasebook ?? []).forEach((x) => phrase(x, 'phrasebook'));
}

// Посилання «з чим плутають» можуть вести в інший розділ.
const files = [...index.blocks, ...index.topics].filter((e) => e.file).map((e) => [e.id, read(e.file)]);
const allRules = new Set(files.flatMap(([id, p]) => (p.rules ?? []).map((x) => `${id}/${x.id}`)));
for (const [id, p] of files) for (const x of p.rules ?? []) for (const c of x.confused ?? []) if (c.rule && !allRules.has(c.rule)) errors.push(`${id}/${x.id}: немає сторінки ${c.rule}`);

const daily = read('daily.json').phrases;
for (const [id, x] of Object.entries(daily)) {
  const bad = (m) => errors.push(`фраза дня ${id}: ${m}`);
  if (!x.tr || !x.uk || !x.note) bad('потрібні текст, переклад і пояснення');
  if (!['slang', 'saying', 'rhyme', 'meme', 'sentence'].includes(x.kind)) bad(`невідомий вид ${x.kind}`);
  if (!LEVELS.includes(x.level)) bad('невідомий рівень');
  if (typeof x.reviewed !== 'boolean') bad('немає позначки reviewed');
}

const { questions } = read('leveltest.json');
const qids = new Set();
for (const q of questions) {
  const bad = (m) => errors.push(`тест ${q.id}: ${m}`);
  if (qids.has(q.id)) bad('повторений id');
  qids.add(q.id);
  if (!index.blocks.some((b) => b.id === q.block)) bad('невідомий блок');
  if (new Set(q.options).size < 3) bad('варіантів менше трьох');
  if ((q.skill === 'listening') !== !!q.say) bad('слухання без тексту для озвучення');
}
for (const b of index.blocks) for (const s of ['grammar', 'words', 'listening']) if (!questions.some((q) => q.block === b.id && q.skill === s)) errors.push(`тест: немає запитання ${b.id} ${s}`);

if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('вміст у порядку');
