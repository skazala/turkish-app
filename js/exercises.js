import { t } from './i18n.js';
import { h, btn, replace, add, follow } from './ui.js';
import { shuffle } from './random.js';
import { compareAnswer, parseMarkup } from './text.js';
import { lookup } from './content.js';
import { phraseRow, playItem, autoplay, colored } from './parts.js';
import { canHear } from './audio.js';

// Вправи з однозначною відповіддю: з них складається перевірка теми.
// Запитання за сюжетом історії (context) сюди не входять: вони перевіряють пам'ять на події, а не мову.
const CHECKABLE = ['choice', 'gap', 'order', 'listen', 'type'];
export const checkable = (ex) => CHECKABLE.includes(ex.type) && !ex.context && playable(ex);
export const TALK = ['listen', 'say'];
export const SECONDS = { choice: 20, gap: 20, order: 35, listen: 25, type: 45, say: 45 };

const phraseOf = (ex) => lookup(`${ex.pack}/${ex.phrase}`);
export const playable = (ex) => ex.type !== 'listen' || canHear(phraseOf(ex));

// done(true | false) — відповідь дано. Кнопку «Далі» малює сама вправа.
export function renderExercise(ex, done) {
  const root = h('section.exercise', { 'data-type': ex.type, 'data-ref': ex.ref });
  TYPES[ex.type](root, ex, done);
  return root;
}

// Неправильні варіанти вправи на слух теж мають турецький текст: після відповіді їх можна послухати й додати в картки.
export const wrongItems = (ref, uk = [], tr = []) => uk.map((text, i) => ({ ref: `${ref}~${i}`, uk: text, tr: tr[i], reviewed: false })).filter((x) => x.tr);
export function moreVariants(items) {
  const box = h('div.stack.variants');
  if (items.length) {
    add(box, btn('quiet', t('Почути інші варіанти'), () => {
      replace(box, h('p.note', t('Послухай і повтори вголос, щоб відчути різницю.')), items.map((x) => phraseRow(x)));
      follow(box.parentNode.lastElementChild); // кнопка під варіантами
    }));
  }
  return box;
}

function verdict(root, ok, { why, phrase, text, others = [], done }) {
  add(root, h('div.verdict', { class: ok ? 'ok' : 'bad', role: 'status' },
    h('p.verdict-title', text ?? (ok ? t('Правильно') : t('Ще ні'))),
    phrase && phraseRow(phrase),
    why && h('p', why),
    others.length > 0 && moreVariants(others),
    btn('primary', t('Далі'), () => done(ok))));
  follow(root.querySelector('.verdict'));
}

// Варіанти: у файлі першим завжди стоїть правильний, на екрані вони перемішані.
export function options(list, onPick, { lang } = {}) {
  const box = h('div.options');
  for (const o of shuffle(list.map((text, i) => ({ text, ok: i === 0 })))) {
    const b = btn('option', o.text, () => {
      for (const x of box.children) { x.disabled = true; if (x.dataset.ok) x.classList.add('right'); }
      if (!o.ok) b.classList.add('wrong');
      onPick(o.ok);
    }, { lang });
    if (o.ok) b.dataset.ok = '1';
    box.append(b);
  }
  return box;
}

const task = (text) => h('p.task', text);

const TYPES = {
  choice(root, ex, done) {
    const phrase = ex.phrase && phraseOf(ex);
    add(root, task(ex.q), ex.tr && h('p.big', { lang: 'tr' }, ex.tr),
      options(ex.options, (ok) => verdict(root, ok, { why: ex.why, phrase, done }), { lang: ex.optionsLang ?? 'tr' }));
  },

  gap(root, ex, done) {
    const p = phraseOf(ex);
    const right = parseMarkup(p.gap).find((x) => x.c).text;
    add(root, task(t('Встав пропущене')), gapLine(p.gap), h('p.uk', p.uk),
      options([right, ...ex.options], (ok) => verdict(root, ok, { why: ex.why, phrase: { ...p, mark: p.gap }, done }), { lang: 'tr' }));
  },

  order(root, ex, done) {
    const p = phraseOf(ex);
    const words = p.tr.replace(/[.,!?…]/g, '').split(/\s+/);
    const line = h('div.order-line', { lang: 'tr', 'aria-label': t('Твоє речення') });
    const bank = h('div.order-bank', { lang: 'tr' });
    const check = btn('primary', t('Перевірити'), () => {
      const got = [...line.children].map((x) => x.textContent).join(' ');
      const ok = [p.tr, ...(ex.accept ?? [])].some((a) => compareAnswer(got, a) === 'exact');
      for (const x of [...line.children, ...bank.children]) x.disabled = true;
      check.remove();
      verdict(root, ok, { why: ex.why, phrase: p, done });
    }, { disabled: true });
    for (const w of shuffle([...words, ...(ex.extra ?? [])])) {
      const chip = btn('chip', w, () => {
        (chip.parentNode === bank ? line : bank).append(chip);
        check.disabled = !line.children.length;
      });
      bank.append(chip);
    }
    add(root, task(t('Склади речення')), h('p.big', p.uk), line, bank, check);
  },

  listen(root, ex, done) {
    const p = phraseOf(ex);
    add(root, task(t('Послухай і вибери значення')), listenButtons(p),
      options([p.uk, ...ex.options], (ok) => verdict(root, ok, { why: ex.why, phrase: p, others: wrongItems(ex.ref, ex.options, ex.optionsTr), done })));
    autoplay(p);
  },

  type(root, ex, done) {
    const p = phraseOf(ex);
    const input = h('input.answer', { lang: 'tr', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done', 'aria-label': t('Відповідь турецькою') });
    const letters = h('div.letters', { lang: 'tr' }, ['ç', 'ğ', 'ı', 'ö', 'ş', 'ü'].map((c) => btn('chip', c, () => {
      input.setRangeText(c, input.selectionStart, input.selectionEnd, 'end');
      input.focus();
    })));
    const form = h('form.stack', {
      onsubmit: (e) => {
        e.preventDefault();
        if (!input.value.trim()) return;
        const r = compareAnswer(input.value, [p.tr, ...(ex.accept ?? [])]);
        input.disabled = true;
        for (const el of form.querySelectorAll('button')) el.disabled = true;
        verdict(root, r !== 'wrong', { why: ex.why, phrase: p, done, text: r === 'letters' ? t('Правильно, але зверни увагу на літери') : null });
      },
    }, input, letters, h('button.btn.primary', { type: 'submit' }, t('Перевірити')));
    add(root, task(t('Напиши турецькою')), h('p.big', p.uk), form);
  },

  // Мовлення без оцінки: скажи вголос і порівняй зі зразком.
  say(root, ex, done) {
    const p = phraseOf(ex);
    const box = h('div.stack');
    add(root, task(t('Скажи це турецькою вголос')), h('p.big', ex.q ?? p.uk), ex.hint && h('p.note', ex.hint), box);
    replace(box, btn('primary', t('Показати зразок'), () => {
      autoplay(p);
      replace(box, phraseRow(p), h('p.task', t('Повтори вголос. Як вийшло?')),
        h('div.row', btn('quiet', t('Ще потренувати'), () => done(false)), btn('primary', t('Вийшло'), () => done(true))));
      follow(box);
    }));
  },
};

export function gapLine(markup, reveal = false) {
  if (reveal) return h('p.big', colored(markup));
  return h('p.big', { lang: 'tr' }, parseMarkup(markup).map((x) => (x.c ? h('span.blank', { 'aria-label': t('пропуск') }, '\u00a0') : x.text)));
}

export const listenButtons = (item) => h('div.listen', btn('primary', t('Слухати'), () => playItem(item)), btn('quiet', t('Повільно'), () => playItem(item, { slow: true })));
