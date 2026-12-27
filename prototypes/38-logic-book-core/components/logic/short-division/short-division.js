/* ============================================================
   logic/short-division — Live short-division ladder component.
   Supports 2-number, 3-number (with carried-down unchanged cells and
   dashed downward arrows), and algebraic short division (A, B ÷ m -> a, b).
   Zero dependency on music/; renders via LessonMath (base/katex) and
   plays light audio cues via Sound.cue (base/sound).

   Interfaces: ladder, point, positions.
   Commands:
     ladder.load      set rows, bottom, headers, progressive, title, badge, caption
     ladder.step      progressively reveal next row (or specific id / 'bottom')
     ladder.gcd       highlight left divisor column with cobalt bracket + formula pill
     ladder.lcm       highlight L-shaped wrap around divisors + bottom + formula pill
     ladder.coprime   mark bottom quotients with ok/warn coprime pill
     point.highlight / point.spotlight / point.clear
     positions.rect   bounding rect of any cell/row/pill id or root
   Events:
     { name: 'ladder.tap', id }   emitted when clicking a divisor or quotient cell
   ============================================================ */
(function () {
  var MIN_K = 0.6;
  var uidSeq = 0;

  function still() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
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

  function defaultRevealed(rows, progressive, explicit) {
    if (Array.isArray(explicit)) return explicit.map(String);
    if (!progressive) {
      return (rows || []).map(function (r) { return String(r.id); }).concat(['bottom']);
    }
    return rows && rows.length ? [String(rows[0].id)] : [];
  }

  function ShortDivision(host, input, env) {
    LessonComponents.Base.call(this);
    this.uid = 'sd' + (++uidSeq);
    this.host = host;
    this.input = input || {};
    this.env = env || {};
    this.raf = 0;
    this.timer = 0;
    this.animResolve = null;
    this.freshId = null;
    this.view = null;

    var rows = clone(this.input.rows || []);
    var prog = !!this.input.progressive;
    this.state = {
      title: this.input.title || '',
      badge: this.input.badge || '',
      headers: clone(this.input.headers || []),
      rows: rows,
      bottom: clone(this.input.bottom || []),
      progressive: prog,
      revealed: defaultRevealed(rows, prog, this.input.revealed),
      caption: this.input.caption || '',
      gcd: null,
      lcm: null,
      coprime: null,
      highlighted: [],
      spotlight: null
    };

    this.root = document.createElement('div');
    this.root.className = 'lg-sd';
    this.root.addEventListener('click', this.onClick.bind(this));
    this.root.addEventListener('keydown', this.onKeyDown.bind(this));
    host.appendChild(this.root);

    var self = this;
    if (window.ResizeObserver) {
      this.ro = new ResizeObserver(function () { self.scheduleOverlay(); });
      this.ro.observe(this.root);
    }

    this.render(false);
  }
  ShortDivision.prototype = Object.create(LessonComponents.Base.prototype);

  ShortDivision.prototype.isPractice = function () {
    return (this.env && this.env.mode === 'practice') || (this.input && this.input.mode === 'practice');
  };

  ShortDivision.prototype.cue = function (name, hurry) {
    if (!hurry && !this.isPractice() && window.Sound && Sound.cue) Sound.cue(name);
  };

  ShortDivision.prototype.onClick = function (ev) {
    var target = ev.target.closest('.lg-sd-div, .lg-sd-cell, .lg-sd-bot-cell');
    if (!target || !this.root.contains(target) || target.classList.contains('lg-sd-hidden')) return;
    if (target.closest('.lg-sd-hidden')) return;
    var id = target.getAttribute('data-id');
    if (!id) return;
    if (!this.isPractice() && window.Sound && Sound.cue) Sound.cue('pop');
    this.emit({ name: 'ladder.tap', id: id });
  };

  ShortDivision.prototype.onKeyDown = function (ev) {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    var target = ev.target.closest('.lg-sd-div, .lg-sd-cell, .lg-sd-bot-cell');
    if (!target || !this.root.contains(target)) return;
    ev.preventDefault();
    target.click();
  };

  ShortDivision.prototype.cancelAnim = function () {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.timer) clearTimeout(this.timer);
    this.timer = 0;
    if (this.animResolve) {
      var resolve = this.animResolve;
      this.animResolve = null;
      resolve();
    }
  };

  ShortDivision.prototype.stop = function () {
    this.cancelAnim();
    this.freshId = null;
    if (this.ro && !this.root.isConnected) {
      this.ro.disconnect();
    }
  };

  ShortDivision.prototype.fit = function (view) {
    this.view = view || null;
    this.applyFit();
    this.scheduleOverlay();
  };

  ShortDivision.prototype.applyFit = function () {
    var r = this.root;
    r.style.setProperty('--lg-sd-k', '1');
    if (this.view && this.view.height && r.offsetHeight > this.view.height) {
      var k = Math.max(MIN_K, this.view.height / r.offsetHeight);
      r.style.setProperty('--lg-sd-k', k.toFixed(3));
    }
  };

  ShortDivision.prototype.getState = function () {
    return clone(this.state);
  };

  ShortDivision.prototype.setState = function (s) {
    this.cancelAnim();
    this.freshId = null;
    if (s && typeof s === 'object') {
      var rows = clone(s.rows || []);
      var prog = !!s.progressive;
      this.state = {
        title: s.title || '',
        badge: s.badge || '',
        headers: clone(s.headers || []),
        rows: rows,
        bottom: clone(s.bottom || []),
        progressive: prog,
        revealed: defaultRevealed(rows, prog, s.revealed),
        caption: s.caption || '',
        gcd: s.gcd ? clone(s.gcd) : null,
        lcm: s.lcm ? clone(s.lcm) : null,
        coprime: s.coprime ? clone(s.coprime) : null,
        highlighted: clone(s.highlighted || []),
        spotlight: s.spotlight ? clone(s.spotlight) : null
      };
    }
    this.render(false);
  };

  ShortDivision.prototype.has = function (list, id) {
    return Array.isArray(list) && list.indexOf(String(id)) >= 0;
  };

  ShortDivision.prototype.isVisible = function (id) {
    return !this.state.progressive || this.has(this.state.revealed, id);
  };

  ShortDivision.prototype.colCount = function () {
    var s = this.state;
    var n = (s.bottom && s.bottom.length) || (s.headers && s.headers.length) || 0;
    (s.rows || []).forEach(function (r) {
      if (r.values && r.values.length > n) n = r.values.length;
    });
    return Math.max(2, n);
  };

  ShortDivision.prototype.render = function (animateFresh) {
    var self = this;
    var s = this.state;
    var cols = this.colCount();
    this.root.style.setProperty('--lg-sd-cols', String(cols));

    var headHtml = '';
    if (s.title || s.badge) {
      headHtml = '<div class="lg-sd-head">' +
        (s.title ? '<div class="lg-sd-title"><i class="lg-sd-dot" aria-hidden="true"></i>' + rich(s.title) + '</div>' : '<div></div>') +
        (s.badge ? '<div class="lg-sd-badge">' + rich(s.badge) + '</div>' : '') +
      '</div>';
    }

    var spot = s.spotlight;
    var tableCls = 'lg-sd-table' + (spot && spot.length ? ' lg-sd-spot' : '');
    var tableHtml = '';

    if (s.headers && s.headers.length) {
      tableHtml += '<div class="lg-sd-headers">' +
        s.headers.map(function (h) {
          return '<div class="lg-sd-hdr-cell">' + rich(h) + '</div>';
        }).join('') +
      '</div>';
    }

    (s.rows || []).forEach(function (row, rIdx) {
      var rid = String(row.id);
      var shown = self.isVisible(rid);
      var fresh = animateFresh && self.freshId === rid;
      var divId = rid + '-div';
      var prevCarried = rIdx > 0 && Array.isArray(s.rows[rIdx - 1].carried) ? s.rows[rIdx - 1].carried : [];

      var divCls = 'lg-sd-div';
      if (!shown) divCls += ' lg-sd-hidden';
      if (fresh) divCls += ' lg-sd-enter';
      if (s.gcd && self.has(s.gcd.rows, rid)) divCls += ' lg-sd-gcd';
      if (s.lcm && shown) divCls += ' lg-sd-lcm';
      if (self.has(s.highlighted, divId) || self.has(s.highlighted, rid)) divCls += ' lg-sd-lit';
      if (spot && (self.has(spot, divId) || self.has(spot, rid))) divCls += ' lg-sd-spot-on';

      var rowCls = 'lg-sd-row-vals';
      if (!shown) rowCls += ' lg-sd-hidden';
      if (fresh) rowCls += ' lg-sd-enter';

      var carriedIdx = Array.isArray(row.carried) ? row.carried : [];
      var cellsHtml = (row.values || []).map(function (val, cIdx) {
        var cid = rid + '-' + cIdx;
        var cCls = 'lg-sd-cell';
        if (carriedIdx.indexOf(cIdx) >= 0) cCls += ' lg-sd-carried';
        if (prevCarried.indexOf(cIdx) >= 0) cCls += ' lg-sd-carried-land';
        if (self.has(s.highlighted, cid) || self.has(s.highlighted, rid)) cCls += ' lg-sd-lit';
        if (spot && (self.has(spot, cid) || self.has(spot, rid))) cCls += ' lg-sd-spot-on';
        return '<div class="' + cCls + '" tabindex="' + (shown ? '0' : '-1') + '" role="button" data-id="' + esc(cid) + '" data-row="' + rIdx + '" data-col="' + cIdx + '">' +
          texHtml(val) +
        '</div>';
      }).join('');

      var noteHtml = row.note
        ? '<div class="lg-sd-note' + (shown ? '' : ' lg-sd-hidden') + (fresh ? ' lg-sd-enter' : '') + '">' + rich(row.note) + '</div>'
        : '<div class="lg-sd-note-empty"></div>';

      tableHtml +=
        '<div class="' + divCls + '" tabindex="' + (shown ? '0' : '-1') + '" role="button" data-id="' + esc(divId) + '" data-div-row="' + esc(rid) + '">' +
          texHtml(row.divisor) +
        '</div>' +
        '<div class="' + rowCls + '" data-id="' + esc(rid) + '">' + cellsHtml + '</div>' +
        noteHtml;
    });

    if (s.bottom && s.bottom.length) {
      var botShown = self.isVisible('bottom');
      var botFresh = animateFresh && self.freshId === 'bottom';
      var lastRow = s.rows && s.rows.length ? s.rows[s.rows.length - 1] : null;
      var lastCarried = lastRow && Array.isArray(lastRow.carried) ? lastRow.carried : [];
      var botWrapCls = 'lg-sd-bot-vals' + (botShown ? '' : ' lg-sd-hidden') + (botFresh ? ' lg-sd-enter' : '');

      var botCells = s.bottom.map(function (val, cIdx) {
        var bid = 'bot-' + cIdx;
        var bCls = 'lg-sd-bot-cell';
        if (lastCarried.indexOf(cIdx) >= 0) bCls += ' lg-sd-carried-land';
        if (s.lcm && botShown) bCls += ' lg-sd-lcm';
        if (s.coprime && botShown) {
          var targetWarn = s.coprime.ids && s.coprime.ids.length ? self.has(s.coprime.ids, bid) : true;
          if (s.coprime.ok) bCls += ' lg-sd-cop-ok';
          else if (targetWarn) bCls += ' lg-sd-cop-warn';
        }
        if (self.has(s.highlighted, bid) || self.has(s.highlighted, 'bottom')) bCls += ' lg-sd-lit';
        if (spot && (self.has(spot, bid) || self.has(spot, 'bottom'))) bCls += ' lg-sd-spot-on';
        return '<div class="' + bCls + '" tabindex="' + (botShown ? '0' : '-1') + '" role="button" data-id="' + esc(bid) + '" data-bot-col="' + cIdx + '">' +
          texHtml(val) +
        '</div>';
      }).join('');

      tableHtml += '<div class="' + botWrapCls + '" data-id="bottom">' + botCells + '</div>';
    }

    var pillsHtml = '';
    if (s.gcd && s.gcd.formula) {
      pillsHtml += '<div class="lg-sd-pill lg-sd-pill-gcd" data-id="gcd">' + rich(s.gcd.formula) + '</div>';
    }
    if (s.lcm && s.lcm.formula) {
      pillsHtml += '<div class="lg-sd-pill lg-sd-pill-lcm" data-id="lcm">' + rich(s.lcm.formula) + '</div>';
    }
    if (s.coprime) {
      var copCls = s.coprime.ok ? 'lg-sd-pill-ok' : 'lg-sd-pill-warn';
      pillsHtml += '<div class="lg-sd-pill ' + copCls + '" data-id="coprime">' + rich(s.coprime.label) + '</div>';
    }

    var captionHtml = s.caption ? '<div class="lg-sd-caption">' + rich(s.caption) + '</div>' : '';

    this.root.innerHTML =
      headHtml +
      '<div class="lg-sd-stage">' +
        '<div class="lg-sd-ladder-wrap">' +
          '<svg class="lg-sd-overlay" aria-hidden="true"></svg>' +
          '<div class="' + tableCls + '">' + tableHtml + '</div>' +
        '</div>' +
        '<div class="lg-sd-pills">' + pillsHtml + '</div>' +
      '</div>' +
      captionHtml;

    this.applyFit();
    this.scheduleOverlay();
  };

  ShortDivision.prototype.scheduleOverlay = function () {
    var self = this;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(function () {
      self.raf = 0;
      self.drawOverlay();
    });
  };

  // Draws exact pixel-aligned SVG carried-down dashed arrows, cobalt GCD bracket, and teal L-shaped LCM wrap
  ShortDivision.prototype.drawOverlay = function () {
    var wrap = this.root.querySelector('.lg-sd-ladder-wrap');
    var svg = this.root.querySelector('.lg-sd-overlay');
    if (!wrap || !svg) return;
    var wr = wrap.getBoundingClientRect();
    if (!wr.width || !wr.height) return;

    var self = this;
    var s = this.state;
    var scaleX = wrap.offsetWidth ? wr.width / wrap.offsetWidth : 1;
    var scaleY = wrap.offsetHeight ? wr.height / wrap.offsetHeight : 1;

    function box(el) {
      if (!el) return null;
      var r = el.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      return {
        l: (r.left - wr.left) / scaleX,
        r: (r.right - wr.left) / scaleX,
        t: (r.top - wr.top) / scaleY,
        b: (r.bottom - wr.top) / scaleY,
        cx: (r.left - wr.left + r.width / 2) / scaleX,
        cy: (r.top - wr.top + r.height / 2) / scaleY
      };
    }

    var arrId = this.uid + '-carry-arr';
    var out = '<defs>' +
      '<marker id="' + arrId + '" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto">' +
      '<path d="M0,1 L9,5 L0,9 z" fill="var(--th-alert)"/></marker>' +
    '</defs>';

    // 1. Dashed downward arrows for carried-down unchanged cells
    (s.rows || []).forEach(function (row, rIdx) {
      var rid = String(row.id);
      if (!self.isVisible(rid) || !Array.isArray(row.carried) || !row.carried.length) return;
      var nextRow = s.rows[rIdx + 1];
      var nextVisible = nextRow ? self.isVisible(String(nextRow.id)) : self.isVisible('bottom');
      if (!nextVisible) return;

      row.carried.forEach(function (cIdx) {
        var fromEl = wrap.querySelector('[data-id="' + rid + '-' + cIdx + '"]');
        var toEl = nextRow
          ? wrap.querySelector('[data-id="' + String(nextRow.id) + '-' + cIdx + '"]')
          : wrap.querySelector('[data-id="bot-' + cIdx + '"]');
        var a = box(fromEl), b = box(toEl);
        if (!a || !b) return;
        var x = ((a.cx + b.cx) / 2).toFixed(1);
        var y1 = (a.b + 1).toFixed(1);
        var y2 = Math.max(a.b + 4, b.t - 3).toFixed(1);
        out += '<line x1="' + x + '" y1="' + y1 + '" x2="' + x + '" y2="' + y2 + '" stroke="var(--th-alert)" stroke-width="2" stroke-dasharray="3.5 3" marker-end="url(#' + arrId + ')" opacity="0.92"/>';
      });
    });

    // 2. Cobalt glowing vertical bracket for GCD on included divisors
    if (s.gcd && s.gcd.rows && s.gcd.rows.length) {
      var dBoxes = s.gcd.rows.map(function (rid) {
        return self.isVisible(rid) ? box(wrap.querySelector('[data-div-row="' + rid + '"]')) : null;
      }).filter(Boolean);
      if (dBoxes.length) {
        var minL = Math.min.apply(null, dBoxes.map(function (b) { return b.l; }));
        var minT = Math.min.apply(null, dBoxes.map(function (b) { return b.t; }));
        var maxB = Math.max.apply(null, dBoxes.map(function (b) { return b.b; }));
        var bx = Math.max(4, minL - 10);
        var d = 'M ' + (bx + 7).toFixed(1) + ' ' + minT.toFixed(1) +
          ' L ' + bx.toFixed(1) + ' ' + minT.toFixed(1) +
          ' L ' + bx.toFixed(1) + ' ' + maxB.toFixed(1) +
          ' L ' + (bx + 7).toFixed(1) + ' ' + maxB.toFixed(1);
        out += '<path d="' + d + '" fill="none" stroke="var(--th-accent)" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" opacity="0.22"/>';
        out += '<path d="' + d + '" fill="none" stroke="var(--th-accent)" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>';
      }
    }

    // 3. Teal glowing L-shaped wrap around left divisors + bottom quotients for LCM
    if (s.lcm) {
      var visDivs = (s.rows || []).map(function (r) {
        return self.isVisible(String(r.id)) ? box(wrap.querySelector('[data-div-row="' + String(r.id) + '"]')) : null;
      }).filter(Boolean);
      var botWrap = self.isVisible('bottom') ? box(wrap.querySelector('.lg-sd-bot-vals')) : null;
      if (visDivs.length && botWrap) {
        var leftX = Math.max(4, Math.min.apply(null, visDivs.map(function (b) { return b.l; })) - 10);
        var topY = Math.min.apply(null, visDivs.map(function (b) { return b.t; })) - 2;
        var botY = botWrap.b + 7;
        var rightX = botWrap.r - 4;
        var rRad = 12;
        var lPath =
          'M ' + (leftX + 7).toFixed(1) + ' ' + topY.toFixed(1) +
          ' L ' + leftX.toFixed(1) + ' ' + topY.toFixed(1) +
          ' L ' + leftX.toFixed(1) + ' ' + (botY - rRad).toFixed(1) +
          ' Q ' + leftX.toFixed(1) + ' ' + botY.toFixed(1) + ' ' + (leftX + rRad).toFixed(1) + ' ' + botY.toFixed(1) +
          ' L ' + rightX.toFixed(1) + ' ' + botY.toFixed(1) +
          ' L ' + rightX.toFixed(1) + ' ' + (botY - 6).toFixed(1);
        out += '<path d="' + lPath + '" fill="none" stroke="var(--th-wood-a)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" opacity="0.22"/>';
        out += '<path d="' + lPath + '" fill="none" stroke="var(--th-wood-a)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>';
      }
    }

    svg.innerHTML = out;
  };

  ShortDivision.prototype.stepOrder = function () {
    var ids = (this.state.rows || []).map(function (r) { return String(r.id); });
    if (this.state.bottom && this.state.bottom.length) ids.push('bottom');
    return ids;
  };

  ShortDivision.prototype.call = function (name, v, ctx) {
    var self = this;
    var hurry = !!(ctx && ctx.hurry);
    this.cancelAnim();

    if (name === 'ladder.load') {
      v = v || {};
      var rows = clone(v.rows || []);
      var prog = !!v.progressive;
      this.freshId = null;
      this.state = {
        title: v.title !== undefined ? v.title : '',
        badge: v.badge !== undefined ? v.badge : '',
        headers: clone(v.headers || []),
        rows: rows,
        bottom: clone(v.bottom || []),
        progressive: prog,
        revealed: defaultRevealed(rows, prog, v.revealed),
        caption: v.caption !== undefined ? v.caption : '',
        gcd: null,
        lcm: null,
        coprime: null,
        highlighted: [],
        spotlight: null
      };
      this.render(false);
      return;
    }

    if (name === 'ladder.step') {
      var opts = typeof v === 'string' ? { id: v } : (v || {});
      var targetId = opts.id ? String(opts.id) : null;
      var order = this.stepOrder();
      if (!targetId) {
        for (var i = 0; i < order.length; i++) {
          if (!this.has(this.state.revealed, order[i])) {
            targetId = order[i];
            break;
          }
        }
      }
      if (!targetId) return;
      var targetIdx = order.indexOf(targetId);
      if (targetIdx >= 0) {
        for (var j = 0; j <= targetIdx; j++) {
          if (!this.has(this.state.revealed, order[j])) {
            this.state.revealed.push(order[j]);
          }
        }
      } else if (!this.has(this.state.revealed, targetId)) {
        this.state.revealed.push(targetId);
      }
      if (opts.caption !== undefined) this.state.caption = opts.caption;
      this.freshId = targetId;
      this.render(!hurry);
      this.cue(targetId === 'bottom' ? 'sparkle' : 'drop', hurry);

      if (hurry) {
        this.freshId = null;
        return;
      }
      var dur = opts.duration || 520;
      return new Promise(function (resolve) {
        self.animResolve = resolve;
        self.timer = setTimeout(function () {
          self.timer = 0;
          self.freshId = null;
          if (self.animResolve === resolve) {
            self.animResolve = null;
            resolve();
          }
        }, dur);
      });
    }

    if (name === 'ladder.gcd') {
      if (v === false || v === null) {
        this.state.gcd = null;
        this.render(false);
        return;
      }
      var gOpts = typeof v === 'string' ? { formula: v } : (typeof v === 'object' ? v : {});
      var explicitRows = gOpts.rows || gOpts.ids;
      var gcdRows;
      if (Array.isArray(explicitRows) && explicitRows.length) {
        gcdRows = explicitRows.map(String);
      } else {
        // Default: rows that divide all numbers without carrying any unchanged number
        gcdRows = (this.state.rows || []).filter(function (r) {
          return self.isVisible(String(r.id)) && (!r.carried || !r.carried.length);
        }).map(function (r) { return String(r.id); });
        if (!gcdRows.length) {
          gcdRows = (this.state.rows || []).filter(function (r) { return self.isVisible(String(r.id)); })
            .map(function (r) { return String(r.id); });
        }
      }
      this.state.gcd = { rows: gcdRows, formula: gOpts.formula || '' };
      if (!gOpts.keepLcm) this.state.lcm = null;
      if (gOpts.caption !== undefined) this.state.caption = gOpts.caption;
      this.freshId = null;
      this.render(false);
      this.cue('sparkle', hurry);
      return;
    }

    if (name === 'ladder.lcm') {
      if (v === false || v === null) {
        this.state.lcm = null;
        this.render(false);
        return;
      }
      var lOpts = typeof v === 'string' ? { formula: v } : (typeof v === 'object' ? v : {});
      // Ensure every row and bottom are revealed so the L-wrap is complete
      this.state.revealed = this.stepOrder();
      this.state.lcm = { formula: lOpts.formula || '' };
      if (!lOpts.keepGcd) this.state.gcd = null;
      if (lOpts.caption !== undefined) this.state.caption = lOpts.caption;
      this.freshId = null;
      this.render(false);
      this.cue('sparkle', hurry);
      return;
    }

    if (name === 'ladder.coprime') {
      if (v === null) {
        this.state.coprime = null;
        this.render(false);
        return;
      }
      var cOpts = typeof v === 'boolean' ? { ok: v } : (typeof v === 'string' ? { ok: true, label: v } : (v || {}));
      var ok = cOpts.ok !== false;
      this.state.coprime = {
        ok: ok,
        label: cOpts.label || (ok ? '✓ 互质' : '⚠ 还能继续除'),
        ids: Array.isArray(cOpts.ids) ? cOpts.ids.map(String) : []
      };
      if (cOpts.caption !== undefined) this.state.caption = cOpts.caption;
      this.freshId = null;
      this.render(false);
      this.cue(ok ? 'sparkle' : 'drop', hurry);
      return;
    }

    if (name === 'point.highlight') {
      this.state.highlighted = [].concat(v || []).map(String);
      this.freshId = null;
      this.render(false);
      return;
    }

    if (name === 'point.spotlight') {
      var list = v === null || v === undefined ? [] : [].concat(v).map(String);
      this.state.spotlight = list.length ? list : null;
      this.freshId = null;
      this.render(false);
      return;
    }

    if (name === 'point.clear') {
      this.state.highlighted = [];
      this.state.spotlight = null;
      this.state.gcd = null;
      this.state.lcm = null;
      this.state.coprime = null;
      this.freshId = null;
      this.render(false);
      return;
    }

    if (name === 'positions.rect') {
      var el = v ? this.root.querySelector('[data-id="' + String(v) + '"]') : null;
      var target = el || this.root;
      var r = target.getBoundingClientRect();
      return r.width ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
    }

    throw new Error('short-division: unknown command ' + name);
  };

  LessonComponents.register('short-division', {
    interfaces: ['ladder', 'point', 'positions'],
    fluid: true,
    create: function (host, input, env) { return new ShortDivision(host, input, env); }
  });
})();
