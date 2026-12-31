import { entry } from './content.js';
import { levelIndex } from './profiles.js';
import { playable, SECONDS, TALK } from './exercises.js';

// Тему опановано, коли пройдено всі частини, розмови й історії свого рівня
// і щонайменше 80% вправ востаннє виконано правильно.
export const ENOUGH = 0.8;
export const STORY_SECONDS = 150;
export const DIALOGUE_SECONDS = 120;

// Матеріал до рівня профілю. Якщо в розділі все складніше, рахуємо весь розділ.
export function goals(pack, progress, level, base = entry(pack.id)?.level) {
  const lv = (x) => levelIndex(x.level ?? base ?? 'A1');
  let units = pack.units.filter((u) => lv(u) <= levelIndex(level));
  if (!units.length) units = pack.units;
  const ids = new Set(units.map((u) => u.id));
  const ex = pack.exercises.filter((x) => ids.has(x.unit) && playable(x));
  const talks = pack.dialogues.filter((d) => ids.has(d.unit));
  const stories = pack.stories.filter((s) => s.after.every((u) => ids.has(u)));
  const part = (list, ok, need = list.length) => ({ done: Math.min(need, list.filter(ok).length), need });
  const out = {
    units: part(units, (u) => progress.unit[u.ref]),
    exercises: part(ex, (x) => progress.ex[x.ref]?.ok, Math.ceil(ex.length * ENOUGH)),
    dialogues: part(talks, (d) => progress.dlg[d.ref]?.at),
    stories: part(stories, (s) => progress.story[s.ref]),
  };
  out.mastered = Object.values(out).every((g) => g.done >= g.need);
  out.lessons = out.mastered ? 0 : lessonsLeft(out, ex);
  return out;
}

// Скільки приблизно уроків на 20 хвилин лишилося, якщо вчити лише цей розділ.
function lessonsLeft(g, ex) {
  const left = (k) => g[k].need - g[k].done;
  const mean = (list) => list.reduce((n, x) => n + SECONDS[x.type], 0) / Math.max(1, ex.length);
  const quiet = left('exercises') * mean(ex.filter((x) => !TALK.includes(x.type)));
  const talk = left('exercises') * mean(ex.filter((x) => TALK.includes(x.type))) + left('dialogues') * DIALOGUE_SECONDS + left('stories') * STORY_SECONDS;
  return Math.max(1, left('units'), Math.ceil(quiet / 420), Math.ceil(talk / 240));
}

export const isOpen = (story, progress) => story.after.every((u) => progress.unit[`${story.pack}/${u}`]);
