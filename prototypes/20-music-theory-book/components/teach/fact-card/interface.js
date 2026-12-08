/* ============================================================
   Fact card: its capability interfaces. Turns interface calls into the
   card's own commands, and keeps what it shows as state. Its notes play
   on the piano component, and a press on it sounds (sound).
   Interfaces: point, mask, claim. Points name the card's rows by field
   (or 'head').
     claim.check { field, text, holds }
                                   pins what a sentence says beside a row:
                                   ticked in violet when it holds, struck
                                   through in brick red with a cross when
                                   it does not
     claim.check { field, low, high }
                                   lays a part's range (its lowest and
                                   highest note) over a range row: the
                                   notes the instrument cannot reach are
                                   hatched, and a line under the strip says
                                   in the card's words (input `words`)
                                   whether the part fits
     claim.clear                   takes every such claim away
   fit(view) hands the card the room it is given: the head stays and the
   rows slide under it.
   ============================================================ */
(function () {
  var U = LessonComponents.util;
  var BLANK = { held: [], spot: [], labels: {}, masked: [], claims: {}, spans: {} };
  function CardI(host, input) {
    LessonComponents.Base.call(this);
    var self = this;
    Sound.pressable(host);
    this.c = new FactCard(host, Object.assign({}, input, { mode: 'lecture', sound: Piano, onEvent: function (ev) {
      if (ev.type === 'rowTap') self.emit({ name: 'point.tap', raw: ev });
    } }));
    this.st = U.clone(BLANK);
  }
  CardI.prototype = Object.create(LessonComponents.Base.prototype);
  CardI.prototype.call = function (name, v, ctx) {
    var hurry = ctx && ctx.hurry;
    if (name === 'point.highlight') { this.st.held = U.arr(v); this.c.highlight(this.st.held); return; }
    if (name === 'point.spotlight') { this.st.spot = U.arr(v); this.c.spotlight(this.st.spot); return; }
    if (name === 'point.label') { this.st.labels = Object.assign({}, v); this.c.label(this.st.labels); return hurry ? null : U.sleep(400); }
    if (name === 'point.clear') { this.st.held = []; this.st.spot = []; this.st.labels = {}; this.c.highlight([]); this.c.spotlight([]); this.c.label({}); return; }
    if (name === 'mask.hide') { var m = this.st.masked; U.arr(v).forEach(function (f) { if (m.indexOf(f) < 0) m.push(f); }); this.c.mask(U.arr(v)); return; }
    if (name === 'mask.reveal') { var r = U.arr(v); this.st.masked = this.st.masked.filter(function (f) { return r.indexOf(f) < 0; }); this.c.reveal(r); return hurry ? null : U.sleep(500); }
    if (name === 'claim.check') {
      if (!v || !v.field) return;
      if (v.low !== undefined && v.high !== undefined) {
        this.st.spans[v.field] = { low: String(v.low), high: String(v.high) };
        this.c.span(v.field, String(v.low), String(v.high));
      } else {
        this.st.claims[v.field] = { text: String(v.text), holds: !!v.holds };
        this.c.check(v.field, v.text, !!v.holds);
      }
      return hurry ? null : U.sleep(900);
    }
    if (name === 'claim.clear') { this.st.claims = {}; this.st.spans = {}; this.draw(); return; }
    throw new Error('fact-card: ' + name);
  };
  // Draws every mark the state holds afresh.
  CardI.prototype.draw = function () {
    var c = this.c, st = this.st;
    c.clear();
    if (st.masked.length) c.mask(st.masked);
    c.highlight(st.held); c.spotlight(st.spot); c.label(st.labels);
    Object.keys(st.claims).forEach(function (f) { c.check(f, st.claims[f].text, st.claims[f].holds); });
    Object.keys(st.spans).forEach(function (f) { c.span(f, st.spans[f].low, st.spans[f].high); });
  };
  CardI.prototype.fit = function (view) { this.c.fit(view); };
  CardI.prototype.stop = function () { this.c.stop(); };
  CardI.prototype.getState = function () { return U.clone(this.st); };
  CardI.prototype.setState = function (s) {
    this.st = U.clone(Object.assign({}, BLANK, s || {}));
    this.draw();
  };
  LessonComponents.register('fact-card', { interfaces: ['point', 'mask', 'claim'], create: function (h, i) { return new CardI(h, i); } });
})();
