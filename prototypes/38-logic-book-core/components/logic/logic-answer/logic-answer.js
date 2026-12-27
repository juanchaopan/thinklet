/* ============================================================
   logic/logic-answer — Light-touch structured answer component.
   Zero dependency on music/; renders formulas via LessonMath (base/katex).
   Shapes:
     chips       single-pick or unordered multi-solution set (multi: true)
     slots       structured building-block slot filling from a concise pool
     keypad      minimal numeric/fraction/symbol quick-fill boxes
     multi-entry k unordered numeric/fraction root boxes submitted as one set

   Interfaces: answer, point, strike, positions.
   ============================================================ */
(function () {
  var DEFAULT_KEYS = ['7', '8', '9', '⌫', '清空', '4', '5', '6', '-', '/', '1', '2', '3', '0', '.'];
  var MIN_K = 0.72;

  function esc(text) {
    return window.LessonMath ? LessonMath.esc(text) : String(text === undefined || text === null ? '' : text);
  }
  function rich(text) {
    return window.LessonMath ? LessonMath.richHtml(text) : esc(text);
  }
  function texHtml(tex) {
    return window.LessonMath ? LessonMath.render(tex, false) : esc(tex);
  }
  function formatVal(val) {
    if (!val) return '<span class="lg-slot-placeholder">待填</span>';
    var s = String(val);
    var m = /^(-?\d+)\/(\d+)$/.exec(s);
    if (m) return texHtml('\\frac{' + m[1] + '}{' + m[2] + '}');
    if (s.indexOf('$') >= 0) return rich(s);
    return texHtml(s);
  }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  function LogicAnswer(host, input, env) {
    LessonComponents.Base.call(this);
    this.host = host;
    this.env = env || { mode: 'practice' };
    this.i = input || {};
    this.shape = this.i.shape || 'chips';
    this.multi = !!this.i.multi || this.shape === 'multi-entry';
    this.locked = false;
    this.selected = [];
    this.values = {};
    this.struck = [];
    this.lit = [];
    this.spotlight = false;
    this.checks = {};
    this.revealed = {};
    this.activeField = this.firstFieldId();
    this.root = document.createElement('div');
    this.root.className = 'lg-ans';
    if (window.Sound && Sound.pressable) Sound.pressable(this.root);
    host.appendChild(this.root);
    this.onKey = this.handleKey.bind(this);
    document.addEventListener('keydown', this.onKey);
    this.render(false);
  }
  LogicAnswer.prototype = Object.create(LessonComponents.Base.prototype);

  LogicAnswer.prototype.firstFieldId = function () {
    if (this.shape === 'multi-entry') return '0';
    var parts = this.i.parts || [];
    for (var k = 0; k < parts.length; k++) {
      if (parts[k].slot) return String(parts[k].slot.id);
      if (parts[k].field) return String(parts[k].field.id);
    }
    return '';
  };

  LogicAnswer.prototype.fieldIds = function () {
    if (this.shape === 'multi-entry') {
      var n = this.i.count || 2, out = [];
      for (var j = 0; j < n; j++) out.push(String(j));
      return out;
    }
    var out2 = [];
    (this.i.parts || []).forEach(function (p) {
      if (p.slot) out2.push(String(p.slot.id));
      if (p.field) out2.push(String(p.field.id));
    });
    return out2;
  };

  // Handles physical keyboard entry in keypad and multi-entry modes and cleans up once detached.
  LogicAnswer.prototype.handleKey = function (ev) {
    if (!this.root.isConnected) {
      document.removeEventListener('keydown', this.onKey);
      return;
    }
    if (this.i.keyboard === false) return;
    if (this.locked || (this.shape !== 'keypad' && this.shape !== 'multi-entry')) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;

    var target = ev.target;
    if (target instanceof Element) {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable) return;
      var otherAns = target.closest('.lg-ans');
      if (otherAns && otherAns !== this.root) return;
    }

    var k = ev.key;
    if (k === 'Tab') {
      var ids = this.fieldIds();
      if (ids.length > 1) {
        ev.preventDefault();
        var curIdx = ids.indexOf(this.activeField);
        var step = ev.shiftKey ? -1 : 1;
        var nextIdx = (curIdx < 0 ? 0 : curIdx + step + ids.length) % ids.length;
        this.activeField = ids[nextIdx];
        if (window.Sound && Sound.tap) Sound.tap();
        this.render(false);
      }
      return;
    }
    if (k === 'Backspace') {
      ev.preventDefault();
      if (window.Sound && Sound.tap) Sound.tap();
      this.pressKey('⌫');
      return;
    }
    if (k === 'Escape') {
      ev.preventDefault();
      if (window.Sound && Sound.tap) Sound.tap();
      this.pressKey('清空');
      return;
    }
    if (/^[0-9\-\/.]$/.test(k)) {
      var allowed = this.i.keys || DEFAULT_KEYS;
      if (allowed.indexOf(k) >= 0) {
        ev.preventDefault();
        if (window.Sound && Sound.tap) Sound.tap();
        this.pressKey(k);
      }
    }
  };

  LogicAnswer.prototype.fit = function (view) {
    var r = this.root;
    r.style.setProperty('--lg-ak', '1');
    if (!view) return;
    if (view.height && r.offsetHeight > view.height) {
      var k = Math.max(MIN_K, view.height / r.offsetHeight);
      r.style.setProperty('--lg-ak', k.toFixed(3));
    }
  };

  LogicAnswer.prototype.stop = function () {};

  LogicAnswer.prototype.getState = function () {
    return clone({
      locked: this.locked,
      selected: this.selected,
      values: this.values,
      struck: this.struck,
      lit: this.lit,
      spotlight: this.spotlight,
      checks: this.checks,
      revealed: this.revealed,
      activeField: this.activeField
    });
  };

  // Instant animation-free restoration for scene jumps and rewinds.
  LogicAnswer.prototype.setState = function (s) {
    if (!s || typeof s !== 'object') return;
    this.locked = !!s.locked;
    this.selected = clone(s.selected || []);
    this.values = clone(s.values || {});
    this.struck = clone(s.struck || []);
    this.lit = clone(s.lit || []);
    this.spotlight = !!s.spotlight;
    this.checks = clone(s.checks || {});
    this.revealed = clone(s.revealed || {});
    this.activeField = s.activeField || this.firstFieldId();
    this.render(true);
  };

  LogicAnswer.prototype.emitSet = function (list) {
    var clean = list.map(function (x) { return String(x).trim(); }).filter(Boolean);
    if (clean.length) this.emit({ name: 'answer.given', item: null, value: clean });
    else this.emit({ name: 'answer.taken', item: null });
  };

  LogicAnswer.prototype.toggleChip = function (id) {
    if (this.locked || this.struck.indexOf(id) >= 0) return;
    if (this.multi) {
      var idx = this.selected.indexOf(id);
      if (idx >= 0) this.selected.splice(idx, 1);
      else this.selected.push(id);
      this.render(false);
      if (this.env.mode !== 'lecture') this.emitSet(this.selected);
    } else if (this.env.mode !== 'lecture' && this.selected.length === 1 && this.selected[0] === id) {
      this.selected = [];
      this.render(false);
      this.emit({ name: 'answer.taken', item: null });
    } else {
      this.selected = [id];
      this.render(false);
      this.emit({ name: 'answer.given', item: null, value: id });
    }
  };

  LogicAnswer.prototype.pickPool = function (id) {
    if (this.locked || !this.activeField) return;
    var fid = this.activeField;
    this.values[fid] = id;
    if (this.i.setPoint) {
      var all = this.fieldIds().map(function (k) { return this.values[k] || ''; }, this);
      this.emitSet(all);
    } else {
      this.emit({ name: 'answer.given', item: fid, value: id });
    }
    var ids = this.fieldIds(), next = ids.filter(function (k) { return !this.values[k]; }, this)[0];
    if (next) this.activeField = next;
    this.render(false);
  };

  LogicAnswer.prototype.pressKey = function (key) {
    if (this.locked || !this.activeField) return;
    var fid = this.activeField, cur = String(this.values[fid] || '');
    if (key === '⌫') cur = cur.slice(0, -1);
    else if (key === '清空') cur = '';
    else if (key.length > 1) cur = key;
    else if (cur.length < 10) cur += key;
    if (cur) this.values[fid] = cur;
    else delete this.values[fid];
    if (this.shape === 'multi-entry') {
      var list = this.fieldIds().map(function (k) { return this.values[k] || ''; }, this);
      this.emitSet(list);
    } else if (cur) {
      this.emit({ name: 'answer.given', item: fid, value: cur });
    } else {
      this.emit({ name: 'answer.taken', item: fid });
    }
    this.render(false);
  };

  LogicAnswer.prototype.render = function (instant) {
    var self = this, i = this.i;
    this.root.classList.toggle('lg-ans-still', !!instant);
    var spotOn = this.spotlight && this.lit.length > 0;

    var head = '';
    if (i.prompt || i.tag) {
      head = '<div class="lg-ans-prompt">' +
        (i.tag ? '<span class="lg-ans-tag">' + esc(i.tag) + '</span>' : '') +
        (i.prompt ? '<span class="lg-ans-ask">' + rich(i.prompt) + '</span>' : '') +
      '</div>';
    }
    if (i.hint) head += '<div class="lg-ans-sub">' + rich(i.hint) + '</div>';

    var body = '';
    if (this.shape === 'chips') {
      var revealSet = Array.isArray(this.revealed['']) ? this.revealed[''] : (this.revealed[''] ? [String(this.revealed[''])] : []);
      var graded = '' in this.checks;
      var overallRight = this.checks[''] === true;
      body = '<div class="lg-chips">' + (i.options || []).map(function (opt) {
        var oid = String(opt.id);
        var picked = self.selected.indexOf(oid) >= 0;
        var struck = self.struck.indexOf(oid) >= 0;
        var lit = self.lit.indexOf(oid) >= 0;
        var dim = spotOn && !lit;
        var inReveal = revealSet.indexOf(oid) >= 0;
        var cls = 'lg-chip';
        var icon = '';
        if (struck) cls += ' struck';
        if (lit) cls += ' lit';
        if (dim) cls += ' dim';
        if (graded) {
          if (picked && (overallRight || inReveal)) { cls += ' right'; icon = '✓'; }
          else if (picked && !overallRight && !inReveal) { cls += ' wrong'; icon = '✕'; }
          else if (!picked && inReveal) { cls += ' reveal'; icon = '★'; }
        } else if (picked) {
          cls += ' picked'; icon = '✓';
        } else if (inReveal) {
          cls += ' reveal'; icon = '★';
        }
        var content = opt.tex ? texHtml(opt.tex) : rich(opt.text || oid);
        return '<button type="button" class="' + cls + '" data-opt="' + esc(oid) + '"' +
          (self.locked || struck ? ' disabled' : '') + '>' +
          '<span class="lg-chip-label">' + content + '</span><span class="lg-chip-box">' + icon + '</span></button>';
      }).join('') + '</div>';
      if (this.multi && this.env.mode === 'lecture' && !this.locked) {
        body += '<button type="button" class="lg-set-submit" data-confirm-set="1">确认所选</button>';
      }
    } else if (this.shape === 'slots') {
      var poolMap = {};
      (i.pool || []).forEach(function (p) { poolMap[p.id] = p; });
      body += '<div class="lg-sent">' + (i.parts || []).map(function (p) {
        if (p.slot) {
          var fid = String(p.slot.id), val = self.values[fid], item = val && poolMap[val];
          var lit = self.lit.indexOf(fid) >= 0;
          var dim = spotOn && !lit;
          var cls = 'lg-slot' +
            (self.activeField === fid && !self.locked ? ' active' : '') +
            (val ? ' filled' : '') +
            (lit ? ' lit' : '') +
            (dim ? ' dim' : '');
          if (fid in self.checks) cls += self.checks[fid] ? ' right' : ' wrong';
          var label = item
            ? (item.tex ? texHtml(item.tex) : rich(item.label || item.id))
            : (val ? formatVal(val) : '<span class="lg-slot-placeholder">' + esc(p.slot.placeholder || '点击填入') + '</span>');
          return '<button type="button" class="' + cls + '" data-slot="' + esc(fid) + '"' + (self.locked ? ' disabled' : '') + '>' + label + '</button>';
        }
        return '<span class="lg-sent-text">' + (p.tex ? texHtml(p.tex) : rich(p.text || '')) + '</span>';
      }).join('') + '</div>';
      body += '<div class="lg-pool">' + (i.pool || []).map(function (p) {
        return '<button type="button" class="lg-pool-btn" data-pool="' + esc(p.id) + '"' + (self.locked ? ' disabled' : '') + '>' +
          (p.tex ? texHtml(p.tex) : rich(p.label || p.id)) + '</button>';
      }).join('') + '</div>';
      var revs = Object.keys(this.revealed).map(function (k) {
        var r = self.revealed[k];
        var item = poolMap[r];
        var disp = item ? (item.tex ? texHtml(item.tex) : rich(item.label || item.id)) : formatVal(r);
        return (k ? k + ' → ' : '') + disp;
      });
      if (revs.length) body += '<div class="lg-reveal-note">参考答案：' + revs.join('；') + '</div>';
    } else {
      // keypad or multi-entry
      var keys = i.keys || DEFAULT_KEYS;
      var parts = this.shape === 'multi-entry'
        ? this.multiEntryParts()
        : (i.parts || []);
      body += '<div class="lg-sent">' + parts.map(function (p) {
        if (p.field) {
          var fid = String(p.field.id), val = self.values[fid];
          var lit = self.lit.indexOf(fid) >= 0;
          var dim = spotOn && !lit;
          var cls = 'lg-slot' +
            (self.activeField === fid && !self.locked ? ' active' : '') +
            (val ? ' filled' : '') +
            (lit ? ' lit' : '') +
            (dim ? ' dim' : '');
          var ckKey = self.shape === 'multi-entry' ? '' : fid;
          if (ckKey in self.checks) cls += self.checks[ckKey] ? ' right' : ' wrong';
          return '<button type="button" class="' + cls + '" data-field="' + esc(fid) + '"' + (self.locked ? ' disabled' : '') + '>' + formatVal(val) + '</button>';
        }
        return '<span class="lg-sent-text">' + (p.tex ? texHtml(p.tex) : rich(p.text || '')) + '</span>';
      }).join('') + '</div>';
      // Structured 4x4 calculator keypad: digits stay in fixed calculator positions regardless of enabled symbols.
      var extras = self.keypadExtras();
      body += self.renderKeypad(extras);
      var rkeys = Object.keys(this.revealed);
      if (rkeys.length) {
        var txt = rkeys.map(function (k) {
          var rv = self.revealed[k];
          if (Array.isArray(rv)) return rv.map(formatVal).join(' 、 ');
          return (k ? k + ' = ' : '') + formatVal(rv);
        }).join('；');
        body += '<div class="lg-reveal-note">正确答案：' + txt + '</div>';
      }
    }

    this.root.innerHTML = head + body;
    this.bindDom();

    if (instant) {
      void this.root.offsetWidth;
      this.root.classList.remove('lg-ans-still');
    }
  };

  LogicAnswer.prototype.keypadExtras = function () {
    var i = this.i;
    if (i.keypad === 'int') return [];
    if (i.keypad === 'signed') return ['-'];
    if (i.keypad === 'fraction') return ['-', '/'];
    if (i.keypad === 'decimal') return ['-', '.'];
    if (i.keypad === 'full') return ['-', '.', '/'];
    if (Array.isArray(i.keys)) {
      var out = [];
      ['-', '.', '/'].forEach(function (sym) {
        if (i.keys.indexOf(sym) >= 0) out.push(sym);
      });
      return out;
    }
    return ['-', '.', '/'];
  };

  LogicAnswer.prototype.renderKeypad = function (extras) {
    var self = this;
    var dis = self.locked ? ' disabled' : '';
    var symLabel = function (k) { return k === '-' ? '−' : k; };
    var keyBtn = function (k, extraCls, areaStyle) {
      var cls = 'lg-key' + (extraCls ? ' ' + extraCls : '');
      var st = areaStyle ? ' style="' + areaStyle + '"' : '';
      return '<button type="button" class="' + cls + '" data-key="' + esc(k) + '"' + st + dis + '>' + esc(symLabel(k)) + '</button>';
    };

    var cells = [
      keyBtn('7', '', 'grid-column:1;grid-row:1'),
      keyBtn('8', '', 'grid-column:2;grid-row:1'),
      keyBtn('9', '', 'grid-column:3;grid-row:1'),
      keyBtn('4', '', 'grid-column:1;grid-row:2'),
      keyBtn('5', '', 'grid-column:2;grid-row:2'),
      keyBtn('6', '', 'grid-column:3;grid-row:2'),
      keyBtn('1', '', 'grid-column:1;grid-row:3'),
      keyBtn('2', '', 'grid-column:2;grid-row:3'),
      keyBtn('3', '', 'grid-column:3;grid-row:3')
    ];

    if (extras.length === 0) {
      cells.push(keyBtn('⌫', 'util', 'grid-column:4;grid-row:1 / span 2'));
      cells.push(keyBtn('清空', 'util', 'grid-column:4;grid-row:3 / span 2'));
      cells.push(keyBtn('0', '', 'grid-column:1 / span 3;grid-row:4'));
    } else if (extras.length === 1) {
      cells.push(keyBtn('⌫', 'util', 'grid-column:4;grid-row:1 / span 2'));
      cells.push(keyBtn('清空', 'util', 'grid-column:4;grid-row:3 / span 2'));
      cells.push(keyBtn('0', '', 'grid-column:1 / span 2;grid-row:4'));
      cells.push(keyBtn(extras[0], 'sym', 'grid-column:3;grid-row:4'));
    } else if (extras.length === 2) {
      cells.push(keyBtn('⌫', 'util', 'grid-column:4;grid-row:1'));
      cells.push(keyBtn('清空', 'util', 'grid-column:4;grid-row:2'));
      cells.push(keyBtn(extras[0], 'sym', 'grid-column:4;grid-row:3'));
      cells.push(keyBtn('0', '', 'grid-column:1 / span 3;grid-row:4'));
      cells.push(keyBtn(extras[1], 'sym', 'grid-column:4;grid-row:4'));
    } else {
      cells.push(keyBtn('⌫', 'util', 'grid-column:4;grid-row:1'));
      cells.push(keyBtn('清空', 'util', 'grid-column:4;grid-row:2'));
      cells.push(keyBtn(extras[0], 'sym', 'grid-column:4;grid-row:3'));
      cells.push(keyBtn('0', '', 'grid-column:1 / span 2;grid-row:4'));
      cells.push(keyBtn(extras[1], 'sym', 'grid-column:3;grid-row:4'));
      cells.push(keyBtn(extras[2], 'sym', 'grid-column:4;grid-row:4'));
    }

    return '<div class="lg-keypad" role="group" aria-label="数字键盘">' + cells.join('') + '</div>';
  };

  LogicAnswer.prototype.multiEntryParts = function () {
    var n = this.i.count || 2, parts = [];
    if (this.i.prefix) parts.push({ text: this.i.prefix });
    for (var j = 0; j < n; j++) {
      if (j > 0) parts.push({ text: this.i.joiner || ' 或 ' });
      parts.push({ field: { id: String(j) } });
    }
    return parts;
  };

  LogicAnswer.prototype.bindDom = function () {
    var self = this;
    this.root.querySelectorAll('[data-opt]').forEach(function (b) {
      b.addEventListener('click', function () { self.toggleChip(b.dataset.opt); });
    });
    var cbtn = this.root.querySelector('[data-confirm-set]');
    if (cbtn) cbtn.addEventListener('click', function () { self.emitSet(self.selected); });
    this.root.querySelectorAll('[data-slot]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (self.locked) return;
        var fid = b.dataset.slot;
        if (self.activeField === fid && self.values[fid]) {
          delete self.values[fid];
          if (self.i.setPoint) {
            var all = self.fieldIds().map(function (k) { return self.values[k] || ''; });
            self.emitSet(all);
          } else {
            self.emit({ name: 'answer.taken', item: fid });
          }
        }
        self.activeField = fid;
        self.render(false);
      });
    });
    this.root.querySelectorAll('[data-pool]').forEach(function (b) {
      b.addEventListener('click', function () { self.pickPool(b.dataset.pool); });
    });
    this.root.querySelectorAll('[data-field]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (self.locked) return;
        self.activeField = b.dataset.field;
        self.render(false);
      });
    });
    this.root.querySelectorAll('[data-key]').forEach(function (b) {
      b.addEventListener('click', function () { self.pressKey(b.dataset.key); });
    });
  };

  LogicAnswer.prototype.call = function (name, v, ctx, right) {
    if (name === 'answer.lock') { this.locked = !!v; this.render(false); return; }
    if (name === 'answer.clear') {
      this.selected = [];
      this.values = {};
      this.checks = {};
      this.revealed = {};
      this.activeField = this.firstFieldId();
      this.render(false);
      return;
    }
    if (name === 'answer.check') {
      var key = v && v.item !== null && v.item !== undefined ? String(v.item) : '';
      this.checks[key] = !!right;
      this.render(false);
      return;
    }
    if (name === 'answer.reveal') {
      var rk = v && v.item !== null && v.item !== undefined ? String(v.item) : '';
      this.revealed[rk] = v ? v.value : null;
      this.render(false);
      return;
    }
    if (name === 'answer.demo') {
      var dk = v && v.item !== null && v.item !== undefined ? String(v.item) : '';
      var dv = v ? v.value : null;
      if (this.shape === 'chips') {
        this.selected = Array.isArray(dv) ? dv.map(String) : [String(dv)];
        this.checks[dk] = true;
      } else if (this.shape === 'multi-entry' && Array.isArray(dv)) {
        dv.forEach(function (x, idx) { this.values[String(idx)] = String(x); }, this);
        this.checks[''] = true;
      } else if (dv && typeof dv === 'object' && !Array.isArray(dv)) {
        Object.keys(dv).forEach(function (fk) {
          this.values[String(fk)] = String(dv[fk]);
          this.checks[String(fk)] = true;
        }, this);
      } else {
        var targetId = dk || this.firstFieldId();
        this.values[targetId] = String(dv);
        this.checks[dk || targetId] = true;
      }
      this.render(false);
      return;
    }
    if (name === 'strike') {
      [].concat(v || []).forEach(function (x) {
        var s = String(x);
        if (this.struck.indexOf(s) < 0) this.struck.push(s);
      }, this);
      this.render(false);
      return;
    }
    if (name === 'point.highlight') {
      this.lit = [].concat(v || []).map(String);
      this.spotlight = false;
      this.render(false);
      return;
    }
    if (name === 'point.spotlight') {
      this.lit = [].concat(v || []).map(String);
      this.spotlight = this.lit.length > 0;
      this.render(false);
      return;
    }
    if (name === 'point.clear') {
      this.lit = [];
      this.spotlight = false;
      this.render(false);
      return;
    }
    if (name === 'positions.rect') {
      var el = null;
      if (v !== null && v !== undefined && v !== '') {
        var target = String(v);
        var nodes = this.root.querySelectorAll('[data-opt],[data-slot],[data-field],[data-pool]');
        for (var idx = 0; idx < nodes.length; idx++) {
          var n = nodes[idx];
          if (n.dataset.opt === target || n.dataset.slot === target || n.dataset.field === target || n.dataset.pool === target) {
            el = n;
            break;
          }
        }
      }
      var r = (el || this.root).getBoundingClientRect();
      return r.width ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
    }
    throw new Error('logic-answer: ' + name);
  };

  LessonComponents.register('logic-answer', {
    interfaces: ['answer', 'point', 'strike', 'positions'],
    fluid: true,
    create: function (host, input, env) { return new LogicAnswer(host, input, env); }
  });
})();
