/* ============================================================
   Submit. A glass pill with a word on it (stage-glass), for the dock or
   the top row: 提交 while the practice is open, 看成绩 once it is handed
   in (it brings the result card back), 看答案 for a parent. It turns
   violet with a breathing ring (ready) once every answer is given.
   Pressed while answers are still missing, it asks first, on a small
   glass panel by it: 还有 n 处没答，要交吗？ with 交卷 and 再看看; only
   交卷 sends submit.press. The panel opens over the button when the
   button stands in the lower half of the screen, and under it in the
   upper half; it is centred on the button and moved in from an edge of
   the screen it would cross, its pointer still at the button. A touch
   outside the panel or Esc puts the panel away. Disabled, it cannot be
   pressed.

   The panel is placed with the translate property, not transform: the
   glass's entrance animates transform, and would move it off its place.

   Interface: submit. Commands: submit.set {mode: submit | score |
   reveal, left, ready, enabled}. Events: submit.press.
   ============================================================ */
(function () {
  var WORDS = { submit: '提交', score: '看成绩', reveal: '看答案' };
  var EDGE = 8;
  var CSS = [
    '.st-sb{position:relative;display:inline-flex;justify-content:center}',
    '.st-sb-btn{appearance:none;border:0;margin:0;font:inherit;color:var(--st-text);cursor:pointer;position:relative;height:52px;min-width:128px;padding:0 30px;border-radius:26px;font-size:17px;font-weight:800;letter-spacing:.12em;text-indent:.12em;white-space:nowrap;',
    'transition:transform .15s,background .3s,box-shadow .3s,opacity .3s}',
    '.st-sb-btn:hover:not([disabled]){background:var(--st-glass-hi)}',
    '.st-sb-btn:active:not([disabled]){transform:scale(.96)}',
    '.st-sb-btn:focus{outline:none}.st-sb-btn:focus-visible{outline:2.5px solid var(--st-glow);outline-offset:3px}',
    '.st-sb-btn[disabled]{opacity:.38;cursor:default}',
    '.st-sb-btn.st-ready{background:radial-gradient(circle at 32% 26%,var(--st-btn-hi),var(--st-btn));color:var(--th-light);box-shadow:0 14px 28px -12px var(--st-btn),0 0 0 3px color-mix(in srgb,var(--th-light) 18%,transparent)}',
    '.st-sb-btn.st-ready::after{content:"";position:absolute;inset:-3px;border-radius:inherit;animation:st-ring 2.2s ease-out 1s infinite;pointer-events:none}',
    '.st-sb-word{display:inline-block;transition:opacity .2s,transform .3s var(--st-ease)}',
    '.st-sb-word.st-sb-swap{opacity:0;transform:translateY(6px)}',
    // The question before handing in: a glass panel over the button, or
    // under it (st-sb-down), its pointer turned to the button; --st-sb-dx
    // is how far it is moved in from an edge.
    '.st-sb-ask{--st-sb-dx:0px;position:absolute;left:50%;bottom:calc(100% + 12px);z-index:2;box-sizing:border-box;width:max-content;max-width:min(320px,calc(100vw - 32px));padding:14px 16px 14px;border-radius:18px;translate:calc(-50% + var(--st-sb-dx)) 0;transform-origin:calc(50% - var(--st-sb-dx)) 100%;display:grid;gap:12px}',
    '.st-sb-ask.st-sb-down{bottom:auto;top:calc(100% + 12px);transform-origin:calc(50% - var(--st-sb-dx)) 0}',
    '.st-sb-ask[hidden]{display:none}',
    '.st-sb-ask::after{content:"";position:absolute;left:calc(50% - var(--st-sb-dx));top:100%;margin-left:-8px;border:8px solid transparent;border-top-color:var(--st-glass)}',
    '.st-sb-ask.st-sb-down::after{top:auto;bottom:100%;border-top-color:transparent;border-bottom-color:var(--st-glass)}',
    '.st-sb-q{margin:0;font-size:16px;font-weight:700;line-height:1.45;text-align:center}',
    '.st-sb-q b{color:var(--st-tint);font-variant-numeric:lining-nums tabular-nums}',
    '.st-sb-acts{display:flex;gap:10px;justify-content:center}',
    '.st-sb-act{appearance:none;border:0;margin:0;font:inherit;cursor:pointer;min-width:96px;height:44px;padding:0 16px;border-radius:22px;font-size:15px;font-weight:800;color:var(--st-text);background:var(--st-hover);box-shadow:inset 0 0 0 1px var(--st-edge);transition:background .2s,transform .15s}',
    '.st-sb-act:hover{background:var(--st-glass-hi)}',
    '.st-sb-act:active{transform:scale(.96)}',
    '.st-sb-act.st-sb-go{background:radial-gradient(circle at 32% 26%,var(--st-btn-hi),var(--st-btn));color:var(--th-light);box-shadow:0 10px 22px -10px var(--st-btn)}',
    '.st-sb-act:focus{outline:none}.st-sb-act:focus-visible{outline:2px solid var(--st-glow);outline-offset:2px}',
    '@media (max-width:600px){.st-sb-btn{height:46px;min-width:112px;padding:0 24px;font-size:16px}}'
  ].join('');

  function Submit(host, input) {
    LessonComponents.Base.call(this);
    StageGlass.ui(host);
    if (!document.getElementById('st-sb-style')) { var s = document.createElement('style'); s.id = 'st-sb-style'; s.textContent = CSS; document.head.appendChild(s); }
    var self = this;
    this.st = { mode: 'submit', left: 0, ready: false, enabled: true };
    var root = document.createElement('div');
    root.className = 'st-sb';
    root.innerHTML = '<button type="button" class="st-sb-btn st-glass"><span class="st-sb-word"></span></button>' +
      '<div class="st-sb-ask st-glass" role="dialog" aria-modal="false" hidden><p class="st-sb-q"></p><div class="st-sb-acts">' +
      '<button type="button" class="st-sb-act" data-act="stay">再看看</button><button type="button" class="st-sb-act st-sb-go" data-act="go">交卷</button></div></div>';
    host.appendChild(root);
    this.root = root; this.btn = root.querySelector('.st-sb-btn'); this.word = root.querySelector('.st-sb-word');
    this.ask = root.querySelector('.st-sb-ask'); this.q = root.querySelector('.st-sb-q');
    this.btn.addEventListener('click', function () {
      if (self.btn.disabled) return;
      if (self.st.mode === 'submit' && self.st.left > 0) { self.asking(!self.isAsking()); return; }
      self.emit({ name: 'submit.press' });
    });
    root.querySelector('[data-act="go"]').addEventListener('click', function () { self.asking(false); self.emit({ name: 'submit.press' }); });
    root.querySelector('[data-act="stay"]').addEventListener('click', function () { self.asking(false); self.btn.focus(); });
    // The page listens for a touch outside the panel and for Esc while
    // the button is on it; once the button has left the page, the
    // listeners take themselves away at the next touch or key.
    var gone = function () {
      if (root.isConnected) return false;
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', key);
      return true;
    };
    var outside = function (ev) { if (!gone() && self.isAsking() && !root.contains(ev.target)) self.asking(false); };
    var key = function (ev) { if (!gone() && ev.key === 'Escape' && self.isAsking()) { self.asking(false); self.btn.focus(); } };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', key);
    this.apply(false);
  }
  Submit.prototype = Object.create(LessonComponents.Base.prototype);
  Submit.prototype.isAsking = function () { return !this.ask.hidden; };
  // Shows or puts away the question before handing in, on the side of
  // the button with more room and inside the screen.
  Submit.prototype.asking = function (on) {
    if (on) {
      this.q.innerHTML = '还有 <b>' + this.st.left + '</b> 处没答，要交吗？';
      this.ask.hidden = false;
      this.place();
      this.ask.hidden = true;
    }
    StageGlass.show(this.ask, on, true);
    if (on) this.root.querySelector('[data-act="go"]').focus({ preventScroll: true });
  };
  // Where the panel stands: by the button's middle, from its own width,
  // so an entrance under way does not change the measure.
  Submit.prototype.place = function () {
    var b = this.btn.getBoundingClientRect(), w = this.ask.offsetWidth, mid = b.left + b.width / 2, dx = 0;
    if (mid - w / 2 < EDGE) dx = EDGE - (mid - w / 2);
    else if (mid + w / 2 > window.innerWidth - EDGE) dx = window.innerWidth - EDGE - (mid + w / 2);
    this.ask.style.setProperty('--st-sb-dx', dx.toFixed(1) + 'px');
    this.ask.classList.toggle('st-sb-down', b.top + b.height / 2 < window.innerHeight / 2);
  };
  Submit.prototype.apply = function (animated) {
    var w = WORDS[this.st.mode] || WORDS.submit, word = this.word;
    if (word.textContent !== w) {
      if (animated && word.textContent && !StageGlass.still()) {
        word.classList.add('st-sb-swap');
        setTimeout(function () { word.textContent = w; word.classList.remove('st-sb-swap'); }, 200);
      } else word.textContent = w;
    }
    this.btn.setAttribute('aria-label', w);
    this.btn.disabled = !this.st.enabled;
    this.btn.classList.toggle('st-ready', this.st.enabled && this.st.ready);
    if (this.isAsking() && (this.st.mode !== 'submit' || !this.st.left)) this.asking(false);
    else if (this.isAsking()) this.q.innerHTML = '还有 <b>' + this.st.left + '</b> 处没答，要交吗？';
  };
  Submit.prototype.call = function (name, v) {
    if (name !== 'submit.set') throw new Error('submit-button: ' + name);
    var st = this.st;
    if (v && v.mode !== undefined) st.mode = WORDS[v.mode] ? v.mode : 'submit';
    if (v && v.left !== undefined) st.left = Math.max(0, Number(v.left) || 0);
    if (v && v.ready !== undefined) st.ready = !!v.ready;
    if (v && v.enabled !== undefined) st.enabled = !!v.enabled;
    this.apply(true);
  };
  Submit.prototype.getState = function () { return Object.assign({}, this.st); };
  Submit.prototype.setState = function (s) { Object.assign(this.st, s || {}); this.apply(false); };
  Submit.prototype.stop = function () { if (this.isAsking()) this.ask.hidden = true; };

  LessonComponents.register('submit-button', {
    interfaces: ['submit'],
    create: function (host, input) { return new Submit(host, input); }
  });
})();
