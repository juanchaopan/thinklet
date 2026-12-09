/* ============================================================
   Practice engine. Runs a practice: the same kind of files as a lecture
   (a workflow, an item, a theme) on the same stage, read, checked and
   laid out the same way, for nothing is taught. It is the lecture engine
   with a course of its own: each scene of the expanded sequence is one
   page of the practice (one part of the question, as a rule). There is
   no narrator; components are told they are in a practice (env.mode),
   so nothing sounds when touched.

   The child answers a page and hands that page in with the submit
   control (submit.press), answered or not: a page handed in without an
   answer is one the child could not do. A page handed in is locked and
   the practice moves on to the next page not yet handed in (after the
   last, back round to the first); the part switch puts a dot under a
   part once every page of it is handed in, and the child may still pick
   any part to look at it. Once every page is handed in, the practice is
   handed in: nothing asks first, as each page was handed in on purpose.
   A workflow may also place back and forward controls; the child then
   moves among the pages with them as well.

   A scene says where it is answered (`answer`): the control, by name or
   by a scene parameter, so pages of one practice may answer on different
   controls, and its answer points, either `points`, a list of { item,
   answer, marks } (the item is what the control calls that point, such
   as a box's index, else the point's place in the list), or one point
   whose accepted answers are `accept` and whose marks are `marks` (1
   unless given). The control's answers come in as answer.given { item,
   value } and go as answer.taken { item }. What each control shows is
   kept when a scene is left and put back when it comes again. A scene's
   steps set its page up as it comes on stage (such as a shared score
   focusing on the bars the page asks about): moving from the page
   before, or at once when the practice starts or starts again, as there
   is nothing on stage yet to move from. Once they are done the stage
   decides afresh whether the page fits as it is or turns as a wheel,
   and a wheel turns to the answer.

   Handed in: every point is judged against its accepted answers, the
   part switch marks each part right or wrong (a part is right when every
   point of it is), and each scene shows its marks as it comes on stage:
   answer.check right or wrong on the child's answer, answer.reveal of
   the first accepted answer where the child's is wrong or missing. The
   feedback control (feedback.play) sounds right or wrong as a part's
   marks first show, then all or some as the result card comes up
   (result.show). The score follows the workflow's `scoring` ({ by: a
   reference to the item's choice, default }): `points` adds up the marks
   of the points right, `parts` counts the parts right, `whole` is all or
   nothing. Only the last attempt is kept: its record (how much was
   answered, the score, the seconds it took) goes to onRecord, and
   result.redo clears every answer and mark and starts again. The card's
   way on (result.next) is the item after this one in the book.

   A parent (`role: 'parent'`) sees the same pages but cannot answer:
   the answer controls stay locked, and the submit control reveals every
   point's answer instead of handing anything in.

   Interfaces it runs through, besides the lecture's navigation: submit
   (submit.set { mode: submit | sent | score | reveal, ready, enabled };
   submit.press), result (result.show, result.hide; result.redo,
   .review, .next, .home), feedback (feedback.play { kind: right, wrong,
   all, some }) and, on an answer control, answer.lock, .check, .reveal.
   ============================================================ */
var PracticeEngine = (function () {
  var Base = LectureEngine, U = LessonComponents.util, arr = U.arr, isRef = Base.isRef;
  var METHODS = ['points', 'parts', 'whole'];
  // Controls whose state belongs to the practice, not to a page: they are
  // not kept per page, and moving to another page does not stop them.
  var OWN = ['leave', 'questions', 'parts', 'back', 'forward', 'restart', 'submit', 'result', 'feedback', 'title'];
  // The result card comes this long after a part's marks.
  var CARD_MS = 650;

  function marksOf(v) { return typeof v === 'number' && v > 0 ? v : 1; }
  function own(a) { return a.interfaces.some(function (i) { return OWN.indexOf(i) >= 0; }); }
  function percent(got, total) { return total ? Math.round(got / total * 100) : 0; }

  function Engine(opts) {
    this.role = opts.role === 'parent' ? 'parent' : 'child';
    this.given = {}; this.sent = {}; this.heard = {}; this.state = 'open'; this.shown = false; this.result = null;
    Base.call(this, opts);
  }
  Engine.prototype = Object.create(Base.prototype);
  Engine.prototype.constructor = Engine;
  Engine.componentsOf = Base.componentsOf;
  Engine.prototype.mode = 'practice';
  Engine.prototype.required = { submit: '提交', result: '成绩卡' };

  // The lecture's checks, and each scene's answer naming a placeholder
  // that answers (one named by a scene parameter is checked with its
  // default); the default scoring is one the engine knows.
  Engine.prototype.check = function () {
    var self = this, wf = this.wf, out = Base.prototype.check.call(this);
    Object.keys(wf.scenes || {}).forEach(function (sn) {
      var s = wf.scenes[sn], a = s.answer; if (!a) return;
      var n = a.control;
      if (isRef(n)) { var p = (s.params || {})[n.slice(1)]; if (!p) return; n = p.default; }
      if (!(wf.controls || {})[n]) { out.push('幕 ' + sn + ' 作答的占位 ' + n + ' 不是流程声明的'); return; }
      var id = self.componentOf(n), d = id && LessonComponents.get(id);
      if (d && d.interfaces.indexOf('answer') < 0) out.push('幕 ' + sn + ' 作答的组件 ' + id + ' 没有实现 answer');
    });
    var sc = wf.scoring;
    if (!sc || METHODS.indexOf(sc.default) < 0) out.push('流程要写 scoring.default，是 ' + METHODS.join('、') + ' 之一');
    return out;
  };

  /* ---------- answer points ---------- */

  // The control a page is answered on, by name, or null.
  Engine.prototype.answerAt = function (g) {
    var sc = this.plan[g], a = sc && sc.def.answer;
    return a ? this.val(a.control, sc.scope) : null;
  };
  // A page's answer points, each { key, item, accept, marks }.
  Engine.prototype.pointsOf = function (g) {
    var sc = this.plan[g], a = sc && sc.def.answer; if (!a) return [];
    var list = a.points !== undefined ? this.val(a.points, sc.scope) : undefined;
    if (Array.isArray(list)) {
      return list.map(function (p, i) {
        var item = p.item === undefined ? i : p.item;
        return { key: String(item), item: item, accept: arr(p.answer).map(String), marks: marksOf(p.marks) };
      });
    }
    var accept = this.val(a.accept, sc.scope);
    if (accept === undefined) return [];
    return [{ key: '', item: null, accept: arr(accept).map(String), marks: marksOf(this.val(a.marks, sc.scope)) }];
  };
  Engine.prototype.valueOf = function (g, p) { return (this.given[g] || {})[p.key]; };
  Engine.prototype.right = function (g, p) { var v = this.valueOf(g, p); return v !== undefined && p.accept.indexOf(String(v)) >= 0; };
  // Every point of the practice with its page.
  Engine.prototype.allPoints = function () {
    var self = this, out = [];
    this.plan.forEach(function (sc, g) { self.pointsOf(g).forEach(function (p) { out.push({ g: g, p: p }); }); });
    return out;
  };
  // A part's points, all of them across its pages.
  Engine.prototype.ofSegment = function (i) {
    var self = this;
    return this.allPoints().filter(function (x) { return self.plan[x.g].segment === i; });
  };
  // The pages of a part.
  Engine.prototype.pagesOf = function (i) {
    var out = [];
    this.plan.forEach(function (sc, g) { if (sc.segment === i) out.push(g); });
    return out;
  };
  // The next page after g not yet handed in, going round; null when
  // every page is.
  Engine.prototype.nextOpen = function (g) {
    for (var k = 1; k <= this.plan.length; k++) {
      var h = (g + k) % this.plan.length;
      if (!this.sent[h]) return h;
    }
    return null;
  };

  Engine.prototype.method = function () {
    var s = this.wf.scoring || {}, v = s.by !== undefined ? this.val(s.by) : undefined;
    return METHODS.indexOf(v) >= 0 ? v : s.default;
  };
  // The score of the attempt by the practice's method, and how much of it
  // was answered (points answered of all points).
  Engine.prototype.tally = function () {
    var self = this, all = this.allPoints(), method = this.method(), got = 0, total = 0;
    var answered = all.filter(function (x) { return self.valueOf(x.g, x.p) !== undefined; }).length;
    if (method === 'points') {
      all.forEach(function (x) { total += x.p.marks; if (self.right(x.g, x.p)) got += x.p.marks; });
    } else if (method === 'parts') {
      this.segments.forEach(function (s, i) {
        var pts = self.ofSegment(i); if (!pts.length) return;
        total++;
        if (pts.every(function (x) { return self.right(x.g, x.p); })) got++;
      });
    } else {
      total = 1;
      got = all.length && all.every(function (x) { return self.right(x.g, x.p); }) ? 1 : 0;
    }
    return { method: method, got: got, total: total, score: percent(got, total), answered: answered, count: all.length, done: percent(answered, all.length) };
  };

  /* ---------- the stage ---------- */

  // A control drawn afresh for another page crossfades into its place.
  Engine.prototype.mount = function (n, id, input) {
    var self = this, base = Base.prototype.mount;
    if (this.swapping && this.inst[n] && id) return this.crossfade(n, function () { base.call(self, n, id, input); });
    base.call(this, n, id, input);
  };
  // What a page's controls show; what belongs to the practice is left out.
  Engine.prototype.snapshot = function () {
    var self = this, s = {};
    Object.keys(this.inst).forEach(function (n) { var a = self.inst[n]; if (a && !own(a)) s[n] = a.getState(); });
    return s;
  };
  Engine.prototype.stopAll = function () {
    var self = this;
    this.waiting = null; this.resolveNext = null;
    Object.keys(this.inst).forEach(function (n) { var a = self.inst[n]; if (a && !own(a)) a.stop(); });
  };
  Engine.prototype.play = function (kind) {
    var f = this.ctl('feedback'); if (!f) return;
    this.trace('call', '反馈音：' + { right: '答对', wrong: '答错', all: '全对', some: '没全对' }[kind]);
    f.call('feedback.play', { kind: kind });
  };

  // Puts the practice's state on a page's answer control: open for the
  // child to answer until the page is handed in, else locked; once the
  // practice is handed in, its marks, sounded the first time they show;
  // once revealed, the answers.
  Engine.prototype.settle = function (g) {
    var self = this, n = this.answerAt(g), a = n && this.inst[n]; if (!a) return;
    var pts = this.pointsOf(g);
    a.call('answer.lock', this.role === 'parent' || this.state !== 'open' || !!this.sent[g]);
    if (this.state === 'handed') {
      pts.forEach(function (p) {
        var v = self.valueOf(g, p), ok = self.right(g, p);
        if (v !== undefined) a.call('answer.check', { item: p.item, value: v }, {}, ok);
        if (!ok) a.call('answer.reveal', { item: p.item, value: p.accept[0] });
      });
      if (pts.length && !this.heard[g]) {
        this.heard[g] = true;
        this.play(pts.every(function (p) { return self.right(g, p); }) ? 'right' : 'wrong');
      }
    }
    if (this.state === 'revealed') pts.forEach(function (p) { a.call('answer.reveal', { item: p.item, value: p.accept[0] }); });
  };

  /* ---------- where the child may go ---------- */

  Engine.prototype.canGo = function () { return true; };
  Engine.prototype.updateNav = function () {
    var self = this, c = this.cursor; if (!c) return;
    var g = c.g, last = this.plan.length - 1, parent = this.role === 'parent';
    var f = this.ctl('forward'), b = this.ctl('back'), ps = this.ctl('parts'), sb = this.ctl('submit');
    if (f) f.call('forward.set', { enabled: g < last, ready: false, shown: true });
    if (b) b.call('back.set', { enabled: g > 0 });
    if (ps) {
      ps.call('parts.set', { current: this.plan[g].segment, items: this.segments.map(function (s, i) {
        var pages = self.pagesOf(i), pts = self.ofSegment(i);
        var done = pages.length > 0 && pages.every(function (h) { return self.sent[h]; });
        var mark = self.state === 'handed' && pts.length ? (pts.every(function (x) { return self.right(x.g, x.p); }) ? 'right' : 'wrong') : null;
        return { label: s.label, enabled: true, done: !parent && done, mark: mark };
      }) });
    }
    if (sb) {
      var pts = this.pointsOf(g), sent = !!this.sent[g];
      var mode = parent ? 'reveal' : this.state !== 'open' ? 'score' : sent ? 'sent' : 'submit';
      sb.call('submit.set', {
        mode: mode,
        ready: mode === 'submit' && pts.length > 0 && pts.every(function (p) { return self.valueOf(g, p) !== undefined; }),
        enabled: mode !== 'sent' && !(parent && this.state === 'revealed')
      });
    }
  };
  Engine.prototype.forward = function () {
    var c = this.cursor; if (!c || c.g >= this.plan.length - 1) return;
    this.trace('nav', '下一小题');
    this.go(c.g + 1, 'next');
  };
  Engine.prototype.back = function () {
    var c = this.cursor; if (!c || c.g === 0) return;
    this.trace('nav', '上一小题');
    this.go(c.g - 1, 'back');
  };

  /* ---------- events ---------- */

  Engine.prototype.onEvent = function (n, ev) {
    var name = ev.name, c = this.cursor;
    if (name === 'submit.press') { this.press(); return; }
    if (name === 'result.redo') { this.redo(); return; }
    if (name === 'result.review') { this.trace('nav', '收起成绩卡，看每一小题'); this.card(false); return; }
    if (name === 'result.next') { var nx = this.after(); if (nx) { this.trace('nav', '下一道：' + nx.no + ' ' + nx.title); if (this.opts.onPick) this.opts.onPick(nx.id); } return; }
    if (name === 'result.home') { this.trace('nav', '回到目录'); if (this.opts.onLeave) this.opts.onLeave(); return; }
    if (c && n === this.answerAt(c.g) && (name === 'answer.given' || name === 'answer.taken')) { this.take(c.g, ev, name === 'answer.given'); return; }
    Base.prototype.onEvent.call(this, n, ev);
  };
  // An answer given or taken back on a page not yet handed in.
  Engine.prototype.take = function (g, ev, on) {
    if (this.state !== 'open' || this.role === 'parent' || this.sent[g]) return;
    var pts = this.pointsOf(g), one = pts.length === 1 && pts[0].item === null;
    var key = one ? '' : String(ev.item), p = pts.filter(function (x) { return x.key === key; })[0];
    if (!p) return;
    var given = this.given[g] = this.given[g] || {};
    if (on) given[key] = ev.value; else delete given[key];
    this.trace('act', this.segments[this.plan[g].segment].label + (one ? '' : ' 第 ' + key + ' 处') + (on ? ' 答：' + ev.value : ' 收回了答案'));
    this.updateNav();
  };

  /* ---------- handing in ---------- */

  // The submit control pressed: a parent sees the answers; once the
  // practice is handed in it brings the card back; else the page on
  // stage is handed in.
  Engine.prototype.press = function () {
    if (this.role === 'parent') {
      if (this.state === 'revealed') return;
      this.state = 'revealed';
      this.trace('act', '家长看答案');
      this.settle(this.cursor.g);
      this.updateNav();
      return;
    }
    if (this.state === 'handed') { this.trace('nav', '再看成绩'); this.card(true); return; }
    this.send(this.cursor.g);
  };
  // Hands in page g: it is locked, and the next page not yet handed in
  // comes; with none left, the practice is handed in.
  Engine.prototype.send = function (g) {
    if (this.state !== 'open' || this.sent[g]) return;
    var self = this, pts = this.pointsOf(g);
    var answered = pts.filter(function (p) { return self.valueOf(g, p) !== undefined; }).length;
    this.sent[g] = true;
    this.trace('act', '提交 ' + this.segments[this.plan[g].segment].label + '：' + (!pts.length ? '没有作答点' : answered ? '答了 ' + answered + '/' + pts.length + ' 处' : '没答，不会做'));
    var next = this.nextOpen(g);
    if (next === null) { this.settle(g); this.handIn(); return; }
    this.go(next, 'next');
  };
  // Every page handed in: the practice is judged, recorded and its card
  // comes up.
  Engine.prototype.handIn = function () {
    var self = this;
    this.state = 'handed';
    var r = this.result = this.tally();
    r.seconds = Math.max(0, Math.round((performance.now() - this.began) / 1000));
    this.trace('act', '交卷：完成 ' + r.answered + '/' + r.count + '（' + r.done + '%），得分 ' + r.got + '/' + r.total + '（' + r.score + '%），用时 ' + r.seconds + ' 秒');
    if (this.opts.onRecord) this.opts.onRecord({ done: r.done, score: r.score, seconds: r.seconds, method: r.method });
    this.settle(this.cursor.g);
    this.updateNav();
    clearTimeout(this.cardTimer);
    this.cardTimer = setTimeout(function () {
      if (self.destroyed || self.state !== 'handed') return;
      self.card(true);
      self.play(r.got === r.total ? 'all' : 'some');
    }, CARD_MS);
  };
  // Shows or takes away the result card.
  Engine.prototype.card = function (on) {
    var rc = this.ctl('result'); if (!rc) return;
    clearTimeout(this.cardTimer);
    if (on === this.shown) return;
    this.shown = on;
    if (!on) { rc.call('result.hide'); return; }
    var r = this.result, nx = this.after();
    rc.call('result.show', { got: r.got, total: r.total, score: r.score, answered: r.answered, count: r.count, done: r.done, method: r.method, next: nx ? { kind: nx.kind, no: nx.no, title: nx.title } : null });
  };
  // Every answer and mark cleared; the practice starts again at its first page.
  Engine.prototype.redo = function () {
    this.trace('nav', '重做');
    this.card(false);
    this.state = 'open'; this.result = null; this.given = {}; this.sent = {}; this.heard = {}; this.snap = {};
    this.keys = {};
    this.cursor = null;
    this.began = performance.now();
    this.go(0, 'redo');
  };
  // The item after this one in the book, or null.
  Engine.prototype.after = function () {
    var self = this, all = [].concat.apply([], arr(this.opts.book).map(function (u) { return arr(u.items); }));
    var i = -1;
    all.forEach(function (b, k) { if (b.name === self.opts.name) i = k; });
    var b = i >= 0 ? all[i + 1] : null;
    return b ? { id: b.name, kind: b.kind, no: b.no, title: b.title } : null;
  };

  /* ---------- the practice's course ---------- */

  Engine.prototype.start = function () {
    if (this.problems.length) return;
    this.began = performance.now();
    Base.prototype.start.call(this);
  };
  // Shows page g: the page left is kept as it stands, the new one comes
  // back as it was left (or fresh), with the practice's state on it. Its
  // steps run, at once where the practice starts or starts again; then
  // the stage decides afresh how the page fits, and a page that is a
  // wheel turns to the answer.
  Engine.prototype.go = function (g, how) {
    var self = this, sc = this.plan[g], prev = this.cursor;
    if (this.token) this.token.abort();
    if (prev && prev.g !== g) this.snap[prev.g] = this.snapshot();
    this.stopAll();
    if (this.shown) this.card(false);
    var token = this.token = this.newToken(how === 'start' || how === 'redo');
    this.cursor = { g: g, phase: 'run' };
    this.swapping = how !== 'start';
    this.compose(sc, false);
    this.swapping = false;
    var snap = this.snap[g];
    if (snap) Object.keys(snap).forEach(function (n) { if (self.inst[n]) self.inst[n].setState(snap[n]); });
    var n = this.answerAt(g);
    if (n) this.layout.focus(n);
    this.settle(g);
    this.updateNav();
    this.trace('scene', '幕：' + sc.def.title + ' ' + this.segments[sc.segment].label);
    this.runSteps(sc.def.steps, sc, token).then(function () {
      if (!self.cursor || self.cursor.g !== g) return;
      self.cursor.phase = 'end';
      self.layout.anew();
      if (n) self.layout.focus(n);
    }).catch(function (e) {
      if (e === Base.ABORT || self.destroyed) return;
      self.trace('error', String(e && e.stack || e));
    });
  };

  Engine.prototype.destroy = function () {
    clearTimeout(this.cardTimer);
    Base.prototype.destroy.call(this);
  };

  return Engine;
})();
