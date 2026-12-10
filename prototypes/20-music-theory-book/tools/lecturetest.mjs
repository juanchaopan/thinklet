// Runs an item in the lecture prototype from start to end as a child
// would: presses 下一幕 whenever it glows, answers each turn from a script
// (wrong answers first where the script says so), goes back a scene once,
// taps a conclusion on the board once, skips one scene before it ends,
// and tries to tick an option before being asked. Checks:
// the components were loaded by their manifests with what they need
// (the score library and the fonts among them, or the list the item's
// script gives), and nothing came from another site; the question was
// read first with its text folded under the title; the question menu
// opens a layer over the whole screen with its panel inside the screen,
// lists the book unit by unit (each unit's heading with how many
// practices it has, its lecture and its practices, each a progress bar
// filled green as far as the child has got with it, a practice with
// "x/y" at its end, or the line that its practices are not done yet),
// writes on a bar's green at 4.5:1 or more, draws no tick, shows every
// practice never done as 0/y with no green, has only the current
// question's unit unfolded and the current question marked, every
// question of the unfolded unit can be touched once the list has slid
// it into view, unfolding another unit folds the first, it stays open
// while the stage replays the scene, and it closes on Esc; going back
// and tapping a conclusion replayed an earlier scene, and the tapped
// conclusion is the blank again there; while the child is asked in a
// scene not answered before, 下一幕 and the later segments cannot be
// pressed but going back can (a scene answered before and replayed may
// be left); the skip went on; wrong attempts gave a retry and then the
// demonstration; conclusions flew to the board and something folded
// into the board; a scene's leave steps ran only once 下一幕 was pressed,
// and what they put on the board was not there while the scene waited;
// a conclusion put up as a scene was left had stood on the board as its
// blank while the scene ran, and filled it; the board takes no room
// while it holds nothing, and otherwise shows what it holds: where it is
// given a view, as a list as long as they are while they fit and the
// whole view as a wheel when not, and covering its place otherwise;
// every slip standing inside the board is drawn, and only slips a wheel
// has turned past the board's edges are not; the question menu and
// close sit together at the top right; at the end 下一幕 is gone and
// replay has come, the lecture is recorded as watched and the question
// menu draws it full green; no errors.
// Run as a parent (the role `parent`), the title shows 预览, every turn
// shows its answer at once without asking (so nothing is answered and
// 下一幕 is never held), the question menu draws no progress, and nothing
// is recorded.
// At every stop it checks the screen is a film frame (nothing scrolls;
// every control on stage inside its region; in a region turned into a
// wheel, the one in focus; the regions painted in the order the layout
// writes them) and saves a screenshot.
// Where the answer is a row of boxes under a score (`marks`), the box
// asked about is the one the engine waits on, and its answers are the
// turn of that number: a tick is one tap on it, a cross two. Where the
// answer is a note written on a stave (`pad`), each answer is the note as
// written ('C3', 'F#4'): a tap on its line or space, then its accidental
// key when it has one. Where the answer is written with keys, each answer
// is a key's label ('4', 'IV'), pressed into the box the engine asked
// about, on whichever answering control has keys; an answer no key is
// labelled with ('12') is typed a character at a time. An option struck
// out while the options are checked cannot be ticked, so a question whose
// wrong options are all struck first has no wrong turn. The early tick is
// tried in the first scene going through items one by one that shows the
// options. A conclusion is tapped at the first stop from `tap` on where
// the board holds one that is not a blank; a turn asked again after a
// replay gives the script's last answers. A lecture runs for at most its
// script's `budget` (milliseconds; seven minutes unless it says).
// Usage: node lecturetest.mjs <width> <out dir> [item name] [height] [role]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { openLecture } from './lecture-serve.mjs';

const [width = '1280', out = 'shots', only, h, role] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const HEIGHT = Number(h) || (Number(width) < 600 ? 844 : 900);
const PARENT = role === 'parent';

const NEXT = '[data-ctl="next"] button', PREV = '[data-ctl="prev"] button', REPLAY = '[data-ctl="replay"] button';
const MENU = '[data-ctl="menu"] .st-qm-btn', LAYER = '[data-ctl="menu"] .st-qm-layer';
// What every lecture with a score loads; a script whose question has no
// score gives its own list (`needs`).
const NEEDED = ['sound', 'piano', 'stage-glass', 'abcjs', 'font-cormorant-garamond'];
const PUSH = 'conclude.push';
const ANSWERING = ['answer', 'boxes', 'blank'];
const ANSWERABLE = ANSWERING.map((c) => `[data-ctl="${c}"] [data-id], [data-ctl="${c}"] [data-index]`).join(', ');
const ACCIDENTAL = { '#': 'sharp', b: 'flat', n: 'natural', x: 'dblsharp', bb: 'dblflat' };
const BUDGET = 420000;

// Each turn lists the answers tried in order; the last one is repeated.
// `menu`, `back` and `tap` are the stops where the question menu is
// tried, 上一幕 is pressed and a conclusion is tapped.
const SCRIPTS = {
  'time-signatures': { turns: [['68'], ['78'], ['24']], wrong: false, back: 3, tap: 5, skip: null, fold: true, menu: 2 },
  'rewrite-time': { turns: [['b']], wrong: false, back: 2, tap: null, skip: null, fold: true, menu: null },
  'beats-and-values': { turns: [['4'], ['5', '8']], wrong: true, back: null, tap: 3, skip: null, fold: false, menu: 1 },
  'note-grouping': { turns: [['c']], wrong: false, back: 3, tap: 5, skip: null, fold: true, menu: 2 },
  'rests': { turns: [['tick'], ['tick', 'tick'], ['cross']], wrong: true, back: null, tap: 4, skip: null, fold: false, menu: 1, marks: true },
  'c-clef-notes': { turns: [['E'], ['B']], wrong: false, back: 3, tap: 6, skip: null, fold: true, menu: 2 },
  'enharmonics': { turns: [['Dbb'], ['Ebb']], wrong: false, back: 2, tap: 5, skip: null, fold: true, menu: 1 },
  'transposing-instruments': { turns: [['tick'], ['tick'], ['cross', 'cross'], ['cross'], ['cross']], wrong: true, back: null, tap: 4, skip: null, fold: false, menu: 1, marks: true },
  'clef-octaves': { turns: [['T'], ['F'], ['T', 'T']], wrong: true, back: 2, tap: null, skip: null, fold: true, menu: 1 },
  'key-signatures': { turns: [['alto'], ['bass']], wrong: false, back: 3, tap: 5, skip: null, fold: true, menu: 2 },
  'melody-keys': { turns: [['Amaj'], ['Gmin']], wrong: false, back: 3, tap: 5, skip: null, fold: true, menu: 2 },
  'complete-scale': { turns: [['E'], ['Fx']], wrong: false, back: 3, tap: 5, skip: null, fold: true, menu: 2 },
  'minor-clefs': { turns: [['alto'], ['treble']], wrong: false, back: 3, tap: 5, skip: null, fold: true, menu: 2 },
  'chromatic-scales': { turns: [['F', 'T'], ['T', 'T']], wrong: true, back: 2, tap: 4, skip: null, fold: true, menu: 1 },
  'degree-names': { turns: [['T'], ['T', 'T'], ['F', 'T']], wrong: true, back: 3, tap: 5, skip: null, fold: true, menu: 2 },
  'interval-names': { turns: [['m6'], ['d5'], ['P12']], wrong: false, back: 3, tap: 6, skip: null, fold: true, menu: 2 },
  'write-intervals': { turns: [['E5'], ['D3', 'C3'], ['G5']], wrong: false, back: 3, tap: 5, skip: null, fold: true, menu: 2, pad: true },
  'cadence-chords': { turns: [['I'], ['II', 'IV'], ['II'], ['V'], ['I']], wrong: true, back: 3, tap: 6, skip: null, fold: false, menu: 2 },
  'cadence-names': { turns: [['perfect', 'imperfect'], ['imperfect']], wrong: true, back: 3, tap: 5, skip: null, fold: true, menu: 2 },
  'chord-inversions': { turns: [['IVa'], ['IIb'], ['Ic']], wrong: false, back: 3, tap: 6, skip: null, fold: true, menu: 2 },
  'term-meanings': { turns: [['dying'], ['lively'], ['held']], wrong: false, back: 3, tap: 5, skip: null, fold: true, menu: 2, needs: ['sound', 'stage-glass', 'font-cormorant-garamond'] },
  'written-ornaments': { turns: [['turn'], ['lower']], wrong: false, back: 3, tap: 5, skip: null, fold: true, menu: 2 },
  'orchestra-instruments': { turns: [['F'], ['T', 'T', 'F'], ['T'], ['T'], ['T']], wrong: true, back: 3, tap: 5, skip: null, fold: true, menu: 2, needs: ['sound', 'stage-glass', 'font-cormorant-garamond'] },
  'score-reading': { turns: [['AC'], ['T', 'T', 'F'], ['T'], ['F'], ['F'], ['T'], ['cello'], ['2'], ['5'], ['12']], wrong: true, back: 3, tap: 5, skip: null, fold: true, menu: 2, budget: 1500000 },
  'count-demo': { turns: [['5', '4'], ['6']], wrong: true, back: null, tap: null, skip: '读题', fold: false, menu: 1 }
};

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
  let wheels = 0;
  Object.keys(L.where).forEach((name) => {
    const s = E.slots[name], r = L.where[name], reg = L.regions[r], top = L.topOf(r), wheel = !!(L.wheels[top] && L.wheels[top].active);
    if (wheel) wheels++;
    if (!s || getComputedStyle(s).display === 'none' || parseFloat(getComputedStyle(reg).opacity) < (wheel ? .95 : .3)) return;
    const a = s.getBoundingClientRect(), b = reg.getBoundingClientRect();
    if (!a.width || !a.height) return;
    if (a.left < b.left - 3 || a.right > b.right + 3 || a.top < b.top - 3 || a.bottom > b.bottom + 3) bad.push(`${name} outside its region ${r} (${Math.round(a.left)},${Math.round(a.top)}..${Math.round(a.right)},${Math.round(a.bottom)} of ${Math.round(b.left)},${Math.round(b.top)}..${Math.round(b.right)},${Math.round(b.bottom)})`);
  });
  const c = E.inst.board && E.inst.board.c;
  let board = '';
  if (c) {
    const slot = E.slots.board.getBoundingClientRect(), root = c.root.getBoundingClientRect();
    const reg = L.where.board ? L.regions[L.where.board].getBoundingClientRect() : null;
    if (!c.order.length) {
      board = 'none';
      if (slot.width || slot.height) bad.push(`board takes ${Math.round(slot.width)}x${Math.round(slot.height)} with nothing on it`);
    } else {
      board = c.given ? (c.list ? 'list' : 'wheel in its view') : 'covering its place';
      if (slot.width < 40 || slot.height < 40) bad.push('board has no room');
      const slips = c.order.map((id) => c.els[id]);
      const drawn = (e) => e.style.visibility !== 'hidden' && parseFloat(e.style.opacity || '1') > .05 && !e.classList.contains('tl-cs-landing');
      const inside = (e) => { const b = e.getBoundingClientRect(); return b.right > root.left + 2 && b.left < root.right - 2 && b.bottom > root.top + 2 && b.top < root.bottom - 2; };
      const missing = slips.filter((e) => !drawn(e) && inside(e)).length;
      if (missing) bad.push(`board leaves ${missing} of its ${c.order.length} slips undrawn inside it`);
      if (!slips.some(drawn)) bad.push('board draws none of its slips');
      if (c.given && c.list) {
        if (slips.some((e) => !drawn(e))) bad.push('board as a list does not draw every slip');
        const last = slips[slips.length - 1].getBoundingClientRect();
        if (last.bottom > root.bottom + 2 || last.right > root.right + 2) bad.push('board as a list does not hold its last slip');
        if (root.height > last.bottom - root.top + 2 * 10 + 4) bad.push(`board as a list is ${Math.round(root.height)} tall, more than its slips`);
      }
      if (c.given && !c.list && reg && Math.abs(root.height - reg.height) > 3 && Math.abs(root.width - reg.width) > 3) bad.push('board as a wheel in its view does not take all of it');
      if (!c.given && reg && (Math.abs(root.width - reg.width) > 3 || Math.abs(root.height - reg.height) > 3)) bad.push('board covering its place does not cover it');
      if (c.pending && !c.els[c.pending].classList.contains('tl-cs-pending')) bad.push('board\'s blank is not drawn as a blank');
    }
  }
  const m = E.slots.menu.getBoundingClientRect(), x = E.slots.close.getBoundingClientRect();
  if (m.left < innerWidth / 2 || x.left < m.left) bad.push('question menu and close are not together at the top right');
  const on = Object.keys(L.where).filter((n) => L.topOf(L.where[n]) === 'main');
  const v = L.cur.v;
  return { bad, scale: L.scaleOf('main'), screen: typeof v.when === 'string' ? v.when : 'default', on, wheels, board, blank: c ? c.pending : null };
});

// The conclusions the board holds, by path, without the blank; and the
// blank's.
const held = (page) => page.evaluate(() => { const b = window.lxEngine.inst.board; return b && b.c ? b.c.reached() : []; });
const blankOf = (page) => page.evaluate(() => { const b = window.lxEngine.inst.board; return b && b.c ? b.c.pending : null; });
// Whether the title shows the preview badge.
const previewShown = (page) => page.evaluate(() => { const b = document.querySelector('[data-ctl="title"] .st-qt-preview'); return !!b && !b.hidden && getComputedStyle(b).display !== 'none'; });

// What the open question menu shows, against what its units say it
// should: per unit its heading, its questions, each question's progress
// (how far its bar is filled green and its "x/y", written '40% 2/5', or
// '' with neither) and whether it says its practices are not done yet;
// the progress of the book's practices; the questions whose drawn green
// is not as wide as their bar says, those whose words read under 4.5:1
// on the green, and those that draw a tick; the units unfolded and the
// current question's unit; the marked question and its progress; the
// questions of the unfolded unit whose centre, once the list has slid
// them into view, is covered by something else; whether the layer
// covers the screen and the panel lies inside it.
const menuLook = (page) => page.evaluate(() => {
  const m = window.lxEngine.inst.menu, layer = document.querySelector('[data-ctl="menu"] .st-qm-layer');
  if (!layer || layer.hidden) return { open: false };
  const rgb = (s) => (String(s).match(/[\d.]+/g) || []).slice(0, 3).map(Number);
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const contrast = (a, b) => { const x = lum(rgb(a)), y = lum(rgb(b)); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const pctOf = (r) => { const f = r.querySelector('.st-qm-fill'); return f ? Math.round(parseFloat(f.style.width)) : 0; };
  const markOf = (r) => { const pct = pctOf(r), k = r.querySelector('.st-qm-mark'), text = k ? k.textContent.trim() : ''; return pct || text ? pct + '%' + (text ? ' ' + text : '') : ''; };
  const units = [...layer.querySelectorAll('.st-qm-unit')];
  const items = [...layer.querySelectorAll('.st-qm-item')];
  const groups = units.map((g) => ({
    head: g.querySelector('.st-qm-head').textContent.trim(),
    rows: [...g.querySelectorAll('.st-qm-item')].map((r) => r.querySelector('.st-qm-label').textContent.trim()),
    marks: [...g.querySelectorAll('.st-qm-item')].map(markOf),
    none: !!g.querySelector('.st-qm-none')
  }));
  const want = m.st.units.map((u) => {
    let k = 0;
    const rows = u.items.map((q) => (q.kind === 'practice' ? '练习 ' + ++k : '讲题'));
    const marks = u.items.map((q) => { const p = q.progress; return !p ? '' : p.total > 0 ? Math.round(((p.got || 0) / p.total) * 100) + '% ' + (p.got || 0) + '/' + p.total : p.done ? '100%' : ''; });
    return { head: String(u.no) + u.title + (k ? k + ' 道练习' : ''), rows, marks, none: !k };
  });
  const practices = items.filter((r) => r.getAttribute('data-id') !== '__stand-in' && /^练习/.test(r.querySelector('.st-qm-label').textContent)).map(markOf);
  // A folded unit's questions take no room, so bars are measured in the
  // unfolded one.
  const open = units.find((g) => g.classList.contains('st-qm-open'));
  const bars = (open ? [...open.querySelectorAll('.st-qm-item')] : []).filter((r) => {
    const f = r.querySelector('.st-qm-fill'), w = r.getBoundingClientRect().width;
    return f && w > 0 && Math.abs(f.getBoundingClientRect().width / w - pctOf(r) / 100) > .03;
  }).map((r) => r.getAttribute('aria-label'));
  const faint = items.filter((r) => {
    const f = r.querySelector('.st-qm-fill'); if (!f) return false;
    const fill = getComputedStyle(f).backgroundColor;
    return [...r.querySelectorAll('.st-qm-label, .st-qm-mark')].some((t) => contrast(getComputedStyle(t).color, fill) < 4.5 || parseFloat(getComputedStyle(t).opacity) < 1);
  }).map((r) => r.getAttribute('aria-label'));
  const ticks = items.filter((r) => r.querySelector('svg, .st-qm-done')).map((r) => r.getAttribute('aria-label'));
  const unfolded = units.map((g, i) => (g.classList.contains('st-qm-open') ? i : -1)).filter((i) => i >= 0);
  const here = m.st.units.findIndex((u) => u.items.some((q) => String(q.id) === String(m.st.current)));
  const rows = unfolded.length ? [...units[unfolded[0]].querySelectorAll('.st-qm-item')] : [];
  const covered = rows.filter((row) => {
    m.bring(row, false);
    const b = row.getBoundingClientRect(), hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    return !hit || !row.contains(hit);
  }).map((row) => row.getAttribute('aria-label'));
  const shade = layer.querySelector('.st-qm-shade').getBoundingClientRect(), panel = layer.querySelector('.st-qm-panel').getBoundingClientRect();
  const marked = layer.querySelector('[aria-current="true"]');
  return {
    open: true, groups, want, practices, bars, faint, ticks, unfolded, here, rows: rows.length, covered,
    marked: marked ? marked.getAttribute('data-id') : null, markedMark: marked ? markOf(marked) : null, current: String(m.st.current),
    covers: shade.left <= 0 && shade.top <= 0 && shade.right >= innerWidth && shade.bottom >= innerHeight,
    inside: panel.left >= 0 && panel.top >= 0 && panel.right <= innerWidth && panel.bottom <= innerHeight
  };
});

// Opens the question menu and checks what it lists, that it covers the
// stage and that unfolding another unit folds the first; then has the
// stage replay the scene while the layer is open, checks it is still
// open, closes it with Esc and waits until the replayed scene is over
// again. A book with one item leaves the menu unpressable, so its unit is
// given a stand-in practice for the check and the menu its own units
// back after.
async function menuOnTop(page) {
  const bad = [];
  const own = await page.evaluate(() => {
    const m = window.lxEngine.inst.menu, s = { units: m.st.units, current: m.st.current };
    const n = s.units.reduce((a, u) => a + u.items.length, 0);
    if (n < 2) m.call('questions.set', { units: s.units.map((u, i) => (i ? u : Object.assign({}, u, { items: u.items.concat([{ id: '__stand-in', kind: 'practice', title: '（测试用的练习）' }]) }))) });
    return s;
  });
  await page.click(MENU);
  await page.waitForTimeout(500);
  const r = await menuLook(page);
  if (!r.open) bad.push('the question menu did not open');
  else {
    if (JSON.stringify(r.groups) !== JSON.stringify(r.want)) bad.push(`question menu shows ${JSON.stringify(r.groups)}, its units say ${JSON.stringify(r.want)}`);
    if (PARENT && r.practices.some((k) => k)) bad.push(`a parent's question menu draws progress on practices: ${JSON.stringify(r.practices)}`);
    if (!PARENT && !r.practices.every((k) => /^0% 0\/[1-9]\d*$/.test(k))) bad.push(`practices never done are not 0/y with no green: ${JSON.stringify(r.practices)}`);
    if (r.bars.length) bad.push('question menu bars filled to the wrong width: ' + r.bars.join(', '));
    if (r.faint.length) bad.push('question menu words read under 4.5:1 on the green: ' + r.faint.join(', '));
    if (r.ticks.length) bad.push('question menu draws ticks: ' + r.ticks.join(', '));
    if (r.marked !== r.current) bad.push(`question menu marks ${r.marked}, the current question is ${r.current}`);
    if (JSON.stringify(r.unfolded) !== JSON.stringify([r.here])) bad.push(`question menu opens with units ${JSON.stringify(r.unfolded)} unfolded, not only the current one ${r.here}`);
    if (r.covered.length) bad.push('question menu questions covered: ' + r.covered.join(', '));
    if (!r.covers) bad.push('the question menu does not cover the whole screen');
    if (!r.inside) bad.push('the question menu panel is not inside the screen');
    const other = r.here === 0 ? 1 : 0;
    if (r.groups.length > 1) {
      await page.evaluate((i) => { const m = window.lxEngine.inst.menu; m.bring(m.units()[i], false); }, other);
      await page.waitForTimeout(300);
      await page.click(`${LAYER} .st-qm-head >> nth=${other}`);
      await page.waitForTimeout(700);
      const u = await menuLook(page);
      if (JSON.stringify(u.unfolded) !== JSON.stringify([other])) bad.push(`tapping unit ${other} leaves units ${JSON.stringify(u.unfolded)} unfolded`);
      if (u.covered.length) bad.push('questions of the unit unfolded by a tap covered: ' + u.covered.join(', '));
      if (u.bars.length) bad.push('bars in the unit unfolded by a tap filled to the wrong width: ' + u.bars.join(', '));
    }
    const before = await page.evaluate(() => window.lxTrace.filter((x) => x.kind === 'scene').length);
    await page.evaluate(() => { const E = window.lxEngine; E.go(E.cursor.g, 'back'); });
    await page.waitForTimeout(800);
    const replayed = await page.evaluate((n) => window.lxTrace.filter((x) => x.kind === 'scene').length > n, before);
    if (!replayed) bad.push('the scene was not replayed for the question menu check');
    else if (!(await menuLook(page)).open) bad.push('the question menu closed as the stage replayed the scene');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    if (!(await page.$eval(LAYER, (p) => p.hidden))) bad.push('Esc did not close the question menu');
    try { await page.waitForSelector(NEXT + '.st-ready', { timeout: 90000 }); } catch { bad.push('the replayed scene did not end'); }
    await page.waitForTimeout(400);
    console.log(`  menu: ${r.groups.length} units, ${r.rows} questions in the current unit, ${r.covered.length} covered, practices drawn ${[...new Set(r.practices)].join(' | ') || 'with nothing'}; ${replayed ? 'open through a replay' : 'no replay'}`);
  }
  await page.evaluate((s) => window.lxEngine.inst.menu.call('questions.set', s), own);
  return bad;
}

// The trace between a leave and the next scene (or the end): the calls a
// scene's leave steps made, and whether 下一幕 was pressed before it.
function leaves(trace) {
  const out = [];
  trace.forEach((x, i) => {
    if (x.kind !== 'nav' || !x.text.startsWith('离开这一幕')) return;
    let j = i + 1;
    while (j < trace.length && trace[j].kind !== 'scene' && trace[j].kind !== 'done') j++;
    const calls = trace.slice(i + 1, j).filter((y) => y.kind === 'call' && y.text.includes(PUSH)).length;
    let k = i - 1;
    while (k >= 0 && trace[k].kind !== 'scene' && !(trace[k].kind === 'nav' && trace[k].text === '点了「下一幕」')) k--;
    const pressed = k >= 0 && trace[k].kind === 'nav';
    const hurried = !pressed && k >= 0 && trace[k].text.includes('跳过');
    out.push({ text: x.text, calls, pressed, hurried, last: j < trace.length && trace[j].kind === 'done' });
  });
  return out;
}

// Gives one answer the way a child would: taps the option, the key (or
// the keys of its characters, one after another), the box asked about
// (once for a tick, twice for a cross), or the line or space of the note
// on the stave and then its accidental key.
async function answer(page, script, box, value) {
  if (script.marks) {
    const sel = `[data-ctl="answer"] [data-index="${box}"]`;
    await page.click(sel);
    if (value === 'cross') { await page.waitForTimeout(250); await page.click(sel); }
    return;
  }
  if (script.pad) {
    const m = /^([A-G])(bb|b|n|#|x)?(-?\d)$/.exec(value);
    const at = await page.evaluate((plain) => {
      const c = window.lxEngine.inst.pad.c, id = c.cur || c.answers[0], v = c.toValue(plain);
      const p = c.screenAt(c.cx[id], c.yOf(v.pos));
      return [p.x, p.y];
    }, m[1] + m[3]);
    await page.mouse.click(at[0], at[1]);
    if (m[2]) { await page.waitForTimeout(300); await page.click(`[data-ctl="pad"] [data-key="acc:${ACCIDENTAL[m[2]]}"]`); }
    return;
  }
  const waiting = await page.evaluate(() => window.lxEngine.waiting && window.lxEngine.waiting.control);
  const ctl = ANSWERING.includes(waiting) ? waiting : 'answer';
  if (!(await page.$(`[data-ctl="${ctl}"] [data-key]`))) { await page.click(`[data-ctl="${ctl}"] [data-id="${value}"]`); return; }
  const whole = `[data-ctl="${ctl}"] [data-key="k:${value}"]`;
  if (await page.$(whole)) { await page.click(whole); return; }
  for (const ch of String(value)) { await page.click(`[data-ctl="${ctl}"] [data-key="k:${ch}"]`); await page.waitForTimeout(200); }
}

// Whether the options are on stage to be tapped.
const optionsShown = async (page) => { const e = await page.$('[data-ctl="answer"] [data-id], [data-ctl="answer"] [data-index]'); return !!e && (await e.isVisible()); };

async function runOne(name) {
  const { page, errors, close } = await openLecture('lecture.html', width, HEIGHT);
  const fails = [];
  const script = SCRIPTS[name];
  const tag = PARENT ? '-parent' : '';
  await page.evaluate((n) => window.lxRun(n), name);
  if (PARENT) await page.evaluate(() => window.lxRole('parent'));
  await page.waitForTimeout(300);
  if ((await previewShown(page)) !== PARENT) fails.push(PARENT ? 'a parent does not see 预览 by the title' : "the child's title shows 预览");
  const loaded = await page.evaluate(() => LessonComponents.ids());
  (script.needs || NEEDED).forEach((n) => { if (!loaded.includes(n)) fails.push(`component ${n} was not loaded with the components that need it`); });
  await page.evaluate(() => window.lxEngine.bar.call('narrate.rate', 1.4));
  let stops = 0, wentBack = false, tapped = false, skipped = false, triedEarly = false, waitsSeen = 0, attempt = 0, turn = 0, minScale = 9, screen = '', titleChecked = false, gateChecked = false, wheelStops = 0, menuChecked = false, landedLate = 0, filled = 0, blankStops = 0, held0 = 0;
  const stages = new Set(), boards = new Set(), triedBox = {};
  const tr = () => page.evaluate(() => window.lxTrace.map((x) => x.kind + '|' + x.text));
  const sceneCount = () => page.evaluate(() => window.lxTrace.filter((x) => x.kind === 'scene' || x.kind === 'done').length);
  const opened = () => page.$eval('.st-qt-more', (m) => !m.hidden);
  const t0 = Date.now();
  while (Date.now() - t0 < (script.budget || BUDGET)) {
    const t = await tr();
    if (t.some((x) => x.startsWith('done|'))) break;
    if (t.some((x) => x.startsWith('error|'))) { fails.push('trace error: ' + t.filter((x) => x.startsWith('error|')).join(' / ')); break; }
    const scenes = t.filter((x) => x.startsWith('scene|'));
    const now = scenes.length ? scenes[scenes.length - 1] : '';
    if (!titleChecked && now.includes('读题') && !now.includes('跳过')) {
      titleChecked = true;
      await page.waitForTimeout(700);
      if (await opened()) fails.push('the question text unfolded by itself while the question was read');
    }
    if (script.skip && !skipped && now.includes(script.skip) && !now.includes('跳过')) {
      skipped = true;
      await page.waitForTimeout(800);
      if (await page.$eval(NEXT, (b) => b.disabled)) fails.push('下一幕 could not skip a running scene');
      else await page.click(NEXT);
      continue;
    }
    if (!triedEarly && now.includes('一项一项地对') && (await optionsShown(page))) {
      triedEarly = true;
      await page.waitForTimeout(600);
      if (await opened()) fails.push('the question text was unfolded after reading');
      const before = (await tr()).filter((x) => x.includes('answer.given')).length;
      const inert = await page.$eval('[data-ctl="answer"]', (s) => s.inert);
      const at = await page.$eval(ANSWERABLE, (e) => { const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
      await page.mouse.click(at[0], at[1]);
      await page.waitForTimeout(1100);
      const after = (await tr()).filter((x) => x.includes('answer.given')).length;
      if (!inert || after > before) fails.push('an option could be ticked before the question was asked');
      continue;
    }
    const settled = t.filter((x) => x.startsWith('act|') && (x.includes('答对了') || x.includes('，演示'))).length;
    if (settled > turn) { turn = settled; attempt = 0; }
    const waits = t.filter((x) => x.startsWith('act|等孩子')).length;
    if (waits > waitsSeen) {
      waitsSeen = waits;
      if (PARENT) fails.push('a parent was asked to answer: ' + t.filter((x) => x.startsWith('act|等孩子')).pop());
      let value, box = null;
      if (script.marks) {
        box = await page.evaluate(() => Number(window.lxEngine.waiting && window.lxEngine.waiting.item));
        const tries = script.turns[box] || [], n = triedBox[box] || 0;
        triedBox[box] = n + 1;
        value = tries[Math.min(n, tries.length - 1)];
      } else {
        const tries = script.turns[Math.min(turn, script.turns.length - 1)] || [];
        value = tries[Math.min(attempt, tries.length - 1)];
        attempt++;
      }
      await page.waitForTimeout(500);
      const answeredBefore = await page.evaluate(() => { const E = window.lxEngine; return !!E.done[E.cursor.g]; });
      if (!answeredBefore && !(await page.$eval(NEXT, (b) => b.disabled))) fails.push('下一幕 was not held while the child was asked');
      if (!gateChecked && !answeredBefore) {
        gateChecked = true;
        const segs = await page.$$eval('.st-ps-seg', (bs) => bs.map((b) => ({ cur: b.getAttribute('aria-current') === 'true', off: b.disabled })));
        const cur = segs.findIndex((s) => s.cur);
        if (segs.slice(cur + 1).some((s) => !s.off)) fails.push('a later segment could be picked while the child was asked');
        if (segs.slice(0, cur).some((s) => s.off)) fails.push('an earlier segment could not be picked while the child was asked');
        if (await page.$eval(PREV, (b) => b.disabled)) fails.push('上一幕 was held while the child was asked');
      }
      await answer(page, script, box, value);
      continue;
    }
    if (PARENT && (await page.$eval(NEXT, (b) => !b.hidden && b.disabled))) held0++;
    if (await page.$(NEXT + '.st-ready')) {
      stops++;
      await page.waitForTimeout(900);
      const f = await frame(page);
      minScale = Math.min(minScale, f.scale); screen = f.screen; stages.add(f.on.join('+') || '(empty)');
      if (f.board) boards.add(f.board + (f.blank ? ' with a blank' : ''));
      if (f.blank) blankStops++;
      if (f.wheels) wheelStops++;
      f.bad.forEach((b) => fails.push(`stop ${stops}: ${b}`));
      await page.screenshot({ path: join(out, `${name}-${width}x${HEIGHT}${tag}-${String(stops).padStart(2, '0')}.png`) });
      if (script.menu && !menuChecked && stops === script.menu) {
        menuChecked = true;
        (await menuOnTop(page)).forEach((b) => fails.push(`stop ${stops}: ${b}`));
      }
      if (script.back && !wentBack && stops === script.back) {
        wentBack = true;
        const before = (await tr()).filter((x) => x.startsWith('scene|')).length;
        await page.click(PREV);
        await page.waitForTimeout(1200);
        if ((await tr()).filter((x) => x.startsWith('scene|')).length <= before) fails.push('上一幕 did not replay a scene');
        continue;
      }
      if (script.tap && !tapped && stops >= script.tap && (await held(page)).length) {
        tapped = true;
        const before = (await tr()).filter((x) => x.startsWith('scene|')).length;
        const slip = await page.evaluate(() => { const s = window.lxEngine.inst.board.c, first = s.reached()[0]; s.focus(first); return first; });
        await page.waitForTimeout(900);
        const at = await page.$eval(`.tl-cs-slip[data-id="${slip}"]`, (e) => { const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
        await page.mouse.click(at[0], at[1]);
        await page.waitForTimeout(1200);
        const t2 = await tr();
        if (!t2.some((x) => x.startsWith('nav|点了一项'))) fails.push('tapping a conclusion did not go to its scene');
        if (t2.filter((x) => x.startsWith('scene|')).length <= before) fails.push('tapping a conclusion did not replay its scene');
        if ((await blankOf(page)) !== slip) fails.push(`the tapped conclusion is not the blank again where it began (blank: ${await blankOf(page)})`);
        await page.screenshot({ path: join(out, `${name}-${width}x${HEIGHT}${tag}-tap.png`) });
        continue;
      }
      const waited = await held(page), blank = await blankOf(page), seen = await sceneCount();
      await page.click(NEXT);
      try {
        await page.waitForFunction((n) => window.lxTrace.filter((x) => x.kind === 'scene' || x.kind === 'done').length > n, seen, { timeout: 15000 });
      } catch { fails.push(`after next ${stops}: the next scene did not come`); }
      await page.waitForTimeout(250);
      const now2 = await held(page), came = now2.filter((p) => !waited.includes(p));
      if (came.length) landedLate++;
      came.filter((p) => p !== blank).forEach((p) => fails.push(`after next ${stops}: ${p} came up without standing as its blank first`));
      if (blank && came.includes(blank)) filled++;
      await page.waitForTimeout(600);
      const g = await frame(page);
      g.bad.filter((b) => b.startsWith('board')).forEach((b) => fails.push(`after next ${stops}: ${b}`));
      continue;
    }
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(1400);
  const trace = await page.evaluate(() => window.lxTrace);
  await page.screenshot({ path: join(out, `${name}-${width}x${HEIGHT}${tag}-end.png`) });
  const kinds = (k) => trace.filter((x) => x.kind === k).map((x) => x.text);
  if (!trace.some((x) => x.kind === 'done')) fails.push('lecture did not finish');
  if (await page.$eval(REPLAY, (b) => b.hidden)) fails.push('replay did not come at the end');
  if (!(await page.$eval(NEXT, (b) => b.hidden))) fails.push('下一幕 was still there after the last scene');
  if (!kinds('scene')[0] || !kinds('scene')[0].includes('读题')) fails.push('the question was not read first');
  const acts = kinds('act');
  if (script.wrong && !PARENT) {
    if (!acts.some((a) => a.includes('第 1 次答错') && a.includes('再答一次'))) fails.push('no retry after the first wrong answer');
    if (!acts.some((a) => a.includes('第 2 次答错') && a.includes('演示'))) fails.push('no demo after the second wrong answer');
  }
  const shown = acts.filter((a) => a.startsWith('家长看：')).length;
  if (PARENT) {
    if (!shown) fails.push('no answer turn showed its answer at once for a parent');
    if (held0) fails.push(`下一幕 was held ${held0} times for a parent`);
    if (acts.some((a) => a.includes('答错') || a.includes('答对了'))) fails.push('a parent answered');
  }
  if (script.back && !kinds('nav').some((n) => n.startsWith('回到上一幕'))) fails.push('上一幕 was not pressed');
  if (script.skip && !kinds('scene').some((n) => n.includes('跳过'))) fails.push('no scene was skipped');
  if (script.menu && !menuChecked) fails.push('the question menu was not tried');
  if (script.tap && !tapped) fails.push('no conclusion was tapped');
  const flights = kinds('call').filter((c) => c.includes('飞过来'));
  if (!flights.length) fails.push('no conclusion flew to the board');
  const folds = kinds('call').filter((c) => c.includes('下台：飞向'));
  if (script.fold && !folds.length) fails.push('nothing folded into the board');
  const left = leaves(trace);
  left.filter((l) => !l.pressed && !l.hurried && !l.last).forEach((l) => fails.push(`${l.text} ran before 下一幕 was pressed`));
  if (!left.some((l) => l.pressed && l.calls)) fails.push('no conclusion went up as a scene was left');
  if (!landedLate) fails.push('no conclusion came onto the board after 下一幕 was pressed');
  if (!filled) fails.push('no blank was filled by its conclusion as a scene was left');
  if (!script.skip && !boards.has('none')) fails.push('the board was never seen empty and gone');
  const end = await frame(page);
  end.bad.forEach((b) => fails.push('end: ' + b));

  // What is recorded, and the question menu after the last scene: the
  // lecture watched to the end drawn full green with no numbers, its
  // words readable on the green; nothing for a parent.
  await page.waitForTimeout(600);
  const records = await page.evaluate(() => JSON.parse(JSON.stringify(window.lxRecords || {})));
  if (PARENT && Object.keys(records).length) fails.push('a parent was recorded: ' + JSON.stringify(records));
  if (!PARENT && !(records[name] && records[name].watched === true)) fails.push('the lecture was not recorded as watched: ' + JSON.stringify(records[name]));
  if (!(await page.$eval(MENU, (b) => b.disabled))) {
    await page.click(MENU);
    await page.waitForTimeout(700);
    const r = await menuLook(page);
    await page.screenshot({ path: join(out, `${name}-${width}x${HEIGHT}${tag}-menu-end.png`) });
    if (!r.open) fails.push('the question menu did not open at the end');
    else {
      if (r.markedMark !== (PARENT ? '' : '100%')) fails.push(`the question menu draws this lecture "${r.markedMark}" at the end`);
      if (JSON.stringify(r.groups) !== JSON.stringify(r.want)) fails.push(`question menu at the end shows ${JSON.stringify(r.groups)}, its units say ${JSON.stringify(r.want)}`);
      if (r.bars.length) fails.push('question menu bars at the end filled to the wrong width: ' + r.bars.join(', '));
      if (r.faint.length) fails.push('question menu words at the end read under 4.5:1 on the green: ' + r.faint.join(', '));
      if (r.ticks.length) fails.push('question menu at the end draws ticks: ' + r.ticks.join(', '));
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
  }

  console.log(`${name} @${width}x${HEIGHT}${PARENT ? ' as a parent' : ''} (${screen}): ${stops} stops (${blankStops} with a blank), ${kinds('scene').length} scenes, ${kinds('say').length} lines, ${PARENT ? shown + ' answers shown at once, ' : ''}${flights.length} flights, ${folds.length} folds, ${left.filter((l) => l.pressed).length} scenes left by 下一幕 with ${left.reduce((a, l) => a + l.calls, 0)} conclusions, ${filled} blanks filled, ${wheelStops} stops with a wheel, smallest main scale ${Math.round(minScale * 100)}%, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  console.log('  main holds: ' + [...stages].join(' | '));
  console.log('  board: ' + [...boards].join(' | '));
  if (errors.length) fails.push('console: ' + errors.join(' / '));
  console.log(fails.length ? '  FAIL ' + fails.join('; ') : '  PASS');
  await close();
  return fails.length === 0;
}

let ok = true;
for (const name of Object.keys(SCRIPTS)) if (!only || only === name) ok = (await runOne(name)) && ok;
process.exit(ok ? 0 : 1);
