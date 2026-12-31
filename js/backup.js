import * as db from './db.js';
import { STORES, makeBackup, parseBackup } from './format.js';

export async function exportAll() {
  const stores = {};
  for (const s of STORES) stores[s] = await db.all(s);
  return makeBackup(stores);
}

// На iPhone файл віддаємо через системне «Поділитися», бо звичайне завантаження
// в додатку з головного екрана працює не всюди.
export async function saveToFile() {
  const data = await exportAll();
  const name = `turkish-app-${data.savedAt.slice(0, 10)}.json`;
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if (e.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'downloaded';
}

export async function readFile(file) {
  const data = parseBackup(await file.text());
  const existing = new Set((await db.all('profiles')).map((p) => p.id));
  return {
    data,
    replaced: data.profiles.filter((p) => existing.has(p.id)),
    added: data.profiles.filter((p) => !existing.has(p.id)),
  };
}

// Профілі з файлу замінюють такі самі на пристрої. Інших профілів відновлення не чіпає.
export async function restore({ data }) {
  const del = { cards: [], progress: [], sessions: [], reviews: [] };
  for (const p of data.profiles) {
    for (const s of Object.keys(del)) del[s].push(...(await db.byProfile(s, p.id)).map((r) => r.id));
  }
  const put = { profiles: data.profiles };
  for (const s of Object.keys(del)) put[s] = data[s];
  await db.write({ del, put });
}
