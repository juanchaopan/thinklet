/* ============================================================
   Circle of fifths: its capability interfaces. Turns interface calls
   into the dial's own commands and its events into interface events, and
   keeps what it shows as state. Its keys sound on the piano component,
   and a press on it sounds (sound). Keys are named as the dial names
   them: 'B' or 'B major' for a major key, 'g#' or 'G♯ minor' for a minor
   one. The words the dial writes itself (the legend of its two rings and
   the count under the hub's stave) come from the input `words`, so the
   stage shows them in the lecture's language:
     words: { major, minor, none, sharps, flats }   sharps and flats
            hold {n} for the number, e.g. '{n} 个升号'
   Interfaces: point, count, mask, set.
     point.highlight [key] | {keys: [key], pair: key}
                                lights those keys and shows the first
                                one's signature; with `pair`, frames that
                                key and its relative, which share it
     point.spotlight [key]      dims every other position
     point.label {key: text}    puts a word on those keys
     count.run {from, to}       walks round the dial from one key to the
                                other, a fifth a step, each step adding
                                its sharp or flat to the signature; the
                                dial turns to keep the key reached at the
                                top when it shows only an arc; settles
                                once the last step has sounded
     mask.hide / mask.reveal what
                                'major', 'minor', 'counts', 'signature'
                                or a list of keys
     set.clef name              writes the hub's signature in another
                                clef ('treble', 'bass', 'alto', 'tenor')
   ============================================================ */
(function () {
  var U = LessonComponents.util;
  var WORDS = { major: 'Major keys', minor: 'relative minor keys', none: 'no sharps or flats', sharps: '{n} sharps', flats: '{n} flats' };

  // The dial with its own words written in the given language: the
  // legend after each build, the count after each drawing of the hub.
  function Dial(host, options) { CircleOfFifths.call(this, host, options); }
  Dial.prototype = Object.create(CircleOfFifths.prototype);
  Dial.prototype.words = function () { return Object.assign({}, WORDS, this.o.words); };
  Dial.prototype.build = function () {
    CircleOfFifths.prototype.build.call(this);
    var w = this.words(), spans = this.case.querySelectorAll('.tl-cf-legend span');
    [w.major, w.minor].forEach(function (t, i) {
      var s = spans[i]; if (!s) return;
      var icon = s.querySelector('svg');
      s.textContent = t;
      if (icon) s.insertBefore(icon, s.firstChild);
    });
  };
  Dial.prototype.renderHub = function (newest) {
    CircleOfFifths.prototype.renderHub.call(this, newest);
    var text = this.hub.querySelector('.tl-cf-hubtext'), k = this.current ? this.keys[this.current] : null;
    if (!text.textContent || !k) return;
    var w = this.words();
    text.textContent = !k.n ? w.none : (k.s > 0 ? w.sharps : w.flats).replace('{n}', String(k.n));
    this.hub.setAttribute('aria-label', text.textContent);
  };

  // A key's place on the dial: how many sharps (+) or flats (-).
  function sharps(dial, id) { var k = dial.key(id); if (!k) throw new Error('circle-of-fifths: 认不出的调 ' + id); return k; }

  function DialI(host, input) {
    LessonComponents.Base.call(this);
    var self = this;
    Sound.pressable(host);
    this.c = new Dial(host, Object.assign({}, input, { mode: 'lecture', sound: Piano, onEvent: function (ev) {
      if (ev.type === 'keyTap' || ev.type === 'hubTap') self.emit({ name: 'point.tap', raw: ev });
    } }));
    this.st = { hl: null, spot: null, labels: {}, walk: null, masked: [], clef: this.c.o.clef };
  }
  DialI.prototype = Object.create(LessonComponents.Base.prototype);
  DialI.prototype.light = function (v) {
    if (v && !Array.isArray(v) && v.pair) { this.c.pair(v.pair); return; }
    var ids = U.arr(v && !Array.isArray(v) ? v.keys : v);
    this.c.highlight(ids);
    if (ids.length) this.c.show(ids[0]);
  };
  // A walk drawn at once: its last key lit and shown, the keys passed
  // kept as the trail.
  DialI.prototype.walked = function (w) {
    var c = this.c, a = sharps(c, w.from), b = sharps(c, w.to), dir = b.s >= a.s ? 1 : -1;
    c.trail = {};
    for (var s = a.s; ; s += dir) { var k = CircleOfFifths.make(s, a.mode); c.trail[k.mode + k.pos] = true; if (s === b.s) break; }
    c.highlight([b.id]); c.show(b.id);
  };
  DialI.prototype.call = function (name, v, ctx) {
    var self = this, hurry = ctx && ctx.hurry;
    if (name === 'point.highlight') { this.st.hl = U.clone(v); this.light(v); return; }
    if (name === 'point.spotlight') { this.st.spot = v ? U.arr(v) : null; this.c.spotlight(this.st.spot); return; }
    if (name === 'point.label') { this.st.labels = Object.assign({}, v); this.c.label(this.st.labels); return; }
    if (name === 'point.clear') { this.setState({ clef: this.st.clef }); return; }
    if (name === 'count.run') {
      var a = sharps(this.c, v.from), b = sharps(this.c, v.to);
      this.st.walk = { from: v.from, to: v.to }; this.st.hl = null;
      if (hurry || a.s === b.s) { this.walked(v); return; }
      return new Promise(function (res) {
        self.walking = res;
        self.c.walk(a.id, { direction: b.s > a.s ? 'sharp' : 'flat', steps: Math.abs(b.s - a.s) }, function () { if (self.walking === res) { self.walking = null; res(); } });
      });
    }
    if (name === 'mask.hide' || name === 'mask.reveal') {
      var what = U.arr(v), on = name === 'mask.hide';
      this.st.masked = this.st.masked.filter(function (m) { return what.indexOf(m) < 0; }).concat(on ? what : []);
      if (on) this.c.mask(what); else this.c.reveal(what);
      return hurry || on ? null : U.sleep(500);
    }
    if (name === 'set.clef') { this.st.clef = String(v); this.c.clef(this.st.clef); return hurry ? null : U.sleep(400); }
    throw new Error('circle-of-fifths: ' + name);
  };
  DialI.prototype.fit = function (view) { this.c.fit(view); };
  DialI.prototype.stop = function () {
    this.c.stop();
    if (this.walking) { var r = this.walking; this.walking = null; r(); }
  };
  DialI.prototype.getState = function () { return U.clone(this.st); };
  DialI.prototype.setState = function (s) {
    s = s || {};
    this.stop();
    this.c.clear();
    if (s.clef && s.clef !== this.c.o.clef) this.c.clef(s.clef);
    if ((s.masked || []).length) this.c.mask(s.masked);
    if (s.walk) this.walked(s.walk);
    if (s.hl) this.light(s.hl);
    if (s.spot) this.c.spotlight(s.spot);
    if (s.labels && Object.keys(s.labels).length) this.c.label(s.labels);
    this.st = { hl: s.hl || null, spot: s.spot || null, labels: Object.assign({}, s.labels), walk: s.walk || null, masked: (s.masked || []).slice(), clef: this.c.o.clef };
  };
  LessonComponents.register('circle-of-fifths', { interfaces: ['point', 'count', 'mask', 'set'], create: function (h, i) { return new DialI(h, i); } });
})();
