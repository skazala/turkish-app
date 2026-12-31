import { t, count } from '../i18n.js';
import { h, btn, replace, tr, toast, ask, iconButton } from '../ui.js';
import { cardsOf, addOwn, removeNote, resolve, KIND_NAMES } from '../cards.js';
import { header, playButtons, unreviewed } from '../parts.js';
import { buildQueue, formatInterval, State, isDue } from '../srs.js';
import { state } from '../state.js';
import { allPacks, getPack } from '../content.js';
import * as S from '../session.js';
import { launch } from './lesson.js';
import { normalize } from '../text.js';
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
        h('small', cs.map((x) => `${KIND_NAMES[x.kind]}: ${x.fsrs.state === State.New ? t('нова') : isDue(x, Date.now()) ? t('сьогодні') : t('через {time}', { time: formatInterval(x.due - Date.now()) })}`).join(' · ')), c.unreviewed && unreviewed()),
      h('div.word-tools', playButtons(c), iconButton('close', t('Видалити картку'), async () => {
        if (!(await ask(t('Видалити картку?'), `${c.tr} — ${c.uk}`, [[t('Видалити'), true, 'danger'], [t('Скасувати'), null]]))) return;
        await removeNote(all, src);
        state.cardRefs.delete(src);
        go('cards');
      })));
    }));
  };
  paint('');
  return h('div.screen', header(t('Картки')),
    h('div.stack', btn('primary', due ? t('Повторити {cards}', { cards: count(due, 'картку', 'картки', 'карток') }) : t('На сьогодні карток немає'), () => launch(() => S.createCardsOnly(state.profile)), { disabled: !due }),
      h('a.btn.quiet', { href: '#/card-new' }, t('Створити власну'))),
    notes.length ? [h('h2', t('Усі слова й фрази: {n}', { n: notes.length })), h('input.search', { type: 'search', placeholder: t('Пошук'), 'aria-label': t('Пошук у картках'), oninput: (e) => paint(e.target.value) }), list]
      : h('p.note', t('Тут будуть слова й фрази, які ти додаєш плюсом з уроку, розмови чи довідника.')));
}

export async function cardNew() {
  const field = (id, label, lang) => h('label.field.wide', h('span', label), h('input', { name: id, lang, required: true, maxlength: '200', autocomplete: 'off', autocapitalize: 'off' }));
  return h('div.screen', header(t('Власна картка'), '#/cards'), h('form.stack', {
    onsubmit: async (e) => {
      e.preventDefault();
      const f = Object.fromEntries([...new FormData(e.target)].map(([k, v]) => [k, v.trim()]));
      if (Object.values(f).some((v) => !v)) return toast(t('Заповни всі поля'));
      await addOwn(state.profile.id, f);
      toast(t('Картку створено'));
      go('cards');
    },
  }, field('tr', t('Турецькою'), 'tr'), field('uk', t('Українською'), 'uk'), field('exTr', t('Речення турецькою'), 'tr'), field('exUk', t('Переклад речення'), 'uk'),
  h('button.btn.primary', { type: 'submit' }, t('Створити'))));
}
