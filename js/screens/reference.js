import { t } from '../i18n.js';
import { h, btn, replace, tr } from '../ui.js';
import { allPacks, getPack, getIndex, lookup } from '../content.js';
import { header, colored, phraseRow, unreviewed } from '../parts.js';
import { matchRule, nb } from '../text.js';
import * as S from '../session.js';
import { launch } from './lesson.js';
import { state } from '../state.js';

let lastQuery = '';

export async function reference() {
  const rules = (await allPacks()).flatMap((p) => p.rules);
  const list = h('div.stack');
  const paint = (q) => {
    lastQuery = q;
    const found = rules.map((r) => [r, matchRule(r, q)]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).map(([r]) => r);
    const row = (r) => h('a.list-row', { href: `#/rule/${r.ref}` }, h('span', h('b', r.title), h('small', nb(r.short))), h('span.status', tr((r.suffixes ?? []).join(', '))));
    if (!found.length) return replace(list, h('p.note', t('Нічого не знайдено. Спробуй суфікс, наприклад «-elim», або назву теми.')));
    // Без запиту сторінки йдуть за програмою, із запитом за збігом.
    replace(list, q.trim() ? h('div.list', found.map(row)) : getIndex().blocks.map((b) => [b, rules.filter((r) => r.pack === b.id)]).filter(([, rs]) => rs.length)
      .map(([b, rs]) => [h('h2', `${b.code} ${b.title}`), h('div.list', rs.map(row))]));
  };
  const input = h('input.search', { type: 'search', placeholder: t('Назва або суфікс: -elim'), 'aria-label': t('Пошук у довіднику'), autocapitalize: 'off', autocorrect: 'off', value: lastQuery, oninput: (e) => paint(e.target.value) });
  paint(lastQuery);
  return h('div.screen', header(t('Довідник')), input, list);
}

export async function rule(packId, id) {
  await getPack(packId).catch(() => null);
  await allPacks();
  const r = lookup(`${packId}/${id}`);
  if (!r) return h('div.screen', header(t('Не знайдено'), '#/reference'));
  const ex = S.ruleExercises(r);
  return h('div.screen.rule', header(r.title, '#/reference'),
    h('p.lead', nb(r.gist)),
    h('h2', t('Формула')), h('div.formula', r.formula.map((f) => h('p.big', colored(f)))), r.formulaNote && h('p.note', r.formulaNote),
    h('h2', t('Форми')), r.tables.map((t) => h('figure.table', t.caption && h('figcaption', t.caption), h('div.table-scroll', h('table',
      h('thead', h('tr', t.head.map((c) => h('th', { scope: 'col' }, c)))),
      h('tbody', t.rows.map((row) => h('tr', row.map((c, i) => h(i ? 'td' : 'th', i ? {} : { scope: 'row' }, colored(c)))))))), t.reviewed === false && unreviewed())),
    r.exceptions?.length > 0 && [h('h2', t('Винятки')), h('ul', r.exceptions.map((x) => h('li', colored(x))))],
    h('h2', t('Приклади')), r.examples.map((x) => phraseRow(lookup(`${packId}/${x}`))),
    r.confused?.length > 0 && [h('h2', t('З чим плутають')), r.confused.map((c) => h('p', nb(c.text), ' ', c.rule && lookup(c.rule) && h('a', { href: `#/rule/${c.rule}` }, t('Відкрити'))))],
    ex.length > 0 && h('div.lesson-foot', btn('primary', t('Тренувати цю тему'), () => launch(() => S.createPractice(state.profile, ex, r.title)))));
}
