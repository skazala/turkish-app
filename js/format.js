import { t } from './i18n.js';
// Формат збережених даних. Той самий номер мають база на пристрої та файл копії.
//
// Щоб змінити формат: збільш FORMAT_VERSION і додай в UPGRADES функцію під новим
// номером. Вона отримує { сховище: [записи] } і повертає те саме в новому вигляді.
// Старі функції не видаляй: ними читаються давні бази й давні файли.
export const FORMAT_VERSION = 1;

export const STORES = ['meta', 'profiles', 'cards', 'progress', 'sessions', 'reviews'];

const UPGRADES = {};

export function upgradeStores(stores, from, to = FORMAT_VERSION, upgrades = UPGRADES) {
  let data = stores;
  for (let v = from + 1; v <= to; v++) {
    if (upgrades[v]) data = upgrades[v](data);
  }
  return data;
}

export class BackupError extends Error {}

export function makeBackup(stores, now = Date.now()) {
  return { app: 'turkish-app', format: FORMAT_VERSION, savedAt: new Date(now).toISOString(), stores };
}

const isId = (x) => typeof x === 'string' && x.length > 0 && x.length < 300;

// Перевіряє файл копії й повертає записи в поточному форматі.
export function parseBackup(text, { to = FORMAT_VERSION, upgrades = UPGRADES } = {}) {
  let raw;
  try { raw = JSON.parse(text); } catch { throw new BackupError(t('Це не файл копії: його не вдалося прочитати.')); }
  if (raw?.app !== 'turkish-app' || !Number.isInteger(raw.format) || raw.format < 1 || typeof raw.stores !== 'object' || !raw.stores) {
    throw new BackupError(t('Це не файл копії цього додатка.'));
  }
  if (raw.format > to) throw new BackupError(t('Копію зроблено новішою версією додатка. Спершу онови додаток.'));
  const stores = {};
  for (const name of STORES) {
    const rows = raw.stores[name] ?? [];
    if (!Array.isArray(rows)) throw new BackupError(t('Файл копії пошкоджено.'));
    stores[name] = rows;
  }
  const data = upgradeStores(stores, raw.format, to, upgrades);
  const ids = new Set();
  for (const p of data.profiles) {
    if (!isId(p?.id) || typeof p.name !== 'string') throw new BackupError(t('Файл копії пошкоджено: профіль без імені.'));
    ids.add(p.id);
  }
  if (!ids.size) throw new BackupError(t('У файлі немає жодного профілю.'));
  for (const name of ['cards', 'progress', 'sessions', 'reviews']) {
    for (const r of data[name]) {
      if (!isId(r?.id) || !ids.has(r.profileId)) throw new BackupError(t('Файл копії пошкоджено: є записи без профілю.'));
    }
  }
  for (const c of data.cards) {
    if (!Number.isFinite(c.due) || !c.fsrs || !c.snap) throw new BackupError(t('Файл копії пошкоджено: картка без розкладу.'));
  }
  return data;
}
