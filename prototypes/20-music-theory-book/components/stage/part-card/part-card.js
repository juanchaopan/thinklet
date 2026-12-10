/* ============================================================
   Part card. How each part of a practice stands, on a layer over the
   whole screen (stage-glass): the stage dimmed a little, and in the
   middle a glass panel headed with the practice's number in a ring and
   its title, then a large chip for each part, labelled as the part
   switch labels it (a tag such as (a) in the serif italic). A chip says
   its state by colour and sign alone, with no words: right is the
   green fill with a tick under the tag, wrong the rose fill with a
   cross, not done the plain glass with nothing under the tag; every
   chip keeps the room for the sign, so the tags stand in one line. The
   state is in each chip's accessible name (such as "(a)，做对了"). There
   is no score and no button. Tapping a chip picks that part and closes
   the layer; tapping outside the panel, or Esc, closes it without a
   pick.

   While what was handed in has not reached the backend (the network is
   down), the panel says so instead — "网络断了，连上以后就交上" — with
   再试一次; the chips come in its place once everything is sent.

   The chips stand in as many columns as the panel is wide for, at most
   five, so a practice of many parts stays low on a phone on its side.
   The panel is never narrower than three chips, so the heading has room
   even over one or two chips, which then share that width; a title
   longer than the panel wraps rather than being cut. The layer comes in
   with the shade fading in and the panel rising a little, the chips
   popping in one after another; it goes the same way back. With reduced
   motion it comes and goes at once. Hidden, it takes no room.

   The layer is fixed to the screen, so it covers the whole stage
   wherever its region stands; the region decides only what it is
   painted over, so it is written after every region it covers.

   Inputs: no (the practice's number), title.
   Interface: card. Commands: card.show {items: [{label, state: right |
   wrong | none}]}, card.show {offline: true}, card.hide.
   Events: card.pick {index}, card.close, card.retry.
   State: {open, offline, items}, so a redraw keeps an open layer open.
   ============================================================ */
(function () {
  var TICK = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10.5l3.6 3.4L15.5 6.5"/></svg>';
  var CROSS = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>';
  var WIFI = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 9.5a12 12 0 0 1 17 0"/><path d="M6.5 12.8a7.6 7.6 0 0 1 11 0"/><path d="M9.6 16a3.4 3.4 0 0 1 4.8 0"/><circle cx="12" cy="19" r=".9"/><path d="M4 4l16 16"/></svg>';
  // Each state's sign and the words its accessible name says.
  var STATE = { right: { said: '做对了', sign: TICK }, wrong: { said: '做错了', sign: CROSS }, none: { said: '没做', sign: '' } };
  var OPEN_MS = 280, CLOSE_MS = 200, CHIP_MS = 360, CHIP_STEP_MS = 45;
  // The fewest and the most chips the panel is wide for, and a chip's
  // width and the gap between chips.
  var LEAST = 3, MOST = 5, CHIP_PX = 96, GAP_PX = 12;
  var CSS = [
    '.st-pc{position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;box-sizing:border-box;',
    'padding:max(16px,env(safe-area-inset-top,0px)) max(16px,env(safe-area-inset-right,0px)) max(16px,env(safe-area-inset-bottom,0px)) max(16px,env(safe-area-inset-left,0px))}',
    '.st-pc[hidden]{display:none}',
    // A lighter shade than a menu's: the page behind stays in sight.
    '.st-pc-shade{position:absolute;inset:0;background:color-mix(in srgb,var(--th-glass) 48%,transparent)}',
    '.st-pc-panel{position:relative;box-sizing:border-box;width:calc(var(--st-pc-cols) * ' + CHIP_PX + 'px + (var(--st-pc-cols) - 1) * ' + GAP_PX + 'px + 44px);max-width:100%;max-height:100%;display:grid;gap:16px;padding:18px 22px 22px;border-radius:24px;color:var(--st-text);',
    'background:linear-gradient(var(--st-glass),var(--st-glass)),var(--st-glass);box-shadow:0 30px 70px -24px color-mix(in srgb,var(--th-dark) 70%,transparent),inset 0 0 0 1px var(--st-edge)}',
    '.st-pc-head{margin:0;display:flex;align-items:center;justify-content:center;gap:10px;min-width:0;font-size:18px;font-weight:800;letter-spacing:.04em;line-height:1.35}',
    '.st-pc-head .st-no{flex:none;min-width:30px;height:28px;font-size:14px;border-radius:14px}',
    '.st-pc-title{min-width:0;text-align:center;overflow-wrap:anywhere}',
    '.st-pc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(' + (CHIP_PX - 12) + 'px,1fr));gap:' + GAP_PX + 'px}',
    '.st-pc-chip{appearance:none;border:0;margin:0;font:inherit;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:80px;padding:6px 8px;border-radius:18px;',
    'color:var(--st-text);background:var(--st-hover);box-shadow:inset 0 0 0 1.5px var(--st-edge);transition:transform .15s,filter .2s}',
    '.st-pc-chip:hover{filter:brightness(1.08)}',
    '.st-pc-chip:active{transform:scale(.96)}',
    '.st-pc-chip:focus{outline:none}.st-pc-chip:focus-visible{outline:2.5px solid var(--st-glow);outline-offset:3px}',
    '.st-pc-label{font-size:19px;font-weight:800;line-height:1.1;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    // Numbers stand on the line at full height, so a 1 never reads as an I.
    '.st-pc-label .st-tag{font-family:"Cormorant Garamond","Times New Roman",serif;font-style:italic;font-size:27px;font-weight:600;font-variant-numeric:lining-nums}',
    '.st-pc-sign{display:grid;place-items:center;width:24px;height:24px}',
    '.st-pc-sign svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2.8;stroke-linecap:round;stroke-linejoin:round}',
    '.st-pc-right{background:var(--th-glass-right);color:var(--th-glass-right-ink);box-shadow:none}',
    '.st-pc-wrong{background:var(--th-glass-wrong);color:var(--th-glass-wrong-ink);box-shadow:none}',
    // Not sent yet: a crossed-out signal, the words, and a way to try again.
    '.st-pc-off{display:grid;justify-items:center;gap:14px;padding:4px 0}',
    '.st-pc-off[hidden],.st-pc-grid[hidden]{display:none}',
    '.st-pc-icon{display:grid;place-items:center;width:56px;height:56px;border-radius:50%;background:var(--st-hover);color:var(--st-soft)}',
    '.st-pc-icon svg{width:28px;height:28px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}',
    '.st-pc-note{margin:0;max-width:16em;font-size:18px;font-weight:800;line-height:1.5;text-align:center}',
    '.st-pc-retry{appearance:none;border:0;margin:0;font:inherit;cursor:pointer;min-width:180px;min-height:52px;padding:0 22px;border-radius:26px;font-size:16px;font-weight:800;color:var(--th-light);',
    'background:radial-gradient(circle at 32% 26%,var(--st-btn-hi),var(--st-btn));box-shadow:0 14px 28px -12px var(--st-btn);transition:transform .15s,filter .2s}',
    '.st-pc-retry:hover{filter:brightness(1.08)}.st-pc-retry:active{transform:scale(.97)}',
    '.st-pc-retry:focus{outline:none}.st-pc-retry:focus-visible{outline:2px solid var(--st-glow);outline-offset:3px}',
    '@media (max-width:600px){.st-pc-panel{padding:16px 16px 18px;gap:14px}.st-pc-chip{min-height:72px}.st-pc-label .st-tag{font-size:25px}}'
  ].join('');

  // Words that read like a tag, such as (a), are set in the serif italic.
  function label(t) { t = String(t); return /^\(?[a-z0-9]+\)?$/i.test(t) ? '<span class="st-tag">' + StageGlass.esc(t) + '</span>' : StageGlass.esc(t); }
  function stateOf(s) { return STATE[s] ? s : 'none'; }

  function Card(host, input) {
    LessonComponents.Base.call(this);
    StageGlass.ui(host);
    if (!document.getElementById('st-pc-style')) { var s = document.createElement('style'); s.id = 'st-pc-style'; s.textContent = CSS; document.head.appendChild(s); }
    var self = this, no = input && input.no !== undefined && input.no !== null ? String(input.no) : '', title = (input && input.title) || '';
    this.st = { open: false, offline: false, items: [] };
    var root = document.createElement('div');
    root.className = 'st-pc'; root.hidden = true;
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', (no ? no + ' ' : '') + title);
    root.innerHTML = '<div class="st-pc-shade"></div><div class="st-pc-panel st-glass">' +
      '<p class="st-pc-head">' + (no ? '<span class="st-no">' + StageGlass.esc(no) + '</span>' : '') + '<span class="st-pc-title">' + StageGlass.esc(title) + '</span></p>' +
      '<div class="st-pc-grid"></div>' +
      '<div class="st-pc-off" hidden><span class="st-pc-icon">' + WIFI + '</span><p class="st-pc-note">网络断了，连上以后就交上</p>' +
      '<button type="button" class="st-pc-retry">再试一次</button></div></div>';
    host.appendChild(root);
    this.root = root; this.shade = root.querySelector('.st-pc-shade'); this.panel = root.querySelector('.st-pc-panel');
    this.grid = root.querySelector('.st-pc-grid'); this.off = root.querySelector('.st-pc-off');
    this.grid.addEventListener('click', function (e) {
      var b = e.target.closest('.st-pc-chip'); if (!b || !self.st.open) return;
      var i = Number(b.getAttribute('data-i'));
      self.open(false, true);
      self.emit({ name: 'card.pick', index: i });
    });
    root.querySelector('.st-pc-retry').addEventListener('click', function () { self.emit({ name: 'card.retry' }); });
    this.shade.addEventListener('click', function () { self.dismiss(); });
    this.key = function (e) { if (e.key === 'Escape' && self.st.open) self.dismiss(); };
    document.addEventListener('keydown', this.key);
  }
  Card.prototype = Object.create(LessonComponents.Base.prototype);

  // Closed without a pick: a tap outside the panel, or Esc.
  Card.prototype.dismiss = function () {
    if (!this.st.open) return;
    this.open(false, true);
    this.emit({ name: 'card.close' });
  };
  // The chips, or the words that the network is down; animated, the
  // chips pop in one after another.
  Card.prototype.render = function (animated) {
    var st = this.st, items = st.items;
    this.root.setAttribute('data-mode', st.offline ? 'offline' : 'parts');
    this.grid.hidden = st.offline; this.off.hidden = !st.offline;
    this.panel.style.setProperty('--st-pc-cols', String(st.offline ? LEAST : Math.max(LEAST, Math.min(MOST, items.length))));
    this.grid.innerHTML = items.map(function (it, i) {
      var s = stateOf(it.state), d = STATE[s];
      return '<button type="button" class="st-pc-chip st-pc-' + s + '" data-i="' + i + '" data-state="' + s + '" aria-label="' + StageGlass.esc(String(it.label) + '，' + d.said) + '">' +
        '<span class="st-pc-label">' + label(it.label) + '</span><span class="st-pc-sign" aria-hidden="true">' + d.sign + '</span></button>';
    }).join('');
    if (!animated || StageGlass.still() || st.offline) return;
    [].slice.call(this.grid.children).forEach(function (c, i) {
      c.animate([{ opacity: 0, transform: 'translateY(8px) scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: CHIP_MS, delay: 80 + i * CHIP_STEP_MS, easing: 'cubic-bezier(.2, 1.3, .4, 1)', fill: 'backwards' });
    });
  };
  // Opens with the shade fading in and the panel rising a little, the
  // first chip (or 再试一次) ready for the keyboard; closes the same way
  // back. With reduced motion, or not animated, both happen at once.
  Card.prototype.open = function (on, animated) {
    on = !!on;
    var root = this.root, self = this, quick = !animated || StageGlass.still(), was = !root.hidden && this.st.open;
    if (this.anims) { this.anims.forEach(function (a) { a.cancel(); }); this.anims = null; }
    this.st.open = on;
    if (on) {
      root.hidden = false;
      var first = this.root.querySelector(this.st.offline ? '.st-pc-retry' : '.st-pc-chip');
      if (first) first.focus({ preventScroll: true });
      if (!quick && !was) {
        this.anims = [
          this.shade.animate([{ opacity: 0 }, { opacity: 1 }], { duration: OPEN_MS, easing: 'ease-out' }),
          this.panel.animate([{ opacity: 0, transform: 'translateY(14px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: OPEN_MS, easing: 'cubic-bezier(.6, 0, .25, 1)' })
        ];
      }
      return;
    }
    if (quick || root.hidden) { root.hidden = true; return; }
    var a = this.panel.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(10px) scale(.96)' }], { duration: CLOSE_MS, easing: 'ease-in', fill: 'forwards' });
    var b = this.shade.animate([{ opacity: 1 }, { opacity: 0 }], { duration: CLOSE_MS, easing: 'ease-in', fill: 'forwards' });
    this.anims = [a, b];
    a.onfinish = function () {
      if (self.st.open) return;
      self.anims = null; root.hidden = true;
      a.cancel(); b.cancel();
    };
  };
  Card.prototype.call = function (name, v) {
    if (name === 'card.show') {
      v = v || {};
      this.st.offline = !!v.offline;
      if (!this.st.offline) this.st.items = (v.items || []).map(function (x) { return { label: x.label, state: stateOf(x.state) }; });
      this.render(true);
      this.open(true, true);
      return;
    }
    if (name === 'card.hide') { this.open(false, true); return; }
    throw new Error('part-card: ' + name);
  };
  Card.prototype.getState = function () { return LessonComponents.util.clone(this.st); };
  Card.prototype.setState = function (s) {
    s = s || {};
    this.st.items = s.items || [];
    this.st.offline = !!s.offline;
    this.render(false);
    this.open(!!s.open, false);
  };
  // Takes the layer away at once, for a stage that is taken down or a
  // card drawn afresh, and stops listening for Esc.
  Card.prototype.stop = function () {
    if (this.anims) { this.anims.forEach(function (a) { a.cancel(); }); this.anims = null; }
    this.root.hidden = true;
    this.st.open = false;
    document.removeEventListener('keydown', this.key);
  };

  LessonComponents.register('part-card', {
    interfaces: ['card'],
    create: function (host, input) { return new Card(host, input); }
  });
})();
