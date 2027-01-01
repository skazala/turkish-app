import { t } from './i18n.js';
import { h, btn, replace, follow } from './ui.js';
import { lookup } from './content.js';
import { colored, phraseRow, playItem, unreviewed } from './parts.js';
import { options } from './exercises.js';
import * as audio from './audio.js';

// Історія суцільним текстом. Дотик до речення читає його й показує переклад, далі запитання на розуміння.
// saved: номер запитання, на якому зупинилися (null — ще читаємо).
export function renderStory(x, { saved, onSave, done }) {
  const P = (id) => lookup(`${x.pack}/${id}`);
  const items = x.text.flat().map(P);
  const root = h('section.story', { 'data-ref': x.ref });
  let run = 0;
  const halt = () => { run++; audio.stop(); mark(null); };
  const mark = (el) => { for (const s of root.querySelectorAll('.sent')) s.classList.toggle('on', s === el); };

  function read() {
    const opened = h('div', { 'aria-live': 'polite' });
    const pick = (p, el) => {
      halt();
      mark(el);
      playItem(p);
      replace(opened, phraseRow(p));
      el.closest('p').after(opened);
      follow(opened);
    };
    const sents = new Map();
    const paragraphs = x.text.map((ids) => h('p', { lang: 'tr' }, ids.map((id) => {
      const p = P(id);
      const el = h('span.sent', { role: 'button', tabindex: '0', onclick: () => pick(p, el), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(p, el); } } }, colored(p.mark ?? p.tr));
      sents.set(p, el);
      return [el, ' '];
    })));
    const all = (slow) => async () => {
      halt();
      const my = run;
      for (const p of items) {
        if (my !== run) return;
        mark(sents.get(p));
        if ((await playItem(p, { slow })) !== 'ok') break;
      }
      if (my === run) mark(null);
    };
    replace(root, h('p.task', t('Прочитай або послухай історію')), h('h2', x.title),
      h('p.note', t('Торкнися речення, щоб почути його й побачити переклад.')),
      h('div.listen', btn('primary', t('Слухати все'), all(false)), btn('quiet', t('Повільно'), all(true))),
      h('div.story-text', paragraphs),
      items.some((p) => p.reviewed === false) && unreviewed(),
      h('div.lesson-foot', btn('primary', t('До запитань'), () => { halt(); ask(0); })));
  }

  function ask(i) {
    onSave?.(i);
    window.scrollTo(0, 0);
    const q = x.questions[i];
    const foot = h('div.stack');
    replace(root, h('p.task', t('Про що історія? Запитання {a} з {b}', { a: i + 1, b: x.questions.length })), h('p.do', q.q),
      options(q.options, (ok) => {
        const last = i === x.questions.length - 1;
        replace(foot, h('p', { role: 'status' }, ok ? t('Правильно!') : t('Ні, правильний варіант зелений.')),
          last && h('p.how', t('Тепер спробуй переказати історію двома-трьома реченнями вголос.')),
          btn('primary', last ? t('Готово') : t('Далі'), () => (last ? done() : ask(i + 1))));
        follow(foot);
      }, { lang: 'uk' }),
      foot, btn('link', t('Повернутися до тексту'), () => { onSave?.(null); read(); }));
  }

  if (saved == null) read(); else ask(saved);
  return root;
}
