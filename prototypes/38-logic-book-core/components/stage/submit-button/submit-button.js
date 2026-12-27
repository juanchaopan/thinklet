/* ============================================================
   Submit. A glass pill with a word on it (stage-glass), for the dock or
   the top row: 提交 on a part not handed in yet, 已提交 (dimmed, not
   pressable) on one handed in, 看成绩 once a round of the practice is
   handed in (the player shows the card of how each part stands again),
   看答案 for a parent. It turns violet with a breathing ring (ready)
   once every answer of the part is given. A press is the child's own
   decision, so nothing asks first; a part handed in without an answer
   is one the child could not do. The word changes with a short slide.
   Disabled, it cannot be pressed.

   Interface: submit. Commands: submit.set {mode: submit | sent | score |
   reveal, ready, enabled}. Events: submit.press.
   ============================================================ */
(function () {
  var WORDS = { submit: '提交', sent: '已提交', score: '看成绩', reveal: '看答案' };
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
    '@media (max-width:600px){.st-sb-btn{height:46px;min-width:112px;padding:0 24px;font-size:16px}}'
  ].join('');

  function Submit(host, input) {
    LessonComponents.Base.call(this);
    StageGlass.ui(host);
    if (!document.getElementById('st-sb-style')) { var s = document.createElement('style'); s.id = 'st-sb-style'; s.textContent = CSS; document.head.appendChild(s); }
    var self = this;
    this.st = { mode: 'submit', ready: false, enabled: true };
    var root = document.createElement('div');
    root.className = 'st-sb';
    root.innerHTML = '<button type="button" class="st-sb-btn st-glass"><span class="st-sb-word"></span></button>';
    host.appendChild(root);
    this.root = root; this.btn = root.querySelector('.st-sb-btn'); this.word = root.querySelector('.st-sb-word');
    this.btn.addEventListener('click', function () { if (!self.btn.disabled) self.emit({ name: 'submit.press' }); });
    this.apply(false);
  }
  Submit.prototype = Object.create(LessonComponents.Base.prototype);
  Submit.prototype.apply = function (animated) {
    var w = WORDS[this.st.mode] || WORDS.submit, word = this.word;
    if (word.textContent !== w) {
      if (animated && word.textContent && !StageGlass.still()) {
        word.classList.add('st-sb-swap');
        clearTimeout(this.swap);
        this.swap = setTimeout(function () { word.textContent = w; word.classList.remove('st-sb-swap'); }, 200);
      } else { clearTimeout(this.swap); word.classList.remove('st-sb-swap'); word.textContent = w; }
    }
    this.btn.setAttribute('aria-label', w);
    this.btn.disabled = !this.st.enabled;
    this.btn.classList.toggle('st-ready', this.st.enabled && this.st.ready);
  };
  Submit.prototype.call = function (name, v) {
    if (name !== 'submit.set') throw new Error('submit-button: ' + name);
    var st = this.st;
    if (v && v.mode !== undefined) st.mode = WORDS[v.mode] ? v.mode : 'submit';
    if (v && v.ready !== undefined) st.ready = !!v.ready;
    if (v && v.enabled !== undefined) st.enabled = !!v.enabled;
    this.apply(true);
  };
  Submit.prototype.getState = function () { return Object.assign({}, this.st); };
  Submit.prototype.setState = function (s) { Object.assign(this.st, s || {}); this.apply(false); };

  LessonComponents.register('submit-button', {
    interfaces: ['submit'],
    create: function (host, input) { return new Submit(host, input); }
  });
})();
