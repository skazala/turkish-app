import { lang } from './i18n.js';
import * as db from './db.js';

export const LEVELS = ['A1', 'A2', 'B1', 'B2'];
export const levelName = (l) => (lang === 'en' ? l : l.replace('A', 'А').replace('B', 'В')); // у написах кирилиця, як у програмі
export const levelIndex = (l) => LEVELS.indexOf(l);

export const newId = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export async function listProfiles() {
  return (await db.all('profiles')).sort((a, b) => a.createdAt - b.createdAt);
}

export async function createProfile({ name, level = 'A1' }) {
  const count = (await db.all('profiles')).length;
  const profile = {
    id: newId(),
    name: name.trim(),
    color: count % 6,
    level,
    topics: [],
    focus: null,
    settings: { weekday: 15, weekend: 30 },
    createdAt: Date.now(),
  };
  await db.write({ put: { profiles: [profile], meta: [{ id: 'activeProfile', value: profile.id }] } });
  return profile;
}

export const saveProfile = (p) => db.put('profiles', p);
export const setActive = (id) => db.put('meta', { id: 'activeProfile', value: id });

export async function getActive() {
  const id = (await db.get('meta', 'activeProfile'))?.value;
  return (id && (await db.get('profiles', id))) || null;
}

export function defaultMinutes(profile, now = new Date()) {
  const weekend = [0, 6].includes(now.getDay());
  return weekend ? profile.settings.weekend : profile.settings.weekday;
}

// --- Прогрес: id запису = профіль|вид|посилання ---
export const progressId = (pid, kind, ref) => `${pid}|${kind}|${ref}`;

export async function loadProgress(pid) {
  const map = { unit: {}, ex: {}, block: {}, dlg: {}, story: {}, mastered: {} };
  for (const r of await db.byProfile('progress', pid)) (map[r.kind] ??= {})[r.ref] = r;
  return map;
}

export const progressRow = (pid, kind, ref, data) => ({ id: progressId(pid, kind, ref), profileId: pid, kind, ref, ...data });

export const SKILLS = ['grammar', 'words', 'listening'];
export const isKnown = (row) => !!row && SKILLS.every((s) => row[s] === 'known' || row[s] === 'unchecked') && SKILLS.some((s) => row[s] === 'known');
