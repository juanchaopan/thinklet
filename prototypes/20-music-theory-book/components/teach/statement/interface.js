/* ============================================================
   Statement: its capability interfaces. Turns interface calls into the
   strip's own commands and its taps into interface events, and keeps
   what it shows as state. A press on it sounds (sound).
   Interfaces: point, positions.
     point.highlight [mark]        lights those marked words, each the
                                   way the item marked it
     point.clear
     positions.rect mark           a marked word's place on screen, so
                                   something can fly from it
   Events: point.tap { item: mark } for a marked word, { item: tag } for
   a sentence.
   It follows its width by itself (fluid); fit(view) makes it smaller,
   down to a floor, until it fits the height it is given.
   ============================================================ */
(function () {
  var U = LessonComponents.util;
  function StatementI(host, input) {
    LessonComponents.Base.call(this);
    var self = this;
    Sound.pressable(host);
    this.c = new Statement(host, Object.assign({}, input, { onEvent: function (ev) {
      if (ev.type === 'markTap') self.emit({ name: 'point.tap', item: ev.mark });
      if (ev.type === 'lineTap') self.emit({ name: 'point.tap', item: ev.tag });
    } }));
  }
  StatementI.prototype = Object.create(LessonComponents.Base.prototype);
  StatementI.prototype.call = function (name, v, ctx) {
    var hurry = ctx && ctx.hurry;
    if (name === 'point.highlight') { this.c.highlight(U.arr(v)); return hurry ? null : U.sleep(450); }
    if (name === 'point.clear') { this.c.highlight([]); return; }
    if (name === 'positions.rect') return this.c.rect(v);
    throw new Error('statement: ' + name);
  };
  StatementI.prototype.fit = function (view) { this.c.fitView(view); };
  StatementI.prototype.getState = function () { return U.clone(this.c.state()); };
  StatementI.prototype.setState = function (s) { this.c.set(U.clone(s || {})); };
  LessonComponents.register('statement', { interfaces: ['point', 'positions'], fluid: true, create: function (h, i) { return new StatementI(h, i); } });
})();
