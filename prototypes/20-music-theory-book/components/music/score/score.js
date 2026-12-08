/* ============================================================
   Score component. Inputs: abc, mode ('lecture' | 'practice'),
   playable, compact, short, caption, brackets, barNumbers. Commands:
   focus, spotlight, highlight, markText, markKey, label, slots, count,
   steps, caption, play, stop, clear, fit; chordAt finds the notes of one
   chord. Events (via onEvent): noteTap, blankTap, countStep, playStart,
   playEnd. Sound goes through the injected source, and only in lectures.
   Colours are the theme constants (--th-*) set on the stage or page.

   A chord is every note, in every voice and on every staff, that starts
   at the same moment of a bar; chords are counted within their bar from
   0. Rests count in the time, so the voices line up. A note belongs to
   a voice, named by its ABC voice id (V:); the ids are taken in the
   order %%score gives them, else in the order the V: lines come.

   Bars are numbered from 1 as the music is written. With barNumbers, the
   number of the first bar of every line but the first bar of all stands
   over the line's top staff, as an exam paper prints it.

   focus({voices, bars: [first, last]}) draws only those voices (all when
   not given) and those bars (all when not given): the music is drawn
   again from that part of the ABC, its bars keep their numbers, a key,
   clef or time change written before the first bar holds, and the
   tempo marking stays only when the first bar is bar 1. A few bars are
   drawn at the smaller size and at the width they need, not stretched
   over the paper. The paper's height eases from the old music's to the
   new; focus(null) draws all the music again. A `short` score (music of
   a bar or two looked at on its own) is drawn the same way without a
   focus: its bars at the smaller size, spread over the width they need,
   in the middle of the paper, with only a little room over and under
   them.

   Brackets are printed with the music, as an exam paper marks where an
   answer goes: { bar, label } brackets all of a bar's notes from below,
   with its label under the bracket; { bar, chord, label, above } one
   chord, and { from: {bar, chord}, to: {bar, chord}, label, above } the
   chords from one to the other. With `above` the bracket hangs over the
   top staff, its ends turned down and its label over it. A bracket
   lights while one of its notes is held lit.

   The paper holds a window and, inside it, the sheet: the drawn music
   with its overlays (marks, counts, bubbles, the playhead). Lines wrap
   by the width the score is given. fit(view) gives it the most room it
   may take ({width, height} in its own pixels, or null for its own
   size): when the music is taller than that, the window shows as many
   whole lines as fit wherever it stands, and the sheet moves one line
   at a time so the line in focus (the bar in the spotlight, the notes
   lit, counted, played or tapped) stays in the middle; an edge with
   more music beyond it fades. Nothing scrolls: the sheet moves by a
   transform, eased as the stage moves, and at once when the system
   asks for reduced motion.
   ============================================================ */
function Score(host, options) {
  this.host = host;
  this.o = Object.assign({ mode: 'lecture', playable: false, compact: false, short: false, brackets: [], barNumbers: false, sound: null, onEvent: function () {} }, options);
  this.notes = [];
  this.timers = [];
  this.tapTimers = [];
  this.voices = [];
  this.view = null;
  this.roll = null;
  this.focusLine = 0;
  this.focused = null;
  this.abc = this.o.abc;
  this.base = 0;
  this.build();
  this.render();
}
Score.SVGNS = 'http://www.w3.org/2000/svg';
Score.LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
Score.ACC = { sharp: '♯', flat: '♭', natural: '♮', dblsharp: '𝄪', dblflat: '𝄫' };
Score.ACC_EN = { sharp: 'sharp', flat: 'flat', natural: 'natural', dblsharp: 'double sharp', dblflat: 'double flat' };
Score.STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
Score.SHIFT = { sharp: 1, flat: -1, natural: 0, dblsharp: 2, dblflat: -2 };
// The element types the score library gives a key change written inside
// a line.
Score.KEY_CHANGE = ['key', 'keySignature'];
Score.TAP_REACH = 30;
Score.TAP_FADE_MS = 2000;
Score.STEP_MS = 620;
Score.FOCUS_MS = 550;
// A bracket: how far from the staves (or the farthest note) it hangs,
// how long its end ticks are, how far from it its label's baseline sits,
// and the room the score keeps above its music for brackets over it, all
// in drawing units.
Score.BRACKET_GAP = 10;
Score.BRACKET_TICK = 6;
Score.BRACKET_LABEL = 17;
Score.BRACKET_ROOM = 30;
// The two sizes music is drawn at: the larger where the paper is wide
// enough for a full line of bars, the smaller elsewhere.
Score.SCALE_WIDE = 1.45;
Score.SCALE_NARROW = 1.15;
Score.WIDE_PAPER = 700;
// The drawing width a focus on a few bars is laid out at: room for the
// clef, key and time signature, and for each bar.
Score.FOCUS_HEAD = 150;
Score.FOCUS_BAR = 170;
// How far either side of a note's head a mark over it reaches, and how
// far above the staff a word may stand and still be in the mark's way,
// in drawing units.
Score.MARK_REACH = 22;
Score.MARK_CLEAR = 30;
Score.uid = 0;

Score.still = function () { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; };
Score.prototype.audible = function () { return this.o.mode === 'lecture' && !!this.o.sound; };

// The voice ids of an ABC tune in the order its staves are drawn.
Score.voiceIds = function (abc) {
  var m = /^%%score\s+(.+)$/m.exec(abc || '');
  if (m) return m[1].match(/[A-Za-z0-9_]+/g) || [];
  var ids = [], re = /^V:\s*([^\s\]]+)/gm, x;
  while ((x = re.exec(abc || ''))) if (ids.indexOf(x[1]) < 0) ids.push(x[1]);
  return ids;
};

// The %%score directive with only the voices kept; a brace or bracket
// left with one voice, or none, goes.
Score.scoreLine = function (line, keep) {
  var s = line.replace(/^%%score\s*/, '').replace(/[A-Za-z0-9_]+/g, function (id) { return keep.indexOf(id) >= 0 ? id : ''; });
  for (var i = 0; i < 6; i++) {
    s = s.replace(/\(\s*\)/g, '').replace(/\{\s*\|?\s*\}/g, '').replace(/\[\s*\|?\s*\]/g, '')
      .replace(/([{[(])\s*\|/g, '$1').replace(/\|\s*([}\])])/g, '$1').replace(/\|\s*\|/g, '|')
      .replace(/^\s*\|/, '').replace(/\|\s*$/, '');
  }
  s = s.replace(/[{[(]\s*([A-Za-z0-9_]+)\s*[}\])]/g, '$1');
  return '%%score ' + s.trim();
};

// An ABC tune's head and each voice's music. Music lines are those
// written [V:id] …, or every line after the K: line when the tune has one
// voice (its id '').
Score.split = function (abc) {
  var lines = String(abc || '').split(/\r?\n/), head = [], body = {}, order = [], seenKey = false;
  var voiced = lines.some(function (l) { return /^\[V:/.test(l); });
  lines.forEach(function (l) {
    var m = /^\[V:\s*([^\]\s]+)\s*\]\s?(.*)$/.exec(l);
    if (voiced && m) { if (body[m[1]] === undefined) { body[m[1]] = ''; order.push(m[1]); } body[m[1]] += ' ' + m[2]; return; }
    if (!voiced && seenKey && !/^%/.test(l)) { if (body[''] === undefined) { body[''] = ''; order.push(''); } body[''] += ' ' + l; return; }
    if (/^K:/.test(l)) seenKey = true;
    head.push(l);
  });
  return { head: head, body: body, order: order };
};
// A voice's music as its bars, the text of each.
Score.barsIn = function (music) {
  var parts = String(music).split(/(:\|\]|\|\]|\|\||:\||\|:|\|)/), list = [], cur = '';
  parts.forEach(function (p, i) { if (i % 2) { list.push(cur); cur = ''; } else cur += p; });
  if (cur.trim()) list.push(cur);
  if (list.length && !list[0].trim()) list.shift();
  return list;
};
// How many bars the music has: the most any voice has.
Score.barsOf = function (abc) {
  var t = Score.split(abc);
  return t.order.reduce(function (most, id) { return Math.max(most, Score.barsIn(t.body[id]).length); }, 0);
};

// Part of an ABC tune: the voices kept and the bars from `first` to
// `last`. A key, clef, time or length change written inside an earlier
// bar is carried to the first bar kept.
Score.slice = function (abc, spec) {
  var t = Score.split(abc), head = t.head, body = t.body, order = t.order;
  var keep = spec && spec.voices && spec.voices.length ? spec.voices.filter(function (v) { return order.indexOf(v) >= 0; }) : order;
  var bars = spec && spec.bars ? spec.bars : null, first = bars ? Math.max(1, bars[0]) : 1;
  var out = head.filter(function (l) {
    var v = /^V:\s*([^\s\]]+)/.exec(l);
    if (v && keep.indexOf(v[1]) < 0) return false;
    if (first > 1 && /^Q:/.test(l)) return false;
    return true;
  }).map(function (l) { return /^%%score\s/.test(l) ? Score.scoreLine(l, keep) : l; });
  keep.forEach(function (id) {
    var list = Score.barsIn(body[id]);
    var last = bars ? Math.min(list.length, bars[1]) : list.length, carry = {};
    list.slice(0, first - 1).forEach(function (b) {
      var re = /\[([KML]):[^\]]*\]/g, m;
      while ((m = re.exec(b))) carry[m[1]] = m[0];
    });
    var music = Object.keys(carry).map(function (k) { return carry[k]; }).join('') + list.slice(first - 1, last).join(' | ') + ' |]';
    out.push(id ? '[V:' + id + '] ' + music : music);
  });
  return out.join('\n');
};

// Every note the score sounds goes through here, so stop() can silence
// the notes already scheduled ahead on the audio clock.
Score.prototype.note = function (midi, delay, dur, velocity) {
  var v = this.o.sound.play(midi, delay, dur, velocity);
  if (v) this.voices.push(v);
};
Score.prototype.silence = function () {
  this.voices.forEach(function (v) { v.stop(); });
  this.voices = [];
};

Score.prototype.build = function () {
  var self = this;
  this.id = 'tl-score-' + (++Score.uid);
  this.host.classList.add('tl-score');
  if (this.o.compact) this.host.classList.add('tl-compact');
  this.host.innerHTML = '';
  this.paper = document.createElement('div'); this.paper.className = 'tl-paper';
  this.window = document.createElement('div'); this.window.className = 'tl-window';
  this.sheet = document.createElement('div'); this.sheet.className = 'tl-sheet';
  this.box = document.createElement('div'); this.box.className = 'tl-svgbox'; this.box.id = this.id;
  this.overlay = document.createElement('div'); this.overlay.className = 'tl-overlay';
  this.playhead = document.createElement('div'); this.playhead.className = 'tl-playhead';
  this.overlay.appendChild(this.playhead);
  this.sheet.appendChild(this.box); this.sheet.appendChild(this.overlay);
  this.window.appendChild(this.sheet);
  this.paper.appendChild(this.window);
  if (this.o.playable && this.o.mode === 'lecture') {
    this.playBtn = document.createElement('button');
    this.playBtn.type = 'button'; this.playBtn.className = 'tl-play'; this.playBtn.setAttribute('aria-label', '播放这段谱');
    this.playBtn.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 3.5v13l11-6.5z"/></svg>';
    this.playBtn.addEventListener('click', function () { if (self.playing) self.stop(); else self.play(); });
    this.paper.appendChild(this.playBtn);
  }
  this.paper.addEventListener('pointerup', function (ev) { if (ev.target === self.paper || ev.target === self.window || ev.target === self.sheet) self.blankTap(); });
  this.host.appendChild(this.paper);
  if (this.o.caption) { var c = document.createElement('p'); c.className = 'tl-caption'; c.textContent = this.o.caption; this.host.appendChild(c); }
  // The music changes height when its width changes; the window follows.
  if (this.ro) this.ro.disconnect();
  if (window.ResizeObserver) {
    var h = 0;
    this.ro = new ResizeObserver(function () { var nh = self.sheet.offsetHeight; if (nh !== h) { h = nh; self.frame(); } });
    this.ro.observe(this.sheet);
  }
};

// Lays the score out for the width it has, then lets the SVG fill that
// width: a full-size score is laid out narrower than the paper and scaled
// up, so on wide screens the notes are larger, and on narrow ones it wraps
// into more lines instead of shrinking. Only when a single bar with its
// clef, key, time signature and instrument names is still wider than the
// paper is the score drawn smaller, just enough to fit. A focus on a few
// bars, or a short score, is drawn at the smaller size, no wider than
// those bars need, in the middle of the paper: it shares the stage with
// what it is looked at with, and the stage scales it up where there is
// room. The score library makes the box as wide as the paper and holds
// its height with a padding measured against the paper's width, so a
// narrower box gets its width, and the height that width gives the
// drawing, after drawing.
Score.prototype.render = function () {
  var self = this;
  this.box.style.width = '';
  var width = Math.max(150, this.box.clientWidth || this.host.clientWidth || 300);
  var few = this.focused && this.focused.bars ? this.focused.bars[1] - this.focused.bars[0] + 1 : this.o.short ? Score.barsOf(this.abc) : 0;
  var scale = this.o.compact ? 1 : (width >= Score.WIDE_PAPER && !few ? Score.SCALE_WIDE : Score.SCALE_NARROW);
  var narrow = 0;
  if (few) {
    var need = (Score.FOCUS_HEAD + Score.FOCUS_BAR * few) * scale;
    if (need < width) { width = need; narrow = Math.round(need); }
  }
  for (var attempt = 0; attempt < 4; attempt++) {
    this.draw(width, scale);
    var over = this.overflow();
    if (over <= 1.01) break;
    scale = scale / over;
  }
  this.svg = this.box.querySelector('svg');
  if (narrow) {
    var vb = (this.svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
    this.box.style.width = narrow + 'px';
    if (vb.length === 4 && vb[2]) this.box.style.paddingBottom = (narrow * vb[3] / vb[2]).toFixed(1) + 'px';
  }
  this.voiceIds = Score.voiceIds(this.abc);
  this.shortenNames();
  this.addDefs();
  this.collect();
  this.drawBrackets();
  this.drawBarNumbers();
  this.svg.setAttribute('tabindex', '0');
  this.svg.setAttribute('role', 'group');
  this.svg.setAttribute('aria-label', '乐谱：方向键换音符，回车听这个音');
  this.svg.addEventListener('pointerup', function (ev) { self.onPointer(ev); });
  this.svg.addEventListener('keydown', function (ev) { self.onKey(ev); });
  this.svg.addEventListener('keyup', function (ev) { if (ev.key === 'Tab') self.host.classList.add('kbd-focus'); });
  this.svg.addEventListener('blur', function () { self.host.classList.remove('kbd-focus'); });
  this.svg.addEventListener('pointerdown', function () { self.host.classList.remove('kbd-focus'); });
};

// The play button sits in the top right corner, so a playable score keeps
// its first line (tempo marking included) below the button and its staves
// clear of the button's column. Brackets over the music get room above it.
// A short score's bars are spread over the width they are given, and it
// keeps only a little room over and under them: it has no play button and
// no tempo marking to make room for.
Score.prototype.draw = function (width, scale) {
  var reserved = this.playBtn ? 52 : 0;
  var layoutWidth = width / scale;
  var over = [].concat(this.o.brackets || []).some(function (b) { return b && b.above; }) ? Score.BRACKET_ROOM : 0;
  var short = this.o.short && !this.focused;
  var top = (this.o.compact ? 6 : this.playBtn ? 62 / scale : short ? 8 : 34) + over;
  var opts = {
    add_classes: true, responsive: 'resize', staffwidth: layoutWidth - 8 - reserved / scale,
    paddingtop: top, paddingbottom: this.o.compact ? 4 : short ? 16 : 52, paddingleft: 2, paddingright: 2 + reserved / scale,
    format: { staffsep: this.o.compact ? 40 : 90, annotationfont: 'Cormorant Garamond 15 italic', tempofont: 'Cormorant Garamond 17 italic', voicefont: 'Cormorant Garamond 16 italic' }
  };
  if (short) opts.format.stretchlast = true;
  if (!this.o.compact) opts.wrap = { minSpacing: 1.6, maxSpacing: 2.7, preferredMeasuresPerLine: layoutWidth < 450 ? 2 : 4 };
  this.visual = ABCJS.renderAbc(this.id, this.abc, opts)[0];
};

// How much wider the drawn music is than the drawing area (1 = it fits).
Score.prototype.overflow = function () {
  var svg = this.box.querySelector('svg'); if (!svg) return 1;
  var vb = (svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
  var w = vb.length === 4 && vb[2] ? vb[2] : svg.getBoundingClientRect().width;
  var right = 0;
  svg.querySelectorAll('.abcjs-staff, .abcjs-note, .abcjs-bar, .abcjs-tempo, .abcjs-dynamics, .abcjs-decoration').forEach(function (e) { var b = e.getBBox(); right = Math.max(right, b.x + b.width); });
  return w ? right / w : 1;
};

// Exam scores name each instrument in full on the first line and by its
// short name (the ABC voice's snm) on later lines. abcjs repeats the full
// name, so later occurrences are replaced here.
Score.prototype.shortenNames = function () {
  var short = {}, re = /name="([^"]+)"[^\n]*?snm="([^"]+)"/g, m;
  while ((m = re.exec(this.abc))) short[m[1]] = m[2];
  var seen = {};
  this.svg.querySelectorAll('text').forEach(function (t) {
    var name = t.textContent;
    if (!short[name]) return;
    if (seen[name]) t.textContent = short[name];
    seen[name] = true;
  });
};

Score.prototype.addDefs = function () {
  var defs = document.createElementNS(Score.SVGNS, 'defs');
  defs.innerHTML = '<filter id="' + this.id + '-glow" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="2.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
    '<radialGradient id="tl-spot-grad" cx="50%" cy="50%" r="60%"><stop offset="0%" style="stop-color:var(--tl-glow);stop-opacity:.24"/><stop offset="70%" style="stop-color:var(--tl-glow);stop-opacity:.08"/><stop offset="100%" style="stop-color:var(--tl-glow);stop-opacity:0"/></radialGradient>';
  this.svg.insertBefore(defs, this.svg.firstChild);
};

Score.prototype.pitchInfo = function (p, key, barAcc) {
  var letter = Score.LETTERS[((p.pitch % 7) + 7) % 7];
  var slot = letter + p.pitch;
  if (barAcc && p.accidental) barAcc[slot] = p.accidental;
  var acc = p.accidental || (barAcc && barAcc[slot]) || key[letter] || null;
  var midi = 60 + 12 * Math.floor(p.pitch / 7) + Score.STEP[letter] + (acc ? Score.SHIFT[acc] : 0);
  var octave = 4 + Math.floor(p.pitch / 7);
  return { pitch: p.pitch, midi: midi, name: letter + (acc ? Score.ACC[acc] : '') + octave, en: acc ? letter + ' ' + Score.ACC_EN[acc] : letter };
};

// Every pitched note in reading order, with its elements, the heads used for
// hit testing, the drawn shapes without text (a note's group also holds its
// text annotation, which can be wider than its neighbours), its bar (as the
// music numbers it, from 0), its voice id, its line, the moment in its bar
// it starts (rests count in the time), pitch, ornament, grace notes and the
// key it is in. A key change inside a line holds from where it is
// written; the naturals it prints to cancel the old key are not part of
// the new one.
Score.prototype.collect = function () {
  var self = this; var out = [];
  var keyOf = function (k) { var m = {}; ((k && k.accidentals) || []).forEach(function (a) { if (a.acc !== 'natural') m[a.note.toUpperCase()] = a.acc; }); return m; };
  var baseKey = {}; try { baseKey = keyOf(this.visual.getKeySignature()); } catch (e) { baseKey = {}; }
  (this.visual.lines || []).forEach(function (line) {
    var g = 0;
    (line.staff || []).forEach(function (staff) {
      var lineKey = staff.key && staff.key.accidentals ? keyOf(staff.key) : baseKey;
      (staff.voices || []).forEach(function (voice) {
        var vid = self.voiceIds[g] !== undefined ? self.voiceIds[g] : String(g);
        g++;
        var barAcc = {}, key = lineKey, t = 0;
        voice.forEach(function (el) {
          if (el.el_type === 'bar') { barAcc = {}; t = 0; return; }
          if (Score.KEY_CHANGE.indexOf(el.el_type) >= 0) { key = keyOf(el); return; }
          if (el.el_type !== 'note') return;
          var at = t;
          t += el.duration || 0;
          if (!el.pitches || !el.abselem) return;
          var elems = (el.abselem.elemset || []).filter(function (x) { return x && x.getBBox; });
          if (!elems.length) return;
          var heads = [], shapes = [];
          elems.forEach(function (e) {
            heads = heads.concat(Array.prototype.slice.call(e.querySelectorAll('.abcjs-notehead')));
            shapes = shapes.concat(e.tagName === 'path' ? [e] : Array.prototype.slice.call(e.querySelectorAll('path')));
          });
          var cls = elems[0].getAttribute('class') || '';
          var m = /abcjs-mm(\d+)/.exec(cls), v = /abcjs-v(\d+)/.exec(cls), l = /\babcjs-l(\d+)\b/.exec(cls);
          var graces = (el.gracenotes || []).map(function (gr) { var info = self.pitchInfo(gr, key, null); info.crushed = !!gr.acciaccatura; return info; });
          out.push({
            index: out.length, bar: (m ? Number(m[1]) : 0) + self.base, voice: v ? v[1] : '0', vid: vid, line: l ? Number(l[1]) : 0, elems: elems,
            heads: heads.length ? heads : elems, shapes: shapes.length ? shapes : elems, at: Math.round(at * 10000),
            pitches: el.pitches.map(function (p) { return self.pitchInfo(p, key, barAcc); }),
            ornament: (el.decoration || []).filter(function (d) { return /trill|turn|mordent|pralltriller/.test(d); })[0] || null,
            graces: graces, key: key, beats: el.duration || .25
          });
        });
      });
    });
  });
  this.notes = out;
};

// The notes of the k-th chord of a bar (from 0): every note in every voice
// that starts at its moment; with `lowest`, only the note sounding lowest.
Score.prototype.chordAt = function (bar, k, lowest) {
  var inBar = this.notesOfBar(bar), moments = [];
  inBar.forEach(function (n) { if (moments.indexOf(n.at) < 0) moments.push(n.at); });
  moments.sort(function (a, b) { return a - b; });
  var at = moments[k]; if (at === undefined) return [];
  var chord = inBar.filter(function (n) { return n.at === at; });
  if (lowest && chord.length) {
    var low = chord.reduce(function (a, n) { return Math.min.apply(null, n.pitches.map(function (p) { return p.midi; })) < Math.min.apply(null, a.pitches.map(function (p) { return p.midi; })) ? n : a; });
    chord = [low];
  }
  return chord.map(function (n) { return n.index; });
};

// The notes a bracket holds: a whole bar, one chord, or the chords from
// one to another.
Score.prototype.bracketNotes = function (br) {
  if (br.from && br.to) {
    var key = function (bar, at) { return bar * 1e9 + at; };
    var first = this.notes[this.chordAt(br.from.bar, br.from.chord)[0]], last = this.notes[this.chordAt(br.to.bar, br.to.chord)[0]];
    if (!first || !last) return [];
    var lo = key(first.bar, first.at), hi = key(last.bar, last.at);
    return this.notes.filter(function (n) { var k = key(n.bar, n.at); return k >= lo && k <= hi; }).map(function (n) { return n.index; });
  }
  if (br.chord !== undefined && br.chord !== null) return this.chordAt(br.bar, br.chord);
  return this.notesOfBar(br.bar).map(function (n) { return n.index; });
};

// The brackets printed with the music: from the first note head they
// hold to the last, under the staves and the lowest stem with the label
// under it, or over the top staff and the highest stem with the label
// over it.
Score.prototype.drawBrackets = function () {
  var self = this;
  [].concat(this.o.brackets || []).forEach(function (br) {
    if (!br) return;
    var idx = self.bracketNotes(br); if (!idx.length) return;
    var ns = idx.map(function (i) { return self.notes[i]; });
    var heads = self.boxOf(ns.reduce(function (a, n) { return a.concat(n.heads); }, []));
    var body = self.boxOf(ns.reduce(function (a, n) { return a.concat(n.shapes); }, []));
    var sys = self.systemAround(heads), up = !!br.above, x1 = heads.x - 3, x2 = heads.x + heads.w + 3;
    var y = up ? Math.min(sys.top, body.y) - Score.BRACKET_GAP : Math.max(sys.bottom, body.y + body.h) + Score.BRACKET_GAP;
    var tip = up ? y + Score.BRACKET_TICK : y - Score.BRACKET_TICK;
    var g = document.createElementNS(Score.SVGNS, 'g');
    g.setAttribute('class', 'tl-bracket'); g.setAttribute('data-notes', idx.join(','));
    var p = document.createElementNS(Score.SVGNS, 'path');
    p.setAttribute('d', 'M' + x1 + ' ' + tip + ' V ' + y + ' H ' + x2 + ' V ' + tip);
    g.appendChild(p);
    if (br.label !== undefined && br.label !== null && br.label !== '') {
      var t = document.createElementNS(Score.SVGNS, 'text');
      t.setAttribute('class', 'tl-bracket-no'); t.setAttribute('x', (x1 + x2) / 2);
      t.setAttribute('y', up ? y - 6 : y + Score.BRACKET_LABEL);
      t.textContent = String(br.label);
      g.appendChild(t);
    }
    self.svg.appendChild(g);
  });
};

// The number of each line's first bar over the left end of its top staff,
// except bar 1.
Score.prototype.drawBarNumbers = function () {
  if (!this.o.barNumbers) return;
  var self = this, first = {};
  this.notes.forEach(function (n) { if (first[n.line] === undefined || n.bar < first[n.line]) first[n.line] = n.bar; });
  Object.keys(first).forEach(function (l) {
    var no = first[l] + 1; if (no === 1) return;
    var top = null;
    self.svg.querySelectorAll('.abcjs-staff.abcjs-l' + l).forEach(function (s) { var b = s.getBBox(); if (!top || b.y < top.y) top = b; });
    if (!top) return;
    var t = document.createElementNS(Score.SVGNS, 'text');
    t.setAttribute('class', 'tl-barno'); t.setAttribute('x', top.x + 1); t.setAttribute('y', top.y - 9);
    t.textContent = String(no);
    self.svg.appendChild(t);
  });
};

/* ---------- focus: part of the music drawn again ---------- */

Score.prototype.focus = function (spec, instant) {
  spec = spec && (spec.voices || spec.bars) ? { voices: spec.voices || null, bars: spec.bars || null } : null;
  if (JSON.stringify(spec) === JSON.stringify(this.focused)) return;
  var self = this, p = this.paper, h0 = p.offsetHeight;
  this.stop(); this.clearTap(); this.held = {};
  this.overlay.querySelectorAll('.tl-badge, .tl-count, .tl-bubble, .tl-step-no').forEach(function (m) { m.remove(); });
  this.stepsShown = null;
  this.focused = spec;
  this.abc = spec ? Score.slice(this.o.abc, spec) : this.o.abc;
  this.base = spec && spec.bars ? Math.max(1, spec.bars[0]) - 1 : 0;
  this.focusLine = 0;
  clearTimeout(this.focusTimer);
  p.style.transition = ''; p.style.height = ''; p.style.overflow = '';
  this.render();
  this.frame();
  if (instant || Score.still() || !h0) return;
  var h1 = p.offsetHeight;
  if (Math.abs(h1 - h0) > 2) {
    p.style.height = h0 + 'px'; p.style.overflow = 'hidden';
    void p.offsetHeight;
    p.style.transition = 'height ' + Score.FOCUS_MS + 'ms cubic-bezier(.6, 0, .25, 1)';
    p.style.height = h1 + 'px';
    this.focusTimer = setTimeout(function () { p.style.transition = ''; p.style.height = ''; p.style.overflow = ''; self.frame(); }, Score.FOCUS_MS + 40);
  }
  this.sheet.classList.remove('tl-refocus'); void this.sheet.offsetWidth; this.sheet.classList.add('tl-refocus');
};

/* ---------- room: whole lines in a window ---------- */

Score.prototype.fit = function (view) {
  this.view = view && view.height > 0 ? { width: view.width, height: view.height } : null;
  this.frame();
};

// Each line's band on the sheet, in its own pixels: from halfway to the
// line above to halfway to the line below (the sheet's top and bottom
// for the first and last).
Score.prototype.bands = function () {
  if (!this.svg) return [];
  var sr = this.sheet.getBoundingClientRect(), k = sr.height / (this.sheet.offsetHeight || 1) || 1, lines = {};
  this.svg.querySelectorAll('[class]').forEach(function (e) {
    var l = /\babcjs-l(\d+)\b/.exec(e.getAttribute('class')); if (!l) return;
    var b = e.getBoundingClientRect(); if (!b.height && !b.width) return;
    var top = (b.top - sr.top) / k, bottom = (b.bottom - sr.top) / k, n = Number(l[1]);
    var x = lines[n] || (lines[n] = { top: Infinity, bottom: -Infinity });
    x.top = Math.min(x.top, top); x.bottom = Math.max(x.bottom, bottom);
  });
  var list = Object.keys(lines).map(Number).sort(function (a, b) { return a - b; }).map(function (n) { return lines[n]; });
  var H = this.sheet.offsetHeight;
  return list.map(function (x, i) {
    return { top: i ? (list[i - 1].bottom + x.top) / 2 : 0, bottom: i < list.length - 1 ? (x.bottom + list[i + 1].top) / 2 : H };
  });
};

// Sizes the window to the room given: all the music when it fits, else
// the most whole lines that fit wherever the window stands.
Score.prototype.frame = function () {
  var w = this.window;
  if (!this.view || !this.svg) { this.unroll(); return; }
  var chrome = this.host.offsetHeight - w.offsetHeight, room = this.view.height - chrome, H = this.sheet.offsetHeight;
  var bands = this.bands(), n = bands.length;
  if (n < 2 || H <= room) { this.unroll(); return; }
  var span = function (s, k) { return bands[s + k - 1].bottom - bands[s].top; };
  var most = function (k) { var m = 0; for (var s = 0; s + k <= n; s++) m = Math.max(m, span(s, k)); return m; };
  var k = 1;
  for (var t = n - 1; t >= 1; t--) if (most(t) <= room) { k = t; break; }
  this.roll = { bands: bands, k: k, height: Math.ceil(most(k)) };
  w.classList.add('tl-rolled');
  w.style.height = this.roll.height + 'px';
  this.show();
};
Score.prototype.unroll = function () {
  this.roll = null;
  this.window.classList.remove('tl-rolled', 'tl-more-up', 'tl-more-down');
  this.window.style.height = '';
  this.sheet.style.transform = '';
};
// Moves the sheet so the line in focus stands in the middle of the
// window's lines.
Score.prototype.show = function () {
  var r = this.roll; if (!r) return;
  var n = r.bands.length, k = r.k;
  var start = Math.max(0, Math.min(n - k, (this.focusLine || 0) - Math.floor((k - 1) / 2)));
  var top = r.bands[start].top, len = r.bands[start + k - 1].bottom - top;
  var y = top - (r.height - len) / 2;
  this.sheet.style.transform = y > .5 || y < -.5 ? 'translateY(' + (-y).toFixed(1) + 'px)' : '';
  this.window.classList.toggle('tl-more-up', start > 0);
  this.window.classList.toggle('tl-more-down', start + k < n);
};
// The line a note is on becomes the line in focus.
Score.prototype.follow = function (n) {
  if (!n || n.line === this.focusLine) return;
  this.focusLine = n.line;
  this.show();
};

// The diatonic neighbour of a note in its key: one letter up or down.
Score.prototype.neighbour = function (n, step) {
  var p = n.pitches[0];
  return this.pitchInfo({ pitch: p.pitch + step }, n.key, null).midi;
};

// How a note actually sounds when tapped: ornaments and grace notes are
// played out, so a child hears what the sign means.
Score.prototype.realise = function (n) {
  var main = n.pitches[0].midi; var up = this.neighbour(n, 1); var down = this.neighbour(n, -1);
  var fast = .085;
  if (n.ornament === 'trill') {
    var seq = []; for (var i = 0; i < 12; i++) seq.push([i % 2 ? up : main, fast]);
    seq.push([main, .7]); return seq;
  }
  if (n.ornament === 'turn') return [[up, .14], [main, .14], [down, .14], [main, .8]];
  if (n.ornament === 'uppermordent' || n.ornament === 'pralltriller') return [[main, fast], [up, fast], [main, .9]];
  if (n.ornament === 'lowermordent' || n.ornament === 'mordent') return [[main, fast], [down, fast], [main, .9]];
  if (n.graces.length) {
    var g = n.graces[0];
    return g.crushed ? [[g.midi, .06], [main, .9]] : [[g.midi, .45], [main, .45]];
  }
  return null;
};

Score.prototype.boxOf = function (elems) {
  var x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = -Infinity;
  elems.forEach(function (e) { var b = e.getBBox(); x1 = Math.min(x1, b.x); x2 = Math.max(x2, b.x + b.width); y1 = Math.min(y1, b.y); y2 = Math.max(y2, b.y + b.height); });
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1, cx: (x1 + x2) / 2, cy: (y1 + y2) / 2 };
};

Score.prototype.staffAround = function (b) {
  var top = Infinity, bottom = -Infinity;
  this.svg.querySelectorAll('.abcjs-staff').forEach(function (s) {
    var r = s.getBBox(); if (b.cy < r.y - 60 || b.cy > r.y + r.height + 60) return;
    top = Math.min(top, r.y); bottom = Math.max(bottom, r.y + r.height);
  });
  return { top: top, bottom: bottom };
};

// Where a mark above a note goes: centred on its head, over the staff,
// over the note's own stem or flag, and over any word written just above
// the staff where the mark would stand (a tempo marking, pizz.), so the
// mark and the word do not cover each other.
Score.prototype.above = function (n, gap) {
  var head = this.boxOf(n.heads); var body = this.boxOf(n.shapes); var st = this.staffAround(head);
  var top = Math.min(st.top, body.y);
  this.svg.querySelectorAll('text').forEach(function (t) {
    var b = t.getBBox();
    if (!b.width || b.y + b.height > st.top + 2 || b.y + b.height < top - gap - Score.MARK_CLEAR) return;
    if (b.x > head.cx + Score.MARK_REACH || b.x + b.width < head.cx - Score.MARK_REACH) return;
    top = Math.min(top, b.y);
  });
  return this.toSheet(head.cx, top - gap);
};

// SVG user units to pixels on the sheet, for HTML overlays; the sheet
// moves with the music, so the overlays move with it.
Score.prototype.toSheet = function (x, y) {
  var pt = this.svg.createSVGPoint(); pt.x = x; pt.y = y;
  var p = pt.matrixTransform(this.svg.getScreenCTM());
  var r = this.sheet.getBoundingClientRect(), k = r.width / (this.sheet.offsetWidth || 1) || 1;
  return { x: (p.x - r.left) / k, y: (p.y - r.top) / k };
};

Score.prototype.emit = function (type, data) { this.o.onEvent(Object.assign({ type: type }, data || {})); };

// The note under a tap: the nearest head within reach (in drawing units) of
// the tap, on the system under the finger. Taps further away hit nothing.
Score.prototype.nearest = function (clientX, clientY) {
  var pt = this.svg.createSVGPoint(); pt.x = clientX; pt.y = clientY;
  var m = this.svg.getScreenCTM(); if (!m) return null;
  var p = pt.matrixTransform(m.inverse());
  var self = this, best = null, bestD = Infinity;
  this.notes.forEach(function (n) {
    var b = self.boxOf(n.heads); var st = self.staffAround(b);
    if (p.y < Math.min(st.top, b.y) - 36 || p.y > Math.max(st.bottom, b.y + b.h) + 36) return;
    var dx = Math.max(0, Math.abs(p.x - b.cx) - b.w / 2); var dy = Math.max(0, Math.abs(p.y - b.cy) - b.h / 2);
    if (dx > Score.TAP_REACH) return;
    var d = dx * dx + dy * dy * .25; if (d < bestD) { bestD = d; best = n; }
  });
  return best;
};

Score.prototype.onPointer = function (ev) {
  var n = this.nearest(ev.clientX, ev.clientY);
  if (!n) { this.blankTap(); return; }
  this.current = n.index; this.tap(n);
};

Score.prototype.blankTap = function () {
  this.clearTap();
  this.emit('blankTap', {});
};

Score.prototype.onKey = function (ev) {
  if (!this.notes.length) return;
  if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
    ev.preventDefault();
    var cur = this.current === undefined ? -1 : this.current;
    this.current = Math.min(this.notes.length - 1, Math.max(0, cur + (ev.key === 'ArrowRight' ? 1 : -1)));
    this.tap(this.notes[this.current]);
  } else if (ev.key === 'Enter' || ev.key === ' ') {
    ev.preventDefault(); if (this.current !== undefined) this.tap(this.notes[this.current]);
  } else if (ev.key === 'Escape') {
    this.blankTap();
  }
};

// A tap lights the note, plays it (lectures only) and reports it; the light
// and any caption fade by themselves after a moment.
Score.prototype.tap = function (n) {
  var self = this;
  this.clearTap();
  this.tapLit = [n.index];
  this.lit([n.index]);
  this.follow(n);
  this.ripple(n);
  if (this.audible()) {
    var seq = this.realise(n);
    if (seq) { var t = 0; seq.forEach(function (s) { self.note(s[0], t, s[1]); t += s[1]; }); }
    else n.pitches.forEach(function (p) { self.note(p.midi, 0, .9); });
  }
  this.emit('noteTap', { index: n.index, bar: n.bar + 1, voice: n.vid, name: n.pitches[0].name, en: n.pitches[0].en, ornament: n.ornament, midi: n.pitches.map(function (p) { return p.midi; }) });
  this.tapTimers.push(setTimeout(function () {
    self.overlay.querySelectorAll('.tl-bubble').forEach(function (b) { b.classList.add('out'); });
    self.unlitIndices(self.tapLit || []);
  }, Score.TAP_FADE_MS));
  this.tapTimers.push(setTimeout(function () { self.overlay.querySelectorAll('.tl-bubble.out').forEach(function (b) { b.remove(); }); }, Score.TAP_FADE_MS + 600));
};

Score.prototype.clearTap = function () {
  this.tapTimers.forEach(clearTimeout); this.tapTimers = [];
  this.unlitIndices(this.tapLit || []); this.tapLit = null;
  this.overlay.querySelectorAll('.tl-bubble').forEach(function (b) { b.remove(); });
};

Score.prototype.ripple = function (n) {
  var b = this.boxOf(n.heads);
  var c = document.createElementNS(Score.SVGNS, 'circle');
  c.setAttribute('class', 'tl-mark tl-ripple'); c.setAttribute('cx', b.cx); c.setAttribute('cy', b.cy); c.setAttribute('r', Math.max(8, b.w));
  this.svg.appendChild(c);
  setTimeout(function () { c.remove(); }, 600);
};

Score.prototype.lit = function (indices) {
  var self = this;
  indices.forEach(function (i) { var n = self.notes[i]; if (!n) return; n.elems.forEach(function (e) { e.classList.add('tl-lit'); e.setAttribute('filter', 'url(#' + self.id + '-glow)'); }); });
};
Score.prototype.unlitIndices = function (indices) {
  var self = this; var held = this.held || {};
  indices.forEach(function (i) { var n = self.notes[i]; if (!n || held[i]) return; n.elems.forEach(function (e) { e.classList.remove('tl-lit'); e.removeAttribute('filter'); }); });
};
// Every lit note goes dark; the key signatures and the words of the
// music keep their own light (markKey, markText).
Score.prototype.unlitAll = function () {
  this.svg.querySelectorAll('.tl-lit:not(.abcjs-key-signature):not(.tl-lit-text)').forEach(function (e) { e.classList.remove('tl-lit'); e.removeAttribute('filter'); });
};

// Notes the workflow asked to keep lit stay lit after a tap fades; the
// first of them brings its line into view. A bracket holding a held note
// lights with it.
Score.prototype.highlight = function (indices) {
  var self = this; this.held = {};
  this.unlitAll(); indices.forEach(function (i) { self.held[i] = true; }); this.lit(indices);
  this.svg.querySelectorAll('.tl-bracket').forEach(function (g) {
    var on = (g.getAttribute('data-notes') || '').split(',').some(function (i) { return i !== '' && self.held[Number(i)]; });
    g.classList.toggle('tl-lit', on);
  });
  if (indices.length) this.follow(this.notes[indices[0]]);
};

// Lights words written in the music (a tempo marking, pizz., dolce):
// each {text} anywhere, or {text, bar, voice} only among that bar's
// notes in that voice. They stay lit until the next call.
Score.prototype.markText = function (list) {
  var self = this;
  this.svg.querySelectorAll('.tl-lit-text').forEach(function (t) { t.classList.remove('tl-lit', 'tl-lit-text'); t.removeAttribute('filter'); });
  [].concat(list || []).forEach(function (m) {
    if (!m || m.text === undefined) return;
    var want = String(m.text).trim();
    var pool = m.bar ? self.notesOfBar(m.bar, m.voice).reduce(function (a, n) { return a.concat(n.elems); }, []) : null;
    self.svg.querySelectorAll('text').forEach(function (t) {
      if (t.textContent.trim() !== want) return;
      if (pool && !pool.some(function (e) { return e === t || e.contains(t); })) return;
      t.classList.add('tl-lit', 'tl-lit-text'); t.setAttribute('filter', 'url(#' + self.id + '-glow)');
      var line = /\babcjs-l(\d+)\b/.exec(t.getAttribute('class') || '');
      if (line) self.follow({ line: Number(line[1]) });
    });
  });
};

// Lights the key signatures, so the sharps and flats that change the
// notes can be pointed at; they stay lit until turned off.
Score.prototype.markKey = function (on) {
  var self = this;
  this.svg.querySelectorAll('.abcjs-key-signature').forEach(function (e) {
    e.classList.toggle('tl-lit', !!on);
    if (on) e.setAttribute('filter', 'url(#' + self.id + '-glow)'); else e.removeAttribute('filter');
  });
};

// A bar's notes as the music numbers the bar (from 1), in every voice or
// in the voice named.
Score.prototype.notesOfBar = function (bar, voice) {
  return this.notes.filter(function (n) { return n.bar === bar - 1 && (voice === undefined || voice === null || n.vid === voice); });
};

Score.prototype.spotlight = function (bar) {
  this.svg.querySelectorAll('.tl-spot').forEach(function (s) { s.remove(); });
  this.svg.querySelectorAll('.tl-dim').forEach(function (e) { e.classList.remove('tl-dim'); });
  if (!bar) { this.highlight([]); return; }
  var inBar = this.notesOfBar(bar);
  if (!inBar.length) return;
  var keep = new Set(); inBar.forEach(function (n) { n.elems.forEach(function (e) { keep.add(e); }); });
  this.notes.forEach(function (n) { n.elems.forEach(function (e) { if (!keep.has(e)) e.classList.add('tl-dim'); }); });
  var b = this.boxOf(inBar.reduce(function (a, n) { return a.concat(n.shapes); }, []));
  var st = this.staffAround(b);
  var top = Math.min(b.y, st.top) - 22, bottom = Math.max(b.y + b.h, st.bottom) + 22;
  var e = document.createElementNS(Score.SVGNS, 'ellipse');
  e.setAttribute('class', 'tl-mark tl-spot'); e.setAttribute('cx', b.cx); e.setAttribute('cy', (top + bottom) / 2);
  e.setAttribute('rx', b.w / 2 + 40); e.setAttribute('ry', (bottom - top) / 2 + 10);
  this.svg.insertBefore(e, this.svg.querySelector('defs').nextSibling);
  requestAnimationFrame(function () { requestAnimationFrame(function () { e.classList.add('on'); }); });
  this.highlight(inBar.map(function (n) { return n.index; }));
};

Score.prototype.label = function (index, text) {
  var n = this.notes[index]; if (!n) return;
  var p = this.above(n, 18);
  var d = document.createElement('div'); d.className = 'tl-badge'; d.textContent = text;
  d.style.left = p.x + 'px'; d.style.top = p.y + 'px'; d.style.animationDelay = (index % 5) * 60 + 'ms';
  this.overlay.appendChild(d);
};

Score.prototype.caption = function (index, html) {
  this.overlay.querySelectorAll('.tl-bubble').forEach(function (e) { e.remove(); });
  var n = this.notes[index]; if (!n) return;
  this.follow(n);
  var p = this.above(n, 4);
  var d = document.createElement('div'); d.className = 'tl-bubble'; d.innerHTML = html;
  d.style.left = Math.max(70, Math.min(this.sheet.offsetWidth - 70, p.x)) + 'px'; d.style.top = p.y + 'px';
  this.overlay.appendChild(d);
};

// Returns where each answer box sits, so an answering component can own it.
Score.prototype.slots = function (indices) {
  var self = this; var places = [];
  indices.forEach(function (i, k) {
    var n = self.notes[i]; if (!n) return;
    var b = self.boxOf(n.heads); var st = self.staffAround(b); var body = self.boxOf(n.shapes);
    var y = Math.max(st.bottom, body.y + body.h) + 14;
    var r = document.createElementNS(Score.SVGNS, 'rect');
    r.setAttribute('class', 'tl-mark tl-slot'); r.setAttribute('x', b.cx - 16); r.setAttribute('y', y);
    r.setAttribute('width', 32); r.setAttribute('height', 32); r.setAttribute('rx', 8); r.style.animationDelay = k * 70 + 'ms';
    self.svg.appendChild(r);
    places.push(self.toSheet(b.cx, y + 16));
  });
  return places;
};

Score.prototype.count = function (indices) {
  var self = this; this.clearTimers();
  var list = indices || this.notes.map(function (n) { return n.index; });
  var reduce = Score.still();
  list.forEach(function (idx, k) {
    self.timers.push(setTimeout(function () {
      var n = self.notes[idx]; self.unlitAll(); self.lit([idx]); self.follow(n);
      if (self.audible()) n.pitches.forEach(function (p) { self.note(p.midi, 0, .5, .6); });
      var p = self.above(n, 14);
      var d = document.createElement('div'); d.className = 'tl-count'; d.textContent = String(k + 1);
      d.style.left = p.x + 'px'; d.style.top = p.y + 'px'; self.overlay.appendChild(d);
      self.emit('countStep', { n: k + 1, index: idx });
      if (k === list.length - 1) self.timers.push(setTimeout(function () { self.unlitAll(); }, 900));
    }, k * (reduce ? 150 : 650)));
  });
};

// Counts the lines and spaces from one note to another, both counted.
// A ghost head stands on every line and space between them, on a slope
// from the first note to the second, and each place gets its number just
// above its head as it sounds the note of the key on that line or space.
// The numbers stay; the last one is how many lines and spaces apart the
// notes are. With `instant`, everything is drawn at once and nothing
// sounds.
Score.prototype.steps = function (a, b, instant) {
  var self = this; this.clearTimers();
  this.clearSteps();
  var na = this.notes[a], nb = this.notes[b]; if (!na || !nb) return;
  var pa = na.pitches[0].pitch, pb = nb.pitches[0].pitch, dir = pb >= pa ? 1 : -1, total = Math.abs(pb - pa) + 1;
  var ha = this.boxOf(na.heads), hb = this.boxOf(nb.heads);
  this.stepsShown = [a, b];
  this.follow(na);
  var gap = Score.still() ? 160 : Score.STEP_MS;
  function place(k) {
    var t = total > 1 ? k / (total - 1) : 0;
    var x = ha.cx + (hb.cx - ha.cx) * t, y = ha.cy + (hb.cy - ha.cy) * t;
    if (k > 0 && k < total - 1) {
      var g = document.createElementNS(Score.SVGNS, 'ellipse');
      g.setAttribute('class', 'tl-mark tl-ghost'); g.setAttribute('cx', x); g.setAttribute('cy', y);
      g.setAttribute('rx', ha.w * .42); g.setAttribute('ry', ha.h * .4);
      g.setAttribute('transform', 'rotate(-18 ' + x + ' ' + y + ')');
      self.svg.appendChild(g);
    } else self.lit([k ? b : a]);
    var p = self.toSheet(x, y - ha.h * 1.15);
    var d = document.createElement('div'); d.className = 'tl-step-no'; d.textContent = String(k + 1);
    d.style.left = p.x + 'px'; d.style.top = p.y + 'px';
    if (instant) d.style.animation = 'none';
    self.overlay.appendChild(d);
    if (!instant && self.audible()) self.note(self.pitchInfo({ pitch: pa + dir * k }, na.key, null).midi, 0, .5, .6);
    if (!instant) self.emit('countStep', { n: k + 1, total: total });
  }
  this.held = {}; this.held[a] = true; this.held[b] = true;
  if (instant) { for (var k = 0; k < total; k++) place(k); return; }
  for (var j = 0; j < total; j++) (function (k) { self.timers.push(setTimeout(function () { place(k); }, k * gap)); })(j);
};
Score.prototype.clearSteps = function () {
  this.stepsShown = null;
  this.svg.querySelectorAll('.tl-ghost').forEach(function (m) { m.remove(); });
  this.overlay.querySelectorAll('.tl-step-no').forEach(function (m) { m.remove(); });
};

Score.prototype.clearTimers = function () { this.timers.forEach(clearTimeout); this.timers = []; };

// Plays the notes (all, or one bar) in time; a glowing playhead walks over
// the system and each note lights as it sounds.
Score.prototype.play = function (bar) {
  var self = this; this.stop();
  if (!this.audible()) return;
  var list = bar ? this.notesOfBar(bar) : this.notes;
  if (!list.length) return;
  var secPerWhole = 4 * 60 / 84;
  var voices = {};
  list.forEach(function (n) { (voices[n.voice] = voices[n.voice] || []).push(n); });
  var schedule = [];
  Object.keys(voices).forEach(function (v) {
    var t = 0;
    voices[v].forEach(function (n) { var dur = n.beats * secPerWhole; schedule.push({ n: n, t: t, dur: dur, lead: v === '0' }); t += dur; });
  });
  var end = schedule.reduce(function (m, s) { return Math.max(m, s.t + s.dur); }, 0);
  this.playing = true;
  if (this.playBtn) this.playBtn.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 4h4v12H5zM11 4h4v12h-4z"/></svg>';
  this.emit('playStart', { bar: bar || null });
  schedule.forEach(function (s) {
    s.n.pitches.forEach(function (p) { self.note(p.midi, s.t, s.dur, .75); });
    self.timers.push(setTimeout(function () {
      self.lit([s.n.index]);
      self.timers.push(setTimeout(function () { self.unlitIndices([s.n.index]); }, Math.max(120, s.dur * 1000 - 40)));
      if (s.lead) {
        self.follow(s.n);
        var b = self.boxOf(s.n.heads);
        var sys = self.systemAround(b);
        var p1 = self.toSheet(b.cx, sys.top - 10); var p2 = self.toSheet(b.cx, sys.bottom + 10);
        self.playhead.style.left = p1.x + 'px'; self.playhead.style.top = p1.y + 'px'; self.playhead.style.height = (p2.y - p1.y) + 'px';
        self.playhead.classList.add('on');
      }
    }, s.t * 1000));
  });
  this.timers.push(setTimeout(function () { self.voices = []; self.stop(); self.emit('playEnd', {}); }, end * 1000 + 200));
};

// The whole system (all staves played together) that holds a box, so the
// playhead spans the violin and both piano staves.
Score.prototype.systemAround = function (b) {
  var staves = Array.prototype.map.call(this.svg.querySelectorAll('.abcjs-staff'), function (s) { return s.getBBox(); });
  staves.sort(function (a, c) { return a.y - c.y; });
  var groups = []; var cur = null;
  staves.forEach(function (r) {
    if (cur && r.y - cur.bottom < 70) { cur.bottom = Math.max(cur.bottom, r.y + r.height); }
    else { cur = { top: r.y, bottom: r.y + r.height }; groups.push(cur); }
  });
  var found = groups.find(function (g) { return b.cy >= g.top - 60 && b.cy <= g.bottom + 60; });
  return found || { top: b.y, bottom: b.y + b.h };
};

// Stops a playback or a count: timers are cleared and every note still
// queued or sounding is silenced.
Score.prototype.stop = function () {
  this.clearTimers();
  this.silence();
  this.playing = false; this.playhead.classList.remove('on');
  if (this.playBtn) this.playBtn.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 3.5v13l11-6.5z"/></svg>';
  var held = this.held || {};
  this.unlitIndices(this.notes.map(function (n) { return n.index; }).filter(function (i) { return !held[i]; }));
};

Score.prototype.clear = function () {
  this.stop(); this.clearTap(); this.spotlight(null); this.held = {}; this.unlitAll();
  this.markKey(false);
  this.markText([]);
  this.clearSteps();
  this.svg.querySelectorAll('.tl-mark').forEach(function (m) { m.remove(); });
  this.overlay.querySelectorAll('.tl-badge, .tl-count, .tl-bubble').forEach(function (m) { m.remove(); });
};
