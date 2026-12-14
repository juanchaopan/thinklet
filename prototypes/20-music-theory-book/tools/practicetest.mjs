// Runs a practice in the prototype as a child would, round after round,
// then as a parent, for any practice of the book: what is right is read
// from the engine (every answer point of every page, the control it is
// answered on and the answers it accepts), and the answer is given the
// way a child gives it on the control the page answers on
// (practice-kinds.mjs). The record keeps, per part, how it stood as last
// handed in: right (every point right), wrong (something answered, not
// all right) or none (handed in blank).
//
// The part card, wherever it shows: headed with the practice's number
// and title, a chip per part in order, each with no words but its tag,
// a sign for right (a tick) and wrong (a cross) centred under the tag
// and none for a part not done, its state in its accessible name
// ("(a)，做对了"), the writing on a right or wrong chip at 4.5:1 or more
// against its fill, and no other button. Closing it (a tap outside or Esc) never changes anything: the
// same page stays on stage as it was, with the same answers, the same
// buttons and the same part switch, and no other page comes.
//
// The first round: a practice never handed in opens on its first page,
// with no card. A note tapped on a score does not sound. The child
// answers the points as planned (the first right, the second wrong, the
// last left blank, the rest right; one point alone is left blank; of
// two, the first is right and the second blank) and presses 提交 on each
// page: it glows only once every answer of the page is given, the page
// is locked and the next page comes by itself, its part with a dot, the
// part's state is recorded at once but nothing shows it. The first page,
// seen again, is kept, locked and reads 已提交. Once every page is handed
// in, the pages are marked, the part card comes up with each part's
// state by the record, the record and the book's progress (parts right)
// follow, the part switch marks each part handed in right or wrong and
// ticks the others right, every tick and cross drawn at 4.5:1 or more
// against its seal, and the calm chord (or the arpeggio) sounds.
// Closed, the card leaves the marks: a right answer is marked right, a
// wrong one wrong with the right one shown, a missing one shows the
// right one; 看成绩 brings the card back, and Esc closes it.
//
// The second round, from the card: a tap on a part right before (else
// the first part) starts a new round, that part blank and open, of that
// part and the parts not right. Handed in wrong, it loses its tick. With
// the sound muted, the round's other parts are answered right; the
// network goes down before its last pages: they lock, the flow goes on
// and the record waits; the round's end shows that the network is down
// (再试一次 does not help while it is); closing it changes nothing and
// it does not come back by itself, 看成绩 brings it back, and once the
// network is back the hand-ins go by themselves and the marks and the
// card come. Opened again while a part is still not right, the card
// shows first over the first part not right, blank and answerable;
// closing the card leaves the child there, and the round from there
// makes every part right, with the arpeggio. Opened with every part
// right, the card is over the first part, blank; closed with Esc, the
// child stays there; opened again, a tap on a part opens it blank, and
// the round goes through every part from there, round to the start.
// Opened at a part (as the contents page opens it), the card is skipped
// and that part is on stage, blank and open.
//
// As a parent: the title shows 预览, there is no card, the answers are
// locked, 看答案 shows every right answer, the book carries no progress
// and nothing is recorded.
//
// Where the item gives an extract, every page shows it focused on the
// bars its part names. At every stop it checks the screen is a film
// frame (nothing scrolls; the page fits as one column, so it does not
// turn as a wheel; every control on stage inside its region; the regions
// painted in the order the layout writes them; the part card's panel
// inside the screen) and saves a screenshot.
//
// Usage: node practicetest.mjs <width> <height> <out dir> [item name]
// Without an item name it runs every practice of the book, one by one.
import { mkdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openLecture } from './lecture-serve.mjs';
import { KINDS, readAnswer } from './practice-kinds.mjs';

const [width = '1280', height = '800', out = 'shots', only] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BOOK = readFileSync(join(ROOT, 'content/books/abrsm-theory-grade-5/book.yaml'), 'utf8');
const PRACTICES = [...BOOK.matchAll(/practices: \[([^\]]*)\]/g)].flatMap((m) => m[1].split(',').map((s) => s.trim()).filter(Boolean));

const SUBMIT = '[data-ctl="submit"] .st-sb-btn';
const CARD = '[data-ctl="card"] .st-pc', SOUND = '[data-ctl="sound"] button', SEG = '[data-ctl="segments"] .st-ps-seg';
const CHIP = `${CARD} .st-pc-chip`;
const NOTE = '[data-ctl="material"] .abcjs-note, [data-ctl="extract"] .abcjs-note';
const WAIT = 800, SLIDE = 600, CHIPS = 900;
// The least contrast of writing on a coloured fill.
const LEAST_CONTRAST = 4.5;
// Text compared without its spacing, which is drawn by margins.
const bare = (t) => String(t).replace(/\s+/g, '');
// The contrast of two CSS colours, rgb() or rgba() as the browser gives
// them.
const rgb = (s) => (String(s).match(/[\d.]+/g) || []).slice(0, 3).map(Number);
const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
const contrast = (a, b) => { const x = lum(rgb(a)), y = lum(rgb(b)); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };

const frame = (page) => page.evaluate(() => {
  const bad = [];
  const se = document.scrollingElement;
  if (se.scrollHeight > innerHeight + 1 || se.scrollWidth > innerWidth + 1) bad.push(`page scrolls ${se.scrollWidth}x${se.scrollHeight}`);
  document.querySelectorAll('.lx-stage, .lx-stage *').forEach((e) => {
    if (e.scrollLeft || e.scrollTop) bad.push('scrolled: ' + (e.className.baseVal ?? e.className));
    const cs = getComputedStyle(e);
    if (/(auto|scroll)/.test(cs.overflowY + cs.overflowX) && (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1)) bad.push('scrolls inside: ' + (e.className.baseVal ?? e.className));
  });
  if (document.querySelector('.lx-fit.wheel-on')) bad.push('the page does not fit as one column and turns as a wheel');
  const E = window.lxEngine, L = E.layout;
  StageLayout.order(L.cur.v).forEach((n, i) => { if (Number(L.regions[n].style.zIndex) !== i + 1) bad.push(`region ${n} is not painted in its written place ${i + 1}`); });
  Object.keys(L.where).forEach((name) => {
    const s = E.slots[name], r = L.where[name], reg = L.regions[r];
    if (!s || getComputedStyle(s).display === 'none' || parseFloat(getComputedStyle(reg).opacity) < .3) return;
    const a = s.getBoundingClientRect(), b = reg.getBoundingClientRect();
    if (!a.width || !a.height) return;
    if (a.left < b.left - 3 || a.right > b.right + 3 || a.top < b.top - 3 || a.bottom > b.bottom + 3) bad.push(`${name} outside its region ${r} (${Math.round(a.left)},${Math.round(a.top)}..${Math.round(a.right)},${Math.round(a.bottom)} of ${Math.round(b.left)},${Math.round(b.top)}..${Math.round(b.right)},${Math.round(b.bottom)})`);
  });
  const panel = document.querySelector('[data-ctl="card"] .st-pc:not([hidden]) .st-pc-panel');
  if (panel) {
    const r = panel.getBoundingClientRect();
    if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) bad.push(`the part card stands outside the screen (${Math.round(r.left)},${Math.round(r.top)}..${Math.round(r.right)},${Math.round(r.bottom)})`);
  }
  if (E.slots.prev || E.slots.next) bad.push('the page has back or forward buttons');
  return bad;
});

// The practice's pages as the engine plans them: each page's part
// (segment), the control it is answered on, the focus its part asks of
// the extract, and its answer points, each with the answers it accepts;
// the parts' labels; and the practice's number and title.
const planOf = (page) => page.evaluate(() => {
  const E = window.lxEngine, all = [].concat(...E.opts.book.map((u) => u.items)), me = all.find((b) => b.name === E.opts.name);
  return {
    extract: !!E.inst.extract,
    labels: E.segments.map((s) => s.label),
    no: me ? me.no : '', title: E.item.params.title,
    pages: E.plan.map((sc, g) => ({
      g, seg: sc.segment, ctl: E.answerAt(g),
      focus: sc.scope.part && sc.scope.part.value ? sc.scope.part.value.focus ?? null : null,
      points: E.pointsOf(g).map((p) => ({ item: p.item, accept: p.accept }))
    }))
  };
});

// What the extract is focused on now.
const focusOf = (page) => page.evaluate(() => { const x = window.lxEngine.inst.extract; return x ? x.getState().focus : undefined; });

async function run(name) {
  const { page, errors, close } = await openLecture('lecture.html', Number(width), Number(height));
  const fails = [];
  const must = (ok, what) => { if (!ok) fails.push(what); };
  let n = 0;
  // What the page shows: the part switch (each part's dot, tick and mark,
  // and its seal's sign and fill colours; none while it is not shown),
  // the part card (null while it is closed: its mode, heading, and each
  // chip's tag, all its writing, state, sign, whether the sign stands
  // centred under the tag, accessible name, and its writing's and fill's
  // colours), the title's preview badge, the answer control, the submit
  // button, the notes the piano was asked to play, the trace, the
  // engine's state and the page on stage.
  const look = async () => ({
    ...(await page.evaluate(() => {
      const q = (s) => document.querySelector(s);
      const card = q('[data-ctl="card"] .st-pc'), ps = q('[data-ctl="segments"] .st-ps'), badge = q('[data-ctl="title"] .st-qt-preview');
      const btn = q('[data-ctl="submit"] .st-sb-btn'), E = window.lxEngine;
      // Whether a sign stands centred under its tag (within a pixel).
      const under = (tag, sign) => {
        if (!sign) return true;
        const a = tag.getBoundingClientRect(), b = sign.getBoundingClientRect();
        return Math.abs((a.left + a.right) / 2 - (b.left + b.right) / 2) <= 1 && b.top >= a.bottom - 2;
      };
      return {
        parts: !ps || ps.hidden ? [] : [...ps.querySelectorAll('.st-ps-seg')].map((s) => {
          const seal = s.querySelector('.st-ps-seal'), svg = seal && seal.querySelector('svg');
          return {
            done: s.classList.contains('st-ps-done'),
            tick: !!s.querySelector('.st-ps-tick'),
            mark: s.querySelector('.st-ps-right') ? 'right' : s.querySelector('.st-ps-wrong') ? 'wrong' : null,
            seal: svg ? { ink: getComputedStyle(svg).stroke, fill: getComputedStyle(seal).backgroundColor } : null
          };
        }),
        card: !card || card.hidden ? null : {
          mode: card.getAttribute('data-mode'),
          head: card.querySelector('.st-pc-head').textContent,
          chips: [...card.querySelectorAll('.st-pc-chip')].map((b) => {
            const cs = getComputedStyle(b), sign = b.querySelector('.st-pc-sign svg');
            return { label: b.querySelector('.st-pc-label').textContent.trim(), text: b.textContent.trim(), state: b.getAttribute('data-state'), sign: !!sign, centred: under(b.querySelector('.st-pc-label'), sign), said: b.getAttribute('aria-label'), ink: cs.color, fill: cs.backgroundColor };
          }),
          note: card.querySelector('.st-pc-note').textContent, buttons: card.querySelectorAll('.st-pc-panel button:not(.st-pc-chip):not(.st-pc-retry)').length
        },
        preview: !!badge && !badge.hidden && getComputedStyle(badge).display !== 'none',
        submit: { word: btn.getAttribute('aria-label'), ready: btn.classList.contains('st-ready'), disabled: btn.disabled },
        notes: window.__notes || 0,
        trace: (window.lxTrace || []).map((t) => t.text),
        state: E.state,
        g: E.cursor && E.cursor.g
      };
    })),
    answer: await readAnswer(page)
  });
  const stop = async (tag) => {
    await page.waitForTimeout(WAIT);
    (await frame(page)).forEach((b) => fails.push(`${tag}: ${b}`));
    await page.screenshot({ path: join(out, `${name}-${String(++n).padStart(2, '0')}-${tag}.png`) });
    return look();
  };
  const record = () => page.evaluate((x) => JSON.parse(JSON.stringify((window.lxRecords || {})[x] || null)), name);
  // The progress the engine's book gives this item, as the question menu
  // draws it.
  const progress = () => page.evaluate((x) => {
    const all = [].concat(...window.lxEngine.opts.book.map((u) => u.items));
    const it = all.find((b) => b.name === x);
    return it ? it.progress ?? null : null;
  }, name);
  // Every note the piano is asked for is counted: in a practice only the
  // feedback sounds play it.
  const spy = () => page.evaluate(() => {
    if (window.__spied) return;
    window.__spied = true; window.__notes = 0;
    const play = Piano.play;
    Piano.play = function () { window.__notes++; return play.apply(this, arguments); };
  });
  // A part is picked on the part switch. A label its row has slid out of
  // the bar is brought in first, as tabbing to it does, then pressed.
  const goTo = async (seg) => {
    const pg = pages.find((p) => p.seg === seg);
    if ((await look()).g === pg.g) return;
    await page.focus(`${SEG} >> nth=${seg}`);
    await page.waitForTimeout(SLIDE);
    await page.click(`${SEG} >> nth=${seg}`);
    await page.waitForTimeout(WAIT);
  };
  // Opens the practice again, as the child coming back to it; at a part
  // when one is given, as the contents page opens it.
  const reopen = async (part) => {
    await page.evaluate(([x, p]) => window.lxRun(x, p === undefined ? undefined : { part: p }), [name, part]);
    await page.waitForTimeout(WAIT);
  };
  // Closes the card with a tap on the shade around its panel, or with
  // Esc, and checks nothing else changed: the same page as it was, the
  // same answers, buttons and part switch, and no other page came.
  const closeKeeps = async (tag, how) => {
    const a = await look(), scenes = a.trace.filter((t) => t.startsWith('幕：')).length;
    if (how === 'esc') await page.keyboard.press('Escape');
    else await page.mouse.click(Math.round(Number(width) / 2), 4);
    await page.waitForTimeout(WAIT);
    const b = await look();
    must(!b.card, `${tag}: ${how === 'esc' ? 'Esc' : 'a tap outside'} did not close the card`);
    const same = (k) => JSON.stringify(a[k]) === JSON.stringify(b[k]);
    ['g', 'state', 'answer', 'submit', 'parts'].forEach((k) => must(same(k), `${tag}: closing the card changed ${k}: ${JSON.stringify(a[k])} became ${JSON.stringify(b[k])}`));
    must(b.trace.filter((t) => t.startsWith('幕：')).length === scenes, `${tag}: closing the card brought another page`);
    return b;
  };

  await page.evaluate((x) => window.lxRun(x), name);
  await spy();
  const plan = await planOf(page);
  const pages = plan.pages, segs = plan.labels.length;
  // Every point with its page and control, and how the first round
  // answers it.
  const points = pages.flatMap((pg) => pg.points.map((p) => ({ ...p, g: pg.g, seg: pg.seg, ctl: pg.ctl })));
  const P = points.length, last = P - 1;
  points.forEach((p, i) => { p.first = P === 1 || i === last ? 'blank' : i === 1 && P > 2 ? 'wrong' : 'right'; p.right = p.accept[0]; });
  const asks = (s) => points.some((p) => p.seg === s);
  // How each part stands when its points are answered by how(p).
  const statesBy = (how) => plan.labels.map((l, s) => {
    const mine = points.filter((p) => p.seg === s);
    if (mine.every((p) => how(p) === 'right')) return 'right';
    return mine.some((p) => how(p) !== 'blank') ? 'wrong' : 'none';
  });
  const rightOf = (states) => states.map((x) => x === 'right');
  const count = (states) => states.filter((x) => x === 'right').length;
  const sameRecord = (rec, states) => !!rec && states.every((x, s) => rec.parts && rec.parts[s] === x);
  const firstNotRight = (states) => { const i = states.findIndex((x) => x !== 'right'); return i < 0 ? 0 : i; };
  const WORD = { right: '做对了', wrong: '做错了', none: '没做' };
  // Whether the page on stage is blank: nothing given, nothing marked or shown.
  const blank = (s) => Object.values(s.answer.points).every((x) => !x.value && !x.mark && !(x.shown || []).length);
  // Whether the page on stage is part seg's, blank and open to answer.
  const freshAt = (s, seg) => pages[s.g].seg === seg && blank(s) && !s.answer.locked && s.submit.word === '提交' && !s.submit.disabled;

  // The part card with each part's state.
  const cardIs = (tag, s, states) => {
    must(s.card && s.card.mode === 'parts', `${tag}: no part card: ${JSON.stringify(s.card)}`);
    if (!s.card || s.card.mode !== 'parts') return;
    must(bare(s.card.head) === bare(plan.no + plan.title), `${tag}: the card is headed ${bare(s.card.head)}, not ${plan.no} ${plan.title}`);
    must(s.card.chips.length === segs && s.card.chips.every((c, i) => c.label === plan.labels[i]), `${tag}: the card's chips are ${JSON.stringify(s.card.chips.map((c) => c.label))}`);
    must(s.card.chips.every((c, i) => c.state === states[i]), `${tag}: the card's states ${JSON.stringify(s.card.chips.map((c) => c.state))} are not ${JSON.stringify(states)}`);
    s.card.chips.forEach((c, i) => {
      must(c.text === c.label, `${tag}: chip ${c.label} writes more than its tag: ${c.text}`);
      must(c.sign === (c.state !== 'none'), `${tag}: chip ${c.label} (${c.state}) ${c.sign ? 'has' : 'has no'} sign`);
      must(c.centred, `${tag}: chip ${c.label} (${c.state}) has its sign off the centre under its tag`);
      must(c.said === `${plan.labels[i]}，${WORD[c.state]}`, `${tag}: chip ${c.label} is named ${c.said}`);
      if (c.state === 'none') return;
      const k = contrast(c.ink, c.fill);
      must(k >= LEAST_CONTRAST, `${tag}: chip ${c.label} (${c.state}) writes ${c.ink} on ${c.fill}, contrast ${k.toFixed(2)}`);
    });
    must(s.card.buttons === 0, `${tag}: the card has ${s.card.buttons} buttons besides its chips`);
  };

  // One round, the pages handed in as the practice brings them, each
  // point answered by how(p); before(k, pg) runs before the k-th page is
  // handed in. While the round runs no part shows a mark and the ticks
  // stay as they were. Returns the parts in the order handed in.
  const round = async (tag, how, ticks, before) => {
    const order = [];
    for (let k = 0; k < pages.length + 1; k++) {
      let s = await look();
      if (s.state !== 'open') break;
      const pg = pages[s.g];
      must(!order.includes(pg.seg), `${tag}: part ${plan.labels[pg.seg]} came twice in one round`);
      must(s.answer.ctl === pg.ctl, `${tag}: page ${pg.g} shows answer control ${s.answer.ctl}, not ${pg.ctl}`);
      must(!s.answer.locked && s.submit.word === '提交' && !s.submit.disabled, `${tag}: page ${pg.g} is not open to answer: ${JSON.stringify(s.submit)}`);
      if (s.parts.length) {
        must(s.parts.every((p) => !p.mark), `${tag}: a part shows a mark while the round runs`);
        must(s.parts.every((p, i) => p.tick === ticks[i]), `${tag}: the ticks changed while the round runs: ${JSON.stringify(s.parts.map((p) => p.tick))}`);
      }
      const mine = points.filter((p) => p.g === pg.g);
      for (const p of mine) {
        const way = how(p);
        if (way === 'blank') continue;
        const v = way === 'right' ? p.right : p.K.wrong(p, (await look()).answer);
        must(v !== undefined && v !== null, `${tag}: no wrong answer for point ${points.indexOf(p)}`);
        await p.K.give(page, p, v);
        p.given = v;
        s = await stop(`${tag}-p${points.indexOf(p)}-${way}`);
        const got = s.answer.points[String(p.item)];
        must(got && got.value === v, `${tag}: point ${points.indexOf(p)} shows ${got && got.value}, not ${v}`);
      }
      s = await look();
      const full = mine.length > 0 && mine.every((p) => how(p) !== 'blank');
      must(s.submit.ready === full, `${tag}: 提交 on page ${pg.g} glows ${s.submit.ready}, its answers all given ${full}`);
      if (before) await before(order.length, pg);
      await page.click(SUBMIT);
      order.push(pg.seg);
      s = await stop(`${tag}-sent-${pg.seg}`);
      must(s.trace.some((t) => t.startsWith('提交 ' + plan.labels[pg.seg])), `${tag}: handing in ${plan.labels[pg.seg]} is not in the trace`);
      if (s.state === 'open') {
        must(s.g !== pg.g, `${tag}: the page handed in stayed on stage`);
        if (s.parts.length) must(s.parts[pg.seg].done, `${tag}: part ${plan.labels[pg.seg]} has no dot once handed in`);
        must(!s.card, `${tag}: the card came before the round was over`);
      }
    }
    return order;
  };
  // The round's end, online: the card with each part's state by the
  // record, the record and the book's progress following it, each part
  // handed in this round marked right or wrong (none for a blank one) and
  // each other part ticked as the record has it, every seal's sign at
  // 4.5:1 or more against its fill, and the chord for how it went.
  const ended = async (tag, states, order) => {
    await page.waitForFunction(() => { const c = document.querySelector('[data-ctl="card"] .st-pc'); return c && !c.hidden && c.getAttribute('data-mode') === 'parts'; }, null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(CHIPS);
    const s = await stop(`${tag}-card`);
    const got = count(states);
    must(s.state === 'handed', `${tag}: the round is not over (${s.state})`);
    cardIs(tag, s, states);
    must(sameRecord(await record(), states), `${tag}: the record ${JSON.stringify(await record())} is not ${JSON.stringify(states)}`);
    const pr = await progress();
    must(pr && pr.got === got && pr.total === segs && pr.done === (got === segs), `${tag}: the book's progress ${JSON.stringify(pr)}`);
    if (s.parts.length) {
      plan.labels.forEach((l, i) => {
        const marked = order.includes(i) && asks(i);
        const want = marked && states[i] !== 'none' ? states[i] : null;
        must(s.parts[i].mark === want, `${tag}: part ${l} is marked ${s.parts[i].mark}, not ${want}`);
        if (!marked) must(s.parts[i].tick === (states[i] === 'right'), `${tag}: part ${l} is ticked ${s.parts[i].tick}, the record has ${states[i]}`);
        const seal = s.parts[i].seal;
        if (!seal) return;
        const k = contrast(seal.ink, seal.fill);
        must(k >= LEAST_CONTRAST, `${tag}: part ${l}'s seal draws ${seal.ink} on ${seal.fill}, contrast ${k.toFixed(2)}`);
      });
    }
    must(s.submit.word === '看成绩' && !s.submit.disabled, `${tag}: the button after the round: ${JSON.stringify(s.submit)}`);
    must(s.trace.includes(got === segs ? '反馈音：全对' : '反馈音：没全对'), `${tag}: the chord for ${got}/${segs} was not asked for`);
    return s;
  };

  /* ---------- the first round ---------- */

  let s = await stop('open');
  must(!s.card, 'a practice never handed in opened with the card');
  must(!s.preview, "the child's title shows 预览");
  must(s.parts.length === (segs > 1 ? segs : 0), `the part switch shows ${s.parts.length} parts for ${segs}`);
  must(s.parts.every((p) => !p.done && !p.mark && !p.tick), 'a part is marked before anything is handed in');
  must(s.submit.word === '提交' && !s.submit.ready && !s.submit.disabled, `submit at the start: ${JSON.stringify(s.submit)}`);
  must(s.g === 0, `the practice opens on page ${s.g}`);
  must(await record() === null, 'a record before anything is handed in');

  // A note tapped on a score lights but does not sound.
  const head = await page.$(NOTE);
  if (head) {
    const b = await head.boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await page.waitForTimeout(300);
    must((await look()).notes === 0, 'a tapped note sounded in a practice');
  }

  // Each page once, by the part switch: the control it is answered on,
  // the kind of answer, and the extract focused on what its part names.
  const kinds = {};
  for (const pg of pages) {
    if (segs > 1) await goTo(pg.seg);
    s = await look();
    must(s.answer.ctl === pg.ctl, `page ${pg.g} shows answer control ${s.answer.ctl}, not ${pg.ctl}`);
    kinds[pg.g] = KINDS[s.answer.kind];
    if (!kinds[pg.g]) fails.push(`no way to answer a ${s.answer.kind} on page ${pg.g}`);
    if (plan.extract) must(JSON.stringify(await focusOf(page)) === JSON.stringify(pg.focus), `page ${pg.g}: the extract is focused on ${JSON.stringify(await focusOf(page))}, not ${JSON.stringify(pg.focus)}`);
  }
  if (Object.values(kinds).some((k) => !k)) { fails.push(...errors.map((e) => 'page error: ' + e)); await close(); return fails; }
  points.forEach((p) => { p.K = kinds[p.g]; });
  if (segs > 1) await goTo(0);

  const noTicks = plan.labels.map(() => false);
  const states1 = statesBy((p) => p.first);
  const order1 = await round('r1', (p) => p.first, noTicks, async (k, pg) => {
    // After the first page is handed in: its part recorded at once.
    if (k !== 1) return;
    const rec = await record();
    must(rec && rec.parts && rec.parts[pages[0].seg] === states1[pages[0].seg], `the first part's state was not recorded at once: ${JSON.stringify(rec)}`);
    // The first page, seen again: kept, locked, 已提交.
    const at = pg.seg;
    await goTo(pages[0].seg);
    s = await stop('first-again');
    const p0 = points.find((p) => p.g === 0);
    if (p0 && p0.given !== undefined) {
      const got = s.answer.points[String(p0.item)];
      must(got && got.value === p0.given, 'the first answer was not kept');
    }
    must(s.answer.locked, 'a page handed in is not locked');
    must(s.submit.word === '已提交' && s.submit.disabled, `the button on a page handed in: ${JSON.stringify(s.submit)}`);
    if (p0) {
      const before = JSON.stringify(s.answer);
      await p0.K.poke(page, p0);
      must(JSON.stringify((await look()).answer) === before, 'an answer handed in changed');
    }
    await goTo(at);
  });
  must(order1.length === segs, `the first round handed in ${order1.length} parts of ${segs}`);
  s = await ended('r1', states1, order1);
  must(s.notes > 0, 'nothing sounded at the round\'s end');

  // Closed, the card leaves the marks and the right answers shown,
  // answers locked.
  await closeKeeps('r1-close');
  s = await stop('review');
  must(s.answer.locked, 'the answers are not locked after the round');
  must(s.submit.word === '看成绩', `the button while looking at the pages says ${s.submit.word}`);
  for (const g of [...new Set(points.map((p) => p.g))]) {
    if (segs > 1) await goTo(pages[g].seg);
    s = await stop(`review-${g}`);
    points.filter((p) => p.g === g).forEach((p) => {
      const got = s.answer.points[String(p.item)] || {};
      if (p.first === 'right') must(got.mark === 'right', `point ${p.item} of page ${g} answered right is marked ${got.mark}`);
      if (p.first === 'wrong') must(got.mark === 'wrong', `point ${p.item} of page ${g} answered wrong is marked ${got.mark}`);
      if (p.first !== 'right') must((got.shown || []).includes(p.K.shown(p.right)), `point ${p.item} of page ${g} does not show its right answer ${p.right}: ${JSON.stringify(got)}`);
    });
  }
  const pl = points[last], locked = JSON.stringify((await look()).answer);
  await pl.K.poke(page, pl);
  must(JSON.stringify((await look()).answer) === locked, 'a locked answer changed');
  await page.click(SUBMIT);
  await page.waitForTimeout(CHIPS);
  s = await stop('card-again');
  cardIs('看成绩', s, states1);
  await closeKeeps('看成绩-esc', 'esc');
  await page.click(SUBMIT);
  await page.waitForTimeout(CHIPS);

  /* ---------- the second round from the card: a part redone, the network down ---------- */

  const redo = (() => { const i = plan.labels.findIndex((l, k) => states1[k] === 'right' && asks(k)); return i >= 0 ? i : 0; })();
  await page.click(`${CHIP} >> nth=${redo}`);
  s = await stop('r2-picked');
  must(!s.card, 'a tap on a part did not close the card');
  must(s.state === 'open', `a tap on a part did not start a round (${s.state})`);
  must(freshAt(s, redo), `a tap on ${plan.labels[redo]} landed on ${plan.labels[pages[s.g].seg]}, or not blank and open: ${JSON.stringify(s.answer)}`);
  if (s.parts.length) must(s.parts.every((p, i) => p.tick === (states1[i] === 'right') && !p.done && !p.mark), `the part switch as the second round begins: ${JSON.stringify(s.parts)}`);
  await page.click(SOUND);
  await page.waitForTimeout(200);
  must(await page.getAttribute(SOUND, 'aria-pressed') === 'true', 'the sound button did not mute');
  const quiet = (await look()).notes;
  const asksRedo = asks(redo);
  const how2 = (p) => (p.seg === redo ? 'wrong' : 'right');
  const todo2 = plan.labels.filter((l, i) => states1[i] !== 'right' || i === redo).length;
  const offAt = Math.max(0, todo2 - 2);
  const order2 = await round('r2', how2, rightOf(states1), async (k) => {
    if (k === offAt) await page.evaluate(() => window.lxOffline(true));
  });
  must(order2.length === todo2, `the second round handed in ${order2.length} parts, not ${todo2}`);
  const states2 = plan.labels.map((l, i) => (order2.includes(i) ? (i === redo && asksRedo ? 'wrong' : 'right') : states1[i]));
  // The network down at the round's end: the parts handed in since it
  // went down are not recorded yet.
  await page.waitForTimeout(WAIT);
  s = await stop('r2-offline');
  must(s.state === 'waiting', `the round's end with the network down is ${s.state}`);
  must(s.card && s.card.mode === 'offline' && s.card.note === '网络断了，连上以后就交上', `the card with the network down: ${JSON.stringify(s.card)}`);
  must(s.answer.locked, 'a page handed in with the network down is not locked');
  if (s.parts.length) must(s.parts.every((p) => !p.mark), 'marks came while the network is down');
  const waiting = await record();
  order2.slice(offAt).forEach((i) => must(waiting && waiting.parts[i] === states1[i], `part ${plan.labels[i]} handed in with the network down was recorded: ${JSON.stringify(waiting)}`));
  await page.click(`${CARD} .st-pc-retry`);
  await page.waitForTimeout(WAIT);
  s = await look();
  must(s.card && s.card.mode === 'offline', '再试一次 with the network still down lost the card');
  await closeKeeps('r2-offline-close');
  await page.waitForTimeout(4500);
  s = await stop('r2-offline-closed');
  must(!s.card, 'the card about the network came back by itself after it was closed');
  must(s.submit.word === '看成绩' && !s.submit.disabled, `the button with the network down: ${JSON.stringify(s.submit)}`);
  await page.click(SUBMIT);
  await page.waitForTimeout(WAIT);
  s = await look();
  must(s.card && s.card.mode === 'offline', '看成绩 with the network down did not bring its card back');
  await page.evaluate(() => window.lxOffline(false));
  s = await ended('r2', states2, order2);
  must(s.notes === quiet, 'something sounded while muted');
  await closeKeeps('r2-close');
  await page.click(SOUND);
  await page.waitForTimeout(200);

  /* ---------- opened again while a part is still not right ---------- */

  let states = states2;
  if (states.some((x) => x !== 'right')) {
    await reopen();
    await page.waitForTimeout(CHIPS);
    s = await stop('r3-card');
    cardIs('r3-card', s, states);
    must(freshAt(s, firstNotRight(states)), `behind the card on opening is ${plan.labels[pages[s.g].seg]}, not ${plan.labels[firstNotRight(states)]} blank and open: ${JSON.stringify(s.submit)}`);
    await closeKeeps('r3-close');
    const order3 = await round('r3', () => 'right', rightOf(states));
    states = plan.labels.map((l, i) => (order3.includes(i) ? 'right' : states[i]));
    await ended('r3', states, order3);
  }
  must(states.every((x) => x === 'right'), `not every part is right after the rounds: ${JSON.stringify(states)}`);

  /* ---------- every part right: the card on opening, then a picked part ---------- */

  await reopen();
  await page.waitForTimeout(CHIPS);
  s = await stop('all-card');
  cardIs('all-card', s, states);
  must(freshAt(s, 0), `behind the card with every part right is ${plan.labels[pages[s.g].seg]}, not the first part blank and open`);
  await closeKeeps('all-esc', 'esc');
  await reopen();
  await page.waitForTimeout(CHIPS);
  const pick = segs - 1;
  await page.click(`${CHIP} >> nth=${pick}`);
  s = await stop('all-picked');
  must(!s.card, 'a tap on a part did not close the card');
  must(freshAt(s, pick), `a tap on ${plan.labels[pick]} landed on ${plan.labels[pages[s.g].seg]}, or not blank and open`);
  const how4 = (p) => (p.seg === pick ? (points.filter((x) => x.seg === pick).length > 1 ? 'wrong' : 'blank') : 'right');
  const order4 = await round('all', how4, rightOf(states));
  const want4 = plan.labels.map((l, i) => (pick + i) % segs);
  must(JSON.stringify(order4) === JSON.stringify(want4), `the all-right round went ${JSON.stringify(order4)}, not ${JSON.stringify(want4)}`);
  const states4 = statesBy(how4);
  await ended('all', states4, order4);

  /* ---------- opened at a part, as the contents page opens it ---------- */

  const at = segs - 1;
  await reopen(at);
  s = await stop('at-part');
  must(!s.card, 'a practice opened at a part showed the card');
  must(freshAt(s, at), `opened at ${plan.labels[at]}, the page on stage is ${plan.labels[pages[s.g].seg]}, or not blank and open`);
  must(s.state === 'open', `opened at a part, the practice is ${s.state}`);

  /* ---------- a parent ---------- */

  const kept = JSON.stringify(await page.evaluate(() => window.lxRecords));
  await page.evaluate((x) => window.lxRun(x).then(() => window.lxRole('parent')), name);
  s = await stop('parent');
  must(s.preview, 'a parent does not see 预览 by the title');
  must(!s.card, 'a parent got the card');
  must(s.submit.word === '看答案', `a parent's button says ${s.submit.word}`);
  must(s.answer.locked, "a parent's answers are not locked");
  must(await progress() === null, "a parent's book carries progress");
  if (s.parts.length) must(s.parts.every((p) => !p.tick && !p.done && !p.mark), "a parent's part switch shows the child's ticks");
  await points[0].K.poke(page, points[0]);
  must(Object.values((await look()).answer.points).every((x) => !x.value), 'a parent could answer');
  await page.click(SUBMIT);
  s = await stop('parent-reveal');
  must(!s.card, 'a parent got a card');
  for (const g of [...new Set([points[0].g, points[last].g])]) {
    if (segs > 1) await goTo(pages[g].seg);
    s = await stop(`parent-${g}`);
    points.filter((p) => p.g === g).forEach((p) => must((s.answer.points[String(p.item)]?.shown || []).includes(p.K.shown(p.right)), `看答案 did not show point ${p.item} of page ${g}`));
  }
  await page.waitForTimeout(WAIT);
  must(JSON.stringify(await page.evaluate(() => window.lxRecords)) === kept, 'a parent changed the records');
  await page.evaluate(() => window.lxRole('child'));

  fails.push(...errors.map((e) => 'page error: ' + e));
  await close();
  return fails;
}

let failed = 0;
for (const name of PRACTICES) {
  if (only && name !== only) continue;
  const fails = await run(name);
  console.log(`${name} ${width}x${height}: ${fails.length ? 'FAIL' : 'ok'}`);
  fails.forEach((f) => console.log('  - ' + f));
  failed += fails.length ? 1 : 0;
}
process.exit(failed ? 1 : 0);
