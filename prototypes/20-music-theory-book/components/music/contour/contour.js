/* ============================================================
   Contour component. A strip of paper that draws a few notes as a line
   of steps: time runs left to right, each note as long as its value;
   height goes by letter, one row per step of the scale, so a note one
   letter higher sits one row up whatever its sharp or flat. A dashed
   line marks the row of a reference note, and the rows carry their
   letters at the left. The notes drop in one by one, each sounding as
   it lands, then a line is drawn through them from left to right and
   the group is heard at its own speed. A shape can be laid under the
   notes as a broad translucent ribbon, stretched to the same length, so
   where the notes run along it and where they leave it shows at a
   glance. It knows nothing of what the notes or the shapes mean.

   Inputs: notes [{ pitch: 'D5', len }] (len in crotchets); main: the
   pitch whose row is the reference line; shapes: { id: { name, steps:
   [[step, len]…] } } where a step counts rows from the reference line
   and the lengths are in any unit, stretched to the notes' length;
   grid: a length in crotchets at which faint upright lines are drawn;
   tempo: seconds a crotchet lasts when the notes are heard (0.9).
   Commands: draw(instant) drops the notes in and draws the line, then
   plays them, and returns how long that takes; ghost(id | null,
   instant) lays a shape under the notes or takes it away; play() plays
   the notes, each lit as it sounds; highlight([index]); label({ index |
   'line': text }), the line's text naming the reference row in the key
   at the top left; clear(); set(state); state(); fitView(view); stop().
   Events (via onEvent): noteTap { index }.
   Colours are the theme constants (--th-*) set on the stage or page.

   Size: the width is the host's, and every position along it is a share
   of it, so the strip follows its width without being drawn again. The
   height is a row height times the rows; fit(view) lowers the row height
   to the height it is given, down to a floor.
   ============================================================ */
function Contour(host, options) {
  this.host = host;
  this.o = Object.assign({ notes: [], main: null, shapes: {}, grid: 0, tempo: .9, sound: null, onEvent: function () {} }, options);
  this.row = Contour.ROW_PX;
  this.view = null;
  this.drawn = false;
  this.ghostId = null;
  this.lit = [];
  this.labels = {};
  this.timers = [];
  this.voices = [];
  this.prepare();
  this.build();
}
Contour.ROW_PX = 30;
Contour.MIN_ROW_PX = 18;
Contour.BAR_SHARE = .46;  // a note's height, as a share of its row
Contour.PAD_PX = 64;      // the strip's height besides its rows, at full size
Contour.DROP_MS = 430;
Contour.LINE_MS = 720;
Contour.GHOST_MS = 760;
Contour.SPAN = 1000;      // the drawing's width in its own units
Contour.LETTERS = 'CDEFGAB';
Contour.SEMIS = [0, 2, 4, 5, 7, 9, 11];

Contour.esc = function (t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
Contour.still = function () { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; };
// A pitch name (C5, F#4, Bb3, Fx4, Ebb5) as its letter, its place among
// the letters counted from C0, and its MIDI number.
Contour.pitch = function (name) {
  var m = /^([A-Ga-g])(##|#|x|bb|b)?(-?\d)$/.exec(String(name || '').trim());
  if (!m) return null;
  var i = Contour.LETTERS.indexOf(m[1].toUpperCase()), oct = Number(m[3]);
  var acc = { '#': 1, '##': 2, x: 2, b: -1, bb: -2 }[m[2] || ''] || 0;
  return { letter: Contour.LETTERS[i], place: oct * 7 + i, midi: 12 * (oct + 1) + Contour.SEMIS[i] + acc };
};

Contour.prototype.emit = function (type, data) { this.o.onEvent(Object.assign({ type: type }, data || {})); };

// Works out each note's row and start, the length of the whole, and the
// rows the strip shows: two either side of the reference line at least,
// and every row a note or a shape reaches.
Contour.prototype.prepare = function () {
  var self = this;
  var main = Contour.pitch(this.o.main) || Contour.pitch(this.o.notes[0] && this.o.notes[0].pitch) || Contour.pitch('C4');
  this.main = main;
  var at = 0;
  this.notes = this.o.notes.map(function (n) {
    var p = Contour.pitch(n.pitch) || main, len = Number(n.len) || .25;
    var note = { pitch: n.pitch, midi: p.midi, step: p.place - main.place, start: at, len: len };
    at += len;
    return note;
  });
  this.total = at || 1;
  var steps = this.notes.map(function (n) { return n.step; });
  Object.keys(this.o.shapes || {}).forEach(function (id) {
    (self.o.shapes[id].steps || []).forEach(function (s) { steps.push(Number(s[0]) || 0); });
  });
  this.hi = Math.max.apply(null, [2].concat(steps));
  this.lo = Math.min.apply(null, [-2].concat(steps));
};
Contour.prototype.letterAt = function (step) {
  var place = this.main.place + step;
  return Contour.LETTERS[((place % 7) + 7) % 7];
};
Contour.prototype.x = function (t) { return t / this.total * 100; };
Contour.prototype.y = function (step) { return (this.hi - step + .5) * this.row; };

Contour.prototype.build = function () {
  var self = this;
  this.host.innerHTML = '';
  this.root = document.createElement('div');
  this.root.className = 'tl-ct';
  this.root.innerHTML =
    '<div class="tl-ct-head"><span class="tl-ct-key"><span class="tl-ct-key-line" aria-hidden="true"></span><span class="tl-ct-key-text"></span></span>' +
    '<span class="tl-ct-shape-name" aria-live="polite"></span></div>' +
    '<div class="tl-ct-body"><div class="tl-ct-letters" aria-hidden="true"></div><div class="tl-ct-plot"></div></div>';
  this.host.appendChild(this.root);
  this.letters = this.root.querySelector('.tl-ct-letters');
  this.plot = this.root.querySelector('.tl-ct-plot');
  this.keyText = this.root.querySelector('.tl-ct-key-text');
  this.shapeName = this.root.querySelector('.tl-ct-shape-name');
  this.plot.addEventListener('click', function (e) {
    var bar = e.target.closest('.tl-ct-note'); if (!bar) return;
    var i = Number(bar.dataset.i), n = self.notes[i];
    if (n && self.o.sound && self.o.sound.play) self.voices.push(self.o.sound.play(n.midi, 0, .5));
    self.emit('noteTap', { index: i });
  });
  this.render();
};

// Lays out the rows and their letters, the notes and the two drawings
// (the shape under the notes, the line through them) for the current
// row height.
Contour.prototype.render = function () {
  var self = this, rows = this.hi - this.lo + 1, h = rows * this.row, bar = Math.round(this.row * Contour.BAR_SHARE);
  this.root.style.setProperty('--tl-ct-row', this.row + 'px');
  this.plot.style.height = h + 'px';
  this.letters.style.height = h + 'px';
  var html = '', letters = '';
  for (var s = this.hi; s >= this.lo; s--) {
    var top = (this.hi - s) * this.row, main = s === 0 ? ' tl-ct-main' : '';
    html += '<div class="tl-ct-rowline' + main + '" style="top:' + (top + this.row / 2) + 'px"></div>';
    letters += '<span class="tl-ct-letter' + main + '" style="top:' + top + 'px;height:' + this.row + 'px">' + this.letterAt(s) + '</span>';
  }
  this.letters.innerHTML = letters;
  var g = Number(this.o.grid) || 0;
  if (g > 0) for (var t = g; t < this.total - 1e-6; t += g) html += '<div class="tl-ct-tick" style="left:' + this.x(t) + '%"></div>';
  html += '<svg class="tl-ct-draw tl-ct-ghost" viewBox="0 0 ' + Contour.SPAN + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true"><path/></svg>';
  this.notes.forEach(function (n, i) {
    html += '<button type="button" class="tl-ct-note" data-i="' + i + '" aria-label="' + Contour.esc(n.pitch) + '" style="left:' + self.x(n.start) + '%;width:' + self.x(n.len) + '%;top:' + (self.y(n.step) - bar / 2) + 'px;height:' + bar + 'px">' +
      '<span class="tl-ct-bar"></span><span class="tl-ct-word"></span></button>';
  });
  html += '<svg class="tl-ct-draw tl-ct-trace" viewBox="0 0 ' + Contour.SPAN + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true"><path d="' + this.path(this.notes.map(function (n) { return [n.step, n.len]; })) + '"/></svg>';
  this.plot.innerHTML = html;
  this.bars = [].slice.call(this.plot.querySelectorAll('.tl-ct-note'));
  this.trace = this.plot.querySelector('.tl-ct-trace');
  this.ghostEl = this.plot.querySelector('.tl-ct-ghost');
  this.paint(true);
};

// A line of steps through [step, length] pairs, stretched to the width:
// along each note, then up or down to the next.
Contour.prototype.path = function (pairs) {
  var self = this, sum = pairs.reduce(function (a, p) { return a + (Number(p[1]) || 0); }, 0) || 1, at = 0, d = '';
  pairs.forEach(function (p, i) {
    var x0 = at / sum * Contour.SPAN, x1 = (at + (Number(p[1]) || 0)) / sum * Contour.SPAN, y = self.y(Number(p[0]) || 0);
    d += (i ? ' L' : 'M') + x0.toFixed(1) + ' ' + y.toFixed(1) + ' L' + x1.toFixed(1) + ' ' + y.toFixed(1);
    at += Number(p[1]) || 0;
  });
  return d;
};

// Shows what the state says, without motion when `instant`.
Contour.prototype.paint = function (instant) {
  var self = this;
  if (instant) this.root.classList.add('tl-ct-still');
  this.bars.forEach(function (b, i) {
    b.classList.toggle('tl-ct-in', self.drawn);
    b.classList.toggle('tl-lit', self.lit.indexOf(i) >= 0);
    var w = self.labels[i] || '', word = b.querySelector('.tl-ct-word');
    word.textContent = w; b.classList.toggle('tl-ct-worded', !!w);
  });
  this.trace.classList.toggle('tl-ct-shown', this.drawn);
  var line = this.labels.line || '';
  this.keyText.textContent = line;
  this.root.classList.toggle('tl-ct-has-line', !!line);
  var shape = this.ghostId && this.o.shapes[this.ghostId];
  if (shape) this.ghostEl.querySelector('path').setAttribute('d', this.path(shape.steps || []));
  this.ghostEl.classList.toggle('tl-ct-shown', !!shape);
  this.shapeName.textContent = shape ? shape.name || '' : '';
  this.root.classList.toggle('tl-ct-ghosted', !!shape);
  if (instant) { void this.root.offsetWidth; this.root.classList.remove('tl-ct-still'); }
};

Contour.prototype.later = function (ms, f) { var self = this, id = setTimeout(function () { self.timers = self.timers.filter(function (t) { return t !== id; }); f(); }, ms); this.timers.push(id); };
Contour.prototype.sound = function (n, delay, dur) {
  if (this.o.sound && this.o.sound.play) this.voices.push(this.o.sound.play(n.midi, delay || 0, dur));
};

// Drops the notes in one by one, each sounding as it lands, draws the
// line through them, then plays them at their own speed.
Contour.prototype.draw = function (instant) {
  var self = this;
  this.stop();
  if (instant || Contour.still()) { this.drawn = true; this.paint(true); return 0; }
  this.drawn = false;
  this.paint(true);
  this.drawn = true;
  this.bars.forEach(function (b, i) {
    self.later(i * Contour.DROP_MS, function () { b.classList.add('tl-ct-in'); self.sound(self.notes[i], .08, .4); });
  });
  var lineAt = this.bars.length * Contour.DROP_MS + 120;
  this.later(lineAt, function () { self.trace.classList.add('tl-ct-shown'); });
  var playAt = lineAt + Contour.LINE_MS + 250;
  this.later(playAt, function () { self.play(); });
  return playAt + this.playMs() + 200;
};

Contour.prototype.playMs = function () { return Math.round(this.total * this.o.tempo * 1000) + 350; };
// Plays the notes at their own speed, each lit as it sounds.
Contour.prototype.play = function () {
  var self = this, tempo = this.o.tempo;
  this.notes.forEach(function (n, i) {
    self.sound(n, n.start * tempo, Math.max(.12, n.len * tempo));
    self.later(n.start * tempo * 1000, function () { self.bars[i].classList.add('tl-ct-sounding'); });
    self.later((n.start + n.len) * tempo * 1000, function () { self.bars[i].classList.remove('tl-ct-sounding'); });
  });
  return this.playMs();
};

// Lays a shape under the notes, drawn in from the left; another shape
// already there is taken away first.
Contour.prototype.ghost = function (id, instant) {
  this.ghostId = id && this.o.shapes[id] ? id : null;
  var quick = instant || Contour.still();
  if (this.ghostId && !quick) {
    this.root.classList.add('tl-ct-still');
    this.ghostEl.classList.remove('tl-ct-shown');
    void this.root.offsetWidth;
    this.root.classList.remove('tl-ct-still');
  }
  this.paint(quick);
  return this.ghostId && !quick ? Contour.GHOST_MS : 0;
};

Contour.prototype.highlight = function (list) { this.lit = [].concat(list || []).map(Number); this.paint(); };
Contour.prototype.label = function (map) { this.labels = Object.assign({}, map || {}); this.paint(); };

Contour.prototype.stop = function () {
  this.timers.forEach(clearTimeout); this.timers = [];
  this.voices.forEach(function (v) { v.stop(); }); this.voices = [];
  if (this.bars) this.bars.forEach(function (b) { b.classList.remove('tl-ct-sounding'); });
};
Contour.prototype.clear = function () { this.set({}); };
Contour.prototype.set = function (s) {
  s = s || {};
  this.stop();
  this.drawn = !!s.drawn;
  this.ghostId = s.ghost && this.o.shapes[s.ghost] ? s.ghost : null;
  this.lit = [].concat(s.lit || []);
  this.labels = Object.assign({}, s.labels);
  this.paint(true);
};
Contour.prototype.state = function () {
  return { drawn: this.drawn, ghost: this.ghostId, lit: this.lit.slice(), labels: Object.assign({}, this.labels) };
};

// Lowers the row height to the height given, down to the floor.
Contour.prototype.fitView = function (view) {
  this.view = view || null;
  var rows = this.hi - this.lo + 1, row = Contour.ROW_PX;
  if (this.view && this.view.height) row = Math.min(row, (this.view.height - Contour.PAD_PX) / rows);
  row = Math.max(Contour.MIN_ROW_PX, Math.floor(row));
  if (row === this.row) return;
  this.row = row;
  this.render();
};
