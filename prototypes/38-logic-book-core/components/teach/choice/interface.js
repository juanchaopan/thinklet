/* ============================================================
   Choice: its capability interfaces. Turns interface calls into the
   choice's own commands and its events into interface events, and keeps
   what it shows as state. In a lecture its notes play on the piano
   component; in a practice (env.mode) nothing sounds. A press on it
   sounds (sound). Interfaces: answer, point, strike, set, play,
   positions. fit(view) hands the choice the room it is given: options
   that do not fit it stand in one sliding row.
   Besides the choice's own inputs it takes `labels` {key: text}: words
   written on options (by id) or boxes (by index) from the start, e.g.
   what each box under a score answers for, as a paper prints them.
     point.label {key: text}  puts a word on each of those options or
                              boxes, in place of the words before
     answer.lock on           nothing can be ticked while locked
     answer.reveal {item, value}
                              shows the right answer beside the child's:
                              an option is confirmed without a tick; a
                              box gets the right mark drawn under it
   Answers go out as answer.given {item, value} and, when a tick is taken
   away or a box emptied, answer.taken {item, value}. A box under a
   score turns tick, then cross, then empty, one tap each, so a cross is
   reached through a tick: in a lecture, which judges each answer as it
   comes, a box's mark is given only once it has stood for SETTLE_MS
   without another tap; in a practice, which judges only what is handed
   in, every mark is given at once. A box cleared for another try is
   cleared alone; the boxes already answered keep their marks.
   ============================================================ */
(function () {
  var U = LessonComponents.util;
  var SETTLE_MS = 900;
  function ChoiceI(host, input, env) {
    LessonComponents.Base.call(this);
    var self = this;
    Sound.pressable(host);
    this.settling = {};
    this.practice = !!env && env.mode === 'practice';
    this.list = (input && input.shape || 'list') === 'list';
    this.labels = Object.assign({}, input && input.labels);
    this.c = new Choice(host, Object.assign({}, input, { mode: this.practice ? 'practice' : 'lecture', sound: Piano, onEvent: function (ev) {
      if (ev.type === 'optionTap') {
        self.st.selected = ev.selected.slice();
        if (ev.struck) return;
        self.emit({ name: ev.on ? 'answer.given' : 'answer.taken', item: null, value: ev.id });
      }
      if (ev.type === 'boxTap') { self.st.values = ev.values.slice(); self.settle(ev.index, ev.value); }
    } }));
    this.st = this.blank();
    this.apply();
  }
  ChoiceI.prototype = Object.create(LessonComponents.Base.prototype);
  ChoiceI.prototype.blank = function () { return { selected: [], values: [], struck: [], checks: {}, spotlight: [], labels: U.clone(this.labels), shown: {}, locked: false }; };
  ChoiceI.prototype.key = function (a) { return a.item === null || a.item === undefined ? a.value : a.item; };
  // Gives a box's mark as the answer: at once in a practice, once it has
  // stood still in a lecture. An emptied box takes its answer back at once.
  ChoiceI.prototype.settle = function (index, value) {
    var self = this;
    clearTimeout(this.settling[index]);
    delete this.settling[index];
    if (!value) { this.emit({ name: 'answer.taken', item: index, value: null }); return; }
    if (this.practice) { this.emit({ name: 'answer.given', item: index, value: value }); return; }
    this.settling[index] = setTimeout(function () {
      delete self.settling[index];
      self.emit({ name: 'answer.given', item: index, value: value });
    }, SETTLE_MS);
  };
  ChoiceI.prototype.unsettle = function () {
    var s = this.settling;
    Object.keys(s).forEach(function (k) { clearTimeout(s[k]); });
    this.settling = {};
  };
  ChoiceI.prototype.call = function (name, v, ctx, ok) {
    var hurry = ctx && ctx.hurry;
    if (name === 'point.spotlight') { this.st.spotlight = U.arr(v); this.c.spotlight(this.st.spotlight); return; }
    if (name === 'point.highlight') { this.c.highlight(U.arr(v)); return; }
    if (name === 'point.label') { this.st.labels = Object.assign({}, v); this.c.label(this.st.labels); return; }
    if (name === 'point.clear') { this.st.spotlight = []; this.c.spotlight([]); this.c.highlight([]); return; }
    if (name === 'strike') { this.st.struck = this.st.struck.concat(U.arr(v)); this.c.strike(U.arr(v)); return hurry ? null : U.sleep(600); }
    if (name === 'answer.focus') return;
    if (name === 'answer.check') { var m = {}; m[this.key(v)] = ok; this.st.checks[this.key(v)] = ok; this.c.check(m); return; }
    if (name === 'answer.reveal') {
      if (this.list) { var r = {}; r[v.value] = true; this.st.checks[v.value] = true; this.c.check(r); return; }
      var s = {}; s[v.item] = v.value;
      this.st.shown[v.item] = v.value;
      this.c.reveal(s);
      return;
    }
    if (name === 'answer.lock') { this.st.locked = v !== false; this.c.lock(this.st.locked); return; }
    if (name === 'answer.clear') {
      if (v && v.item !== null && v.item !== undefined) {
        this.st.values[v.item] = null;
        delete this.st.checks[v.item];
        delete this.st.shown[v.item];
      } else {
        if (v && v.value !== undefined) delete this.st.checks[v.value];
        this.st.selected = []; this.st.values = [];
      }
      this.apply(); return;
    }
    if (name === 'answer.demo') {
      if (v.item === null || v.item === undefined) { this.st.selected = [v.value]; this.c.select([v.value]); }
      else { this.st.values[v.item] = v.value; this.c.select(this.st.values); }
      return hurry ? null : U.sleep(500);
    }
    throw new Error('choice: ' + name);
  };
  ChoiceI.prototype.apply = function () { this.c.set({ selected: this.st.selected, values: this.st.values, struck: this.st.struck, checks: this.st.checks, spotlight: this.st.spotlight, labels: this.st.labels, shown: this.st.shown, locked: this.st.locked }); };
  ChoiceI.prototype.fit = function (view) { this.c.fitView(view); };
  ChoiceI.prototype.stop = function () { this.unsettle(); if (this.c.stop) this.c.stop(); };
  ChoiceI.prototype.getState = function () { return U.clone(this.st); };
  ChoiceI.prototype.setState = function (s) {
    this.unsettle();
    this.st = U.clone(Object.assign(this.blank(), s || {}));
    this.apply();
  };
  LessonComponents.register('choice', { interfaces: ['answer', 'point', 'strike', 'set', 'play', 'positions'], create: function (h, i, env) { return new ChoiceI(h, i, env); } });
})();
