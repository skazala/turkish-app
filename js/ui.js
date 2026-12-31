// h('button.primary', { onclick }, 'Текст') — увесь текст іде як текст, не як HTML.
export function h(spec, props, ...children) {
  const [tag, ...classes] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (props && (props instanceof Node || typeof props !== 'object' || Array.isArray(props))) { children.unshift(props); props = null; }
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className += ` ${v}`;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  return add(el, children);
}

// Порожні частини (null, undefined, false) пропускаємо: сам браузер надрукував би їх словом.
const real = (kids) => kids.flat(Infinity).filter((c) => c != null && c !== false);
export const add = (el, ...kids) => { el.append(...real(kids)); return el; };
export const replace = (el, ...kids) => { el.replaceChildren(...real(kids)); return el; };

const PATHS = {
  play: 'M11 5 6 9H3v6h3l5 4zM15 9a4 4 0 0 1 0 6M17.5 6.5a8 8 0 0 1 0 11',
  slow: 'M4 15a7 7 0 0 1 14 0zM18 13c2.500-1 3.500.5 3 2h-3M7 15v3M14 15v3M8 12l3-2 3 2',
  add: 'M12 5v14M5 12h14',
  check: 'M5 12.500 10 17 19 7',
  close: 'M6 6l12 12M18 6 6 18',
  back: 'M15 5l-7 7 7 7',
  show: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  topics: 'M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z',
  book: 'M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10',
  cards: 'M7 7h13v12H7zM4 16V4h13',
  more: 'M4 7h16M4 12h16M4 17h16',
  next: 'M9 5l7 7-7 7',
};
export function icon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', PATHS[name]);
  svg.append(p);
  return svg;
}

export const iconButton = (name, label, onclick, props = {}) => h('button.icon-btn', { type: 'button', 'aria-label': label, title: label, onclick, ...props }, icon(name));
export const btn = (cls, text, onclick, props = {}) => h(`button.btn${cls ? '.' + cls : ''}`, { type: 'button', onclick, ...props }, text);
export const tr = (text, cls = '') => h('span', { lang: 'tr', class: `tr ${cls}` }, text);

let toastTimer;
export function toast(text) {
  document.querySelector('.toast')?.remove();
  const el = h('div.toast', { role: 'status' }, text);
  document.body.append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 3500);
}

// Питання з кнопками. Повертає значення натиснутої кнопки або null.
export function ask(title, text, buttons) {
  return new Promise((ok) => {
    const finish = (v) => { d.close(); d.remove(); ok(v); };
    const d = h('dialog.ask', h('h2', title), text && h('p', text),
      h('div.stack', buttons.map(([label, value, cls]) => btn(cls ?? 'quiet', label, () => finish(value)))));
    d.addEventListener('cancel', (e) => { e.preventDefault(); finish(null); });
    document.body.append(d);
    d.showModal();
  });
}
