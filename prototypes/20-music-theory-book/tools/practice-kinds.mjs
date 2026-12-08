// How the practice test answers on each kind of answer control, and how
// it reads what the control shows. A kind is found from the component
// the item chose for its answer placeholder:
//   list   a choice of options; a page has one point, the option's id
//   boxes  a choice's row of boxes under a score; a point is a box (its
//          index), ticked with one tap and crossed with two
//   fill   a fill-in; a point is a box (its id), written with the keys:
//          one key whose label is the whole answer (a chord's numeral),
//          else one key per character
//   place  a stave to write a note on; a point is an answer column (its
//          id, null for the first), answered with the note's sounding
//          name ('C♯3'): a tap on its line or space, then its
//          accidental key where the key signature does not give it
// Each kind gives a point's answer the way a child would, tries to change
// it (as on a locked control), picks a wrong answer for it, and says how
// a right answer is shown beside the child's.

export const ANSWER = '[data-ctl="answer"]';
export const SETTLE = 1100;
const MARKS = { tick: '✓', cross: '✗' };

// What the answer control on stage shows for each point of its page (by
// the point's item): the value given, that value's mark (right or
// wrong), the right answers shown; whether the control is locked; and
// the options or keys there are to answer with.
export const readAnswer = (page) => page.evaluate((MARKS) => {
  const E = window.lxEngine, a = E.inst.answer, id = E.componentOf('answer');
  if (!a) return { kind: 'none', points: {} };
  const st = a.getState(), root = document.querySelector('[data-ctl="answer"]');
  const markOf = (c) => (c === true ? 'right' : c === false ? 'wrong' : null);
  if (id === 'choice' && a.list) {
    const opts = [...root.querySelectorAll('.tl-ch-opt')];
    const on = opts.filter((o) => o.classList.contains('tl-ch-on')).map((o) => o.dataset.id);
    const mark = (v) => { const o = opts.find((x) => x.dataset.id === v); return !o ? null : o.classList.contains('tl-ch-wrong') ? 'wrong' : o.classList.contains('tl-ch-right') ? 'right' : null; };
    return {
      kind: 'list', locked: !!root.querySelector('.tl-ch-locked'), ids: opts.map((o) => o.dataset.id),
      points: { null: { value: on[0] ?? null, mark: on[0] ? mark(on[0]) : null, shown: opts.filter((o) => o.classList.contains('tl-ch-right')).map((o) => o.dataset.id) } }
    };
  }
  if (id === 'choice') {
    // The right mark is read from what is drawn under the box.
    const out = {};
    root.querySelectorAll('[data-index]').forEach((b) => {
      const i = Number(b.dataset.index), drawn = !!b.querySelector('.tl-ch-shown');
      out[i] = { value: st.values[i] || null, mark: markOf(st.checks[i]), shown: drawn && st.shown[i] ? [MARKS[st.shown[i]]] : [] };
    });
    return { kind: 'boxes', locked: !!st.locked, points: out };
  }
  if (id === 'fill') {
    // The right answer is read from what is drawn: after the box (or its
    // stack) in a sentence, inside the box in a row under a score.
    const out = {};
    root.querySelectorAll('.tl-fi-field').forEach((f) => {
      const k = f.dataset.id, at = f.parentNode.classList.contains('tl-fi-stack') ? f.parentNode : f;
      const after = at.nextElementSibling, tag = f.querySelector('.tl-fi-shown') || (after && after.classList.contains('tl-fi-shown') ? after : null);
      out[k] = { value: st.values[k] || null, mark: markOf(st.checks[k]), shown: tag ? [tag.textContent] : [] };
    });
    const keys = [...root.querySelectorAll('.tl-fi-key')].map((b) => b.dataset.key).filter((k) => k.startsWith('k:')).map((k) => k.slice(2));
    return { kind: 'fill', locked: !!st.locked && root.querySelector('.tl-fi').classList.contains('tl-fi-locked'), keys, points: out };
  }
  if (id === 'note-place') {
    // Notes are read as the stave draws them, each by the name it sounds.
    const c = a.c, out = {};
    c.answers.forEach((k, i) => {
      const info = c.info(k), r = c.revealed[k];
      out[k] = { value: info ? info.name : null, mark: markOf(c.verdict[k]), shown: r ? [c.describe(r.pos, r.acc).name] : [] };
      if (i === 0) out.null = out[k];
    });
    return { kind: 'place', locked: !!st.locked && c.host.classList.contains('tl-np-locked'), points: out };
  }
  return { kind: id, locked: !!st.locked, points: {} };
}, MARKS);

// How many keys' worth a fill-in's box holds now: one for a whole box
// that holds anything, else its characters.
const written = (page, item) => page.evaluate((k) => {
  const c = window.lxEngine.inst.answer.c;
  return (c.values[k] || []).length;
}, String(item));

// Where on screen a note goes on the stave's answer column, and the
// accidental key it needs there, if any.
const NAME = /^([A-G])(𝄫|♭|♮|♯|𝄪)?(-?\d)$/;
const spot = (page, item, value) => page.evaluate(([item, value, src]) => {
  const c = window.lxEngine.inst.answer.c, id = item === null || item === undefined ? c.answers[0] : String(item);
  const m = new RegExp(src).exec(value), v = c.toValue(m[1] + m[3]), pt = c.screenAt(c.cx[id], c.yOf(v.pos));
  const alter = { '𝄫': -2, '♭': -1, '♮': 0, '♯': 1, '𝄪': 2 }[m[2]] ?? 0, key = c.keyAlter[m[1]] || 0;
  return { x: pt.x, y: pt.y, has: !!c.values[id], acc: alter === key ? null : { '-2': 'dblflat', '-1': 'flat', '0': 'natural', '1': 'sharp', '2': 'dblsharp' }[String(alter)] };
}, [item, value, NAME.source]);

export const KINDS = {
  list: {
    give: (page, p, value) => page.click(`${ANSWER} .tl-ch-opt[data-id="${value}"]`),
    poke: async (page, p) => { await page.click(`${ANSWER} .tl-ch-opt[data-id="${p.accept[0]}"]`, { force: true }); await page.waitForTimeout(400); },
    wrong: (p, shown) => shown.ids.find((x) => !p.accept.includes(x)),
    shown: (v) => v
  },
  boxes: {
    give: async (page, p, value) => {
      const sel = `${ANSWER} [data-index="${p.item}"]`;
      await page.click(sel);
      if (value === 'cross') { await page.waitForTimeout(250); await page.click(sel); }
      await page.waitForTimeout(SETTLE);
    },
    poke: async (page, p) => { await page.click(`${ANSWER} [data-index="${p.item}"]`, { force: true }); await page.waitForTimeout(SETTLE); },
    wrong: (p) => (p.accept[0] === 'tick' ? 'cross' : 'tick'),
    shown: (v) => MARKS[v] || v
  },
  fill: {
    // Taps the box, deletes what is in it, then presses the key that is
    // the whole answer, or one key per character.
    give: async (page, p, value) => {
      await page.click(`${ANSWER} .tl-fi-field[data-id="${p.item}"]`);
      const had = await written(page, p.item);
      for (let i = 0; i < had; i++) await page.click(`${ANSWER} [data-key="back"]`);
      const whole = await page.$(`${ANSWER} [data-key="k:${value}"]`);
      if (whole) await whole.click();
      else for (const ch of String(value)) await page.click(`${ANSWER} [data-key="k:${ch}"]`);
      await page.waitForTimeout(300);
    },
    // The tray is folded away while locked, so the keyboard is tried: a
    // delete where the box holds something, a digit where it is empty.
    poke: async (page, p) => {
      const box = page.locator(`${ANSWER} .tl-fi-field[data-id="${p.item}"]`);
      const had = await written(page, p.item);
      await box.click({ force: true });
      await box.press(had ? 'Backspace' : '7');
      await page.waitForTimeout(300);
    },
    // A number one more than the right one; for answers written with
    // whole keys, a key that is not a right answer.
    wrong: (p, shown) => {
      if (/^\d+$/.test(p.accept[0])) { let n = Number(p.accept[0]) + 1; while (p.accept.includes(String(n))) n++; return String(n); }
      return shown.keys.find((k) => !p.accept.includes(k));
    },
    shown: (v) => v
  },
  place: {
    // Rubs out a note already there, taps the line or space, then
    // presses the accidental the note needs.
    give: async (page, p, value) => {
      let at = await spot(page, p.item, value);
      if (at.has) { await page.click(`${ANSWER} [data-key="erase"]`); await page.waitForTimeout(300); at = await spot(page, p.item, value); }
      await page.mouse.click(at.x, at.y);
      await page.waitForTimeout(300);
      if (at.acc) { await page.click(`${ANSWER} [data-key="acc:${at.acc}"]`); await page.waitForTimeout(300); }
    },
    // The keys are folded away while locked, so a tap on the stave is
    // tried, where the right note would go.
    poke: async (page, p) => {
      const at = await spot(page, p.item, p.accept[0]);
      await page.mouse.click(at.x, at.y);
      await page.waitForTimeout(500);
    },
    // The same line or space with another accidental: sharpened when the
    // right note has none, else without its accidental.
    wrong: (p) => { const m = NAME.exec(p.accept[0]); return m[2] ? m[1] + m[3] : m[1] + '♯' + m[3]; },
    shown: (v) => v
  }
};
