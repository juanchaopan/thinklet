/* ============================================================
   Word card: its capability interfaces. Turns interface calls into the
   card's own commands and its taps into interface events, and keeps
   what it shows as state. A press on it sounds (sound).
   Interfaces: point, word.
     point.spotlight id | null     one card in front, the others folded away
     point.highlight [{ id, at }]  lights the letters `at` of a word
     point.label { id: text }      stamps words (the language)
     point.clear
     word.split id                 cuts a word into its parts and writes
                                   their sources and meanings
     word.kin id                   cuts a word as its kin word is cut and
                                   writes the kin word under it
   Events: point.tap { item, part }.
   It follows its width by itself (fluid); fit(view) shrinks it into the
   room it is given.
   ============================================================ */
(function () {
  var U = LessonComponents.util;
  function WordCardI(host, input) {
    LessonComponents.Base.call(this);
    var self = this;
    Sound.pressable(host);
    this.c = new WordCard(host, Object.assign({}, input, { onEvent: function (ev) {
      if (ev.type === 'wordTap') self.emit({ name: 'point.tap', item: ev.id, part: ev.part });
    } }));
  }
  WordCardI.prototype = Object.create(LessonComponents.Base.prototype);
  WordCardI.prototype.call = function (name, v, ctx) {
    var hurry = ctx && ctx.hurry;
    if (name === 'point.spotlight') { this.c.spotlight(v === undefined ? null : v); return hurry ? null : U.sleep(450); }
    if (name === 'point.highlight') { this.c.highlight(U.arr(v)); return; }
    if (name === 'point.label') { this.c.label(Object.assign({}, this.c.labels, v)); return hurry ? null : U.sleep(500); }
    if (name === 'point.clear') { this.c.highlight([]); this.c.spotlight(null); return; }
    if (name === 'word.split') { var a = this.c.split(v, hurry); return a ? U.sleep(a) : null; }
    if (name === 'word.kin') { var b = this.c.kin(v, hurry); return b ? U.sleep(b) : null; }
    throw new Error('word-card: ' + name);
  };
  WordCardI.prototype.fit = function (view) { this.c.fitView(view); };
  WordCardI.prototype.getState = function () { return U.clone(this.c.state()); };
  WordCardI.prototype.setState = function (s) { this.c.set(U.clone(s || {})); };
  LessonComponents.register('word-card', { interfaces: ['point', 'word'], fluid: true, create: function (h, i) { return new WordCardI(h, i); } });
})();
