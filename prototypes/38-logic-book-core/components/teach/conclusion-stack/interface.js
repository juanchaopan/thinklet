/* ============================================================
   Conclusion stack: its capability interfaces. Its input `items` is
   every conclusion the item has, by the path of its value
   (parts.0.conclusions.measure); a conclusion's `from` names the
   conclusions it is built on by their keys. A key is read as a
   conclusion beside it; where there is none, as one of the conclusions
   of a level above it, the nearest first, so the answer for one point of
   a part (parts.0.points.1.conclusions.answer) can be built on what the
   whole part worked out (parts.0.conclusions.form).
   conclude.expect and conclude.push name the conclusion by the path of
   the value they are given (ctx.ref): expect shows the blank of the
   conclusion about to be worked out, push puts the conclusion up, into
   its blank where it has one. A push may carry the place on screen it
   was reached (ctx.from): the stack flies it from there, in the stage's
   flight layer (env.lift) so it passes over every other control, and the
   step waits until it has landed. A tap on a conclusion sends go.origin
   with its path, so the engine can go back to the first scene that used
   it, where it began to be worked out, and the press sounds (sound);
   positions.rect gives a slip's place on screen, so something can fly
   into it, and nothing while the board shows nothing. The board takes
   the room its region gives it (fluid); given a view, the most room it
   may take, it is only as big as its conclusions within it. Its state is
   the conclusions reached and the blank.
   Interfaces: conclude, point, mask, set, positions.
   ============================================================ */
(function () {
  var U = LessonComponents.util;
  // The path of the conclusion a key names, seen from the conclusion at
  // `path`: beside it, else in the `conclusions` of a level above.
  function resolve(items, path, key) {
    var base = path.slice(0, path.lastIndexOf('.') + 1);
    if (items[base + key]) return base + key;
    var names = base.split('.').filter(Boolean);
    for (var n = names.length - 1; n >= 0; n--) {
      var p = names.slice(0, n).concat(['conclusions', key]).join('.');
      if (items[p]) return p;
    }
    return base + key;
  }
  function linked(items) {
    var out = {};
    Object.keys(items || {}).forEach(function (path) {
      var c = items[path];
      out[path] = Object.assign({}, c, { from: U.arr(c.from).map(function (k) { return resolve(items, path, k); }) });
    });
    return out;
  }
  function StackI(host, input, env) {
    LessonComponents.Base.call(this);
    var self = this;
    Sound.pressable(host);
    this.c = new ConclusionStack(host, Object.assign({}, input, {
      items: linked(input && input.items), mode: 'lecture', lift: env && env.lift,
      onEvent: function (ev) { if (ev.type === 'itemTap') self.emit({ name: 'go.origin', ref: ev.id }); }
    }));
  }
  StackI.prototype = Object.create(LessonComponents.Base.prototype);
  StackI.prototype.call = function (name, v, ctx) {
    var hurry = ctx && ctx.hurry;
    var ref = ctx && ctx.ref;
    var id = (ref && this.c.o.items[ref]) ? ref : (typeof v === 'string' && this.c.o.items[v] ? v : ref);
    if (name === 'conclude.expect') { if (id) this.c.expect(id, !hurry); return; }
    if (name === 'conclude.push') {
      var opts = ctx && ctx.from && !hurry ? { from: ctx.from } : null;
      if (!id || this.c.reached().indexOf(id) >= 0) return;
      this.c.push(id, opts);
      return hurry ? null : U.sleep(this.c.pushMs(opts) + 300);
    }
    if (name === 'conclude.clear') { this.c.clear(); return; }
    if (name === 'conclude.set') { this.c.set(U.arr(v)); return; }
    if (name === 'point.highlight') { this.c.highlight(U.arr(v)); return; }
    if (name === 'mask.hide') { this.c.mask(U.arr(v)); return; }
    if (name === 'mask.reveal') { this.c.reveal(U.arr(v)); return hurry ? null : U.sleep(500); }
    if (name === 'positions.rect') {
      if (!this.c.order.length) return null;
      var el = this.c.els[v] || this.c.els[this.c.order[this.c.focusIndex()]] || this.c.view;
      var r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    }
    throw new Error('conclusion-stack: ' + name);
  };
  StackI.prototype.fit = function (view) { this.c.fit(view); };
  StackI.prototype.stop = function () { this.c.stop(); };
  StackI.prototype.getState = function () { return { order: this.c.reached(), pending: this.c.pending }; };
  StackI.prototype.setState = function (s) { this.c.set((s && s.order) || [], s && s.pending); };
  LessonComponents.register('conclusion-stack', { fluid: true, interfaces: ['conclude', 'point', 'mask', 'set', 'positions'], create: function (h, i, env) { return new StackI(h, i, env); } });
})();
