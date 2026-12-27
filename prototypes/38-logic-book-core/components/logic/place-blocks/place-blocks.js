/* ============================================================
   logic/place-blocks — Visual block board for number decomposition,
   chunk slicing, chunk bundling, and low/high bound clamping.
   Self-contained logic component; renders math via LessonMath (base/katex)
   and plays subtle Web Audio cues via Sound.cue (base/sound).

   Interfaces: blocks, point, positions.
   Commands:
     blocks.load      initialize board (mode: 'blocks' | 'bound')
     blocks.slice     animated cut/slice transition revealing chunks + dashed cut line
     blocks.group     animated 60fps peel-and-fly regrouping of blocks into labeled buckets
     blocks.bundle    animated packing/grouping of matching chunks into one block
     blocks.bound     progressive reveal of low bound, high bound, and lock verdict
     blocks.check     mark block IDs kept (green check) or dismissed (red strike)
     point.highlight / point.spotlight / point.clear
     positions.rect   bounding rect of any block/bound id or board root
   Events:
     blocks.tap       { name: 'blocks.tap', id }
   ============================================================ */
(function () {
  var MIN_K = 0.68;

  function still() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function clone(v) {
    return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  }
  function arr(v) {
    return v === undefined || v === null ? [] : [].concat(v);
  }
  function easeInOut(t) {
    var x = Math.max(0, Math.min(1, t));
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }
  function cue(name, hurry) {
    if (!hurry && window.Sound && Sound.cue) Sound.cue(name);
  }
  function esc(s) {
    return window.LessonMath ? LessonMath.esc(s) : String(s || '').replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function texHtml(tex) {
    return window.LessonMath ? LessonMath.render(tex, false) : esc(tex);
  }
  function rich(text) {
    return window.LessonMath ? LessonMath.richHtml(text) : esc(text);
  }
  // Renders either explicit tex/text object or a plain string (auto-detecting $...$ or CJK).
  function fmt(item) {
    if (item === undefined || item === null) return '';
    if (typeof item === 'object') {
      if (item.tex !== undefined && item.tex !== null && item.tex !== '') return texHtml(item.tex);
      if (item.text !== undefined && item.text !== null) return rich(item.text);
      return '';
    }
    var s = String(item);
    if (!s) return '';
    if (s.indexOf('$') >= 0 || /[\u4e00-\u9fff]/.test(s)) return rich(s);
    return texHtml(s);
  }
  function normCuts(cutAfter) {
    if (cutAfter === undefined || cutAfter === null || cutAfter === false) return [];
    return arr(cutAfter).map(function (n) { return Number(n); }).filter(function (n) { return !isNaN(n) && n >= 0; });
  }

  function defaultState(input) {
    var i = input || {};
    return {
      mode: i.mode || (i.bound ? 'bound' : 'blocks'),
      title: i.title || '',
      badge: i.badge || '',
      source: i.source !== undefined ? clone(i.source) : null,
      blocks: clone(i.blocks || []),
      cutAfter: normCuts(i.cutAfter),
      cutLabel: i.cutLabel || '切开',
      bound: i.bound ? normalizeBound(i.bound) : null,
      caption: i.caption || '',
      kept: arr(i.kept).map(String),
      dismissed: arr(i.dismissed).map(String),
      highlighted: [],
      spotlighted: []
    };
  }

  function normalizeBound(b) {
    return {
      low: b.low !== undefined ? clone(b.low) : '',
      target: b.target !== undefined ? clone(b.target) : '',
      high: b.high !== undefined ? clone(b.high) : '',
      lowNote: b.lowNote || '',
      highNote: b.highNote || '',
      targetNote: b.targetNote || '',
      verdict: b.verdict !== undefined ? clone(b.verdict) : '',
      showLow: !!b.showLow,
      showHigh: !!b.showHigh,
      showVerdict: !!b.showVerdict
    };
  }

  function PlaceBlocks(host, input, env) {
    LessonComponents.Base.call(this);
    this.host = host;
    this.env = env || {};
    this.raf = 0;
    this.timers = [];
    this.animResolve = null;
    this.state = defaultState(input);

    this.root = document.createElement('div');
    this.root.className = 'lg-pb';
    if (window.Sound && Sound.pressable) Sound.pressable(this.root);
    host.appendChild(this.root);

    var self = this;
    this.root.addEventListener('click', function (ev) {
      var target = ev.target && ev.target.closest ? ev.target.closest('[data-tap-id]') : null;
      if (!target || !self.root.contains(target)) return;
      self.emit({ name: 'blocks.tap', id: target.getAttribute('data-tap-id') });
    });
    this.root.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      var target = ev.target && ev.target.closest ? ev.target.closest('[data-tap-id]') : null;
      if (!target || !self.root.contains(target)) return;
      ev.preventDefault();
      self.emit({ name: 'blocks.tap', id: target.getAttribute('data-tap-id') });
    });

    this.render({ noAnim: true });
  }
  PlaceBlocks.prototype = Object.create(LessonComponents.Base.prototype);

  PlaceBlocks.prototype.schedule = function (fn, ms) {
    var self = this;
    var id = setTimeout(function () {
      self.timers = self.timers.filter(function (t) { return t !== id; });
      fn();
    }, ms);
    this.timers.push(id);
    return id;
  };

  PlaceBlocks.prototype.cancelAnim = function () {
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
    this.timers.forEach(function (id) { clearTimeout(id); });
    this.timers = [];
    var fx = this.root.querySelector('.lg-pb-fx');
    if (fx) fx.innerHTML = '';
    if (this.animResolve) {
      var r = this.animResolve;
      this.animResolve = null;
      r();
    }
  };

  PlaceBlocks.prototype.stop = function () {
    this.cancelAnim();
  };

  PlaceBlocks.prototype.fit = function (view) {
    var r = this.root;
    r.style.setProperty('--lg-pb-k', '1');
    if (view && view.height && r.offsetHeight > view.height) {
      var k = Math.max(MIN_K, view.height / r.offsetHeight);
      r.style.setProperty('--lg-pb-k', k.toFixed(3));
    }
  };

  PlaceBlocks.prototype.getState = function () {
    return clone(this.state);
  };

  PlaceBlocks.prototype.setState = function (s) {
    this.cancelAnim();
    if (!s || typeof s !== 'object') return;
    this.state = {
      mode: s.mode || (s.bound ? 'bound' : 'blocks'),
      title: s.title || '',
      badge: s.badge || '',
      source: s.source !== undefined ? clone(s.source) : null,
      blocks: clone(s.blocks || []),
      cutAfter: normCuts(s.cutAfter),
      cutLabel: s.cutLabel || '切开',
      bound: s.bound ? normalizeBound(s.bound) : null,
      caption: s.caption || '',
      kept: arr(s.kept).map(String),
      dismissed: arr(s.dismissed).map(String),
      highlighted: arr(s.highlighted).map(String),
      spotlighted: arr(s.spotlighted).map(String)
    };
    this.render({ noAnim: true });
  };

  PlaceBlocks.prototype.findById = function (id) {
    var key = String(id);
    var nodes = this.root.querySelectorAll('[data-id]');
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].getAttribute('data-id') === key) return nodes[i];
    }
    return null;
  };

  PlaceBlocks.prototype.render = function (opts) {
    opts = opts || {};
    var noAnim = !!opts.noAnim;
    var s = this.state;
    var hasSpot = s.spotlighted.length > 0;
    this.root.classList.toggle('lg-pb-has-spot', hasSpot);

    var html = '';
    if (s.title || s.badge) {
      html += '<div class="lg-pb-head">' +
        '<div class="lg-pb-title">' + esc(s.title) + '</div>' +
        (s.badge ? '<div class="lg-pb-badge">' + esc(s.badge) + '</div>' : '') +
      '</div>';
    }

    if (s.source !== null && s.source !== undefined && s.source !== '') {
      var srcLabel = (typeof s.source === 'object' && s.source.label) ? '<div class="lg-pb-source-label">' + esc(s.source.label) + '</div>' : '';
      var srcBody = '';
      if (typeof s.source === 'object' && Array.isArray(s.source.chips) && s.source.chips.length) {
        srcBody = '<div class="lg-pb-source-chips">' + s.source.chips.map(function (ch) {
          return '<span class="lg-pb-chip"' + (ch.tone ? ' data-tone="' + esc(ch.tone) + '"' : '') + '>' + fmt(ch) + '</span>';
        }).join('') + '</div>';
      } else {
        srcBody = '<div class="lg-pb-source-val">' + fmt(s.source) + '</div>';
      }
      html += '<div class="lg-pb-source" data-id="source">' + srcLabel + srcBody + '</div>';
    }

    html += '<div class="lg-pb-stage">';
    if (s.mode === 'bound') {
      html += this.renderBound(noAnim, opts);
    } else {
      html += this.renderBlocks(noAnim, opts);
    }
    html += '<div class="lg-pb-fx" aria-hidden="true"></div></div>';

    if (s.caption) {
      html += '<div class="lg-pb-caption">' + rich(s.caption) + '</div>';
    }

    this.root.innerHTML = html;
  };

  PlaceBlocks.prototype.renderBlocks = function (noAnim, opts) {
    var s = this.state;
    var visible = (s.blocks || []).filter(function (b) { return !b.hidden; });
    var revealedSet = opts.revealedIds || [];
    var splitAfter = !noAnim && opts.sliceAnim ? s.cutAfter : [];
    var bundleInId = !noAnim ? opts.bundleInId : null;

    var out = '<div class="lg-pb-row">';
    visible.forEach(function (b, idx) {
      var id = String(b.id);
      var isKeep = s.kept.indexOf(id) >= 0;
      var isDismiss = s.dismissed.indexOf(id) >= 0;
      var isLit = s.highlighted.indexOf(id) >= 0;
      var isSpot = s.spotlighted.indexOf(id) >= 0;

      if (idx > 0 && b.op) {
        out += '<div class="lg-pb-op">' + fmt(b.op) + '</div>';
      }

      var cls = ['lg-pb-block'];
      if (isKeep) cls.push('lg-pb-keep');
      if (isDismiss) cls.push('lg-pb-dismiss');
      if (isLit) cls.push('lg-pb-lit');
      if (isSpot) cls.push('lg-pb-spot');
      if (!noAnim) {
        if (bundleInId && id === String(bundleInId)) {
          cls.push('lg-pb-anim-bundle-in');
        } else if (revealedSet.indexOf(id) >= 0) {
          cls.push('lg-pb-anim-reveal');
        } else if (splitAfter.length) {
          if (idx <= splitAfter[0]) cls.push('lg-pb-anim-split-l');
          else cls.push('lg-pb-anim-split-r');
        }
      }

      var mark = '';
      if (isKeep) mark = '<div class="lg-pb-mark lg-pb-mark-keep" aria-label="成立">✓</div>';
      else if (isDismiss) mark = '<div class="lg-pb-mark lg-pb-mark-dismiss" aria-label="划掉">✕</div>';

      out += '<div class="' + cls.join(' ') + '" data-id="' + esc(id) + '" data-tap-id="' + esc(id) + '"' +
        (b.tone ? ' data-tone="' + esc(b.tone) + '"' : '') +
        (b.compact ? ' data-compact="true"' : '') +
        ' role="button" tabindex="0">' +
        mark +
        '<div class="lg-pb-val">' + fmt(b) + '</div>' +
        (b.tag ? '<div class="lg-pb-tag">' + rich(b.tag) + '</div>' : '') +
      '</div>';

      if (s.cutAfter.indexOf(idx) >= 0 && idx < visible.length - 1) {
        out += '<div class="lg-pb-cut' + (!noAnim && opts.sliceAnim ? ' lg-pb-anim-cut' : '') + '" aria-hidden="true">' +
          (s.cutLabel ? '<div class="lg-pb-cut-tag">' + esc(s.cutLabel) + '</div>' : '') +
          '<div class="lg-pb-cut-line"></div>' +
        '</div>';
      }
    });
    out += '</div>';
    return out;
  };

  PlaceBlocks.prototype.renderBound = function (noAnim, opts) {
    var s = this.state;
    var b = s.bound || normalizeBound({});
    var cardCls = function (base, id, shown, animCls) {
      var cls = ['lg-pb-bcard', base];
      if (!shown) cls.push('lg-pb-bcard-hidden');
      if (s.highlighted.indexOf(id) >= 0) cls.push('lg-pb-lit');
      if (s.spotlighted.indexOf(id) >= 0) cls.push('lg-pb-spot');
      if (!noAnim && animCls) cls.push(animCls);
      return cls.join(' ');
    };

    var lowHtml = '<div class="' + cardCls('lg-pb-bcard-low', 'low', b.showLow, opts.newLow ? 'lg-pb-anim-slide-l' : '') +
      '" data-id="low" data-tap-id="low" role="button" tabindex="0">' +
      '<div class="lg-pb-brole">下界（估小）</div>' +
      '<div class="lg-pb-bval">' + (b.showLow ? fmt(b.low) : '?') + '</div>' +
      (b.showLow && b.lowNote ? '<div class="lg-pb-bnote">' + rich(b.lowNote) + '</div>' : '') +
    '</div>';

    var targetHtml = '<div class="' + cardCls('lg-pb-bcard-target', 'target', true, '') +
      '" data-id="target" data-tap-id="target" role="button" tabindex="0">' +
      '<div class="lg-pb-brole">目标</div>' +
      '<div class="lg-pb-bval">' + fmt(b.target) + '</div>' +
      (b.targetNote ? '<div class="lg-pb-bnote">' + rich(b.targetNote) + '</div>' : '') +
    '</div>';

    var highHtml = '<div class="' + cardCls('lg-pb-bcard-high', 'high', b.showHigh, opts.newHigh ? 'lg-pb-anim-slide-r' : '') +
      '" data-id="high" data-tap-id="high" role="button" tabindex="0">' +
      '<div class="lg-pb-brole">上界（估大）</div>' +
      '<div class="lg-pb-bval">' + (b.showHigh ? fmt(b.high) : '?') + '</div>' +
      (b.showHigh && b.highNote ? '<div class="lg-pb-bnote">' + rich(b.highNote) + '</div>' : '') +
    '</div>';

    var calCls = 'lg-pb-caliper' + (b.showLow ? ' lg-pb-cal-low' : '') + (b.showHigh ? ' lg-pb-cal-high' : '');
    var verdictCls = ['lg-pb-verdict'];
    if (s.highlighted.indexOf('verdict') >= 0) verdictCls.push('lg-pb-lit');
    if (s.spotlighted.indexOf('verdict') >= 0) verdictCls.push('lg-pb-spot');
    if (!noAnim && opts.newVerdict) verdictCls.push('lg-pb-anim-verdict');

    var out = '<div class="lg-pb-clamp">' +
      '<div class="lg-pb-bound-row">' +
        lowHtml +
        '<div class="lg-pb-ineq' + (b.showLow ? ' lg-pb-ineq-on' : '') + '" aria-hidden="true">&lt;</div>' +
        targetHtml +
        '<div class="lg-pb-ineq' + (b.showHigh ? ' lg-pb-ineq-on' : '') + '" aria-hidden="true">&lt;</div>' +
        highHtml +
      '</div>' +
      '<div class="' + calCls + '" aria-hidden="true">' +
        '<div class="lg-pb-caliper-rail"><div class="lg-pb-caliper-fill"></div></div>' +
        '<div class="lg-pb-caliper-jaw lg-pb-caliper-jaw-l"></div>' +
        '<div class="lg-pb-caliper-dot"></div>' +
        '<div class="lg-pb-caliper-jaw lg-pb-caliper-jaw-r"></div>' +
      '</div>';

    if (b.showVerdict && b.verdict) {
      out += '<div class="' + verdictCls.join(' ') + '" data-id="verdict" data-tap-id="verdict" role="button" tabindex="0">' +
        '<div class="lg-pb-verdict-icon" aria-hidden="true">✓</div>' +
        '<div class="lg-pb-verdict-text">' + fmt(b.verdict) + '</div>' +
      '</div>';
    }
    out += '</div>';
    return out;
  };

  PlaceBlocks.prototype.runSlice = function (v, hurry) {
    v = v || {};
    var s = this.state;
    s.mode = 'blocks';
    var revealedIds = [];
    if (v.blocks) {
      s.blocks = clone(v.blocks);
      revealedIds = s.blocks.filter(function (b) { return !b.hidden; }).map(function (b) { return String(b.id); });
    }
    if (v.reveal) {
      var rev = arr(v.reveal).map(String);
      s.blocks.forEach(function (b) {
        if (rev.indexOf(String(b.id)) >= 0) {
          if (b.hidden) revealedIds.push(String(b.id));
          b.hidden = false;
        }
      });
    }
    if (v.cutAfter !== undefined) s.cutAfter = normCuts(v.cutAfter);
    if (v.cutLabel !== undefined) s.cutLabel = v.cutLabel;
    if (v.caption !== undefined) s.caption = v.caption;

    cue('whoosh', hurry);
    this.render({ noAnim: hurry, sliceAnim: !hurry, revealedIds: revealedIds });
    if (hurry) return Promise.resolve();

    var self = this;
    return new Promise(function (resolve) {
      self.animResolve = resolve;
      self.schedule(function () {
        if (self.animResolve === resolve) {
          self.animResolve = null;
          resolve();
        }
      }, 480);
    });
  };

  PlaceBlocks.prototype.runGroup = function (v, hurry) {
    v = v || {};
    var self = this;
    var s = this.state;
    var groups = Array.isArray(v.groups) ? clone(v.groups) : [];
    if (!groups.length) return Promise.resolve();

    // Map each source block id to its destination group index & tone.
    var fromToGroup = {};
    groups.forEach(function (g, gIdx) {
      arr(g.from).forEach(function (fid) {
        fromToGroup[String(fid)] = { gIdx: gIdx, tone: g.tone || '' };
      });
    });

    // Preserve color-coded origin chips in the top source strip so the mapping stays readable after flight.
    var prevVisible = (s.blocks || []).filter(function (b) { return !b.hidden; });
    var nextSource = s.source ? clone(s.source) : null;
    if (v.source !== undefined) {
      nextSource = clone(v.source);
    } else if (v.keepSourceChips !== false && prevVisible.length >= 2) {
      var label = (nextSource && typeof nextSource === 'object' && nextSource.label) ? nextSource.label : '原数';
      nextSource = {
        label: label,
        chips: prevVisible.map(function (b) {
          var mapped = fromToGroup[String(b.id)];
          return {
            tex: b.tex,
            text: b.text,
            tone: (mapped && mapped.tone) || b.tone || ''
          };
        })
      };
    }

    var nextBlocks = groups.map(function (g) {
      var blk = {
        id: String(g.id),
        tex: g.tex,
        text: g.text,
        tag: g.tag,
        tone: g.tone,
        op: g.op,
        compact: !!g.compact,
        hidden: false
      };
      return blk;
    });

    var commitState = function () {
      s.mode = 'blocks';
      s.source = nextSource;
      s.blocks = nextBlocks;
      s.cutAfter = v.cutAfter !== undefined ? normCuts(v.cutAfter) : [];
      if (v.cutLabel !== undefined) s.cutLabel = v.cutLabel;
      if (v.caption !== undefined) s.caption = v.caption;
      s.kept = [];
      s.dismissed = [];
      s.highlighted = [];
      s.spotlighted = [];
    };

    var stage = this.root.querySelector('.lg-pb-stage');
    if (hurry || !stage || s.mode !== 'blocks') {
      commitState();
      this.render({ noAnim: true });
      return Promise.resolve();
    }

    // Measure live source tiles before re-rendering (scaled to stage-local coordinates).
    var stageRect = stage.getBoundingClientRect();
    var sx = stage.offsetWidth ? stageRect.width / stage.offsetWidth : 1;
    var sy = stage.offsetHeight ? stageRect.height / stage.offsetHeight : 1;
    var sources = [];
    groups.forEach(function (g, gIdx) {
      arr(g.from).forEach(function (fid, orderIdx) {
        var el = self.findById(fid);
        if (!el) return;
        var r = el.getBoundingClientRect();
        var cloneEl = el.cloneNode(true);
        cloneEl.removeAttribute('data-id');
        cloneEl.removeAttribute('data-tap-id');
        cloneEl.classList.add('lg-pb-fly');
        if (g.tone) cloneEl.setAttribute('data-tone', g.tone);
        sources.push({
          gIdx: gIdx,
          gId: String(g.id),
          tone: g.tone || '',
          orderIdx: orderIdx,
          cloneEl: cloneEl,
          sx: (r.left - stageRect.left + r.width / 2) / sx,
          sy: (r.top - stageRect.top + r.height / 2) / sy,
          w: r.width / sx,
          h: r.height / sy
        });
      });
    });

    if (!sources.length) {
      commitState();
      this.render({ noAnim: true });
      return Promise.resolve();
    }

    // Render destination group layout hidden so we can measure exact landing coordinates with zero snap.
    commitState();
    this.render({ noAnim: true });

    stage = this.root.querySelector('.lg-pb-stage');
    var fx = stage ? stage.querySelector('.lg-pb-fx') : null;
    if (!stage || !fx) return Promise.resolve();

    var newStageRect = stage.getBoundingClientRect();
    var nsx = stage.offsetWidth ? newStageRect.width / stage.offsetWidth : 1;
    var nsy = stage.offsetHeight ? newStageRect.height / stage.offsetHeight : 1;

    var destById = {};
    var destEls = [];
    stage.querySelectorAll('.lg-pb-row > *').forEach(function (child) {
      destEls.push(child);
      child.style.transition = 'none';
      child.style.opacity = '0';
      child.style.transform = 'scale(0.92)';
    });
    groups.forEach(function (g) {
      var el = self.findById(g.id);
      if (!el) return;
      var r = el.getBoundingClientRect();
      destById[String(g.id)] = {
        cx: (r.left - newStageRect.left + r.width / 2) / nsx,
        cy: (r.top - newStageRect.top + r.height / 2) / nsy
      };
    });

    // Build SVG guide arcs + ghost placeholders + flying tile clones starting at exact pre-flight positions.
    fx.innerHTML = '<svg class="lg-pb-fx-svg" aria-hidden="true"></svg>';
    var svg = fx.querySelector('.lg-pb-fx-svg');
    var paths = '';
    var ghosts = [];
    var flyers = [];

    var toneStroke = function (tone) {
      if (tone === 'amber') return 'var(--th-alert)';
      if (tone === 'teal') return 'var(--th-wood-a)';
      if (tone === 'good') return 'var(--th-glass-right)';
      if (tone === 'wrong') return 'var(--th-wrong)';
      return 'var(--th-accent)';
    };

    sources.forEach(function (src) {
      var dst = destById[src.gId];
      if (!dst) return;
      // Separate group flight arcs vertically so alternating streams never collide in mid-air.
      var arcLift = src.gIdx % 2 === 0 ? -36 : 32;
      var ctrlX = (src.sx + dst.cx) / 2;
      var ctrlY = (src.sy + dst.cy) / 2 + arcLift;

      paths += '<path d="M ' + src.sx.toFixed(1) + ' ' + src.sy.toFixed(1) +
        ' Q ' + ctrlX.toFixed(1) + ' ' + ctrlY.toFixed(1) + ' ' +
        dst.cx.toFixed(1) + ' ' + dst.cy.toFixed(1) +
        '" fill="none" stroke="' + toneStroke(src.tone) +
        '" stroke-width="2.2" stroke-dasharray="5 4" opacity="0.58"/>';

      var ghost = document.createElement('div');
      ghost.className = 'lg-pb-ghost';
      if (src.tone) ghost.setAttribute('data-tone', src.tone);
      ghost.style.left = src.sx.toFixed(1) + 'px';
      ghost.style.top = src.sy.toFixed(1) + 'px';
      ghost.style.width = src.w.toFixed(1) + 'px';
      ghost.style.height = src.h.toFixed(1) + 'px';
      fx.appendChild(ghost);
      ghosts.push(ghost);

      var fl = src.cloneEl;
      fl.style.width = src.w.toFixed(1) + 'px';
      fl.style.left = src.sx.toFixed(1) + 'px';
      fl.style.top = src.sy.toFixed(1) + 'px';
      fl.style.transform = 'translate(-50%, -50%) scale(1)';
      fl.style.opacity = '1';
      fx.appendChild(fl);
      flyers.push({
        node: fl,
        sx: src.sx,
        sy: src.sy,
        cx: ctrlX,
        cy: ctrlY,
        tx: dst.cx,
        ty: dst.cy,
        arcLift: arcLift,
        stagger: Math.min(0.12, src.orderIdx * 0.035)
      });
    });
    svg.innerHTML = paths;
    svg.style.opacity = '0';

    cue('whoosh', false);

    return new Promise(function (resolve) {
      self.animResolve = resolve;
      var dur = v.duration || 840;
      var start = performance.now();

      var finish = function () {
        self.raf = 0;
        fx.innerHTML = '';
        destEls.forEach(function (child) {
          child.style.transition = '';
          child.style.opacity = '';
          child.style.transform = '';
        });
        cue('sparkle', false);
        if (self.animResolve === resolve) {
          self.animResolve = null;
          resolve();
        }
      };

      var step = function (now) {
        if (self.animResolve !== resolve) return;
        var raw = Math.min(1, (now - start) / dur);

        // SVG guide curves fade in during peel and fade out on landing.
        var svgOp = raw < 0.16 ? raw / 0.16 : raw > 0.78 ? (1 - raw) / 0.22 : 1;
        svg.style.opacity = String(Math.max(0, Math.min(1, svgOp)));

        // Ghost placeholders gently fade out as tiles land.
        var ghostOp = raw > 0.65 ? Math.max(0, 1 - (raw - 0.65) / 0.35) : 1;
        ghosts.forEach(function (g) { g.style.opacity = String(ghostOp); });

        // Quadratic Bezier peel-and-fly for every source tile.
        flyers.forEach(function (fl) {
          var local = Math.max(0, Math.min(1, (raw - fl.stagger) / (1 - fl.stagger)));
          if (local < 0.18) {
            // Phase 1: peel & lift slightly in arc direction.
            var p = easeInOut(local / 0.18);
            var liftY = (fl.arcLift < 0 ? -8 : 8) * p;
            var sc = lerp(1, 1.08, p);
            fl.node.style.left = fl.sx.toFixed(1) + 'px';
            fl.node.style.top = (fl.sy + liftY).toFixed(1) + 'px';
            fl.node.style.transform = 'translate(-50%, -50%) scale(' + sc.toFixed(3) + ')';
            fl.node.style.opacity = '1';
          } else {
            // Phase 2: curved flight straight into target bucket.
            var t = easeInOut((local - 0.18) / 0.82);
            var inv = 1 - t;
            var x = inv * inv * fl.sx + 2 * inv * t * fl.cx + t * t * fl.tx;
            var y = inv * inv * fl.sy + 2 * inv * t * fl.cy + t * t * fl.ty;
            var sc2 = lerp(1.08, 0.78, t);
            var op = local > 0.78 ? Math.max(0, 1 - (local - 0.78) / 0.22) : 1;
            fl.node.style.left = x.toFixed(1) + 'px';
            fl.node.style.top = y.toFixed(1) + 'px';
            fl.node.style.transform = 'translate(-50%, -50%) scale(' + sc2.toFixed(3) + ')';
            fl.node.style.opacity = String(op);
          }
        });

        // Phase 3: destination group boxes smoothly materialize as tiles arrive.
        var landU = raw > 0.68 ? easeInOut((raw - 0.68) / 0.32) : 0;
        var destSc = lerp(0.92, 1, landU);
        destEls.forEach(function (child) {
          child.style.opacity = String(landU);
          child.style.transform = 'scale(' + destSc.toFixed(3) + ')';
        });

        if (raw < 1) {
          self.raf = requestAnimationFrame(step);
        } else {
          finish();
        }
      };

      self.raf = requestAnimationFrame(step);
    });
  };

  PlaceBlocks.prototype.runBundle = function (v, hurry) {
    v = v || {};
    var self = this;
    var s = this.state;
    var ids = arr(v.ids).map(String);
    var result = v.result ? clone(v.result) : null;

    var applyEnd = function (animatePop) {
      if (result) {
        var firstIdx = -1;
        var nextBlocks = [];
        s.blocks.forEach(function (b) {
          var bid = String(b.id);
          if (ids.indexOf(bid) >= 0) {
            if (firstIdx < 0) {
              firstIdx = nextBlocks.length;
              result.hidden = false;
              nextBlocks.push(result);
            }
          } else {
            nextBlocks.push(b);
          }
        });
        if (firstIdx < 0) {
          result.hidden = false;
          nextBlocks.push(result);
        }
        s.blocks = nextBlocks;
      }
      if (v.cutAfter !== undefined) s.cutAfter = normCuts(v.cutAfter);
      else s.cutAfter = [];
      if (v.caption !== undefined) s.caption = v.caption;
      s.kept = s.kept.filter(function (id) { return ids.indexOf(id) < 0; });
      s.dismissed = s.dismissed.filter(function (id) { return ids.indexOf(id) < 0; });
      s.highlighted = [];
      s.spotlighted = [];
      self.render({ noAnim: !animatePop, bundleInId: animatePop && result ? result.id : null });
    };

    var stage = this.root.querySelector('.lg-pb-stage');
    var fx = stage ? stage.querySelector('.lg-pb-fx') : null;
    if (hurry || !stage || !fx || s.mode !== 'blocks' || !ids.length || !result) {
      applyEnd(false);
      return Promise.resolve();
    }

    var stageRect = stage.getBoundingClientRect();
    var sx = stage.offsetWidth ? stageRect.width / stage.offsetWidth : 1;
    var sy = stage.offsetHeight ? stageRect.height / stage.offsetHeight : 1;
    var sources = [];
    ids.forEach(function (id) {
      var el = self.findById(id);
      if (!el) return;
      var r = el.getBoundingClientRect();
      sources.push({
        el: el,
        cx: (r.left - stageRect.left + r.width / 2) / sx,
        cy: (r.top - stageRect.top + r.height / 2) / sy,
        w: r.width / sx,
        h: r.height / sy
      });
    });

    if (!sources.length) {
      applyEnd(true);
      return Promise.resolve();
    }

    var midX = sources.reduce(function (a, b) { return a + b.cx; }, 0) / sources.length;
    var midY = sources.reduce(function (a, b) { return a + b.cy; }, 0) / sources.length;

    sources.forEach(function (src) { src.el.classList.add('lg-pb-bundling'); });
    cue('whoosh', false);

    return new Promise(function (resolve) {
      self.animResolve = resolve;
      self.schedule(function () {
        if (self.animResolve !== resolve) return;
        fx.innerHTML = '<svg class="lg-pb-fx-svg" aria-hidden="true"></svg>';
        var svg = fx.querySelector('.lg-pb-fx-svg');
        var paths = '';
        var flyers = [];

        sources.forEach(function (src) {
          src.el.style.opacity = '0.12';
          paths += '<path d="M ' + src.cx.toFixed(1) + ' ' + src.cy.toFixed(1) + ' Q ' +
            ((src.cx + midX) / 2).toFixed(1) + ' ' + (Math.min(src.cy, midY) - 24).toFixed(1) + ' ' +
            midX.toFixed(1) + ' ' + midY.toFixed(1) +
            '" fill="none" stroke="var(--th-accent)" stroke-width="2.5" stroke-dasharray="5 4" opacity="0.78"/>';

          var cloneEl = src.el.cloneNode(true);
          cloneEl.removeAttribute('data-id');
          cloneEl.removeAttribute('data-tap-id');
          cloneEl.classList.remove('lg-pb-bundling');
          cloneEl.classList.add('lg-pb-fly');
          cloneEl.style.opacity = '1';
          cloneEl.style.width = src.w.toFixed(1) + 'px';
          cloneEl.style.left = src.cx.toFixed(1) + 'px';
          cloneEl.style.top = src.cy.toFixed(1) + 'px';
          cloneEl.style.transform = 'translate(-50%, -50%)';
          fx.appendChild(cloneEl);
          flyers.push({ node: cloneEl, sx: src.cx, sy: src.cy });
        });
        svg.innerHTML = paths;

        var burst = document.createElement('div');
        burst.className = 'lg-pb-burst';
        burst.style.left = midX.toFixed(1) + 'px';
        burst.style.top = midY.toFixed(1) + 'px';
        burst.style.opacity = '0';
        burst.style.transform = 'translate(-50%, -50%) scale(0.4)';
        fx.appendChild(burst);

        var dur = v.duration || 620;
        var start = performance.now();
        var step = function (now) {
          var raw = Math.min(1, (now - start) / dur);
          var u = easeInOut(raw);
          flyers.forEach(function (fl) {
            var x = lerp(fl.sx, midX, u);
            var y = lerp(fl.sy, midY, u) - Math.sin(u * Math.PI) * 18;
            var sc = lerp(1, 0.72, u);
            fl.node.style.left = x.toFixed(1) + 'px';
            fl.node.style.top = y.toFixed(1) + 'px';
            fl.node.style.transform = 'translate(-50%, -50%) scale(' + sc.toFixed(2) + ')';
            fl.node.style.opacity = String(Math.max(0.1, 1 - Math.max(0, (u - 0.72) / 0.28)));
          });
          if (raw > 0.65) {
            var bu = (raw - 0.65) / 0.35;
            burst.style.opacity = String((1 - bu) * 0.9);
            burst.style.transform = 'translate(-50%, -50%) scale(' + lerp(0.5, 2.5, bu).toFixed(2) + ')';
          }
          if (raw < 1) {
            self.raf = requestAnimationFrame(step);
          } else {
            self.raf = 0;
            cue('sparkle', false);
            applyEnd(true);
            self.schedule(function () {
              if (self.animResolve === resolve) {
                self.animResolve = null;
                resolve();
              }
            }, 340);
          }
        };
        self.raf = requestAnimationFrame(step);
      }, 220);
    });
  };

  PlaceBlocks.prototype.runBound = function (v, hurry) {
    v = v || {};
    var s = this.state;
    s.mode = 'bound';
    if (!s.bound) s.bound = normalizeBound({});
    var prevLow = s.bound.showLow;
    var prevHigh = s.bound.showHigh;
    var prevVerdict = s.bound.showVerdict;

    if (v.low !== undefined) s.bound.low = clone(v.low);
    if (v.target !== undefined) s.bound.target = clone(v.target);
    if (v.high !== undefined) s.bound.high = clone(v.high);
    if (v.lowNote !== undefined) s.bound.lowNote = v.lowNote;
    if (v.highNote !== undefined) s.bound.highNote = v.highNote;
    if (v.targetNote !== undefined) s.bound.targetNote = v.targetNote;
    if (v.verdict !== undefined) s.bound.verdict = clone(v.verdict);
    if (v.showLow !== undefined) s.bound.showLow = !!v.showLow;
    if (v.showHigh !== undefined) s.bound.showHigh = !!v.showHigh;
    if (v.showVerdict !== undefined) s.bound.showVerdict = !!v.showVerdict;
    if (v.caption !== undefined) s.caption = v.caption;

    var newLow = !prevLow && s.bound.showLow;
    var newHigh = !prevHigh && s.bound.showHigh;
    var newVerdict = !prevVerdict && s.bound.showVerdict;

    if (newVerdict) cue('sparkle', hurry);
    else if (newLow || newHigh) cue('branch', hurry);

    this.render({ noAnim: hurry, newLow: newLow, newHigh: newHigh, newVerdict: newVerdict });
    if (hurry) return Promise.resolve();

    var self = this;
    return new Promise(function (resolve) {
      self.animResolve = resolve;
      self.schedule(function () {
        if (self.animResolve === resolve) {
          self.animResolve = null;
          resolve();
        }
      }, 420);
    });
  };

  PlaceBlocks.prototype.call = function (name, v, ctx) {
    var hurry = !!(ctx && ctx.hurry);
    if (name === 'positions.rect') {
      var target = v ? this.findById(v) : this.root;
      if (!target) return null;
      var r = target.getBoundingClientRect();
      return r.width > 0 && r.height > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
    }

    this.cancelAnim();

    if (name === 'blocks.load') {
      this.state = defaultState(v || {});
      this.render({ noAnim: true });
      return;
    }
    if (name === 'blocks.slice') {
      return this.runSlice(v, hurry);
    }
    if (name === 'blocks.group') {
      return this.runGroup(v, hurry);
    }
    if (name === 'blocks.bundle') {
      return this.runBundle(v, hurry);
    }
    if (name === 'blocks.bound') {
      return this.runBound(v, hurry);
    }
    if (name === 'blocks.check') {
      v = v || {};
      var s = this.state;
      if (v.clear) {
        s.kept = [];
        s.dismissed = [];
      }
      var keepIds = arr(v.keep).map(String);
      var dropIds = arr(v.dismiss).map(String);
      keepIds.forEach(function (id) {
        s.dismissed = s.dismissed.filter(function (x) { return x !== id; });
        if (s.kept.indexOf(id) < 0) s.kept.push(id);
      });
      dropIds.forEach(function (id) {
        s.kept = s.kept.filter(function (x) { return x !== id; });
        if (s.dismissed.indexOf(id) < 0) s.dismissed.push(id);
      });
      if (v.caption !== undefined) s.caption = v.caption;
      if (dropIds.length && !keepIds.length) cue('drop', hurry);
      else if (keepIds.length || dropIds.length) cue('sparkle', hurry);
      this.render({ noAnim: hurry });
      return;
    }
    if (name === 'point.highlight') {
      this.state.highlighted = arr(v).map(String);
      this.state.spotlighted = [];
      this.render({ noAnim: true });
      return;
    }
    if (name === 'point.spotlight') {
      this.state.spotlighted = arr(v).map(String);
      this.state.highlighted = [];
      this.render({ noAnim: true });
      return;
    }
    if (name === 'point.clear') {
      this.state.highlighted = [];
      this.state.spotlighted = [];
      this.render({ noAnim: true });
      return;
    }
    throw new Error('place-blocks: ' + name);
  };

  LessonComponents.register('place-blocks', {
    interfaces: ['blocks', 'point', 'positions'],
    fluid: true,
    create: function (host, input, env) {
      return new PlaceBlocks(host, input, env);
    }
  });
})();
