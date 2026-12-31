import { FORMAT_VERSION, STORES, upgradeStores } from './format.js';

const DB_NAME = 'turkish-app';
let dbPromise = null;

const done = (req) => new Promise((ok, fail) => {
  req.onsuccess = () => ok(req.result);
  req.onerror = () => fail(req.error);
});

export class NewerDataError extends Error {}

export function openDb({ name = DB_NAME, version = FORMAT_VERSION, upgrades, onBlocked } = {}) {
  return new Promise((ok, fail) => {
    const req = indexedDB.open(name, version);
    req.onupgradeneeded = async (e) => {
      const db = req.result;
      const tx = req.transaction;
      for (const s of STORES) {
        if (db.objectStoreNames.contains(s)) continue;
        const store = db.createObjectStore(s, { keyPath: 'id' });
        if (s !== 'meta' && s !== 'profiles') store.createIndex('profileId', 'profileId');
      }
      if (e.oldVersion === 0) return;
      // Усе відбувається в одній транзакції: якщо щось піде не так, стара база лишається цілою.
      try {
        const data = {};
        for (const s of STORES) data[s] = await done(tx.objectStore(s).getAll());
        const next = upgradeStores(data, e.oldVersion, version, upgrades);
        for (const s of STORES) {
          const store = tx.objectStore(s);
          store.clear();
          for (const row of next[s]) store.put(row);
        }
      } catch (err) {
        console.error(err);
        tx.abort();
      }
    };
    req.onblocked = () => onBlocked?.();
    req.onsuccess = () => {
      req.result.onversionchange = () => { req.result.close(); dbPromise = null; };
      ok(req.result);
    };
    req.onerror = () => fail(req.error?.name === 'VersionError' ? new NewerDataError() : req.error);
  });
}

const open = () => (dbPromise ??= openDb().catch((e) => { dbPromise = null; throw e; }));

export async function get(store, id) {
  const db = await open();
  return done(db.transaction(store).objectStore(store).get(id));
}

export async function all(store) {
  const db = await open();
  return done(db.transaction(store).objectStore(store).getAll());
}

export async function byProfile(store, profileId) {
  const db = await open();
  return done(db.transaction(store).objectStore(store).index('profileId').getAll(profileId));
}

// Один запис у кілька сховищ разом: { put: {сховище: [записи]}, del: {сховище: [ключі]} }.
export async function write({ put = {}, del = {} }) {
  const names = [...new Set([...Object.keys(put), ...Object.keys(del)])];
  if (!names.length) return;
  const db = await open();
  const tx = db.transaction(names, 'readwrite');
  for (const [s, keys] of Object.entries(del)) for (const k of keys) tx.objectStore(s).delete(k);
  for (const [s, rows] of Object.entries(put)) for (const r of rows) tx.objectStore(s).put(r);
  await new Promise((ok, fail) => {
    tx.oncomplete = ok;
    tx.onerror = () => fail(tx.error);
    tx.onabort = () => fail(tx.error);
  });
}

export const put = (store, row) => write({ put: { [store]: [row] } });
export const del = (store, id) => write({ del: { [store]: [id] } });

export async function deleteProfileData(profileId, { keepProfile = false } = {}) {
  const stores = STORES.filter((s) => s !== 'meta' && s !== 'profiles');
  const dels = {};
  for (const s of stores) dels[s] = (await byProfile(s, profileId)).map((r) => r.id);
  if (!keepProfile) dels.profiles = [profileId];
  await write({ del: dels });
}
