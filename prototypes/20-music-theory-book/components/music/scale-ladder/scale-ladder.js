/* ============================================================
   Scale ladder component. One scale drawn as a ladder: rung heights
   follow semitones, so tones and semitones are visible as distance.
   Inputs: tonic ('Eb', 'F#'), scale ('major' | 'natural minor' |
   'harmonic minor' | 'melodic minor'), from, to (degrees, default
   1..8), chords (degrees whose triads stand as columns, e.g. [1, 2, 4,
   5]), words (the names of a chord's notes written beside its column:
   {root, third, fifth}), mode ('lecture' | 'practice'), playable,
   compact, caption.
   Commands: highlight, label, steps, count, mask, reveal, chord, stand,
   cross, voice, playChords, key, spotlight, caption, play, stop, clear.
   Events (via onEvent): rungTap, blankTap, countStep, playStart,
   playEnd, standEnd, chordsEnd. Sound goes through the injected source,
   lectures only.
   Its look is scale-ladder.css; colours come from the theme constants
   (--th-<name>) set on the page or stage around the ladder.

   Chord columns stand to the right of the ladder, in place of the
   degrees' technical names, one per chord, its numeral under it. A
   column has a dot on every rung that holds one of its three notes
   (the same letter an octave up or down included); the root's dot is
   the largest. A column is hidden until it is stood: the column rises
   and its root, 3rd and 5th come one by one, a third apart, each
   sounding, then together. Crossing rungs lays a beam from each of
   those rungs across the columns: every column with a dot on all of
   them lights, the others dim. Voicing a chord names its dots (root,
   third, fifth) beside its column, rings the dot of its lowest note and
   adds the inversion to its numeral: a with the root lowest, b with the
   third, c with the fifth. Chords played in turn light their columns as
   they sound.

   When it does not fit: fit(view) gives the most room it may take,
   {width, height} in its own pixels (null: its own size again). Where
   the columns are wider than the room beside the ladder, they get
   narrower, then the degree numerals on the left go, then the left
   column gets thinner, then the ladder itself. A ladder taller than
   the view first gets smaller, its rungs closer and its cards and names
   smaller, down to MIN_SHRINK of its size. Still too tall, it slides up
   and down inside the view, keeping the step in play (held, counted,
   played, spotlit, captioned) in the middle; a drag slides it and it
   comes to rest with a rung in the middle; an edge with more rungs
   beyond it fades.
   ============================================================ */
function ScaleLadder(host, options) {
  this.host = host;
  this.o = Object.assign({ tonic: 'C', scale: 'major', from: 1, to: 8, chords: [], words: null, mode: 'lecture', playable: false, compact: false, caption: '', sound: null, onEvent: function () {} }, options);
  this.o.chords = [].concat(this.o.chords || []).map(Number);
  this.o.words = Object.assign({ root: 'R', third: '3', fifth: '5' }, this.o.words);
  this.held = {};
  this.masked = { name: {}, numeral: {}, technical: {} };
  this.suffix = {};
  this.marks = [];
  this.stood = {};
  this.crossed = null;
  this.voiced = null;
  this.descending = false;
  this.timers = [];
  this.tapTimers = [];
  this.voices = [];
  this.view = null;
  this.viewKey = '';
  this.interest = null;
  this.build();
}
ScaleLadder.LETTERS = 'CDEFGAB';
ScaleLadder.NATURAL = [0, 2, 4, 5, 7, 9, 11];
ScaleLadder.PATTERNS = {
  'major': [0, 2, 4, 5, 7, 9, 11],
  'natural minor': [0, 2, 3, 5, 7, 8, 10],
  'harmonic minor': [0, 2, 3, 5, 7, 8, 11],
  'melodic minor': [0, 2, 3, 5, 7, 9, 11]
};
ScaleLadder.TECHNICAL = ['Tonic', 'Supertonic', 'Mediant', 'Subdominant', 'Dominant', 'Submediant'];
ScaleLadder.ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
// A chord's notes by their distance in degrees from its root, and the
// letter its numeral takes when that note is the lowest.
ScaleLadder.ROLES = { 0: 'root', 2: 'third', 4: 'fifth' };
ScaleLadder.INVERSION = { root: 'a', third: 'b', fifth: 'c' };
ScaleLadder.ACC_WORD = { '2': ' double sharp', '1': ' sharp', '-1': ' flat', '-2': ' double flat' };
ScaleLadder.ACC_TEXT = { '2': '𝄪', '1': '♯', '-1': '♭', '-2': '𝄫' };
ScaleLadder.TAP_FADE_MS = 2000;
ScaleLadder.MOVE_MS = 600;
// Within a view the ladder shrinks to no less than this share of its size.
ScaleLadder.MIN_SHRINK = .75;
// A column standing: it rises, then each note of the chord comes this
// far apart and sounds, then the three sound together for this long.
ScaleLadder.RISE_MS = 450;
ScaleLadder.NOTE_MS = 420;
ScaleLadder.NOTE_MS_STILL = 150;
ScaleLadder.TOGETHER_S = 1.3;
// Chords played in turn: each sounds this long, lighting its column.
ScaleLadder.CHORD_S = 1.15;
// The strip under the columns that holds their numerals.
ScaleLadder.FOOT = 30;
// The narrowest a column gets while the numerals on the left stay, the
// narrowest it gets at all, and the narrowest the ladder gets to leave
// the columns room (its cards still hold a name with its accidental).
ScaleLadder.COL_MIN = 26;
ScaleLadder.COL_LEAST = 20;
ScaleLadder.LAD_LEAST = 72;

ScaleLadder.parseTonic = function (t) {
  var L = ScaleLadder.LETTERS.indexOf(t.charAt(0).toUpperCase());
  var rest = t.slice(1), acc = 0;
  for (var i = 0; i < rest.length; i++) { var c = rest.charAt(i); if (c === '#' || c === '♯') acc++; else if (c === 'b' || c === '♭') acc--; }
  return { L: L, acc: acc };
};
ScaleLadder.still = function () { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; };
// A degree's place in the octave, 0 for the tonic.
ScaleLadder.step = function (d) { return ((d - 1) % 7 + 7) % 7; };

// A window onto a strip longer than it, moved along one axis with
// transforms: `parts` move together, `snap` picks where a drag comes to
// rest. An edge with more beyond it fades (--slide-a, --slide-b on the
// window). The owner passes its pointer events to grab, drag and drop,
// and treats a press that never dragged as a tap.
ScaleLadder.Slide = function (win, parts, axis, snap) {
  this.win = win; this.parts = parts; this.y = axis === 'y'; this.snap = snap || function (o) { return o; };
  this.on = false; this.at = 0; this.len = 0; this.press = null;
};
ScaleLadder.Slide.DRAG_PX = 8;
ScaleLadder.Slide.RUBBER = .35;
ScaleLadder.Slide.prototype.pos = function (e) { return this.y ? e.clientY : e.clientX; };
ScaleLadder.Slide.prototype.room = function () { return this.y ? this.win.clientHeight : this.win.clientWidth; };
ScaleLadder.Slide.prototype.max = function () { return Math.max(0, this.len - this.room()); };
ScaleLadder.Slide.prototype.clamp = function (o) { return Math.max(0, Math.min(this.max(), o)); };
ScaleLadder.Slide.prototype.set = function (on, len) { this.on = !!on; this.len = len || 0; this.place(this.on ? this.clamp(this.at) : 0, false); };
ScaleLadder.Slide.prototype.place = function (o, animated) {
  var still = !animated || ScaleLadder.still();
  var t = o ? (this.y ? 'translateY(' : 'translateX(') + (-o).toFixed(1) + 'px)' : '';
  this.at = o;
  this.parts.forEach(function (p) { p.style.transition = still ? 'none' : ''; p.style.transform = t; });
  this.win.style.setProperty('--slide-a', this.on && o > 1 ? '1' : '0');
  this.win.style.setProperty('--slide-b', this.on && o < this.max() - 1 ? '1' : '0');
};
ScaleLadder.Slide.prototype.to = function (o, animated) { if (this.on) this.place(this.clamp(o), animated !== false); };
// Keeps a..b in view: centred when it fits, from a when it does not.
ScaleLadder.Slide.prototype.show = function (a, b, animated) {
  var room = this.room();
  this.to(b - a <= room ? (a + b) / 2 - room / 2 : a, animated);
};
ScaleLadder.Slide.prototype.grab = function (e) {
  if (!this.on || e.button > 0) return false;
  this.press = { p: this.pos(e), at: this.at, id: e.pointerId, moved: false };
  return true;
};
ScaleLadder.Slide.prototype.drag = function (e) {
  var p = this.press; if (!p) return false;
  var d = this.pos(e) - p.p;
  if (!p.moved && Math.abs(d) > ScaleLadder.Slide.DRAG_PX) {
    p.moved = true;
    try { this.win.setPointerCapture(p.id); } catch (err) { /* the pointer is already gone */ }
  }
  if (!p.moved) return false;
  e.preventDefault();
  var o = p.at - d, max = this.max();
  if (o < 0) o *= ScaleLadder.Slide.RUBBER; else if (o > max) o = max + (o - max) * ScaleLadder.Slide.RUBBER;
  this.place(o, false);
  return true;
};
ScaleLadder.Slide.prototype.drop = function () {
  var p = this.press; this.press = null;
  if (!p || !p.moved) return false;
  this.to(this.snap(this.clamp(this.at)), true);
  return true;
};

// Accidental glyphs drawn by the score library, so a sharp here is the
// same shape as a sharp on the score. Each keeps its path and where the
// staff line it was drawn against sits, for vertical alignment in text.
ScaleLadder.glyphs = function () {
  if (ScaleLadder._glyphs) return ScaleLadder._glyphs;
  var box = document.createElement('div');
  box.style.cssText = 'position:absolute;left:-9999px;top:0;width:900px;visibility:hidden';
  document.body.appendChild(box);
  ABCJS.renderAbc(box, 'X:1\nL:1/4\nK:C clef=none stafflines=1\nV:1 stem=up\n^B _B =B ^^B __B|', { add_classes: true, staffwidth: 800 });
  var lb = box.querySelector('.abcjs-top-line').getBBox();
  var out = { lineY: lb.y + lb.height / 2 }, kinds = [1, -1, 0, 2, -2];
  box.querySelectorAll('.abcjs-note').forEach(function (g, i) {
    var p = [].filter.call(g.querySelectorAll('path'), function (q) { return !q.getAttribute('class'); })[0];
    if (!p) return;
    var bb = p.getBBox();
    out[kinds[i]] = { d: p.getAttribute('d'), x: bb.x, w: bb.width };
  });
  box.remove();
  ScaleLadder._glyphs = out;
  return out;
};

// A note name as HTML: the letter in the serif, the accidental as the
// library glyph scaled to the text and centred a third of an em above
// the baseline, where it sits in printed note names.
ScaleLadder.nameHtml = function (letter, acc, fontPx) {
  if (!acc) return letter;
  var G = ScaleLadder.glyphs(), g = G[acc]; if (!g) return letter + ScaleLadder.ACC_TEXT[acc];
  var s = fontPx * 0.034, band = 14;
  var w = (g.w + 1) * s, h = band * 2 * s, lift = 0.33 * fontPx - band * s;
  return letter + '<svg viewBox="' + (g.x - .5) + ' ' + (G.lineY - band) + ' ' + (g.w + 1) + ' ' + band * 2 + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '" style="vertical-align:' + lift.toFixed(1) + 'px;margin-left:1px" aria-hidden="true"><path d="' + g.d + '"/></svg>';
};

ScaleLadder.prototype.audible = function () { return this.o.mode === 'lecture' && !!this.o.sound; };
ScaleLadder.prototype.emit = function (type, data) { this.o.onEvent(Object.assign({ type: type }, data || {})); };
ScaleLadder.prototype.melodic = function () { return this.o.scale === 'melodic minor'; };

// Every note the ladder sounds goes through here, so stop() can silence
// the notes already scheduled ahead on the audio clock.
ScaleLadder.prototype.note = function (midi, delay, dur, velocity) {
  var v = this.o.sound.play(midi, delay, dur, velocity);
  if (v) this.voices.push(v);
};
ScaleLadder.prototype.silence = function () {
  (this.voices || []).forEach(function (v) { v.stop(); });
  this.voices = [];
};

// The semitone pattern in force: melodic minor coming down is the natural minor.
ScaleLadder.prototype.pattern = function (descending) {
  if (this.melodic() && descending) return ScaleLadder.PATTERNS['natural minor'];
  return ScaleLadder.PATTERNS[this.o.scale] || ScaleLadder.PATTERNS.major;
};

// The tonic sits between G3 and F#4 so every degree up to the 10th stays
// inside the sampled range.
ScaleLadder.prototype.tonicMidi = function () {
  var t = ScaleLadder.parseTonic(this.o.tonic);
  var pc = ((ScaleLadder.NATURAL[t.L] + t.acc) % 12 + 12) % 12;
  var m = 48 + pc; while (m < 55) m += 12;
  return m;
};

// Everything about one degree: its letter is the tonic's letter moved up
// by the degree, its pitch comes from the pattern, and the accidental is
// whatever bridges the two.
ScaleLadder.prototype.degree = function (d, descending) {
  var t = ScaleLadder.parseTonic(this.o.tonic), pat = this.pattern(descending);
  var tonic = this.tonicMidi(), tonicNatural = tonic - t.acc;
  var k = d - 1, j = t.L + k, li = ((j % 7) + 7) % 7;
  var letterMidi = tonicNatural - ScaleLadder.NATURAL[t.L] + ScaleLadder.NATURAL[li] + 12 * Math.floor(j / 7);
  var kk = ((k % 7) + 7) % 7;
  var midi = tonic + pat[kk] + 12 * Math.floor(k / 7);
  var acc = midi - letterMidi, letter = ScaleLadder.LETTERS.charAt(li);
  var technical = kk < 6 ? ScaleLadder.TECHNICAL[kk] : (12 - pat[6] === 1 ? 'Leading note' : 'Subtonic');
  return {
    d: d, letter: letter, acc: acc, midi: midi, semis: midi - tonic,
    technical: technical, numeral: ScaleLadder.ROMAN[kk],
    spoken: letter + (ScaleLadder.ACC_WORD[acc] || ''),
    plain: letter + (ScaleLadder.ACC_TEXT[acc] || '')
  };
};

ScaleLadder.prototype.range = function () { var r = []; for (var d = this.o.from; d <= this.o.to; d++) r.push(d); return r; };

// The rungs that hold a note of the triad on a degree: root, 3rd and 5th
// and the same letters in every octave of the drawn range. The root's
// rungs are listed apart.
ScaleLadder.prototype.chordRungs = function (degree) {
  var m = ScaleLadder.step;
  var root = m(degree), set = [root, m(degree + 2), m(degree + 4)];
  var all = this.range().filter(function (r) { return set.indexOf(m(r)) >= 0; });
  return { all: all, roots: all.filter(function (r) { return m(r) === root; }) };
};
// Which note of the chord on a degree a rung holds: root, third or fifth.
ScaleLadder.prototype.role = function (degree, rung) { return ScaleLadder.ROLES[ScaleLadder.step(rung - degree + 1)] || null; };

// The semitones from the lowest rung to the highest in the current key and form.
ScaleLadder.prototype.semis = function () {
  var self = this, lo = Infinity, hi = -Infinity;
  this.range().forEach(function (d) { var s = self.degree(d, self.descending).semis; lo = Math.min(lo, s); hi = Math.max(hi, s); });
  return hi - lo;
};

// Columns and spacing. Rung spacing is a fixed number of pixels per
// semitone, the same for every ladder of one size, so ladders shown side
// by side line up rung for rung. A small ladder hangs its name cards over
// the rails, so it fits a third of a phone screen. Chord columns take the
// place of the technical names, with a strip under them for numerals,
// and share what width is left beside the ladder.
ScaleLadder.prototype.layout = function (width) {
  var C = ScaleLadder, c = this.o.compact, narrow = !c && width < 440, n = this.o.chords.length;
  var L = { unit: c ? 20 : (narrow ? 24 : 28), cardH: c ? 17 : (narrow ? 20 : 24), nameSize: c ? 15 : (narrow ? 18 : 20), margin: 12, railW: 9, narrow: narrow };
  var full = c ? 28 : (narrow ? 34 : 42);
  L.colW = full;
  if (c) {
    L.stepsW = 30; L.numW = 0; L.techW = 0;
    L.ladW = Math.max(40, Math.min(90, width - L.stepsW - (n ? 14 + n * L.colW : 0)));
  } else {
    L.stepsW = 44; L.numW = narrow ? 36 : 44; L.ladW = narrow ? 96 : 128;
    if (n) {
      var left = function () { return width - (L.stepsW + L.numW + L.ladW + 14); };
      var share = function (least) { return Math.max(least, Math.min(full, Math.floor(left() / n))); };
      L.colW = share(C.COL_MIN);
      if (left() < n * L.colW) { L.numW = 0; L.colW = share(C.COL_MIN); }
      if (left() < n * L.colW) { L.stepsW = 12; L.colW = share(C.COL_LEAST); }
      if (left() < n * L.colW) { L.ladW = Math.max(C.LAD_LEAST, width - L.stepsW - L.numW - 14 - n * C.COL_LEAST); L.colW = share(C.COL_LEAST); }
    }
    L.techW = n ? 0 : Math.max(80, Math.min(170, width - L.stepsW - L.numW - L.ladW - 8));
  }
  L.ladX = L.stepsW + L.numW;
  if (c) {
    L.cardW = Math.min(50, L.ladW - 8);
    L.railL = L.stepsW + Math.round(L.ladW * .14);
    L.railR = L.stepsW + L.ladW - Math.round(L.ladW * .14) - L.railW;
  } else {
    L.railL = L.ladX + 12;
    L.railR = L.ladX + L.ladW - 12 - L.railW;
    L.cardW = L.railR - L.railL - 12;
  }
  L.colX = L.ladX + L.ladW + (n ? 10 : 0);
  L.colsW = n * L.colW;
  L.foot = n ? C.FOOT : 0;
  L.total = L.ladX + L.ladW + (L.techW ? L.techW + 8 : 0) + (n ? 10 + L.colsW + 4 : 0);
  L.cardX = L.ladX + L.ladW / 2;
  L.techX = L.ladX + L.ladW + 8;
  return L;
};

// Within a view: the height the ladder may take, and its rungs, cards
// and names made smaller when the whole ladder would be taller, down to
// MIN_SHRINK of their size.
ScaleLadder.prototype.shrink = function (L) {
  var cs = getComputedStyle(this.case), cap = this.host.querySelector('.tl-sl-caption');
  var room = this.view.height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - (cap ? cap.offsetHeight + 10 : 0);
  var span = this.semis(), need = 2 * L.margin + L.cardH + span * L.unit + L.foot;
  if (need > room) {
    var k = Math.max(ScaleLadder.MIN_SHRINK, (room - 2 * L.margin - L.foot) / (need - 2 * L.margin - L.foot));
    L.unit *= k; L.cardH = Math.round(L.cardH * k); L.nameSize = Math.round(L.nameSize * k);
  }
  L.room = Math.max(L.cardH * 3, Math.floor(room));
};

ScaleLadder.prototype.build = function () {
  var self = this;
  this.stop(); this.clearTap();
  var playable = this.o.playable && this.o.mode === 'lecture';
  this.host.classList.add('tl-sl');
  this.host.classList.toggle('tl-sl-compact', !!this.o.compact);
  this.host.classList.toggle('tl-sl-playable', playable);
  this.host.innerHTML = '';
  this.case = document.createElement('div'); this.case.className = 'tl-sl-case';
  this.win = document.createElement('div'); this.win.className = 'tl-sl-window';
  this.frame = document.createElement('div'); this.frame.className = 'tl-sl-frame';
  this.win.appendChild(this.frame);
  this.case.appendChild(this.win);
  this.host.appendChild(this.case);
  if (this.o.caption) { var cap = document.createElement('p'); cap.className = 'tl-sl-caption'; cap.textContent = this.o.caption; this.host.appendChild(cap); }
  if (this.view) { var cs = this.case.style; cs.boxSizing = 'border-box'; cs.maxWidth = Math.floor(this.view.width) + 'px'; cs.width = '100%'; cs.alignSelf = 'center'; }

  var outer = this.view ? Math.min(this.view.width, this.host.clientWidth || this.view.width) : (this.host.clientWidth || 300);
  var width = Math.max(70, outer - (this.o.compact ? 8 : 24));
  var L = this.L = this.layout(width);
  this.host.classList.toggle('tl-sl-narrow', L.narrow);
  if (this.view) this.shrink(L);
  this.frame.style.width = L.total + 'px';
  this.frame.style.setProperty('--tl-name-size', L.nameSize + 'px');
  this.rails = [L.railL, L.railR].map(function (x) {
    var r = document.createElement('div'); r.className = 'tl-sl-rail'; r.style.left = x + 'px';
    self.frame.appendChild(r); return r;
  });
  this.rungs = {};
  this.range().forEach(function (d) {
    var r = document.createElement('button'); r.type = 'button'; r.tabIndex = -1; r.className = 'tl-sl-rung'; r.dataset.degree = d;
    r.style.height = L.cardH + 'px';
    r.innerHTML = '<span class="tl-sl-num"></span><span class="tl-sl-dowel"></span><span class="tl-sl-card"></span><span class="tl-sl-tech"></span>';
    var num = r.querySelector('.tl-sl-num'), dowel = r.querySelector('.tl-sl-dowel'), card = r.querySelector('.tl-sl-card'), tech = r.querySelector('.tl-sl-tech');
    if (L.numW) { num.style.left = L.stepsW + 'px'; num.style.width = L.numW - 4 + 'px'; } else num.remove();
    dowel.style.left = L.railL + 'px'; dowel.style.width = L.railR + L.railW - L.railL + 'px';
    card.style.left = L.cardX + 'px'; card.style.width = L.cardW + 'px';
    if (L.techW) { tech.style.left = L.techX + 'px'; tech.style.width = L.techW + 'px'; } else tech.remove();
    self.frame.appendChild(r);
    self.rungs[d] = r;
  });
  this.buildColumns();
  this.overlay = document.createElement('div'); this.overlay.className = 'tl-sl-overlay';
  this.overlay.innerHTML = '<svg aria-hidden="true"></svg>';
  this.braces = this.overlay.querySelector('svg');
  this.frame.appendChild(this.overlay);
  this.slide = new ScaleLadder.Slide(this.win, [this.frame], 'y', function (o) { return self.rest(o); });

  if (playable) {
    this.playBtn = document.createElement('button');
    this.playBtn.type = 'button'; this.playBtn.className = 'tl-sl-play';
    this.playBtn.addEventListener('click', function (ev) { ev.stopPropagation(); if (self.playing) self.stop(); else self.play(); });
    this.playBtn.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
    this.case.appendChild(this.playBtn);
    this.playIcon(false);
  } else this.playBtn = null;

  this.place(false);
  var first = this.rungs[this.o.from]; if (first) first.tabIndex = 0;
  // While the ladder slides, a press is a tap only if it never dragged.
  var pressed = null;
  this.case.addEventListener('pointerdown', function (ev) { if (self.slide.grab(ev)) { pressed = ev; return; } self.onPointer(ev); });
  this.case.addEventListener('pointermove', function (ev) { if (self.slide.drag(ev)) pressed = null; });
  this.case.addEventListener('pointerup', function () { var p = pressed; pressed = null; if (!self.slide.drop() && p) self.onPointer(p); });
  this.case.addEventListener('pointercancel', function () { pressed = null; self.slide.drop(); });
  this.case.addEventListener('keydown', function (ev) { self.onKey(ev); });
  this.case.addEventListener('keyup', function (ev) { if (ev.key === 'Tab') self.host.classList.add('kbd'); });
  this.restore();
  this.showColumns();
  if (this.interest) this.follow(this.interest, false);
};

// One column per chord: a rod, a dot on each rung that holds one of its
// notes, the names of its notes beside them (shown while it is voiced),
// and its numeral under it. They stand hidden until stood.
ScaleLadder.prototype.buildColumns = function () {
  var self = this, L = this.L;
  this.cols = {};
  this.o.chords.forEach(function (d, i) {
    var x = L.colX + L.colW * (i + .5), rungs = self.chordRungs(d);
    var rod = document.createElement('div'); rod.className = 'tl-sl-col'; rod.style.left = x + 'px'; rod.setAttribute('aria-hidden', 'true');
    var head = document.createElement('div'); head.className = 'tl-sl-colhead'; head.style.left = x + 'px'; head.textContent = ScaleLadder.ROMAN[ScaleLadder.step(d)];
    head.setAttribute('aria-hidden', 'true');
    self.frame.appendChild(rod); self.frame.appendChild(head);
    var dots = {}, roles = {};
    rungs.all.forEach(function (r) {
      var dot = document.createElement('div');
      dot.className = 'tl-sl-dot' + (rungs.roots.indexOf(r) >= 0 ? ' tl-sl-root' : '');
      dot.style.left = x + 'px'; dot.setAttribute('aria-hidden', 'true');
      self.frame.appendChild(dot);
      dots[r] = dot;
      var tag = document.createElement('div'); tag.className = 'tl-sl-role'; tag.hidden = true;
      tag.style.left = x + 11 + 'px'; tag.textContent = self.o.words[self.role(d, r)] || '';
      tag.setAttribute('aria-hidden', 'true');
      self.frame.appendChild(tag);
      roles[r] = tag;
    });
    self.cols[d] = { rod: rod, head: head, dots: dots, roles: roles, x: x };
  });
};

// Puts the columns at the heights of their rungs, under the ladder's
// top rung and down to its bottom one, the numerals in the strip under.
ScaleLadder.prototype.placeColumns = function () {
  var self = this, L = this.L;
  if (!this.cols) return;
  var top = L.margin + L.cardH / 2 - 8, bottom = L.margin + L.cardH / 2 + (this.span.hi - this.span.lo) * L.unit + 8;
  Object.keys(this.cols).forEach(function (d) {
    var c = self.cols[d];
    c.rod.style.top = top + 'px'; c.rod.style.height = bottom - top + 'px';
    c.head.style.top = bottom + L.cardH / 2 + 4 + 'px';
    Object.keys(c.dots).forEach(function (r) { var y = self.yOf(Number(r)) + 'px'; c.dots[r].style.top = y; c.roles[r].style.top = y; });
  });
};

// The columns as the state says, nothing moving: stood or hidden, lit or
// dim from the rungs crossed, with their beams, and the chord voiced.
ScaleLadder.prototype.showColumns = function () {
  var self = this;
  if (!this.cols) return;
  Object.keys(this.cols).forEach(function (d) { self.columnShown(Number(d), !!self.stood[d], false); });
  this.drawCross(false);
  this.drawVoice(false);
};
ScaleLadder.prototype.columnShown = function (d, on, animated) {
  var c = this.cols && this.cols[d]; if (!c) return;
  var parts = [c.rod, c.head].concat(Object.keys(c.dots).map(function (r) { return c.dots[r]; }));
  parts.forEach(function (e) {
    if (!animated) e.style.transition = 'none';
    e.classList.toggle('tl-off', !on);
    e.classList.remove('tl-sl-come');
  });
  if (!animated) requestAnimationFrame(function () { parts.forEach(function (e) { e.style.transition = ''; }); });
};

// Stands a chord's column: it rises, then its root, 3rd and 5th come in
// turn, each lighting its rung and sounding, then all three sound
// together. Ends with the standEnd event.
ScaleLadder.prototype.stand = function (d, animated) {
  var self = this, c = this.cols && this.cols[d];
  if (!c) { this.emit('standEnd', { degree: d }); return; }
  this.stood[d] = true;
  if (animated === false) { this.columnShown(d, true, false); this.emit('standEnd', { degree: d }); return; }
  this.clearTimers(); this.silence();
  var gap = ScaleLadder.still() ? ScaleLadder.NOTE_MS_STILL : ScaleLadder.NOTE_MS;
  var rise = ScaleLadder.still() ? 0 : ScaleLadder.RISE_MS;
  var m = ScaleLadder.step;
  [c.rod, c.head].forEach(function (e) { e.classList.remove('tl-off'); });
  var tones = [d, d + 2, d + 4], lit = [];
  tones.forEach(function (t, i) {
    self.timers.push(setTimeout(function () {
      var rs = Object.keys(c.dots).map(Number).filter(function (r) { return m(r) === m(t); });
      rs.forEach(function (r) { c.dots[r].classList.remove('tl-off'); c.dots[r].classList.add('tl-sl-come'); });
      if (rs.length) { lit = lit.concat(rs); self.lit(rs); self.press(rs[0], 200); self.follow(rs); }
      if (self.audible()) self.note(self.degree(t, false).midi, 0, .6, .7);
    }, rise + i * gap));
  });
  this.timers.push(setTimeout(function () {
    if (self.audible()) tones.forEach(function (t) { self.note(self.degree(t, false).midi, 0, ScaleLadder.TOGETHER_S, .55); });
    c.rod.classList.add('tl-sound');
    self.timers.push(setTimeout(function () {
      c.rod.classList.remove('tl-sound');
      self.unlit(lit.filter(function (r) { return !self.held[r]; }));
      self.emit('standEnd', { degree: d });
    }, ScaleLadder.TOGETHER_S * 1000));
  }, rise + 3 * gap));
};

// Lays beams from these rungs across the columns: the rungs light, the
// columns with a dot on every one of them light (or exactly `chords`
// when given), the rest dim. Null takes the beams away.
ScaleLadder.prototype.cross = function (at, chords) {
  this.crossed = at && at.length ? { at: at.map(Number), chords: chords ? chords.map(Number) : null } : null;
  this.highlight(this.crossed ? this.crossed.at : []);
  this.drawCross(true);
};
// The columns a crossing lights.
ScaleLadder.prototype.matching = function () {
  var self = this, x = this.crossed;
  if (!x) return [];
  if (x.chords) return x.chords;
  return this.o.chords.filter(function (d) { var c = self.cols[d]; return c && x.at.every(function (r) { return !!c.dots[r]; }); });
};
ScaleLadder.prototype.drawCross = function (animated) {
  var self = this, L = this.L, x = this.crossed;
  if (!this.cols) return;
  this.overlay.querySelectorAll('.tl-sl-beam').forEach(function (b) { b.remove(); });
  var on = this.matching();
  Object.keys(this.cols).forEach(function (d) {
    var c = self.cols[d], lit = !!x && on.indexOf(Number(d)) >= 0;
    c.rod.classList.toggle('tl-lit', lit); c.head.classList.toggle('tl-lit', lit);
    [c.rod, c.head].concat(Object.keys(c.dots).map(function (r) { return c.dots[r]; })).forEach(function (e) { e.classList.toggle('tl-dim', !!x && !lit); });
    Object.keys(c.dots).forEach(function (r) { c.dots[r].classList.toggle('tl-hit', !!x && x.at.indexOf(Number(r)) >= 0); });
  });
  if (!x) return;
  x.at.forEach(function (r, i) {
    if (!self.rungs[r]) return;
    var b = document.createElement('div'); b.className = 'tl-sl-beam';
    var left = L.cardX + L.cardW / 2 + 2;
    b.style.left = left + 'px'; b.style.width = L.colX + L.colsW - left + 'px'; b.style.top = self.yOf(r) + 'px';
    if (!animated) b.style.animation = 'none'; else b.style.animationDelay = i * 120 + 'ms';
    self.overlay.appendChild(b);
  });
};

// Voices the chord on a degree with the note on this rung lowest: its
// dots get their names, the lowest one a ring, and its numeral the
// inversion's letter. Null takes the voicing away.
ScaleLadder.prototype.voice = function (degree, bass) {
  this.voiced = degree ? { chord: Number(degree), bass: Number(bass) } : null;
  this.drawVoice(true);
};
ScaleLadder.prototype.drawVoice = function (animated) {
  var self = this, v = this.voiced;
  if (!this.cols) return;
  Object.keys(this.cols).forEach(function (d) {
    var c = self.cols[d], on = !!v && v.chord === Number(d);
    var bassRole = on ? self.role(v.chord, v.bass) : null;
    c.head.textContent = ScaleLadder.ROMAN[ScaleLadder.step(Number(d))] + (bassRole ? ScaleLadder.INVERSION[bassRole] : '');
    Object.keys(c.dots).forEach(function (r, i) {
      var low = on && ScaleLadder.step(Number(r)) === ScaleLadder.step(v.bass);
      c.dots[r].classList.toggle('tl-sl-low', low);
      c.roles[r].hidden = !on;
      c.roles[r].classList.toggle('tl-sl-low', low);
      c.roles[r].style.animation = animated && on ? '' : 'none';
      c.roles[r].style.animationDelay = animated && on ? i * 90 + 'ms' : '';
    });
  });
};

// Plays chords one after another, each lighting its column and rungs as
// it sounds. Ends with the chordsEnd event.
ScaleLadder.prototype.playChords = function (ds) {
  var self = this; this.clearTimers(); this.silence();
  var step = ScaleLadder.CHORD_S * 1000;
  var lights = function (d, on) {
    var c = self.cols && self.cols[d]; if (c) { c.rod.classList.toggle('tl-sound', on); c.head.classList.toggle('tl-sound', on); }
    var rs = self.chordRungs(d).all;
    if (on) self.lit(rs); else self.unlit(rs.filter(function (r) { return !self.held[r]; }));
  };
  ds.forEach(function (d, i) {
    self.timers.push(setTimeout(function () {
      if (i) lights(ds[i - 1], false);
      lights(d, true);
      if (self.audible()) [d, d + 2, d + 4].forEach(function (t) { self.note(self.degree(t, false).midi, 0, ScaleLadder.CHORD_S * .95, .6); });
    }, i * step));
  });
  this.timers.push(setTimeout(function () {
    if (ds.length) lights(ds[ds.length - 1], false);
    self.emit('chordsEnd', {});
  }, ds.length * step + 100));
};

// The most room the ladder may take, or null for its own size; it is
// drawn again only when that changes.
ScaleLadder.prototype.fit = function (view) {
  var key = view ? Math.round(view.width) + 'x' + Math.round(view.height) : '';
  if (key === this.viewKey) return;
  this.viewKey = key;
  this.view = view ? { width: view.width, height: view.height } : null;
  this.build();
};

// Puts every rung at its height for the current key and form and writes
// its names. With `animated`, rungs slide and changed names are re-inked.
// A ladder taller than its view slides inside it.
ScaleLadder.prototype.place = function (animated) {
  var self = this, L = this.L;
  var info = {}, lo = Infinity, hi = -Infinity;
  this.range().forEach(function (d) { var g = self.degree(d, self.descending); info[d] = g; lo = Math.min(lo, g.semis); hi = Math.max(hi, g.semis); });
  this.info = info;
  this.span = { lo: lo, hi: hi };
  var body = 2 * L.margin + L.cardH + (hi - lo) * L.unit, height = body + L.foot;
  this.frame.style.height = height + 'px';
  this.rails.forEach(function (r) { r.style.top = L.margin - 4 + 'px'; r.style.height = body - 2 * L.margin + 8 + 'px'; });
  this.range().forEach(function (d) {
    var g = info[d], r = self.rungs[d];
    r.style.top = self.yOf(d) - L.cardH / 2 + 'px';
    r.classList.toggle('tl-sl-tonic', (d - 1) % 7 === 0);
    self.write(r.querySelector('.tl-sl-card'), self.masked.name[d] ? null : '<span class="tl-sl-name">' + ScaleLadder.nameHtml(g.letter, g.acc, L.nameSize) + '</span>', animated, true);
    var num = r.querySelector('.tl-sl-num'); if (num) self.write(num, self.masked.numeral[d] ? null : g.numeral + (self.suffix[d] || ''), animated, false);
    var tech = r.querySelector('.tl-sl-tech'); if (tech) self.write(tech, self.masked.technical[d] ? null : g.technical, animated, false);
    r.setAttribute('aria-label', '第 ' + d + ' 级 ' + (self.masked.name[d] ? '音名未知' : g.spoken) + (self.masked.technical[d] ? '' : '，' + g.technical) + (self.masked.numeral[d] ? '' : '，' + g.numeral + (self.suffix[d] || '')));
  });
  this.placeColumns();
  var sliding = !!this.view && height > L.room + 1;
  this.case.classList.toggle('tl-sl-sliding', sliding);
  this.win.style.height = sliding ? L.room + 'px' : '';
  this.slide.set(sliding, height);
  if (sliding && this.interest) this.follow(this.interest, animated);
};

// Writes one cell. null shows the dashed question box. A cell whose
// content did not change is left alone, so only what changed is re-inked.
ScaleLadder.prototype.write = function (el, html, animated, isCard) {
  var key = html === null ? '?' : html;
  if (el._key === key) return;
  el._key = key;
  if (isCard) el.classList.toggle('tl-sl-masked', html === null);
  el.innerHTML = html === null ? '<span class="tl-sl-q">?</span>' : '<span' + (animated ? ' class="tl-sl-ink"' : '') + '>' + html + '</span>';
};

ScaleLadder.prototype.yOf = function (d) {
  var L = this.L, g = this.info[d];
  return L.margin + L.cardH / 2 + (this.span.hi - g.semis) * L.unit;
};

// Where a sliding ladder comes to rest: with the rung nearest the middle
// of the view in the middle.
ScaleLadder.prototype.rest = function (o) {
  var self = this, mid = o + this.slide.room() / 2, best = o, dist = Infinity;
  this.range().forEach(function (d) { var y = self.yOf(d), dd = Math.abs(y - mid); if (dd < dist) { dist = dd; best = y - self.slide.room() / 2; } });
  return best;
};
// Slides the ladder so these steps are in the middle of the view.
ScaleLadder.prototype.follow = function (ds, animated) {
  var self = this;
  ds = (ds || []).filter(function (d) { return self.rungs[d]; });
  if (!ds.length) return;
  this.interest = ds;
  if (!this.slide.on) return;
  var ys = ds.map(function (d) { return self.yOf(d); }), half = this.L.cardH;
  this.slide.show(Math.min.apply(null, ys) - half, Math.max.apply(null, ys) + half, animated);
};

// Taps pick the nearest rung by height. Between the top and bottom rungs
// every tap is a rung, however wide the gap; beyond them, more than half a
// semitone of spacing past a card's edge counts as blank.
ScaleLadder.prototype.onPointer = function (ev) {
  this.host.classList.remove('kbd');
  var fr = this.frame.getBoundingClientRect(), y = ev.clientY - fr.top, x = ev.clientX - fr.left;
  var best = null, dist = Infinity, self = this, L = this.L;
  this.range().forEach(function (d) { var dd = Math.abs(self.yOf(d) - y); if (dd < dist) { dist = dd; best = d; } });
  var reach = L.unit / 2 + L.cardH / 2;
  var top = this.yOf(this.o.to) - reach, bottom = this.yOf(this.o.from) + reach;
  var inside = x >= -8 && x <= L.total + 8 && y >= top && y <= bottom;
  if (!inside) { this.blankTap(); return; }
  if (this.o.mode !== 'lecture') { ev.preventDefault(); return; }
  this.tap(best);
};

ScaleLadder.prototype.onKey = function (ev) {
  var cur = ev.target.closest('.tl-sl-rung'); if (!cur) return;
  var d = Number(cur.dataset.degree);
  if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
    ev.preventDefault();
    var next = d + (ev.key === 'ArrowUp' ? 1 : -1);
    if (!this.rungs[next]) return;
    cur.tabIndex = -1; this.rungs[next].tabIndex = 0; this.rungs[next].focus({ preventScroll: true });
    this.follow([next]);
    if (this.o.mode === 'lecture') this.tap(next);
  } else if (ev.key === 'Enter' || ev.key === ' ') {
    ev.preventDefault(); if (this.o.mode === 'lecture') this.tap(d);
  } else if (ev.key === 'Escape') this.blankTap();
};

ScaleLadder.prototype.tap = function (d) {
  var self = this, g = this.info[d];
  this.clearTap();
  this.tapLit = d;
  this.press(d, 220);
  this.lit([d]);
  this.ripple(d);
  if (this.audible()) this.note(g.midi, 0, 1.1);
  this.emit('rungTap', { degree: d, name: g.plain, spoken: g.spoken, technical: g.technical, numeral: g.numeral, midi: g.midi, hidden: !!this.masked.name[d] });
  this.tapTimers.push(setTimeout(function () {
    self.frame.querySelectorAll('.tl-sl-bubble').forEach(function (b) { b.classList.add('out'); });
    if (!self.held[d]) self.unlit([d]);
  }, ScaleLadder.TAP_FADE_MS));
  this.tapTimers.push(setTimeout(function () { self.frame.querySelectorAll('.tl-sl-bubble.out').forEach(function (b) { b.remove(); }); }, ScaleLadder.TAP_FADE_MS + 600));
};

ScaleLadder.prototype.blankTap = function () { this.clearTap(); this.emit('blankTap', {}); };

ScaleLadder.prototype.clearTap = function () {
  (this.tapTimers || []).forEach(clearTimeout); this.tapTimers = [];
  if (this.tapLit !== undefined && this.tapLit !== null && !this.held[this.tapLit]) this.unlit([this.tapLit]);
  this.tapLit = null;
  if (this.frame) this.frame.querySelectorAll('.tl-sl-bubble').forEach(function (b) { b.remove(); });
};

ScaleLadder.prototype.press = function (d, ms) {
  var r = this.rungs[d]; if (!r) return;
  r.classList.add('tl-down');
  setTimeout(function () { r.classList.remove('tl-down'); }, ms);
};
ScaleLadder.prototype.lit = function (ds) { var self = this; ds.forEach(function (d) { if (self.rungs[d]) self.rungs[d].classList.add('tl-lit'); }); };
ScaleLadder.prototype.unlit = function (ds) { var self = this; ds.forEach(function (d) { if (self.rungs[d]) self.rungs[d].classList.remove('tl-lit'); }); };

ScaleLadder.prototype.ripple = function (d) {
  var r = document.createElement('div'); r.className = 'tl-sl-ripple';
  r.style.left = this.L.cardX + 'px'; r.style.top = this.yOf(d) + 'px';
  this.overlay.appendChild(r);
  setTimeout(function () { r.remove(); }, 600);
};

// Marks the workflow asked for survive a rebuild (a resize re-lays the
// columns); after a change of key, drawn marks are redrawn at the new heights.
ScaleLadder.prototype.restore = function () {
  var self = this, keep = this.marks;
  this.marks = [];
  this.lit(Object.keys(this.held).map(Number));
  keep.forEach(function (mk) { self[mk[0]].apply(self, mk[1]); });
};
ScaleLadder.prototype.remember = function (name, args) { this.marks.push([name, args]); };
ScaleLadder.prototype.forget = function (name) { this.marks = this.marks.filter(function (mk) { return mk[0] !== name; }); };

ScaleLadder.prototype.highlight = function (ds) {
  this.unlit(Object.keys(this.held).map(Number));
  var held = {}; ds.forEach(function (d) { held[d] = true; }); this.held = held;
  this.lit(ds);
  this.follow(ds);
};

ScaleLadder.prototype.label = function (map) {
  var self = this, L = this.L;
  this.remember('label', [map]);
  Object.keys(map).forEach(function (d, i) {
    var r = self.rungs[d]; if (!r) return;
    var old = r.querySelector('.tl-sl-badge'); if (old) old.remove();
    var b = document.createElement('span'); b.className = 'tl-sl-badge tl-sl-mark'; b.textContent = map[d];
    b.style.left = L.cardX - L.cardW / 2 + 'px'; b.style.animationDelay = i * 80 + 'ms';
    r.appendChild(b);
  });
};

// Brackets between neighbouring rungs in the left column, each marked
// with the distance: T, S, or T+S for the augmented second. The left
// column holds one kind of mark at a time, so this replaces chord tags.
ScaleLadder.prototype.steps = function () {
  var self = this, L = this.L, ds = this.range();
  this.clearChord(); this.clearSteps();
  this.remember('steps', []);
  var MARK = { 1: 'S', 2: 'T', 3: 'T+S' };
  for (var i = 1; i < ds.length; i++) (function (a, b, k) {
    var ya = self.yOf(a), yb = self.yOf(b), semis = self.info[b].semis - self.info[a].semis;
    var x = L.stepsW - 4, delay = k * 90;
    var p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', 'M' + (x + 3) + ' ' + (ya - 2) + ' H ' + x + ' V ' + (yb + 2) + ' H ' + (x + 3));
    p.setAttribute('class', 'tl-sl-brace tl-sl-mark');
    self.braces.appendChild(p);
    p.style.setProperty('--len', Math.ceil(p.getTotalLength()) + 'px');
    p.style.animationDelay = delay + 'ms';
    var tag = document.createElement('div'); tag.className = 'tl-sl-step tl-sl-mark'; tag.textContent = MARK[semis] || String(semis);
    tag.style.left = (x - 2) / 2 + 'px'; tag.style.top = (ya + yb) / 2 + 'px'; tag.style.animationDelay = delay + 200 + 'ms';
    self.overlay.appendChild(tag);
  })(ds[i - 1], ds[i], i - 1);
};
ScaleLadder.prototype.clearSteps = function () {
  this.overlay.querySelectorAll('.tl-sl-step').forEach(function (e) { e.remove(); });
  this.braces.innerHTML = '';
  this.forget('steps');
};

// Counts degrees from one rung to another, the first rung being 1, as
// intervals are counted. Each rung on the way lights, sounds and keeps
// its number just outside the right rail; the first and last stay lit.
ScaleLadder.prototype.count = function (from, to) {
  var self = this, L = this.L; this.stop();
  this.frame.querySelectorAll('.tl-sl-count').forEach(function (e) { e.remove(); });
  var dir = to >= from ? 1 : -1, total = Math.abs(to - from) + 1;
  var reduce = ScaleLadder.still();
  this.highlight([]);
  for (var n = 1; n <= total; n++) (function (n) {
    self.timers.push(setTimeout(function () {
      var d = from + dir * (n - 1), g = self.info[d];
      self.unlit(self.range().filter(function (k) { return !self.held[k]; }));
      self.lit([d]); self.press(d, 160);
      self.follow([d]);
      if (self.audible()) self.note(g.midi, 0, .5, .65);
      var c = document.createElement('span'); c.className = 'tl-sl-count tl-sl-mark'; c.textContent = String(n);
      c.style.left = L.railR + L.railW + 10 + 'px';
      self.rungs[d].appendChild(c);
      self.emit('countStep', { n: n, degree: d, total: total });
      if (n === total) self.highlight([from, to]);
    }, (n - 1) * (reduce ? 150 : 520)));
  })(n);
};

ScaleLadder.prototype.mask = function (part, ds) { var self = this; (ds || this.range()).forEach(function (d) { self.masked[part][d] = true; }); this.place(false); };
ScaleLadder.prototype.reveal = function (part, ds) {
  var self = this; (ds || this.range()).forEach(function (d) { delete self.masked[part][d]; });
  this.place(true);
};

// The triad on a degree: root, 3rd and 5th light and get tags in the left
// column. A chord note above the drawn range is shown on the same note an
// octave lower. An inversion adds b or c to the numeral and fills and
// underlines the bass note's tag. It sounds broken, then together.
ScaleLadder.prototype.chord = function (degree, opts) {
  var self = this, inv = (opts && opts.inversion) || 0, L = this.L;
  this.clearChord(); this.clearSteps();
  this.remember('chord', [degree, opts]);
  var tones = [degree, degree + 2, degree + 4].map(function (t) {
    while (t > self.o.to) t -= 7;
    return t >= self.o.from ? t : null;
  });
  var names = ['root', '3rd', '5th'];
  tones.forEach(function (t, i) {
    if (t === null || !self.rungs[t]) return;
    var tag = document.createElement('span'); tag.className = 'tl-sl-tag tl-sl-chord tl-sl-mark' + (inv && i === inv ? ' tl-sl-bass' : '');
    tag.textContent = names[i];
    tag.style.right = (L.total - L.stepsW + 4) + 'px'; tag.style.animationDelay = i * 120 + 'ms';
    self.rungs[t].appendChild(tag);
  });
  if (tones[0] !== null) { this.suffix[tones[0]] = ['', 'b', 'c'][inv]; this.place(true); }
  this.highlight(tones.filter(function (t) { return t !== null; }));
  if (this.audible()) {
    this.stop();
    var voicing = [0, 2, 4].map(function (s) { return self.degree(degree + s, false).midi; });
    for (var k = 0; k < inv; k++) voicing.push(voicing.shift() + 12);
    voicing.forEach(function (m, i) { self.note(m, i * .35, .5, .65); });
    voicing.forEach(function (m) { self.note(m, 1.2, 1.4, .5); });
  }
};
ScaleLadder.prototype.clearChord = function () {
  this.frame.querySelectorAll('.tl-sl-chord').forEach(function (e) { e.remove(); });
  var had = Object.keys(this.suffix).some(function (d) { return this.suffix[d]; }, this);
  this.suffix = {};
  this.forget('chord');
  if (had) this.place(false);
};

// Changes the key or the form. Rungs slide to their new heights and the
// names that changed are written again; marks drawn in the left column,
// the beams and the spotlight follow once the rungs have settled.
ScaleLadder.prototype.key = function (k) {
  if (k.tonic) this.o.tonic = k.tonic;
  if (k.scale) this.o.scale = k.scale;
  this.descending = false;
  this.move();
};
ScaleLadder.prototype.setDescending = function (on) {
  if (this.descending === on) return;
  this.descending = on; this.move();
};
ScaleLadder.prototype.move = function () {
  var self = this;
  this.clearTap();
  var redraw = this.marks.filter(function (mk) { return mk[0] === 'steps' || mk[0] === 'spotlight'; });
  this.overlay.querySelectorAll('.tl-sl-step, .tl-sl-spot, .tl-sl-beam').forEach(function (e) { e.remove(); });
  this.braces.innerHTML = '';
  this.place(true);
  clearTimeout(this.moveTimer);
  this.moveTimer = setTimeout(function () {
    redraw.forEach(function (mk) { self.forget(mk[0]); self[mk[0]].apply(self, mk[1]); });
    self.drawCross(false);
  }, ScaleLadder.MOVE_MS);
};

ScaleLadder.prototype.spotlight = function (ds) {
  var self = this;
  this.overlay.querySelectorAll('.tl-sl-spot').forEach(function (s) { s.remove(); });
  this.forget('spotlight');
  this.range().forEach(function (d) { self.rungs[d].classList.remove('tl-dim'); });
  if (!ds || !ds.length) return;
  this.remember('spotlight', [ds]);
  this.range().forEach(function (d) { if (ds.indexOf(d) < 0) self.rungs[d].classList.add('tl-dim'); });
  var ys = ds.map(function (d) { return self.yOf(d); }), L = this.L;
  var s = document.createElement('div'); s.className = 'tl-sl-spot';
  var top = Math.min.apply(null, ys) - L.cardH * 1.4, bottom = Math.max.apply(null, ys) + L.cardH * 1.4;
  s.style.left = L.ladX - 20 + 'px'; s.style.width = L.ladW + 40 + 'px'; s.style.top = top + 'px'; s.style.height = bottom - top + 'px';
  this.overlay.appendChild(s);
  requestAnimationFrame(function () { requestAnimationFrame(function () { s.classList.add('on'); }); });
  this.follow(ds);
};

ScaleLadder.prototype.caption = function (d, html) {
  this.frame.querySelectorAll('.tl-sl-bubble').forEach(function (e) { e.remove(); });
  if (!this.rungs[d]) return;
  this.follow([d]);
  var L = this.L, b = document.createElement('div'); b.className = 'tl-sl-bubble'; b.innerHTML = html;
  var x = L.cardX + L.cardW / 2 + 14;
  b.style.left = x + 'px'; b.style.top = this.yOf(d) + 'px';
  this.frame.appendChild(b);
  var over = b.getBoundingClientRect().right - this.case.getBoundingClientRect().right + 6;
  if (over > 0) b.style.left = Math.max(-this.frame.offsetLeft + 6, x - over) + 'px';
};

// Plays the scale. Melodic minor goes up raised and comes down natural:
// the 6th and 7th rungs slide between the two halves, and the sound waits
// for them.
ScaleLadder.prototype.play = function (opts) {
  var self = this; this.stop();
  if (!this.audible()) return;
  var dir = (opts && opts.direction) || (this.melodic() ? 'updown' : 'up');
  var up = this.range(), down = up.slice().reverse(), step = .42, t = 0;
  var gap = ScaleLadder.MOVE_MS / 1000;
  var shownDescending = this.descending;
  this.playing = true; this.playIcon(true);
  this.emit('playStart', {});
  function half(list, descending) {
    if (self.melodic() && shownDescending !== descending) {
      self.timers.push(setTimeout(function () { self.setDescending(descending); }, t * 1000));
      shownDescending = descending;
      t += gap;
    }
    list.forEach(function (d, i) {
      var g = self.degree(d, descending), last = i === list.length - 1;
      var dur = last ? .9 : step;
      self.note(g.midi, t, dur * .95, .75);
      self.timers.push(setTimeout(function () {
        self.press(d, Math.max(120, dur * 1000 - 60)); self.lit([d]);
        self.follow([d]);
        self.timers.push(setTimeout(function () { if (!self.held[d]) self.unlit([d]); }, Math.max(120, dur * 1000 - 40)));
      }, t * 1000));
      t += dur;
    });
  }
  if (dir === 'up' || dir === 'updown') half(up, false);
  if (dir === 'down' || dir === 'updown') half(dir === 'updown' ? down.slice(1) : down, true);
  this.timers.push(setTimeout(function () { self.voices = []; self.stop(); self.emit('playEnd', {}); }, t * 1000 + 150));
};

ScaleLadder.prototype.playIcon = function (playing) {
  if (!this.playBtn) return;
  this.playBtn.innerHTML = playing ? '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 4h4v12H5zM11 4h4v12h-4z"/></svg>' : '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 3.5v13l11-6.5z"/></svg>';
  this.playBtn.setAttribute('aria-label', playing ? '停止' : '播放');
};

ScaleLadder.prototype.clearTimers = function () { (this.timers || []).forEach(clearTimeout); this.timers = []; };

// Stops a playback, a count, a column standing or chords playing: timers
// are cleared and every note still queued or sounding is silenced.
ScaleLadder.prototype.stop = function () {
  this.clearTimers(); this.silence(); this.playing = false; this.playIcon(false);
  if (!this.rungs) return;
  var self = this;
  this.range().forEach(function (d) { self.rungs[d].classList.remove('tl-down'); if (!self.held[d] && d !== self.tapLit) self.rungs[d].classList.remove('tl-lit'); });
  if (this.cols) Object.keys(this.cols).forEach(function (d) { var c = self.cols[d]; c.rod.classList.remove('tl-sound'); c.head.classList.remove('tl-sound'); });
};

ScaleLadder.prototype.clear = function () {
  this.stop(); this.clearTap(); this.spotlight(null); this.clearChord(); this.clearSteps();
  this.marks = []; this.held = {}; this.interest = null;
  this.masked = { name: {}, numeral: {}, technical: {} };
  this.stood = {}; this.crossed = null; this.voiced = null;
  var self = this;
  this.range().forEach(function (d) { self.rungs[d].classList.remove('tl-lit'); });
  this.frame.querySelectorAll('.tl-sl-mark').forEach(function (e) { e.remove(); });
  this.place(true);
  this.showColumns();
};
