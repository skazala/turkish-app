// Тест рівня. Для кожної навички шукаємо межу: скільки блоків програми вже знайомі.
// Тримаємо розподіл імовірностей для цієї межі й питаємо там, де відповідь скаже найбільше.
export const MIN_QUESTIONS = 20;
export const MAX_QUESTIONS = 30;
const GUESS = 0.15; // є кнопка «Не знаю», тому вгадують рідше
const SLIP = 0.05;
const SHARE = 0.35; // відповідь з граматики трохи говорить і про слова

const pCorrect = (block, edge) => GUESS + (1 - SLIP - GUESS) / (1 + Math.exp(-(edge - block - 0.5) * 1.8));
const normal = (d) => { const s = d.reduce((a, b) => a + b, 0); return d.map((x) => x / s); };
const mean = (d) => d.reduce((a, p, i) => a + p * i, 0);
const spread = (d) => { const m = mean(d); return Math.sqrt(d.reduce((a, p, i) => a + p * (i - m) ** 2, 0)); };

export function startTest(blocks, skills) {
  const start = blocks.findIndex((b) => b.level === 'A2'); // межа А1 і А2
  const prior = normal(Array.from({ length: blocks.length + 1 }, (_, i) => Math.exp(-((i - start) ** 2) / (2 * 4.5 ** 2))));
  return {
    blocks: blocks.map((b) => ({ id: b.id, level: b.level })),
    skills,
    dist: Object.fromEntries(skills.map((s) => [s, prior])),
    asked: [], // {id, block, skill, ok}
  };
}

export function nextQuestion(test, bank, rng = Math.random) {
  if (isDone(test)) return null;
  const used = new Set(test.asked.map((a) => a.id));
  const pos = new Map(test.blocks.map((b, i) => [b.id, i]));
  const free = bank.filter((q) => !used.has(q.id) && test.skills.includes(q.skill) && pos.has(q.block));
  if (!free.length) return null;
  const count = (s) => test.asked.filter((a) => a.skill === s).length;
  const skills = test.skills.filter((s) => free.some((q) => q.skill === s))
    .sort((a, b) => count(a) - count(b) || spread(test.dist[b]) - spread(test.dist[a]));
  const skill = skills[0];
  const d = test.dist[skill];
  const value = (q) => {
    const i = pos.get(q.block);
    const p = d.reduce((a, w, edge) => a + w * pCorrect(i, edge), 0);
    const already = test.asked.filter((a) => a.block === q.block && a.skill === skill).length;
    return Math.abs(p - 0.55) + already * 0.08 + rng() * 0.02;
  };
  return free.filter((q) => q.skill === skill).map((q) => [q, value(q)]).sort((a, b) => a[1] - b[1])[0][0];
}

export function answer(test, q, ok) {
  const i = test.blocks.findIndex((b) => b.id === q.block);
  const dist = {};
  for (const s of test.skills) {
    const power = s === q.skill ? 1 : SHARE;
    dist[s] = normal(test.dist[s].map((w, edge) => {
      const p = pCorrect(i, edge);
      return w * (ok ? p : 1 - p) ** power;
    }));
  }
  return { ...test, dist, asked: [...test.asked, { id: q.id, block: q.block, skill: q.skill, ok }] };
}

export function isDone(test) {
  const n = test.asked.length;
  if (n >= MAX_QUESTIONS) return true;
  return n >= MIN_QUESTIONS && test.skills.every((s) => spread(test.dist[s]) < 1.3);
}

// Карта блоків: { blockId: { grammar, words, listening } }, значення known | partial | new | unchecked.
export function result(test, allSkills = ['grammar', 'words', 'listening']) {
  const map = {};
  test.blocks.forEach((b, i) => {
    map[b.id] = {};
    for (const s of allSkills) {
      if (!test.skills.includes(s)) { map[b.id][s] = 'unchecked'; continue; }
      const above = test.dist[s].slice(i + 1).reduce((a, p) => a + p, 0);
      let status = above >= 0.7 ? 'known' : above <= 0.3 ? 'new' : 'partial';
      const own = test.asked.filter((a) => a.block === b.id && a.skill === s);
      const right = own.filter((a) => a.ok).length;
      // Пряма відповідь на блок важливіша за припущення.
      if (own.length && right === 0 && status === 'known') status = 'partial';
      if (own.length && right === own.length && status === 'new') status = 'partial';
      if (right > 0 && right < own.length) status = 'partial';
      map[b.id][s] = status;
    }
  });
  const main = test.skills.filter((s) => s !== 'listening');
  const edge = main.reduce((a, s) => a + mean(test.dist[s]), 0) / main.length;
  const at = Math.min(test.blocks.length - 1, Math.max(0, Math.round(edge)));
  return { map, startBlock: test.blocks[at].id, level: test.blocks[at].level };
}
