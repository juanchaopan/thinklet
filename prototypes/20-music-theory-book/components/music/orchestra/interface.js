/* ============================================================
   Orchestra map: its capability interfaces. Turns interface calls into
   the map's own commands and its taps into interface events, and keeps
   what it shows as state. A press on it sounds (sound).
   Interfaces: point, seat, positions.
     point.highlight [id]          lights those seats
     point.spotlight [id]          those seats and their rows stand out,
                                   the rest fade
     point.label { id: text }      pins a word on those seats
     point.clear
     seat.take id | [id]           seats those names, one after another;
                                   each flies from the place the step
                                   names (ctx.from: one rect, or one per
                                   name) over every other control, else
                                   drops in; its row lights as it lands;
                                   settles once all have landed
     seat.order { from, to } | null
                                   an arrow along a row from one seat to
                                   the other, a word at each end, or none;
                                   settles once drawn
     seat.clear                    every seat empty again, no arrow, no
                                   light and no word
     positions.rect id             a seat's place on screen
   Events: point.tap { item: id }.
   It follows its width by itself (fluid); fit(view) narrows it until it
   fits the height it is given. In a hurry (a skipped scene) everything
   is placed at once.
   ============================================================ */
(function () {
  var U = LessonComponents.util;
  function OrchestraI(host, input, env) {
    LessonComponents.Base.call(this);
    var self = this;
    Sound.pressable(host);
    this.lift = env && env.lift;
    this.c = new Orchestra(host, Object.assign({}, input, { onEvent: function (ev) {
      if (ev.type === 'seatTap') self.emit({ name: 'point.tap', item: ev.id });
    } }));
  }
  OrchestraI.prototype = Object.create(LessonComponents.Base.prototype);
  OrchestraI.prototype.call = function (name, v, ctx) {
    var hurry = ctx && ctx.hurry;
    if (name === 'point.highlight') { this.c.highlight(U.arr(v)); return; }
    if (name === 'point.spotlight') { this.c.spotlight(v === null || v === undefined ? [] : U.arr(v)); return; }
    if (name === 'point.label') { this.c.label(Object.assign({}, this.c.labels, v)); return hurry ? null : U.sleep(400); }
    if (name === 'point.clear') { this.c.highlight([]); this.c.spotlight([]); this.c.label({}); return; }
    if (name === 'seat.take') { var a = this.c.take(U.arr(v), ctx && ctx.from ? U.arr(ctx.from) : [], this.lift, hurry); return a ? U.sleep(a) : null; }
    if (name === 'seat.order') { var b = this.c.order(v === undefined ? null : v, hurry); return b ? U.sleep(b) : null; }
    if (name === 'seat.clear') { this.c.empty(hurry); return; }
    if (name === 'positions.rect') return this.c.rect(v);
    throw new Error('orchestra: ' + name);
  };
  OrchestraI.prototype.fit = function (view) { this.c.fitView(view); };
  OrchestraI.prototype.stop = function () { this.c.stop(); };
  OrchestraI.prototype.getState = function () { return U.clone(this.c.state()); };
  OrchestraI.prototype.setState = function (s) { this.c.set(U.clone(s || {})); };
  LessonComponents.register('orchestra', { interfaces: ['point', 'seat', 'positions'], fluid: true, create: function (h, i, env) { return new OrchestraI(h, i, env); } });
})();
