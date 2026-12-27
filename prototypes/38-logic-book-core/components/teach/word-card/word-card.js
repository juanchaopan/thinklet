/* ============================================================
   Word card component. A row of index cards, one per word: a small tag
   ((a), (b)), the word in a large italic serif, and room kept under it
   for what the word is made of. A word can be cut into its parts: the
   letters slide apart at the cuts, each part's source word is written
   above it and a brace under it carries the part's meaning. A word can
   also be set against a kin word in another language: the kin word is
   written under it part by part, each part under its match, the parts
   that differ lit, with a note under them. A stamp beside the tag names
   the language once it is known.

   Inputs: words [{ id, tag, text, parts: [{ text, from, gloss }],
   kin: { parts: [text…], note } }]. The parts' texts joined are the
   word's text; a part that is only a space gets no brace and no cut.
   A word with a kin word is cut where the kin word is cut, so its parts
   are as many as the kin word's.
   Commands: spotlight(id | null, instant) brings one card forward and
   folds the others away (null shows them all); highlight([{ id, at }])
   lights the letters of `at` in that word (its last occurrence: an
   ending); label({ id: text }) stamps a word; split(id, instant) cuts a
   word into its parts; kin(id, instant) cuts it and writes its kin word
   under it; both return how long the writing takes; clear(); set(state);
   state(); fitView(view); relayout().
   Events (via onEvent): wordTap { id, part }.
   Colours are the theme constants (--th-*) set on the stage or page.

   Size: every length is a full size times one factor, --tl-wc-k. The
   factor is the largest (up to 1) at which the cards shown fit the width
   given with every word cut open, so cutting a word never pushes the row
   past its edge: all the cards at reading, the card in front alone when
   one is spotlighted, which then grows to use the room the others left.
   The factor glides when it changes. fit(view) may give less room than
   the width, and the factor shrinks into that too; fit(null) lets it
   grow back. The factor stops at a floor, below which the text would be
   too small to read; cards that still do not fit go on to a next row.
   Widths are measured in the component's own pixels: a stage may scale
   the component with a transform, and what the screen shows is divided
   by that scale.
   ============================================================ */
function WordCard(host, options) {
  this.host = host;
  this.o = Object.assign({ words: [], onEvent: function () {} }, options);
  this.k = 1;
  this.view = null;
  this.spot = null;
  this.lit = [];
  this.labels = {};
  this.cut = {};
  this.kins = {};
  this.openW = {};
  this.build();
}
WordCard.TERM_PX = 46;   // the word's type at full size, as in the stylesheet
WordCard.CUT_GAP = 16;   // the gap a cut opens, at full size
WordCard.ROW_GAP = 18;   // between cards
WordCard.MIN_K = .5;
WordCard.SPLIT_MS = 620;
WordCard.WRITE_MS = 520;

WordCard.esc = function (t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
WordCard.still = function () { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; };

WordCard.prototype.emit = function (type, data) { this.o.onEvent(Object.assign({ type: type }, data || {})); };
WordCard.prototype.word = function (id) { return this.o.words.filter(function (w) { return w.id === id; })[0] || null; };
WordCard.prototype.partsOf = function (w) { return w.parts && w.parts.length ? w.parts : [{ text: w.text }]; };

WordCard.prototype.build = function () {
  var self = this;
  this.host.innerHTML = '';
  this.root = document.createElement('div');
  this.root.className = 'tl-wc';
  this.row = document.createElement('div');
  this.row.className = 'tl-wc-row';
  this.root.appendChild(this.row);
  this.cards = {};
  this.o.words.forEach(function (w) { self.row.appendChild(self.card(w)); });
  this.host.appendChild(this.root);
  this.root.addEventListener('click', function (e) {
    var card = e.target.closest('.tl-wc-card'); if (!card) return;
    var col = e.target.closest('.tl-wc-col');
    self.emit('wordTap', { id: card.dataset.id, part: col ? Number(col.dataset.i) : null });
  });
  this.measure();
  this.relayout(true);
  if (window.ResizeObserver) {
    this.width = this.host.clientWidth;
    this.watch = new ResizeObserver(function () {
      var w = self.host.clientWidth;
      if (Math.abs(w - self.width) < 1) return;
      self.width = w;
      self.relayout(true);
    });
    this.watch.observe(this.host);
  }
  // Widths are measured in the loaded face; measure again should a face
  // arrive after the cards were built.
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { self.measure(); self.relayout(true); });
};

// One card: the tag and the stamp's place, then a grid with one column
// per part. Each column keeps rows for the source word, the letters, the
// brace, the meaning and the kin part, only those this word has, so the
// card is as tall before it is cut as after.
WordCard.prototype.card = function (w) {
  var parts = this.partsOf(w);
  var has = {
    from: parts.some(function (p) { return p.from; }),
    gloss: parts.some(function (p) { return p.gloss; }),
    kin: !!w.kin
  };
  var el = document.createElement('div');
  el.className = 'tl-wc-card';
  el.dataset.id = w.id;
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', w.text);
  var head = '<div class="tl-wc-head">' + (w.tag ? '<span class="tl-wc-tag">' + WordCard.esc(w.tag) + '</span>' : '<span></span>') +
    '<span class="tl-wc-stamp" aria-hidden="true"></span></div>';
  var at = 0;
  var cols = parts.map(function (p, i) {
    var letters = Array.from(p.text).map(function (ch) {
      var span = '<span class="tl-wc-ch" data-at="' + at + '">' + (ch === ' ' ? '&nbsp;' : WordCard.esc(ch)) + '</span>';
      at++;
      return span;
    }).join('');
    var blank = !p.text.trim();
    var kin = w.kin ? w.kin.parts[i] || '' : '';
    var differs = kin && kin !== p.text;
    return '<div class="tl-wc-col' + (blank ? ' tl-wc-space' : '') + '" data-i="' + i + '">' +
      (has.from ? '<span class="tl-wc-from">' + WordCard.esc(p.from || '') + '</span>' : '') +
      '<span class="tl-wc-term">' + letters + '</span>' +
      (has.gloss ? '<svg class="tl-wc-brace" viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true">' + (p.gloss ? '<path d="M1 1 Q1 6 8 6 L44 6 Q50 6 50 11 Q50 6 56 6 L92 6 Q99 6 99 1"/>' : '') + '</svg>' +
        '<span class="tl-wc-gloss">' + WordCard.esc(p.gloss || '') + '</span>' : '') +
      (has.kin ? '<span class="tl-wc-link" aria-hidden="true"></span><span class="tl-wc-kin' + (differs ? ' tl-wc-differs' : '') + '">' + WordCard.esc(kin) + '</span>' : '') +
      '</div>';
  }).join('');
  el.innerHTML = head + '<div class="tl-wc-word">' + cols + '</div>' +
    (has.kin ? '<div class="tl-wc-note">' + WordCard.esc(w.kin.note || '') + '</div>' : '');
  this.cards[w.id] = el;
  return el;
};

// The scale a transform above the component draws it at: its width on
// the screen over its width in its own pixels.
WordCard.prototype.drawnScale = function () {
  var own = this.root.offsetWidth, shown = this.root.getBoundingClientRect().width;
  return own > 0 && shown > 0 ? shown / own : 1;
};

// Measures at full size: each column's width uncut (its letters) and cut
// (the widest of its letters, source word, meaning and kin part), kept
// in ems of the word's type so they follow the factor; and each card's
// width with its word cut open.
WordCard.prototype.measure = function () {
  var self = this, k = this.k;
  this.root.classList.add('tl-wc-still');
  this.root.style.setProperty('--tl-wc-k', '1');
  var drawn = this.drawnScale();
  Object.keys(this.cards).forEach(function (id) {
    var card = self.cards[id], cols = card.querySelectorAll('.tl-wc-col'), open = 0;
    var em = parseFloat(getComputedStyle(card.querySelector('.tl-wc-word')).fontSize) || WordCard.TERM_PX;
    [].forEach.call(cols, function (col) {
      var own = col.querySelector('.tl-wc-term').getBoundingClientRect().width / drawn, wide = own;
      ['.tl-wc-from', '.tl-wc-gloss', '.tl-wc-kin'].forEach(function (s) {
        var e = col.querySelector(s); if (e) wide = Math.max(wide, e.scrollWidth + 2);
      });
      col.dataset.own = (own / em).toFixed(4);
      col.dataset.wide = (wide / em).toFixed(4);
      open += wide;
    });
    var cs = getComputedStyle(card), note = card.querySelector('.tl-wc-note');
    open = Math.max(open + WordCard.CUT_GAP * (cols.length - 1), card.querySelector('.tl-wc-head').scrollWidth, note ? note.scrollWidth : 0);
    self.openW[id] = open + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    self.place(id, true);
  });
  this.root.style.setProperty('--tl-wc-k', String(k));
  void this.root.offsetWidth;
  this.root.classList.remove('tl-wc-still');
};

// Picks the factor for the cards shown in the room there is.
WordCard.prototype.relayout = function (instant) {
  var self = this, room = this.host.clientWidth;
  if (this.view && this.view.width) room = room ? Math.min(room, this.view.width) : this.view.width;
  var shown = this.spot ? [this.spot] : Object.keys(this.cards);
  var full = shown.reduce(function (s, id) { return s + (self.openW[id] || 0); }, 0) + WordCard.ROW_GAP * Math.max(0, shown.length - 1);
  var k = room > 0 && full > 0 ? Math.min(1, room / full) : 1;
  if (this.view && this.view.height && this.root.offsetHeight) k = Math.min(k, this.k * this.view.height / this.root.offsetHeight);
  this.scale(Math.max(WordCard.MIN_K, Math.floor(k * 100) / 100), instant);
};
WordCard.prototype.scale = function (k, instant) {
  if (instant) this.root.classList.add('tl-wc-still');
  this.k = k;
  this.root.style.setProperty('--tl-wc-k', String(k));
  this.root.classList.toggle('tl-wc-small', k < .8);
  if (instant) { void this.root.offsetWidth; this.root.classList.remove('tl-wc-still'); }
};

// Sets a word's columns to their uncut or cut widths, in ems of the
// word's type.
WordCard.prototype.place = function (id, instant) {
  var card = this.cards[id]; if (!card) return;
  var open = !!(this.cut[id] || this.kins[id]);
  var gap = (WordCard.CUT_GAP / WordCard.TERM_PX).toFixed(4) + 'em';
  if (instant) card.classList.add('tl-wc-still');
  card.style.setProperty('--tl-wc-cut', gap);
  card.querySelector('.tl-wc-word').style.columnGap = open ? gap : '0';
  [].forEach.call(card.querySelectorAll('.tl-wc-col'), function (col) {
    col.style.width = (open ? col.dataset.wide : col.dataset.own) + 'em';
  });
  card.classList.toggle('tl-wc-cut', !!this.cut[id]);
  card.classList.toggle('tl-wc-kinned', !!this.kins[id]);
  if (instant) { void card.offsetWidth; card.classList.remove('tl-wc-still'); }
};

WordCard.prototype.spotlight = function (id, instant) {
  var self = this;
  this.spot = id && this.cards[id] ? id : null;
  Object.keys(this.cards).forEach(function (k) {
    self.cards[k].classList.toggle('tl-wc-away', !!self.spot && k !== self.spot);
    self.cards[k].classList.toggle('tl-wc-lead', k === self.spot);
  });
  this.relayout(instant);
};

WordCard.prototype.highlight = function (list) {
  var self = this;
  this.lit = [].concat(list || []);
  Object.keys(this.cards).forEach(function (id) {
    [].forEach.call(self.cards[id].querySelectorAll('.tl-wc-ch'), function (ch) { ch.classList.remove('tl-lit'); });
  });
  this.lit.forEach(function (l) {
    var w = self.word(l.id), card = self.cards[l.id]; if (!w || !card) return;
    var from = l.at ? w.text.lastIndexOf(l.at) : 0, len = l.at ? l.at.length : w.text.length;
    if (from < 0) return;
    [].forEach.call(card.querySelectorAll('.tl-wc-ch'), function (ch) {
      var at = Number(ch.dataset.at);
      if (at >= from && at < from + len) ch.classList.add('tl-lit');
    });
  });
};

WordCard.prototype.label = function (map) {
  var self = this;
  this.labels = Object.assign({}, map || {});
  Object.keys(this.cards).forEach(function (id) {
    var stamp = self.cards[id].querySelector('.tl-wc-stamp');
    var text = self.labels[id] || '';
    if (stamp.textContent === text) return;
    stamp.textContent = text;
    stamp.classList.remove('tl-wc-stamped');
    if (text) { void stamp.offsetWidth; stamp.classList.add('tl-wc-stamped'); }
  });
};

// Cuts a word into its parts: the letters slide apart, then the source
// words, braces and meanings are written in, part by part.
WordCard.prototype.split = function (id, instant) {
  var card = this.cards[id]; if (!card || this.cut[id]) return 0;
  this.cut[id] = true;
  return this.open(card, id, 'tl-wc-written', instant);
};

// Sets a word against its kin word: cut as the kin word is cut, the kin
// parts written under their matches, then the note.
WordCard.prototype.kin = function (id, instant) {
  var w = this.word(id), card = this.cards[id]; if (!w || !w.kin || !card || this.kins[id]) return 0;
  this.kins[id] = true;
  return this.open(card, id, 'tl-wc-kin-written', instant);
};

// Slides the letters apart, then writes in what the cut shows, one
// column after another; returns how long it takes.
WordCard.prototype.open = function (card, id, cls, instant) {
  var quick = instant || WordCard.still();
  var already = card.classList.contains('tl-wc-cut') || card.classList.contains('tl-wc-kinned');
  this.place(id, quick);
  var cols = card.querySelectorAll('.tl-wc-col');
  var start = quick || already ? 0 : WordCard.SPLIT_MS, step = quick ? 0 : WordCard.WRITE_MS;
  [].forEach.call(cols, function (col, i) { col.style.setProperty('--tl-wc-delay', (start + i * step) + 'ms'); });
  var end = start + cols.length * step;
  card.style.setProperty('--tl-wc-end', end + 'ms');
  if (quick) card.classList.add('tl-wc-still');
  card.classList.add(cls);
  if (quick) { void card.offsetWidth; card.classList.remove('tl-wc-still'); }
  return quick ? 0 : end + 200;
};

WordCard.prototype.clear = function () {
  var self = this;
  this.highlight([]);
  this.label({});
  this.cut = {};
  this.kins = {};
  Object.keys(this.cards).forEach(function (id) {
    self.cards[id].classList.add('tl-wc-still');
    self.cards[id].classList.remove('tl-wc-written', 'tl-wc-kin-written');
    self.place(id, true);
  });
  this.spotlight(null, true);
};

// Shows a state straight away: cut and kinned words written in, the
// stamps, the lit letters and the card in front.
WordCard.prototype.set = function (s) {
  var self = this;
  s = s || {};
  this.clear();
  [].concat(s.cut || []).forEach(function (id) { self.split(id, true); });
  [].concat(s.kins || []).forEach(function (id) { self.kin(id, true); });
  this.label(s.labels || {});
  this.highlight(s.lit || []);
  this.spotlight(s.spot || null, true);
};
WordCard.prototype.state = function () {
  var on = function (m) { return Object.keys(m).filter(function (k) { return m[k]; }); };
  return { spot: this.spot, lit: this.lit.slice(), labels: Object.assign({}, this.labels), cut: on(this.cut), kins: on(this.kins) };
};

WordCard.prototype.fitView = function (view) {
  this.view = view || null;
  this.relayout();
};
