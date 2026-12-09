/* ============================================================
   Stage layout and motion. Executes a workflow's `screens` and
   `layouts`: picks the variant of a layout whose screen condition holds,
   divides the stage into its regions (columns, rows and an area map, as
   a CSS grid), puts the one control a scene places in each region into
   it, sizes and aligns it by the region's settings, and paints the
   regions in the order they are written, each one over those before it.
   Between two arrangements every control that stays glides from where it
   was to where it is; one that comes in rises or grows out of a target;
   one that leaves fades or flies into a target.

   What stands still is painted in the written order of its region; what
   moves from one region to another moves in the flight layer, over every
   region: the copy of a control that leaves, and whatever a control
   lifts there (lift) while it flies, so a conclusion flying from the
   ruler to the board passes over the score, not under it.

   A region holds one control. A region of the area map may instead be a
   container (`regions: [names]`): it lines its regions up in a row or a
   column (`flow`), each region holding one control. A scaled container
   shares out its room by what its controls are: each control is drawn
   at its own region's `width` (no wider than the container's), the
   container measures the row or column they make, and scales all of it
   by one factor to fit. Along the flow every control so takes room in
   proportion to its own length (two controls 100 and 80 tall in a
   column 90 tall get 50 and 40), and across it each keeps its shape.
   One factor also keeps controls that must line up (a ruler and what is
   compared with it) lined up. A region that holds nothing, or a control
   that hides itself, takes no room in its container, and a row or
   column of the grid sized `auto` closes when what it holds hides.

   The grid itself shares out its room the same way where its tracks say
   so. A column or row written `{ share: region }` instead of a CSS size
   takes a part of the length the other tracks leave, in proportion to
   that region's own length along it (its `width` for a column, its
   `height` for a row) while the region shows something, and none while
   it shows nothing. So a region that holds nothing yet takes no room
   and the others have all of it; when it shows something, the others
   give up its share, and every control that moves glides to its new
   place. While no shared track along an axis shows anything, each takes
   its share as if it did, so what spans them (a row across the top, the
   dock) keeps its room.

   A region's settings:
     fit       none     the control at its own size (the default)
               fill     stretched over the region
               contain  scaled as a whole to fit both the width and the
                        height, between the zoom bounds
               width    scaled to fill the width; a control taller than
                        the region at that scale is asked to fit its view
               height   scaled to fill the height, drawn as wide as the
                        region allows at that scale; a control that needs
                        more width handles it in its view
     width     the width a scaled control is drawn at (at most the
               region's; for fit height, at most what fits); on a region
               inside a container, the width its control is drawn at
               there, at most the container's; for a region a column
               shares by, its own width there
     keepWidth on a region inside a scaled container: its control is
               drawn at its own `width` even where the container is
               narrower, and the container is scaled down to show it, so
               a score keeps lines as long as that width gives them
     height    for a region a row shares by, its own height there
     zoom      [smallest, largest] scale (fit contain, width, height)
     align     where it stands across: start, center (default), end; on
               a region inside a container that is not scaled, where its
               control stands from side to side in it, which without
               align it is stretched across
     valign    where it stands up and down: start, center (default), end
     maxWidth  the region is at most this wide, centred in its cell
     over      laid over another region's cell instead of a cell of its
               own; over a list of regions, it spans from the first one's
               cell to the last one's (a card over two columns)
     regions, flow (row or column), grow (the one that takes the free
               length in a container that is not scaled), shrink (the
               one that gives up length first there when the container
               is too short for all of them, such as a bar whose labels
               slide), overflow (wheel: when its regions do not fit at
               the smallest zoom they turn as a wheel)
   A control is given its view ({width, height} in its own pixels, the
   most room it may take) and lays itself out to stay inside it; what it
   does when its content does not fit is its own. A scaled control alone
   in its region is given the room it has at the smallest zoom the region
   allows; a control at its own size alone in a region of the area map
   is given the region's room, so it can be as big as its content within
   it; while that region has no room (the control hides itself and its
   track closes), the control keeps the view it was given last, so it
   lays itself out for when it shows again. A stretched control is given
   none: its room is its size. Several controls in a container that fit
   together are given no view. Once they turn as a wheel, which shows
   them one at a time, each is given the room it has alone at the
   smallest zoom, so the wheel never has to show one smaller than that:
   a score too tall for it shows a few lines at a time, a card slides
   its rows. The container stays a wheel while it holds the same
   controls in the same room, since a control laid out for its view may
   then make them fit together, and would lose its view again. When the
   stage shows new content in those controls (anew), as another page of
   a practice does, they lose a wheel's views and lay themselves out as
   they would together, and the container decides again.

   Nothing here knows a workflow, a control or a component: controls are
   named slots the lecture engine hands over.

   new StageLayout(frame, { layouts, screens, slot(name), present(name),
     fluid(name), relayout(name), fit(name, view), itemRect(name, ref),
     trace(name, motion, hit), problem(text) })
     arrange(layout, place, how)   place: region → control; how: { animate, enter, exit }
     leave(name, motion)           one control leaves the stage now
     lift(el, origin)              puts el in the flight layer, in a box
                                   standing where origin stands, at its
                                   place and scale, so el keeps origin's
                                   own pixels; returns { align(), drop() }:
                                   align follows origin again, drop takes
                                   el away
     focus(name)                   turns a wheel to that control
     rectOf(target)                a target's rect on screen, null when it has no size
     topOf(region)                 the region of the area map it is in
     forget(name)                  a control drawn afresh is given its view again
     anew()                        new content on stage: every container
                                   decides again whether it turns as a wheel
     fit()                         sizes every region again
   StageLayout.order(variant) names a variant's regions of the area map
   in the order they are painted.
   ============================================================ */
var StageLayout = (function () {
  var MOVE_MS = 520, FADE_MS = 300, FLY_MS = 700, ENTER_DELAY = 140, STAGGER = 110, EASE = 'cubic-bezier(.6, 0, .25, 1)';
  var WINGS_W = 760, GAP = 10, FIT_GAP = 16, RELAYOUT_MS = 220;
  var SCALED = { contain: true, width: true, height: true };
  var FLEX = { start: 'flex-start', center: 'center', end: 'flex-end' };
  var CSS = [
    '.lx-stage{position:fixed;inset:0;overflow:hidden;overflow:clip;isolation:isolate;overscroll-behavior:none;font-family:"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",system-ui,sans-serif;',
    'background:radial-gradient(80% 70% at 50% 40%,var(--th-backdrop-a),var(--th-backdrop-b) 70%,var(--th-backdrop-c))}',
    '.lx-frame{position:absolute;inset:max(10px,env(safe-area-inset-top,0px)) max(10px,env(safe-area-inset-right,0px)) max(10px,env(safe-area-inset-bottom,0px)) max(10px,env(safe-area-inset-left,0px));display:grid;gap:8px 12px;padding:10px 12px 12px;box-sizing:border-box;border-radius:26px;overflow:hidden;overflow:clip;isolation:isolate;',
    'background:radial-gradient(70% 60% at 18% 8%,color-mix(in srgb,var(--th-frame-glow-a) 55%,transparent),transparent 70%),radial-gradient(60% 55% at 88% 12%,color-mix(in srgb,var(--th-frame-glow-b) 45%,transparent),transparent 70%),radial-gradient(90% 70% at 50% 110%,color-mix(in srgb,var(--th-frame-glow-c) 70%,transparent),transparent 70%),var(--th-frame);',
    'box-shadow:0 30px 80px -20px color-mix(in srgb,var(--th-dark) 70%,transparent),0 0 0 1px color-mix(in srgb,var(--th-frame-glow-c) 12%,transparent)}',
    // The vignette lies over every region, the flight layer over it.
    '.lx-frame::after{content:"";position:absolute;inset:0;pointer-events:none;box-shadow:inset 0 0 140px 20px color-mix(in srgb,var(--th-frame-shade) 14%,transparent);border-radius:inherit;z-index:1000}',
    '@media (max-width:600px){.lx-frame{inset:max(6px,env(safe-area-inset-top,0px)) max(6px,env(safe-area-inset-right,0px)) max(6px,env(safe-area-inset-bottom,0px)) max(6px,env(safe-area-inset-left,0px));gap:6px 8px;padding:8px;border-radius:20px}}',
    // A region is only a frame for what it holds: it never takes a touch
    // itself, so a region laid over another lets touches through where it
    // holds nothing. Each is its own layer, painted in the written order.
    '.lx-region{position:relative;min-width:0;min-height:0;display:flex;gap:' + GAP + 'px;align-items:center;pointer-events:none}',
    '.lx-region[data-flow="column"]{flex-direction:column}',
    '.lx-region[data-fit="fill"]{display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);align-items:stretch;justify-items:stretch}',
    '.lx-region[data-fit="fill"] > .lx-slot,.lx-region[data-fit="fill"] .lx-mover,.lx-region[data-fit="fill"] .lx-host{height:100%;min-height:0}',
    '.lx-region[data-scaled]{display:block}',
    '.lx-region[hidden]{display:none}',
    // A region inside a container: as long as its control, gone when
    // empty; scaled together, each keeps its whole length. In a container
    // that is not scaled and too short for all of them, the one that
    // shrinks gives up nearly all the length missing.
    '.lx-region.lx-part{flex:0 1 auto;flex-direction:column;justify-content:center;align-items:stretch;gap:0}',
    '.lx-region.lx-part.lx-grow{flex:1 1 auto}',
    '.lx-region.lx-part.lx-shrink{flex-shrink:1000}',
    '.lx-fit > .lx-region.lx-part{flex-shrink:0;min-height:auto}',
    '.lx-region.lx-part:empty,.lx-region.lx-part:has(> .lx-slot > .lx-mover > .lx-host > :only-child[hidden]){display:none}',
    '.lx-fit{position:absolute;left:0;top:0;display:flex;flex-direction:column;gap:' + FIT_GAP + 'px;transform-origin:0 0}',
    '.lx-fit[data-flow="row"]{flex-direction:row;align-items:center}',
    '.lx-fit[hidden]{display:none}',
    '.lx-fit.wheel-on{overflow:hidden;overflow:clip;pointer-events:auto}',
    '.lx-slot{position:relative;min-width:0;max-width:100%;flex:0 1 auto;display:flex;flex-direction:column;pointer-events:auto}',
    '.lx-region:not([data-scaled]) > .lx-slot{max-height:100%}',
    '.lx-part > .lx-slot{flex:1 1 auto}',
    '.lx-slot:has(> .lx-mover > .lx-host > :only-child[hidden]){display:none}',
    '.lx-mover{position:relative;min-width:0;display:flex;flex-direction:column}',
    '.lx-host{position:relative;min-width:0}',
    '.lx-wings{position:absolute;left:0;top:0;width:' + WINGS_W + 'px;visibility:hidden;pointer-events:none}',
    '.lx-wings .lx-slot{pointer-events:none}',
    // The flight layer: copies of controls that leave, and what a control
    // lifts there, each lifted thing in a box standing where its control
    // stands.
    '.lx-fx{position:absolute;inset:0;pointer-events:none;z-index:1001}',
    '.lx-ghost{position:absolute;margin:0;transform-origin:0 0;pointer-events:none}',
    '.lx-lift{position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none}'
  ].join('');
  // A shared track along each axis, and the region setting that is a
  // region's own length along it.
  var AXES = [{ key: 'columns', css: 'gridTemplateColumns', own: 'width' }, { key: 'rows', css: 'gridTemplateRows', own: 'height' }];

  function still() { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function rect(el) { var r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; }
  // A rect something can fly to: one with a size.
  function sized(r) { return r && (r.width > 0 || r.height > 0) ? r : null; }
  function inject() { if (document.getElementById('lx-layout-style')) return; var s = document.createElement('style'); s.id = 'lx-layout-style'; s.textContent = CSS; document.head.appendChild(s); }
  function arr(x) { return x === undefined || x === null ? [] : [].concat(x); }
  function merge(a, b) {
    var out = Object.assign({}, a);
    Object.keys(b || {}).forEach(function (k) { out[k] = Object.assign({}, a && a[k], b[k]); });
    return out;
  }
  function shown(el) { return getComputedStyle(el).display !== 'none'; }
  // Where a length stands in the room it has: start, center or end.
  function offset(room, len, at) { return at === 'start' ? 0 : at === 'end' ? room - len : (room - len) / 2; }
  // A slot or a region as it stands in plain flow, without what a wheel
  // set on it; a wheel sets its own again.
  function bare(s) { s.style.transform = ''; s.style.opacity = ''; s.style.visibility = ''; s.style.zIndex = ''; }
  function ctlOf(item) { var s = item.classList.contains('lx-slot') ? item : item.querySelector('.lx-slot'); return s ? s.getAttribute('data-ctl') : null; }
  // The grid cell of a region laid over others: one region's area, or
  // from the first region's start lines to the last one's end lines.
  function cellOver(over) {
    var o = arr(over); if (o.length < 2) return o[0] || '';
    var a = o[0], b = o[o.length - 1];
    return a + '-start / ' + a + '-start / ' + b + '-end / ' + b + '-end';
  }

  function StageLayout(frame, o) {
    var self = this;
    inject();
    this.frame = frame; this.o = o;
    this.regions = {}; this.fits = {}; this.wheels = {}; this.wheeled = {}; this.focused = {}; this.views = {}; this.drawn = {};
    this.where = {}; this.tops = {}; this.cur = null; this.timer = 0; this.shared = '';
    this.wings = document.createElement('div'); this.wings.className = 'lx-wings'; this.wings.setAttribute('aria-hidden', 'true');
    this.fx = document.createElement('div'); this.fx.className = 'lx-fx';
    frame.appendChild(this.wings); frame.appendChild(this.fx);
    this.ro = new ResizeObserver(function () { self.fit(); });
    this.ro.observe(frame);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { self.fit(); });
  }

  // A layout's variants with the layout's shared region settings and
  // placement folded into each.
  StageLayout.prototype.variants = function (name) {
    var L = this.o.layouts[name];
    return arr(L.variants).map(function (v, i) {
      return { index: i, when: v.when, columns: v.columns, rows: v.rows, areas: v.areas, regions: merge(L.regions || {}, v.regions || {}), place: L.place || {} };
    });
  };
  StageLayout.prototype.holds = function (when) {
    if (when === undefined) return true;
    var c = typeof when === 'string' ? this.o.screens[when] || {} : when;
    var w = this.frame.parentNode.clientWidth, h = this.frame.parentNode.clientHeight, a = w / Math.max(1, h);
    return !(c.minWidth !== undefined && w < c.minWidth) && !(c.maxWidth !== undefined && w > c.maxWidth) &&
      !(c.minHeight !== undefined && h < c.minHeight) && !(c.maxHeight !== undefined && h > c.maxHeight) &&
      !(c.minAspect !== undefined && a < c.minAspect) && !(c.maxAspect !== undefined && a > c.maxAspect);
  };
  StageLayout.prototype.pick = function (name) {
    var vs = this.variants(name);
    for (var i = 0; i < vs.length; i++) if (this.holds(vs[i].when)) return vs[i];
    return vs[vs.length - 1];
  };

  // The regions of the area map a variant shows (with those laid over
  // regions of it), in paint order: as the settings write them, then any
  // the settings do not name, in the order of the area map.
  StageLayout.order = function (v) {
    var names = {}, inMap = [], parts = {};
    Object.keys(v.regions).forEach(function (n) { arr(v.regions[n].regions).forEach(function (p) { parts[p] = true; }); });
    arr(v.areas).forEach(function (r) { String(r).trim().split(/\s+/).forEach(function (n) { if (n !== '.' && !names[n]) { names[n] = true; inMap.push(n); } }); });
    Object.keys(v.regions).forEach(function (n) {
      var over = arr(v.regions[n].over);
      if (over.length && over.every(function (x) { return names[x]; })) names[n] = true;
    });
    var out = Object.keys(v.regions).filter(function (n) { return names[n] && !parts[n]; });
    return out.concat(inMap.filter(function (n) { return out.indexOf(n) < 0; }));
  };

  StageLayout.prototype.el = function (name) {
    var el = this.regions[name];
    if (!el) { el = document.createElement('div'); el.className = 'lx-region'; el.setAttribute('data-region', name); this.regions[name] = el; }
    return el;
  };
  // What a region of the area map holds its controls or regions in: the
  // region itself, or the scaled box inside it.
  StageLayout.prototype.container = function (name, spec) {
    var el = this.regions[name], f = this.fits[name];
    if (!SCALED[spec.fit]) { if (f) f.hidden = true; return el; }
    if (!f) {
      f = document.createElement('div'); f.className = 'lx-fit'; el.appendChild(f); this.fits[name] = f;
      this.wheels[name] = new Wheel(f, { axis: 'y', items: function () { return [].slice.call(f.children).filter(shown); } });
      this.ro.observe(f);
    }
    f.hidden = false;
    f.setAttribute('data-flow', spec.flow === 'row' ? 'row' : 'column');
    this.wheels[name].o.axis = spec.flow === 'row' ? 'x' : 'y';
    return f;
  };
  // A region of the area map: its cell, its layer, how it stands in it.
  StageLayout.prototype.dress = function (el, n, spec, layer) {
    var fit = spec.fit || 'none', row = spec.flow ? spec.flow === 'row' : !arr(spec.regions).length;
    el.classList.remove('lx-part', 'lx-grow', 'lx-shrink');
    el.hidden = false;
    el.style.gridArea = cellOver(spec.over) || n;
    el.style.zIndex = String(layer);
    el.setAttribute('data-fit', fit);
    el.setAttribute('data-flow', row ? 'row' : 'column');
    if (SCALED[fit]) el.setAttribute('data-scaled', ''); else el.removeAttribute('data-scaled');
    var across = FLEX[spec.align] || 'center', down = FLEX[spec.valign] || 'center', loose = fit === 'none';
    el.style.justifyContent = loose ? (row ? across : down) : '';
    el.style.alignItems = loose ? (row ? down : across) : '';
    el.style.maxWidth = spec.maxWidth ? spec.maxWidth + 'px' : '';
    el.style.width = spec.maxWidth ? '100%' : '';
    el.style.justifySelf = spec.maxWidth ? 'center' : '';
  };
  // A region inside a container: its layer there, whether it takes the
  // free length or gives up length first, and where its control stands
  // from side to side.
  StageLayout.prototype.dressPart = function (pe, p, spec, k, grows, shrinks, scaled) {
    pe.className = 'lx-region lx-part' + (grows ? ' lx-grow' : '') + (shrinks ? ' lx-shrink' : '');
    pe.removeAttribute('data-scaled'); pe.removeAttribute('data-fit'); pe.removeAttribute('data-flow');
    pe.hidden = false; pe.style.cssText = ''; pe.style.zIndex = String(k + 1);
    if (!scaled && FLEX[spec.align]) pe.style.alignItems = FLEX[spec.align];
  };

  // Where each control on stage stands on screen now.
  StageLayout.prototype.rects = function () {
    var self = this, out = {};
    Object.keys(this.where).forEach(function (n) {
      var s = self.o.slot(n); if (!s || s.parentNode === self.wings) return;
      var m = s.querySelector('.lx-mover'); if (m && m.offsetWidth) out[n] = { r: rect(m), w: m.offsetWidth };
    });
    return out;
  };

  // Whether a region of the area map shows anything: a control in it, or
  // in one of its regions, that does not hide itself.
  StageLayout.prototype.shows = function (name) {
    var el = this.regions[name];
    return !!el && !el.hidden && el.parentNode === this.frame && [].some.call(el.querySelectorAll('.lx-slot'), shown);
  };
  // A variant's tracks along one axis as CSS: a size as written, a shared
  // track as a fraction as large as its region's own length while the
  // region shows something, and none while it shows nothing; while none
  // of the shared tracks along the axis shows anything, each as large as
  // its region's own length.
  StageLayout.prototype.tracks = function (axis) {
    var self = this, v = this.cur.v, list = arr(v[axis.key]);
    var own = function (t) { return Number((v.regions[t.share] || {})[axis.own]) || 0; };
    var shared = list.filter(function (t) { return t && typeof t === 'object'; });
    var none = !shared.some(function (t) { return own(t) > 0 && self.shows(t.share); });
    return list.map(function (t) {
      if (!t || typeof t !== 'object') return String(t);
      return 'minmax(0, ' + (own(t) > 0 && (none || self.shows(t.share)) ? own(t) : 0) + 'fr)';
    }).join(' ');
  };
  // Sets the grid's columns and rows by what the shared tracks' regions
  // show now. When they change, returns where every control stood before,
  // so the controls that move can glide; `report` says when a track is
  // not CSS a grid takes.
  StageLayout.prototype.share = function (report) {
    var self = this, css = AXES.map(function (a) { return self.tracks(a); }), key = css.join('|');
    if (key === this.shared) return null;
    var before = this.shared && !still() ? this.rects() : null;
    this.shared = key;
    AXES.forEach(function (a, i) { self.frame.style[a.css] = css[i]; });
    if (report && this.o.problem && AXES.some(function (a, i) { return css[i] && !self.frame.style[a.css]; })) this.o.problem('排法 ' + this.cur.layout + ' 的行或列不是合法的网格写法');
    return before;
  };
  // Controls a change of the shared tracks moved glide from where they
  // stood; one that showed nothing before has no place to glide from.
  StageLayout.prototype.glide = function (before) {
    var self = this, after = this.rects();
    Object.keys(after).forEach(function (c) {
      var b = before[c]; if (!b || b.r.width < 1) return;
      self.flip(self.o.slot(c).querySelector('.lx-mover'), b.r, after[c].r);
    });
  };

  // Lays the stage out by a layout and a placement (region → control)
  // and moves what changed. A control placed nowhere waits offstage,
  // still laid out, so it can be drawn before it comes in. Every region
  // of the area map is watched, so when a row that takes its height from
  // what it holds opens or closes, or a shared track's region starts or
  // stops showing something, the others are sized again.
  StageLayout.prototype.arrange = function (layout, place, how) {
    var self = this, o = this.o; how = how || {};
    var move = how.animate && !still();
    var before = move ? this.rects() : {};
    var v = this.pick(layout);
    this.cur = { layout: layout, place: place, v: v };
    this.shared = '';
    this.frame.style.gridTemplateAreas = arr(v.areas).map(function (r) { return '"' + String(r).trim().split(/\s+/).join(' ') + '"'; }).join(' ');
    if (o.problem && v.areas && !this.frame.style.gridTemplateAreas) o.problem('排法 ' + layout + ' 的区域图不是合法的网格写法');
    var tops = StageLayout.order(v), holder = {}, on = {};
    this.tops = {};
    tops.forEach(function (n, i) {
      var spec = v.regions[n] || {}, el = self.el(n), parts = arr(spec.regions);
      if (el.parentNode !== self.frame) self.frame.insertBefore(el, self.wings);
      self.dress(el, n, spec, i + 1);
      self.ro.observe(el);
      on[n] = true;
      var box = self.container(n, spec);
      if (!parts.length) { holder[n] = box; self.tops[n] = n; return; }
      parts.forEach(function (p, k) {
        var pe = self.el(p);
        self.dressPart(pe, p, v.regions[p] || {}, k, spec.grow === p, spec.shrink === p, !!SCALED[spec.fit]);
        box.appendChild(pe);
        on[p] = true; holder[p] = pe; self.tops[p] = n;
      });
    });
    Object.keys(this.regions).forEach(function (n) { if (!on[n]) self.regions[n].hidden = true; });
    var placed = {};
    Object.keys(holder).forEach(function (r) {
      var c = arr(place[r])[0];
      if (!c || placed[c] || !o.present(c)) return;
      var s = o.slot(c); if (!s) return;
      placed[c] = r;
      bare(s);
      holder[r].appendChild(s);
      self.ro.observe(s);
    });
    Object.keys(this.where).concat(Object.keys(placed)).forEach(function (c) {
      if (placed[c]) return;
      var s = o.slot(c); if (s && s.parentNode !== self.wings) { bare(s); self.wings.appendChild(s); }
    });
    var entering = Object.keys(placed).filter(function (c) { return !self.where[c]; });
    this.where = placed;
    this.share(true);
    this.fit(entering);
    if (!move) return;
    var after = this.rects(), order = 0;
    Object.keys(before).forEach(function (c) {
      if (placed[c]) return;
      self.ghostOut(c, before[c], (how.exit && how.exit[c]) || { kind: 'fade' });
    });
    Object.keys(placed).forEach(function (c) {
      var m = o.slot(c).querySelector('.lx-mover'), a = after[c]; if (!a) return;
      if (before[c]) { self.flip(m, before[c].r, a.r); return; }
      self.comeIn(m, (how.enter && how.enter[c]) || { kind: 'rise' }, order++);
    });
  };

  // A control still on stage glides from its old rect to its new one.
  StageLayout.prototype.flip = function (m, b, a) {
    if (Math.abs(a.left - b.left) < .5 && Math.abs(a.top - b.top) < .5 && Math.abs(a.width - b.width) < .5) return;
    var k = a.width / (m.offsetWidth || 1) || 1;
    m.animate([{ transformOrigin: '0 0', transform: 'translate(' + ((b.left - a.left) / k).toFixed(1) + 'px,' + ((b.top - a.top) / k).toFixed(1) + 'px) scale(' + (b.width / a.width).toFixed(4) + ')' }, { transformOrigin: '0 0', transform: 'none' }], { duration: MOVE_MS, easing: EASE });
  };
  // A control coming in rises into place, or grows out of its target.
  StageLayout.prototype.comeIn = function (m, motion, order) {
    if (motion.kind === 'cut') return;
    if (motion.kind === 'fly' && motion.from) {
      var t = this.rectOf(motion.from), a = rect(m);
      if (t && a.width) {
        this.flip(m, { left: t.left + t.width / 2 - a.width * .05, top: t.top + t.height / 2 - a.height * .05, width: a.width * .1 }, a);
        m.animate([{ opacity: 0 }, { opacity: 1, offset: .3 }, { opacity: 1 }], { duration: MOVE_MS, easing: 'linear' });
        return;
      }
    }
    m.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: MOVE_MS, delay: ENTER_DELAY + order * STAGGER, easing: EASE, fill: 'backwards' });
  };
  // A copy of a control that has left, where it stood, fading there or
  // flying into its target and shrinking to the target's size.
  StageLayout.prototype.ghostOut = function (c, b, motion) {
    if (motion.kind === 'cut') return;
    var s = this.o.slot(c), m = s && s.querySelector('.lx-mover'); if (!m) return;
    var fr = rect(this.frame), g = m.cloneNode(true), k = b.r.width / (b.w || 1);
    g.classList.add('lx-ghost'); g.setAttribute('aria-hidden', 'true'); g.removeAttribute('id');
    g.style.left = (b.r.left - fr.left) + 'px'; g.style.top = (b.r.top - fr.top) + 'px'; g.style.width = b.w + 'px';
    g.style.transform = 'scale(' + k.toFixed(4) + ')';
    this.fx.appendChild(g);
    var t = motion.kind === 'fly' && motion.to ? this.rectOf(motion.to) : null, anim;
    if (t) {
      var sc = Math.min(t.width / b.r.width, t.height / b.r.height);
      var dx = t.left + t.width / 2 - (b.r.left + b.r.width * sc / 2), dy = t.top + t.height / 2 - (b.r.top + b.r.height * sc / 2);
      anim = g.animate([
        { transform: 'scale(' + k.toFixed(4) + ')', opacity: 1 },
        { transform: 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) scale(' + (k * sc).toFixed(4) + ')', opacity: .85, offset: .8 },
        { transform: 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) scale(' + (k * sc).toFixed(4) + ')', opacity: 0 }
      ], { duration: FLY_MS, easing: EASE, fill: 'forwards' });
    } else {
      anim = g.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(' + (k * .96).toFixed(4) + ')' }], { duration: FADE_MS, easing: 'ease-in', fill: 'forwards' });
    }
    anim.onfinish = function () { g.remove(); };
    if (this.o.trace) this.o.trace(c, motion, !!t);
  };
  // Something a control lifts into the flight layer while it flies: a box
  // over every region standing where the control's element stands, at its
  // scale, so what is in it keeps that element's own pixels.
  StageLayout.prototype.lift = function (el, origin) {
    var frame = this.frame, box = document.createElement('div');
    box.className = 'lx-lift'; box.setAttribute('aria-hidden', 'true');
    box.appendChild(el);
    this.fx.appendChild(box);
    function align() {
      var fr = frame.getBoundingClientRect(), r = origin.getBoundingClientRect(), w = origin.offsetWidth || 1, k = r.width / w || 1;
      box.style.width = w + 'px'; box.style.height = (origin.offsetHeight || 0) + 'px';
      box.style.transform = 'translate(' + (r.left - fr.left).toFixed(1) + 'px,' + (r.top - fr.top).toFixed(1) + 'px) scale(' + k.toFixed(4) + ')';
    }
    align();
    return { align: align, drop: function () { box.remove(); } };
  };

  // One control leaves the stage now (a step's exit), the others close up.
  StageLayout.prototype.leave = function (name, motion) {
    if (!this.cur || !this.where[name]) return;
    var place = {}, cur = this.cur;
    Object.keys(cur.place).forEach(function (r) { place[r] = arr(cur.place[r]).filter(function (c) { return c !== name; }); });
    var ex = {}; ex[name] = motion || { kind: 'fade' };
    this.arrange(cur.layout, place, { animate: true, exit: ex });
  };

  // A target's rect on screen: a control, a region, or one item inside a
  // control ({control, item}), found by that control's positions; null
  // when the target shows nothing (a control hiding itself has no size).
  StageLayout.prototype.rectOf = function (t) {
    if (!t) return null;
    if (typeof t === 'object') {
      var r = t.item !== undefined && this.o.itemRect ? sized(this.o.itemRect(t.control, t.item)) : null;
      return r || this.rectOf(t.control);
    }
    var s = this.where[t] && this.o.slot(t);
    if (s) return sized(rect(s.querySelector('.lx-mover') || s));
    if (this.regions[t] && !this.regions[t].hidden) return sized(rect(this.regions[t]));
    return null;
  };
  StageLayout.prototype.topOf = function (region) { return this.tops[region] || null; };

  StageLayout.prototype.focus = function (name) {
    var r = this.where[name], top = r && this.tops[r]; if (!top) return;
    this.focused[top] = name;
    var w = this.wheels[top], f = this.fits[top];
    if (w && w.active) { var i = [].slice.call(f.children).filter(shown).indexOf(this.itemOf(name)); if (i >= 0) w.focus(i); }
  };

  // Gives a control its view when it differs from the last one it was given.
  StageLayout.prototype.give = function (name, view) {
    var key = view ? view.width + 'x' + view.height : '';
    if ((this.views[name] || '') === key) return;
    if (key) this.views[name] = key; else delete this.views[name];
    if (this.o.fit) this.o.fit(name, view);
  };
  StageLayout.prototype.forget = function (name) { delete this.views[name]; };
  // The stage shows new content in the controls it holds (another page
  // of a practice): no container stays a wheel for what it held before,
  // and the controls of one that turns as a wheel lose the views it gave
  // them, so they are measured as they lie together.
  StageLayout.prototype.anew = function () {
    var self = this;
    this.wheeled = {};
    Object.keys(this.where).forEach(function (c) {
      var top = self.tops[self.where[c]], w = self.wheels[top];
      if (top !== self.where[c] && w && w.active) self.give(c, null);
    });
    this.fit();
  };

  // Sizes every scaled region by its settings; `now` lists controls whose
  // drawing width must be right at once (they are about to come in).
  // First the shared tracks follow what their regions show. In a
  // container each control is drawn at its own region's width, at most
  // the container's unless the region keeps its width; the column or row
  // they make is as wide as the widest of them, and one factor scales it,
  // so each takes room in proportion to its own length. A container that
  // turns as a wheel gives each of its controls the room it has alone at
  // the smallest zoom, measures them again once they have laid themselves
  // out for it, and stays a wheel while it holds the same controls in the
  // same room. Then each control at its own size alone in a region is
  // given that region's room, or keeps the view it had while the region
  // has none; every other control that had a view is given none.
  // Controls a change of the shared tracks moved glide to their new
  // places.
  StageLayout.prototype.fit = function (now) {
    var self = this; if (!this.cur) return;
    var v = this.cur.v, viewed = {}, moved = this.share(false);
    Object.keys(this.fits).forEach(function (n) {
      var spec = v.regions[n] || {}, el = self.regions[n], f = self.fits[n], w = self.wheels[n], mode = spec.fit;
      if (!el || el.hidden || f.hidden || !SCALED[mode] || el.parentNode !== self.frame) return;
      var availW = el.clientWidth, availH = el.clientHeight;
      if (!availW || !availH) return;
      var zoom = arr(spec.zoom).length ? spec.zoom : [1, 1], zmin = zoom[0], zmax = zoom[1];
      var clamp = function (s) { return Math.max(zmin, Math.min(zmax, s)); };
      var row = spec.flow === 'row', split = arr(spec.regions).length > 0;
      var items = [].slice.call(f.children).filter(shown);
      var extent = function () {
        var ws = items.map(function (s) { return s.offsetWidth; }), hs = items.map(function (s) { return s.offsetHeight; });
        var sum = function (a) { return a.reduce(function (x, y) { return x + y; }, 0) + FIT_GAP * (a.length - 1); };
        return row ? { w: sum(ws), h: Math.max.apply(null, hs) } : { w: Math.max.apply(null, ws), h: sum(hs) };
      };
      var W = Math.round(Math.min(availW, spec.width || availW));
      if (mode === 'height' && items.length) W = Math.round(Math.min(spec.width || Infinity, availW / clamp(availH / Math.max(1, extent().h))));
      // The width a control is drawn at: its region's, at most the
      // container's unless its region keeps its width.
      var own = function (item) {
        var ps = split ? v.regions[item.getAttribute('data-region')] || {} : {};
        return Math.round(ps.keepWidth && ps.width ? ps.width : Math.min(W, ps.width || W));
      };
      var FW = Math.max.apply(null, [W].concat(items.map(own)));
      // The room a control has alone in this region, at the smallest zoom
      // (or at the zoom that fills the width, for fit width).
      var alone = function (item) {
        var c = ctlOf(item), wi = own(item);
        if (!c) return;
        self.give(c, { width: wi, height: Math.floor(availH / (mode === 'width' ? clamp(availW / wi) : zmin)) });
        viewed[c] = true;
      };
      f.style.width = row ? '' : FW + 'px';
      items.forEach(function (s) {
        var wi = own(s);
        if (split) { s.style.width = row || wi < FW ? wi + 'px' : ''; s.style.alignSelf = wi < FW && !row ? (FLEX[spec.align] || 'center') : ''; }
        self.checkWidth(ctlOf(s), wi, now);
      });
      if (!items.length) { delete self.wheeled[n]; w.on(false); f.style.transform = ''; return; }
      if (items.length === 1) alone(items[0]);
      var e = extent();
      var s = mode === 'width' ? Math.min(clamp(availW / e.w), availW / e.w) : mode === 'height' ? Math.min(clamp(availH / e.h), availW / e.w) : Math.min(zmax, availW / e.w, availH / e.h);
      var held = items.map(ctlOf).join(',') + '@' + availW + 'x' + availH;
      if (items.length > 1 && spec.overflow === 'wheel' && (s < zmin || self.wheeled[n] === held)) {
        self.wheeled[n] = held;
        items.forEach(alone);
        e = extent();
        var big = Math.max.apply(null, items.map(function (x) { return row ? x.offsetWidth : x.offsetHeight; }));
        s = Math.min(zmax, row ? availH / e.h : availW / e.w, (row ? availW : availH) / Math.max(1, big));
        f.style.height = (availH / s).toFixed(1) + 'px';
        f.style.transform = 'translate(' + offset(availW, e.w * s, spec.align).toFixed(1) + 'px,0) scale(' + s.toFixed(4) + ')';
        w.on(true);
        var fi = items.indexOf(self.itemOf(self.focused[n]));
        w.focus(fi >= 0 ? fi : w.focusIndex(), false);
      } else {
        delete self.wheeled[n];
        w.on(false);
        [].slice.call(f.children).forEach(bare);
        f.style.height = '';
        f.style.transform = 'translate(' + offset(availW, e.w * s, spec.align).toFixed(1) + 'px,' + offset(availH, e.h * s, spec.valign).toFixed(1) + 'px) scale(' + s.toFixed(4) + ')';
      }
      f.setAttribute('data-scale', s.toFixed(3));
    });
    Object.keys(this.where).forEach(function (c) {
      var r = self.where[c], spec = v.regions[r] || {}, el = self.regions[r];
      if (self.tops[r] !== r || (spec.fit || 'none') !== 'none' || !el || el.hidden) return;
      if (!el.clientWidth || !el.clientHeight) { viewed[c] = true; return; }
      self.give(c, { width: el.clientWidth, height: el.clientHeight });
      viewed[c] = true;
    });
    Object.keys(this.views).forEach(function (c) { if (!viewed[c]) self.give(c, null); });
    if (moved) this.glide(moved);
  };
  // What a wheel turns for a control: its region inside a container, or its slot.
  StageLayout.prototype.itemOf = function (name) {
    var r = this.where[name];
    if (!r) return null;
    return this.tops[r] === r ? this.o.slot(name) : this.regions[r];
  };

  // A control drawn at another width than its region gives it is drawn
  // again at that width, at once when it is about to come in, a moment
  // later when the screen is still changing size. A fluid control
  // follows its width by itself.
  StageLayout.prototype.checkWidth = function (name, wl, now) {
    var s = name && this.o.slot(name); if (!s || this.o.fluid(name)) return;
    this.drawn[name] = wl;
    if (Math.abs(Number(s.getAttribute('data-w') || 0) - wl) <= 2) return;
    if (now && now.indexOf(name) >= 0) { this.o.relayout(name); return; }
    var self = this;
    clearTimeout(this.timer);
    this.timer = setTimeout(function () {
      Object.keys(self.drawn).forEach(function (c) {
        var slot = self.where[c] && self.o.slot(c);
        if (slot && Math.abs(Number(slot.getAttribute('data-w') || 0) - self.drawn[c]) > 2) self.o.relayout(c);
      });
    }, RELAYOUT_MS);
  };
  StageLayout.prototype.scaleOf = function (region) { var f = this.fits[this.tops[region] || region]; return f ? Number(f.getAttribute('data-scale') || 1) : 1; };

  StageLayout.prototype.destroy = function () {
    var self = this;
    this.ro.disconnect(); clearTimeout(this.timer);
    Object.keys(this.wheels).forEach(function (n) { self.wheels[n].destroy(); });
  };

  StageLayout.MOVE_MS = MOVE_MS;
  return StageLayout;
})();
