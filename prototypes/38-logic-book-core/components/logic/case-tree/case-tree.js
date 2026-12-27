/* ============================================================
   logic/case-tree — Live branching decision & candidate-verification
   tree with responsive SVG connectors (wide fan-out and narrow left-rail).
   Self-contained logic component; renders math via LessonMath (base/katex)
   and plays subtle Web Audio cues via Sound.cue (base/sound).

   Interfaces: branch, point, positions.
   Commands:
     branch.load      load root, branches, candidate roots, summary, caption
     branch.open      smoothly reveal branch ID(s) and draw SVG curves
     branch.keep      stamp branch ID(s) valid
     branch.dismiss   stamp branch ID(s) invalid / contradiction
     branch.test      reveal, keep, or dismiss candidate root chips
     branch.summary   reveal final summary pill below the tree
     point.highlight / point.spotlight / point.clear
     positions.rect   bounding rect of any branch/chip/root/summary id or root
   Events:
     branch.tap       { name: 'branch.tap', id }
   ============================================================ */
(function () {
  var MIN_K = 0.68;
  var SVG_NS = 'http://www.w3.org/2000/svg';

  function still() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function clone(v) {
    return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  }
  function arr(v) {
    return v === undefined || v === null ? [] : [].concat(v);
  }
  function addUnique(list, items) {
    arr(items).forEach(function (x) {
      var s = String(x);
      if (list.indexOf(s) < 0) list.push(s);
    });
  }
  function removeItems(list, items) {
    var rm = arr(items).map(String);
    return list.filter(function (x) { return rm.indexOf(x) < 0; });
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
  // Renders explicit tex/text object or plain string (auto-detecting $...$ or CJK).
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

  function defaultState(input) {
    var i = input || {};
    var branches = clone(i.branches || []);
    var opened = [];
    var revealedRoots = [];
    branches.forEach(function (b) {
      if (!b.hidden) opened.push(String(b.id));
      (b.roots || []).forEach(function (r) {
        if (!r.hidden) revealedRoots.push(String(r.id));
      });
    });
    return {
      title: i.title || '',
      badge: i.badge || '',
      root: i.root !== undefined ? clone(i.root) : '',
      branches: branches,
      opened: opened,
      kept: arr(i.kept).map(String),
      dismissed: arr(i.dismissed).map(String),
      branchLabels: clone(i.branchLabels || {}),
      revealedRoots: revealedRoots,
      keptRoots: arr(i.keptRoots).map(String),
      dismissedRoots: arr(i.dismissedRoots).map(String),
      summary: i.summary || '',
      caption: i.caption || '',
      highlighted: [],
      spotlighted: []
    };
  }

  function CaseTree(host, input, env) {
    LessonComponents.Base.call(this);
    this.host = host;
    this.env = env || {};
    this.drawRaf = 0;
    this.timers = [];
    this.animResolve = null;
    this.state = defaultState(input);

    this.root = document.createElement('div');
    this.root.className = 'lg-ct';
    if (window.Sound && Sound.pressable) Sound.pressable(this.root);
    host.appendChild(this.root);

    var self = this;
    this.root.addEventListener('click', function (ev) {
      var chip = ev.target && ev.target.closest ? ev.target.closest('[data-chip-id]') : null;
      if (chip && self.root.contains(chip)) {
        ev.stopPropagation();
        self.emit({ name: 'branch.tap', id: chip.getAttribute('data-chip-id') });
        return;
      }
      var card = ev.target && ev.target.closest ? ev.target.closest('[data-branch-id]') : null;
      if (card && self.root.contains(card)) {
        self.emit({ name: 'branch.tap', id: card.getAttribute('data-branch-id') });
      }
    });
    this.root.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      var chip = ev.target && ev.target.closest ? ev.target.closest('[data-chip-id]') : null;
      if (chip && self.root.contains(chip)) {
        ev.preventDefault();
        ev.stopPropagation();
        self.emit({ name: 'branch.tap', id: chip.getAttribute('data-chip-id') });
        return;
      }
      var card = ev.target && ev.target.closest ? ev.target.closest('[data-branch-id]') : null;
      if (card && self.root.contains(card)) {
        ev.preventDefault();
        self.emit({ name: 'branch.tap', id: card.getAttribute('data-branch-id') });
      }
    });

    if (window.ResizeObserver) {
      this.ro = new ResizeObserver(function () {
        if (!self.root.isConnected) {
          self.ro.disconnect();
          return;
        }
        self.scheduleDraw();
      });
      this.ro.observe(this.root);
    }

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        if (self.root.isConnected) self.scheduleDraw();
      });
    }

    this.render({ noAnim: true });
  }
  CaseTree.prototype = Object.create(LessonComponents.Base.prototype);

  CaseTree.prototype.schedule = function (fn, ms) {
    var self = this;
    var id = setTimeout(function () {
      self.timers = self.timers.filter(function (t) { return t !== id; });
      fn();
    }, ms);
    this.timers.push(id);
    return id;
  };

  CaseTree.prototype.cancelAnim = function () {
    if (this.drawRaf) {
      cancelAnimationFrame(this.drawRaf);
      this.drawRaf = 0;
    }
    this.timers.forEach(function (id) { clearTimeout(id); });
    this.timers = [];
    if (this.animResolve) {
      var r = this.animResolve;
      this.animResolve = null;
      r();
    }
  };

  CaseTree.prototype.stop = function () {
    this.cancelAnim();
  };

  CaseTree.prototype.fit = function (view) {
    var r = this.root;
    r.style.setProperty('--lg-ct-k', '1');
    if (view && view.height && r.offsetHeight > view.height) {
      var k = Math.max(MIN_K, view.height / r.offsetHeight);
      r.style.setProperty('--lg-ct-k', k.toFixed(3));
    }
    this.drawConnectors();
    this.scheduleDraw();
  };

  CaseTree.prototype.getState = function () {
    return clone(this.state);
  };

  CaseTree.prototype.setState = function (s) {
    this.cancelAnim();
    if (!s || typeof s !== 'object') return;
    this.state = {
      title: s.title || '',
      badge: s.badge || '',
      root: s.root !== undefined ? clone(s.root) : '',
      branches: clone(s.branches || []),
      opened: arr(s.opened).map(String),
      kept: arr(s.kept).map(String),
      dismissed: arr(s.dismissed).map(String),
      branchLabels: clone(s.branchLabels || {}),
      revealedRoots: arr(s.revealedRoots).map(String),
      keptRoots: arr(s.keptRoots).map(String),
      dismissedRoots: arr(s.dismissedRoots).map(String),
      summary: s.summary || '',
      caption: s.caption || '',
      highlighted: arr(s.highlighted).map(String),
      spotlighted: arr(s.spotlighted).map(String)
    };
    this.render({ noAnim: true });
  };

  CaseTree.prototype.findById = function (id) {
    var key = String(id);
    var nodes = this.root.querySelectorAll('[data-id]');
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].getAttribute('data-id') === key) return nodes[i];
    }
    return null;
  };

  CaseTree.prototype.scheduleDraw = function (animateIds) {
    var self = this;
    if (this.drawRaf) cancelAnimationFrame(this.drawRaf);
    this.drawRaf = requestAnimationFrame(function () {
      self.drawRaf = 0;
      self.drawConnectors(animateIds);
    });
  };

  // Draws SVG curves from the root card to every currently open branch card.
  // Automatically switches between a wide fan-out curve and a narrow left-rail trunk.
  CaseTree.prototype.drawConnectors = function (animateIds) {
    var canvas = this.root.querySelector('.lg-ct-canvas');
    var svg = this.root.querySelector('.lg-ct-svg');
    var rootEl = this.root.querySelector('.lg-ct-root');
    if (!canvas || !svg || !rootEl) return;

    var cards = Array.prototype.slice.call(canvas.querySelectorAll('.lg-ct-card'));
    var cw = canvas.clientWidth;
    var ch = canvas.clientHeight;
    svg.setAttribute('viewBox', '0 0 ' + Math.max(1, cw) + ' ' + Math.max(1, ch));
    svg.innerHTML = '';
    if (!cards.length || !cw || !ch) return;

    var cRect = canvas.getBoundingClientRect();
    var sx = canvas.offsetWidth ? cRect.width / canvas.offsetWidth : 1;
    var sy = canvas.offsetHeight ? cRect.height / canvas.offsetHeight : 1;
    var rRect = rootEl.getBoundingClientRect();
    var rootCx = (rRect.left - cRect.left + rRect.width / 2) / sx;
    var rootBottom = (rRect.bottom - cRect.top) / sy;

    var boxes = cards.map(function (el) {
      var r = el.getBoundingClientRect();
      return {
        id: el.getAttribute('data-id'),
        left: (r.left - cRect.left) / sx,
        top: (r.top - cRect.top) / sy,
        width: r.width / sx,
        height: r.height / sy,
        cx: (r.left - cRect.left + r.width / 2) / sx
      };
    });

    // Detect stacked single-column layout (narrow viewport / 360px container).
    var stacked = (boxes.length > 1 && Math.abs(boxes[1].left - boxes[0].left) < 12 && boxes[1].top > boxes[0].top + 10) ||
      (cw <= 460 && boxes[0].left >= 16);

    var s = this.state;
    var animSet = arr(animateIds).map(String);
    var pathsToAnimate = [];

    var addDot = function (cx, cy, cls) {
      var dot = document.createElementNS(SVG_NS, 'circle');
      dot.setAttribute('cx', cx.toFixed(1));
      dot.setAttribute('cy', cy.toFixed(1));
      dot.setAttribute('r', '3.5');
      dot.setAttribute('class', cls);
      svg.appendChild(dot);
    };

    addDot(rootCx, rootBottom, 'lg-ct-dot');

    var railX = stacked ? Math.max(8, boxes[0].left - 13) : 0;
    var turnY = stacked ? rootBottom + Math.max(6, Math.min(14, (boxes[0].top - rootBottom) * 0.45)) : 0;

    boxes.forEach(function (box) {
      var isKeep = s.kept.indexOf(box.id) >= 0;
      var isDrop = s.dismissed.indexOf(box.id) >= 0;
      var isLit = s.highlighted.indexOf(box.id) >= 0 || s.spotlighted.indexOf(box.id) >= 0;

      var d;
      var endX, endY;
      if (stacked) {
        var cy = box.top + Math.min(26, box.height * 0.45);
        var rad = 7;
        endX = box.left;
        endY = cy;
        d = 'M ' + rootCx.toFixed(1) + ' ' + rootBottom.toFixed(1) +
          ' L ' + rootCx.toFixed(1) + ' ' + turnY.toFixed(1) +
          ' Q ' + rootCx.toFixed(1) + ' ' + (turnY + rad).toFixed(1) + ' ' + (rootCx - rad).toFixed(1) + ' ' + (turnY + rad).toFixed(1) +
          ' L ' + (railX + rad).toFixed(1) + ' ' + (turnY + rad).toFixed(1) +
          ' Q ' + railX.toFixed(1) + ' ' + (turnY + rad).toFixed(1) + ' ' + railX.toFixed(1) + ' ' + (turnY + rad * 2).toFixed(1) +
          ' L ' + railX.toFixed(1) + ' ' + Math.max(turnY + rad * 2, cy - rad).toFixed(1) +
          ' Q ' + railX.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + (railX + rad).toFixed(1) + ' ' + cy.toFixed(1) +
          ' L ' + endX.toFixed(1) + ' ' + endY.toFixed(1);
      } else {
        var midY = rootBottom + (box.top - rootBottom) * 0.54;
        endX = box.cx;
        endY = box.top;
        d = 'M ' + rootCx.toFixed(1) + ' ' + rootBottom.toFixed(1) +
          ' C ' + rootCx.toFixed(1) + ' ' + midY.toFixed(1) +
          ', ' + endX.toFixed(1) + ' ' + midY.toFixed(1) +
          ', ' + endX.toFixed(1) + ' ' + endY.toFixed(1);
      }

      var p = document.createElementNS(SVG_NS, 'path');
      var cls = 'lg-ct-edge';
      var dotCls = 'lg-ct-dot';
      if (isKeep) { cls += ' lg-ct-edge-keep'; dotCls = 'lg-ct-dot-keep'; }
      else if (isDrop) { cls += ' lg-ct-edge-drop'; dotCls = 'lg-ct-dot-drop'; }
      else if (isLit) { cls += ' lg-ct-edge-lit'; }

      p.setAttribute('d', d);
      p.setAttribute('class', cls);
      svg.appendChild(p);
      addDot(endX, endY, dotCls);

      if (animSet.indexOf(box.id) >= 0) {
        pathsToAnimate.push({ el: p, isDrop: isDrop });
      }
    });

    if (pathsToAnimate.length) {
      pathsToAnimate.forEach(function (item) {
        if (!item.el.getTotalLength) return;
        var len = item.el.getTotalLength();
        if (!len) return;
        item.el.style.strokeDasharray = len.toFixed(1);
        item.el.style.strokeDashoffset = len.toFixed(1);
        item.el.getBoundingClientRect();
        item.el.style.transition = 'stroke-dashoffset 0.42s cubic-bezier(0.22, 1, 0.36, 1)';
        item.el.style.strokeDashoffset = '0';
      });
      this.schedule(function () {
        pathsToAnimate.forEach(function (item) {
          item.el.style.transition = '';
          item.el.style.strokeDashoffset = '';
          if (!item.isDrop) item.el.style.strokeDasharray = '';
        });
      }, 450);
    }
  };

  CaseTree.prototype.render = function (opts) {
    opts = opts || {};
    var noAnim = !!opts.noAnim;
    var newOpen = !noAnim ? arr(opts.newOpen).map(String) : [];
    var newChips = !noAnim ? arr(opts.newChips).map(String) : [];
    var newSummary = !noAnim && !!opts.newSummary;
    var s = this.state;

    var hasSpot = s.spotlighted.length > 0;
    this.root.classList.toggle('lg-ct-has-spot', hasSpot);

    var html = '';
    if (s.title || s.badge) {
      html += '<div class="lg-ct-head">' +
        '<div class="lg-ct-title">' + esc(s.title) + '</div>' +
        (s.badge ? '<div class="lg-ct-badge">' + esc(s.badge) + '</div>' : '') +
      '</div>';
    }

    var rootCls = ['lg-ct-root'];
    if (s.highlighted.indexOf('root') >= 0) rootCls.push('lg-ct-lit');
    if (s.spotlighted.indexOf('root') >= 0) rootCls.push('lg-ct-spot');

    html += '<div class="lg-ct-canvas">' +
      '<svg class="lg-ct-svg" aria-hidden="true"></svg>' +
      '<div class="' + rootCls.join(' ') + '" data-id="root">' + fmt(s.root) + '</div>' +
      '<div class="lg-ct-lanes">';

    (s.branches || []).forEach(function (b) {
      var bid = String(b.id);
      if (s.opened.indexOf(bid) < 0) return;

      var isKeep = s.kept.indexOf(bid) >= 0;
      var isDrop = s.dismissed.indexOf(bid) >= 0;
      var isLit = s.highlighted.indexOf(bid) >= 0;
      var isSpot = s.spotlighted.indexOf(bid) >= 0;

      var visibleRoots = (b.roots || []).filter(function (r) {
        return s.revealedRoots.indexOf(String(r.id)) >= 0;
      });
      var hasSpotChild = visibleRoots.some(function (r) {
        return s.spotlighted.indexOf(String(r.id)) >= 0;
      });

      var cls = ['lg-ct-card'];
      if (isKeep) cls.push('lg-ct-keep');
      if (isDrop) cls.push('lg-ct-drop');
      if (isLit) cls.push('lg-ct-lit');
      if (isSpot) cls.push('lg-ct-spot');
      if (hasSpotChild) cls.push('lg-ct-has-spot-child');
      if (newOpen.indexOf(bid) >= 0) cls.push('lg-ct-anim-open');

      var customLabel = s.branchLabels[bid];
      var stamp = '';
      if (isKeep) {
        stamp = '<div class="lg-ct-stamp lg-ct-stamp-keep">✓ ' + esc(customLabel || b.keepLabel || '成立') + '</div>';
      } else if (isDrop) {
        stamp = '<div class="lg-ct-stamp lg-ct-stamp-drop">✕ ' + esc(customLabel || b.dropLabel || '矛盾') + '</div>';
      }

      html += '<div class="' + cls.join(' ') + '" data-id="' + esc(bid) + '" data-branch-id="' + esc(bid) + '" role="button" tabindex="0">' +
        '<div class="lg-ct-card-top">' +
          '<div class="lg-ct-cond">' + fmt(b.cond) + '</div>' +
          stamp +
        '</div>' +
        (b.body ? '<div class="lg-ct-body">' + fmt(b.body) + '</div>' : '') +
        (b.note ? '<div class="lg-ct-note">' + rich(b.note) + '</div>' : '');

      if (visibleRoots.length) {
        html += '<div class="lg-ct-roots">';
        visibleRoots.forEach(function (r) {
          var rid = String(r.id);
          var rKeep = s.keptRoots.indexOf(rid) >= 0;
          var rDrop = s.dismissedRoots.indexOf(rid) >= 0;
          var rLit = s.highlighted.indexOf(rid) >= 0;
          var rSpot = s.spotlighted.indexOf(rid) >= 0;
          var rCls = ['lg-ct-rchip'];
          if (rKeep) rCls.push('lg-ct-rchip-keep');
          if (rDrop) rCls.push('lg-ct-rchip-drop');
          if (rLit) rCls.push('lg-ct-lit');
          if (rSpot) rCls.push('lg-ct-spot');
          if (newChips.indexOf(rid) >= 0) rCls.push('lg-ct-anim-chip');

          var rMark = rKeep ? '<div class="lg-ct-rmark" aria-hidden="true">✓</div>'
            : (rDrop ? '<div class="lg-ct-rmark" aria-hidden="true">✕</div>' : '');

          html += '<div class="' + rCls.join(' ') + '" data-id="' + esc(rid) + '" data-chip-id="' + esc(rid) + '" role="button" tabindex="0">' +
            rMark +
            '<div class="lg-ct-rlabel">' + fmt(r.label) + '</div>' +
          '</div>';
        });
        html += '</div>';
      }

      html += '</div>';
    });

    html += '</div></div>';

    if (s.summary) {
      var sumCls = ['lg-ct-summary'];
      if (s.highlighted.indexOf('summary') >= 0) sumCls.push('lg-ct-lit');
      if (s.spotlighted.indexOf('summary') >= 0) sumCls.push('lg-ct-spot');
      if (newSummary) sumCls.push('lg-ct-anim-summary');
      html += '<div class="' + sumCls.join(' ') + '" data-id="summary">' +
        '<div class="lg-ct-summary-dot" aria-hidden="true">∴</div>' +
        '<div class="lg-ct-summary-text">' + rich(s.summary) + '</div>' +
      '</div>';
    }

    if (s.caption) {
      html += '<div class="lg-ct-caption">' + rich(s.caption) + '</div>';
    }

    this.root.innerHTML = html;
    this.drawConnectors(newOpen);
    if (!newOpen.length) this.scheduleDraw();
  };

  CaseTree.prototype.parentBranchOfRoot = function (rootId) {
    var rid = String(rootId);
    var branches = this.state.branches || [];
    for (var i = 0; i < branches.length; i++) {
      var roots = branches[i].roots || [];
      for (var j = 0; j < roots.length; j++) {
        if (String(roots[j].id) === rid) return String(branches[i].id);
      }
    }
    return null;
  };

  CaseTree.prototype.settle = function (hurry, ms) {
    if (hurry) return Promise.resolve();
    var self = this;
    return new Promise(function (resolve) {
      self.animResolve = resolve;
      self.schedule(function () {
        if (self.animResolve === resolve) {
          self.animResolve = null;
          resolve();
        }
      }, ms || 460);
    });
  };

  CaseTree.prototype.call = function (name, v, ctx) {
    var hurry = !!(ctx && ctx.hurry);
    if (name === 'positions.rect') {
      var target = v ? this.findById(v) : this.root;
      if (!target) return null;
      var r = target.getBoundingClientRect();
      return r.width > 0 && r.height > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
    }

    this.cancelAnim();

    if (name === 'branch.load') {
      this.state = defaultState(v || {});
      this.render({ noAnim: true });
      return;
    }

    if (name === 'branch.open') {
      var o = (v && typeof v === 'object' && !Array.isArray(v)) ? v : { ids: v };
      var openIds = arr(o.ids).map(String);
      var newly = openIds.filter(function (id) { return this.state.opened.indexOf(id) < 0; }, this);
      addUnique(this.state.opened, openIds);
      if (o.caption !== undefined) this.state.caption = o.caption;
      cue('branch', hurry);
      this.render({ noAnim: hurry, newOpen: newly });
      return this.settle(hurry, 480);
    }

    if (name === 'branch.keep') {
      var k = (v && typeof v === 'object' && !Array.isArray(v)) ? v : { ids: v };
      var kIds = arr(k.ids).map(String);
      var newOpenK = kIds.filter(function (id) { return this.state.opened.indexOf(id) < 0; }, this);
      addUnique(this.state.opened, kIds);
      addUnique(this.state.kept, kIds);
      this.state.dismissed = removeItems(this.state.dismissed, kIds);
      if (k.label !== undefined) {
        kIds.forEach(function (id) { this.state.branchLabels[id] = k.label; }, this);
      }
      if (k.caption !== undefined) this.state.caption = k.caption;
      cue('sparkle', hurry);
      this.render({ noAnim: hurry, newOpen: newOpenK });
      return this.settle(hurry, 420);
    }

    if (name === 'branch.dismiss') {
      var d = (v && typeof v === 'object' && !Array.isArray(v)) ? v : { ids: v };
      var dIds = arr(d.ids).map(String);
      var newOpenD = dIds.filter(function (id) { return this.state.opened.indexOf(id) < 0; }, this);
      addUnique(this.state.opened, dIds);
      addUnique(this.state.dismissed, dIds);
      this.state.kept = removeItems(this.state.kept, dIds);
      if (d.label !== undefined) {
        dIds.forEach(function (id) { this.state.branchLabels[id] = d.label; }, this);
      }
      if (d.caption !== undefined) this.state.caption = d.caption;
      cue('drop', hurry);
      this.render({ noAnim: hurry, newOpen: newOpenD });
      return this.settle(hurry, 420);
    }

    if (name === 'branch.test') {
      var t = v || {};
      var revealIds = arr(t.reveal).map(String);
      var keepIds = arr(t.keep).map(String);
      var dropIds = arr(t.dismiss).map(String);
      var touched = revealIds.concat(keepIds, dropIds);
      var newChips = touched.filter(function (id) { return this.state.revealedRoots.indexOf(id) < 0; }, this);
      var newOpenT = [];

      touched.forEach(function (rid) {
        var pid = this.parentBranchOfRoot(rid);
        if (pid && this.state.opened.indexOf(pid) < 0) {
          this.state.opened.push(pid);
          newOpenT.push(pid);
        }
      }, this);

      addUnique(this.state.revealedRoots, touched);
      addUnique(this.state.keptRoots, keepIds);
      this.state.dismissedRoots = removeItems(this.state.dismissedRoots, keepIds);
      addUnique(this.state.dismissedRoots, dropIds);
      this.state.keptRoots = removeItems(this.state.keptRoots, dropIds);
      if (t.caption !== undefined) this.state.caption = t.caption;

      if (dropIds.length && !keepIds.length) cue('drop', hurry);
      else if (keepIds.length) cue('sparkle', hurry);
      else cue('pop', hurry);

      this.render({ noAnim: hurry, newOpen: newOpenT, newChips: newChips });
      return this.settle(hurry, 400);
    }

    if (name === 'branch.summary') {
      var sm = (v && typeof v === 'object') ? v : { text: v };
      var wasEmpty = !this.state.summary;
      if (sm.text !== undefined) this.state.summary = sm.text;
      if (sm.caption !== undefined) this.state.caption = sm.caption;
      cue('sparkle', hurry);
      this.render({ noAnim: hurry, newSummary: wasEmpty && !!this.state.summary });
      return this.settle(hurry, 400);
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

    throw new Error('case-tree: ' + name);
  };

  LessonComponents.register('case-tree', {
    interfaces: ['branch', 'point', 'positions'],
    fluid: true,
    create: function (host, input, env) {
      return new CaseTree(host, input, env);
    }
  });
})();
