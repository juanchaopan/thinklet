/* ============================================================
   Note place: its capability interfaces. Turns interface calls into the
   component's own commands and its events into interface events, and
   keeps what it shows as state. Its notes play on the piano component,
   and a press on it sounds (sound). Interfaces: answer, point, count,
   positions.
     answer        the child writes a note; it is given as the answer
                   once it has stood for SETTLE_MS without another touch
                   (a tap, a drag, an accidental key), as the note it
                   sounds with the key signature ('E5', 'C♯3'). A demo
                   writes the note as the paper writes it ('C3' in a key
                   with C♯ sounds C♯3).
     point.highlight [ids]   lights those columns
     point.label {id: text}  puts a word under each of those columns
     count.run {id, to, from}  counts the lines and spaces from the given
                   note (or `from`) up or down to `to` in that column;
                   settles when the last step is up
   An answer item of null is the stave's one answer column.
   ============================================================ */
(function () {
  var U = LessonComponents.util;
  var SETTLE_MS = 900;
  var COUNT_SETTLE_MS = 500;
  function PlaceI(host, input) {
    LessonComponents.Base.call(this);
    var self = this;
    Sound.pressable(host);
    this.settling = null;
    this.c = new NotePlace(host, Object.assign({}, input, { mode: 'lecture', sound: Piano, onEvent: function (ev) {
      if (ev.type === 'notePlace' || (ev.type === 'accidentalPress' && ev.accepted)) {
        var note = ev.type === 'notePlace' ? ev : ev.note;
        self.st.notes[note.id] = note.written;
        self.settle(note.id);
      }
      if (ev.type === 'noteErase') { delete self.st.notes[ev.id]; self.unsettle(); }
    } }));
    this.st = { notes: {}, checks: {}, reveal: {}, labels: {}, highlight: [], count: null, focus: null };
  }
  PlaceI.prototype = Object.create(LessonComponents.Base.prototype);
  // The answer column an item names; null is the first one.
  PlaceI.prototype.idOf = function (item) { return item === null || item === undefined ? this.c.answers[0] : String(item); };
  // Gives the note written in a column as the answer once it stands still.
  PlaceI.prototype.settle = function (id) {
    var self = this;
    this.unsettle();
    this.settling = setTimeout(function () {
      self.settling = null;
      var info = self.c.info(id); if (!info) return;
      self.emit({ name: 'answer.given', item: id === self.c.answers[0] ? null : id, value: info.name });
    }, SETTLE_MS);
  };
  PlaceI.prototype.unsettle = function () { clearTimeout(this.settling); this.settling = null; };
  PlaceI.prototype.call = function (name, v, ctx, ok) {
    var self = this, hurry = ctx && ctx.hurry, id, m;
    if (name === 'point.highlight') { this.st.highlight = U.arr(v).map(String); this.c.highlight(this.st.highlight); return; }
    if (name === 'point.label') { this.st.labels = Object.assign({}, v); this.c.label(this.st.labels); return; }
    if (name === 'point.clear') { this.st.highlight = []; this.st.labels = {}; this.c.highlight([]); this.c.label({}); return; }
    if (name === 'count.run') {
      id = this.idOf(v.id);
      this.st.count = { id: id, to: v.to, from: v.from || null };
      if (hurry) { this.apply(); return; }
      this.c.count(id, v.to, v.from ? { from: v.from } : {});
      var steps = this.c.counted ? Math.abs(this.c.counted.to - this.c.counted.from) + 1 : 0;
      return U.sleep(steps * NotePlace.COUNT_GAP_MS + COUNT_SETTLE_MS);
    }
    if (name === 'answer.focus') { id = this.idOf(v); this.st.focus = id; this.c.focus(id); return; }
    if (name === 'answer.check') { id = this.idOf(v.item); this.st.checks[id] = ok; m = {}; m[id] = ok; this.c.check(m); return; }
    if (name === 'answer.clear') {
      id = this.idOf(v && v.item);
      this.unsettle();
      delete this.st.notes[id]; delete this.st.checks[id];
      m = {}; m[id] = null;
      this.c.check(m); this.c.write(m);
      return;
    }
    if (name === 'answer.demo') {
      id = this.idOf(v.item);
      this.st.notes[id] = v.value;
      m = {}; m[id] = v.value;
      this.c.write(m);
      return hurry ? null : U.sleep(700);
    }
    if (name === 'answer.lock') { this.st.locked = v !== false; this.c.lock(v !== false); return; }
    if (name === 'positions.rect') { var r = this.c.host.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; }
    throw new Error('note-place: ' + name);
  };
  PlaceI.prototype.apply = function () {
    this.c.set({ notes: this.st.notes, checks: this.st.checks, reveal: this.st.reveal, labels: this.st.labels, highlight: this.st.highlight, count: this.st.count, focus: this.st.focus, locked: !!this.st.locked });
  };
  PlaceI.prototype.fit = function (view) { this.c.fit(view); };
  PlaceI.prototype.stop = function () { this.unsettle(); this.c.stop(); };
  PlaceI.prototype.getState = function () { return U.clone(this.st); };
  PlaceI.prototype.setState = function (s) {
    this.unsettle();
    this.st = U.clone(Object.assign({ notes: {}, checks: {}, reveal: {}, labels: {}, highlight: [], count: null, focus: null }, s || {}));
    this.apply();
  };
  LessonComponents.register('note-place', { interfaces: ['answer', 'point', 'count', 'positions'], create: function (h, i) { return new PlaceI(h, i); } });
})();
