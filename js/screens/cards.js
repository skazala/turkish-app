import { h, btn, replace, tr, toast, ask, iconButton } from '../ui.js';
import { cardsOf, addOwn, removeNote, resolve, KIND_NAMES } from '../cards.js';
import { header, playButtons, unreviewed } from '../parts.js';
import { buildQueue, formatInterval, State, isDue } from '../srs.js';
import { state } from '../state.js';
import { allPacks, getPack } from '../content.js';
import * as S from '../session.js';
import { launch } from './lesson.js';
import { normalize, plural } from '../text.js';
import { go } from '../router.js';

export async function cards() {
  const pid = state.profile.id;
  await Promise.all([allPacks(), getPack('daily').catch(() => null)]);
  const all = await cardsOf(pid);
  const due = buildQueue(all, Date.now()).queue.length;
  const groups = new Map();
  for (const c of all) groups.set(c.src, [...(groups.get(c.src) ?? []), c]);
  const notes = [...groups].sort((a, b) => b[1][0].createdAt - a[1][0].createdAt);
  const list = h('div');
  const paint = (q) => {
    const n = normalize(q);
    const found = notes.filter(([, cs]) => { const c = resolve(cs[0]); return !n || normalize(c.tr).includes(n) || normalize(c.uk).includes(n); });
    replace(list, found.map(([src, cs]) => {
      const c = resolve(cs[0]);
      return h('div.word', h('div', tr(c.tr, 'word-tr'), h('span.uk', c.uk),
        h('small', cs.map((x) => `${KIND_NAMES[x.kind]}: ${x.fsrs.state === State.New ? 'нова' : isDue(x, Date.now()) ? 'сьогодні' : `через ${formatInterval(x.due - Date.now())}`}`).join(' · ')), c.unreviewed && unreviewed()),
      h('div.word-tools', playButtons(c), iconButton('close', 'Видалити картку', async () => {
        if (!(await ask('Видалити картку?', `${c.tr} — ${c.uk}`, [['Видалити', true, 'danger'], ['Скасувати', null]]))) return;
        await removeNote(all, src);
        state.cardRefs.delete(src);
        go('cards');
      })));
    }));
  };
  paint('');
  return h('div.screen', header('Картки'),
    h('div.stack', btn('primary', due ? `Повторити ${due} ${plural(due, 'картку', 'картки', 'карток')}` : 'На сьогодні карток немає', () => launch(() => S.createCardsOnly(state.profile)), { disabled: !due }),
      h('a.btn.quiet', { href: '#/card-new' }, 'Створити власну')),
    notes.length ? [h('h2', `Усі слова й фрази: ${notes.length}`), h('input.search', { type: 'search', placeholder: 'Пошук', 'aria-label': 'Пошук у картках', oninput: (e) => paint(e.target.value) }), list]
      : h('p.note', 'Тут будуть слова й фрази, які ти додаєш плюсом з уроку, розмови чи довідника.'));
}

export async function cardNew() {
  const field = (id, label, lang) => h('label.field.wide', h('span', label), h('input', { name: id, lang, required: true, maxlength: '200', autocomplete: 'off', autocapitalize: 'off' }));
  return h('div.screen', header('Власна картка', '#/cards'), h('form.stack', {
    onsubmit: async (e) => {
      e.preventDefault();
      const f = Object.fromEntries([...new FormData(e.target)].map(([k, v]) => [k, v.trim()]));
      if (Object.values(f).some((v) => !v)) return toast('Заповни всі поля');
      await addOwn(state.profile.id, f);
      toast('Картку створено');
      go('cards');
    },
  }, field('tr', 'Турецькою', 'tr'), field('uk', 'Українською', 'uk'), field('exTr', 'Речення турецькою', 'tr'), field('exUk', 'Переклад речення', 'uk'),
  h('button.btn.primary', { type: 'submit' }, 'Створити')));
}
