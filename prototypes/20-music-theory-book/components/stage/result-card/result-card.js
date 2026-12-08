/* ============================================================
   Result card. A practice's result on a glass card (stage-glass) that
   comes up over the page it is placed over: two rings side by side, the
   score (in the glass's violet) and how much was answered (in its pale
   tint), each drawing round to its percent as the card comes in while
   the number in it counts up; under each, what the percent is of (the
   marks got of the marks there are, the parts right of the parts, or
   the whole right or not; the answers given of the answers asked). Then
   the ways on: 重做 and 看每一小题, 下一道 across the card with the next
   item's number and title (not there when nothing comes after), and
   回到目录. Hidden, it takes no room.

   Drawn narrow (a region about as wide as a phone), 重做 and 看每一小题
   stand side by side under the rings. Drawn wide (a landscape phone's
   page), they stand one over the other beside the rings, so the card is
   lower and is scaled down less to fit.

   The card is a large panel over music: the glass is laid twice, so
   the staves under it do not show through and its words read cleanly.

   Interface: result. Commands: result.show {got, total, score,
   answered, count, done, method: points | parts | whole, next: {kind,
   no, title} | null}, result.hide. Events: result.redo, result.review,
   result.next, result.home.
   ============================================================ */
(function () {
  var R = 46, RING = 2 * Math.PI * R, COUNT_MS = 900, RING_DELAY = 180;
  var CSS = [
    '.st-rc{box-sizing:border-box;width:100%;padding:22px 22px 18px;border-radius:24px;container:st-rc / inline-size;color:var(--st-text);background:linear-gradient(var(--st-glass),var(--st-glass)),var(--st-glass);box-shadow:0 30px 70px -24px color-mix(in srgb,var(--th-dark) 70%,transparent),inset 0 0 0 1px var(--st-edge)}',
    '.st-rc[hidden]{display:none}',
    '.st-rc-in{--st-rc-ring:128px;display:grid;grid-template-columns:1fr 1fr;grid-template-areas:"head head" "score done" "redo review" "next next" "home home";gap:12px 12px}',
    '.st-rc-head{grid-area:head;margin:0 0 4px;font-size:15px;font-weight:700;letter-spacing:.08em;color:var(--st-soft);text-align:center}',
    '.st-rc-score{grid-area:score}.st-rc-done{grid-area:done}',
    '[data-ev="redo"]{grid-area:redo}[data-ev="review"]{grid-area:review}',
    '.st-rc-tile{display:grid;justify-items:center;align-content:center;gap:6px;margin-bottom:6px}',
    '.st-rc-ring{position:relative;width:var(--st-rc-ring);height:var(--st-rc-ring)}',
    '.st-rc-ring svg{width:100%;height:100%;transform:rotate(-90deg)}',
    '.st-rc-ring circle{fill:none;stroke-width:10;stroke-linecap:round}',
    '.st-rc-track{stroke:var(--st-hover)}',
    '.st-rc-arc{stroke:var(--st-glow);transition:stroke-dashoffset ' + COUNT_MS + 'ms cubic-bezier(.3,0,.2,1)}',
    '.st-rc-done .st-rc-arc{stroke:var(--st-tint)}',
    '.st-rc-num{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;line-height:1}',
    '.st-rc-pct{font-size:34px;font-weight:800;font-variant-numeric:lining-nums tabular-nums;letter-spacing:-.01em}',
    '.st-rc-pct small{font-size:.5em;font-weight:700;margin-left:1px}',
    '.st-rc-what{margin-top:6px;font-size:13px;font-weight:700;color:var(--st-soft);letter-spacing:.06em}',
    '.st-rc-of{font-size:14px;font-weight:700;color:var(--st-soft);font-variant-numeric:lining-nums tabular-nums;white-space:nowrap}',
    '.st-rc-act{appearance:none;border:0;margin:0;font:inherit;cursor:pointer;min-height:48px;padding:0 14px;border-radius:24px;font-size:16px;font-weight:800;color:var(--st-text);background:var(--st-hover);box-shadow:inset 0 0 0 1px var(--st-edge);transition:background .2s,transform .15s}',
    '.st-rc-act:hover{background:var(--st-glass-hi)}',
    '.st-rc-act:active{transform:scale(.97)}',
    '.st-rc-act:focus{outline:none}.st-rc-act:focus-visible{outline:2px solid var(--st-glow);outline-offset:2px}',
    '.st-rc-act[hidden]{display:none}',
    '.st-rc-next{grid-area:next;display:flex;align-items:center;justify-content:center;gap:10px;min-height:56px;background:radial-gradient(circle at 32% 26%,var(--st-btn-hi),var(--st-btn));color:var(--th-light);box-shadow:0 14px 28px -12px var(--st-btn)}',
    '.st-rc-next:hover{background:radial-gradient(circle at 32% 26%,var(--st-btn-hi),var(--st-btn));filter:brightness(1.08)}',
    '.st-rc-next .st-no{border-color:color-mix(in srgb,var(--th-light) 70%,transparent);color:var(--th-light)}',
    '.st-rc-next>span:first-child{flex:none;white-space:nowrap}',
    '.st-rc-next-title{min-width:0;font-weight:700;opacity:.92;max-width:14em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.st-rc-home{grid-area:home;background:transparent;box-shadow:none;color:var(--st-soft);min-height:44px}',
    '.st-rc-home:hover{background:var(--st-hover);color:var(--st-text)}',
    '@container st-rc (min-width: 400px){.st-rc-in{--st-rc-ring:112px;grid-template-columns:auto auto minmax(140px,1fr);grid-template-areas:"head head head" "score done redo" "score done review" "next next next" "home home home";align-items:center}' +
      '.st-rc-tile{margin-bottom:0}.st-rc-pct{font-size:30px}}'
  ].join('');
  var OF = {
    points: function (r) { return '得 ' + r.got + ' 分，共 ' + r.total + ' 分'; },
    parts: function (r) { return '对了 ' + r.got + ' 个小题，共 ' + r.total + ' 个'; },
    whole: function (r) { return r.got ? '整题全对' : '整题没有全对'; }
  };

  function ring(cls, what) {
    return '<div class="st-rc-tile ' + cls + '"><div class="st-rc-ring"><svg viewBox="0 0 108 108" aria-hidden="true"><circle class="st-rc-track" cx="54" cy="54" r="' + R + '"/>' +
      '<circle class="st-rc-arc" cx="54" cy="54" r="' + R + '" stroke-dasharray="' + RING.toFixed(2) + '" stroke-dashoffset="' + RING.toFixed(2) + '"/></svg>' +
      '<div class="st-rc-num"><span class="st-rc-pct">0<small>%</small></span><span class="st-rc-what">' + what + '</span></div></div><span class="st-rc-of"></span></div>';
  }

  function Card(host) {
    LessonComponents.Base.call(this);
    StageGlass.ui(host);
    if (!document.getElementById('st-rc-style')) { var s = document.createElement('style'); s.id = 'st-rc-style'; s.textContent = CSS; document.head.appendChild(s); }
    var self = this;
    this.st = { shown: false, data: null };
    this.timers = [];
    var root = document.createElement('section');
    root.className = 'st-rc st-glass'; root.hidden = true; root.setAttribute('aria-label', '成绩');
    root.innerHTML = '<div class="st-rc-in"><p class="st-rc-head">交卷了</p>' + ring('st-rc-score', '得分') + ring('st-rc-done', '完成') +
      '<button type="button" class="st-rc-act" data-ev="redo">重做</button><button type="button" class="st-rc-act" data-ev="review">看每一小题</button>' +
      '<button type="button" class="st-rc-act st-rc-next" data-ev="next"><span>下一道</span><span class="st-no"></span><span class="st-rc-next-title"></span></button>' +
      '<button type="button" class="st-rc-act st-rc-home" data-ev="home">回到目录</button></div>';
    host.appendChild(root);
    this.root = root;
    root.addEventListener('click', function (e) { var b = e.target.closest('[data-ev]'); if (b) self.emit({ name: 'result.' + b.getAttribute('data-ev') }); });
  }
  Card.prototype = Object.create(LessonComponents.Base.prototype);

  // Draws one ring at a percent; animated, it draws round from empty and
  // its number counts up with it.
  Card.prototype.fill = function (cls, pct, animated) {
    var tile = this.root.querySelector('.' + cls), arc = tile.querySelector('.st-rc-arc'), num = tile.querySelector('.st-rc-pct');
    var to = RING * (1 - Math.max(0, Math.min(100, pct)) / 100);
    var say = function (n) { num.innerHTML = Math.round(n) + '<small>%</small>'; };
    if (!animated) { arc.style.transition = 'none'; arc.setAttribute('stroke-dashoffset', to.toFixed(2)); void arc.getBoundingClientRect(); arc.style.transition = ''; say(pct); return; }
    arc.style.transition = 'none'; arc.setAttribute('stroke-dashoffset', RING.toFixed(2)); void arc.getBoundingClientRect(); arc.style.transition = '';
    say(0);
    this.timers.push(setTimeout(function () { arc.setAttribute('stroke-dashoffset', to.toFixed(2)); }, RING_DELAY));
    var t0 = performance.now() + RING_DELAY, self = this;
    (function tick() {
      var k = Math.max(0, Math.min(1, (performance.now() - t0) / COUNT_MS)), e = 1 - Math.pow(1 - k, 3);
      say(pct * e);
      if (k < 1) self.frame = requestAnimationFrame(tick);
    })();
  };
  Card.prototype.draw = function (animated) {
    var d = this.st.data, root = this.root;
    if (!this.st.shown || !d) { if (!root.hidden) StageGlass.show(root, false, animated); return; }
    root.querySelector('.st-rc-score .st-rc-of').textContent = (OF[d.method] || OF.points)(d);
    root.querySelector('.st-rc-done .st-rc-of').textContent = '答了 ' + d.answered + ' 处，共 ' + d.count + ' 处';
    var nx = root.querySelector('.st-rc-next');
    nx.hidden = !d.next;
    if (d.next) {
      nx.querySelector('.st-no').textContent = d.next.no;
      nx.querySelector('.st-rc-next-title').textContent = d.next.title + (d.next.kind === 'lecture' ? '（讲题）' : '');
      nx.setAttribute('aria-label', '下一道：' + d.next.no + ' ' + d.next.title);
    }
    var move = animated && !StageGlass.still();
    StageGlass.show(root, true, move);
    this.fill('st-rc-score', d.score, move);
    this.fill('st-rc-done', d.done, move);
  };
  Card.prototype.call = function (name, v) {
    if (name === 'result.show') { this.stop(); this.st = { shown: true, data: Object.assign({}, v) }; this.draw(true); return; }
    if (name === 'result.hide') { this.stop(); this.st.shown = false; this.draw(true); return; }
    throw new Error('result-card: ' + name);
  };
  Card.prototype.stop = function () { this.timers.forEach(clearTimeout); this.timers = []; cancelAnimationFrame(this.frame); };
  Card.prototype.getState = function () { return LessonComponents.util.clone(this.st); };
  Card.prototype.setState = function (s) { this.stop(); this.st = Object.assign({ shown: false, data: null }, s || {}); this.draw(false); };

  LessonComponents.register('result-card', {
    interfaces: ['result'],
    create: function (host) { return new Card(host); }
  });
})();
