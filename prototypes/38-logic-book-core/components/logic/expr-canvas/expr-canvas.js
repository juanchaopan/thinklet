/* ============================================================
   logic/expr-canvas — Live single-row KaTeX expression, equation, and
   inequality transformation canvas with 60fps physical animations and
   pixel-exact seamless handoff at the final frame.
   Zero dependency on music/; renders via LessonMath (base/katex) and
   plays light audio cues via Sound.cue (base/sound).

   Interfaces: transform, point, positions.
   Commands:
     transform.load / transform.set   replace tokens, history, header, caption
     transform.split                  expand one token into multiple tokens
     transform.pack                   pull common-factor tokens into factored form
     transform.move                   parabolic arc flight + 3D sign flip
     transform.merge                  magnetic draw-together of like terms
     transform.cancel                 collision burst + floating 0 pop
     transform.distribute             factor clones fly into target terms
     transform.divide                 coefficient slides beneath numerator (+ optional flipRel)
     point.highlight / point.spotlight / point.clear
     positions.rect                   bounding rect for token id or root
   Events:
     { name: 'expr.tap', id }         emitted on token tap (silent in practice mode)
   ============================================================ */
(function () {
  var MIN_K = 0.62;
  var uidSeq = 0;
  var REL_RE = /^(=|>|<|\\ge|\\geq|\\le|\\leq|\\neq|≥|≤|≠)$/;

  function easeOut(t) {
    var x = Math.max(0, Math.min(1, t));
    return 1 - Math.pow(1 - x, 3);
  }

  function easeInOut(t) {
    var x = Math.max(0, Math.min(1, t));
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  function clamp01(t) {
    return Math.max(0, Math.min(1, t));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function quad(p0, p1, p2, t) {
    var u = 1 - t;
    return u * u * p0 + 2 * u * t * p1 + t * t * p2;
  }

  function esc(s) {
    if (window.LessonMath && LessonMath.esc) return LessonMath.esc(s);
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function texHtml(tex) {
    if (window.LessonMath) return LessonMath.render(tex, false);
    return esc(tex);
  }

  function rich(text) {
    if (window.LessonMath) return LessonMath.richHtml(text);
    return esc(text);
  }

  function clone(v) {
    return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  }

  function inferRole(tok) {
    if (tok.role) return tok.role;
    var t = String(tok.tex || '').trim();
    if (REL_RE.test(t)) return 'rel';
    return '';
  }

  function ExprCanvas(host, input, env) {
    LessonComponents.Base.call(this);
    this.uid = 'ec' + (++uidSeq);
    this.host = host;
    this.input = input || {};
    this.env = env || {};
    this.raf = 0;
    this.settleTimer = 0;
    this.animResolve = null;
    this.view = null;

    this.state = {
      title: this.input.title || '',
      badge: this.input.badge || '',
      tokens: clone(this.input.tokens || []),
      history: clone(this.input.history || []),
      caption: this.input.caption || '',
      highlighted: [],
      spotlight: null
    };

    this.root = document.createElement('div');
    this.root.className = 'lg-ec';
    this.root.addEventListener('click', this.onClick.bind(this));
    this.root.addEventListener('keydown', this.onKeyDown.bind(this));
    host.appendChild(this.root);
    this.render();
  }
  ExprCanvas.prototype = Object.create(LessonComponents.Base.prototype);

  ExprCanvas.prototype.isPractice = function () {
    return (this.env && this.env.mode === 'practice') || (this.input && this.input.mode === 'practice');
  };

  ExprCanvas.prototype.cue = function (name, hurry) {
    if (!hurry && !this.isPractice() && window.Sound && Sound.cue) Sound.cue(name);
  };

  ExprCanvas.prototype.onClick = function (ev) {
    var tok = ev.target.closest('.lg-ec-tok');
    if (!tok || !this.root.contains(tok) || tok.classList.contains('lg-ec-ghost')) return;
    var id = tok.getAttribute('data-id');
    if (!id) return;
    if (!this.isPractice() && window.Sound && Sound.cue) Sound.cue('pop');
    this.emit({ name: 'expr.tap', id: id });
  };

  ExprCanvas.prototype.onKeyDown = function (ev) {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    var tok = ev.target.closest('.lg-ec-tok');
    if (!tok || !this.root.contains(tok)) return;
    ev.preventDefault();
    tok.click();
  };

  ExprCanvas.prototype.cancelAnim = function () {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.settleTimer) clearTimeout(this.settleTimer);
    this.settleTimer = 0;
    var stage = this.root.querySelector('.lg-ec-stage');
    if (stage) stage.classList.remove('lg-ec-animating');
    if (this.animResolve) {
      var resolve = this.animResolve;
      this.animResolve = null;
      resolve();
    }
  };

  ExprCanvas.prototype.finishWithPause = function (applyEnd, pauseMs, resolve) {
    var self = this;
    applyEnd();
    if (!pauseMs) {
      this.animResolve = null;
      resolve();
      return;
    }
    this.settleTimer = setTimeout(function () {
      self.settleTimer = 0;
      if (self.animResolve === resolve) {
        self.animResolve = null;
        resolve();
      }
    }, pauseMs);
  };

  ExprCanvas.prototype.stop = function () {
    this.cancelAnim();
    this.render();
  };

  ExprCanvas.prototype.fit = function (view) {
    this.view = view || null;
    this.applyFit();
  };

  ExprCanvas.prototype.applyFit = function () {
    var r = this.root;
    r.style.setProperty('--lg-ec-k', '1');
    if (this.view && this.view.height && r.offsetHeight > this.view.height) {
      var k = Math.max(MIN_K, this.view.height / r.offsetHeight);
      r.style.setProperty('--lg-ec-k', k.toFixed(3));
    }
  };

  ExprCanvas.prototype.getState = function () {
    return clone(this.state);
  };

  ExprCanvas.prototype.setState = function (s) {
    this.cancelAnim();
    if (s && typeof s === 'object') {
      this.state = {
        title: s.title || '',
        badge: s.badge || '',
        tokens: clone(s.tokens || []),
        history: clone(s.history || []),
        caption: s.caption || '',
        highlighted: clone(s.highlighted || []),
        spotlight: s.spotlight ? clone(s.spotlight) : null
      };
    }
    this.render();
  };

  ExprCanvas.prototype.has = function (list, id) {
    return Array.isArray(list) && list.indexOf(String(id)) >= 0;
  };

  ExprCanvas.prototype.tokensHtml = function (tokens) {
    var self = this;
    var spot = this.state.spotlight;
    return (tokens || []).map(function (t) {
      var id = String(t.id);
      var role = inferRole(t);
      var cls = 'lg-ec-tok';
      if (self.has(self.state.highlighted, id)) cls += ' lg-ec-lit';
      if (spot && spot.length && self.has(spot, id)) cls += ' lg-ec-spot-on';
      return '<div class="' + cls + '" tabindex="0" role="button" data-id="' + esc(id) + '"' +
        (role ? ' data-role="' + esc(role) + '"' : '') +
        (t.tone ? ' data-tone="' + esc(t.tone) + '"' : '') + '>' +
        texHtml(t.tex) + '</div>';
    }).join('');
  };

  ExprCanvas.prototype.historyChipsHtml = function (history) {
    return (history || []).map(function (h, i) {
      return '<div class="lg-ec-hchip"><i class="lg-ec-hstep">#' + (i + 1) + '</i>' + texHtml(h) + '</div>';
    }).join('');
  };

  ExprCanvas.prototype.render = function () {
    var s = this.state;
    var headHtml = '';
    if (s.title || s.badge) {
      headHtml = '<div class="lg-ec-head">' +
        (s.title ? '<div class="lg-ec-title"><i class="lg-ec-dot" aria-hidden="true"></i>' + rich(s.title) + '</div>' : '<div></div>') +
        (s.badge ? '<div class="lg-ec-badge">' + rich(s.badge) + '</div>' : '') +
      '</div>';
    }

    var rowCls = 'lg-ec-row' + (s.spotlight && s.spotlight.length ? ' lg-ec-spot' : '');
    var captionHtml = s.caption ? '<div class="lg-ec-caption">' + rich(s.caption) + '</div>' : '';

    // Always render .lg-ec-history with reserved min-height so adding the first chip never shifts .lg-ec-stage vertically.
    this.root.innerHTML =
      headHtml +
      '<div class="lg-ec-history">' + this.historyChipsHtml(s.history) + '</div>' +
      '<div class="lg-ec-stage">' +
        '<div class="' + rowCls + '">' + this.tokensHtml(s.tokens) + '</div>' +
        '<div class="lg-ec-fx"><svg class="lg-ec-svg"></svg></div>' +
      '</div>' +
      captionHtml;

    this.applyFit();
  };

  // Appends a single new history chip smoothly without touching .lg-ec-stage or re-animating older chips.
  ExprCanvas.prototype.pushHistoryLive = function (historyTex) {
    if (!historyTex) return;
    this.state.history.push(historyTex);
    var box = this.root.querySelector('.lg-ec-history');
    if (!box) return;
    var chip = document.createElement('div');
    chip.className = 'lg-ec-hchip lg-ec-hchip-new';
    chip.innerHTML = '<i class="lg-ec-hstep">#' + this.state.history.length + '</i>' + texHtml(historyTex);
    box.appendChild(chip);
  };

  ExprCanvas.prototype.updateCaptionLive = function (caption) {
    if (caption === undefined) return;
    this.state.caption = caption;
    var el = this.root.querySelector('.lg-ec-caption');
    if (el) {
      el.innerHTML = rich(caption);
    } else if (caption) {
      el = document.createElement('div');
      el.className = 'lg-ec-caption';
      el.innerHTML = rich(caption);
      this.root.appendChild(el);
    }
  };

  // Seamless in-place swap at u = 1.0: updates only .lg-ec-row and clears .lg-ec-fx so nothing else blinks or shifts.
  ExprCanvas.prototype.commitTokensInPlace = function (nextTokens, caption) {
    this.state.tokens = clone(nextTokens || this.state.tokens);
    if (caption !== undefined) this.updateCaptionLive(caption);
    var stage = this.root.querySelector('.lg-ec-stage');
    if (!stage) {
      this.render();
      return;
    }
    var row = stage.querySelector('.lg-ec-row');
    var fx = stage.querySelector('.lg-ec-fx');
    if (row) {
      row.className = 'lg-ec-row' + (this.state.spotlight && this.state.spotlight.length ? ' lg-ec-spot' : '');
      row.innerHTML = this.tokensHtml(this.state.tokens);
    }
    if (fx) {
      fx.innerHTML = '<svg class="lg-ec-svg"></svg>';
    }
    stage.classList.remove('lg-ec-animating');
    this.applyFit();
  };

  ExprCanvas.prototype.measureStage = function () {
    var stage = this.root.querySelector('.lg-ec-stage');
    if (!stage) return null;
    var sr = stage.getBoundingClientRect();
    var scaleX = stage.offsetWidth ? sr.width / stage.offsetWidth : 1;
    var scaleY = stage.offsetHeight ? sr.height / stage.offsetHeight : 1;
    var map = {};
    stage.querySelectorAll('.lg-ec-row > .lg-ec-tok').forEach(function (el) {
      var r = el.getBoundingClientRect();
      map[el.getAttribute('data-id')] = {
        x: (r.left - sr.left + r.width / 2) / scaleX,
        y: (r.top - sr.top + r.height / 2) / scaleY,
        w: r.width / scaleX,
        h: r.height / scaleY,
        html: el.innerHTML,
        tone: el.getAttribute('data-tone') || '',
        role: el.getAttribute('data-role') || ''
      };
    });
    return { stage: stage, w: stage.offsetWidth, h: stage.offsetHeight, map: map };
  };

  // Mirrors .lg-ec-stage exact flex centering and computed padding for 0.0px target coordinate accuracy.
  ExprCanvas.prototype.measureTarget = function (stage, nextTokens) {
    var cs = window.getComputedStyle(stage);
    var wrap = document.createElement('div');
    wrap.style.cssText =
      'position:absolute;inset:0;box-sizing:border-box;display:flex;align-items:center;justify-content:center;' +
      'visibility:hidden;pointer-events:none;z-index:-1;' +
      'padding:' + cs.paddingTop + ' ' + cs.paddingRight + ' ' + cs.paddingBottom + ' ' + cs.paddingLeft + ';';
    var probe = document.createElement('div');
    probe.className = 'lg-ec-row';
    probe.innerHTML = this.tokensHtml(nextTokens);
    wrap.appendChild(probe);
    stage.appendChild(wrap);
    var sr = stage.getBoundingClientRect();
    var scaleX = stage.offsetWidth ? sr.width / stage.offsetWidth : 1;
    var scaleY = stage.offsetHeight ? sr.height / stage.offsetHeight : 1;
    var map = {};
    probe.querySelectorAll('.lg-ec-tok').forEach(function (el) {
      var r = el.getBoundingClientRect();
      map[el.getAttribute('data-id')] = {
        id: el.getAttribute('data-id'),
        x: (r.left - sr.left + r.width / 2) / scaleX,
        y: (r.top - sr.top + r.height / 2) / scaleY,
        w: r.width / scaleX,
        h: r.height / scaleY,
        html: el.innerHTML,
        tone: el.getAttribute('data-tone') || '',
        role: el.getAttribute('data-role') || ''
      };
    });
    wrap.remove();
    return map;
  };

  // Creates an overlay token matching the final rendered style/attributes of a target slot.
  ExprCanvas.prototype.makeTargetNode = function (dst) {
    var node = document.createElement('div');
    node.className = 'lg-ec-tok lg-ec-fly';
    if (dst.role) node.setAttribute('data-role', dst.role);
    if (dst.tone) node.setAttribute('data-tone', dst.tone);
    node.innerHTML = dst.html;
    node.style.left = dst.x.toFixed(1) + 'px';
    node.style.top = dst.y.toFixed(1) + 'px';
    node.style.opacity = '0';
    node.style.transform = 'translate(-50%, -50%) scale(0.84)';
    return node;
  };

  // Tracks surviving tokens: glides directly when unchanged, or smoothly cross-fades when text/tone changes.
  ExprCanvas.prototype.collectGlides = function (stage, fx, fromMap, toMap, skipMap) {
    var self = this;
    var glides = [];
    stage.querySelectorAll('.lg-ec-row > .lg-ec-tok').forEach(function (el) {
      var id = el.getAttribute('data-id');
      if (skipMap[id]) return;
      var src = fromMap[id];
      var dst = toMap[id];
      if (!src || !dst) return;
      var changed = src.html !== dst.html || src.tone !== dst.tone || src.role !== dst.role;
      var morphNode = null;
      if (changed && fx) {
        morphNode = self.makeTargetNode(dst);
        morphNode.style.left = src.x.toFixed(1) + 'px';
        morphNode.style.top = src.y.toFixed(1) + 'px';
        morphNode.style.transform = 'translate(-50%, -50%)';
        morphNode.style.opacity = '0';
        fx.appendChild(morphNode);
      }
      glides.push({ el: el, src: src, dst: dst, dx: dst.x - src.x, dy: dst.y - src.y, morphNode: morphNode });
    });
    return glides;
  };

  ExprCanvas.prototype.applyGlides = function (glides, u) {
    var fadeOut = clamp01(1 - clamp01((u - 0.45) / 0.45));
    var fadeIn = easeOut(clamp01((u - 0.42) / 0.50));
    glides.forEach(function (g) {
      var cx = g.src.x + g.dx * u;
      var cy = g.src.y + g.dy * u;
      g.el.style.transform = 'translate(' + (g.dx * u).toFixed(1) + 'px,' + (g.dy * u).toFixed(1) + 'px)';
      if (g.morphNode) {
        g.el.style.opacity = String(fadeOut);
        g.morphNode.style.left = cx.toFixed(1) + 'px';
        g.morphNode.style.top = cy.toFixed(1) + 'px';
        g.morphNode.style.opacity = String(fadeIn);
      }
    });
  };

  // Smoothly expand one token into multiple pieces (e.g. 100a -> 99a + a)
  ExprCanvas.prototype.animateSplit = function (v, hurry) {
    var self = this;
    var measured = this.measureStage();
    if (hurry || !measured || !v.nextTokens) {
      if (v.historyTex) this.state.history.push(v.historyTex);
      this.state.tokens = clone(v.nextTokens || this.state.tokens);
      if (v.caption !== undefined) this.state.caption = v.caption;
      this.render();
      return Promise.resolve();
    }
    var stage = measured.stage, fromMap = measured.map;
    var src = fromMap[String(v.id)];
    if (!src) {
      if (v.historyTex) this.pushHistoryLive(v.historyTex);
      this.commitTokensInPlace(v.nextTokens, v.caption);
      return Promise.resolve();
    }
    var toMap = this.measureTarget(stage, v.nextTokens);
    stage.classList.add('lg-ec-animating');
    var fx = stage.querySelector('.lg-ec-fx');
    var svg = fx.querySelector('.lg-ec-svg');
    var liveSrc = stage.querySelector('.lg-ec-row > .lg-ec-tok[data-id="' + String(v.id) + '"]');
    if (liveSrc) liveSrc.classList.add('lg-ec-ghost');

    var targetIds = Array.isArray(v.toIds) && v.toIds.length
      ? v.toIds.map(String)
      : (v.nextTokens || []).map(function (t) { return String(t.id); }).filter(function (id) {
        return !fromMap[id] || id === String(v.id);
      });

    var skip = {};
    skip[String(v.id)] = true;
    var glides = this.collectGlides(stage, fx, fromMap, toMap, skip);

    var halo = document.createElement('div');
    halo.className = 'lg-ec-halo';
    halo.style.left = src.x.toFixed(1) + 'px';
    halo.style.top = src.y.toFixed(1) + 'px';
    fx.appendChild(halo);

    var flyers = [];
    var arcs = '';
    targetIds.forEach(function (tid, idx) {
      var dst = toMap[tid];
      if (!dst) return;
      var cx = (src.x + dst.x) / 2;
      var lift = 28 + (idx % 2) * 18;
      var cy = Math.max(14, Math.min(src.y, dst.y) - lift);
      arcs += '<path d="M ' + src.x.toFixed(1) + ' ' + src.y.toFixed(1) + ' Q ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + dst.x.toFixed(1) + ' ' + dst.y.toFixed(1) + '" fill="none" stroke="var(--th-accent)" stroke-width="2.2" stroke-dasharray="5 4" opacity="0.8"/>';

      var node = self.makeTargetNode(dst);
      fx.appendChild(node);
      flyers.push({ node: node, dst: dst, cx: cx, cy: cy });
    });
    svg.innerHTML = arcs;

    if (v.historyTex) this.pushHistoryLive(v.historyTex);
    this.updateCaptionLive(v.caption);
    this.cue('branch', false);

    var dur = v.duration || 1350;
    var start = performance.now();
    return new Promise(function (resolve) {
      self.animResolve = resolve;
      var step = function (now) {
        var raw = clamp01((now - start) / dur);
        var u = easeInOut(raw);
        var hu = easeOut(clamp01((now - start) / Math.min(dur, 650)));
        halo.style.opacity = String(Math.max(0, 1 - hu));
        halo.style.transform = 'translate(-50%, -50%) scale(' + lerp(0.6, 2.5, hu).toFixed(2) + ')';
        svg.style.opacity = String(1 - clamp01((raw - 0.72) / 0.24));

        flyers.forEach(function (fl) {
          var x = quad(src.x, fl.cx, fl.dst.x, u);
          var y = quad(src.y, fl.cy, fl.dst.y, u);
          var sc = lerp(0.62, 1, easeOut(u));
          fl.node.style.left = x.toFixed(1) + 'px';
          fl.node.style.top = y.toFixed(1) + 'px';
          fl.node.style.opacity = String(Math.min(1, u * 2.2));
          fl.node.style.transform = 'translate(-50%, -50%) scale(' + sc.toFixed(3) + ')';
        });
        self.applyGlides(glides, u);

        if (raw < 1) {
          self.raf = requestAnimationFrame(step);
        } else {
          self.raf = 0;
          self.finishWithPause(function () {
            self.commitTokensInPlace(v.nextTokens, v.caption);
          }, 260, resolve);
        }
      };
      self.raf = requestAnimationFrame(step);
    });
  };

  // Smoothly pull common-factor tokens together and blossom the factored token in place
  ExprCanvas.prototype.animatePack = function (v, hurry) {
    var self = this;
    var measured = this.measureStage();
    if (hurry || !measured || !v.nextTokens) {
      if (v.historyTex) this.state.history.push(v.historyTex);
      this.state.tokens = clone(v.nextTokens || this.state.tokens);
      if (v.caption !== undefined) this.state.caption = v.caption;
      this.render();
      return Promise.resolve();
    }
    var stage = measured.stage, fromMap = measured.map;
    var toMap = this.measureTarget(stage, v.nextTokens);
    stage.classList.add('lg-ec-animating');
    var fx = stage.querySelector('.lg-ec-fx');
    var svg = fx.querySelector('.lg-ec-svg');
    var ids = (v.ids || []).map(String);
    var pts = ids.map(function (id) { return fromMap[id]; }).filter(Boolean);
    if (!pts.length) {
      if (v.historyTex) this.pushHistoryLive(v.historyTex);
      this.commitTokensInPlace(v.nextTokens, v.caption);
      return Promise.resolve();
    }

    var targetPt = v.toId && toMap[String(v.toId)] ? toMap[String(v.toId)] : null;
    if (!targetPt) {
      var newPts = (v.nextTokens || []).map(function (t) { return !fromMap[String(t.id)] ? toMap[String(t.id)] : null; }).filter(Boolean);
      targetPt = newPts.length ? newPts[0] : {
        x: pts.reduce(function (a, b) { return a + b.x; }, 0) / pts.length,
        y: pts.reduce(function (a, b) { return a + b.y; }, 0) / pts.length
      };
    }

    var skip = {};
    var flyers = [];
    var arcs = '';
    ids.forEach(function (id, idx) {
      var orig = fromMap[id];
      if (!orig) return;
      skip[id] = true;
      var live = stage.querySelector('.lg-ec-row > .lg-ec-tok[data-id="' + id + '"]');
      if (live) live.classList.add('lg-ec-ghost');
      var cx = (orig.x + targetPt.x) / 2;
      var cy = Math.max(14, Math.min(orig.y, targetPt.y) - 36 - idx * 10);
      arcs += '<path d="M ' + orig.x.toFixed(1) + ' ' + orig.y.toFixed(1) + ' Q ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + targetPt.x.toFixed(1) + ' ' + targetPt.y.toFixed(1) + '" fill="none" stroke="var(--th-wood-a)" stroke-width="2.4" stroke-dasharray="6 4" opacity="0.85"/>';

      var node = document.createElement('div');
      node.className = 'lg-ec-tok lg-ec-fly';
      node.setAttribute('data-tone', v.tone || 'teal');
      node.innerHTML = orig.html;
      fx.appendChild(node);
      flyers.push({ node: node, orig: orig, cx: cx, cy: cy });
    });

    // Also fade out any removed separator operators (e.g. '+' between packed terms)
    var fadeOuts = [];
    stage.querySelectorAll('.lg-ec-row > .lg-ec-tok').forEach(function (el) {
      var id = el.getAttribute('data-id');
      if (skip[id] || toMap[id]) return;
      skip[id] = true;
      fadeOuts.push(el);
    });

    svg.innerHTML = arcs;

    var halo = document.createElement('div');
    halo.className = 'lg-ec-halo';
    halo.style.left = targetPt.x.toFixed(1) + 'px';
    halo.style.top = targetPt.y.toFixed(1) + 'px';
    halo.style.opacity = '0';
    fx.appendChild(halo);

    // Prepare newly created target tokens to blossom cleanly into exact final coordinates
    var arrivals = [];
    (v.nextTokens || []).forEach(function (t) {
      var id = String(t.id);
      if (!fromMap[id] && toMap[id]) {
        var arrNode = self.makeTargetNode(toMap[id]);
        fx.appendChild(arrNode);
        arrivals.push(arrNode);
      }
    });

    var glides = this.collectGlides(stage, fx, fromMap, toMap, skip);
    if (v.historyTex) this.pushHistoryLive(v.historyTex);
    this.updateCaptionLive(v.caption);
    this.cue('whoosh', false);

    var dur = v.duration || 1450;
    var start = performance.now();
    var sparked = false;
    return new Promise(function (resolve) {
      self.animResolve = resolve;
      var step = function (now) {
        var raw = clamp01((now - start) / dur);
        var flyU = easeInOut(clamp01(raw / 0.68));
        var glideU = easeInOut(raw);
        flyers.forEach(function (fl) {
          var x = quad(fl.orig.x, fl.cx, targetPt.x, flyU);
          var y = quad(fl.orig.y, fl.cy, targetPt.y, flyU);
          fl.node.style.left = x.toFixed(1) + 'px';
          fl.node.style.top = y.toFixed(1) + 'px';
          fl.node.style.transform = 'translate(-50%, -50%) scale(' + lerp(1, 0.72, flyU).toFixed(3) + ')';
          fl.node.style.opacity = String(1 - clamp01((raw - 0.48) / 0.24));
        });
        fadeOuts.forEach(function (el) {
          el.style.opacity = String(1 - clamp01(raw / 0.45));
        });
        svg.style.opacity = String(1 - clamp01((raw - 0.56) / 0.28));
        self.applyGlides(glides, glideU);

        if (raw > 0.52) {
          if (!sparked) { sparked = true; self.cue('sparkle', false); }
          var hu = easeOut(clamp01((raw - 0.52) / 0.42));
          halo.style.opacity = String(Math.sin(hu * Math.PI));
          halo.style.transform = 'translate(-50%, -50%) scale(' + lerp(0.5, 2.3, hu).toFixed(2) + ')';
          var au = easeOut(clamp01((raw - 0.54) / 0.40));
          arrivals.forEach(function (node) {
            node.style.opacity = String(au);
            node.style.transform = 'translate(-50%, -50%) scale(' + lerp(0.76, 1, au).toFixed(3) + ')';
          });
        }

        if (raw < 1) {
          self.raf = requestAnimationFrame(step);
        } else {
          self.raf = 0;
          self.finishWithPause(function () {
            self.commitTokensInPlace(v.nextTokens, v.caption);
          }, 260, resolve);
        }
      };
      self.raf = requestAnimationFrame(step);
    });
  };

  // Continuous 60fps parabolic arc flight + 3D sign flip across relation token
  ExprCanvas.prototype.animateMove = function (v, hurry) {
    var self = this;
    var measured = this.measureStage();
    if (hurry || !measured || !v.nextTokens) {
      if (v.historyTex) this.state.history.push(v.historyTex);
      this.state.tokens = clone(v.nextTokens || this.state.tokens);
      if (v.caption !== undefined) this.state.caption = v.caption;
      this.render();
      return Promise.resolve();
    }
    var stage = measured.stage, fromMap = measured.map;
    var toMap = this.measureTarget(stage, v.nextTokens);
    stage.classList.add('lg-ec-animating');
    var fx = stage.querySelector('.lg-ec-fx');
    var svg = fx.querySelector('.lg-ec-svg');
    var flyList = v.fly || [];
    var skip = {};
    flyList.forEach(function (f) { skip[String(f.id)] = true; });

    var mA = this.uid + '-arr-a';
    var mB = this.uid + '-arr-b';
    var mT = this.uid + '-arr-t';
    var arcsHtml = '<defs>' +
      '<marker id="' + mA + '" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L9,5 L0,9 z" fill="var(--th-alert)"/></marker>' +
      '<marker id="' + mB + '" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L9,5 L0,9 z" fill="var(--th-accent)"/></marker>' +
      '<marker id="' + mT + '" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L9,5 L0,9 z" fill="var(--th-wood-a)"/></marker>' +
      '</defs>';

    var flyers = [];
    flyList.forEach(function (f, idx) {
      var orig = fromMap[String(f.id)];
      var dest = toMap[String(f.toId || f.id)];
      if (!orig || !dest) return;
      var live = stage.querySelector('.lg-ec-row > .lg-ec-tok[data-id="' + String(f.id) + '"]');
      if (live) live.classList.add('lg-ec-ghost');

      var up = f.arc ? f.arc === 'up' : idx % 2 === 0;
      var cx = (orig.x + dest.x) / 2;
      var cy = up
        ? Math.max(16, Math.min(orig.y, dest.y) - 62)
        : Math.min(measured.h - 16, Math.max(orig.y, dest.y) + 62);
      var stroke = f.tone === 'amber' ? 'var(--th-alert)' : f.tone === 'teal' ? 'var(--th-wood-a)' : 'var(--th-accent)';
      var marker = f.tone === 'amber' ? 'url(#' + mA + ')' : f.tone === 'teal' ? 'url(#' + mT + ')' : 'url(#' + mB + ')';
      arcsHtml += '<path d="M ' + orig.x.toFixed(1) + ' ' + orig.y.toFixed(1) + ' Q ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + dest.x.toFixed(1) + ' ' + dest.y.toFixed(1) + '" fill="none" stroke="' + stroke + '" stroke-width="2.4" stroke-dasharray="6 5" marker-end="' + marker + '" opacity="0.88"/>';

      var node = document.createElement('div');
      node.className = 'lg-ec-tok lg-ec-fly';
      if (dest.role) node.setAttribute('data-role', dest.role);
      node.setAttribute('data-tone', dest.tone || f.tone || 'amber');
      node.innerHTML = orig.html;
      fx.appendChild(node);

      var badgeEl = null;
      if (f.badge) {
        badgeEl = document.createElement('div');
        badgeEl.className = 'lg-ec-fly-badge';
        badgeEl.innerHTML = rich(f.badge);
        badgeEl.style.opacity = '0';
        fx.appendChild(badgeEl);
      }

      flyers.push({ node: node, badgeEl: badgeEl, orig: orig, dest: dest, cx: cx, cy: cy, spec: f, flipped: false });
    });
    svg.innerHTML = arcsHtml;

    var glides = this.collectGlides(stage, fx, fromMap, toMap, skip);
    if (v.historyTex) this.pushHistoryLive(v.historyTex);
    this.updateCaptionLive(v.caption);
    this.cue('whoosh', false);

    var dur = v.duration || 1650;
    var start = performance.now();
    return new Promise(function (resolve) {
      self.animResolve = resolve;
      var step = function (now) {
        var raw = clamp01((now - start) / dur);
        // Land tokens by raw = 0.84, then softly dissolve trails & badges during 0.76 -> 1.00
        var u = easeInOut(clamp01(raw / 0.86));
        var trailFade = 1 - clamp01((raw - 0.74) / 0.24);
        svg.style.opacity = String(trailFade);

        flyers.forEach(function (fl) {
          var x = quad(fl.orig.x, fl.cx, fl.dest.x, u);
          var y = quad(fl.orig.y, fl.cy, fl.dest.y, u);
          var flip = fl.spec.flip !== false;
          var sx = flip ? Math.max(0.1, Math.abs(Math.cos(u * Math.PI))) : 1;
          var sc = 1 + 0.1 * Math.sin(u * Math.PI);
          if (u >= 0.5 && !fl.flipped) {
            fl.flipped = true;
            fl.node.innerHTML = fl.spec.toTex !== undefined ? texHtml(fl.spec.toTex) : fl.dest.html;
          }
          fl.node.style.left = x.toFixed(1) + 'px';
          fl.node.style.top = y.toFixed(1) + 'px';
          fl.node.style.transform = 'translate(-50%, -50%) scale(' + (sx * sc).toFixed(3) + ',' + sc.toFixed(3) + ')';
          if (fl.badgeEl) {
            var bIn = easeOut(clamp01((raw - 0.40) / 0.14));
            var bOut = 1 - clamp01((raw - 0.76) / 0.22);
            fl.badgeEl.style.left = x.toFixed(1) + 'px';
            fl.badgeEl.style.top = (y - 30 - (1 - bOut) * 8).toFixed(1) + 'px';
            fl.badgeEl.style.opacity = String(Math.min(bIn, bOut));
          }
        });
        self.applyGlides(glides, u);

        if (raw < 1) {
          self.raf = requestAnimationFrame(step);
        } else {
          self.raf = 0;
          self.finishWithPause(function () {
            self.commitTokensInPlace(v.nextTokens, v.caption);
          }, 240, resolve);
        }
      };
      self.raf = requestAnimationFrame(step);
    });
  };

  // Continuous 60fps magnetic draw-together of like terms + smooth emergence of merged tokens
  ExprCanvas.prototype.animateMerge = function (v, hurry) {
    var self = this;
    var measured = this.measureStage();
    if (hurry || !measured || !v.nextTokens) {
      if (v.historyTex) this.state.history.push(v.historyTex);
      this.state.tokens = clone(v.nextTokens || this.state.tokens);
      if (v.caption !== undefined) this.state.caption = v.caption;
      this.render();
      return Promise.resolve();
    }
    var stage = measured.stage, fromMap = measured.map;
    var toMap = this.measureTarget(stage, v.nextTokens);
    stage.classList.add('lg-ec-animating');
    var fx = stage.querySelector('.lg-ec-fx');
    var skip = {};
    var movers = [];

    // Collect newly created merged tokens so each group pulls directly toward its final slot
    var newTargets = (v.nextTokens || []).map(function (t) {
      var id = String(t.id);
      return !fromMap[id] && toMap[id] ? toMap[id] : null;
    }).filter(Boolean);

    (v.groups || []).forEach(function (g, gIdx) {
      var ids = (g.ids || []).map(String);
      var pts = ids.map(function (id) { return fromMap[id]; }).filter(Boolean);
      if (!pts.length) return;
      var dst = (g.toId && toMap[String(g.toId)]) || newTargets[gIdx] || null;
      var cx = dst ? dst.x : pts.reduce(function (a, b) { return a + b.x; }, 0) / pts.length;
      var cy = dst ? dst.y : pts.reduce(function (a, b) { return a + b.y; }, 0) / pts.length;
      ids.forEach(function (id) {
        skip[id] = true;
        var el = stage.querySelector('.lg-ec-row > .lg-ec-tok[data-id="' + id + '"]');
        if (el && fromMap[id]) {
          el.setAttribute('data-tone', g.tone || 'blue');
          movers.push({ el: el, dx: cx - fromMap[id].x, dy: cy - fromMap[id].y });
        }
      });
    });

    var arrivals = newTargets.map(function (dst) {
      var node = self.makeTargetNode(dst);
      fx.appendChild(node);
      return node;
    });

    var glides = this.collectGlides(stage, fx, fromMap, toMap, skip);
    if (v.historyTex) this.pushHistoryLive(v.historyTex);
    this.updateCaptionLive(v.caption);
    this.cue('pop', false);

    var dur = v.duration || 1400;
    var start = performance.now();
    return new Promise(function (resolve) {
      self.animResolve = resolve;
      var step = function (now) {
        var raw = clamp01((now - start) / dur);
        var pullU = easeInOut(clamp01(raw / 0.68));
        var glideU = easeInOut(raw);
        movers.forEach(function (m) {
          m.el.style.transform = 'translate(' + (m.dx * pullU).toFixed(1) + 'px,' + (m.dy * pullU).toFixed(1) + 'px) scale(' + lerp(1, 0.72, pullU).toFixed(3) + ')';
          m.el.style.opacity = String(1 - clamp01((raw - 0.42) / 0.26));
        });
        self.applyGlides(glides, glideU);

        var au = easeOut(clamp01((raw - 0.48) / 0.46));
        arrivals.forEach(function (node) {
          node.style.opacity = String(au);
          node.style.transform = 'translate(-50%, -50%) scale(' + lerp(0.72, 1, au).toFixed(3) + ')';
        });

        if (raw < 1) {
          self.raf = requestAnimationFrame(step);
        } else {
          self.raf = 0;
          self.finishWithPause(function () {
            self.commitTokensInPlace(v.nextTokens, v.caption);
          }, 240, resolve);
        }
      };
      self.raf = requestAnimationFrame(step);
    });
  };

  // Continuous 60fps collision + burst ring + floating 0 pop + seamless closing glide
  ExprCanvas.prototype.animateCancel = function (v, hurry) {
    var self = this;
    var measured = this.measureStage();
    if (hurry || !measured || !v.nextTokens) {
      if (v.historyTex) this.state.history.push(v.historyTex);
      this.state.tokens = clone(v.nextTokens || this.state.tokens);
      if (v.caption !== undefined) this.state.caption = v.caption;
      this.render();
      return Promise.resolve();
    }
    var stage = measured.stage, fromMap = measured.map;
    var toMap = this.measureTarget(stage, v.nextTokens);
    stage.classList.add('lg-ec-animating');
    var fx = stage.querySelector('.lg-ec-fx');
    var skip = {};
    var movers = [];
    var bursts = [];

    (v.pairs || []).forEach(function (pair) {
      var idA = String(pair[0]), idB = String(pair[1]);
      var a = fromMap[idA], b = fromMap[idB];
      if (!a || !b) return;
      var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      [idA, idB].forEach(function (id) {
        skip[id] = true;
        var el = stage.querySelector('.lg-ec-row > .lg-ec-tok[data-id="' + id + '"]');
        if (el) {
          el.setAttribute('data-tone', 'wrong');
          movers.push({ el: el, dx: mx - fromMap[id].x, dy: my - fromMap[id].y });
        }
      });
      var ring = document.createElement('div');
      ring.className = 'lg-ec-burst';
      ring.style.left = mx.toFixed(1) + 'px';
      ring.style.top = my.toFixed(1) + 'px';
      ring.style.opacity = '0';

      var pop = document.createElement('div');
      pop.className = 'lg-ec-zero-pop';
      pop.innerHTML = rich(v.badge || '0');
      pop.style.left = mx.toFixed(1) + 'px';
      pop.style.top = my.toFixed(1) + 'px';
      pop.style.opacity = '0';

      fx.appendChild(ring);
      fx.appendChild(pop);
      bursts.push({ ring: ring, pop: pop, my: my });
    });

    var glides = this.collectGlides(stage, fx, fromMap, toMap, skip);
    if (v.historyTex) this.pushHistoryLive(v.historyTex);
    this.updateCaptionLive(v.caption);
    this.cue('cancel', false);

    var dur = v.duration || 1500;
    var start = performance.now();
    return new Promise(function (resolve) {
      self.animResolve = resolve;
      var step = function (now) {
        var raw = clamp01((now - start) / dur);
        var hitU = easeInOut(clamp01(raw / 0.56));
        var glideU = easeInOut(clamp01((raw - 0.28) / 0.72));

        movers.forEach(function (m) {
          m.el.style.transform = 'translate(' + (m.dx * hitU).toFixed(1) + 'px,' + (m.dy * hitU).toFixed(1) + 'px) scale(' + lerp(1, 0.52, hitU).toFixed(3) + ')';
          m.el.style.opacity = String(1 - clamp01((raw - 0.40) / 0.20));
        });
        self.applyGlides(glides, glideU);

        if (raw > 0.40) {
          var bu = easeOut(clamp01((raw - 0.40) / 0.56));
          bursts.forEach(function (b) {
            b.ring.style.opacity = String(Math.max(0, 1 - bu));
            b.ring.style.transform = 'translate(-50%, -50%) scale(' + lerp(0.45, 3.0, bu).toFixed(2) + ')';
            b.pop.style.opacity = String(Math.sin(bu * Math.PI));
            b.pop.style.top = (b.my - 30 * bu).toFixed(1) + 'px';
          });
        }

        if (raw < 1) {
          self.raf = requestAnimationFrame(step);
        } else {
          self.raf = 0;
          self.finishWithPause(function () {
            self.commitTokensInPlace(v.nextTokens, v.caption);
          }, 240, resolve);
        }
      };
      self.raf = requestAnimationFrame(step);
    });
  };

  // Continuous 60fps factor clone arc flights + smooth cross-fade into expanded tokens
  ExprCanvas.prototype.animateDistribute = function (v, hurry) {
    var self = this;
    var measured = this.measureStage();
    if (hurry || !measured || !v.nextTokens) {
      if (v.historyTex) this.state.history.push(v.historyTex);
      this.state.tokens = clone(v.nextTokens || this.state.tokens);
      if (v.caption !== undefined) this.state.caption = v.caption;
      this.render();
      return Promise.resolve();
    }
    var stage = measured.stage, fromMap = measured.map;
    var toMap = this.measureTarget(stage, v.nextTokens);
    stage.classList.add('lg-ec-animating');
    var fx = stage.querySelector('.lg-ec-fx');
    var svg = fx.querySelector('.lg-ec-svg');
    var src = fromMap[String(v.factorId)];
    if (!src) {
      if (v.historyTex) this.pushHistoryLive(v.historyTex);
      this.commitTokensInPlace(v.nextTokens, v.caption);
      return Promise.resolve();
    }

    var flyers = [];
    var arcs = '';
    (v.targets || []).forEach(function (tid, i) {
      var dst = fromMap[String(tid)];
      if (!dst) return;
      var cx = (src.x + dst.x) / 2;
      var cy = Math.max(14, src.y - 44 - i * 22);
      arcs += '<path d="M ' + src.x.toFixed(1) + ' ' + src.y.toFixed(1) + ' Q ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + dst.x.toFixed(1) + ' ' + dst.y.toFixed(1) + '" fill="none" stroke="var(--th-accent)" stroke-width="2.4" stroke-dasharray="5 4" opacity="0.86"/>';
      var node = document.createElement('div');
      node.className = 'lg-ec-tok lg-ec-fly';
      node.setAttribute('data-tone', i % 2 === 0 ? 'blue' : 'amber');
      node.innerHTML = src.html;
      fx.appendChild(node);
      flyers.push({ node: node, cx: cx, cy: cy, dst: dst });
    });
    svg.innerHTML = arcs;

    // Surviving tokens (like '=', 'x', '+11') glide solidly; target terms ('x', '+3') glide into their product slots ('2x', '+6') while morphing; wrappers ('2', '(', ')') dissolve smoothly
    var skip = {};
    var fadeOuts = [];
    var newTargets = (v.nextTokens || []).map(function (t) {
      var id = String(t.id);
      return !fromMap[id] && toMap[id] ? toMap[id] : null;
    }).filter(Boolean);

    var targetIds = (v.targets || []).map(String);
    var morphPairs = [];
    var usedNew = {};
    targetIds.forEach(function (tid, idx) {
      var el = stage.querySelector('.lg-ec-row > .lg-ec-tok[data-id="' + tid + '"]');
      var srcTok = fromMap[tid];
      var dstTok = newTargets[idx] || null;
      if (el && srcTok && dstTok && !toMap[tid]) {
        skip[tid] = true;
        usedNew[dstTok.id] = true;
        var morphNode = self.makeTargetNode(dstTok);
        morphNode.style.left = srcTok.x.toFixed(1) + 'px';
        morphNode.style.top = srcTok.y.toFixed(1) + 'px';
        morphNode.style.transform = 'translate(-50%, -50%)';
        morphNode.style.opacity = '0';
        fx.appendChild(morphNode);
        morphPairs.push({ el: el, src: srcTok, dst: dstTok, dx: dstTok.x - srcTok.x, dy: dstTok.y - srcTok.y, node: morphNode });
      }
    });

    stage.querySelectorAll('.lg-ec-row > .lg-ec-tok').forEach(function (el) {
      var id = el.getAttribute('data-id');
      if (!skip[id] && !toMap[id]) {
        skip[id] = true;
        fadeOuts.push(el);
      }
    });

    var arrivals = [];
    newTargets.forEach(function (dst) {
      if (usedNew[dst.id]) return;
      var node = self.makeTargetNode(dst);
      fx.appendChild(node);
      arrivals.push(node);
    });

    var glides = this.collectGlides(stage, fx, fromMap, toMap, skip);
    if (v.historyTex) this.pushHistoryLive(v.historyTex);
    this.updateCaptionLive(v.caption);
    this.cue('whoosh', false);

    var dur = v.duration || 1550;
    var start = performance.now();
    return new Promise(function (resolve) {
      self.animResolve = resolve;
      var step = function (now) {
        var raw = clamp01((now - start) / dur);
        var flyU = easeInOut(clamp01(raw / 0.56));
        var glideU = easeInOut(clamp01((raw - 0.34) / 0.64));

        flyers.forEach(function (fl) {
          fl.node.style.left = quad(src.x, fl.cx, fl.dst.x, flyU).toFixed(1) + 'px';
          fl.node.style.top = quad(src.y, fl.cy, fl.dst.y, flyU).toFixed(1) + 'px';
          fl.node.style.transform = 'translate(-50%, -50%) scale(' + lerp(0.92, 0.72, flyU).toFixed(2) + ')';
          fl.node.style.opacity = String(Math.min(1, raw * 6) * (1 - clamp01((raw - 0.46) / 0.16)));
        });
        svg.style.opacity = String(1 - clamp01((raw - 0.48) / 0.22));

        var oldFade = 1 - clamp01((raw - 0.36) / 0.24);
        fadeOuts.forEach(function (el) {
          el.style.opacity = String(oldFade);
          el.style.transform = 'scale(' + lerp(1, 0.72, 1 - oldFade).toFixed(3) + ')';
        });

        var morphOut = 1 - clamp01((raw - 0.46) / 0.24);
        var morphIn = easeOut(clamp01((raw - 0.46) / 0.32));
        morphPairs.forEach(function (mp) {
          var cx = mp.src.x + mp.dx * glideU;
          var cy = mp.src.y + mp.dy * glideU;
          mp.el.style.transform = 'translate(' + (mp.dx * glideU).toFixed(1) + 'px,' + (mp.dy * glideU).toFixed(1) + 'px)';
          mp.el.style.opacity = String(morphOut);
          mp.node.style.left = cx.toFixed(1) + 'px';
          mp.node.style.top = cy.toFixed(1) + 'px';
          mp.node.style.opacity = String(morphIn);
          mp.node.style.transform = 'translate(-50%, -50%) scale(' + lerp(0.92, 1, morphIn).toFixed(3) + ')';
        });

        self.applyGlides(glides, glideU);

        var au = easeOut(clamp01((raw - 0.52) / 0.44));
        arrivals.forEach(function (node) {
          node.style.opacity = String(au);
          node.style.transform = 'translate(-50%, -50%) scale(' + lerp(0.80, 1, au).toFixed(3) + ')';
        });

        if (raw < 1) {
          self.raf = requestAnimationFrame(step);
        } else {
          self.raf = 0;
          self.finishWithPause(function () {
            self.commitTokensInPlace(v.nextTokens, v.caption);
          }, 240, resolve);
        }
      };
      self.raf = requestAnimationFrame(step);
    });
  };

  // Continuous 60fps coefficient slide underneath numerator + smooth morph into fraction (+ optional flipRel)
  ExprCanvas.prototype.animateDivide = function (v, hurry) {
    var self = this;
    var measured = this.measureStage();
    if (hurry || !measured || !v.nextTokens) {
      if (v.historyTex) this.state.history.push(v.historyTex);
      this.state.tokens = clone(v.nextTokens || this.state.tokens);
      if (v.caption !== undefined) this.state.caption = v.caption;
      this.render();
      return Promise.resolve();
    }
    var stage = measured.stage, fromMap = measured.map;
    var toMap = this.measureTarget(stage, v.nextTokens);
    stage.classList.add('lg-ec-animating');
    var fx = stage.querySelector('.lg-ec-fx');
    var svg = fx.querySelector('.lg-ec-svg');
    var src = fromMap[String(v.coeffId)];
    var num = fromMap[String(v.numId)];
    if (!src || !num) {
      if (v.historyTex) this.pushHistoryLive(v.historyTex);
      this.commitTokensInPlace(v.nextTokens, v.caption);
      return Promise.resolve();
    }

    var liveCoeff = stage.querySelector('.lg-ec-row > .lg-ec-tok[data-id="' + String(v.coeffId) + '"]');
    if (liveCoeff) liveCoeff.classList.add('lg-ec-ghost');
    var liveNum = stage.querySelector('.lg-ec-row > .lg-ec-tok[data-id="' + String(v.numId) + '"]');

    // Aim the sliding coefficient underneath the final fraction slot when present
    var newTargets = (v.nextTokens || []).map(function (t) {
      var id = String(t.id);
      return !fromMap[id] && toMap[id] ? toMap[id] : null;
    }).filter(Boolean);
    var fracDst = newTargets[0] || num;
    var dstX = fracDst.x;
    var dstY = fracDst.y + 24;
    var cx = (src.x + dstX) / 2;
    var cy = Math.min(measured.h - 14, Math.max(src.y, num.y) + 56);
    svg.innerHTML = '<path d="M ' + src.x.toFixed(1) + ' ' + src.y.toFixed(1) + ' Q ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + dstX.toFixed(1) + ' ' + dstY.toFixed(1) + '" fill="none" stroke="var(--th-wood-a)" stroke-width="2.5" stroke-dasharray="6 4"/>';

    var flyer = document.createElement('div');
    flyer.className = 'lg-ec-tok lg-ec-fly';
    flyer.setAttribute('data-tone', v.flipRel ? 'amber' : 'teal');
    flyer.innerHTML = src.html;
    fx.appendChild(flyer);

    var skip = {};
    skip[String(v.coeffId)] = true;
    skip[String(v.numId)] = true;

    // Optional relation-sign flip for dividing an inequality by a negative number
    var relFlip = null;
    if (v.flipRel) {
      var relId = typeof v.flipRel === 'string'
        ? v.flipRel
        : (typeof v.flipRel === 'object' && v.flipRel.id ? String(v.flipRel.id) : null);
      if (!relId) {
        var found = (this.state.tokens || []).filter(function (t) { return inferRole(t) === 'rel' || inferRole(t) === 'eq'; })[0];
        if (found) relId = String(found.id);
      }
      var relEl = relId ? stage.querySelector('.lg-ec-row > .lg-ec-tok[data-id="' + relId + '"]') : null;
      var relSrc = relId ? fromMap[relId] : null;
      var relDst = relId ? toMap[relId] : null;
      if (relEl && relSrc) {
        skip[relId] = true;
        var badgeText = (typeof v.flipRel === 'object' && v.flipRel.badge) ? v.flipRel.badge : '除负数变号';
        var toTex = (typeof v.flipRel === 'object' && v.flipRel.toTex) ? v.flipRel.toTex : (relDst ? '' : '');
        var badgeEl = document.createElement('div');
        badgeEl.className = 'lg-ec-fly-badge';
        badgeEl.innerHTML = rich(badgeText);
        badgeEl.style.left = relSrc.x.toFixed(1) + 'px';
        badgeEl.style.top = (relSrc.y - 30).toFixed(1) + 'px';
        badgeEl.style.opacity = '0';
        fx.appendChild(badgeEl);
        relFlip = {
          el: relEl,
          badge: badgeEl,
          src: relSrc,
          dst: relDst || relSrc,
          toTex: toTex,
          toHtml: relDst ? relDst.html : '',
          toTone: relDst ? relDst.tone : 'amber',
          swapped: false
        };
      }
    }

    var arrivals = newTargets.map(function (dst) {
      var node = self.makeTargetNode(dst);
      fx.appendChild(node);
      return node;
    });

    var glides = this.collectGlides(stage, fx, fromMap, toMap, skip);
    if (v.historyTex) this.pushHistoryLive(v.historyTex);
    this.updateCaptionLive(v.caption);
    this.cue('whoosh', false);

    var dur = v.duration || 1550;
    var start = performance.now();
    return new Promise(function (resolve) {
      self.animResolve = resolve;
      var step = function (now) {
        var raw = clamp01((now - start) / dur);
        var slideU = easeInOut(clamp01(raw / 0.64));
        var glideU = easeInOut(clamp01(raw / 0.88));

        flyer.style.left = quad(src.x, cx, dstX, slideU).toFixed(1) + 'px';
        flyer.style.top = quad(src.y, cy, dstY, slideU).toFixed(1) + 'px';
        flyer.style.transform = 'translate(-50%, -50%) scale(' + lerp(1, 0.80, slideU).toFixed(2) + ')';
        flyer.style.opacity = String(1 - clamp01((raw - 0.54) / 0.24));
        svg.style.opacity = String(1 - clamp01((raw - 0.56) / 0.24));

        if (liveNum) {
          var numDx = (fracDst.x - num.x) * slideU;
          var numDy = (fracDst.y - num.y) * slideU;
          liveNum.style.transform = 'translate(' + numDx.toFixed(1) + 'px,' + numDy.toFixed(1) + 'px)';
          liveNum.style.opacity = String(1 - clamp01((raw - 0.50) / 0.24));
        }

        self.applyGlides(glides, glideU);

        if (relFlip) {
          var rdx = (relFlip.dst.x - relFlip.src.x) * glideU;
          var rdy = (relFlip.dst.y - relFlip.src.y) * glideU;
          if (raw > 0.28) {
            var fu = clamp01((raw - 0.28) / 0.44);
            var sx = Math.max(0.08, Math.abs(Math.cos(fu * Math.PI)));
            var sc = 1 + 0.14 * Math.sin(fu * Math.PI);
            relFlip.el.style.transform = 'translate(' + rdx.toFixed(1) + 'px,' + rdy.toFixed(1) + 'px) scale(' + (sx * sc).toFixed(3) + ',' + sc.toFixed(3) + ')';
            var bIn = easeOut(clamp01((raw - 0.30) / 0.14));
            var bOut = 1 - clamp01((raw - 0.76) / 0.22);
            relFlip.badge.style.left = (relFlip.src.x + rdx).toFixed(1) + 'px';
            relFlip.badge.style.top = (relFlip.src.y + rdy - 30 - (1 - bOut) * 6).toFixed(1) + 'px';
            relFlip.badge.style.opacity = String(Math.min(bIn, bOut));
            if (fu >= 0.5 && !relFlip.swapped) {
              relFlip.swapped = true;
              if (relFlip.toTone) relFlip.el.setAttribute('data-tone', relFlip.toTone);
              relFlip.el.innerHTML = relFlip.toHtml || (relFlip.toTex ? texHtml(relFlip.toTex) : relFlip.el.innerHTML);
              self.cue('sparkle', false);
            }
          } else {
            relFlip.el.style.transform = 'translate(' + rdx.toFixed(1) + 'px,' + rdy.toFixed(1) + 'px)';
          }
        }

        var au = easeOut(clamp01((raw - 0.54) / 0.42));
        arrivals.forEach(function (node) {
          node.style.opacity = String(au);
          node.style.transform = 'translate(-50%, -50%) scale(' + lerp(0.84, 1, au).toFixed(3) + ')';
        });

        if (raw < 1) {
          self.raf = requestAnimationFrame(step);
        } else {
          self.raf = 0;
          self.finishWithPause(function () {
            self.commitTokensInPlace(v.nextTokens, v.caption);
          }, 240, resolve);
        }
      };
      self.raf = requestAnimationFrame(step);
    });
  };

  ExprCanvas.prototype.call = function (name, v, ctx) {
    var hurry = !!(ctx && ctx.hurry);
    this.cancelAnim();

    if (name === 'transform.load' || name === 'transform.set') {
      v = v || {};
      if (v.title !== undefined) this.state.title = v.title;
      if (v.badge !== undefined) this.state.badge = v.badge;
      if (v.tokens !== undefined) this.state.tokens = clone(v.tokens);
      if (v.history !== undefined) this.state.history = clone(v.history);
      if (v.caption !== undefined) this.state.caption = v.caption;
      this.state.highlighted = v.highlighted ? [].concat(v.highlighted).map(String) : [];
      this.state.spotlight = v.spotlight ? [].concat(v.spotlight).map(String) : null;
      this.render();
      return;
    }

    if (name === 'transform.split') return this.animateSplit(v || {}, hurry);
    if (name === 'transform.pack') return this.animatePack(v || {}, hurry);
    if (name === 'transform.move') return this.animateMove(v || {}, hurry);
    if (name === 'transform.merge') return this.animateMerge(v || {}, hurry);
    if (name === 'transform.cancel') return this.animateCancel(v || {}, hurry);
    if (name === 'transform.distribute') return this.animateDistribute(v || {}, hurry);
    if (name === 'transform.divide') return this.animateDivide(v || {}, hurry);

    if (name === 'point.highlight') {
      this.state.highlighted = [].concat(v || []).map(String);
      this.render();
      return;
    }
    if (name === 'point.spotlight') {
      var list = v === null || v === undefined ? [] : [].concat(v).map(String);
      this.state.spotlight = list.length ? list : null;
      this.render();
      return;
    }
    if (name === 'point.clear') {
      this.state.highlighted = [];
      this.state.spotlight = null;
      this.render();
      return;
    }
    if (name === 'positions.rect') {
      var el = v ? this.root.querySelector('[data-id="' + String(v) + '"]') : null;
      var target = el || this.root;
      var r = target.getBoundingClientRect();
      return r.width ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
    }

    throw new Error('expr-canvas: unknown command ' + name);
  };

  LessonComponents.register('expr-canvas', {
    interfaces: ['transform', 'point', 'positions'],
    fluid: true,
    create: function (host, input, env) { return new ExprCanvas(host, input, env); }
  });
})();
