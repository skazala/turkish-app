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
  // Нижнє меню: чай, розмова, книжка, картки, налаштування
  tea: 'M7.300 2.800h9.400c0 3.400-1.900 4.200-1.900 6.400 0 2.300 2.300 3.400 2.300 6.200 0 2.600-2 4.200-5.100 4.200s-5.100-1.600-5.100-4.200c0-2.800 2.300-3.900 2.300-6.200 0-2.200-1.900-3-1.900-6.400zM8.500 7h7M4 21.500h16',
  talk: 'M4.500 3.500h9a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H9l-3.500 3v-3h-1a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2zM18.500 8.500h1a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-1v3l-3.500-3h-3.500a2 2 0 0 1-2-1.800',
  book: 'M12 6.500C10 5 6.800 4.300 2.800 4.300v13.500c4 0 7.200.7 9.200 2.200 2-1.500 5.200-2.200 9.200-2.200V4.300c-4 0-7.200.7-9.200 2.200zM12 6.500V20',
  cards: 'M10 7.500h8.500a2 2 0 0 1 2 2v9.500a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V9.500a2 2 0 0 1 2-2zM11.500 12h5.500M11.500 16h3.500M4.900 17 3.300 6.600a2 2 0 0 1 1.700-2.300l8.200-1.200a2 2 0 0 1 2.200 1.400',
  tune: 'M3.500 7.500h9M18 7.500h2.500M3.500 16.500H6M11.500 16.500h9M15.250 4.750a2.750 2.750 0 1 1 0 5.500 2.750 2.750 0 0 1 0-5.500zM8.750 13.750a2.750 2.750 0 1 1 0 5.500 2.750 2.750 0 0 1 0-5.500z',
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
