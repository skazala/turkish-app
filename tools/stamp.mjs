// Записує в sw.js перелік файлів коду та їхню версію, а в content/index.json — версії
// файлів вмісту. Запускай після будь-яких змін: npm run stamp. З --check лише перевіряє.
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';

const root = join(import.meta.dirname, '..');
const check = process.argv.includes('--check');
const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 10);
const walk = (d) => readdirSync(join(root, d)).sort().flatMap((f) => (statSync(join(root, d, f)).isDirectory() ? walk(`${d}/${f}`) : [`${d}/${f}`]));

let stale = false;
function update(file, next) {
  const path = join(root, file);
  if (readFileSync(path, 'utf8') === next) return;
  stale = true;
  if (!check) { writeFileSync(path, next); console.log('оновлено', relative(root, path)); }
}

const shell = ['index.html', 'manifest.webmanifest', ...['css', 'icons', 'js', 'vendor'].flatMap(walk).filter((f) => /\.(css|m?js|png|svg)$/.test(f))];
const sw = readFileSync(join(root, 'sw.js'), 'utf8');
const body = sw.replace(/\/\* stamp \*\/[\s\S]*\/\* \/stamp \*\//, '');
const version = hash(body + shell.map((f) => f + hash(readFileSync(join(root, f)))).join('\n'));
update('sw.js', sw.replace(/\/\* stamp \*\/[\s\S]*\/\* \/stamp \*\//, () =>
  `/* stamp */\nconst VERSION = '${version}';\nconst SHELL = ${JSON.stringify(shell, null, 2).replaceAll('"', "'")};\n/* /stamp */`));

const index = JSON.parse(readFileSync(join(root, 'content/index.json'), 'utf8'));
for (const e of [index.leveltest, index.daily, ...index.blocks, ...index.topics]) if (e.file) e.rev = hash(readFileSync(join(root, 'content', e.file)));
update('content/index.json', JSON.stringify(index, null, 2) + '\n');

if (check && stale) { console.error('Версії застаріли. Запусти: npm run stamp'); process.exit(1); }
console.log(check ? 'версії актуальні' : `версія ${version}`);
