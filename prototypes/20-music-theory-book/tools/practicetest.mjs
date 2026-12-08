// Runs a practice in the prototype as a child would, then as a parent.
// The child taps a note of the score (nothing sounds in a practice),
// answers the first part right, moves on with 下一小题, answers the second
// wrong, comes back with the part switch to find the first answer kept,
// then goes to the last part and leaves it blank. Pressing 提交 asks how
// many answers are missing; 再看看 puts the question away, 交卷 hands in.
// The result card shows the score and how much was answered, the record
// holds them, and the calm chord sounds. 看每一小题 puts the card away:
// each part is marked right or wrong on the part switch, a wrong or
// missing answer shows the right one, the child's wrong answer is marked
// wrong, the answers are locked, and the button reads 看成绩, which
// brings the card back. With the sound muted, 重做 clears everything;
// all parts answered right make 提交 glow, hand in without a question,
// score 100% and sound nothing. 下一道 opens the next item of the book.
// As a parent the answers are locked and 看答案 shows every right answer
// without a card. At every stop it checks the screen is a film frame
// (nothing scrolls; every control on stage inside its region; the
// regions painted in the order the layout writes them; the question
// before handing in inside the screen) and saves a screenshot.
// Each script lists the right answer of every part (an option's id) and
// the wrong answer given to the second part.
// Usage: node practicetest.mjs <width> <height> <out dir> [item name]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { openLecture } from './lecture-serve.mjs';

const [width = '1280', height = '800', out = 'shots', only] = process.argv.slice(2);
mkdirSync(out, { recursive: true });

const SCRIPTS = {
  'time-signatures-practice-1': { right: ['68', '32', '916'], wrong: '44' }
};

const NEXT = '[data-ctl="next"] button', SUBMIT = '[data-ctl="submit"] .st-sb-btn', ASK = '[data-ctl="submit"] .st-sb-ask';
const CARD = '[data-ctl="result"] .st-rc', SOUND = '[data-ctl="sound"] button', SEG = '[data-ctl="segments"] .st-ps-seg';
const option = (id) => `[data-ctl="answer"] .tl-ch-opt[data-id="${id}"]`;
const WAIT = 800;

const frame = (page) => page.evaluate(() => {
  const bad = [];
  const se = document.scrollingElement;
  if (se.scrollHeight > innerHeight + 1 || se.scrollWidth > innerWidth + 1) bad.push(`page scrolls ${se.scrollWidth}x${se.scrollHeight}`);
  document.querySelectorAll('.lx-stage, .lx-stage *').forEach((e) => {
    if (e.scrollLeft || e.scrollTop) bad.push('scrolled: ' + (e.className.baseVal ?? e.className));
    const cs = getComputedStyle(e);
    if (/(auto|scroll)/.test(cs.overflowY + cs.overflowX) && (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1)) bad.push('scrolls inside: ' + (e.className.baseVal ?? e.className));
  });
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

// What the page shows: the part switch (each part done, its mark), the
// options (ticked, shown right, shown wrong), whether the answer is
// locked, the submit button and its question, the result card, the
// notes the piano was asked to play, and the trace.
const look = (page) => page.evaluate(() => {
  const q = (s) => document.querySelector(s);
  const card = q('[data-ctl="result"] .st-rc');
  return {
    parts: [...document.querySelectorAll('[data-ctl="segments"] .st-ps-seg')].map((s) => ({
      done: s.classList.contains('st-ps-done'),
      mark: s.querySelector('.st-ps-right') ? 'right' : s.querySelector('.st-ps-wrong') ? 'wrong' : null
    })),
    options: Object.fromEntries([...document.querySelectorAll('[data-ctl="answer"] .tl-ch-opt')].map((o) => [o.dataset.id, (o.classList.contains('tl-ch-on') ? 'on' : '') + (o.classList.contains('tl-ch-right') ? ' right' : '') + (o.classList.contains('tl-ch-wrong') ? ' wrong' : '')])),
    locked: !!q('[data-ctl="answer"].tl-ch-locked, [data-ctl="answer"] .tl-ch-locked'),
    submit: { word: q('[data-ctl="submit"] .st-sb-word').textContent, ready: q('[data-ctl="submit"] .st-sb-btn').classList.contains('st-ready'), disabled: q('[data-ctl="submit"] .st-sb-btn').disabled },
    ask: q('[data-ctl="submit"] .st-sb-ask').hidden ? null : q('[data-ctl="submit"] .st-sb-q').textContent,
    card: card.hidden ? null : {
      score: card.querySelector('.st-rc-score .st-rc-pct').textContent, done: card.querySelector('.st-rc-done .st-rc-pct').textContent,
      scoreOf: card.querySelector('.st-rc-score .st-rc-of').textContent, doneOf: card.querySelector('.st-rc-done .st-rc-of').textContent,
      next: card.querySelector('.st-rc-next').hidden ? null : card.querySelector('.st-rc-next').textContent
    },
    notes: window.__notes || 0,
    trace: (window.lxTrace || []).map((t) => t.text)
  };
});

async function run(name, script) {
  const { page, errors, close } = await openLecture('lecture.html', Number(width), Number(height));
  const fails = [];
  const must = (ok, what) => { if (!ok) fails.push(what); };
  let n = 0;
  const stop = async (tag) => {
    await page.waitForTimeout(WAIT);
    (await frame(page)).forEach((b) => fails.push(`${tag}: ${b}`));
    await page.screenshot({ path: join(out, `${name}-${String(++n).padStart(2, '0')}-${tag}.png`) });
    return look(page);
  };
  // Every note the piano is asked for is counted: in a practice only the
  // feedback sounds play it.
  const spy = () => page.evaluate(() => {
    if (window.__spied) return;
    window.__spied = true; window.__notes = 0;
    const play = Piano.play;
    Piano.play = function () { window.__notes++; return play.apply(this, arguments); };
  });
  const parts = script.right.length, last = parts - 1, pct = (a, b) => Math.round(100 * a / b) + '%';

  await page.evaluate((x) => window.lxRun(x), name);
  await spy();
  let s = await stop('open');
  must(s.parts.length === parts, `the part switch shows ${s.parts.length} parts, not ${parts}`);
  must(s.parts.every((p) => !p.done && !p.mark), 'a part is marked before anything is answered');
  must(s.submit.word === '提交' && !s.submit.ready && !s.submit.disabled, `submit at the start: ${JSON.stringify(s.submit)}`);
  must(s.trace.some((t) => /作答 \(a\)/.test(t)), 'the first page is not part (a)');

  // A note tapped on the score lights but does not sound.
  const head = await page.$('[data-ctl="material"] .abcjs-note');
  if (head) { const b = await head.boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(300); }
  must(head, 'the score has no note to tap');
  must((await look(page)).notes === 0, 'a tapped note sounded in a practice');

  // (a) right, then 下一小题.
  await page.click(option(script.right[0]));
  s = await stop('a-answered');
  must(s.options[script.right[0]].includes('on'), 'the first answer is not ticked');
  must(s.parts[0].done, 'the first part has no dot once answered');
  await page.click(NEXT);
  s = await stop('b-open');
  must(s.trace.some((t) => /作答 \(b\)/.test(t)), '下一小题 did not open part (b)');
  must(Object.values(s.options).every((v) => !v.includes('on')), 'part (b) opens with an answer');

  // (b) wrong; back to (a) with the part switch: its answer is kept.
  await page.click(option(script.wrong));
  await page.click(`${SEG} >> nth=0`);
  s = await stop('a-again');
  must(s.options[script.right[0]].includes('on'), 'the first answer was not kept');
  must(s.parts[0].done && s.parts[1].done && !s.parts[last].done, `dots after two answers: ${JSON.stringify(s.parts)}`);

  // The last part is left blank; 提交 asks first.
  await page.click(`${SEG} >> nth=${last}`);
  await page.click(SUBMIT);
  s = await stop('ask');
  must(s.ask && s.ask.includes(String(parts - 2)) && s.ask.includes('没答'), `the question before handing in: ${s.ask}`);
  await page.click(`${ASK} [data-act="stay"]`);
  await page.waitForTimeout(300);
  must(!(await look(page)).ask, '再看看 did not put the question away');
  await page.click(SUBMIT);
  await page.click(`${ASK} [data-act="go"]`);
  await page.waitForTimeout(1400);
  s = await stop('card');
  must(s.card, 'no result card after handing in');
  if (s.card) {
    must(s.card.score === pct(1, parts), `the score ring says ${s.card.score}, not ${pct(1, parts)}`);
    must(s.card.done === pct(parts - 1, parts), `the answered ring says ${s.card.done}, not ${pct(parts - 1, parts)}`);
    must(s.card.scoreOf === `得 1 分，共 ${parts} 分`, `under the score: ${s.card.scoreOf}`);
    must(s.card.doneOf === `答了 ${parts - 1} 处，共 ${parts} 处`, `under the answered ring: ${s.card.doneOf}`);
    must(s.card.next, 'the card has no 下一道');
  }
  const rec = await page.evaluate((x) => (window.lxRecords || {})[x], name);
  must(rec && rec.score === Math.round(100 / parts) && rec.done === Math.round(100 * (parts - 1) / parts) && rec.seconds >= 0, `the record: ${JSON.stringify(rec)}`);
  must(s.trace.includes('反馈音：没全对'), 'the calm chord was not asked for');
  must(s.trace.includes('反馈音：答错'), 'the page handed in on did not sound wrong');
  must(s.notes > 0, 'nothing sounded after handing in');

  // 看每一小题: marks, the right answers shown, answers locked.
  await page.click(`${CARD} [data-ev="review"]`);
  s = await stop('review-last');
  must(!s.card, '看每一小题 did not put the card away');
  must(s.submit.word === '看成绩', `the button after handing in says ${s.submit.word}`);
  must(s.parts[0].mark === 'right' && s.parts[1].mark === 'wrong' && s.parts[last].mark === 'wrong', `part marks: ${JSON.stringify(s.parts.map((p) => p.mark))}`);
  must(s.options[script.right[last]].includes('right'), 'the blank part does not show its right answer');
  must(s.locked, 'the answers are not locked after handing in');
  const before = JSON.stringify(s.options);
  await page.click(option(Object.keys(s.options).find((k) => k !== script.right[last])), { force: true });
  await page.waitForTimeout(300);
  must(JSON.stringify((await look(page)).options) === before, 'a locked answer changed');
  await page.click(`${SEG} >> nth=1`);
  s = await stop('review-wrong');
  must(s.options[script.wrong].includes('wrong'), 'the wrong answer is not marked wrong');
  must(s.options[script.right[1]].includes('right'), 'the wrong part does not show its right answer');
  await page.click(SUBMIT);
  s = await stop('card-again');
  must(s.card, '看成绩 did not bring the card back');

  // Muted, 重做 and all right.
  await page.click(SOUND);
  await page.waitForTimeout(200);
  must(await page.getAttribute(SOUND, 'aria-pressed') === 'true', 'the sound button did not mute');
  const quiet = (await look(page)).notes;
  await page.click(`${CARD} [data-ev="redo"]`);
  s = await stop('redo');
  must(!s.card, '重做 left the card up');
  must(s.parts.every((p) => !p.done && !p.mark), `重做 left marks: ${JSON.stringify(s.parts)}`);
  must(Object.values(s.options).every((v) => !v.trim()), `重做 left answers: ${JSON.stringify(s.options)}`);
  must(!s.locked && s.submit.word === '提交', '重做 did not open the practice again');
  must(s.trace.slice(s.trace.lastIndexOf('重做')).some((t) => /作答 \(a\)/.test(t)), `重做 did not go back to the first part: ${s.trace.slice(-3).join(' / ')}`);
  for (let i = 0; i < parts; i++) {
    await page.click(option(script.right[i]));
    if (i < last) { await page.click(NEXT); await page.waitForTimeout(WAIT); }
  }
  s = await stop('all-answered');
  must(s.submit.ready, '提交 does not glow with every answer given');
  await page.click(SUBMIT);
  await page.waitForTimeout(300);
  must(!(await look(page)).ask, 'handing in with every answer given asked a question');
  await page.waitForTimeout(1400);
  s = await stop('card-full');
  must(s.card && s.card.score === '100%' && s.card.done === '100%', `the card after all right: ${JSON.stringify(s.card)}`);
  must(s.trace.includes('反馈音：全对'), 'the arpeggio was not asked for');
  must(s.notes === quiet, 'something sounded while muted');
  await page.click(SOUND);

  // 下一道.
  await page.click(`${CARD} [data-ev="next"]`);
  await page.waitForTimeout(1500);
  const went = await page.evaluate(() => window.lxEngine.opts.name);
  must(went && went !== name, `下一道 opened ${went}`);

  // A parent: locked, 看答案 shows every right answer.
  await page.evaluate((x) => { window.lxRun(x); window.lxRole('parent'); }, name);
  s = await stop('parent');
  must(s.submit.word === '看答案', `a parent's button says ${s.submit.word}`);
  must(s.locked, "a parent's answers are not locked");
  await page.click(option(script.right[0]), { force: true });
  await page.waitForTimeout(300);
  must(Object.values((await look(page)).options).every((v) => !v.includes('on')), 'a parent could answer');
  await page.click(SUBMIT);
  s = await stop('parent-reveal');
  must(!s.card, 'a parent got a result card');
  must(s.options[script.right[0]].includes('right'), '看答案 did not show the first right answer');
  await page.click(`${SEG} >> nth=${last}`);
  s = await stop('parent-last');
  must(s.options[script.right[last]].includes('right'), '看答案 did not show the last right answer');
  await page.evaluate(() => window.lxRole('child'));

  fails.push(...errors.map((e) => 'page error: ' + e));
  await close();
  return fails;
}

let failed = 0;
for (const [name, script] of Object.entries(SCRIPTS)) {
  if (only && name !== only) continue;
  const fails = await run(name, script);
  console.log(`${name} ${width}x${height}: ${fails.length ? 'FAIL' : 'ok'}`);
  fails.forEach((f) => console.log('  - ' + f));
  failed += fails.length ? 1 : 0;
}
process.exit(failed ? 1 : 0);
