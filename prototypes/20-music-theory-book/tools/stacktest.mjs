// Checks the conclusion stack (a wheel on a glass panel) the way a child
// and a workflow would use it, on its demo page, in its tall board, its
// tablet strip and its phone strip:
// - the theme's constants reach the component: the page sets --th-*, the
//   panel is the theme's glass and a conclusion's ink is the glass's ink;
// - a first conclusion pushed without a flight, with motion allowed,
//   grows into view on its own within about a second (the wheel already
//   stands where it goes, so nothing else moves the frames);
// - pushing every conclusion with a flight: the flying copy only ever
//   gets nearer its place, has hardly moved at 100 ms, lands on it, and
//   the wheel ends turned to the newest, which stands in the middle at
//   its full size (a slip taller than a strip allows is shrunk to fit it)
//   with every other slip no bigger the farther it is;
// - the lines of a conclusion built on others: with it in focus, one
//   line from each of its sources' numbers to that source's ring on its
//   edge, swinging out to the left of the straight way on the tall board
//   and above it on a strip; none for a conclusion built on nothing;
//   drawn at once with reduced motion;
// - turning by mouse wheel, by mouse drag and by keyboard: the wheel comes
//   to rest on a conclusion, centred, and a drag is never a tap;
// - tapping a slip that is not in focus: one itemTap for that slip, and
//   the wheel turns to it; tapping the empty board: blankTap;
// - set: exactly the given slips, nothing moving;
// - the strips turn sideways; the page never scrolls sideways; no errors.
// Usage: node stacktest.mjs <width>
import { openPage } from './serve.mjs';

const [, , width = '1280'] = process.argv;
const { page, errors, close } = await openPage('components/conclusion-stack/demo.html', width, 1000);
const fails = [];
const check = (ok, what) => { if (!ok) fails.push(what); };
const events = (type, where) => page.evaluate(([t, w]) => window.tlEvents.filter((e) => e.type === t && (!w || e.where === w)), [type, where]);
const KEYS = ['wide', 'tablet', 'phone'];

// Where each slip of a stack stands: its middle, its size against its own
// full size (its width times its fit), opacity, and the view's middle.
const shape = (key) => page.evaluate((k) => {
  const s = window.tlStacks[k], v = s.view.getBoundingClientRect();
  return {
    axis: s.axis, p: s.p, focus: s.focusIndex(), order: s.order.slice(),
    mid: s.axis === 'y' ? v.top + v.height / 2 : v.left + v.width / 2,
    slips: s.order.map((id) => { const el = s.els[id], r = el.getBoundingClientRect(); return { id, c: s.axis === 'y' ? r.top + r.height / 2 : r.left + r.width / 2, k: r.width / el.offsetWidth / s.size[id].fit, a: Number(el.style.opacity) }; })
  };
}, key);
const centred = (sh, what) => {
  const f = sh.slips[sh.focus];
  check(Math.abs(f.c - sh.mid) < 2, `${what}: the slip in focus is ${Math.round(f.c - sh.mid)}px off the middle`);
  check(Math.abs(f.k - 1) < .02, `${what}: the slip in focus is not full size (${f.k.toFixed(2)})`);
  sh.slips.forEach((s, i) => { if (i !== sh.focus) check(s.k < f.k - .1, `${what}: slip ${i} is not smaller than the focus`); });
  for (let i = 0; i + 1 < sh.slips.length; i++) {
    const d0 = Math.abs(i - sh.focus), d1 = Math.abs(i + 1 - sh.focus);
    const near = d0 < d1 ? sh.slips[i].k : sh.slips[i + 1].k, far = d0 < d1 ? sh.slips[i + 1].k : sh.slips[i].k;
    if (d0 !== d1) check(near >= far - .001, `${what}: slip ${d0 < d1 ? i + 1 : i} is bigger than its neighbour nearer the focus`);
  }
};
// The lines a stack draws: which source to which conclusion, whether each
// starts on the source's number and ends on its ring, and how far it
// swings off the straight way between them on its outer side (left on a
// wheel that turns up and down, up on one that turns sideways).
const lines = (key) => page.evaluate((k) => {
  const s = window.tlStacks[k], box = s.lines.getBoundingClientRect();
  const mid = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  return [...s.lines.querySelectorAll('path')].map((p) => {
    const L = p.getTotalLength(), a = p.getPointAtLength(0), b = p.getPointAtLength(L);
    const from = p.dataset.from, to = p.dataset.to;
    const mark = mid(s.els[from].querySelector('.tl-cs-num, .tl-cs-seal')), ring = mid(s.els[to].querySelector(`.tl-cs-ref[data-ref="${from}"]`));
    const A = { x: box.left + a.x, y: box.top + a.y }, B = { x: box.left + b.x, y: box.top + b.y };
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    let n = { x: dy / len, y: -dx / len };
    if ((s.axis === 'y' && n.x > 0) || (s.axis === 'x' && n.y > 0)) n = { x: -n.x, y: -n.y };
    let bow = 0;
    for (let i = 1; i < 40; i++) { const q = p.getPointAtLength(L * i / 40); bow = Math.max(bow, (q.x - a.x) * n.x + (q.y - a.y) * n.y); }
    return { from, to, start: Math.hypot(A.x - mark.x, A.y - mark.y), end: Math.hypot(B.x - ring.x, B.y - ring.y), bow, alpha: Number(p.getAttribute('stroke-opacity')) };
  });
}, key);
const linked = async (key, want, what) => {
  const got = await lines(key), names = got.map((l) => l.from + '>' + l.to).sort();
  check(JSON.stringify(names) === JSON.stringify(want.slice().sort()), `${key} ${what}: lines ${JSON.stringify(names)}, want ${JSON.stringify(want)}`);
  got.forEach((l) => {
    check(l.start < 2.5, `${key} ${what}: the line ${l.from}>${l.to} starts ${l.start.toFixed(1)}px off the number`);
    check(l.end < 2.5, `${key} ${what}: the line ${l.from}>${l.to} ends ${l.end.toFixed(1)}px off its ring`);
    check(l.bow > 3, `${key} ${what}: the line ${l.from}>${l.to} does not swing out (${l.bow.toFixed(1)}px)`);
    check(l.alpha > .3, `${key} ${what}: the line ${l.from}>${l.to} is too faint (${l.alpha})`);
  });
  return got;
};

await page.emulateMedia({ reducedMotion: 'no-preference' });
await page.evaluate(() => window.scrollTo(0, 0));

// A first conclusion pushed without a flight grows into view by itself.
await page.evaluate(() => window.tlCmd.grow());
await page.waitForTimeout(1000);
const grown = await page.evaluate(() => Object.keys(window.tlStacks).map((k) => {
  const s = window.tlStacks[k], el = s.els[s.order[0]];
  return { k, n: s.order.length, a: el ? Number(el.style.opacity) : 0, seen: el ? getComputedStyle(el).visibility : 'none', ink: el ? getComputedStyle(el).color : '', glass: getComputedStyle(s.host.querySelector('.tl-cs-panel')).backgroundColor };
}));
grown.forEach((g) => check(g.n === 1 && g.a > .95 && g.seen === 'visible', `${g.k}: a first conclusion pushed without a flight is not shown after 1 s (opacity ${g.a}, ${g.seen})`));
const theme = await page.evaluate(() => { const s = getComputedStyle(document.documentElement); return { ink: s.getPropertyValue('--th-glass-ink').trim(), glass: s.getPropertyValue('--th-glass').trim() }; });
check(theme.ink === '#fbf8f3', `the page does not set the theme's constants (--th-glass-ink is "${theme.ink}")`);
check(grown.every((g) => g.ink === 'rgb(251, 248, 243)'), `a conclusion's ink is not the glass's ink (${grown.map((g) => g.ink).join(', ')})`);
check(grown.every((g) => g.glass === 'rgba(24, 18, 44, 0.86)'), `the panel is not the theme's glass (${grown.map((g) => g.glass).join(', ')})`);
console.log(`grow: ${grown.map((g) => `${g.k} opacity ${g.a} ${g.seen}`).join(', ')}`);
await page.evaluate(() => window.tlCmd.clear());

// Push every conclusion with a flight, sampling the first flight.
await page.evaluate(() => {
  window.tlSamples = [];
  const s = window.tlStacks.wide, t0 = performance.now();
  window.tlCmd.fly();
  const tick = () => {
    const f = s.flight; if (!f) return;
    const a = f.flyer.getBoundingClientRect(), b = f.el.getBoundingClientRect();
    window.tlSamples.push({ t: performance.now() - t0, d: Math.hypot(a.left + a.width / 2 - b.left - b.width / 2, a.top + a.height / 2 - b.top - b.height / 2) });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
await page.waitForTimeout(1200);
const samples = await page.evaluate(() => window.tlSamples);
check(samples.length > 20, `too few flight frames (${samples.length})`);
if (samples.length) {
  const d0 = samples[0].d, back = samples.filter((s, i) => i && s.d > samples[i - 1].d + 1).length;
  const at100 = samples.filter((s) => s.t <= 100).pop();
  check(back === 0, `the flying copy turned back ${back} times`);
  check(!at100 || (d0 - at100.d) / d0 < .06, `the flight moved ${at100 ? Math.round((d0 - at100.d) / d0 * 100) : '?'}% in its first 100 ms`);
  check(samples[samples.length - 1].d < 12, `the flight ended ${samples[samples.length - 1].d.toFixed(1)}px from its place`);
  console.log(`flight: ${samples.length} frames, ${Math.round(d0)}px, ${at100 ? Math.round((d0 - at100.d) / d0 * 100) : '?'}% at 100 ms, turned back ${back}`);
}
for (let i = 1; i < 6; i++) { await page.evaluate(() => window.tlCmd.fly()); await page.waitForTimeout(1000); }
check(!(await page.$('.tl-cs-flyer')), 'a flying copy was left behind');
let wide = await shape('wide');
check(wide.axis === 'y', 'the tall board does not turn up and down');
check(wide.order.length === 6 && wide.focus === 5, `after six pushes: ${wide.order.length} slips, focus ${wide.focus}`);
centred(wide, 'after pushing');
for (const k of ['tablet', 'phone']) {
  const sh = await shape(k);
  check(sh.axis === 'x', `the ${k} strip does not turn sideways`);
  centred(sh, `${k} strip`);
}

// The answer in focus is built on the fifth conclusion; the fifth on the
// third and fourth; the first on nothing.
for (const k of KEYS) await linked(k, ['c>a'], 'answer in focus');
await page.evaluate(() => window.tlCmd.focus5()); await page.waitForTimeout(900);
const fifth = {};
for (const k of KEYS) fifth[k] = await linked(k, ['m>c', 'g>c'], 'fifth in focus');
console.log('lines: ' + KEYS.map((k) => `${k} ${fifth[k].map((l) => `${l.from}>${l.to} out ${l.bow.toFixed(0)}px`).join(', ')}`).join('; '));
await page.evaluate(() => window.tlCmd.focus1()); await page.waitForTimeout(900);
for (const k of KEYS) await linked(k, [], 'first in focus');

// With reduced motion the lines are there the moment the stack is set.
await page.emulateMedia({ reducedMotion: 'reduce' });
await page.evaluate(() => window.tlCmd.all());
for (const k of KEYS) await linked(k, ['c>a'], 'reduced motion, set');
await page.evaluate(() => window.tlCmd.focus5());
for (const k of KEYS) await linked(k, ['m>c', 'g>c'], 'reduced motion, turned');
await page.emulateMedia({ reducedMotion: 'no-preference' });
await page.evaluate(() => window.tlCmd.all());
await page.waitForTimeout(300);

// Mouse wheel up two notches.
const view = await page.$eval('#board-wide .tl-cs-view', (v) => { const r = v.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, top: r.top, h: r.height }; });
await page.mouse.move(view.x, view.y);
await page.mouse.wheel(0, -140); await page.waitForTimeout(60); await page.mouse.wheel(0, -140);
await page.waitForTimeout(900);
wide = await shape('wide');
check(wide.focus === 3, `two wheel notches up rest on slip 3, not ${wide.focus}`);
check(Math.abs(wide.p - Math.round(wide.p)) < .001, 'the wheel did not come to rest on a conclusion');
centred(wide, 'after the wheel');

// A mouse drag down turns back; it is not a tap.
const taps0 = (await events('itemTap')).length;
await page.mouse.move(view.x, view.y);
await page.mouse.down();
for (let i = 1; i <= 12; i++) { await page.mouse.move(view.x, view.y + i * 10); await page.waitForTimeout(16); }
await page.waitForTimeout(150);
await page.mouse.up();
await page.waitForTimeout(900);
wide = await shape('wide');
check(wide.focus < 3, `a drag down did not turn the wheel back (focus ${wide.focus})`);
check((await events('itemTap')).length === taps0, 'a drag was taken for a tap');
centred(wide, 'after a drag');

// The keyboard turns one step.
await page.focus('#board-wide .tl-cs-view');
const before = wide.focus;
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(800);
wide = await shape('wide');
check(wide.focus === before + 1, `ArrowDown went from ${before} to ${wide.focus}`);

// A tap on the slip after the focus: one itemTap for it, and it comes to the middle.
const target = wide.slips[wide.focus + 1];
const at = await page.evaluate((id) => { const r = window.tlStacks.wide.els[id].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, target.id);
await page.mouse.click(at[0], at[1]);
await page.waitForTimeout(900);
const taps = (await events('itemTap', '电脑')).slice(taps0);
check(taps.length === 1 && taps[0].id === target.id, `a tap on ${target.id} gave ${JSON.stringify(taps.map((t) => t.id))}`);
wide = await shape('wide');
check(wide.order[wide.focus] === target.id, 'the tapped slip did not come to the middle');

// Set straight to two slips: nothing moving, turned to the last.
await page.evaluate(() => window.tlCmd.set2());
const set = await page.evaluate(() => { const s = window.tlStacks.wide; return { n: s.order.length, anim: !!s.anim || !!s.flight, p: s.p }; });
check(set.n === 2 && !set.anim && set.p === 1, `set: ${JSON.stringify(set)}`);
centred(await shape('wide'), 'after set');

// A tap on the empty board above the slips.
const blanks0 = (await events('blankTap', '电脑')).length;
await page.mouse.click(view.x, view.top + 8);
await page.waitForTimeout(200);
check((await events('blankTap', '电脑')).length === blanks0 + 1, 'a tap on the empty board was not blankTap');

const sideways = await page.evaluate(() => document.scrollingElement.scrollWidth > innerWidth + 1);
check(!sideways, 'the page scrolls sideways');
if (errors.length) fails.push('console: ' + errors.join(' / '));
console.log(`stack @${width}: ` + (fails.length ? 'FAIL ' + fails.join('; ') : 'PASS'));
await close();
process.exit(fails.length ? 1 : 0);
