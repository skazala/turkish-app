// Перевіряє файли вмісту: npm run check
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { plain } from '../js/text.js';

const root = join(import.meta.dirname, '../content');
const read = (f) => JSON.parse(readFileSync(join(root, f), 'utf8'));
const errors = [];
const TYPES = ['choice', 'gap', 'order', 'listen', 'type', 'say'];
const LEVELS = ['A1', 'A2', 'B1', 'B2'];

const index = read('index.json');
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
    if (typeof x.reviewed !== 'boolean') bad(`${id}: немає позначки reviewed`);
    for (const k of ['mark', 'gap']) if (x[k] && plain(x[k]) !== x.tr) bad(`${id}: ${k} не збігається з текстом`);
    if (x.gap && (x.gap.match(/\{/g) ?? []).length !== 1) bad(`${id}: у gap має бути один пропуск`);
    if (x.level && !LEVELS.includes(x.level)) bad(`${id}: невідомий рівень`);
    if (x.level && !x.note) bad(`${id}: складніша фраза без пояснення note`);
  }
  for (const [id, w] of Object.entries(p.words)) phrase(w.phrase, id);
  const units = new Set(p.units.map((u) => u.id));
  const rules = new Set((p.rules ?? []).map((r) => r.id));
  for (const u of p.units) {
    own(u.id);
    u.lines.forEach((l) => phrase(l.phrase, u.id));
    (u.notice ?? []).forEach((x) => phrase(x, u.id));
    (u.words ?? []).forEach((w) => { if (!p.words[w]) bad(`${u.id}: немає слова ${w}`); });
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
  for (const x of p.exercises ?? []) {
    own(x.id);
    if (!TYPES.includes(x.type)) bad(`${x.id}: невідомий тип ${x.type}`);
    if (!units.has(x.unit)) bad(`${x.id}: немає частини ${x.unit}`);
    if (x.rule && !rules.has(x.rule)) bad(`${x.id}: немає правила ${x.rule}`);
    if (x.type !== 'choice' || x.phrase) phrase(x.phrase, x.id);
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
      const list = node.who === 'me' ? node.options : node.variants;
      if (!list?.length) return bad(`${d.id}/${n}: порожній вузол`);
      if (node.who === 'them' && list.length < 2) bad(`${d.id}/${n}: співрозмовнику треба щонайменше 2 відповіді`);
      list.forEach((o) => { phrase(o.phrase, `${d.id}/${n}`); walk(o.next); });
    };
    walk(d.start);
    for (const n of Object.keys(d.nodes)) if (!seen.has(n)) bad(`${d.id}: до вузла ${n} не можна дійти`);
  }
  (p.phrasebook ?? []).forEach((x) => phrase(x, 'phrasebook'));
}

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
