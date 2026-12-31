import en from './en.js';

// Мова кнопок і підказок. Ключ — сам український напис, переклад лежить в en.js.
// Навчальний вміст (переклади фраз, правила) сюди не входить.
// Вибір лежить у localStorage, бо потрібен до відкриття бази.
const read = () => { try { return document && localStorage.getItem('lang'); } catch { return null; } };
export const lang = read() === 'en' ? 'en' : 'uk';
export const locale = lang === 'en' ? 'en-GB' : 'uk-UA';

export function t(text, vars) {
  const s = lang === 'en' ? en[text] ?? text : text;
  return vars ? s.replace(/\{(\w+)\}/g, (_, k) => vars[k]) : s;
}

export function plural(n, one, few, many) {
  const a = n % 10, b = n % 100;
  if (a === 1 && b !== 11) return one;
  if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few;
  return many;
}
// 5, 'картка', 'картки', 'карток' -> «5 карток». Усі три форми мають бути в en.js.
export const count = (n, one, few, many) => `${n} ${lang === 'en' ? t(n === 1 ? one : many) : plural(n, one, few, many)}`;

// Написи читаються під час запуску, тому після зміни мови сторінка відкривається знову.
export function setLang(l) {
  try { localStorage.setItem('lang', l); } catch { /* приватний режим */ }
  location.reload();
}
