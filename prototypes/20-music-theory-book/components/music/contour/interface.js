/* ============================================================
   Contour: its capability interfaces. Turns interface calls into the
   strip's own commands and its taps into interface events, and keeps
   what it shows as state. Its notes play on the piano component, and a
   press on it sounds (sound).
   Interfaces: point, trace, play.
     point.highlight [index]       lights those notes
     point.label { index | line: text }
                                   writes a word over those notes, or
                                   names the reference line
     point.clear
     trace.draw                    drops the notes in one by one, draws
                                   the line through them and plays them;
                                   settles when they have been heard
     trace.ghost id | null         lays that shape over the line, or
                                   takes it away; settles once drawn
     play.run                      plays the notes, each lit as it
                                   sounds; settles as they end
   Events: point.tap { item: index }.
   It follows its width by itself (fluid); fit(view) lowers its rows to
   the height it is given. In a hurry (a skipped scene) everything is
   drawn at once and nothing sounds.
   ============================================================ */
(function () {
  var U = LessonComponents.util;
  function ContourI(host, input) {
    LessonComponents.Base.call(this);
    var self = this;
    Sound.pressable(host);
    this.c = new Contour(host, Object.assign({}, input, { sound: Piano, onEvent: function (ev) {
      if (ev.type === 'noteTap') self.emit({ name: 'point.tap', item: ev.index });
    } }));
  }
  ContourI.prototype = Object.create(LessonComponents.Base.prototype);
  ContourI.prototype.call = function (name, v, ctx) {
    var hurry = ctx && ctx.hurry;
    if (name === 'point.highlight') { this.c.highlight(U.arr(v)); return; }
    if (name === 'point.label') { this.c.label(Object.assign({}, this.c.labels, v)); return hurry ? null : U.sleep(450); }
    if (name === 'point.clear') { this.c.highlight([]); this.c.label({}); return; }
    if (name === 'trace.draw') { var a = this.c.draw(hurry); return a ? U.sleep(a) : null; }
    if (name === 'trace.ghost') { var b = this.c.ghost(v === undefined ? null : v, hurry); return b ? U.sleep(b) : null; }
    if (name === 'play.run') { if (hurry) return; return U.sleep(this.c.play()); }
    throw new Error('contour: ' + name);
  };
  ContourI.prototype.fit = function (view) { this.c.fitView(view); };
  ContourI.prototype.stop = function () { this.c.stop(); };
  ContourI.prototype.getState = function () { return U.clone(this.c.state()); };
  ContourI.prototype.setState = function (s) { this.c.set(U.clone(s || {})); };
  LessonComponents.register('contour', { interfaces: ['point', 'trace', 'play'], fluid: true, create: function (h, i) { return new ContourI(h, i); } });
})();
