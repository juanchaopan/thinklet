/* ============================================================
   Scale ladder: its capability interfaces. Turns interface calls into
   the ladder's own commands and its events into interface events, and
   keeps what it shows as state. Its rungs sound on the piano component,
   and a press on it sounds (sound). Rungs are named by degree, 1 being
   the tonic. The input `mask` hides names from the start:
     mask: { name: [degrees] | 'all', numeral: .., technical: .. }
   Interfaces: point, count, mask, set, play.
     point.highlight [degree]   lights those rungs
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
   ============================================================ */
(function () {
  var U = LessonComponents.util;
  var SETTLE_MS = 600;
  var PARTS = ['name', 'numeral', 'technical'];

  // The degrees a mask names: a list, or 'all'.
  function degreesOf(ladder, v) { return v === 'all' ? ladder.range() : U.arr(v).map(Number); }

  function LadderI(host, input) {
    LessonComponents.Base.call(this);
    var self = this;
    Sound.pressable(host);
    this.c = new ScaleLadder(host, Object.assign({}, input, { mode: 'lecture', sound: Piano, onEvent: function (ev) {
      if (ev.type === 'countStep') { if (self.counting && ev.n === ev.total) { var done = self.counting; self.counting = null; setTimeout(done, SETTLE_MS); } return; }
      if (ev.type === 'playEnd') { if (self.playing) { var end = self.playing; self.playing = null; end(); } return; }
      if (ev.type === 'rungTap') self.emit({ name: 'point.tap', raw: ev });
    } }));
    this.st = { key: { tonic: this.c.o.tonic, scale: this.c.o.scale }, masked: {}, hl: [], spot: null, labels: {}, steps: false, count: null };
    if (input.mask) this.hide(input.mask);
  }
  LadderI.prototype = Object.create(LessonComponents.Base.prototype);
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
  LadderI.prototype.call = function (name, v, ctx) {
    var self = this, hurry = ctx && ctx.hurry;
    if (name === 'point.highlight') { this.st.hl = U.arr(v).map(Number); this.c.highlight(this.st.hl); return; }
    if (name === 'point.spotlight') { this.st.spot = v ? U.arr(v).map(Number) : null; this.c.spotlight(this.st.spot); return; }
    if (name === 'point.label') { this.st.labels = Object.assign({}, this.st.labels, v); this.c.label(v || {}); return hurry ? null : U.sleep(400); }
    if (name === 'point.steps') { this.st.steps = !!v; if (v) this.c.steps(); else this.c.clearSteps(); return hurry ? null : U.sleep(900); }
    if (name === 'point.clear') { this.setState({ key: this.st.key, masked: this.st.masked }); return; }
    if (name === 'count.run') {
      var a = Number(v.from), b = Number(v.to);
      this.st.count = { from: a, to: b }; this.st.hl = [a, b];
      if (hurry || a === b) { this.counted(a, b); return; }
      return new Promise(function (res) { self.counting = res; self.c.count(a, b); setTimeout(function () { if (self.counting === res) { self.counting = null; res(); } }, 20000); });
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
      return new Promise(function (res) { self.playing = res; self.c.play(v || undefined); setTimeout(function () { if (self.playing === res) { self.playing = null; res(); } }, 20000); });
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
    if (this.playing) { var p = this.playing; this.playing = null; p(); }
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
    if (s.steps) c.steps();
    if (s.labels && Object.keys(s.labels).length) c.label(s.labels);
    if (s.count) this.counted(s.count.from, s.count.to);
    else if ((s.hl || []).length) c.highlight(s.hl);
    if (s.spot) c.spotlight(s.spot);
    this.st = { key: { tonic: key.tonic, scale: key.scale }, masked: U.clone(s.masked || {}), hl: (s.hl || []).slice(), spot: s.spot || null, labels: Object.assign({}, s.labels), steps: !!s.steps, count: s.count || null };
    PARTS.forEach(function (p) { if (!self.st.masked[p]) self.st.masked[p] = []; });
  };
  LessonComponents.register('scale-ladder', { interfaces: ['point', 'count', 'mask', 'set', 'play'], create: function (h, i) { return new LadderI(h, i); } });
})();
