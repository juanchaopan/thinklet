/* ============================================================
   Orchestra map component. A stage plan seen from above: rows of seats
   on shallow arcs round a podium, the front row nearest it. A row has a
   name at its left end and holds one or more groups of seats, with a
   small gap between groups and a group's name over its middle; each
   seat carries a name. Seats stand empty, a dashed outline with the
   name faint, until they are taken: the name flies in from a place on
   screen (or drops in) and settles in its seat, and the seat's row
   lights with its name. An arrow can run along a row from one seat to
   another, a word at each end. It knows nothing of instruments: rows,
   groups, seats and every word come from its inputs.

   Inputs: rows [{ id, name, groups: [{ name, seats: [{ id, name }] }] }],
   the front row first; words { from, to, podium }: the words at the
   two ends of an arrow and under the podium.
   Commands: take(ids, froms, lift, instant) seats those names, each
   flying from its rect in `froms` (screen pixels) when one is given,
   and returns how long that takes; order({ from, to } | null, instant)
   draws the arrow or takes it away; empty(instant) empties every seat
   and puts out every mark; highlight([id]); spotlight([id]);
   label({ id: text }) pins a word on those seats; rect(id) a seat's
   rect on screen; set(state); state(); fitView(view); stop().
   Events (via onEvent): seatTap { id }.
   Colours are the theme constants (--th-*) set on the stage or page.

   Size: the plan keeps its shape; every place in it is a share of its
   width and every length a number of units, a thousandth of the width
   (container units), so it follows its width without being drawn
   again. fit(view) narrows it until its height fits the view. The
   podium stands in the bowl the front row makes, where the conductor
   stands, so the plan has no empty floor under the rows.

   The camera: drawn narrower on screen than its names can be read at,
   the plan closes in, like a camera, on what it is showing (the lit
   seats, else the taken ones, else those in the spotlight, with the
   seats an arrow ends on and the names of their rows), as far as is
   needed to read them and as that much still fits; with nothing to show
   it stands back and shows the whole plan. It moves only once the names
   in flight have landed, so a flight lands where it was aimed.
   ============================================================ */
function Orchestra(host, options) {
  this.host = host;
  this.o = Object.assign({ rows: [], words: {}, onEvent: function () {} }, options);
  this.words = Object.assign({ from: 'high', to: 'low', podium: 'conductor' }, this.o.words);
  this.taken = [];
  this.lit = [];
  this.spot = [];
  this.labels = {};
  this.arrow = null;
  this.timers = [];
  this.flights = [];
  this.busy = false;
  this.k = 1;
  this.view = null;
  this.layout();
  this.build();
}
Orchestra.W = 1000;          // the plan's width in units
Orchestra.INNER = 300;       // the front row's half width along its arc, in units
Orchestra.OUTER = 590;       // the back row's
Orchestra.FLAT = .5;         // an arc's height as a share of its width
Orchestra.EDGE = 452;        // how far from the middle a row's ends may reach
Orchestra.MAX_TURN = 72;     // the most a row turns from the middle, in degrees
Orchestra.TOP = 62;          // room above the back row, for group names
Orchestra.PODIUM = 54;       // how far above the arcs' centre the podium stands
Orchestra.FOOT = 14;         // room under the arcs' centre, for the podium's name
Orchestra.LABEL = 1.35;      // the room a row's name takes, in seats
Orchestra.GAP = .55;         // the room between two groups, in seats
Orchestra.SAMPLES = 240;
Orchestra.READ = 620;        // the width on screen, in pixels, at which every name reads without the camera
Orchestra.MAX_ZOOM = 2.6;    // the closest the camera comes
Orchestra.MIN_ZOOM = 1.08;   // closer than the whole plan by less than this, it stays back
Orchestra.FRAME = 34;        // room the camera leaves round what it shows, in units
Orchestra.SEAT_FONT = 19;    // a seat name's size in units, as orchestra.css draws it
Orchestra.ROW_FONT = 17;     // a row name's
Orchestra.FLY_MS = 760;
Orchestra.DROP_MS = 520;
Orchestra.STAGGER_MS = 160;
Orchestra.ARROW_MS = 820;
Orchestra.BLEED = 4;         // how far past the plan an arrow's window reaches, in % of the width

Orchestra.esc = function (t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
Orchestra.still = function () { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; };

Orchestra.prototype.emit = function (type, data) { this.o.onEvent(Object.assign({ type: type }, data || {})); };

// Works out every row's arc and every seat's place on it. A row is an
// arc of an ellipse round the podium; its slots (its name, its seats,
// the gaps between groups) share the arc by length, so seats stand
// evenly whatever the curve.
Orchestra.prototype.layout = function () {
  var O = Orchestra, rows = this.o.rows || [], n = rows.length, self = this;
  var outerY = O.OUTER * O.FLAT;
  this.cx = O.W / 2;
  this.cy = O.TOP + outerY;
  this.H = Math.round(this.cy + O.FOOT);
  this.seats = {};
  this.rows = rows.map(function (row, i) {
    var rx = n > 1 ? O.INNER + (O.OUTER - O.INNER) * i / (n - 1) : (O.INNER + O.OUTER) / 2, ry = rx * O.FLAT;
    var turn = Math.min(O.MAX_TURN * Math.PI / 180, Math.asin(Math.min(1, O.EDGE / rx)));
    var pts = [], lens = [0];
    for (var s = 0; s <= O.SAMPLES; s++) {
      var a = -turn + 2 * turn * s / O.SAMPLES;
      pts.push([self.cx + rx * Math.sin(a), self.cy - ry * Math.cos(a)]);
      if (s) lens.push(lens[s - 1] + Math.hypot(pts[s][0] - pts[s - 1][0], pts[s][1] - pts[s - 1][1]));
    }
    var total = lens[lens.length - 1];
    var groups = row.groups || [], slots = O.LABEL;
    groups.forEach(function (g, k) { slots += (g.seats || []).length + (k ? O.GAP : 0); });
    function at(w) { return self.along(pts, lens, w / slots * total); }
    var r = { id: row.id, name: row.name || '', pts: pts, lens: lens, total: total, slots: slots, label: at(O.LABEL / 2), groups: [], seats: [] };
    var w = O.LABEL;
    groups.forEach(function (g, k) {
      if (k) w += O.GAP;
      var list = [];
      (g.seats || []).forEach(function (seat) {
        var place = at(w + .5);
        var it = { id: seat.id, name: seat.name || seat.id, row: r.id, x: place.x, y: place.y, s: place.s };
        self.seats[seat.id] = it;
        list.push(it); r.seats.push(it);
        w += 1;
      });
      if (list.length && g.name) {
        var mid = at(w - list.length / 2);
        r.groups.push({ name: g.name, x: mid.x, y: mid.y });
      }
    });
    r.from = at(O.LABEL).s; r.to = total;
    return r;
  });
};
// The point a given length along a sampled arc.
Orchestra.prototype.along = function (pts, lens, d) {
  var i = 1;
  while (i < lens.length - 1 && lens[i] < d) i++;
  var f = (d - lens[i - 1]) / ((lens[i] - lens[i - 1]) || 1);
  return { x: pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, y: pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f, s: d };
};
// The part of a row's arc between two lengths, as an SVG path.
Orchestra.prototype.arc = function (row, a, b) {
  var lo = Math.min(a, b), hi = Math.max(a, b), out = [this.along(row.pts, row.lens, lo)];
  for (var i = 0; i < row.lens.length; i++) if (row.lens[i] > lo && row.lens[i] < hi) out.push({ x: row.pts[i][0], y: row.pts[i][1] });
  out.push(this.along(row.pts, row.lens, hi));
  if (a > b) out.reverse();
  return out.map(function (p, i) { return (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1); }).join(' ');
};
Orchestra.prototype.rowOf = function (id) { return this.rows.filter(function (r) { return r.id === id; })[0] || null; };
Orchestra.prototype.px = function (x) { return (x / Orchestra.W * 100).toFixed(3) + '%'; };
Orchestra.prototype.py = function (y) { return (y / this.H * 100).toFixed(3) + '%'; };

// A row's band runs its whole arc, its name sitting on the band at the
// left end, so every row is drawn alike from end to end; the dashed rule
// runs under its seats. Everything on the floor stands in one view, the
// layer the camera moves; the plot frames it.
Orchestra.prototype.build = function () {
  var self = this, O = Orchestra, podiumY = this.cy - O.PODIUM;
  this.host.innerHTML = '';
  this.root = document.createElement('div');
  this.root.className = 'tl-om';
  var svg = '<svg class="tl-om-floor" viewBox="0 0 ' + O.W + ' ' + this.H + '" aria-hidden="true">';
  this.rows.forEach(function (r) { svg += '<path class="tl-om-band" data-row="' + Orchestra.esc(r.id) + '" d="' + self.arc(r, 0, r.total) + '"/>'; });
  this.rows.forEach(function (r) { svg += '<path class="tl-om-rule" d="' + self.arc(r, r.from, r.to) + '"/>'; });
  svg += '<ellipse class="tl-om-podium" cx="' + this.cx + '" cy="' + podiumY + '" rx="34" ry="17"/></svg>';
  var html = '<div class="tl-om-plot" style="aspect-ratio:' + O.W + ' / ' + this.H + '"><div class="tl-om-view">' + svg +
    '<svg class="tl-om-arrow" viewBox="0 0 ' + O.W + ' ' + this.H + '" aria-hidden="true"><path class="tl-om-arrow-line"/><path class="tl-om-arrow-head"/></svg>';
  this.rows.forEach(function (r) {
    html += '<span class="tl-om-row-name" data-row="' + Orchestra.esc(r.id) + '" style="left:' + self.px(r.label.x) + ';top:' + self.py(r.label.y) + '">' + Orchestra.esc(r.name) + '</span>';
    r.groups.forEach(function (g) {
      html += '<span class="tl-om-group-name" data-row="' + Orchestra.esc(r.id) + '" style="left:' + self.px(g.x) + ';top:' + self.py(g.y) + '">' + Orchestra.esc(g.name) + '</span>';
    });
    r.seats.forEach(function (s) {
      html += '<button type="button" class="tl-om-seat" data-id="' + Orchestra.esc(s.id) + '" style="left:' + self.px(s.x) + ';top:' + self.py(s.y) + '" aria-label="' + Orchestra.esc(s.name) + '">' +
        '<span class="tl-om-seat-name">' + Orchestra.esc(s.name) + '</span><span class="tl-om-end"></span><span class="tl-om-pin"></span></button>';
    });
  });
  html += '<span class="tl-om-podium-name" style="left:50%;top:' + self.py(podiumY + 34) + '">' + Orchestra.esc(this.words.podium) + '</span></div></div>';
  this.root.innerHTML = html;
  this.host.appendChild(this.root);
  this.plot = this.root.querySelector('.tl-om-plot');
  this.viewEl = this.root.querySelector('.tl-om-view');
  this.arrowEl = this.root.querySelector('.tl-om-arrow');
  this.seatEls = {};
  [].forEach.call(this.root.querySelectorAll('.tl-om-seat'), function (b) { self.seatEls[b.dataset.id] = b; });
  this.root.addEventListener('click', function (e) {
    var b = e.target.closest('.tl-om-seat'); if (!b || !self.root.contains(b)) return;
    self.emit('seatTap', { id: b.dataset.id });
  });
  this.paint(true);
};

// Shows what the state says, without motion when `instant`.
Orchestra.prototype.paint = function (instant) {
  var self = this;
  if (instant) this.root.classList.add('tl-om-still');
  var rowsTaken = {};
  this.taken.forEach(function (id) { var s = self.seats[id]; if (s) rowsTaken[s.row] = true; });
  var ends = {};
  if (this.arrow) { ends[this.arrow.from] = this.words.from; ends[this.arrow.to] = this.words.to; }
  Object.keys(this.seatEls).forEach(function (id) {
    var b = self.seatEls[id];
    b.classList.toggle('tl-om-taken', self.taken.indexOf(id) >= 0);
    b.classList.toggle('tl-lit', self.lit.indexOf(id) >= 0);
    b.classList.toggle('tl-dim', self.spot.length > 0 && self.spot.indexOf(id) < 0);
    var pin = b.querySelector('.tl-om-pin'), word = self.labels[id] || '';
    pin.textContent = word; b.classList.toggle('tl-om-pinned', !!word);
    var end = b.querySelector('.tl-om-end'), e = ends[id] || '';
    end.textContent = e; b.classList.toggle('tl-om-ended', !!e);
  });
  [].forEach.call(this.root.querySelectorAll('[data-row]'), function (el) {
    el.classList.toggle('tl-om-named', !!rowsTaken[el.dataset.row]);
    el.classList.toggle('tl-dim', self.spot.length > 0 && !self.spot.some(function (id) { return self.seats[id] && self.seats[id].row === el.dataset.row; }));
  });
  this.drawArrow();
  if (!this.busy) this.frame();
  if (instant) { void this.root.offsetWidth; this.root.classList.remove('tl-om-still'); }
};

// The box, in units, round what the camera shows, or null for nothing.
Orchestra.prototype.subject = function () {
  var O = Orchestra, self = this;
  var ids = this.lit.length ? this.lit : this.taken.length ? this.taken : this.spot;
  ids = ids.slice();
  if (this.arrow) ids.push(this.arrow.from, this.arrow.to);
  ids = this.known(ids);
  if (!ids.length) return null;
  var box = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity }, rows = {};
  function add(x, y, hw, up, down) { box.l = Math.min(box.l, x - hw); box.r = Math.max(box.r, x + hw); box.t = Math.min(box.t, y - up); box.b = Math.max(box.b, y + down); }
  ids.forEach(function (id) {
    var s = self.seats[id], hw = (s.name.length * O.SEAT_FONT + 26) / 2, marked = self.labels[id] || (self.arrow && (id === self.arrow.from || id === self.arrow.to));
    add(s.x, s.y, hw, marked ? 58 : 22, 22);
    rows[s.row] = true;
  });
  this.rows.forEach(function (r) { if (rows[r.id]) add(r.label.x, r.label.y, (r.name.length * O.ROW_FONT) / 2 + 4, 12, 12); });
  return box;
};

// Moves the camera to what the plan is showing: as close as reading its
// names needs and as that much still fits, else back to the whole plan.
Orchestra.prototype.frame = function () {
  var O = Orchestra, W = O.W, H = this.H, box = this.subject();
  var width = this.root.getBoundingClientRect().width, k = 1;
  if (box && width > 0) {
    var bw = box.r - box.l + 2 * O.FRAME, bh = box.b - box.t + 2 * O.FRAME;
    k = Math.min(O.READ / width, O.MAX_ZOOM, W / bw, H / bh);
    if (k < O.MIN_ZOOM) k = 1;
  }
  var left = 0, top = 0;
  if (k > 1) {
    var vw = W / k, vh = H / k;
    left = Math.max(0, Math.min(W - vw, (box.l + box.r) / 2 - vw / 2));
    top = Math.max(0, Math.min(H - vh, (box.t + box.b) / 2 - vh / 2));
  }
  this.k = k;
  this.viewEl.style.transform = k > 1 ? 'translate(' + (-left * k / W * 100).toFixed(3) + '%, ' + (-top * k / H * 100).toFixed(3) + '%) scale(' + k.toFixed(4) + ')' : '';
  this.root.classList.toggle('tl-om-close', k > 1);
};

// The arrow along a row from one seat to the other, a little past the
// last one; it is uncovered from its start toward its end.
Orchestra.prototype.drawArrow = function () {
  var O = Orchestra, a = this.arrow && this.seats[this.arrow.from], b = this.arrow && this.seats[this.arrow.to];
  var line = this.arrowEl.querySelector('.tl-om-arrow-line'), head = this.arrowEl.querySelector('.tl-om-arrow-head');
  var row = a && b && a.row === b.row ? this.rowOf(a.row) : null;
  if (!row) { this.arrowEl.classList.remove('tl-om-shown'); return; }
  var dir = b.s >= a.s ? 1 : -1, start = a.s - dir * 30, end = Math.max(row.from, Math.min(row.to, b.s + dir * 44));
  line.setAttribute('d', this.arc(row, start, end));
  var tip = this.along(row.pts, row.lens, end), back = this.along(row.pts, row.lens, end - dir * 16);
  var ang = Math.atan2(tip.y - back.y, tip.x - back.x), L = 17, Wd = 10;
  function pt(dx, dy) { return (tip.x + dx * Math.cos(ang) - dy * Math.sin(ang)).toFixed(1) + ' ' + (tip.y + dx * Math.sin(ang) + dy * Math.cos(ang)).toFixed(1); }
  head.setAttribute('d', 'M' + pt(-L, -Wd) + ' L' + pt(0, 0) + ' L' + pt(-L, Wd));
  var x0 = this.along(row.pts, row.lens, start).x / O.W * 100, bl = O.BLEED;
  var hidden = dir > 0 ? 'inset(-' + bl + '% calc(' + (100 - x0 + bl).toFixed(2) + '%) -' + bl + '% -' + bl + '%)' : 'inset(-' + bl + '% -' + bl + '% -' + bl + '% calc(' + (x0 + bl).toFixed(2) + '%))';
  this.arrowEl.style.setProperty('--tl-om-hidden', hidden);
  this.arrowEl.classList.add('tl-om-shown');
};

Orchestra.prototype.later = function (ms, f) { var self = this, id = setTimeout(function () { self.timers = self.timers.filter(function (t) { return t !== id; }); f(); }, ms); this.timers.push(id); };

// Seats the names one after another: each flies from its rect on screen
// when one is given, else drops into its seat; a seat counts as taken
// (and its row lights) as the name lands. The camera holds still until
// the last has landed.
Orchestra.prototype.take = function (ids, froms, lift, instant) {
  var self = this, O = Orchestra, list = [].concat(ids || []).filter(function (id) { return self.seats[id]; });
  froms = [].concat(froms || []);
  var fresh = list.filter(function (id) { return self.taken.indexOf(id) < 0; });
  if (instant || O.still() || !fresh.length) {
    fresh.forEach(function (id) { self.taken.push(id); });
    this.paint(true);
    return 0;
  }
  this.busy = true;
  var last = 0;
  fresh.forEach(function (id, k) {
    var from = froms[list.indexOf(id)] || (froms.length === 1 ? froms[0] : null), at = k * O.STAGGER_MS;
    var ms = from ? O.FLY_MS : O.DROP_MS;
    self.later(at, function () { if (from) self.fly(id, from, lift); else self.drop(id); });
    self.later(at + ms, function () {
      if (self.taken.indexOf(id) < 0) self.taken.push(id);
      self.paint();
      var b = self.seatEls[id];
      b.classList.remove('tl-om-landing'); void b.offsetWidth; b.classList.add('tl-om-landing');
    });
    last = Math.max(last, at + ms);
  });
  this.later(last + 120, function () { self.busy = false; self.frame(); });
  return last + 260;
};
// A copy of the seat's name, lifted over every other control when the
// stage offers a flight layer, travels on a shallow bow from the middle
// of `from` to the seat, ending as large as the camera shows the seat.
// Places are in the map's own pixels, so a scaled stage does not throw
// the flight off.
Orchestra.prototype.fly = function (id, from, lift) {
  var O = Orchestra, seat = this.seatEls[id], root = this.root, zoom = this.k;
  var rr = root.getBoundingClientRect(), k = rr.width / (root.offsetWidth || 1) || 1, sr = seat.getBoundingClientRect();
  var air = document.createElement('div');
  air.className = 'tl-om-air';
  air.setAttribute('aria-hidden', 'true');
  var flyer = seat.cloneNode(true);
  flyer.className = 'tl-om-seat tl-om-taken tl-om-flyer';
  flyer.removeAttribute('data-id'); flyer.removeAttribute('style');
  air.appendChild(flyer);
  var up = lift ? lift(air, root) : null;
  if (!up) root.appendChild(air);
  var fw = flyer.offsetWidth, fh = flyer.offsetHeight;
  var sx = (from.left + from.width / 2 - rr.left) / k, sy = (from.top + from.height / 2 - rr.top) / k;
  var ex = (sr.left + sr.width / 2 - rr.left) / k, ey = (sr.top + sr.height / 2 - rr.top) / k;
  var dist = Math.hypot(ex - sx, ey - sy), bow = Math.min(90, dist * .22);
  var mx = (sx + ex) / 2, my = (sy + ey) / 2 - bow;
  function at(x, y, s) { return 'translate(' + (x - fw / 2).toFixed(1) + 'px,' + (y - fh / 2).toFixed(1) + 'px) scale(' + s + ')'; }
  var anim = flyer.animate([
    { transform: at(sx, sy, 1.18 * zoom), opacity: 0 },
    { transform: at(sx, sy - 8, 1.22 * zoom), opacity: 1, offset: .14 },
    { transform: at(mx, my, 1.12 * zoom), opacity: 1, offset: .55 },
    { transform: at(ex, ey, zoom), opacity: 1 }
  ], { duration: O.FLY_MS, easing: 'cubic-bezier(.45, 0, .3, 1)', fill: 'forwards' });
  var flight = { anim: anim, drop: function () { if (up) up.drop(); else air.remove(); } };
  this.flights.push(flight);
  var self = this;
  anim.onfinish = function () { flight.drop(); self.flights = self.flights.filter(function (f) { return f !== flight; }); };
};
Orchestra.prototype.drop = function (id) {
  var b = this.seatEls[id];
  b.classList.remove('tl-om-dropping'); void b.offsetWidth; b.classList.add('tl-om-dropping');
};

// Draws the arrow from one seat to another along their row, or takes it
// away.
Orchestra.prototype.order = function (spec, instant) {
  var ok = spec && this.seats[spec.from] && this.seats[spec.to];
  this.arrow = ok ? { from: spec.from, to: spec.to } : null;
  var quick = instant || Orchestra.still();
  if (this.arrow && !quick) {
    this.root.classList.add('tl-om-still');
    this.arrowEl.classList.remove('tl-om-shown');
    void this.root.offsetWidth;
    this.root.classList.remove('tl-om-still');
  }
  this.paint(quick);
  return this.arrow && !quick ? Orchestra.ARROW_MS : 0;
};

// Every seat empty again, no arrow, no light and no word; the seats fade
// back and the camera stands back unless `instant`.
Orchestra.prototype.empty = function (instant) {
  this.stop();
  this.taken = []; this.lit = []; this.spot = []; this.labels = {}; this.arrow = null;
  this.paint(instant || Orchestra.still());
};

Orchestra.prototype.known = function (list) { var self = this; return [].concat(list || []).filter(function (id) { return self.seats[id]; }); };
Orchestra.prototype.highlight = function (list) { this.lit = this.known(list); this.paint(); };
Orchestra.prototype.spotlight = function (list) { this.spot = this.known(list); this.paint(); };
Orchestra.prototype.label = function (map) { var self = this; this.labels = {}; Object.keys(map || {}).forEach(function (id) { if (self.seats[id]) self.labels[id] = String(map[id]); }); this.paint(); };
Orchestra.prototype.rect = function (id) {
  var b = this.seatEls[id]; if (!b) return null;
  var r = b.getBoundingClientRect();
  return r.width ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
};

Orchestra.prototype.stop = function () {
  this.timers.forEach(clearTimeout); this.timers = [];
  this.flights.forEach(function (f) { f.anim.cancel(); f.drop(); }); this.flights = [];
  this.busy = false;
};
Orchestra.prototype.set = function (s) {
  s = s || {};
  this.stop();
  this.taken = this.known(s.taken);
  this.lit = this.known(s.lit);
  this.spot = this.known(s.spot);
  this.labels = {};
  var self = this;
  Object.keys(s.labels || {}).forEach(function (id) { if (self.seats[id]) self.labels[id] = String(s.labels[id]); });
  this.arrow = s.order && this.seats[s.order.from] && this.seats[s.order.to] ? { from: s.order.from, to: s.order.to } : null;
  this.paint(true);
};
Orchestra.prototype.state = function () {
  return { taken: this.taken.slice(), lit: this.lit.slice(), spot: this.spot.slice(), labels: Object.assign({}, this.labels), order: this.arrow ? Object.assign({}, this.arrow) : null };
};

// Narrows the plan until its height fits the height given, and sets the
// camera again for the size it is drawn at.
Orchestra.prototype.fitView = function (view) {
  this.view = view || null;
  var w = '';
  if (this.view && this.view.height) {
    var room = this.view.height - (this.root.offsetHeight - this.plot.offsetHeight);
    var most = room / this.H * Orchestra.W;
    if (most < this.root.clientWidth) w = Math.max(240, Math.floor(most)) + 'px';
  }
  this.root.style.maxWidth = w;
  if (!this.busy) {
    this.root.classList.add('tl-om-still');
    this.frame();
    void this.root.offsetWidth;
    this.root.classList.remove('tl-om-still');
  }
};
