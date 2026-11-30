/* ============================================================
   Fact card: its capability interfaces. Turns interface calls into the
   card's own commands, and keeps what it shows as state. Its notes play
   on the piano component, and a press on it sounds (sound).
   Interfaces: point, mask. Points name the card's rows by field (or
   'head'). fit(view) hands the card the room it is given: the head
   stays and the rows slide under it.
   ============================================================ */
(function () {
  var U = LessonComponents.util;
  function CardI(host, input) {
    LessonComponents.Base.call(this);
    var self = this;
    Sound.pressable(host);
    this.c = new FactCard(host, Object.assign({}, input, { mode: 'lecture', sound: Piano, onEvent: function (ev) {
      if (ev.type === 'rowTap') self.emit({ name: 'point.tap', raw: ev });
    } }));
    this.st = { held: [], spot: [], labels: {}, masked: [] };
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
    throw new Error('fact-card: ' + name);
  };
  CardI.prototype.fit = function (view) { this.c.fit(view); };
  CardI.prototype.stop = function () { this.c.stop(); };
  CardI.prototype.getState = function () { return U.clone(this.st); };
  CardI.prototype.setState = function (s) {
    this.st = U.clone(Object.assign({ held: [], spot: [], labels: {}, masked: [] }, s || {}));
    this.c.reveal(Object.keys(this.c.masked || {}));
    if (this.st.masked.length) this.c.mask(this.st.masked);
    this.c.highlight(this.st.held); this.c.spotlight(this.st.spot); this.c.label(this.st.labels);
  };
  LessonComponents.register('fact-card', { interfaces: ['point', 'mask'], create: function (h, i) { return new CardI(h, i); } });
})();
