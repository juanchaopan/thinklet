/* ============================================================
   Question menu. A round glass button (stage-glass) with a list icon;
   pressing it lays a layer over the whole screen: the stage dimmed, and
   in the middle a glass panel with the book's questions unit by unit.
   Each unit is a row with its number, its title and how many practices
   it has, folded; unfolded, it shows its lecture (讲题) and its
   practices (练习 1, 2, …) as round-ended buttons, or a quiet line where
   the unit has no practices yet. The layer opens with only the current
   question's unit unfolded and that question marked with a violet ring;
   tapping another unit unfolds it and folds the one open before, so the
   list stays short, and tapping an open unit folds it. Picking a
   question asks for it and closes the layer; the close button, a touch
   on the dimmed stage or Esc close it too. It stays open while the
   stage moves on to another scene, until the child closes it or picks.

   A question may come with how far the child has got with it
   (`progress`), drawn as the book's contents page draws it: the button
   is a progress bar, its background filling from the left with the
   theme's solid, deep green for what the child got right (glass-right),
   in proportion to the parts right of all its parts, full when every
   part is right, so a question begun stands out at a glance; a
   practice also says "x/y" (parts right, all parts) at the end of its
   button, also when full. A lecture watched to the end is full green,
   with no numbers. A question without it has no bar and no numbers. The
   words stay in the glass's writing at full strength, which reads on
   the green as well as on the glass (the theme keeps that at 4.5:1 or
   more). What the numbers mean is the player's; the menu only draws
   them.

   Nothing scrolls: the panel is never taller than the screen, and when
   the units need more height than it has, the list slides inside it
   with a finger, a mouse drag or the mouse wheel (a transform, held
   between its ends), an end with units beyond it fades out, and the
   list slides on its own to bring an unfolded unit, or a question
   reached by the keyboard, into view. A drag does not press what it
   started on.

   The layer is fixed to the screen, so it covers the whole stage from
   wherever the button stands; it lies on two layers of the glass, which
   hardly lets the stage show through. It comes in with a fade and the
   panel rising a little, and goes the same way back; with reduced
   motion it comes and goes at once, and units fold at once.

   Inputs: units [{no, title, items [{id, kind ('lecture' or
   'practice'), title, progress {done, got, total}}]}], current (an id).
   Interface: questions. Commands: questions.set {units, current}.
   Events: questions.pick {id}.
   State: {current, open}, so a redraw keeps an open layer open.
   ============================================================ */
(function () {
  // A unit's chevron, turned down when it is open.
  var CHEVRON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 6.5L15 12l-5.5 5.5"/></svg>';
  var CSS = [
    '.st-qm{position:relative;flex:none}',
    // The layer is a flex box of the screen's height, so the panel's
    // height cap is a share of it.
    '.st-qm-layer{position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;padding:max(16px,env(safe-area-inset-top,0px)) max(16px,env(safe-area-inset-right,0px)) max(16px,env(safe-area-inset-bottom,0px)) max(16px,env(safe-area-inset-left,0px));box-sizing:border-box;pointer-events:auto}',
    '.st-qm-layer[hidden]{display:none}',
    '.st-qm-shade{position:absolute;inset:0;background:color-mix(in srgb,var(--th-glass) 72%,transparent)}',
    '.st-qm-panel{position:relative;box-sizing:border-box;flex:0 1 520px;min-width:0;max-height:100%;display:flex;flex-direction:column;border-radius:24px;padding:10px 8px 10px 10px;color:var(--st-text);',
    'background:linear-gradient(var(--st-glass),var(--st-glass)),var(--st-glass)}',
    '.st-qm-top{flex:none;display:flex;align-items:center;gap:10px;padding:0 0 6px 10px}',
    '.st-qm-heading{flex:1 1 auto;min-width:0;font-size:17px;font-weight:800;letter-spacing:.04em}',
    '.st-qm-x{width:44px;height:44px;background:transparent;box-shadow:none}',
    '.st-qm-x svg{width:22px;height:22px}',
    '.st-qm-view{position:relative;flex:0 1 auto;min-height:0;overflow:hidden;overflow:clip;touch-action:none}',
    '.st-qm-view.st-qm-cut-start{-webkit-mask-image:linear-gradient(#0000,#000 32px);mask-image:linear-gradient(#0000,#000 32px)}',
    '.st-qm-view.st-qm-cut-end{-webkit-mask-image:linear-gradient(#000 calc(100% - 32px),#0000);mask-image:linear-gradient(#000 calc(100% - 32px),#0000)}',
    '.st-qm-view.st-qm-cut-start.st-qm-cut-end{-webkit-mask-image:linear-gradient(#0000,#000 32px,#000 calc(100% - 32px),#0000);mask-image:linear-gradient(#0000,#000 32px,#000 calc(100% - 32px),#0000)}',
    '.st-qm-list{position:relative;display:grid;gap:2px;padding:0 2px 2px 0;transition:transform .42s var(--st-ease)}',
    '.st-qm-list.st-still{transition:none}',
    '.st-qm-unit{border-radius:16px;transition:background .3s}',
    '.st-qm-unit.st-qm-open{background:var(--st-hover)}',
    '.st-qm-head{appearance:none;border:0;margin:0;font:inherit;color:var(--st-soft);background:transparent;cursor:pointer;display:flex;align-items:center;gap:12px;width:100%;min-height:48px;padding:0 10px 0 12px;border-radius:16px;text-align:left;transition:color .3s,background .2s}',
    '.st-qm-head:hover{background:var(--st-hover);color:var(--st-text)}',
    '.st-qm-open .st-qm-head,.st-qm-here .st-qm-head{color:var(--st-text)}',
    '.st-qm-head:focus{outline:none}.st-qm-head:focus-visible{outline:2px solid var(--st-glow);outline-offset:-2px}',
    '.st-qm-title{flex:1 1 auto;min-width:0;font-size:15px;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.st-qm-count{flex:none;font-size:13px;font-weight:600;color:var(--st-soft)}',
    '.st-qm-chev{flex:none;display:grid;place-items:center;width:20px;height:20px;transition:transform .32s var(--st-ease)}',
    '.st-qm-chev svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}',
    '.st-qm-open .st-qm-chev{transform:rotate(90deg)}',
    '.st-qm-body{display:grid;grid-template-rows:0fr;transition:grid-template-rows .36s var(--st-ease)}',
    '.st-qm-open .st-qm-body{grid-template-rows:1fr}',
    '.st-qm-fold{min-height:0;overflow:hidden;overflow:clip}',
    '.st-qm-items{display:flex;flex-wrap:wrap;gap:8px;padding:4px 12px 14px 48px}',
    // A question: a progress bar under its words, filled green from the left.
    '.st-qm-item{appearance:none;border:0;margin:0;font:inherit;cursor:pointer;position:relative;isolation:isolate;overflow:hidden;display:inline-flex;align-items:center;justify-content:space-between;gap:10px;min-width:96px;min-height:44px;padding:0 16px;border-radius:22px;box-sizing:border-box;',
    'font-size:15px;font-weight:700;color:var(--st-text);background:var(--st-hover);box-shadow:inset 0 0 0 1px var(--st-edge);transition:background .2s,transform .15s,box-shadow .2s}',
    '.st-qm-item:hover{background:var(--st-glass-hi)}',
    '.st-qm-item:active{transform:scale(.96)}',
    '.st-qm-item:focus{outline:none}.st-qm-item:focus-visible{outline:2px solid var(--st-glow);outline-offset:2px}',
    // A bar part-way has a light edge where the green stops, so how far
    // it has got reads sharply.
    '.st-qm-fill{position:absolute;z-index:-1;top:0;bottom:0;left:0;background:var(--th-glass-right);box-shadow:inset -2px 0 0 color-mix(in srgb,var(--th-glass-right-ink) 45%,transparent)}',
    '.st-qm-fill.st-qm-full{box-shadow:none}',
    '.st-qm-label{position:relative;white-space:nowrap}',
    '.st-qm-mark{position:relative;flex:none;margin-right:-4px;font-size:13px;font-weight:800;color:var(--st-text);font-variant-numeric:lining-nums tabular-nums;letter-spacing:.02em}',
    // The question on stage: a violet ring, so its bar still reads.
    '.st-qm-item[aria-current="true"]{font-weight:800;box-shadow:inset 0 0 0 2px var(--st-glow),0 0 0 3px color-mix(in srgb,var(--th-glass-accent) 26%,transparent),0 10px 22px -10px var(--st-btn)}',
    '.st-qm-none{display:flex;align-items:center;min-height:44px;font-size:14px;color:var(--st-soft)}',
    '@media (max-width:600px){.st-qm-items{padding-left:12px}}',
    '@media (prefers-reduced-motion:reduce){.st-qm-list,.st-qm-body,.st-qm-chev{transition:none}}'
  ].join('');
  var OPEN_MS = 280, CLOSE_MS = 200;
  // How far a press must move before it is a drag; the most one wheel
  // turn slides the list.
  var DRAG_PX = 6, WHEEL_PX = 160;
  // An unfolded unit is brought this far below the top of the list.
  var LEAD = 4;
  // A unit has finished unfolding this long after it starts.
  var UNFOLD_MS = 380;
  var KIND = { lecture: '讲题', practice: '练习' };

  // A question's bar, its numbers and what it says to a screen reader:
  // a practice fills in proportion to its parts right and says "x/y"; a
  // lecture watched is full; none without progress.
  function markOf(p) {
    if (!p) return { fill: '', text: '', say: '' };
    var bar = function (k) { k = Math.max(0, Math.min(1, k)); return k > 0 ? '<span class="st-qm-fill' + (k >= 1 ? ' st-qm-full' : '') + '" aria-hidden="true" style="width:' + (k * 100).toFixed(1) + '%"></span>' : ''; };
    if (p.total > 0) {
      var got = p.got || 0;
      return { fill: bar(got / p.total), text: '<span class="st-qm-mark" aria-hidden="true">' + got + '/' + p.total + '</span>', say: '，做对 ' + got + ' 题，共 ' + p.total + ' 题' };
    }
    if (p.done) return { fill: bar(1), text: '', say: '，看完了' };
    return { fill: '', text: '', say: '' };
  }

  function Menu(host, input) {
    LessonComponents.Base.call(this);
    StageGlass.ui(host);
    if (!document.getElementById('st-qm-style')) { var s = document.createElement('style'); s.id = 'st-qm-style'; s.textContent = CSS; document.head.appendChild(s); }
    var self = this;
    this.st = { units: (input && input.units) || [], current: input && input.current };
    this.isOpen = false; this.unfolded = -1; this.y = 0;
    var root = document.createElement('div');
    root.className = 'st-qm';
    root.innerHTML = '<button type="button" class="st-btn st-glass st-qm-btn" aria-haspopup="dialog" aria-expanded="false" aria-label="换一道题">' + StageGlass.icon('list') + '</button>' +
      '<div class="st-qm-layer" role="dialog" aria-modal="true" aria-label="换一道题" hidden><div class="st-qm-shade"></div>' +
      '<div class="st-qm-panel st-glass"><div class="st-qm-top"><span class="st-qm-heading">换一道题</span>' +
      '<button type="button" class="st-btn st-qm-x" aria-label="关上">' + StageGlass.icon('close') + '</button></div>' +
      '<div class="st-qm-view"><div class="st-qm-list st-still"></div></div></div></div>';
    host.appendChild(root);
    this.root = root; this.btn = root.querySelector('.st-qm-btn'); this.layer = root.querySelector('.st-qm-layer');
    this.panel = root.querySelector('.st-qm-panel'); this.view = root.querySelector('.st-qm-view'); this.list = root.querySelector('.st-qm-list');
    this.btn.addEventListener('click', function () { self.open(!self.isOpen); });
    root.querySelector('.st-qm-x').addEventListener('click', function () { self.open(false); self.btn.focus({ preventScroll: true }); });
    root.querySelector('.st-qm-shade').addEventListener('click', function () { self.open(false); });
    this.list.addEventListener('click', function (e) {
      if (self.dragged) return;
      var head = e.target.closest('.st-qm-head');
      if (head) { var i = Number(head.getAttribute('data-u')); self.unfold(i === self.unfolded ? -1 : i, true); return; }
      var r = e.target.closest('[data-id]'); if (!r) return;
      self.open(false);
      var id = r.getAttribute('data-id');
      if (id !== String(self.st.current)) self.emit({ name: 'questions.pick', id: id });
    });
    this.list.addEventListener('focusin', function (e) { if (!self.pressing) self.bring(e.target, true); });
    this.bindSlide();
    this.key = function (e) { if (e.key === 'Escape' && self.isOpen) { self.open(false); self.btn.focus({ preventScroll: true }); } };
    this.resize = function () { if (self.isOpen) self.moveTo(self.y, false); };
    document.addEventListener('keydown', this.key);
    window.addEventListener('resize', this.resize);
    if (window.ResizeObserver) new ResizeObserver(function () { if (self.isOpen) self.moveTo(self.y, false); }).observe(this.list);
    this.render();
  }
  Menu.prototype = Object.create(LessonComponents.Base.prototype);

  // Each unit as a folded row with its questions under it, each question
  // with its bar and numbers; the units and their open one are drawn
  // afresh.
  Menu.prototype.render = function () {
    var cur = String(this.st.current), esc = StageGlass.esc, count = 0, self = this;
    this.here = -1;
    this.list.innerHTML = this.st.units.map(function (u, i) {
      var items = u.items || [], practice = 0;
      if (items.some(function (q) { return String(q.id) === cur; })) self.here = i;
      var chips = items.map(function (q) {
        count++;
        var label = q.kind === 'practice' ? KIND.practice + ' ' + (++practice) : KIND.lecture, m = markOf(q.progress);
        return '<button type="button" class="st-qm-item" data-id="' + esc(q.id) + '"' + (String(q.id) === cur ? ' aria-current="true"' : '') + ' aria-label="' + esc(u.title + ' ' + label + m.say) + '">' +
          m.fill + '<span class="st-qm-label">' + esc(label) + '</span>' + m.text + '</button>';
      }).join('');
      if (!practice) chips += '<span class="st-qm-none">练习还没做</span>';
      return '<section class="st-qm-unit' + (i === self.here ? ' st-qm-here' : '') + '" aria-label="' + esc(u.title) + '">' +
        '<button type="button" class="st-qm-head" data-u="' + i + '" aria-expanded="false"><span class="st-no">' + esc(u.no) + '</span><span class="st-qm-title">' + esc(u.title) + '</span>' +
        '<span class="st-qm-count">' + (practice ? practice + ' 道练习' : '') + '</span><span class="st-qm-chev">' + CHEVRON + '</span></button>' +
        '<div class="st-qm-body"><div class="st-qm-fold"><div class="st-qm-items">' + chips + '</div></div></div></section>';
    }).join('');
    this.btn.disabled = count < 2;
    this.unfold(this.unfolded, false);
  };

  Menu.prototype.units = function () { return [].slice.call(this.list.querySelectorAll('.st-qm-unit')); };
  // Unfolds unit i (and folds every other one), or folds them all for
  // -1; the questions of a folded unit cannot be reached by the keyboard.
  // Unfolding, the list slides to bring that unit into view once it has
  // opened.
  Menu.prototype.unfold = function (i, animated) {
    var self = this, still = !animated || StageGlass.still();
    this.unfolded = i;
    this.units().forEach(function (u, k) {
      var on = k === i;
      u.classList.toggle('st-qm-open', on);
      u.querySelector('.st-qm-head').setAttribute('aria-expanded', String(on));
      u.querySelector('.st-qm-body').style.transition = still ? 'none' : '';
      [].slice.call(u.querySelectorAll('.st-qm-item')).forEach(function (b) { b.tabIndex = on ? 0 : -1; });
    });
    var u = this.units()[i];
    clearTimeout(this.settle);
    if (!u) { this.moveTo(this.y, !still); return; }
    if (still) { this.bring(u, false); return; }
    this.settle = setTimeout(function () { self.bring(u, true); }, UNFOLD_MS);
  };

  // How far the list may move up: none when it fits the view.
  Menu.prototype.room = function () { return Math.min(0, this.view.clientHeight - this.list.offsetHeight); };
  // Moves the list to y (held between its ends) and fades each end that
  // has units beyond it.
  Menu.prototype.moveTo = function (y, animated) {
    var min = this.room();
    this.y = Math.max(min, Math.min(0, y));
    this.list.classList.toggle('st-still', !animated || StageGlass.still());
    this.list.style.transform = this.y ? 'translateY(' + this.y.toFixed(1) + 'px)' : '';
    this.view.classList.toggle('st-qm-cut-start', this.y < -.5);
    this.view.classList.toggle('st-qm-cut-end', this.y > min + .5);
  };
  // Slides the list so el is in view: a unit from its top, as much of it
  // as fits; a question so the whole of it shows.
  Menu.prototype.bring = function (el, animated) {
    var top = 0, node = el;
    while (node && node !== this.list) { top += node.offsetTop; node = node.offsetParent; }
    if (!node) return;
    var h = el.offsetHeight, vh = this.view.clientHeight, y = this.y;
    if (el.classList.contains('st-qm-unit')) y = -(top - LEAD);
    else if (top + y < 0) y = -(top - LEAD);
    else if (top + h + y > vh) y = vh - (top + h + LEAD);
    else { this.moveTo(this.y, false); return; }
    this.moveTo(y, animated);
  };

  // A drag moves the list with the finger or the mouse, and the wheel
  // moves it by how far it turns; the click a drag would end in is
  // swallowed, so a drag never presses a unit or a question.
  Menu.prototype.bindSlide = function () {
    var self = this, view = this.view, press = null;
    view.addEventListener('pointerdown', function (e) {
      if (e.button > 0) return;
      self.pressing = true; self.dragged = false;
      press = { y: e.clientY, y0: self.y, id: e.pointerId, drag: false };
    });
    view.addEventListener('pointermove', function (e) {
      if (!press) return;
      var dy = e.clientY - press.y;
      if (!press.drag) {
        if (Math.abs(dy) <= DRAG_PX || self.room() >= 0) return;
        press.drag = true; self.dragged = true;
        try { view.setPointerCapture(press.id); } catch (err) { /* the pointer is already gone */ }
      }
      e.preventDefault();
      self.moveTo(press.y0 + dy, false);
    });
    function up() {
      press = null;
      setTimeout(function () { self.pressing = false; self.dragged = false; }, 0);
    }
    view.addEventListener('pointerup', up);
    view.addEventListener('pointercancel', up);
    view.addEventListener('wheel', function (e) {
      if (self.room() >= 0) return;
      e.preventDefault();
      var d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      self.moveTo(self.y - Math.sign(d) * Math.min(Math.abs(d), WHEEL_PX), true);
    }, { passive: false });
  };

  // Opens with the stage dimming and the panel rising a little, the
  // current question's unit unfolded and in view; closes the same way
  // back. With reduced motion both happen at once.
  Menu.prototype.open = function (on) {
    on = !!on;
    if (on === this.isOpen) return;
    this.isOpen = on;
    var layer = this.layer, still = StageGlass.still(), self = this;
    this.btn.setAttribute('aria-expanded', String(on));
    if (this.anims) { this.anims.forEach(function (a) { a.cancel(); }); this.anims = null; }
    if (on) {
      layer.hidden = false;
      this.unfold(this.here, false);
      var c = this.list.querySelector('[aria-current="true"]');
      if (c) this.bring(c, false);
      (c || this.layer.querySelector('.st-qm-x')).focus({ preventScroll: true });
      if (!still) {
        this.anims = [
          layer.querySelector('.st-qm-shade').animate([{ opacity: 0 }, { opacity: 1 }], { duration: OPEN_MS, easing: 'ease-out' }),
          this.panel.animate([{ opacity: 0, transform: 'translateY(14px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: OPEN_MS, easing: 'cubic-bezier(.6, 0, .25, 1)' })
        ];
      }
      return;
    }
    if (still || layer.hidden) { layer.hidden = true; return; }
    var a = this.panel.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(10px) scale(.97)' }], { duration: CLOSE_MS, easing: 'ease-in', fill: 'forwards' });
    var b = layer.querySelector('.st-qm-shade').animate([{ opacity: 1 }, { opacity: 0 }], { duration: CLOSE_MS, easing: 'ease-in', fill: 'forwards' });
    this.anims = [a, b];
    a.onfinish = function () {
      if (self.isOpen) return;
      self.anims = null; layer.hidden = true;
      a.cancel(); b.cancel();
    };
  };
  Menu.prototype.call = function (name, v) {
    if (name !== 'questions.set') throw new Error('question-menu: ' + name);
    Object.assign(this.st, v || {});
    this.render();
  };
  Menu.prototype.getState = function () { return { current: this.st.current, open: this.isOpen }; };
  Menu.prototype.setState = function (s) {
    if (!s) return;
    if ('current' in s) { this.st.current = s.current; this.render(); }
    if ('open' in s) this.open(s.open);
  };
  // Closes the layer at once, for a stage that is taken down.
  Menu.prototype.stop = function () {
    this.isOpen = false;
    this.btn.setAttribute('aria-expanded', 'false');
    if (this.anims) { this.anims.forEach(function (a) { a.cancel(); }); this.anims = null; }
    this.layer.hidden = true;
  };

  LessonComponents.register('question-menu', {
    interfaces: ['questions'],
    create: function (host, input) { return new Menu(host, input); }
  });
})();
