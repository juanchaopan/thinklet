/* ============================================================
   logic/equation-system — Stacked equation system board with crisp
   left brace, 60fps intuitive visual-flow animations for derived rows
   (source spotlight -> curved flow ribbons -> converging halo -> calm
   arrival), sequential multi-beat bracket substitution flights, and
   stamped solution verdicts. Zero dependency on music/.
   ============================================================ */
(function () {
  var MIN_K = 0.7;
  var uidSeq = 0;

  var BRACE_SVG =
    '<svg class="lg-es-brace-svg" viewBox="0 0 24 100" preserveAspectRatio="none" aria-hidden="true">' +
    '<path class="lg-es-brace-path" d="M 21 3 C 11 3, 12 10, 12 22 L 12 39 C 12 46, 9 50, 3 50 C 9 50, 12 54, 12 61 L 12 78 C 12 90, 11 97, 21 97"/>' +
    '</svg>';

  function clamp01(t) {
    return Math.max(0, Math.min(1, t));
  }
  function easeOut(t) {
    var x = clamp01(t);
    return 1 - Math.pow(1 - x, 3);
  }
  function easeInOut(t) {
    var x = clamp01(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }
  function quad(p0, p1, p2, t) {
    var u = 1 - t;
    return u * u * p0 + 2 * u * t * p1 + t * t * p2;
  }
  function clone(v) {
    return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  }
  function arr(v) {
    return v === undefined || v === null ? [] : [].concat(v);
  }
  function esc(t) {
    return window.LessonMath ? LessonMath.esc(t) : String(t === undefined || t === null ? '' : t);
  }
  function texHtml(tex) {
    return window.LessonMath ? LessonMath.render(tex, false) : esc(tex);
  }
  function rich(text) {
    return window.LessonMath ? LessonMath.richHtml(text) : esc(text);
  }
  function mathOrRich(str) {
    var s = String(str === undefined || str === null ? '' : str);
    if (!s) return '';
    if (s.indexOf('$') >= 0) return rich(s);
    return texHtml(s);
  }
  function cue(kind, hurry) {
    if (!hurry && window.Sound && Sound.cue) Sound.cue(kind);
  }

  function formatSubLeft(pair) {
    var f = String(pair.from || '');
    var v = pair.value !== undefined && pair.value !== null ? String(pair.value) : '';
    if (!v) return mathOrRich(f);
    if (v.indexOf('=') >= 0) return mathOrRich(v);
    if (f.indexOf('=') >= 0) return mathOrRich(f);
    return texHtml(f + ' = ' + v);
  }
  function formatSubRight(pair) {
    var t = String(pair.to || '');
    var v = pair.value !== undefined && pair.value !== null ? String(pair.value) : '';
    if (!v || t.indexOf('=') >= 0 || v.indexOf('=') >= 0) return mathOrRich(t);
    var wrapped = /^[a-zA-Z0-9_]+$/.test(t.trim()) ? t : '(' + t + ')';
    return texHtml(wrapped + ' = ' + v);
  }

  function pairKey(pair, idx) {
    return pair && pair.id !== undefined && pair.id !== null ? String(pair.id) : 'sub-' + idx;
  }

  function makeState(src) {
    var v = src || {};
    var eqs = clone(v.equations || []);
    var revealedEq = [];
    eqs.forEach(function (eq) {
      if (eq && !eq.hidden) revealedEq.push(String(eq.id));
    });
    var sub = v.substitution ? clone(v.substitution) : null;
    var revealedSub = [];
    if (sub && Array.isArray(sub.pairs)) {
      sub.pairs.forEach(function (p, idx) {
        if (p && !p.hidden) revealedSub.push(pairKey(p, idx));
      });
    }
    return {
      title: v.title !== undefined ? v.title : '',
      badge: v.badge || '',
      brace: v.brace !== false,
      equations: eqs,
      revealedEq: revealedEq,
      substitution: sub,
      revealedSub: revealedSub,
      verdict: v.verdict ? (typeof v.verdict === 'string' ? { text: v.verdict } : clone(v.verdict)) : null,
      caption: v.caption || '',
      highlighted: [],
      spotlight: false,
      sources: [],
      kept: [],
      activeGroups: []
    };
  }

  function EquationSystem(host, input, env) {
    LessonComponents.Base.call(this);
    this.uid = 'es' + (++uidSeq);
    this.host = host;
    this.env = env || {};
    this.initial = clone(input || {});
    this.state = makeState(input);
    this.raf = 0;
    this.timer = 0;
    this.pendingResolve = null;

    this.root = document.createElement('div');
    this.root.className = 'lg-es';
    if (window.Sound && Sound.pressable) Sound.pressable(this.root);
    host.appendChild(this.root);

    this.onKey = this.handleDocKey.bind(this);
    document.addEventListener('keydown', this.onKey);
    this.render(false);
  }
  EquationSystem.prototype = Object.create(LessonComponents.Base.prototype);

  // Clears stale document listeners automatically once the component unmounts.
  EquationSystem.prototype.handleDocKey = function (ev) {
    if (!this.root.isConnected) {
      document.removeEventListener('keydown', this.onKey);
      return;
    }
    if (ev.key === 'Escape' && this.root.contains(document.activeElement)) {
      if (this.state.highlighted.length || this.state.spotlight) {
        this.state.highlighted = [];
        this.state.spotlight = false;
        this.render(false);
      }
    }
  };

  EquationSystem.prototype.cancelAnim = function () {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.timer) clearTimeout(this.timer);
    this.timer = 0;
    this.root.classList.remove('lg-es-animating');
    var fx = this.root.querySelector('.lg-es-fx');
    if (fx) fx.innerHTML = '<svg class="lg-es-fx-svg" aria-hidden="true"></svg>';
    if (this.pendingResolve) {
      var r = this.pendingResolve;
      this.pendingResolve = null;
      r();
    }
  };

  EquationSystem.prototype.stop = function () {
    this.cancelAnim();
    // Ensure any mid-animation concealed targets are restored cleanly to full visibility.
    this.root.querySelectorAll('.lg-es-row, .lg-es-sub-card, .lg-es-verdict, .lg-es-sub-from, .lg-es-sub-bridge, .lg-es-sub-to, .lg-es-sub-res, .lg-es-sub-note').forEach(function (el) {
      el.style.opacity = '';
      el.style.transform = '';
    });
  };

  EquationSystem.prototype.fit = function (view) {
    var r = this.root;
    r.style.setProperty('--lg-esk', '1');
    if (!view) return;
    if (view.height && r.offsetHeight > view.height) {
      var k = Math.max(MIN_K, view.height / r.offsetHeight);
      r.style.setProperty('--lg-esk', k.toFixed(3));
    }
  };

  EquationSystem.prototype.getState = function () {
    return clone(this.state);
  };

  // Instant animation-free restoration for scene jumps and rewinds.
  EquationSystem.prototype.setState = function (s) {
    this.stop();
    if (s && typeof s === 'object') {
      this.state = clone(s);
    }
    this.render(true);
  };

  EquationSystem.prototype.addUnique = function (list, items) {
    arr(items).forEach(function (x) {
      var k = String(x);
      if (list.indexOf(k) < 0) list.push(k);
    });
  };

  EquationSystem.prototype.has = function (list, id) {
    return Array.isArray(list) && list.indexOf(String(id)) >= 0;
  };

  EquationSystem.prototype.findById = function (id) {
    var key = String(id);
    var nodes = this.root.querySelectorAll('[data-id]');
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].dataset.id === key) return nodes[i];
    }
    return null;
  };

  EquationSystem.prototype.boxInRoot = function (el) {
    if (!el) return null;
    var rr = this.root.getBoundingClientRect();
    var r = el.getBoundingClientRect();
    if (!rr.width || !r.width) return null;
    var sx = this.root.offsetWidth ? rr.width / this.root.offsetWidth : 1;
    var sy = this.root.offsetHeight ? rr.height / this.root.offsetHeight : 1;
    return {
      l: (r.left - rr.left) / sx,
      r: (r.right - rr.left) / sx,
      t: (r.top - rr.top) / sy,
      b: (r.bottom - rr.top) / sy,
      w: r.width / sx,
      h: r.height / sy,
      cx: (r.left - rr.left + r.width / 2) / sx,
      cy: (r.top - rr.top + r.height / 2) / sy
    };
  };

  EquationSystem.prototype.findSlot = function (slotId) {
    if (!slotId) return null;
    var key = String(slotId);
    var nodes = this.root.querySelectorAll('[data-slot]');
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].dataset.slot === key) return nodes[i];
    }
    return null;
  };

  EquationSystem.prototype.formulaHtml = function (eq) {
    var self = this;
    if (Array.isArray(eq.parts) && eq.parts.length) {
      return '<span class="lg-es-parts">' + eq.parts.map(function (pt) {
        var content = pt.tex ? texHtml(pt.tex) : rich(pt.text || '');
        if (pt.slot) {
          var grp = pt.group || 'a';
          var on = self.has(self.state.activeGroups, grp) || self.has(self.state.activeGroups, pt.slot);
          return '<span class="lg-es-slot' + (on ? ' lg-es-slot-on' : '') + '" data-slot="' + esc(pt.slot) + '" data-group="' + esc(grp) + '">' + content + '</span>';
        }
        return '<span class="lg-es-part lg-es-part-skel">' + content + '</span>';
      }).join('') + '</span>';
    }
    return eq.tex ? texHtml(eq.tex) : rich(eq.text || '');
  };

  EquationSystem.prototype.rowHtml = function (eq, isDerived) {
    var s = this.state;
    var id = String(eq.id);
    var isLit = this.has(s.highlighted, id);
    var isSource = this.has(s.sources, id);
    var isKept = this.has(s.kept, id);
    var isDim = s.spotlight && s.highlighted.length > 0 && !isLit;
    var hasActiveSlots = Array.isArray(eq.parts) && s.activeGroups && s.activeGroups.length > 0;

    var cls = 'lg-es-row' +
      (isDerived ? ' lg-es-is-derived' : '') +
      (hasActiveSlots ? ' lg-es-has-slots' : '') +
      (isLit ? ' lg-es-lit' : '') +
      (isSource ? ' lg-es-source' : '') +
      (isKept ? ' lg-es-kept' : '') +
      (isDim ? ' lg-es-dim' : '');

    var toneAttr = eq.tone ? ' data-tone="' + esc(eq.tone) + '"' : '';
    var formula = this.formulaHtml(eq);

    return '<button type="button" class="' + cls + '" data-id="' + esc(id) + '" data-tap="' + esc(id) + '"' + toneAttr + '>' +
      (eq.opBadge ? '<span class="lg-es-op">' + rich(eq.opBadge) + '</span>' : '') +
      (eq.tag ? '<span class="lg-es-tag">' + rich(eq.tag) + '</span>' : '') +
      '<span class="lg-es-formula">' + formula + '</span>' +
      (eq.note ? '<span class="lg-es-note">' + rich(eq.note) + '</span>' : '') +
      '</button>';
  };

  EquationSystem.prototype.render = function (instant) {
    var self = this;
    var s = this.state;
    this.root.classList.toggle('lg-es-still', !!instant);

    var html = '';
    if (s.title || s.badge) {
      html += '<div class="lg-es-head">' +
        (s.title ? '<div class="lg-es-title">◆ ' + rich(s.title) + '</div>' : '<div></div>') +
        (s.badge ? '<div class="lg-es-badge">' + rich(s.badge) + '</div>' : '') +
        '</div>';
    }

    var primary = [];
    var derived = [];
    (s.equations || []).forEach(function (eq) {
      if (!eq) return;
      var id = String(eq.id);
      if (eq.hidden && !self.has(s.revealedEq, id)) return;
      var asDerived = eq.inBrace ? false : !!(eq.derived || eq.opBadge);
      if (asDerived) derived.push(eq);
      else primary.push(eq);
    });

    html += '<div class="lg-es-board" data-id="board">';
    if (primary.length) {
      var rows = primary.map(function (eq) { return self.rowHtml(eq, false); }).join('');
      if (s.brace && primary.length >= 2) {
        html += '<div class="lg-es-braced">' +
          '<div class="lg-es-brace">' + BRACE_SVG + '</div>' +
          '<div class="lg-es-stack">' + rows + '</div>' +
          '</div>';
      } else {
        html += '<div class="lg-es-stack">' + rows + '</div>';
      }
    }
    if (derived.length) {
      html += '<div class="lg-es-derived">' +
        derived.map(function (eq) { return self.rowHtml(eq, true); }).join('') +
        '</div>';
    }
    html += '</div>';

    // Overall bracket substitution panel
    if (s.substitution && Array.isArray(s.substitution.pairs) && s.substitution.pairs.length) {
      var visiblePairs = [];
      s.substitution.pairs.forEach(function (pair, idx) {
        if (!pair) return;
        var key = pairKey(pair, idx);
        if (pair.hidden && !self.has(s.revealedSub, key)) return;
        visiblePairs.push({ pair: pair, key: key });
      });
      if (visiblePairs.length) {
        html += '<div class="lg-es-sub" data-id="substitution">' +
          '<div class="lg-es-sub-head">' + rich(s.substitution.title || '整体括号替换对应') + '</div>' +
          '<div class="lg-es-sub-grid">' +
          visiblePairs.map(function (entry) {
            var p = entry.pair, key = entry.key;
            var isLit = self.has(s.highlighted, key);
            var isDim = s.spotlight && s.highlighted.length > 0 && !isLit;
            var cls = 'lg-es-sub-card' +
              (isLit ? ' lg-es-lit' : '') +
              (isDim ? ' lg-es-dim' : '');
            var grpAttr = p.group ? ' data-group="' + esc(p.group) + '"' : '';
            return '<button type="button" class="' + cls + '" data-id="' + esc(key) + '" data-tap="' + esc(key) + '"' + grpAttr + '>' +
              '<span class="lg-es-sub-from">' + formatSubLeft(p) + '</span>' +
              '<span class="lg-es-sub-bridge" aria-hidden="true">→</span>' +
              '<span class="lg-es-sub-to">' + formatSubRight(p) + '</span>' +
              (p.result ? '<span class="lg-es-sub-res">' + mathOrRich(p.result) + '</span>' : '') +
              (p.note ? '<span class="lg-es-sub-note">' + rich(p.note) + '</span>' : '') +
              '</button>';
          }).join('') +
          '</div></div>';
      }
    }

    // Final stamped solution card
    if (s.verdict && (s.verdict.text || s.verdict.tex)) {
      var vBody = s.verdict.tex ? texHtml(s.verdict.tex) : rich(s.verdict.text);
      html += '<div class="lg-es-verdict" data-id="verdict">' +
        '<span class="lg-es-verdict-seal">✓ 解得</span>' +
        '<span class="lg-es-verdict-body">' + vBody + '</span>' +
        '</div>';
    }

    if (s.caption) {
      html += '<div class="lg-es-caption">' + rich(s.caption) + '</div>';
    }

    html += '<div class="lg-es-fx"><svg class="lg-es-fx-svg" aria-hidden="true"></svg></div>';

    this.root.innerHTML = html;
    this.bindDom();

    if (instant) {
      void this.root.offsetWidth;
      this.root.classList.remove('lg-es-still');
    }
  };

  EquationSystem.prototype.bindDom = function () {
    var self = this;
    this.root.querySelectorAll('[data-tap]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        self.emit({ name: 'system.tap', id: btn.dataset.tap });
      });
    });
  };

  // Calm 3-beat physical flow animation for system.derive (~1550ms):
  // Beat 1: spotlight source row(s) + draw curved SVG path + pop operation badge
  // Beat 2: glowing ribbons fly from source equation(s) down along the curve & converge
  // Beat 3: new derived row blooms smoothly into its exact pre-measured slot while overlay fades out
  EquationSystem.prototype.animateDerive = function (newlyIds, fromIds, opLabel, duration) {
    var self = this;
    var fx = this.root.querySelector('.lg-es-fx');
    var svg = fx ? fx.querySelector('.lg-es-fx-svg') : null;
    var targetEls = newlyIds.map(function (id) { return self.findById(id); }).filter(Boolean);
    if (!fx || !svg || !targetEls.length) return Promise.resolve();

    var primaryTarget = targetEls[0];
    var dstBox = this.boxInRoot(primaryTarget);
    if (!dstBox) return Promise.resolve();

    var srcEntries = (fromIds || []).map(function (id) {
      var el = self.findById(id);
      var b = self.boxInRoot(el);
      if (!el || !b) return null;
      var tagEl = el.querySelector('.lg-es-tag');
      var formEl = el.querySelector('.lg-es-formula');
      return {
        el: el,
        box: b,
        html: (tagEl ? '<span class="lg-es-tag">' + tagEl.innerHTML + '</span>' : '') +
              (formEl ? formEl.innerHTML : el.innerHTML)
      };
    }).filter(Boolean);

    // Conceal newly revealed rows in place so board layout is already settled (0.0px jump on finish)
    this.root.classList.add('lg-es-animating');
    targetEls.forEach(function (el) {
      el.style.opacity = '0';
      el.style.transform = 'scale(0.95)';
    });

    var arrId = this.uid + '-arr';
    var svgHtml = '<defs><marker id="' + arrId + '" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto">' +
      '<path d="M0,1 L9,5 L0,9 z" fill="var(--th-accent)"/></marker></defs>';

    var flyers = [];
    var midX = dstBox.cx;
    var midY = dstBox.cy;

    srcEntries.forEach(function (entry, idx) {
      var sx = entry.box.cx;
      var sy = entry.box.cy;
      var bow = srcEntries.length > 1 ? (idx === 0 ? -115 : 115) : 56;
      var cx = (sx + midX) / 2 + bow;
      var cy = (sy + midY) / 2;
      svgHtml += '<path class="lg-es-flow-path" d="M ' + sx.toFixed(1) + ' ' + sy.toFixed(1) +
        ' Q ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + midX.toFixed(1) + ' ' + (dstBox.t + 6).toFixed(1) +
        '" fill="none" stroke="var(--th-accent)" stroke-width="2.5" stroke-dasharray="6 5" marker-end="url(#' + arrId + ')" opacity="0.88"/>';

      var rib = document.createElement('div');
      rib.className = 'lg-es-fly-ribbon' + (idx % 2 === 1 ? ' lg-es-fly-amber' : '');
      rib.innerHTML = entry.html;
      rib.style.left = sx.toFixed(1) + 'px';
      rib.style.top = sy.toFixed(1) + 'px';
      rib.style.opacity = '0';
      rib.style.transform = 'translate(-50%, -50%) scale(0.92)';
      fx.appendChild(rib);
      flyers.push({ node: rib, sx: sx, sy: sy, cx: cx, cy: cy, dx: midX, dy: midY });
    });
    svg.innerHTML = svgHtml;
    svg.style.opacity = '0';

    var opEl = null;
    if (opLabel && srcEntries.length) {
      opEl = document.createElement('div');
      opEl.className = 'lg-es-fly-op';
      opEl.innerHTML = rich(opLabel);
      opEl.style.left = (dstBox.l + 44).toFixed(1) + 'px';
      opEl.style.top = (dstBox.t - 4).toFixed(1) + 'px';
      opEl.style.opacity = '0';
      opEl.style.transform = 'translate(-50%, -50%) scale(0.7)';
      fx.appendChild(opEl);
    }

    var halo = document.createElement('div');
    halo.className = 'lg-es-fly-halo';
    halo.style.left = midX.toFixed(1) + 'px';
    halo.style.top = midY.toFixed(1) + 'px';
    halo.style.opacity = '0';
    fx.appendChild(halo);

    var dur = duration || 1850;
    var start = performance.now();
    var sparked = false;

    return new Promise(function (resolve) {
      self.pendingResolve = resolve;
      var step = function (now) {
        var raw = clamp01((now - start) / dur);

        // Beat 1 (0.00 -> 0.28): draw flow paths & show operation badge while source rows glow
        var pathIn = easeOut(clamp01(raw / 0.24));
        var pathOut = 1 - clamp01((raw - 0.74) / 0.24);
        svg.style.opacity = String(Math.min(pathIn, pathOut));

        if (opEl) {
          var opIn = easeOut(clamp01((raw - 0.08) / 0.18));
          var opOut = 1 - clamp01((raw - 0.70) / 0.24);
          opEl.style.opacity = String(Math.min(opIn, opOut));
          opEl.style.transform = 'translate(-50%, -50%) scale(' + lerp(0.75, 1.04, opIn).toFixed(3) + ')';
        }

        // Beat 2 (0.20 -> 0.72): formula ribbons glide smoothly along curves into the target slot
        var flyU = easeInOut(clamp01((raw - 0.20) / 0.50));
        flyers.forEach(function (fl) {
          var x = quad(fl.sx, fl.cx, fl.dx, flyU);
          var y = quad(fl.sy, fl.cy, fl.dy, flyU);
          var fIn = easeOut(clamp01((raw - 0.16) / 0.14));
          var fOut = 1 - clamp01((raw - 0.58) / 0.18);
          fl.node.style.left = x.toFixed(1) + 'px';
          fl.node.style.top = y.toFixed(1) + 'px';
          fl.node.style.opacity = String(Math.min(fIn, fOut) * 0.92);
          fl.node.style.transform = 'translate(-50%, -50%) scale(' + lerp(0.92, 0.74, flyU).toFixed(3) + ')';
        });

        // Beat 3 (0.58 -> 0.98): convergence halo pulses & new row blooms smoothly into exact place
        if (raw > 0.56) {
          if (!sparked) { sparked = true; cue('sparkle', false); }
          var hu = easeOut(clamp01((raw - 0.56) / 0.36));
          halo.style.opacity = String(Math.sin(hu * Math.PI) * 0.85);
          halo.style.transform = 'translate(-50%, -50%) scale(' + lerp(0.5, 2.4, hu).toFixed(2) + ')';
        }
        var rowU = easeOut(clamp01((raw - 0.60) / 0.36));
        targetEls.forEach(function (el) {
          el.style.opacity = String(rowU);
          el.style.transform = 'scale(' + lerp(0.95, 1, rowU).toFixed(3) + ')';
        });

        if (raw < 1) {
          self.raf = requestAnimationFrame(step);
        } else {
          self.raf = 0;
          self.root.classList.remove('lg-es-animating');
          targetEls.forEach(function (el) {
            el.style.opacity = '';
            el.style.transform = '';
          });
          fx.innerHTML = '<svg class="lg-es-fx-svg" aria-hidden="true"></svg>';
          if (self.pendingResolve === resolve) {
            self.pendingResolve = null;
            resolve();
          }
        }
      };
      self.raf = requestAnimationFrame(step);
    });
  };

  // Calm slot-to-slot alignment animation (~1900ms):
  // Visually boxes matching positions (e.g. m <-> (x+1), n <-> (y-2)) across two
  // equation systems and draws glowing connectors with a "same position" badge so
  // children clearly see WHY the bracket takes the letter's place before substituting.
  EquationSystem.prototype.animateAlign = function (links, duration) {
    var self = this;
    var fx = this.root.querySelector('.lg-es-fx');
    var svg = fx ? fx.querySelector('.lg-es-fx-svg') : null;
    if (!fx || !svg || !links || !links.length) return Promise.resolve();

    var arrA = this.uid + '-ala';
    var arrB = this.uid + '-alb';
    var defs = '<defs>' +
      '<marker id="' + arrA + '" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L9,5 L0,9 z" fill="var(--th-accent)"/></marker>' +
      '<marker id="' + arrB + '" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L9,5 L0,9 z" fill="var(--th-alert)"/></marker>' +
      '</defs>';

    var items = [];
    var pathsHtml = defs;
    links.forEach(function (lk, idx) {
      var fromEl = self.findSlot(lk.from);
      var toEl = self.findSlot(lk.to);
      var fb = self.boxInRoot(fromEl);
      var tb = self.boxInRoot(toEl);
      if (!fb || !tb) return;
      var grp = lk.group || (idx % 2 === 0 ? 'a' : 'b');
      var stroke = grp === 'b' ? 'var(--th-alert)' : 'var(--th-accent)';
      var marker = grp === 'b' ? 'url(#' + arrB + ')' : 'url(#' + arrA + ')';
      var bow = grp === 'b' ? 32 : -32;
      var cx = (fb.cx + tb.cx) / 2 + bow;
      var cy = (fb.b + tb.t) / 2;
      pathsHtml += '<path d="M ' + fb.cx.toFixed(1) + ' ' + (fb.b + 2).toFixed(1) +
        ' Q ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + tb.cx.toFixed(1) + ' ' + (tb.t - 2).toFixed(1) +
        '" fill="none" stroke="' + stroke + '" stroke-width="2.6" stroke-dasharray="6 4" marker-end="' + marker + '" opacity="0.92"/>';

      var ghost = document.createElement('div');
      ghost.className = 'lg-es-fly-ribbon' + (grp === 'b' ? ' lg-es-fly-amber' : '');
      ghost.innerHTML = fromEl.innerHTML;
      ghost.style.left = fb.cx.toFixed(1) + 'px';
      ghost.style.top = fb.cy.toFixed(1) + 'px';
      ghost.style.opacity = '0';
      fx.appendChild(ghost);

      var pill = null;
      if (lk.label) {
        pill = document.createElement('div');
        pill.className = 'lg-es-align-pill' + (grp === 'b' ? ' lg-es-align-b' : '');
        pill.innerHTML = rich(lk.label);
        pill.style.left = cx.toFixed(1) + 'px';
        pill.style.top = cy.toFixed(1) + 'px';
        pill.style.opacity = '0';
        pill.style.transform = 'translate(-50%, -50%) scale(0.8)';
        fx.appendChild(pill);
      }
      items.push({ ghost: ghost, pill: pill, fb: fb, tb: tb, cx: cx, cy: cy });
    });

    if (!items.length) return Promise.resolve();
    svg.innerHTML = pathsHtml;
    svg.style.opacity = '0';

    var dur = duration || 1950;
    var start = performance.now();
    return new Promise(function (resolve) {
      self.pendingResolve = resolve;
      var step = function (now) {
        var raw = clamp01((now - start) / dur);
        var pIn = easeOut(clamp01(raw / 0.22));
        var pOut = 1 - clamp01((raw - 0.80) / 0.18);
        svg.style.opacity = String(Math.min(pIn, pOut));

        var flyU = easeInOut(clamp01((raw - 0.18) / 0.50));
        items.forEach(function (it) {
          var x = quad(it.fb.cx, it.cx, it.tb.cx, flyU);
          var y = quad(it.fb.cy, it.cy, it.tb.cy, flyU);
          var gIn = easeOut(clamp01((raw - 0.14) / 0.14));
          var gOut = 1 - clamp01((raw - 0.68) / 0.16);
          it.ghost.style.left = x.toFixed(1) + 'px';
          it.ghost.style.top = y.toFixed(1) + 'px';
          it.ghost.style.opacity = String(Math.min(gIn, gOut) * 0.92);
          it.ghost.style.transform = 'translate(-50%, -50%) scale(' + lerp(1.06, 0.92, flyU).toFixed(3) + ')';

          if (it.pill) {
            var bIn = easeOut(clamp01((raw - 0.22) / 0.16));
            var bOut = 1 - clamp01((raw - 0.78) / 0.20);
            it.pill.style.opacity = String(Math.min(bIn, bOut));
            it.pill.style.transform = 'translate(-50%, -50%) scale(' + lerp(0.84, 1, bIn).toFixed(3) + ')';
          }
        });

        if (raw < 1) {
          self.raf = requestAnimationFrame(step);
        } else {
          self.raf = 0;
          fx.innerHTML = '<svg class="lg-es-fx-svg" aria-hidden="true"></svg>';
          if (self.pendingResolve === resolve) {
            self.pendingResolve = null;
            resolve();
          }
        }
      };
      self.raf = requestAnimationFrame(step);
    });
  };

  // Calm 4-beat physical substitution flight for system.substitute (~2000ms):
  // Beat 1: curved arc draws from source slot/row to substitution card
  // Beat 2: known value pill (e.g. m = 3) flies from source down onto the left slot
  // Beat 3: arrow bridge lights up and mapped bracket (x + 1) = 3 illuminates
  // Beat 4: optional derived value chip and note appear gently one beat later
  EquationSystem.prototype.animateSubstitute = function (newlyKeys, fromIds, slotSpec, duration) {
    var self = this;
    var fx = this.root.querySelector('.lg-es-fx');
    var svg = fx ? fx.querySelector('.lg-es-fx-svg') : null;
    var cards = newlyKeys.map(function (k) { return self.findById(k); }).filter(Boolean);
    if (!fx || !svg || !cards.length) return Promise.resolve();

    var card = cards[0];
    var cardBox = this.boxInRoot(card);
    if (!cardBox) return Promise.resolve();

    var fromEl = card.querySelector('.lg-es-sub-from');
    var bridgeEl = card.querySelector('.lg-es-sub-bridge');
    var toEl = card.querySelector('.lg-es-sub-to');
    var resEl = card.querySelector('.lg-es-sub-res');
    var noteEl = card.querySelector('.lg-es-sub-note');

    var fromSlotBox = this.boxInRoot(fromEl) || cardBox;
    var srcSlotEl = slotSpec && slotSpec.fromSlot ? this.findSlot(slotSpec.fromSlot) : null;
    var srcEl = srcSlotEl || (fromIds && fromIds.length ? this.findById(fromIds[0]) : null) || this.findById('ref');
    var srcBox = this.boxInRoot(srcEl);

    this.root.classList.add('lg-es-animating');
    cards.forEach(function (c) { c.style.opacity = '0'; });
    [fromEl, bridgeEl, toEl, resEl, noteEl].forEach(function (part) {
      if (part) { part.style.opacity = '0'; part.style.transform = 'scale(0.86)'; }
    });

    var arrId = this.uid + '-sub-arr';
    var flyer = null;
    var startX = fromSlotBox.cx, startY = Math.max(20, fromSlotBox.t - 60);
    if (srcBox) {
      startX = srcBox.cx;
      startY = srcBox.cy;
    }
    var ctrlX = (startX + fromSlotBox.cx) / 2 - 42;
    var ctrlY = (startY + fromSlotBox.cy) / 2;

    var grp = card.getAttribute('data-group') || (slotSpec && slotSpec.group) || 'b';
    var arcStroke = grp === 'a' ? 'var(--th-accent)' : 'var(--th-alert)';
    svg.innerHTML =
      '<defs><marker id="' + arrId + '" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto">' +
      '<path d="M0,1 L9,5 L0,9 z" fill="' + arcStroke + '"/></marker></defs>' +
      '<path d="M ' + startX.toFixed(1) + ' ' + startY.toFixed(1) +
      ' Q ' + ctrlX.toFixed(1) + ' ' + ctrlY.toFixed(1) + ' ' + fromSlotBox.cx.toFixed(1) + ' ' + fromSlotBox.t.toFixed(1) +
      '" fill="none" stroke="' + arcStroke + '" stroke-width="2.5" stroke-dasharray="6 4" marker-end="url(#' + arrId + ')" opacity="0.9"/>';
    svg.style.opacity = '0';

    if (fromEl) {
      flyer = document.createElement('div');
      flyer.className = 'lg-es-fly-ribbon' + (grp === 'b' ? ' lg-es-fly-amber' : '');
      flyer.innerHTML = fromEl.innerHTML;
      flyer.style.left = startX.toFixed(1) + 'px';
      flyer.style.top = startY.toFixed(1) + 'px';
      flyer.style.opacity = '0';
      fx.appendChild(flyer);
    }

    var dur = duration || 2000;
    var start = performance.now();
    var beat3Cue = false;

    return new Promise(function (resolve) {
      self.pendingResolve = resolve;
      var step = function (now) {
        var raw = clamp01((now - start) / dur);

        // Card container gently appears first so target landing area is clear
        var cardU = easeOut(clamp01(raw / 0.18));
        cards.forEach(function (c) { c.style.opacity = String(cardU); });

        // Arc draws in, fades out smoothly after pill lands
        var arcIn = easeOut(clamp01(raw / 0.22));
        var arcOut = 1 - clamp01((raw - 0.56) / 0.22);
        svg.style.opacity = String(Math.min(arcIn, arcOut));

        // Beat 1-2 (0.10 -> 0.48): known value flies down into left slot
        if (flyer) {
          var flyU = easeInOut(clamp01((raw - 0.10) / 0.36));
          var x = quad(startX, ctrlX, fromSlotBox.cx, flyU);
          var y = quad(startY, ctrlY, fromSlotBox.cy, flyU);
          var fIn = easeOut(clamp01((raw - 0.08) / 0.12));
          var fOut = 1 - clamp01((raw - 0.44) / 0.10);
          flyer.style.left = x.toFixed(1) + 'px';
          flyer.style.top = y.toFixed(1) + 'px';
          flyer.style.opacity = String(Math.min(fIn, fOut));
          flyer.style.transform = 'translate(-50%, -50%) scale(' + lerp(1.06, 1, flyU).toFixed(3) + ')';
        }
        if (fromEl) {
          var uFrom = easeOut(clamp01((raw - 0.42) / 0.14));
          fromEl.style.opacity = String(uFrom);
          fromEl.style.transform = 'scale(' + lerp(0.92, 1, uFrom).toFixed(3) + ')';
        }

        // Beat 3 (0.52 -> 0.76): arrow bridge lights up, then mapped bracket (x+1)=3 illuminates
        if (bridgeEl) {
          var uBr = easeOut(clamp01((raw - 0.50) / 0.14));
          bridgeEl.style.opacity = String(uBr);
          bridgeEl.style.transform = 'scale(' + lerp(0.7, 1, uBr).toFixed(3) + ')';
        }
        if (toEl) {
          if (raw > 0.58 && !beat3Cue) { beat3Cue = true; cue('pop', false); }
          var uTo = easeOut(clamp01((raw - 0.58) / 0.18));
          toEl.style.opacity = String(uTo);
          toEl.style.transform = 'scale(' + lerp(0.84, 1, uTo).toFixed(3) + ')';
        }

        // Beat 4 (0.76 -> 0.98): derived value chip & note calmly appear
        if (resEl) {
          var uRes = easeOut(clamp01((raw - 0.76) / 0.20));
          resEl.style.opacity = String(uRes);
          resEl.style.transform = 'scale(' + lerp(0.84, 1, uRes).toFixed(3) + ')';
        }
        if (noteEl) {
          var uNote = easeOut(clamp01((raw - 0.72) / 0.22));
          noteEl.style.opacity = String(uNote);
          noteEl.style.transform = 'none';
        }

        if (raw < 1) {
          self.raf = requestAnimationFrame(step);
        } else {
          self.raf = 0;
          self.root.classList.remove('lg-es-animating');
          cards.forEach(function (c) { c.style.opacity = ''; });
          [fromEl, bridgeEl, toEl, resEl, noteEl].forEach(function (part) {
            if (part) { part.style.opacity = ''; part.style.transform = ''; }
          });
          fx.innerHTML = '<svg class="lg-es-fx-svg" aria-hidden="true"></svg>';
          if (self.pendingResolve === resolve) {
            self.pendingResolve = null;
            resolve();
          }
        }
      };
      self.raf = requestAnimationFrame(step);
    });
  };

  // Calm converging green flow + verdict stamp (~1050ms)
  EquationSystem.prototype.animateVerdict = function (keepIds, duration) {
    var self = this;
    var fx = this.root.querySelector('.lg-es-fx');
    var svg = fx ? fx.querySelector('.lg-es-fx-svg') : null;
    var vEl = this.findById('verdict');
    if (!fx || !svg || !vEl) return Promise.resolve();

    var vBox = this.boxInRoot(vEl);
    if (!vBox) return Promise.resolve();

    this.root.classList.add('lg-es-animating');
    vEl.style.opacity = '0';
    vEl.style.transform = 'scale(0.86)';

    var srcBoxes = (keepIds || []).map(function (id) { return self.boxInRoot(self.findById(id)); }).filter(Boolean);
    var paths = '';
    srcBoxes.forEach(function (sb, idx) {
      var cx = (sb.cx + vBox.cx) / 2 + (idx % 2 === 0 ? -36 : 36);
      var cy = (sb.b + vBox.t) / 2;
      paths += '<path d="M ' + sb.cx.toFixed(1) + ' ' + sb.b.toFixed(1) +
        ' Q ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + vBox.cx.toFixed(1) + ' ' + vBox.t.toFixed(1) +
        '" fill="none" stroke="var(--th-glass-right)" stroke-width="2.5" stroke-dasharray="5 4" opacity="0.85"/>';
    });
    svg.innerHTML = paths;
    svg.style.opacity = '0';

    var dur = duration || 1050;
    var start = performance.now();
    return new Promise(function (resolve) {
      self.pendingResolve = resolve;
      var step = function (now) {
        var raw = clamp01((now - start) / dur);
        var pIn = easeOut(clamp01(raw / 0.30));
        var pOut = 1 - clamp01((raw - 0.64) / 0.32);
        svg.style.opacity = String(Math.min(pIn, pOut));

        var vU = easeOut(clamp01((raw - 0.34) / 0.56));
        vEl.style.opacity = String(vU);
        vEl.style.transform = 'scale(' + lerp(0.86, 1, vU).toFixed(3) + ')';

        if (raw < 1) {
          self.raf = requestAnimationFrame(step);
        } else {
          self.raf = 0;
          self.root.classList.remove('lg-es-animating');
          vEl.style.opacity = '';
          vEl.style.transform = '';
          fx.innerHTML = '<svg class="lg-es-fx-svg" aria-hidden="true"></svg>';
          if (self.pendingResolve === resolve) {
            self.pendingResolve = null;
            resolve();
          }
        }
      };
      self.raf = requestAnimationFrame(step);
    });
  };

  EquationSystem.prototype.call = function (name, v, ctx) {
    var hurry = !!(ctx && ctx.hurry);
    this.stop();

    if (name === 'system.load') {
      this.initial = clone(v || {});
      this.state = makeState(v);
      this.render(hurry);
      return;
    }

    if (name === 'system.derive') {
      v = v || {};
      var newly = [];
      var opLabel = v.opLabel || '';
      if (v.id !== undefined && v.id !== null) {
        this.addUnique(this.state.revealedEq, v.id);
        newly.push(String(v.id));
        var matchEq = (this.state.equations || []).filter(function (e) { return e && String(e.id) === String(v.id); })[0];
        if (!opLabel && matchEq && matchEq.opBadge) opLabel = matchEq.opBadge;
      }
      if (v.ids) {
        arr(v.ids).forEach(function (id) {
          this.addUnique(this.state.revealedEq, id);
          newly.push(String(id));
        }, this);
      }
      if (v.eq && v.eq.id !== undefined) {
        var nextEq = clone(v.eq);
        if (nextEq.inBrace === undefined && nextEq.derived === undefined) nextEq.derived = true;
        nextEq.hidden = false;
        if (!opLabel && nextEq.opBadge) opLabel = nextEq.opBadge;
        var replaced = false;
        for (var i = 0; i < this.state.equations.length; i++) {
          if (String(this.state.equations[i].id) === String(nextEq.id)) {
            this.state.equations[i] = nextEq;
            replaced = true;
            break;
          }
        }
        if (!replaced) this.state.equations.push(nextEq);
        this.addUnique(this.state.revealedEq, nextEq.id);
        newly.push(String(nextEq.id));
      }
      if (v.fromIds !== undefined) {
        this.state.sources = arr(v.fromIds).map(String);
      }
      if (v.caption !== undefined) this.state.caption = v.caption;
      cue('whoosh', hurry);
      this.render(hurry);
      if (hurry) return Promise.resolve();
      return this.animateDerive(newly, this.state.sources, opLabel, v.duration);
    }

    if (name === 'system.align') {
      v = v || {};
      if (v.groups) this.addUnique(this.state.activeGroups, v.groups);
      if (v.links) {
        v.links.forEach(function (lk) {
          if (lk.group) this.addUnique(this.state.activeGroups, lk.group);
        }, this);
      }
      if (v.fromIds !== undefined) this.state.sources = arr(v.fromIds).map(String);
      if (v.caption !== undefined) this.state.caption = v.caption;
      cue('branch', hurry);
      this.render(hurry);
      if (hurry) return Promise.resolve();
      return this.animateAlign(v.links || [], v.duration);
    }

    if (name === 'system.substitute') {
      v = v || {};
      if (!this.state.substitution) {
        this.state.substitution = { title: v.title || '整体括号替换对应', pairs: [] };
      } else if (v.title !== undefined) {
        this.state.substitution.title = v.title;
      }
      var newlySub = [];
      if (Array.isArray(v.pairs)) {
        this.state.substitution.pairs = clone(v.pairs);
        if (v.reveal === undefined) {
          this.state.substitution.pairs.forEach(function (p, idx) {
            if (p && !p.hidden) {
              var k = pairKey(p, idx);
              this.addUnique(this.state.revealedSub, k);
              newlySub.push(k);
            }
          }, this);
        }
      }
      var pairs = this.state.substitution.pairs || [];
      if (v.reveal === 'all' || (v.reveal === undefined && !Array.isArray(v.pairs))) {
        pairs.forEach(function (p, idx) {
          var k = pairKey(p, idx);
          if (!this.has(this.state.revealedSub, k)) newlySub.push(k);
          this.addUnique(this.state.revealedSub, k);
        }, this);
      } else if (v.reveal !== undefined) {
        arr(v.reveal).forEach(function (item) {
          if (typeof item === 'number' && pairs[item]) {
            var k = pairKey(pairs[item], item);
            this.addUnique(this.state.revealedSub, k);
            newlySub.push(k);
          } else {
            var target = String(item);
            pairs.forEach(function (p, idx) {
              var k = pairKey(p, idx);
              if (k === target || String(idx) === target) {
                this.addUnique(this.state.revealedSub, k);
                newlySub.push(k);
              }
            }, this);
          }
        }, this);
      }
      if (v.groups) this.addUnique(this.state.activeGroups, v.groups);
      if (v.fromIds !== undefined) this.state.sources = arr(v.fromIds).map(String);
      if (v.caption !== undefined) this.state.caption = v.caption;
      cue('branch', hurry);
      this.render(hurry);
      if (hurry) return Promise.resolve();
      return this.animateSubstitute(newlySub, this.state.sources, { fromSlot: v.fromSlot, toSlot: v.toSlot }, v.duration);
    }

    if (name === 'system.verdict') {
      if (v === null) {
        this.state.verdict = null;
        this.state.kept = [];
        this.render(hurry);
        return;
      }
      v = typeof v === 'string' ? { text: v } : (v || {});
      this.state.verdict = { text: v.text || '', tex: v.tex || '' };
      this.state.sources = [];
      if (v.keepIds !== undefined) this.state.kept = arr(v.keepIds).map(String);
      if (v.caption !== undefined) this.state.caption = v.caption;
      cue('sparkle', hurry);
      this.render(hurry);
      if (hurry) return Promise.resolve();
      return this.animateVerdict(this.state.kept, v.duration);
    }

    if (name === 'system.clear') {
      this.state = makeState(this.initial);
      this.render(true);
      return;
    }

    if (name === 'point.highlight') {
      this.state.highlighted = arr(v).map(String);
      this.state.spotlight = false;
      this.render(false);
      return;
    }

    if (name === 'point.spotlight') {
      this.state.highlighted = arr(v).map(String);
      this.state.spotlight = this.state.highlighted.length > 0;
      this.render(false);
      return;
    }

    if (name === 'point.clear') {
      this.state.highlighted = [];
      this.state.spotlight = false;
      this.state.sources = [];
      this.render(false);
      return;
    }

    if (name === 'positions.rect') {
      var el = null;
      if (v !== null && v !== undefined && v !== '') {
        var key = String(v);
        var nodes = this.root.querySelectorAll('[data-id]');
        for (var j = 0; j < nodes.length; j++) {
          if (nodes[j].dataset.id === key) {
            el = nodes[j];
            break;
          }
        }
      }
      var r = (el || this.root).getBoundingClientRect();
      return r.width ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
    }

    throw new Error('equation-system: ' + name);
  };

  LessonComponents.register('equation-system', {
    interfaces: ['system', 'point', 'positions'],
    fluid: true,
    create: function (host, input, env) { return new EquationSystem(host, input, env); }
  });
})();
