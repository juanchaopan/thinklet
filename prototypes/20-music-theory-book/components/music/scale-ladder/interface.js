/* ============================================================
   Scale ladder: its capability interfaces. Turns interface calls into
   the ladder's own commands and its events into interface events, and
   keeps what it shows as state. Its rungs sound on the piano component,
   and a press on it sounds (sound). Rungs are named by degree, 1 being
   the tonic; chords by the degree of their root. The input `mask` hides
   names from the start:
     mask: { name: [degrees] | 'all', numeral: .., technical: .. }
   the input `chords` lists the chords whose columns it may stand, and
   `words` names a chord's notes ({root, third, fifth}).
   Interfaces: point, count, mask, set, play, chord.
     point.highlight [degree]   lights those rungs; the beams and the
                                voicing go
     point.spotlight [degree]   dims every other rung (null: none)
     point.label {degree: text} puts a word on those rungs' cards
     point.steps true | false   marks each step between neighbouring
                                rungs: T, S, or T+S
     count.run {from, to}       counts the degrees from one rung to the
                                other, the first being 1; settles when
                                the last number is up
     mask.hide / mask.reveal {name | numeral | technical: [degree] | 'all'}
                                hides or shows those names
     set.key {tonic, scale}     changes the key or the form; the rungs
                                slide to their new heights and the names
                                that change are written again
     play.run                   plays the scale; settles as it ends
     chord.stand [degree]       stands those chords' columns one after
                                another, each built a third at a time and
                                sounded; settles when the last has sounded
     chord.match [degree] | {at: [degree], chords: [degree]}
                                lays beams from those rungs across the
                                columns; the columns with all those notes
                                light (or exactly `chords`), the others
                                dim (null or []: none)
     chord.bass {chord, at}     voices that chord with the note on rung
                                `at` lowest: names its notes, rings the
                                lowest, adds a, b or c to its numeral
                                (null: none)
     chord.play [degree]        plays those chords in turn, each lighting
                                its column; settles as the last ends
   ============================================================ */
(function () {
  var U = LessonComponents.util;
  var SETTLE_MS = 600;
  var GUARD_MS = 20000;
  var PARTS = ['name', 'numeral', 'technical'];

  // The degrees a mask names: a list, or 'all'.
  function degreesOf(ladder, v) { return v === 'all' ? ladder.range() : U.arr(v).map(Number); }
  // A crossing from its value: a list of rungs, or {at, chords}.
  function crossingOf(v) {
    var at = Array.isArray(v) ? v : v && v.at ? U.arr(v.at) : [];
    if (!at.length) return null;
    return { at: at.map(Number), chords: !Array.isArray(v) && v.chords ? U.arr(v.chords).map(Number) : null };
  }

  function LadderI(host, input) {
    LessonComponents.Base.call(this);
    var self = this;
    Sound.pressable(host);
    this.c = new ScaleLadder(host, Object.assign({}, input, { mode: 'lecture', sound: Piano, onEvent: function (ev) {
      if (ev.type === 'countStep') { if (self.counting && ev.n === ev.total) { var done = self.counting; self.counting = null; setTimeout(done, SETTLE_MS); } return; }
      if (ev.type === 'playEnd') { self.settle('playing'); return; }
      if (ev.type === 'standEnd') { self.settle('standing'); return; }
      if (ev.type === 'chordsEnd') { self.settle('sounding'); return; }
      if (ev.type === 'rungTap') self.emit({ name: 'point.tap', raw: ev });
    } }));
    this.st = { key: { tonic: this.c.o.tonic, scale: this.c.o.scale }, masked: {}, hl: [], spot: null, labels: {}, steps: false, count: null, stood: [], match: null, bass: null };
    if (input.mask) this.hide(input.mask);
  }
  LadderI.prototype = Object.create(LessonComponents.Base.prototype);
  // Resolves the call waiting on the ladder's event of that name.
  LadderI.prototype.settle = function (name) { var r = this[name]; if (r) { this[name] = null; r(); } };
  // Waits for one of the ladder's events, at most GUARD_MS.
  LadderI.prototype.until = function (name, start) {
    var self = this;
    return new Promise(function (res) {
      self[name] = res;
      start();
      setTimeout(function () { if (self[name] === res) { self[name] = null; res(); } }, GUARD_MS);
    });
  };
  // Hides or shows names, kept in the state as lists of degrees.
  LadderI.prototype.hide = function (v) {
    var self = this;
    PARTS.forEach(function (p) {
      if (v[p] === undefined) return;
      var ds = degreesOf(self.c, v[p]), had = self.st.masked[p] || [];
      self.st.masked[p] = had.concat(ds.filter(function (d) { return had.indexOf(d) < 0; }));
      self.c.mask(p, ds);
    });
  };
  LadderI.prototype.show = function (v) {
    var self = this;
    PARTS.forEach(function (p) {
      if (v[p] === undefined) return;
      var ds = degreesOf(self.c, v[p]);
      self.st.masked[p] = (self.st.masked[p] || []).filter(function (d) { return ds.indexOf(d) < 0; });
      self.c.reveal(p, ds);
    });
  };
  // A count drawn at once: every rung from one to the other keeps its
  // number, and the two ends stay lit.
  LadderI.prototype.counted = function (from, to) {
    var c = this.c, L = c.L, dir = to >= from ? 1 : -1;
    c.frame.querySelectorAll('.tl-sl-count').forEach(function (e) { e.remove(); });
    for (var n = 1, d = from; n <= Math.abs(to - from) + 1; n++, d += dir) {
      if (!c.rungs[d]) continue;
      var s = document.createElement('span'); s.className = 'tl-sl-count tl-sl-mark'; s.textContent = String(n);
      s.style.left = L.railR + L.railW + 10 + 'px'; s.style.animation = 'none';
      c.rungs[d].appendChild(s);
    }
    c.highlight([from, to]);
  };
  // Stands columns one after another; in a hurry, all at once.
  LadderI.prototype.standAll = function (ds, hurry) {
    var self = this;
    ds.forEach(function (d) { if (self.st.stood.indexOf(d) < 0) self.st.stood.push(d); });
    if (hurry) { ds.forEach(function (d) { self.c.stand(d, false); }); return null; }
    return ds.reduce(function (p, d) {
      return p.then(function () { return self.until('standing', function () { self.c.stand(d, true); }); });
    }, Promise.resolve());
  };
  LadderI.prototype.call = function (name, v, ctx) {
    var self = this, hurry = ctx && ctx.hurry;
    if (name === 'point.highlight') {
      this.st.hl = U.arr(v).map(Number); this.st.match = null; this.st.bass = null;
      this.c.crossed = null; this.c.voiced = null; this.c.drawCross(false); this.c.drawVoice(false); this.c.highlight(this.st.hl);
      return;
    }
    if (name === 'point.spotlight') { this.st.spot = v ? U.arr(v).map(Number) : null; this.c.spotlight(this.st.spot); return; }
    if (name === 'point.label') { this.st.labels = Object.assign({}, this.st.labels, v); this.c.label(v || {}); return hurry ? null : U.sleep(400); }
    if (name === 'point.steps') { this.st.steps = !!v; if (v) this.c.steps(); else this.c.clearSteps(); return hurry ? null : U.sleep(900); }
    if (name === 'point.clear') { this.setState({ key: this.st.key, masked: this.st.masked, stood: this.st.stood }); return; }
    if (name === 'count.run') {
      var a = Number(v.from), b = Number(v.to);
      this.st.count = { from: a, to: b }; this.st.hl = [a, b];
      if (hurry || a === b) { this.counted(a, b); return; }
      return new Promise(function (res) { self.counting = res; self.c.count(a, b); setTimeout(function () { if (self.counting === res) { self.counting = null; res(); } }, GUARD_MS); });
    }
    if (name === 'mask.hide') { this.hide(v || {}); return; }
    if (name === 'mask.reveal') { this.show(v || {}); return hurry ? null : U.sleep(500); }
    if (name === 'set.key') {
      this.st.key = { tonic: v.tonic || this.st.key.tonic, scale: v.scale || this.st.key.scale };
      if (hurry) { this.c.o.tonic = this.st.key.tonic; this.c.o.scale = this.st.key.scale; this.c.place(false); return; }
      this.c.key(this.st.key);
      return U.sleep(ScaleLadder.MOVE_MS + 300);
    }
    if (name === 'play.run') {
      if (hurry) return;
      return this.until('playing', function () { self.c.play(v || undefined); });
    }
    if (name === 'chord.stand') return this.standAll(U.arr(v).map(Number), hurry);
    if (name === 'chord.match') {
      this.st.match = crossingOf(v);
      this.st.hl = this.st.match ? this.st.match.at.slice() : [];
      this.c.cross(this.st.hl, this.st.match && this.st.match.chords);
      return hurry ? null : U.sleep(500);
    }
    if (name === 'chord.bass') {
      this.st.bass = v && v.chord ? { chord: Number(v.chord), at: Number(v.at) } : null;
      this.c.voice(this.st.bass && this.st.bass.chord, this.st.bass && this.st.bass.at);
      return hurry ? null : U.sleep(600);
    }
    if (name === 'chord.play') {
      if (hurry) return;
      var ds = U.arr(v).map(Number);
      return this.until('sounding', function () { self.c.playChords(ds); });
    }
    throw new Error('scale-ladder: ' + name);
  };
  LadderI.prototype.fit = function (view) {
    this.c.fit(view);
    if (this.st.count) this.counted(this.st.count.from, this.st.count.to);
  };
  LadderI.prototype.stop = function () {
    this.c.stop();
    if (this.counting) { var r = this.counting; this.counting = null; r(); }
    this.settle('playing'); this.settle('standing'); this.settle('sounding');
  };
  LadderI.prototype.getState = function () { return U.clone(this.st); };
  LadderI.prototype.setState = function (s) {
    var self = this, c = this.c; s = s || {};
    this.stop();
    c.clear();
    var key = s.key || this.st.key;
    c.o.tonic = key.tonic; c.o.scale = key.scale; c.descending = false;
    c.masked = { name: {}, numeral: {}, technical: {} };
    PARTS.forEach(function (p) { (s.masked && s.masked[p] || []).forEach(function (d) { c.masked[p][d] = true; }); });
    c.place(false);
    (s.stood || []).forEach(function (d) { c.stood[d] = true; });
    if (s.bass) c.voiced = { chord: s.bass.chord, bass: s.bass.at };
    c.showColumns();
    if (s.steps) c.steps();
    if (s.labels && Object.keys(s.labels).length) c.label(s.labels);
    if (s.count) this.counted(s.count.from, s.count.to);
    else if (s.match) { c.crossed = { at: s.match.at.slice(), chords: s.match.chords ? s.match.chords.slice() : null }; c.highlight(s.match.at); c.drawCross(false); }
    else if ((s.hl || []).length) c.highlight(s.hl);
    if (s.spot) c.spotlight(s.spot);
    this.st = { key: { tonic: key.tonic, scale: key.scale }, masked: U.clone(s.masked || {}), hl: (s.hl || []).slice(), spot: s.spot || null, labels: Object.assign({}, s.labels), steps: !!s.steps, count: s.count || null, stood: (s.stood || []).slice(), match: s.match ? U.clone(s.match) : null, bass: s.bass ? U.clone(s.bass) : null };
    PARTS.forEach(function (p) { if (!self.st.masked[p]) self.st.masked[p] = []; });
  };
  LessonComponents.register('scale-ladder', { interfaces: ['point', 'count', 'mask', 'set', 'play', 'chord'], create: function (h, i) { return new LadderI(h, i); } });
})();
