// Розмітка суфіксів: "ev{im:1}{de:2}" — частини в дужках фарбуються кольором 1, 2, 3...
export function parseMarkup(s) {
  const out = [];
  const re = /\{([^{}:]*)(?::(\d))?\}/g;
  let last = 0;
  for (let m; (m = re.exec(s)); last = re.lastIndex) {
    if (m.index > last) out.push({ text: s.slice(last, m.index), c: 0 });
    out.push({ text: m[1], c: Number(m[2] ?? 1) });
  }
  if (last < s.length) out.push({ text: s.slice(last), c: 0 });
  return out;
}

export const plain = (s) => parseMarkup(s).map((p) => p.text).join('');

// Нерозривний дефіс, щоб назва суфікса не ламалася між рядками.
export const nb = (s) => s.replace(/(^|[\s«(])-(?=[(\p{L}])/gu, '$1\u2011');

export const lowerTr = (s) => s.toLocaleLowerCase('tr');

export const normalize = (s) => lowerTr(s.normalize('NFC'))
  .replace(/[’‘`´']/g, '').replace(/[.,!?…:;«»"“”()–—-]/g, ' ').replace(/\s+/g, ' ').trim();

const FOLD = { ı: 'i', ğ: 'g', ü: 'u', ş: 's', ö: 'o', ç: 'c', â: 'a', î: 'i', û: 'u' };
export const fold = (s) => normalize(s).replace(/[ığüşöçâîû]/g, (c) => FOLD[c]);

// 'exact' | 'letters' (різниця лише в ı/i, ş/s тощо) | 'wrong'
export function compareAnswer(answer, accepted) {
  const list = [].concat(accepted);
  if (list.some((a) => normalize(a) === normalize(answer))) return 'exact';
  if (list.some((a) => fold(a) === fold(answer))) return 'letters';
  return 'wrong';
}

// "-(y)Abil" -> ebil, abil, yebil, yabil. Великі літери міняються за гармонією.
const ALTS = { A: ['a', 'e'], I: ['ı', 'i', 'u', 'ü'], D: ['d', 't'], C: ['c', 'ç'], K: ['k', 'ğ'] };
export function expandSuffix(suffix) {
  let forms = [''];
  const tokens = suffix.replace(/^[-–]/, '').match(/\([^)]*\)|./gu) ?? [];
  for (const t of tokens) {
    let alts;
    if (t.startsWith('(')) alts = ['', ...expandSuffix(t.slice(1, -1).replace('/', ''))];
    else alts = ALTS[t] ?? [t];
    forms = forms.flatMap((f) => alts.map((a) => f + a));
  }
  return [...new Set(forms)];
}

// Бал збігу сторінки довідника із запитом, 0 — не підходить.
export function matchRule(rule, query) {
  const raw = query.trim();
  if (!raw) return 1;
  const isSuffix = /^[-–]/.test(raw);
  const q = fold(raw);
  if (!q) return 1;
  let best = 0;
  for (const s of rule.suffixes ?? []) {
    for (const form of expandSuffix(s)) {
      const f = fold(form);
      if (!f) continue;
      if (f === q) best = Math.max(best, 5);
      else if (f.startsWith(q)) best = Math.max(best, 3);
      else if (isSuffix && q.startsWith(f) && f.length > 1) best = Math.max(best, 2);
    }
  }
  if (!isSuffix) {
    const hay = [rule.title, ...(rule.keywords ?? [])].map(fold);
    if (hay.some((x) => x.startsWith(q))) best = Math.max(best, 4);
    else if (hay.some((x) => x.includes(q))) best = Math.max(best, 2);
  }
  return best;
}

export function plural(n, one, few, many) {
  const a = n % 10, b = n % 100;
  if (a === 1 && b !== 11) return one;
  if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few;
  return many;
}
