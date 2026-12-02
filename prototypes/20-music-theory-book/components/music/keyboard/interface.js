/* ============================================================
   Keyboard: its capability interfaces. Turns interface calls into the
   keyboard's own commands and its events into interface events, and
   keeps what it shows as state. Its keys play on the piano component,
   and a press on it sounds (sound). Pitches are written as on the paper
   with their octave ('A2', 'E♭3', 'F♯4', 'B𝄫2'; 'Eb3', 'F#4' too), so a
   key is named the way the music spells it. The inputs `from` and `to`
   (the lowest and highest key) may be written the same way. On stage the
   keyboard keeps one row (`row`): the stage scales it together with what
   stands beside it, so a second row would only make it taller; given a
   view of its own (fit), the row slides instead (keyboard.js).
   Interfaces: point, count.
     point.highlight [pitch | {pitch, label}]
                                lights those keys; each carries its
                                written name, or the label given
     count.run {from, to}       counts the semitones from one key to the
                                other; settles when the last number is up
   ============================================================ */
(function () {
  var U = LessonComponents.util;
  var SETTLE_MS = 650;
  var LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  var SHIFT = { '♯': 1, '#': 1, '♭': -1, 'b': -1, '𝄪': 2, 'x': 2, '##': 2, '𝄫': -2, 'bb': -2, '♮': 0, '': 0 };
  var SIGN = { 1: '♯', '-1': '♭', 2: '𝄪', '-2': '𝄫' };
  // A written pitch as its key (MIDI) and its name without the octave.
  function parse(p) {
    if (typeof p === 'number') return { midi: p, name: null };
    var m = /^([A-G])(𝄫|𝄪|♯|♭|♮|##|bb|#|b|x)?(-?\d+)$/.exec(String(p).trim());
    if (!m) throw new Error('keyboard: 认不出的音 ' + p);
    var shift = SHIFT[m[2] || ''];
    return { midi: 12 * (Number(m[3]) + 1) + LETTER[m[1]] + shift, name: m[1] + (SIGN[shift] || '') };
  }
  // A highlighted key: its pitch, the name it is spelt with, and the word
  // put on it (the label given, else that name).
  function entry(e) {
    var p = parse(e && typeof e === 'object' ? e.pitch : e);
    return { midi: p.midi, name: p.name, label: e && typeof e === 'object' && e.label !== undefined ? String(e.label) : p.name };
  }
  function KeysI(host, input) {
    LessonComponents.Base.call(this);
    var self = this;
    Sound.pressable(host);
    var range = {};
    ['from', 'to'].forEach(function (k) { if (input[k] !== undefined) range[k] = parse(input[k]).midi; });
    this.c = new Keyboard(host, Object.assign({}, input, range, { row: true, mode: 'lecture', sound: Piano, onEvent: function (ev) {
      if (ev.type === 'countStep') { if (self.counting && ev.n === ev.total) { var done = self.counting; self.counting = null; setTimeout(done, SETTLE_MS); } return; }
      if (ev.type === 'keyTap') self.emit({ name: 'point.tap', raw: ev });
    } }));
    this.st = { hl: [], count: null };
  }
  KeysI.prototype = Object.create(LessonComponents.Base.prototype);
  // Lights these keys and puts each one's word on it.
  KeysI.prototype.show = function (list) {
    var self = this, keys = U.arr(list).map(entry), spell = {};
    keys.forEach(function (k) { if (k.name) spell[k.midi] = k.name; });
    this.c.spelling(spell);
    this.c.highlight(keys.map(function (k) { return k.midi; }));
    keys.forEach(function (k) { if (k.label) self.c.label(k.midi, k.label); });
  };
  KeysI.prototype.call = function (name, v, ctx) {
    var self = this, hurry = ctx && ctx.hurry;
    if (name === 'point.highlight') { this.c.clear(); this.st = { hl: U.arr(v).slice(), count: null }; this.show(v); return; }
    if (name === 'point.clear') { this.c.clear(); this.st = { hl: [], count: null }; return; }
    if (name === 'count.run') {
      var a = parse(v.from).midi, b = parse(v.to).midi;
      this.st.count = { from: v.from, to: v.to };
      if (hurry || a === b) { this.c.count(a, b, true); return; }
      return new Promise(function (res) { self.counting = res; self.c.count(a, b); setTimeout(function () { if (self.counting === res) { self.counting = null; res(); } }, 20000); });
    }
    throw new Error('keyboard: ' + name);
  };
  KeysI.prototype.fit = function (view) { this.c.fit(view); };
  KeysI.prototype.stop = function () {
    this.c.stop();
    if (this.counting) { var r = this.counting; this.counting = null; r(); }
  };
  KeysI.prototype.getState = function () { return U.clone(this.st); };
  KeysI.prototype.setState = function (s) {
    s = s || {};
    this.stop();
    this.c.clear();
    if ((s.hl || []).length) this.show(s.hl);
    if (s.count) this.c.count(parse(s.count.from).midi, parse(s.count.to).midi, true);
    this.st = { hl: (s.hl || []).slice(), count: s.count || null };
  };
  LessonComponents.register('keyboard', { interfaces: ['point', 'count'], create: function (h, i) { return new KeysI(h, i); } });
})();
