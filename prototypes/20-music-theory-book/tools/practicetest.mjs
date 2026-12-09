// Runs a practice in the prototype as a child would, then as a parent,
// for any practice of the book: what is right is read from the engine
// (every answer point of every page, the control it is answered on and
// the answers it accepts), and the answer is given the way a child gives
// it on the control the page answers on (practice-kinds.mjs).
//
// The child taps a note of the score (nothing sounds in a practice), then
// answers the points in order: the first right, the second wrong, the
// last left blank, the rest right (one point alone is left blank; of two,
// the first is right and the second blank). An answered part has a dot,
// and going back to the first part finds its answer kept. Pressing 提交
// asks how many answers are missing; 再看看 puts the question away, 交卷
// hands in. The result card shows the score and how much was answered,
// the record holds them, and the calm chord sounds. 看每一小题 puts the
// card away: each part is marked right or wrong on the part switch, a
// right answer is marked right, a wrong one wrong with the right one
// shown, a missing one shows the right one, the answers are locked, and
// the button reads 看成绩, which brings the card back. With the sound
// muted, 重做 clears everything; every point answered right makes 提交
// glow, hands in without a question, scores 100% and sounds nothing.
// 下一道 opens the next item of the book. As a parent the answers are
// locked and 看答案 shows every right answer without a card.
//
// Where the item gives an extract, every page shows it focused on the
// bars its part names.
//
// At every stop it checks the screen is a film frame (nothing scrolls;
// the page fits as one column, so it does not turn as a wheel; every
// control on stage inside its region; the regions painted in the order
// the layout writes them; the question before handing in inside the
// screen) and saves a screenshot.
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

const SUBMIT = '[data-ctl="submit"] .st-sb-btn', ASK = '[data-ctl="submit"] .st-sb-ask';
const CARD = '[data-ctl="result"] .st-rc', SOUND = '[data-ctl="sound"] button', SEG = '[data-ctl="segments"] .st-ps-seg';
const NOTE = '[data-ctl="material"] .abcjs-note, [data-ctl="extract"] .abcjs-note';
const WAIT = 800, SLIDE = 600;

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
  const ask = document.querySelector('[data-ctl="submit"] .st-sb-ask:not([hidden])');
  if (ask) { const b = ask.getBoundingClientRect(); if (b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight) bad.push('the question before handing in is off the screen'); }
  return bad;
});

// The practice's pages as the engine plans them: each page's part
// (segment), the control it is answered on, the focus its part asks of
// the extract, and its answer points, each with the answers it accepts.
const planOf = (page) => page.evaluate(() => {
  const E = window.lxEngine;
  return {
    method: E.method(),
    extract: !!E.inst.extract,
    pages: E.plan.map((sc, g) => ({
      g, seg: sc.segment, ctl: E.answerAt(g),
      focus: sc.scope.part && sc.scope.part.value ? sc.scope.part.value.focus ?? null : null,
      points: E.pointsOf(g).map((p) => ({ item: p.item, accept: p.accept, marks: p.marks }))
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
  // What the page shows: the part switch (each part done, its mark; none
  // while it is not shown), the answer control, the submit button and its
  // question, the result card, the notes the piano was asked to play, the
  // trace and the page on stage.
  const look = async () => ({
    ...(await page.evaluate(() => {
      const q = (s) => document.querySelector(s);
      const card = q('[data-ctl="result"] .st-rc'), ps = q('[data-ctl="segments"] .st-ps');
      return {
        parts: !ps || ps.hidden ? [] : [...ps.querySelectorAll('.st-ps-seg')].map((s) => ({
          done: s.classList.contains('st-ps-done'),
          mark: s.querySelector('.st-ps-right') ? 'right' : s.querySelector('.st-ps-wrong') ? 'wrong' : null
        })),
        submit: { word: q('[data-ctl="submit"] .st-sb-word').textContent, ready: q('[data-ctl="submit"] .st-sb-btn').classList.contains('st-ready'), disabled: q('[data-ctl="submit"] .st-sb-btn').disabled },
        ask: q('[data-ctl="submit"] .st-sb-ask').hidden ? null : q('[data-ctl="submit"] .st-sb-q').textContent,
        card: card.hidden ? null : {
          score: card.querySelector('.st-rc-score .st-rc-pct').textContent, done: card.querySelector('.st-rc-done .st-rc-pct').textContent,
          scoreOf: card.querySelector('.st-rc-score .st-rc-of').textContent, doneOf: card.querySelector('.st-rc-done .st-rc-of').textContent,
          next: card.querySelector('.st-rc-next').hidden ? null : card.querySelector('.st-rc-next').textContent
        },
        notes: window.__notes || 0,
        trace: (window.lxTrace || []).map((t) => t.text),
        g: window.lxEngine.cursor && window.lxEngine.cursor.g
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
  const goTo = async (g) => {
    if ((await look()).g === g) return;
    await page.focus(`${SEG} >> nth=${g}`);
    await page.waitForTimeout(SLIDE);
    await page.click(`${SEG} >> nth=${g}`);
    await page.waitForTimeout(WAIT);
  };
  const pct = (a, b) => Math.round(100 * a / b) + '%';

  await page.evaluate((x) => window.lxRun(x), name);
  await spy();
  const plan = await planOf(page);
  // Every point with its page and control, and what this run gives it.
  const points = plan.pages.flatMap((pg) => pg.points.map((p) => ({ ...p, g: pg.g, seg: pg.seg, ctl: pg.ctl })));
  const P = points.length, last = P - 1;
  points.forEach((p, i) => { p.plan = P === 1 || i === last ? 'blank' : i === 1 && P > 2 ? 'wrong' : 'right'; p.right = p.accept[0]; });
  const total = points.reduce((a, p) => a + p.marks, 0), gotMarks = points.filter((p) => p.plan === 'right').reduce((a, p) => a + p.marks, 0);
  const blanks = points.filter((p) => p.plan === 'blank').length, answered = P - blanks;
  const pageRight = (g) => points.filter((p) => p.g === g).every((p) => p.plan === 'right');
  const partsRight = plan.pages.filter((pg) => pg.points.length && pageRight(pg.g)).length, partsAll = plan.pages.filter((pg) => pg.points.length).length;
  const expect = {
    points: { got: gotMarks, total, of: `得 ${gotMarks} 分，共 ${total} 分` },
    parts: { got: partsRight, total: partsAll, of: `对了 ${partsRight} 个小题，共 ${partsAll} 个` },
    whole: { got: 0, total: 1, of: '整题没有全对' }
  }[plan.method];

  let s = await stop('open');
  must(s.parts.length === (plan.pages.length > 1 ? plan.pages.length : 0), `the part switch shows ${s.parts.length} parts for ${plan.pages.length} pages`);
  must(s.parts.every((p) => !p.done && !p.mark), 'a part is marked before anything is answered');
  must(s.submit.word === '提交' && !s.submit.ready && !s.submit.disabled, `submit at the start: ${JSON.stringify(s.submit)}`);
  must(s.trace.some((t) => /^幕：作答/.test(t)), 'no page was opened');

  // A note tapped on a score lights but does not sound.
  const head = await page.$(NOTE);
  if (head) {
    const b = await head.boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await page.waitForTimeout(300);
    must((await look()).notes === 0, 'a tapped note sounded in a practice');
  }

  // Each page once: the control it is answered on, the kind of answer,
  // and the extract focused on what its part names.
  const kinds = {};
  for (const pg of plan.pages) {
    await goTo(pg.g);
    s = await look();
    must(s.answer.ctl === pg.ctl, `page ${pg.g} shows answer control ${s.answer.ctl}, not ${pg.ctl}`);
    kinds[pg.g] = KINDS[s.answer.kind];
    if (!kinds[pg.g]) fails.push(`no way to answer a ${s.answer.kind} on page ${pg.g}`);
    if (plan.extract) must(JSON.stringify(await focusOf(page)) === JSON.stringify(pg.focus), `page ${pg.g}: the extract is focused on ${JSON.stringify(await focusOf(page))}, not ${JSON.stringify(pg.focus)}`);
  }
  if (Object.values(kinds).some((k) => !k)) { fails.push(...errors.map((e) => 'page error: ' + e)); await close(); return fails; }
  points.forEach((p) => { p.K = kinds[p.g]; });
  await goTo(0);

  // The points in order: right, wrong, blank as planned.
  for (const [i, p] of points.entries()) {
    if (p.plan === 'blank') continue;
    await goTo(p.g);
    p.given = p.plan === 'right' ? p.right : p.K.wrong(p, (await look()).answer);
    must(p.given !== undefined && p.given !== null, `no wrong answer for point ${i}`);
    await p.K.give(page, p, p.given);
    s = await stop(`p${i}-${p.plan}`);
    const got = s.answer.points[String(p.item)];
    must(got && got.value === p.given, `point ${i} shows ${got && got.value}, not ${p.given}`);
    if (s.parts.length && points.filter((x) => x.g === p.g).every((x) => x.given !== undefined)) must(s.parts[p.seg].done, `part ${p.seg} has no dot once every answer of it is given`);
  }
  // Back to the first page: its answer is kept.
  if (plan.pages.length > 1 && points[0].given !== undefined) {
    await goTo(points[0].g);
    s = await stop('first-again');
    const got = s.answer.points[String(points[0].item)];
    must(got && got.value === points[0].given, 'the first answer was not kept');
  }

  // The last point is blank; 提交 asks first.
  await goTo(points[last].g);
  await page.click(SUBMIT);
  s = await stop('ask');
  must(s.ask && s.ask.includes(String(blanks)) && s.ask.includes('没答'), `the question before handing in: ${s.ask}`);
  await page.click(`${ASK} [data-act="stay"]`);
  await page.waitForTimeout(300);
  must(!(await look()).ask, '再看看 did not put the question away');
  await page.click(SUBMIT);
  await page.click(`${ASK} [data-act="go"]`);
  await page.waitForTimeout(1400);
  s = await stop('card');
  must(s.card, 'no result card after handing in');
  if (s.card) {
    must(s.card.score === pct(expect.got, expect.total), `the score ring says ${s.card.score}, not ${pct(expect.got, expect.total)}`);
    must(s.card.done === pct(answered, P), `the answered ring says ${s.card.done}, not ${pct(answered, P)}`);
    must(s.card.scoreOf === expect.of, `under the score: ${s.card.scoreOf}, not ${expect.of}`);
    must(s.card.doneOf === `答了 ${answered} 处，共 ${P} 处`, `under the answered ring: ${s.card.doneOf}`);
  }
  const rec = await page.evaluate((x) => (window.lxRecords || {})[x], name);
  must(rec && rec.score === Math.round(100 * expect.got / expect.total) && rec.done === Math.round(100 * answered / P) && rec.seconds >= 0, `the record: ${JSON.stringify(rec)}`);
  must(s.trace.includes('反馈音：没全对'), 'the calm chord was not asked for');
  must(s.trace.includes(pageRight(points[last].g) ? '反馈音：答对' : '反馈音：答错'), 'the page handed in on did not sound its mark');
  must(s.notes > 0, 'nothing sounded after handing in');

  // 看每一小题: marks, the right answers shown, answers locked.
  await page.click(`${CARD} [data-ev="review"]`);
  s = await stop('review');
  must(!s.card, '看每一小题 did not put the card away');
  must(s.submit.word === '看成绩', `the button after handing in says ${s.submit.word}`);
  plan.pages.forEach((pg) => { if (s.parts.length && pg.points.length) must(s.parts[pg.seg].mark === (pageRight(pg.g) ? 'right' : 'wrong'), `part ${pg.seg} is marked ${s.parts[pg.seg].mark}`); });
  must(s.answer.locked, 'the answers are not locked after handing in');
  for (const g of [...new Set(points.map((p) => p.g))]) {
    await goTo(g);
    s = await stop(`review-${g}`);
    points.filter((p) => p.g === g).forEach((p) => {
      const got = s.answer.points[String(p.item)] || {};
      if (p.plan === 'right') must(got.mark === 'right', `point ${p.item} of page ${g} answered right is marked ${got.mark}`);
      if (p.plan === 'wrong') must(got.mark === 'wrong', `point ${p.item} of page ${g} answered wrong is marked ${got.mark}`);
      if (p.plan !== 'right') must((got.shown || []).includes(p.K.shown(p.right)), `point ${p.item} of page ${g} does not show its right answer ${p.right}: ${JSON.stringify(got)}`);
    });
  }
  // A locked answer does not change.
  const before = JSON.stringify((await look()).answer);
  await points[last].K.poke(page, points[last]);
  must(JSON.stringify((await look()).answer) === before, 'a locked answer changed');
  await page.click(SUBMIT);
  s = await stop('card-again');
  must(s.card, '看成绩 did not bring the card back');

  // Muted, 重做 and all right.
  await page.click(SOUND);
  await page.waitForTimeout(200);
  must(await page.getAttribute(SOUND, 'aria-pressed') === 'true', 'the sound button did not mute');
  const quiet = (await look()).notes;
  await page.click(`${CARD} [data-ev="redo"]`);
  s = await stop('redo');
  must(!s.card, '重做 left the card up');
  must(s.parts.every((p) => !p.done && !p.mark), `重做 left marks: ${JSON.stringify(s.parts)}`);
  must(Object.values(s.answer.points).every((x) => !x.value && !x.mark && !(x.shown || []).length), `重做 left answers: ${JSON.stringify(s.answer.points)}`);
  must(!s.answer.locked && s.submit.word === '提交', '重做 did not open the practice again');
  must(s.g === 0, `重做 did not go back to the first page (${s.g})`);
  for (const p of points) { await goTo(p.g); await p.K.give(page, p, p.right); }
  s = await stop('all-answered');
  must(s.submit.ready, '提交 does not glow with every answer given');
  await page.click(SUBMIT);
  await page.waitForTimeout(300);
  must(!(await look()).ask, 'handing in with every answer given asked a question');
  await page.waitForTimeout(1400);
  s = await stop('card-full');
  must(s.card && s.card.score === '100%' && s.card.done === '100%', `the card after all right: ${JSON.stringify(s.card)}`);
  must(s.trace.includes('反馈音：全对'), 'the arpeggio was not asked for');
  must(s.notes === quiet, 'something sounded while muted');
  await page.click(SOUND);

  // 下一道.
  if (s.card && s.card.next) {
    await page.click(`${CARD} [data-ev="next"]`);
    await page.waitForTimeout(1500);
    const went = await page.evaluate(() => window.lxEngine.opts.name);
    must(went && went !== name, `下一道 opened ${went}`);
  }

  // A parent: locked, 看答案 shows every right answer.
  await page.evaluate((x) => { window.lxRun(x); window.lxRole('parent'); }, name);
  s = await stop('parent');
  must(s.submit.word === '看答案', `a parent's button says ${s.submit.word}`);
  must(s.answer.locked, "a parent's answers are not locked");
  await points[0].K.poke(page, points[0]);
  must(Object.values((await look()).answer.points).every((x) => !x.value), 'a parent could answer');
  await page.click(SUBMIT);
  s = await stop('parent-reveal');
  must(!s.card, 'a parent got a result card');
  for (const g of [...new Set([points[0].g, points[last].g])]) {
    await goTo(g);
    s = await stop(`parent-${g}`);
    points.filter((p) => p.g === g).forEach((p) => must((s.answer.points[String(p.item)]?.shown || []).includes(p.K.shown(p.right)), `看答案 did not show point ${p.item} of page ${g}`));
  }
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
