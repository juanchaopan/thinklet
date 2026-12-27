/* ============================================================
   Statement component. A strip of paper with numbered sentences, one to
   a line: the tag, the sentence, and under it the same sentence as the
   paper words it (the gloss). Words in a sentence can be marked; a
   marked word is shown one of two ways the item picks, lit in violet
   (`glow`) or underlined with a stroke drawn in from the left (`line`),
   when it is lit. Given `only`, the strip shows that one sentence alone
   and larger. It knows nothing of what the sentences say.

   Inputs: lines [{ tag, parts: [{ text, mark, as: 'glow' | 'line' }],
   gloss }]; only: the tag of the one sentence to show.
   Commands: highlight([mark]) lights those marks; rect(mark) a mark's
   rect on screen; set(state); state(); fitView(view).
   Events (via onEvent): markTap { mark }, lineTap { tag }.
   Colours are the theme constants (--th-*) set on the stage or page.

   Size: the width is the host's and the sentences wrap within it; every
   length is a full size times the factor --tl-st-k, which fit(view)
   lowers, down to a floor, until the strip fits the height it is given.
   ============================================================ */
function Statement(host, options) {
  this.host = host;
  this.o = Object.assign({ lines: [], only: null, onEvent: function () {} }, options);
  this.lit = [];
  this.k = 1;
  this.build();
}
Statement.MIN_K = .7;

Statement.esc = function (t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

Statement.prototype.emit = function (type, data) { this.o.onEvent(Object.assign({ type: type }, data || {})); };

Statement.prototype.shown = function () {
  var only = this.o.only;
  var lines = this.o.lines || [];
  return only === null || only === undefined ? lines : lines.filter(function (l) { return l.tag === only; });
};

Statement.prototype.build = function () {
  var self = this, E = Statement.esc, lines = this.shown();
  this.host.innerHTML = '';
  this.root = document.createElement('div');
  this.root.className = 'tl-st' + (lines.length === 1 ? ' tl-st-one' : '');
  this.root.innerHTML = lines.map(function (l) {
    var said = (l.parts || []).map(function (p) {
      var t = p.tex && window.LessonMath ? LessonMath.render(p.tex, false) : (window.LessonMath ? LessonMath.richHtml(p.text || '') : E(p.text || ''));
      if (!p.mark) return t;
      return '<span class="tl-st-mark" data-mark="' + E(p.mark) + '" data-as="' + (p.as === 'line' ? 'line' : 'glow') + '">' + t + '</span>';
    }).join('');
    return '<div class="tl-st-line" data-tag="' + E(l.tag || '') + '">' +
      '<span class="tl-st-tag">' + E(l.tag || '') + '</span>' +
      '<span class="tl-st-body"><span class="tl-st-said">' + said + '</span>' +
      (l.gloss ? '<span class="tl-st-gloss" lang="en">' + E(l.gloss) + '</span>' : '') + '</span></div>';
  }).join('');
  this.host.appendChild(this.root);
  this.root.addEventListener('click', function (e) {
    var m = e.target.closest('.tl-st-mark');
    if (m) { self.emit('markTap', { mark: m.dataset.mark }); return; }
    var l = e.target.closest('.tl-st-line');
    if (l) self.emit('lineTap', { tag: l.dataset.tag });
  });
  this.paint(true);
};

Statement.prototype.paint = function (instant) {
  var self = this;
  if (instant) this.root.classList.add('tl-st-still');
  [].forEach.call(this.root.querySelectorAll('.tl-st-mark'), function (m) { m.classList.toggle('tl-lit', self.lit.indexOf(m.dataset.mark) >= 0); });
  this.root.style.setProperty('--tl-st-k', String(this.k));
  if (instant) { void this.root.offsetWidth; this.root.classList.remove('tl-st-still'); }
};

Statement.prototype.highlight = function (list) { this.lit = [].concat(list || []).map(String); this.paint(); };
Statement.prototype.rect = function (mark) {
  var m = [].filter.call(this.root.querySelectorAll('.tl-st-mark'), function (el) { return el.dataset.mark === String(mark); })[0];
  if (!m) return null;
  var r = m.getBoundingClientRect();
  return r.width ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
};
Statement.prototype.set = function (s) { this.lit = [].concat((s && s.lit) || []).map(String); this.paint(true); };
Statement.prototype.state = function () { return { lit: this.lit.slice() }; };

// Lowers the factor until the strip fits the height given, down to the
// floor; a full height again without a view.
Statement.prototype.fitView = function (view) {
  var k = 1;
  if (view && view.height) {
    this.root.classList.add('tl-st-still');
    this.root.style.setProperty('--tl-st-k', '1');
    var h = this.root.offsetHeight;
    if (h > view.height) k = Math.max(Statement.MIN_K, view.height / h);
  }
  this.k = k;
  this.paint(true);
};
