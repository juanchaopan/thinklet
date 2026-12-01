/* ============================================================
   Question menu. A glass button (stage-glass) with a list icon; pressing
   it drops the book's questions unit by unit: each unit's number and
   title, then its lecture and its practices (练习 1, 2, …), or a quiet
   line where the unit has no practices yet. The current question is
   marked. Picking one asks for that question; a touch outside the list
   or Esc closes it. The list stays open until the child closes it or
   picks: the stage moving on to another scene does not close it.

   The list hangs under the button, inside the component: from the
   button's right edge when the button is in the right half of the
   screen, from its left edge otherwise, nudged sideways to stay on
   screen, and it scrolls when there is not room below for every unit,
   opening with the current question's unit in view. It is read while
   the lecture goes on behind it, so it lies on two layers of the glass,
   which hardly lets the stage show through. What it lies over is up to
   where the component is placed: it covers what is painted before it.

   Inputs: units [{no, title, items [{id, kind ('lecture' or
   'practice'), title}]}], current (an id).
   Interface: questions. Commands: questions.set {units, current}.
   Events: questions.pick {id}.
   State: {current, open}, so a redraw keeps an open list open.
   ============================================================ */
(function () {
  var CSS = [
    '.st-qm{position:relative;flex:none}',
    '.st-qm-btn{width:auto;min-width:64px;padding:0 10px 0 14px;border-radius:26px;grid-auto-flow:column;gap:2px}',
    '.st-qm-btn svg + svg{width:18px;height:18px;opacity:.75;transition:transform .26s var(--st-ease)}',
    '.st-qm-btn[aria-expanded="true"] svg + svg{transform:rotate(180deg)}',
    '.st-qm-pop{position:absolute;left:0;top:calc(100% + 8px);z-index:1;box-sizing:border-box;min-width:240px;color:var(--st-text);overflow-y:auto;overscroll-behavior:contain;transform-origin:22px 0;',
    'background:linear-gradient(var(--st-glass),var(--st-glass)),var(--st-glass)}',
    '.st-qm-pop.st-qm-end{left:auto;right:0;transform-origin:calc(100% - 22px) 0}',
    '.st-qm-pop[hidden]{display:none}',
    '.st-qm-unit{padding:4px 0 6px}',
    '.st-qm-unit + .st-qm-unit{border-top:1px solid var(--st-edge);margin-top:2px;padding-top:8px}',
    '.st-qm-head{display:flex;align-items:center;gap:10px;min-height:32px;padding:0 12px;font-size:14px;font-weight:800;color:var(--st-soft)}',
    '.st-qm-unit.st-qm-here .st-qm-head{color:var(--st-text)}',
    '.st-qm-title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.st-pop .st-row.st-qm-item{min-height:40px;padding-left:46px}',
    '.st-qm-none{display:flex;align-items:center;min-height:30px;padding:0 12px 0 46px;font-size:13px;color:var(--st-soft);opacity:.8}'
  ].join('');
  // The list keeps this far from the screen's edges.
  var MARGIN = 16;
  // Below this height the list scrolls rather than shrinking further.
  var MIN_HEIGHT = 120;
  var OPEN_MS = 240, CLOSE_MS = 160;
  var KIND = { lecture: '讲题', practice: '练习' };

  function Menu(host, input) {
    LessonComponents.Base.call(this);
    StageGlass.ui(host);
    if (!document.getElementById('st-qm-style')) { var s = document.createElement('style'); s.id = 'st-qm-style'; s.textContent = CSS; document.head.appendChild(s); }
    var self = this;
    this.st = { units: (input && input.units) || [], current: input && input.current };
    this.isOpen = false;
    var root = document.createElement('div');
    root.className = 'st-qm';
    root.innerHTML = '<button type="button" class="st-btn st-glass st-qm-btn" aria-haspopup="true" aria-expanded="false" aria-label="换一道题">' + StageGlass.icon('list') + StageGlass.icon('down') + '</button>' +
      '<div class="st-pop st-glass st-qm-pop" role="menu" hidden></div>';
    host.appendChild(root);
    this.root = root; this.btn = root.querySelector('button'); this.pop = root.querySelector('.st-qm-pop');
    this.btn.addEventListener('click', function () { self.open(!self.isOpen); });
    this.pop.addEventListener('click', function (e) {
      var r = e.target.closest('[data-id]'); if (!r) return;
      self.open(false);
      var id = r.getAttribute('data-id');
      if (id !== String(self.st.current)) self.emit({ name: 'questions.pick', id: id });
    });
    this.outside = function (e) { if (self.isOpen && !root.contains(e.target)) self.open(false); };
    this.key = function (e) { if (e.key === 'Escape' && self.isOpen) { self.open(false); self.btn.focus(); } };
    this.resize = function () { if (self.isOpen) self.place(); };
    document.addEventListener('pointerdown', this.outside, true);
    document.addEventListener('keydown', this.key);
    window.addEventListener('resize', this.resize);
    this.render();
  }
  Menu.prototype = Object.create(LessonComponents.Base.prototype);
  // Each unit as a group: its heading, then a row for its lecture and
  // one for each practice, numbered within the unit.
  Menu.prototype.render = function () {
    var cur = String(this.st.current), esc = StageGlass.esc, count = 0;
    this.pop.innerHTML = this.st.units.map(function (u) {
      var items = u.items || [], practice = 0;
      var here = items.some(function (q) { return String(q.id) === cur; });
      var rows = items.map(function (q) {
        count++;
        var label = q.kind === 'practice' ? KIND.practice + ' ' + (++practice) : KIND.lecture;
        return '<button type="button" class="st-row st-qm-item" role="menuitem" data-id="' + esc(q.id) + '"' + (String(q.id) === cur ? ' aria-current="true"' : '') + ' aria-label="' + esc(u.title + ' ' + label) + '">' + esc(label) + '</button>';
      }).join('');
      if (!practice) rows += '<div class="st-qm-none">练习还没做</div>';
      return '<div class="st-qm-unit' + (here ? ' st-qm-here' : '') + '" role="group" aria-label="' + esc(u.title) + '">' +
        '<div class="st-qm-head"><span class="st-no">' + esc(u.no) + '</span><span class="st-qm-title">' + esc(u.title) + '</span></div>' + rows + '</div>';
    }).join('');
    this.btn.disabled = count < 2;
  };
  // Hangs the open list from the side of the button with room, shifted
  // sideways onto the screen, its height capped to the room below.
  Menu.prototype.place = function () {
    var pop = this.pop, s = pop.style;
    var vw = document.documentElement.clientWidth, vh = window.innerHeight;
    var r = this.btn.getBoundingClientRect();
    pop.classList.toggle('st-qm-end', r.left + r.width / 2 > vw / 2);
    s.maxHeight = ''; s.translate = '';
    var p = pop.getBoundingClientRect();
    var dx = p.left < MARGIN ? MARGIN - p.left : p.right > vw - MARGIN ? vw - MARGIN - p.right : 0;
    if (dx) s.translate = dx.toFixed(1) + 'px 0';
    var room = vh - p.top - MARGIN;
    if (p.height > room) s.maxHeight = Math.max(MIN_HEIGHT, room) + 'px';
  };
  // Scrolls a list taller than its room so the current question's unit
  // is in view, its heading at the top when the row would be cut off.
  Menu.prototype.reveal = function (row) {
    var pop = this.pop, unit = row.closest('.st-qm-unit');
    if (row.offsetTop + row.offsetHeight > pop.scrollTop + pop.clientHeight || row.offsetTop < pop.scrollTop) pop.scrollTop = Math.max(0, (unit || row).offsetTop - 8);
  };
  // Opens with a short drop and closes with a short lift; with reduced
  // motion it opens and closes at once.
  Menu.prototype.open = function (on) {
    on = !!on;
    if (on === this.isOpen) return;
    this.isOpen = on;
    var pop = this.pop, still = StageGlass.still();
    this.btn.setAttribute('aria-expanded', String(on));
    if (this.anim) { this.anim.cancel(); this.anim = null; }
    if (on) {
      pop.hidden = false;
      pop.scrollTop = 0;
      this.place();
      if (!still) pop.animate([{ opacity: 0, transform: 'translateY(-6px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: OPEN_MS, easing: 'cubic-bezier(.6, 0, .25, 1)' });
      var c = pop.querySelector('[aria-current="true"]') || pop.querySelector('.st-row');
      if (c) { c.focus({ preventScroll: true }); this.reveal(c); }
      return;
    }
    if (still || pop.hidden) { pop.hidden = true; return; }
    var self = this;
    this.anim = pop.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-6px) scale(.97)' }], { duration: CLOSE_MS, easing: 'ease-in', fill: 'forwards' });
    this.anim.onfinish = function () { self.anim = null; if (!self.isOpen) pop.hidden = true; };
  };
  Menu.prototype.call = function (name, v) {
    if (name !== 'questions.set') throw new Error('question-menu: ' + name);
    Object.assign(this.st, v || {});
    this.render();
    if (this.isOpen) this.place();
  };
  Menu.prototype.getState = function () { return { current: this.st.current, open: this.isOpen }; };
  Menu.prototype.setState = function (s) {
    if (!s) return;
    if ('current' in s) { this.st.current = s.current; this.render(); }
    if ('open' in s) this.open(s.open);
  };
  // Closes the list at once, for a stage that is taken down.
  Menu.prototype.stop = function () {
    this.isOpen = false;
    this.btn.setAttribute('aria-expanded', 'false');
    if (this.anim) { this.anim.cancel(); this.anim = null; }
    this.pop.hidden = true;
  };

  LessonComponents.register('question-menu', {
    interfaces: ['questions'],
    create: function (host, input) { return new Menu(host, input); }
  });
})();
