import { t } from './i18n.js';
import { h, btn, replace, follow } from './ui.js';
import { lookup } from './content.js';
import { phraseRow, autoplay, infoButton } from './parts.js';
import { options, listenButtons, moreVariants, wrongItems } from './exercises.js';
import { canHear } from './audio.js';

// Вибирає відповідь співрозмовника, але не ту саму, що минулого разу.
export function pickVariant(count, last, rng = Math.random) {
  if (count < 2) return 0;
  const free = Array.from({ length: count }, (_, i) => i).filter((i) => i !== last);
  return free[Math.floor(rng() * free.length)];
}

// saved: { at, log, pick } — місце, з якого продовжити. seen: { вузол: останній варіант }.
export function renderDialogue(d, { saved, seen = {}, onSave, onSeen, done }) {
  const P = (id) => lookup(`${d.pack}/${id}`);
  const s = saved ?? { at: d.start, log: [], pick: null, right: 0, asked: 0 };
  const log = h('div.dlg-log');
  const stage = h('div.dlg-stage');
  const root = h('section.dialogue', { 'data-ref': d.ref }, h('h2', d.title), h('p.scene', d.scene), !s.log.length && h('p.how', t('Це розмова по черзі. Ти вибираєш репліку й кажеш її вголос. Потім слухаєш відповідь і вибираєш, що вона означає. Кнопка «i» показує переклад.')), log, stage);

  const line = (id, who) => h('div.dlg-line', { class: who }, phraseRow(P(id), { who: who === 'me' ? t('Ти') : d.partner, hideUk: true }));
  for (const x of s.log) log.append(line(x.phrase, x.who));

  function go(phrase, who, next) {
    s.log = [...s.log, { phrase, who }];
    s.at = next ?? null;
    s.pick = null;
    root.querySelector('.how')?.remove();
    log.append(line(phrase, who));
    onSave?.({ ...s });
    step();
  }

  // На початку розмови лишаємося вгорі, щоб було видно заголовок і пояснення.
  const keepUp = () => { if (s.log.length) follow(stage); };

  function step() {
    const node = d.nodes[s.at];
    if (!node) {
      replace(stage, h('div.verdict.ok', h('p.verdict-title', t('Розмову завершено')),
        s.asked ? h('p', t('Зрозуміло на слух: {a} з {b}', { a: s.right, b: s.asked })) : null,
        h('p', t('Наступного разу співрозмовник відповість інакше.')),
        btn('primary', t('Далі'), () => done({ right: s.right, asked: s.asked }))));
      return keepUp();
    }
    if (node.who === 'me') mine(node); else theirs(node);
    keepUp();
  }

  function theirs(node) {
    if (s.pick == null) {
      s.pick = pickVariant(node.variants.length, seen[s.at]);
      seen[s.at] = s.pick;
      onSeen?.(s.at, s.pick);
      onSave?.({ ...s });
    }
    const v = node.variants[s.pick];
    const p = P(v.phrase);
    const others = [...node.variants.filter((x) => x !== v).map((x) => P(x.phrase)), ...wrongItems(`${d.ref}/${s.at}`, node.distractors, node.distractorsTr)]
      .filter((x, i, all) => x.uk !== p.uk && all.findIndex((y) => y.uk === x.uk) === i).slice(0, 2);
    const audible = canHear(p);
    const box = h('div.stack');
    const reveal = () => { replace(stage, h('div.stack', phraseRow(p, { who: d.partner, hideUk: true }), btn('primary', t('Далі'), () => go(v.phrase, 'them', v.next)))); follow(stage); };
    box.append(h('p.task', t('{who} відповідає', { who: d.partner })));
    box.append(h('p.do', audible ? t('Послухай і вибери, що це означає') : t('Прочитай і вибери, що це означає')));
    if (audible) box.append(listenButtons(p)); else box.append(h('p.big', { lang: 'tr' }, p.tr));
    if (others.length) {
      box.append(options([p.uk, ...others.map((x) => x.uk)], (ok) => {
        s.asked++;
        if (ok) s.right++;
        box.append(h('p', { role: 'status' }, ok ? t('Правильно!') : t('Ні, правильний варіант зелений.')), moreVariants(others), btn('primary', t('Показати турецький текст'), reveal));
        follow(box.lastElementChild);
        onSave?.({ ...s, at: s.at });
      }));
    } else box.append(btn('primary', t('Показати турецький текст'), reveal));
    replace(stage, box);
    if (audible) autoplay(p);
  }

  function mine(node) {
    const say = (o) => {
      const p = P(o.phrase);
      replace(stage, h('div.stack', h('p.task', t('Твоя черга')), h('p.do', t('Послухай і повтори вголос')),
        phraseRow(p, { who: t('Ти'), hideUk: true }),
        btn('primary', t('Далі'), () => go(o.phrase, 'me', o.next)),
        node.options.length > 1 && btn('link', t('Сказати інше'), () => mine(node))));
      follow(stage.firstElementChild);
      autoplay(p);
    };
    if (node.options.length === 1) return say(node.options[0]);
    replace(stage, h('div.stack', h('p.task', t('Твоя черга')), h('p.do', t('Вибери, що хочеш сказати')), node.options.map((o) => {
      const p = P(o.phrase);
      const uk = h('span.uk', { lang: 'uk', hidden: true }, p.uk);
      return h('div.option-row', btn('option', [h('span', { lang: 'tr' }, p.tr), uk], () => say(o)), infoButton(uk));
    })));
  }

  step();
  return root;
}
