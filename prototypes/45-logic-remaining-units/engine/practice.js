/* ============================================================
   Practice engine. Runs a practice: the same kind of files as a lecture
   (a workflow, an item, a theme) on the same stage, read, checked and
   laid out the same way, for nothing is taught. It is the lecture engine
   with a course of its own: each scene of the expanded sequence is one
   page of the practice, and each segment one part of the question (one
   page as a rule). There is no narrator; components are told they are in
   a practice (env.mode), so nothing sounds when touched.

   What is recorded. Per part, how it stands as it was last handed in:
   right (every answer point of it right), wrong (something answered,
   not all of it right) or none (handed in blank; a part never handed in
   has no entry and counts as none). The record comes in as opts.record
   ({parts: {<part>: right | wrong | none}}, null when the practice was
   never handed in) and every change goes out as {part, state} through
   the lecture engine's record line (onRecord), so a hand-in made while
   the network is down is sent again when it is back. Only the latest
   state counts: a part right before and handed in wrong or blank is no
   longer right. The child's answers are not kept, and there is no score:
   what counts is how many parts are right.

   A round. The child works through a round of parts: those the record
   does not have right when it starts, or every part when it has them
   all. The child answers a page and hands it in with the submit control
   (submit.press), answered or not: a page handed in without an answer
   is one the child could not do. A page handed in is locked; once every
   page of its part is, the part is judged and its change is recorded at
   once, but nothing shows how it went: the part switch keeps the ticks
   the record had as the round began, and a book handed in again while
   the round runs (setBook, with the progress a question menu draws)
   waits until the round's marks come. The practice moves on to the next
   page of the round not yet handed in (after the last, back round to the
   first); with none left, the round is over. The part switch puts a dot
   under each part handed in this round and a tick on each part right.
   The child may pick any part: one of the round shows its page; one
   right before opens blank, answerable like a new one, and joins the
   round. A workflow may also place back and forward controls; the child
   then moves among the pages with them as well.

   The part card (card.show {items: [{label, state}]}) shows how each
   part stands by the record. Tapping a part on it (card.pick) starts
   that part: while a round runs it joins the round; after a round's
   marks a new round begins, of that part and the parts not right (every
   part when all are right), every page of it blank. Closing the card
   (card.close) never changes anything: the stage stays exactly as it
   was behind the card.

   Opening. A practice never handed in opens on its first page. One with
   a record opens with the part card over the first page of a round,
   also when it has one part: the page of the first part not right (the
   first part when all are), blank and answerable, so closing the card
   leaves the child there. The shell may open a practice at a part
   directly (opts.part, the part's index): the card is skipped, and that
   part is on stage, joining the round.

   The round's end. Once every change of the round is recorded, the pages
   handed in this round show their marks as each comes on stage:
   answer.check right or wrong on the child's answer, answer.reveal of
   the first accepted answer where the child's is wrong or missing; the
   part switch marks each of those parts right or wrong; the part card
   comes up with each part's state, and the feedback control sounds the
   arpeggio when every part is right, the calm chord otherwise. Closed,
   the card leaves the marked pages to look at, and the submit control
   (看成绩) brings it back. While a change is still waiting for the
   network, the card says so instead (card.show {offline: true}); its
   retry (card.retry) sends again, and the marks and the card come once
   all is sent. Closed then, it does not come back by itself while the
   network stays down; the submit control brings it back.

   A scene says where it is answered (`answer`): the control, by name or
   by a scene parameter, so pages of one practice may answer on different
   controls, and its answer points, either `points`, a list of { item,
   answer } (the item is what the control calls that point, such as a
   box's index, else the point's place in the list), or one point whose
   accepted answers are `accept`. The control's answers come in as
   answer.given { item, value } and go as answer.taken { item }. What
   each control shows is kept when a scene is left and put back when it
   comes again; a page with nothing kept has its answer control drawn
   afresh. A scene's steps set its page up as it comes on stage (such as
   a shared score focusing on the bars the page asks about): moving from
   the page before, or at once when the practice starts, as there is
   nothing on stage yet to move from. Once they are done the stage
   decides afresh whether the page fits as it is or turns as a wheel,
   and a wheel turns to the answer.

   A parent (`role: 'parent'`) sees the same pages but cannot answer: no
   part card, the answer controls stay locked, the submit control reveals
   every point's answer instead of handing anything in, and nothing is
   recorded.

   Interfaces it runs through, besides the lecture's navigation and
   title: submit (submit.set { mode: submit | sent | score | reveal,
   ready, enabled }; submit.press), card (card.show, card.hide;
   card.pick, card.close, card.retry), feedback (feedback.play { kind:
   right, wrong, all, some }) and, on an answer control, answer.lock,
   .check, .reveal.
   ============================================================ */
var PracticeEngine = (function () {
  var Base = LectureEngine, U = LessonComponents.util, arr = U.arr, isRef = Base.isRef;
  // Controls whose state belongs to the practice, not to a page: they are
  // not kept per page, and moving to another page does not stop them.
  var OWN = ['leave', 'questions', 'parts', 'back', 'forward', 'restart', 'submit', 'card', 'feedback', 'title'];
  // The part card comes this long after a round's marks.
  var CARD_MS = 650;
  // How a part stands, in the words the trace uses.
  var SAID = { right: '做对了', wrong: '做错了', none: '没做' };

  function own(a) { return a.interfaces.some(function (i) { return OWN.indexOf(i) >= 0; }); }

  function Engine(opts) {
    this.given = {}; this.sent = {}; this.heard = {}; this.todo = {}; this.state = 'open'; this.shown = false; this.revealed = false;
    this.waitingBook = null; this.hush = false; this.wipe = false;
    Base.call(this, opts);
    var parts = (opts.record && opts.record.parts) || {}, self = this;
    this.record = {};
    Object.keys(parts).forEach(function (k) { if (SAID[parts[k]]) self.record[k] = parts[k]; });
    this.handed = Object.keys(this.record).length > 0;
    this.ticks = Object.assign({}, this.record);
  }
  Engine.prototype = Object.create(Base.prototype);
  Engine.prototype.constructor = Engine;
  Engine.componentsOf = Base.componentsOf;
  Engine.segmentsOf = Base.segmentsOf;
  Engine.prototype.mode = 'practice';
  Engine.prototype.required = { submit: '提交', card: '小题卡' };

  // The lecture's checks, and each scene's answer naming a placeholder
  // that answers (one named by a scene parameter is checked with its
  // default).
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
    return out;
  };

  /* ---------- answer points and parts ---------- */

  // The control a page is answered on, by name, or null.
  Engine.prototype.answerAt = function (g) {
    var sc = this.plan[g], a = sc && sc.def.answer;
    return a ? this.val(a.control, sc.scope) : null;
  };
  function normSet(list) {
    var seen = {}, out = [];
    (Array.isArray(list) ? list : []).forEach(function (x) {
      var s = String(x).trim();
      if (!s || seen[s]) return;
      seen[s] = true; out.push(s);
    });
    out.sort();
    return out;
  }
  function sameSet(a, b) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }
  function parseAccept(raw) {
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      if (Array.isArray(raw.set)) return { mode: 'set', accept: [normSet(raw.set)] };
      if (Array.isArray(raw.sets)) return { mode: 'set', accept: raw.sets.map(normSet) };
    }
    return { mode: 'scalar', accept: arr(raw).map(String) };
  }
  // A page's answer points, each { key, item, mode, accept }.
  Engine.prototype.pointsOf = function (g) {
    var sc = this.plan[g], a = sc && sc.def.answer; if (!a) return [];
    var list = a.points !== undefined ? this.val(a.points, sc.scope) : undefined;
    if (Array.isArray(list)) {
      return list.map(function (p, i) {
        var item = p.item === undefined ? i : p.item;
        var parsed = parseAccept(p.answer);
        return { key: String(item), item: item, mode: parsed.mode, accept: parsed.accept };
      });
    }
    var accept = this.val(a.accept, sc.scope);
    if (accept === undefined) return [];
    var parsed = parseAccept(accept);
    return [{ key: '', item: null, mode: parsed.mode, accept: parsed.accept }];
  };
  Engine.prototype.valueOf = function (g, p) { return (this.given[g] || {})[p.key]; };
  Engine.prototype.isGiven = function (v) {
    if (v === undefined || v === null || v === '') return false;
    if (Array.isArray(v)) return normSet(v).length > 0;
    return true;
  };
  Engine.prototype.right = function (g, p) {
    var v = this.valueOf(g, p);
    if (!this.isGiven(v)) return false;
    if (p.mode === 'set') {
      var got = normSet(Array.isArray(v) ? v : [v]);
      return p.accept.some(function (one) { return sameSet(got, one); });
    }
    return !Array.isArray(v) && p.accept.indexOf(String(v)) >= 0;
  };
  // The pages of a part.
  Engine.prototype.pagesOf = function (i) {
    var out = [];
    this.plan.forEach(function (sc, g) { if (sc.segment === i) out.push(g); });
    return out;
  };
  // Whether a part has anything to answer.
  Engine.prototype.asks = function (i) { var self = this; return this.pagesOf(i).some(function (g) { return self.pointsOf(g).length > 0; }); };
  // How a part stands as it is answered now: right when every point of
  // it is, else wrong when anything is answered, else none.
  Engine.prototype.partState = function (i) {
    var self = this, answered = false, all = true;
    this.pagesOf(i).forEach(function (g) {
      self.pointsOf(g).forEach(function (p) {
        if (self.isGiven(self.valueOf(g, p))) answered = true;
        if (!self.right(g, p)) all = false;
      });
    });
    return all ? 'right' : answered ? 'wrong' : 'none';
  };
  // Whether every page of a part is handed in this round.
  Engine.prototype.partSent = function (i) {
    var self = this, pages = this.pagesOf(i);
    return pages.length > 0 && pages.every(function (g) { return self.sent[g]; });
  };
  // Parts right by the record, of all the parts.
  Engine.prototype.tally = function () {
    var self = this;
    return { got: this.segments.filter(function (s, i) { return self.record[i] === 'right'; }).length, total: this.segments.length };
  };
  // Every part with its state by the record, as the part card draws it.
  Engine.prototype.items = function () {
    var self = this;
    return this.segments.map(function (s, i) { return { label: s.label, state: self.record[i] || 'none' }; });
  };
  // The next page after g in the round and not yet handed in, going
  // round; null when there is none.
  Engine.prototype.nextOpen = function (g) {
    for (var k = 1; k <= this.plan.length; k++) {
      var h = (g + k) % this.plan.length;
      if (this.todo[this.plan[h].segment] && !this.sent[h]) return h;
    }
    return null;
  };
  // The first page of the round.
  Engine.prototype.firstPage = function () {
    for (var g = 0; g < this.plan.length; g++) if (this.todo[this.plan[g].segment]) return g;
    return 0;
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
  // The book with the child's progress: while a round runs it waits, as
  // it would tell how the round goes; it is shown once the marks are.
  Engine.prototype.setBook = function (book) {
    if (this.role === 'child' && this.state !== 'handed') { this.waitingBook = book; this.opts.book = book; return; }
    this.waitingBook = null;
    Base.prototype.setBook.call(this, book);
  };

  // Puts the practice's state on a page's answer control: open for the
  // child to answer while the round runs and the page is not handed in,
  // else locked; once the round is over, the marks of a page handed in
  // in it, sounded the first time they show; for a parent who asked, the
  // answers.
  Engine.prototype.settle = function (g) {
    var self = this, n = this.answerAt(g), a = n && this.inst[n]; if (!a) return;
    var pts = this.pointsOf(g);
    a.call('answer.lock', this.role === 'parent' || this.state !== 'open' || !!this.sent[g]);
    if (this.state === 'handed' && this.sent[g]) {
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
    if (this.revealed) pts.forEach(function (p) { a.call('answer.reveal', { item: p.item, value: p.accept[0] }); });
  };

  /* ---------- where the child may go ---------- */

  Engine.prototype.canGo = function () { return true; };
  Engine.prototype.updateNav = function () {
    var self = this, c = this.cursor; if (!c) return;
    var g = c.g, last = this.plan.length - 1, child = this.role === 'child';
    var f = this.ctl('forward'), b = this.ctl('back'), ps = this.ctl('parts'), sb = this.ctl('submit');
    if (f) f.call('forward.set', { enabled: g < last, ready: false, shown: true });
    if (b) b.call('back.set', { enabled: g > 0 });
    if (ps) {
      ps.call('parts.set', { current: this.plan[g].segment, items: this.segments.map(function (s, i) {
        var sent = self.partSent(i), st = self.state === 'handed' && sent && self.asks(i) ? self.partState(i) : null;
        return { label: s.label, enabled: true, done: child && sent, tick: child && self.ticks[i] === 'right', mark: st === 'right' || st === 'wrong' ? st : null };
      }) });
    }
    if (sb) {
      var pts = this.pointsOf(g);
      var mode = !child ? 'reveal' : this.state !== 'open' ? 'score' : this.sent[g] ? 'sent' : 'submit';
      sb.call('submit.set', {
        mode: mode,
        ready: mode === 'submit' && pts.length > 0 && pts.every(function (p) { return self.isGiven(self.valueOf(g, p)); }),
        enabled: mode === 'score' ? this.state === 'handed' || this.offline : mode !== 'sent' && !(!child && this.revealed)
      });
    }
  };
  Engine.prototype.forward = function () {
    var c = this.cursor; if (!c || c.g >= this.plan.length - 1) return;
    this.trace('nav', '下一小题');
    this.enter(this.plan[c.g + 1].segment);
    this.go(c.g + 1, 'next');
  };
  Engine.prototype.back = function () {
    var c = this.cursor; if (!c || c.g === 0) return;
    this.trace('nav', '上一小题');
    this.enter(this.plan[c.g - 1].segment);
    this.go(c.g - 1, 'back');
  };
  // Any part may be picked on the part switch; one right before joins
  // the round.
  Engine.prototype.jumpSegment = function (i) {
    var c = this.cursor, t = this.firstOfSegment(i); if (!c || t < 0) return;
    this.trace('nav', '换到：' + this.segments[i].label);
    this.enter(i);
    this.go(t, 'jump');
  };
  // A part the child goes to while the round runs joins it.
  Engine.prototype.enter = function (i) {
    if (this.role !== 'child' || this.state !== 'open' || i < 0 || this.todo[i]) return;
    this.todo[i] = true;
    this.trace('nav', '再做一遍 ' + this.segments[i].label + '，这一轮要交它');
  };

  /* ---------- events ---------- */

  Engine.prototype.onEvent = function (n, ev) {
    var name = ev.name, c = this.cursor;
    if (name === 'submit.press') { this.press(); return; }
    if (name === 'card.pick') { this.shown = false; this.restart(ev.index); return; }
    if (name === 'card.close') { this.shown = false; this.closed(); return; }
    if (name === 'card.retry') { this.resend(); return; }
    if (c && n === this.answerAt(c.g) && (name === 'answer.given' || name === 'answer.taken')) { this.take(c.g, ev, name === 'answer.given'); return; }
    Base.prototype.onEvent.call(this, n, ev);
  };
  // An answer given or taken back on a page of the round not yet handed in.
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

  /* ---------- rounds ---------- */

  // The parts of a new round: those the record does not have right, or
  // every part when it has them all.
  Engine.prototype.round = function () {
    var self = this, open = this.segments.map(function (s, i) { return i; }).filter(function (i) { return self.record[i] !== 'right'; });
    if (!open.length) open = this.segments.map(function (s, i) { return i; });
    this.todo = {};
    open.forEach(function (i) { self.todo[i] = true; });
    this.sent = {}; this.state = 'open';
    this.trace('act', '这一轮要做：' + open.map(function (i) { return self.segments[i].label; }).join('、'));
  };
  // Opens on the first page of a round, blank and answerable: at the part
  // the shell asked for, else at the round's first page, with the part
  // card over it when the practice has a record.
  Engine.prototype.begin = function () {
    var at = this.opts.part, start = typeof at === 'number' && at >= 0 && at < this.segments.length ? at : null;
    this.began = performance.now();
    if (this.role !== 'child') { this.go(start === null ? 0 : this.firstOfSegment(start), 'start'); return; }
    this.round();
    if (start !== null) {
      this.trace('nav', '直接打开 ' + this.segments[start].label);
      this.enter(start);
      this.go(this.firstOfSegment(start), 'start');
      return;
    }
    this.go(this.firstPage(), 'start');
    if (!this.handed) return;
    this.trace('nav', '做过的练习：先看小题卡，后面是 ' + this.segments[this.plan[this.cursor.g].segment].label);
    this.card('parts');
  };
  // A part tapped on the part card. While a round runs it joins it;
  // after the marks a new round begins with it, every page blank.
  Engine.prototype.restart = function (i) {
    if (this.role !== 'child' || !(i >= 0 && i < this.segments.length)) return;
    var fresh = this.state === 'handed';
    this.trace('nav', '在小题卡上点了 ' + this.segments[i].label);
    if (fresh) {
      this.round();
      this.given = {}; this.heard = {}; this.snap = {}; this.hush = false;
      this.began = performance.now();
    }
    this.enter(i);
    this.wipe = fresh;
    this.go(this.firstOfSegment(i), 'jump');
    this.wipe = false;
  };
  // The card closed without a pick: nothing changes, the stage stays as
  // it was behind it. A card saying the network is down then stays away
  // until the submit control asks for it.
  Engine.prototype.closed = function () {
    if (this.state === 'waiting') this.hush = true;
    this.trace('nav', '收起小题卡，留在 ' + this.segments[this.plan[this.cursor.g].segment].label);
  };

  /* ---------- handing in ---------- */

  // The submit control pressed: a parent sees the answers; once a round
  // is handed in it brings the card back; else the page on stage is
  // handed in.
  Engine.prototype.press = function () {
    if (this.role === 'parent') {
      if (this.revealed) return;
      this.revealed = true;
      this.trace('act', '家长看答案');
      this.settle(this.cursor.g);
      this.updateNav();
      return;
    }
    if (this.state === 'handed') { this.trace('nav', '看成绩'); this.card('parts'); return; }
    if (this.state === 'waiting') { if (this.offline) { this.hush = false; this.card('offline'); } return; }
    this.send(this.cursor.g);
  };
  // Hands in page g: it is locked; once its part is all handed in, the
  // part is judged and recorded. The next page of the round not yet
  // handed in comes; with none left, the round is over.
  Engine.prototype.send = function (g) {
    if (this.state !== 'open' || this.sent[g]) return;
    var self = this, i = this.plan[g].segment, pts = this.pointsOf(g);
    var answered = pts.filter(function (p) { return self.valueOf(g, p) !== undefined; }).length;
    this.sent[g] = true;
    this.trace('act', '提交 ' + this.segments[i].label + '：' + (!pts.length ? '没有作答点' : answered ? '答了 ' + answered + '/' + pts.length + ' 处' : '没答，不会做'));
    if (i >= 0 && this.partSent(i)) {
      var st = this.partState(i);
      this.trace('act', '判 ' + this.segments[i].label + '：' + SAID[st] + '，记下');
      this.post({ part: i, state: st });
    }
    var next = this.nextOpen(g);
    if (next === null) { this.end(); return; }
    this.go(next, 'next');
  };
  // Every page of the round handed in: the marks come once all is
  // recorded; until then the card says the network is down, if it is.
  Engine.prototype.end = function () {
    this.state = 'waiting';
    this.hush = false;
    this.trace('act', '这一轮都交了' + (this.outbox.length ? '，还有 ' + this.outbox.length + ' 个小题在路上' : ''));
    this.settle(this.cursor.g);
    this.updateNav();
    if (!this.outbox.length) { this.mark(); return; }
    if (this.offline) this.card('offline');
  };
  Engine.prototype.kept = function (change) {
    if ('part' in change && SAID[change.state]) this.record[change.part] = change.state;
    Base.prototype.kept.call(this, change);
  };
  Engine.prototype.drained = function () { if (this.state === 'waiting') this.mark(); };
  Engine.prototype.stuck = function () {
    if (this.state !== 'waiting') return;
    this.updateNav();
    if (!this.hush) this.card('offline');
  };
  // The round is over and recorded: its pages show their marks, the
  // ticks and the book's progress follow the record, and the part card
  // comes up.
  Engine.prototype.mark = function () {
    var self = this, r = this.tally();
    this.state = 'handed';
    this.ticks = Object.assign({}, this.record);
    this.trace('act', '这一轮交完了：做对 ' + r.got + ' 题，共 ' + r.total + ' 题，用时 ' + Math.max(0, Math.round((performance.now() - this.began) / 1000)) + ' 秒');
    this.settle(this.cursor.g);
    this.updateNav();
    if (this.waitingBook) this.setBook(this.waitingBook);
    clearTimeout(this.cardTimer);
    this.cardTimer = setTimeout(function () {
      if (self.destroyed || self.state !== 'handed') return;
      self.card('parts');
      self.play(r.got === r.total ? 'all' : 'some');
    }, this.shown === 'offline' ? 0 : CARD_MS);
  };
  // Shows the part card ('parts'), the card that says the network is
  // down ('offline'), or neither (false).
  Engine.prototype.card = function (kind) {
    var pc = this.ctl('card'); if (!pc) return;
    clearTimeout(this.cardTimer);
    if (kind === this.shown) return;
    this.shown = kind;
    if (!kind) { pc.call('card.hide'); return; }
    if (kind === 'offline') { this.trace('net', '小题卡的位置：网络断了，连上以后就交上'); pc.call('card.show', { offline: true }); return; }
    var items = this.items();
    this.trace('act', '小题卡：' + items.map(function (it) { return it.label + ' ' + SAID[it.state]; }).join('，'));
    pc.call('card.show', { items: items });
  };

  /* ---------- the practice's course ---------- */

  // Shows page g: the page left is kept as it stands (not when a new
  // round wipes every page), the new one comes back as it was left, or
  // with its answer control drawn afresh when nothing of it is kept; the
  // practice's state goes on it. Its steps run, at once where the
  // practice starts; then the stage decides afresh how the page fits,
  // and a page that is a wheel turns to the answer. The part card goes
  // away with the page; the card saying the network is down stays until
  // all is sent.
  Engine.prototype.go = function (g, how) {
    var self = this, sc = this.plan[g], prev = this.cursor, n = this.answerAt(g);
    if (this.token) this.token.abort();
    if (prev && prev.g !== g && !this.wipe) this.snap[prev.g] = this.snapshot();
    this.stopAll();
    if (this.shown === 'parts') this.card(false);
    var token = this.token = this.newToken(how === 'start');
    var snap = this.snap[g];
    if (!snap && n && this.inst[n]) delete this.keys[n];
    this.cursor = { g: g, phase: 'run' };
    this.swapping = how !== 'start';
    this.compose(sc, false);
    this.swapping = false;
    if (snap) Object.keys(snap).forEach(function (k) { if (self.inst[k]) self.inst[k].setState(snap[k]); });
    if (n) this.layout.focus(n);
    this.settle(g);
    this.updateNav();
    this.trace('scene', '幕：' + sc.def.title + ' ' + (sc.segment >= 0 ? this.segments[sc.segment].label : ''));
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
