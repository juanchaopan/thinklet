/* ============================================================
   Question title. The question's number and title written on the stage
   in ink, as a heading rather than a control, and a small fold mark
   after it. The fold mark is the only thing that can be pressed: it
   unfolds the question's text, Chinese first and the paper's English
   under it in a smaller italic, on a glass panel (stage-glass) that
   hangs under the title inside the component and lies over the stage
   without moving anything. The engine unfolds it in the scenes the
   workflow marks (reading the question) and folds it away after; the
   child may unfold or fold it at any time. A touch outside the panel or
   Esc folds it. What it lies over is up to where the component is
   placed: it covers what is painted before it.

   A title may say the question is only being looked at (`preview`, as a
   parent looks at it): a solid box with 预览 stands after the title, in
   the warm wood of the theme with its dark wood ink, apart from the
   title's own ink and from the violet that marks what can be pressed.

   The panel hangs centred under the title, shifted sideways to stay
   MARGIN inside the screen.

   When it is given less room than it asks for:
     the title gets smaller, down to NAME_MIN of its size, and past that
     ends with an ellipsis (the 预览 box keeps its size);
     the unfolded text may take at most TEXT_SHARE of the screen's
     height, and no more than the room below the title; when it would
     take more, it gets smaller, down to TEXT_MIN of its size, and past
     that the English folds away and only the Chinese stays.
   The title asks for its full width whatever size it is drawn at, so how
   small it is drawn follows only the room it is given.

   Inputs: no, title, text, gloss, preview.
   Interface: title. Commands: title.set {open, preview}.
   State: {open, preview}.
   ============================================================ */
(function () {
  var NAME_MIN = .78, TEXT_MIN = .8, TEXT_SHARE = .22, TEXT_STEP = .05, MARGIN = 16;
  var OPEN_MS = 240, CLOSE_MS = 160;
  var CSS = [
    '.st-qt{--qt-name:20px;--qt-text:16px;--qt-nk:1;--qt-tk:1;position:relative;box-sizing:border-box;width:fit-content;max-width:100%;color:var(--th-ink)}',
    '.st-qt-head{display:flex;align-items:center;min-width:0;min-height:44px}',
    '.st-qt-no{flex:none;margin-right:.45em;font-size:calc(var(--qt-name) * var(--qt-nk));font-weight:700;color:var(--th-ink-soft);font-variant-numeric:lining-nums tabular-nums}',
    '.st-qt-name{flex:0 1 auto;min-width:0;margin:0;font-size:calc(var(--qt-name) * var(--qt-nk));font-weight:800;letter-spacing:.02em;line-height:1.25;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    // Only looked at: a solid box after the title, in the theme's wood.
    '.st-qt-preview{flex:none;margin-left:.55em;padding:3px 8px 4px;border-radius:7px;background:var(--th-wood-b);color:var(--th-wood-ink);font-size:13px;font-weight:800;letter-spacing:.12em;text-indent:.12em;line-height:1.2;white-space:nowrap}',
    '.st-qt-preview[hidden]{display:none}',
    // Measures the title at its full size inside a box of no size; never seen.
    '.st-qt-rulerbox{position:absolute;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none}',
    '.st-qt-ruler{font-size:var(--qt-name);font-weight:800;letter-spacing:.02em;white-space:nowrap}',
    // The fold mark: small to the eye, a 44px square to the finger.
    '.st-qt-fold{appearance:none;border:0;margin:0 -12px 0 -6px;padding:0;background:transparent;color:var(--th-ink-soft);cursor:pointer;flex:none;display:grid;place-items:center;width:44px;height:44px;border-radius:50%;transition:color .2s}',
    '.st-qt-preview:not([hidden]) + .st-qt-fold{margin-left:0}',
    '.st-qt-fold svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;transition:transform .26s var(--st-ease)}',
    '.st-qt-fold[aria-expanded="true"] svg{transform:rotate(180deg)}',
    '.st-qt-fold:hover{color:var(--th-ink)}',
    '.st-qt-fold:focus{outline:none}.st-qt-fold:focus-visible{outline:2.5px solid var(--th-accent);outline-offset:-4px}',
    '.st-qt-fold[hidden]{display:none}',
    // The unfolded text on a glass panel under the title.
    '.st-qt-more{position:absolute;left:50%;top:calc(100% + 4px);z-index:1;box-sizing:border-box;width:max-content;max-width:min(480px,calc(100vw - ' + 2 * MARGIN + 'px));padding:12px 18px 13px;border-radius:18px;color:var(--st-text);overflow:hidden;transform-origin:50% 0}',
    '.st-qt-more[hidden]{display:none}',
    '.st-qt-text{margin:0;font-size:calc(var(--qt-text) * var(--qt-tk));line-height:1.5;font-weight:600}',
    '.st-qt-gloss{margin:3px 0 0;font:italic 500 calc(var(--qt-text) * var(--qt-tk))/1.3 "Cormorant Garamond","Times New Roman",serif;color:var(--st-soft)}',
    '.st-qt.st-qt-terse .st-qt-gloss{display:none}',
    '@media (max-width:600px){.st-qt{--qt-name:17px;--qt-text:15px}.st-qt-more{padding:10px 14px 11px}.st-qt-preview{font-size:12px;padding:2px 6px 3px}}'
  ].join('');

  function Title(host, input) {
    LessonComponents.Base.call(this);
    StageGlass.ui(host);
    if (!document.getElementById('st-qt-style')) { var s = document.createElement('style'); s.id = 'st-qt-style'; s.textContent = CSS; document.head.appendChild(s); }
    var self = this, i = input || {}, e = StageGlass.esc;
    this.st = { open: false, preview: false };
    this.empty = !i.text && !i.gloss;
    var root = document.createElement('div');
    root.className = 'st-qt';
    root.innerHTML = '<div class="st-qt-head">' + (i.no !== undefined && i.no !== '' ? '<span class="st-qt-no">' + e(i.no) + '</span>' : '') + '<h2 class="st-qt-name">' + e(i.title) + '</h2>' +
      '<span class="st-qt-preview" hidden>预览</span>' +
      '<button type="button" class="st-qt-fold" aria-expanded="false" aria-label="展开题目"' + (this.empty ? ' hidden' : '') + '>' + StageGlass.icon('down') + '</button></div>' +
      '<div class="st-qt-rulerbox" aria-hidden="true"><span class="st-qt-ruler">' + e(i.title) + '</span></div>' +
      '<div class="st-qt-more st-glass" hidden>' + (i.text ? '<p class="st-qt-text" lang="zh">' + e(i.text) + '</p>' : '') + (i.gloss ? '<p class="st-qt-gloss" lang="en">' + e(i.gloss) + '</p>' : '') + '</div>';
    host.appendChild(root);
    this.root = root; this.more = root.querySelector('.st-qt-more'); this.fold = root.querySelector('.st-qt-fold');
    this.name = root.querySelector('.st-qt-name'); this.ruler = root.querySelector('.st-qt-ruler'); this.badge = root.querySelector('.st-qt-preview');
    this.fold.addEventListener('click', function () { self.open(!self.st.open, true); });
    this.outside = function (ev) { if (self.st.open && !root.contains(ev.target)) self.open(false, true); };
    this.key = function (ev) { if (ev.key === 'Escape' && self.st.open) { self.open(false, true); self.fold.focus(); } };
    document.addEventListener('pointerdown', this.outside, true);
    document.addEventListener('keydown', this.key);
    this.mark(!!i.preview);
    this.shrink();
    var w = -1, h = -1;
    function again() {
      var nw = root.clientWidth, nh = document.documentElement.clientHeight;
      if (nw === w && nh === h) return;
      w = nw; h = nh;
      self.shrink();
    }
    if (window.ResizeObserver) new ResizeObserver(again).observe(root);
    window.addEventListener('resize', again);
  }
  Title.prototype = Object.create(LessonComponents.Base.prototype);

  // Shows or takes away the 预览 box; the title is drawn again to the
  // room the box leaves it.
  Title.prototype.mark = function (on) {
    this.st.preview = !!on;
    this.badge.hidden = !on;
    this.root.setAttribute('aria-description', on ? '预览' : '');
  };
  // Draws the title as large as its room allows; when unfolded, puts the
  // panel on screen and draws its text as large as the height allows.
  Title.prototype.shrink = function () {
    var r = this.root, name = this.name;
    var full = this.ruler.offsetWidth;
    if (full) {
      name.style.width = Math.ceil(full) + 1 + 'px';
      var k = Math.max(NAME_MIN, Math.min(1, name.clientWidth / full));
      r.style.setProperty('--qt-nk', k.toFixed(3));
    }
    var m = this.more;
    if (m.hidden) return;
    var vh = document.documentElement.clientHeight, top = r.getBoundingClientRect().bottom;
    var limit = Math.min(vh * TEXT_SHARE, vh - top - MARGIN), tk = 1;
    r.classList.remove('st-qt-terse');
    r.style.setProperty('--qt-tk', '1');
    while (m.offsetHeight > limit && tk - TEXT_STEP >= TEXT_MIN - 1e-6) {
      tk -= TEXT_STEP;
      r.style.setProperty('--qt-tk', tk.toFixed(2));
    }
    if (m.offsetHeight > limit) r.classList.add('st-qt-terse');
    this.place();
  };
  // Centres the panel under the title, shifted sideways onto the screen.
  Title.prototype.place = function () {
    var m = this.more, vw = document.documentElement.clientWidth;
    var r = this.root.getBoundingClientRect(), w = m.offsetWidth;
    var left = r.left + r.width / 2 - w / 2;
    var dx = left < MARGIN ? MARGIN - left : left + w > vw - MARGIN ? vw - MARGIN - (left + w) : 0;
    m.style.translate = (-w / 2 + dx).toFixed(1) + 'px 0';
  };

  // Unfolds or folds the question's text: the panel drops in a little and
  // lifts away; with reduced motion, or not animated, it comes and goes
  // at once.
  Title.prototype.open = function (on, animated) {
    on = !!on && !this.empty;
    if (this.st.open === on && this.drawn) return;
    this.st.open = on; this.drawn = true;
    var m = this.more, self = this, quick = !animated || StageGlass.still();
    this.fold.setAttribute('aria-expanded', String(on));
    this.fold.setAttribute('aria-label', on ? '收起题目' : '展开题目');
    if (this.anim) { this.anim.cancel(); this.anim = null; }
    if (on) {
      m.hidden = false;
      this.shrink();
      if (!quick) m.animate([{ opacity: 0, transform: 'translateY(-6px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: OPEN_MS, easing: 'cubic-bezier(.6, 0, .25, 1)' });
      return;
    }
    if (quick || m.hidden) { m.hidden = true; return; }
    this.anim = m.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-6px) scale(.97)' }], { duration: CLOSE_MS, easing: 'ease-in', fill: 'forwards' });
    this.anim.onfinish = function () { self.anim = null; if (!self.st.open) m.hidden = true; };
  };
  Title.prototype.call = function (name, v) {
    if (name !== 'title.set') throw new Error('question-title: ' + name);
    if (v && 'preview' in v && !!v.preview !== this.st.preview) { this.mark(v.preview); this.shrink(); }
    if (v && 'open' in v) this.open(v.open, true);
  };
  Title.prototype.getState = function () { return { open: this.st.open, preview: this.st.preview }; };
  Title.prototype.setState = function (s) {
    if (s && 'preview' in s) { this.mark(s.preview); this.shrink(); }
    this.open(!!(s && s.open), false);
  };
  Title.prototype.stop = function () {
    if (this.anim) { this.anim.cancel(); this.anim = null; if (!this.st.open) this.more.hidden = true; }
  };

  LessonComponents.register('question-title', {
    interfaces: ['title'],
    create: function (host, input) { return new Title(host, input); }
  });
})();
