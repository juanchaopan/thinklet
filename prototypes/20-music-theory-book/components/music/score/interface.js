/* ============================================================
   Score: its capability interfaces. Turns interface calls into the
   score's own commands and its events into interface events, and keeps
   what it shows as state. In a lecture its notes play on the piano
   component; in a practice (env.mode) nothing sounds. A press on it
   sounds (sound). Notes in a highlight, a label or a count are counted
   within a bar: the bar the value names, else the bar last put in the
   spotlight; with `voice` (an ABC voice id), only that voice's notes of
   the bar are counted. A value may name a chord instead, the k-th of its
   bar counted from 0 (`chord`): every note of every voice that starts
   then, or with `low` only the lowest of them. A list of values names
   notes in several bars, each counted within its own. A value with
   `text` names a word written in the music (a tempo marking, pizz.):
   anywhere, or with `bar` (and `voice`) among that bar's notes. Bars
   keep the numbers the music gives them while the score is focused on
   part of it. The score's drawing scales with the width it is given
   (fluid), so it is not drawn again when it moves to a wider or narrower
   place. Given less room than its music (fit), it shows whole lines and
   keeps the line in focus in the middle (see score.js). Its state is the
   values it was given, so after a focus, drawn again, it finds the same
   notes.
   Interfaces: point, count, play, positions.
     point.focus {voices, bars: [first, last]} | null
                                   draws only those voices and bars, the
                                   paper's height easing to theirs; null
                                   draws all the music again; what was
                                   lit or written over it goes
     point.highlight {bar, voice, notes, key} | {bar, chord, low}
                     | {text, bar, voice} | [.., ..]
                                   lights those notes and words, and the
                                   key signatures when `key` is true
     point.label [{bar, voice, notes, label}]
                                   puts a word over the first of each
                                   group's notes
     count.run {bar, voice, notes: [a, b]}
                                   counts the lines and spaces from note
                                   a to note b; settles when the last
                                   number is up
   ============================================================ */
(function () {
  var U = LessonComponents.util;
  var SETTLE_MS = 700;
  var FOCUS_SETTLE_MS = 700;
  function blank() { return { focus: null, spot: null, hl: null, key: false, labels: [], steps: null }; }
  function ScoreI(host, input, env) {
    LessonComponents.Base.call(this);
    var self = this;
    this.host = host;
    Sound.pressable(host);
    this.c = new Score(host, Object.assign({ mode: env && env.mode === 'practice' ? 'practice' : 'lecture', sound: Piano, onEvent: function (ev) {
      if (ev.type === 'countStep') { if (self.counting && ev.n === ev.total) { var done = self.counting; self.counting = null; setTimeout(done, SETTLE_MS); } return; }
      self.emit({ name: 'point.tap', raw: ev });
    } }, input));
    this.st = blank();
  }
  ScoreI.prototype = Object.create(LessonComponents.Base.prototype);
  // Indices in the score of the notes a value names, each group within
  // its own bar: by their places in the bar, or as one chord of it.
  ScoreI.prototype.indices = function (v) {
    var self = this;
    if (!v) return [];
    if (Array.isArray(v)) return v.reduce(function (a, g) { return a.concat(self.indices(g)); }, []);
    if (v.text !== undefined) return [];
    var bar = v.bar || this.st.spot || 1;
    if (v.chord !== undefined && v.chord !== null) return this.c.chordAt(bar, Number(v.chord), !!v.low);
    var inBar = this.c.notesOfBar(bar, v.voice);
    return [].concat(v.notes || []).map(function (i) { return inBar[i] && inBar[i].index; }).filter(function (i) { return i !== undefined; });
  };
  // The words of the music a value names.
  ScoreI.prototype.words = function (v) { return U.arr(v).filter(function (g) { return g && g.text !== undefined; }); };
  ScoreI.prototype.light = function (v) {
    this.c.highlight(this.indices(v));
    this.c.markText(this.words(v));
    this.c.markKey(!!(v && v.key));
  };
  ScoreI.prototype.call = function (name, v, ctx) {
    var self = this, hurry = ctx && ctx.hurry;
    if (name === 'point.focus') {
      this.stop();
      this.st = blank(); this.st.focus = v || null;
      this.c.clear();
      this.c.focus(this.st.focus, hurry);
      return hurry ? null : U.sleep(FOCUS_SETTLE_MS);
    }
    if (name === 'point.spotlight') { this.c.spotlight(v && v.bar ? v.bar : null); this.st.spot = v && v.bar || null; this.st.hl = null; return; }
    if (name === 'point.highlight') { this.st.hl = v || null; this.st.key = !!(v && v.key); this.light(v); return; }
    if (name === 'point.label') {
      U.arr(v).forEach(function (g) { var i = self.indices(g)[0]; if (i !== undefined) { self.c.label(i, g.label); self.st.labels.push(g); } });
      return;
    }
    if (name === 'point.clear') { this.setState({ focus: this.st.focus }); return; }
    if (name === 'count.run') {
      var ab = this.indices(v);
      if (ab.length < 2) return;
      this.st.steps = v;
      if (hurry) { this.c.steps(ab[0], ab[1], true); return; }
      return new Promise(function (res) { self.counting = res; self.c.steps(ab[0], ab[1]); setTimeout(function () { if (self.counting === res) { self.counting = null; res(); } }, 20000); });
    }
    if (name === 'positions.rect') { var r = this.host.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; }
    throw new Error('score: ' + name);
  };
  ScoreI.prototype.fit = function (view) { this.c.fit(view); };
  ScoreI.prototype.stop = function () {
    if (this.c.stop) this.c.stop();
    if (this.counting) { var r = this.counting; this.counting = null; r(); }
  };
  ScoreI.prototype.getState = function () { return U.clone(this.st); };
  ScoreI.prototype.setState = function (s) {
    var self = this; s = Object.assign(blank(), s || {});
    this.stop();
    this.c.clear();
    this.c.focus(s.focus, true);
    this.st = Object.assign(blank(), { focus: s.focus });
    if (s.spot) { this.c.spotlight(s.spot); this.st.spot = s.spot; }
    if (s.hl) { this.light(s.hl); this.st.hl = s.hl; this.st.key = !!s.key; }
    U.arr(s.labels).forEach(function (g) { var i = self.indices(g)[0]; if (i !== undefined) { self.c.label(i, g.label); self.st.labels.push(g); } });
    if (s.steps) { var ab = this.indices(s.steps); if (ab.length >= 2) { this.c.steps(ab[0], ab[1], true); this.st.steps = s.steps; } }
  };
  LessonComponents.register('score', { fluid: true, interfaces: ['point', 'count', 'play', 'positions'], create: function (h, i, env) { return new ScoreI(h, i, env); } });
})();
