// Збирає невичитані фрази в таблицю для носія мови.
// node tools/unreviewed.mjs a2-1        один розділ
// node tools/unreviewed.mjs leveltest   запитання тесту
// node tools/unreviewed.mjs daily       фрази дня
// node tools/unreviewed.mjs             усе
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { plain } from '../js/text.js';

const root = join(import.meta.dirname, '..');
const read = (f) => JSON.parse(readFileSync(join(root, 'content', f), 'utf8'));
const index = read('index.json');
const want = process.argv[2];
const list = [...index.blocks, ...index.topics, { id: 'leveltest', ...index.leveltest }, { id: 'daily', ...index.daily }].filter((e) => e.file && (!want || e.id === want));
if (!list.length) { console.error(`Немає розділу «${want}»`); process.exit(1); }

const cell = (s) => `"${String(s).replaceAll('"', '""')}"`;
mkdirSync(join(root, 'export'), { recursive: true });
for (const e of list) {
  const p = read(e.file);
  const rows = [];
  for (const [id, x] of [...Object.entries(p.phrases ?? {}), ...Object.entries(p.words ?? {})]) if (!x.reviewed) {
    rows.push([id, x.tr, x.uk]);
    if (x.ex) rows.push([`${id} приклад`, x.ex.tr, x.ex.uk]);
  }
  for (const r of p.rules ?? []) r.tables.forEach((t, i) => { if (!t.reviewed) t.rows.forEach((row) => rows.push([`${r.id} таблиця ${i + 1}`, row.map(plain).join(' / '), `${r.title}: ${t.caption}`])); });
  const wrong = (id, uk = [], tr = []) => uk.forEach((x, i) => rows.push([`${id} варіант ${i + 1}`, tr[i], x]));
  for (const x of p.exercises ?? []) if (x.type === 'listen') wrong(x.id, x.options, x.optionsTr);
  for (const d of p.dialogues ?? []) for (const [k, n] of Object.entries(d.nodes)) wrong(`${d.id}/${k}`, n.distractors, n.distractorsTr);
  for (const q of p.questions ?? []) {
    if (q.reviewed) continue;
    const trOptions = q.optionsLang !== 'uk';
    const text = q.say ?? (q.tr?.includes('___') ? q.tr.replace('___', q.options[0]) : q.tr ?? q.options[0]);
    rows.push([q.id, text + (trOptions ? `  [неправильні: ${q.options.slice(1).join(' | ')}]` : ''), trOptions ? q.q : q.options[0]]);
  }
  const csv = [['id', 'Турецькою', 'Українською', 'Правильно? (так / ні)', 'Як краще'], ...rows.map((r) => [...r, '', ''])].map((r) => r.map(cell).join(',')).join('\r\n');
  const file = join(root, 'export', `${e.id}.csv`);
  writeFileSync(file, '\ufeff' + csv);
  console.log(`${file}: ${rows.length}`);
}
