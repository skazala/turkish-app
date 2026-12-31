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
  // Нижнє меню: котик, розмова, книжка, картки, налаштування
  cat: 'M5 3.800l4 3a11 11 0 0 1 6 0l4-3v9.200a7 7 0 0 1-14 0zM9.300 11.600v.8M14.700 11.600v.8M11.200 14.800h1.600l-.8.9zM1.800 12.400l3 .5M2 16.200l3.200-.8M22.200 12.400l-3 .5M22 16.200l-3.200-.8',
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

// Анталія над смугою кахлів: гори, пальма, Рифлений мінарет і коти.
const SKYLINE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 88">
<circle class="sun" cx="164" cy="24" r="9"/>
<path class="far" d="M0 88V50l20-11 16 6 28-25 17 13 21-20 19 17 17-5 28 20 22-9 24 15 26-10 28 13 28-10 26 9v35z"/>
<path class="near" d="M0 88V66l30-11 28 9 34-18 32 16 36-8 40 14 44-8 40 10 36-8v26z"/>
<path d="M223 88V70l3-4h14l3 4v18zM227 66V36h12v30zM224 36v-3l2-2h14l2 2v3zM229 31V21h8v10zM228 21l5-14 5 14zM246 88V77h30v11zM248 77a13 12 0 0 1 26 0zM260.300 60h1.400v6h-1.400z"/>
<path class="flute" d="M230 38v26M233 38v26M236 38v26"/>
<path d="M43 88c4-14 5-27 4-41l4-1c2 15 1 29-2 42z"/>
<path d="M49 47C43 37 33 36 25 43c9-3 16-1 24 4zM49 47C38 43 28 49 25 60c6-8 14-12 24-13zM49 47C46 36 38 30 28 30c10 3 16 8 21 17zM49 47C55 37 65 36 73 43c-9-3-16-1-24 4zM49 47c11-4 21 2 24 13-6-8-14-12-24-13zM49 47c2-11 10-17 20-17-10 3-15 8-20 17zM49 47c-6 5-9 11-8 19 1-8 4-13 8-19zM49 47c6 5 9 11 8 19-1-8-4-13-8-19z"/>
<g transform="translate(104 88)"><path d="M-8 0C-9-8-6-13-4.500-15-6.500-17-6.500-21-5.500-25.500L-2.500-22.500h5L5.500-25.500C6.500-21 6.500-17 4.500-15 6-13 9-8 8 0z"/><path class="tail" d="M6-1.300C14-1 16-6 12.500-10"/></g>
<g transform="translate(186 88)"><path d="M-12 0v-9c0-3.500 2-5.500 5-5.500H4c2 0 3-1 3.500-3v-5.500l2.800 2.200h2.900l2.800-2.200v6.500c0 3-2 4.500-4.500 5V0H8.700v-6.500H-8.500V0z"/><path class="tail" d="M-10.500-11.500C-16-13-17-19-13.500-23"/></g>
<path d="M291 88c2-9 2.500-17 2-26l2.500-.500c1 9 .5 18-1 26.500zM294 62c-4-6-10-7-15-2.500 6-1.500 10-.5 15 2.500zM294 62c-7-2.500-13 1-15 8 4-5 9-7.500 15-8zM294 62c4-6 10-7 15-2.500-6-1.500-10-.5-15 2.500zM294 62c7-2.500 13 1 15 8-4-5-9-7.500-15-8zM294 62c-2-6.500-6-10-12-10.500 6 2 9 5 12 10.500zM294 62c2-6.500 6-10 12-10.500-6 2-9 5-12 10.500z"/>
</svg>`;
export function frieze() {
  const svg = document.importNode(new DOMParser().parseFromString(SKYLINE, 'image/svg+xml').documentElement, true);
  return h('div.frieze', { 'aria-hidden': 'true' }, svg, h('div.tile-band'));
}
