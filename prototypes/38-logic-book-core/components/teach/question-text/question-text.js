/* ============================================================
   Question text. The question's words on a strip of paper, laid open
   where the question is answered: the Chinese, and under it the paper's
   own words (the gloss), smaller, in the italic serif. It knows nothing
   of what they say.

   Inputs: text, gloss.
   No interface: it is only read. It follows its width by itself
   (fluid); fit(view) makes its writing smaller, down to MIN_K of its
   size, until it fits the height it is given.
   Colours are the theme constants (--th-*) set on the stage or page.
   ============================================================ */
(function () {
  var MIN_K = .72;
  function esc(t) { return String(t === undefined || t === null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function Text(host, input) {
    LessonComponents.Base.call(this);
    var i = input || {};
    this.root = document.createElement('div');
    this.root.className = 'tl-qx';
    var html = window.LessonMath ? LessonMath.richHtml(i.text) : esc(i.text);
    this.root.innerHTML = '<p class="tl-qx-text" lang="zh">' + html + '</p>' + (i.gloss ? '<p class="tl-qx-gloss" lang="en">' + esc(i.gloss) + '</p>' : '');
    host.appendChild(this.root);
  }
  Text.prototype = Object.create(LessonComponents.Base.prototype);
  // Lowers the writing's size until the strip fits the height given, down
  // to the floor; full size again without a view.
  Text.prototype.fit = function (view) {
    var r = this.root, k = 1;
    r.style.setProperty('--tl-qx-k', '1');
    if (view && view.height && r.offsetHeight > view.height) k = Math.max(MIN_K, view.height / r.offsetHeight);
    r.style.setProperty('--tl-qx-k', k.toFixed(3));
  };

  LessonComponents.register('question-text', {
    interfaces: [], fluid: true,
    create: function (host, input) { return new Text(host, input); }
  });
})();
