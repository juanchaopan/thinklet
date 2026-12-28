"use strict";
// NumberLine (logic/number-line): interactive dynamic number line & interval
// deduction stage supporting 60fps absolute-value sliding with live distance-sum
// meter & mini V/trapezoid curve, zero-point zone partitioning, inequality
// intervals with open/closed circles & animated boundary sliding, moving
// points/segments with multi-solution freeze-frame ghost snapshots, fold-over
// symmetry arcs, rolling polygon cycle animation, and interactive point/interval
// answering. Zero dependency on music/.
//
// Interfaces: axis, answer, point, strike, positions.
//   axis.load / axis.zones / axis.interval / axis.slide / axis.motion /
//   axis.fold / axis.roll
//   answer.wait / answer.show / answer.demo / answer.lock / answer.clear /
//   answer.check / answer.reveal
//   point.highlight / point.spotlight / point.label / point.clear
//   strike / strike.mark / strike.clear
//   positions.rect
// Events:
//   { name: 'answer.given', value }
//   { name: 'answer.taken' }
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  const VB_W = 760;
  const PAD_L = 48;
  const PAD_R = 56;
  const MIN_K = 0.6;

  const util = LessonComponents.util;
  const { element, shape, text, record, writeMath } = TeachPaper;
  const { clamp01, easeOut, easeInOut, lerp, arrowDefs } = AnimKit;

  let instanceSeq = 0;

  const TONES = {
    blue: {
      stroke: 'var(--th-accent)',
      ink: 'var(--th-accent-ink)',
      fill: 'color-mix(in srgb, var(--th-accent) 14%, transparent)',
      strong: 'color-mix(in srgb, var(--th-accent) 24%, transparent)',
    },
    teal: {
      stroke: 'var(--th-wood-a)',
      ink: 'var(--th-wood-b)',
      fill: 'color-mix(in srgb, var(--th-wood-a) 15%, transparent)',
      strong: 'color-mix(in srgb, var(--th-wood-a) 26%, transparent)',
    },
    amber: {
      stroke: 'var(--th-alert)',
      ink: 'color-mix(in srgb, var(--th-alert) 76%, var(--th-ink-strong))',
      fill: 'color-mix(in srgb, var(--th-alert) 16%, transparent)',
      strong: 'color-mix(in srgb, var(--th-alert) 28%, transparent)',
    },
    good: {
      stroke: 'var(--th-glass-right)',
      ink: 'var(--th-glass-right)',
      fill: 'color-mix(in srgb, var(--th-glass-right) 15%, transparent)',
      strong: 'color-mix(in srgb, var(--th-glass-right) 26%, transparent)',
    },
    wrong: {
      stroke: 'var(--th-wrong)',
      ink: 'var(--th-wrong)',
      fill: 'color-mix(in srgb, var(--th-wrong) 14%, transparent)',
      strong: 'color-mix(in srgb, var(--th-wrong) 24%, transparent)',
    },
    purple: {
      stroke: 'color-mix(in srgb, var(--th-frame-glow-b) 84%, var(--th-accent-ink))',
      ink: 'color-mix(in srgb, var(--th-frame-glow-b) 72%, var(--th-ink-strong))',
      fill: 'color-mix(in srgb, var(--th-frame-glow-b) 16%, transparent)',
      strong: 'color-mix(in srgb, var(--th-frame-glow-b) 28%, transparent)',
    },
  };

  const toneStyle = (raw) => {
    const key = text(raw);
    return Object.hasOwn(TONES, key) ? TONES[key] : TONES.blue;
  };

  const toneKey = (raw, fallback = 'blue') => {
    const key = text(raw);
    return Object.hasOwn(TONES, key) ? key : fallback;
  };

  const numOr = (raw, fallback) => {
    if (raw === Infinity || raw === '+inf' || raw === 'inf') return Infinity;
    if (raw === -Infinity || raw === '-inf') return -Infinity;
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
  };

  const fmtNum = (val, maxDec = 2) => {
    if (val === Infinity) return '+∞';
    if (val === -Infinity) return '-∞';
    if (!Number.isFinite(val)) return '0';
    const clean = Math.abs(val) < 1e-9 ? 0 : val;
    const fixed = clean.toFixed(maxDec);
    return fixed.replace(/\.?0+$/, '') || '0';
  };

  const canonNum = (val) => {
    if (val === Infinity) return '+inf';
    if (val === -Infinity) return '-inf';
    return fmtNum(val, 4);
  };

  const keyOfAt = (val) => canonNum(val);

  const estTextWidth = (str, charW = 7.4, cjkW = 12.6) => {
    let w = 0;
    for (const ch of String(str)) {
      w += /[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? cjkW : charW;
    }
    return w;
  };

  const parseIntervalString = (raw) => {
    const s = text(raw).trim();
    const m = /^(\[|\()\s*([^,]+?)\s*,\s*([^,\])]+?)\s*(\]|\))$/.exec(s);
    if (!m) return null;
    const fromOpen = m[1] === '(';
    const toOpen = m[4] === ')';
    const parseBoundVal = (tok) => {
      const t = tok.trim().toLowerCase();
      if (t === '-inf' || t === '-infinity' || t === '-∞') return -Infinity;
      if (t === '+inf' || t === 'inf' || t === '+infinity' || t === 'infinity' || t === '+∞' || t === '∞') {
        return Infinity;
      }
      const n = Number(t);
      return Number.isFinite(n) ? n : null;
    };
    const from = parseBoundVal(m[2]);
    const to = parseBoundVal(m[3]);
    if (from === null || to === null) return null;
    return { from, to, fromOpen, toOpen };
  };

  const formatCanonicalInterval = (iv) => {
    if (!iv) return '';
    const lb = iv.from === -Infinity || iv.fromOpen ? '(' : '[';
    const rb = iv.to === Infinity || iv.toOpen ? ')' : ']';
    return `${lb}${canonNum(iv.from)},${canonNum(iv.to)}${rb}`;
  };

  const formatDisplayInterval = (iv) => {
    if (!iv) return '未设置';
    const lb = iv.from === -Infinity || iv.fromOpen ? '(' : '[';
    const rb = iv.to === Infinity || iv.toOpen ? ')' : ']';
    return `${lb}${fmtNum(iv.from)}, ${fmtNum(iv.to)}${rb}`;
  };

  const formatInequalityText = (iv) => {
    if (!iv) return '';
    if (iv.from === -Infinity && Number.isFinite(iv.to)) {
      return `x ${iv.toOpen ? '<' : '≤'} ${fmtNum(iv.to)}`;
    }
    if (iv.to === Infinity && Number.isFinite(iv.from)) {
      return `x ${iv.fromOpen ? '>' : '≥'} ${fmtNum(iv.from)}`;
    }
    if (Number.isFinite(iv.from) && Number.isFinite(iv.to)) {
      return `${fmtNum(iv.from)} ${iv.fromOpen ? '<' : '≤'} x ${iv.toOpen ? '<' : '≤'} ${fmtNum(iv.to)}`;
    }
    return '';
  };

  const integersInInterval = (from, to, fromOpen, toOpen, minBound, maxBound) => {
    const lo = Math.max(Math.ceil(Number.isFinite(from) ? from : minBound), Math.ceil(minBound));
    const hi = Math.min(Math.floor(Number.isFinite(to) ? to : maxBound), Math.floor(maxBound));
    const eps = 1e-6;
    const out = [];
    for (let n = lo; n <= hi; n += 1) {
      const okLo = from === -Infinity ? true : fromOpen ? n > from + eps : n >= from - eps;
      const okHi = to === Infinity ? true : toOpen ? n < to - eps : n <= to + eps;
      if (okLo && okHi) out.push(n);
    }
    return out;
  };

  const parseTicks = (raw) =>
    util.list(raw).map((entry) => {
      if (typeof entry === 'number' || typeof entry === 'string') {
        const at = Number(entry);
        return { at: Number.isFinite(at) ? at : 0, label: String(entry), major: true };
      }
      const o = record(entry);
      const at = numOr(o['at'], 0);
      const lbl = o['label'] !== undefined ? text(o['label']) : fmtNum(at);
      return {
        at,
        label: lbl,
        major: o['major'] !== false,
        tone: o['tone'] !== undefined ? toneKey(o['tone']) : undefined,
        symbolic: o['symbolic'] === true || (lbl !== '' && Number.isNaN(Number(lbl))),
      };
    });

  const parseDistances = (raw) =>
    util.list(raw).map((entry, idx) => {
      const o = record(entry);
      return {
        from: numOr(o['from'], 0),
        to: numOr(o['to'], 0),
        label: text(o['label']),
        tone: toneKey(o['tone'], idx % 2 === 0 ? 'blue' : 'teal'),
      };
    });

  const buildBaseState = (raw) => {
    const i = record(raw);
    const min = numOr(i['min'], -5);
    const max = Math.max(min + 1, numOr(i['max'], 5));
    const stepRaw = i['step'];
    const step = stepRaw === null || stepRaw === 0 ? 0 : Math.max(0.25, numOr(stepRaw, 1));
    const answerModeRaw = text(i['answerMode']);
    const answerMode =
      answerModeRaw === 'points' || answerModeRaw === 'interval' ? answerModeRaw : 'none';
    return {
      min,
      max,
      step,
      ticks: Array.isArray(i['ticks']) ? parseTicks(i['ticks']) : null,
      onlyCustomTicks: i['onlyCustomTicks'] === true,
      distances: Array.isArray(i['distances']) ? parseDistances(i['distances']) : [],
      arrows: text(i['arrows']) || 'right',
      title: text(i['title']),
      badge: text(i['badge']),
      caption: text(i['caption']),
      mode: 'idle', // 'idle' | 'zones' | 'interval' | 'slide' | 'motion' | 'fold' | 'roll'
      zones: null,
      interval: null,
      slide: null,
      motion: null,
      fold: null,
      roll: null,
      highlighted: util.list(i['highlighted']).map((v) => text(v)),
      spotlight: i['spotlight'] === true,
      labels: [],
      struck: util.list(i['struck']).map((v) => text(v)),
      answer: {
        mode: answerMode,
        multi: i['multi'] === true,
        candidates: Array.isArray(i['candidates'])
          ? i['candidates'].map(Number).filter(Number.isFinite)
          : null,
        prompt: text(i['prompt']),
        locked: i['locked'] === true,
        points: [],
        interval: null, // { dir: 'left'|'right'|'segment', a: number|null, b: number|null, aOpen: boolean, bOpen: boolean }
        check: null, // null | true | false
        reveal: null, // null | { kind: 'points', values: number[] } | { kind: 'interval', iv }
      },
    };
  };

  /** Draws a pill (rounded rect + centered text) in SVG. */
  const svgPill = (x, y, label, opts = {}) => {
    const g = shape('g', { class: opts.cls ? `lg-nl-pill ${opts.cls}` : 'lg-nl-pill' });
    const fontSize = opts.fontSize ?? 11.5;
    const h = opts.height ?? 21;
    const padX = opts.padX ?? 9;
    const w = Math.max(opts.minWidth ?? 24, estTextWidth(label, fontSize * 0.64, fontSize * 1.06) + padX * 2);
    const rect = shape('rect', {
      x: (x - w / 2).toFixed(1),
      y: (y - h / 2).toFixed(1),
      width: w.toFixed(1),
      height: h.toFixed(1),
      rx: (h / 2).toFixed(1),
      fill: opts.fill ?? 'var(--th-sheet-a)',
      stroke: opts.stroke ?? 'color-mix(in srgb, var(--th-edge) 60%, transparent)',
      'stroke-width': opts.strokeWidth ?? '1.3',
    });
    const txt = shape('text', {
      x: x.toFixed(1),
      y: (y + 0.5).toFixed(1),
      fill: opts.ink ?? 'var(--th-ink-strong)',
      'font-size': String(fontSize),
      'font-weight': '800',
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
    });
    txt.textContent = label;
    g.append(rect, txt);
    return { g, w, h };
  };

  /** Draws a crisp bracket/brace between x1 and x2 at vertical level y. */
  const svgBrace = (x1, x2, y, opts = {}) => {
    const dir = opts.dir === 'down' ? 1 : -1;
    const tip = (opts.tip ?? 7) * dir;
    const midX = (x1 + x2) / 2;
    const g = shape('g');
    if (Math.abs(x2 - x1) < 2) return g;
    const path = shape('path', {
      d: `M ${x1.toFixed(1)} ${(y - tip).toFixed(1)} L ${x1.toFixed(1)} ${y.toFixed(1)} L ${x2.toFixed(1)} ${y.toFixed(1)} L ${x2.toFixed(1)} ${(y - tip).toFixed(1)}`,
      fill: 'none',
      stroke: opts.stroke ?? 'var(--th-accent)',
      'stroke-width': opts.strokeWidth ?? '2',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    g.append(path);
    if (opts.label) {
      const pillY = y + (opts.labelOffset ?? (dir < 0 ? -12 : 13));
      const { g: pill } = svgPill(midX, pillY, opts.label, {
        stroke: opts.stroke ?? 'var(--th-accent)',
        ink: opts.ink ?? opts.stroke ?? 'var(--th-accent-ink)',
        fill: opts.pillFill ?? 'var(--th-sheet-a)',
        fontSize: opts.fontSize ?? 11,
        height: 19,
        padX: 7,
      });
      g.append(pill);
    }
    return g;
  };

  class NumberLine extends LessonComponents.Base {
    constructor(host, rawInput, env) {
      super();
      this.uid = `nl-${++instanceSeq}`;
      this.env = record(env);
      this.root = element('div', 'lg-nl');
      this.headEl = element('div', 'lg-nl-head');
      this.titleEl = element('div', 'lg-nl-title');
      this.badgeEl = element('span', 'lg-nl-badge');
      this.headEl.append(this.titleEl, this.badgeEl);

      this.telemetryEl = element('div', 'lg-nl-telemetry');
      this.telemetryEl.hidden = true;

      this.canvasEl = element('div', 'lg-nl-canvas');
      this.svg = shape('svg', {
        class: 'lg-nl-svg',
        viewBox: `0 0 ${VB_W} 200`,
        role: 'img',
        'aria-label': '动态数轴',
      });
      this.canvasEl.append(this.svg);

      this.controlsEl = element('div', 'lg-nl-controls');
      this.controlsEl.hidden = true;

      this.captionEl = element('div', 'lg-nl-caption');
      this.captionEl.hidden = true;

      this.root.append(this.headEl, this.telemetryEl, this.canvasEl, this.controlsEl, this.captionEl);

      this.state = buildBaseState(rawInput);
      this.view = null;
      this.raf = 0;
      this.timers = new Set();
      this.animResolve = null;
      this.pendingCommit = null;
      this.focusIndex = 0;

      // Live animation refs for 60fps updates without full DOM rebuilds
      this.liveRefs = null;

      this.call = this.buildCommands();
      TeachPaper.mount(host, this.root);
      TeachPaper.keyboard(this.root, (ev) => this.handleKey(ev));

      this.renderStatic();
    }

    stop() {
      this.cancelAnim(false);
      TeachPaper.onDetach(this.root, () => {
        this.cancelAnim(false);
      });
    }

    fit(view) {
      this.view = TeachPaper.view(view);
      this.root.classList.toggle('is-tight', this.view !== null && this.view.height <= 240);
      TeachPaper.fitScale(this.root, '--lg-nl-k', this.view, MIN_K);
      return null;
    }

    getState() {
      return util.clone(this.state);
    }

    setState(raw) {
      this.cancelAnim(false);
      const s = record(raw);
      if (Object.keys(s).length === 0) return;
      this.state = util.clone(s);
      this.renderStatic();
    }

    cue(kind) {
      if (globalThis.Sound !== undefined) Sound.cue(kind);
    }

    chime(kind) {
      if (globalThis.Sound !== undefined) Sound.chime(kind);
    }

    schedule(fn, ms) {
      const id = setTimeout(() => {
        this.timers.delete(id);
        fn();
      }, ms);
      this.timers.add(id);
      return id;
    }

    cancelAnim(commit = true) {
      if (this.raf !== 0) {
        cancelAnimationFrame(this.raf);
        this.raf = 0;
      }
      for (const id of this.timers) clearTimeout(id);
      this.timers.clear();
      const pending = this.pendingCommit;
      this.pendingCommit = null;
      if (commit && pending) pending();
      const res = this.animResolve;
      this.animResolve = null;
      if (res) res();
    }

    mapX(val) {
      const { min, max } = this.state;
      if (val === -Infinity) return PAD_L - 22;
      if (val === Infinity) return VB_W - PAD_R + 24;
      const span = Math.max(1e-6, max - min);
      return PAD_L + ((val - min) / span) * (VB_W - PAD_L - PAD_R);
    }

    clampX(val) {
      const x = this.mapX(val);
      return Math.max(PAD_L - 22, Math.min(VB_W - PAD_R + 24, x));
    }

    unitPx() {
      const { min, max } = this.state;
      return (VB_W - PAD_L - PAD_R) / Math.max(1e-6, max - min);
    }

    layoutMetrics() {
      const s = this.state;
      if (s.mode === 'slide' && s.slide) {
        const tiers = Math.max(1, s.slide.targets.length);
        const topRoom = 44 + tiers * 34;
        return { vbH: topRoom + 68, axisY: topRoom };
      }
      if (s.mode === 'motion' && s.motion) {
        const fCount = s.motion.freezes.length;
        const hasMultiSeg = s.motion.segments.length >= 2;
        const hasMid = s.motion.segments.some((sg) => Boolean(sg.midpointLabel));
        const freezeRowH = hasMultiSeg ? 74 : 56;
        const freezeSpace = fCount > 0 ? 12 + fCount * (freezeRowH + 8) : 0;
        const liveTopRoom = hasMultiSeg ? 116 : 94;
        const axisY = freezeSpace + liveTopRoom;
        const bottomRoom = hasMid ? 68 : 60;
        return { vbH: axisY + bottomRoom, axisY, freezeStartY: 10, freezeRowH };
      }
      if (s.mode === 'fold' && s.fold) {
        const bottomRoom = s.fold.pairs.length >= 2 ? 116 : 88;
        return { vbH: 180 + bottomRoom, axisY: 180 };
      }
      if (s.mode === 'roll' && s.roll) {
        const u = this.unitPx() * (s.roll.stepLen || 1);
        const polyRoom = Math.max(96, Math.min(170, u * 1.45 + 34));
        const axisY = Math.round(polyRoom + 24);
        return { vbH: axisY + 74, axisY };
      }
      if (s.mode === 'zones' && s.zones) {
        const maxSigns = s.zones.regions.reduce((m, r) => Math.max(m, (r.signs || []).length), 0);
        const axisY = 66 + maxSigns * 23;
        return { vbH: axisY + 56, axisY };
      }
      if (s.mode === 'interval' && s.interval) {
        const ivCount = Math.max(1, s.interval.intervals.length + (s.interval.boundary ? 1 : 0));
        const axisY = 64 + ivCount * 28;
        return { vbH: axisY + 58, axisY };
      }
      // Idle or interactive answer
      const hasRevealIv = s.answer.mode === 'interval' && s.answer.reveal;
      const distCount = Array.isArray(s.distances) ? s.distances.length : 0;
      const axisY = hasRevealIv
        ? 124
        : distCount > 0
          ? Math.max(106, 68 + Math.min(4, distCount) * 32)
          : 104;
      return { vbH: axisY + 58, axisY };
    }

    resolveTicks() {
      const s = this.state;
      const map = new Map();
      if (!s.onlyCustomTicks && s.step > 0) {
        const count = Math.round((s.max - s.min) / s.step);
        const safeCount = Math.min(60, Math.max(1, count));
        for (let k = 0; k <= safeCount; k += 1) {
          const val = Number((s.min + k * s.step).toFixed(6));
          if (val > s.max + 1e-6) break;
          map.set(keyOfAt(val), {
            at: val,
            label: fmtNum(val),
            major: true,
            symbolic: false,
          });
        }
      }
      if (Array.isArray(s.ticks)) {
        for (const t of s.ticks) {
          map.set(keyOfAt(t.at), t);
        }
      }
      return [...map.values()].sort((a, b) => a.at - b.at);
    }

    answerCandidates() {
      const s = this.state;
      if (Array.isArray(s.answer.candidates) && s.answer.candidates.length > 0) {
        return [...s.answer.candidates].sort((a, b) => a - b);
      }
      return this.resolveTicks().map((t) => t.at);
    }

    buildCommands() {
      return TeachPaper.commands('number-line', {
        'axis.load': (v) => this.cmdLoad(record(v)),
        'axis.zones': (v, hurry) => this.cmdZones(record(v), hurry),
        'axis.interval': (v, hurry) => this.cmdInterval(record(v), hurry),
        'axis.slide': (v, hurry) => this.cmdSlide(record(v), hurry),
        'axis.motion': (v, hurry) => this.cmdMotion(record(v), hurry),
        'axis.fold': (v, hurry) => this.cmdFold(record(v), hurry),
        'axis.roll': (v, hurry) => this.cmdRoll(record(v), hurry),
        'point.highlight': (v) => this.cmdPointHighlight(v, false),
        'point.spotlight': (v) => this.cmdPointHighlight(v, true),
        'point.label': (v) => this.cmdPointLabel(v),
        'point.clear': () => this.cmdPointClear(),
        strike: (v) => this.cmdStrikeMark(v),
        'strike.mark': (v) => this.cmdStrikeMark(v),
        'strike.clear': (v) => this.cmdStrikeClear(v),
        'positions.rect': (v) => this.cmdPositionsRect(v),
        'answer.wait': (v) => this.cmdAnswerWait(v),
        'answer.show': (v) => this.cmdAnswerShow(v),
        'answer.demo': (v) => this.cmdAnswerShow(v),
        'answer.lock': (v) => this.cmdAnswerLock(v !== false),
        'answer.clear': () => this.cmdAnswerClear(),
        'answer.check': (v, hurry, right) => this.cmdAnswerCheck(v, hurry, right),
        'answer.reveal': (v) => this.cmdAnswerReveal(v),
      });
    }

    /* ---------------- Commands ---------------- */

    cmdLoad(v) {
      this.cancelAnim(false);
      const next = buildBaseState(v);
      if (v['keepOverlays'] === true) {
        next.highlighted = this.state.highlighted;
        next.struck = this.state.struck;
      }
      this.state = next;
      this.renderStatic();
    }

    clearAnswerOverlay(v) {
      if (v && v['keepAnswer'] === true) return;
      this.state.answer.mode = 'none';
      this.state.answer.check = null;
      this.state.answer.reveal = null;
    }

    cmdZones(v, hurry) {
      this.cancelAnim(false);
      this.applyAxisPatch(v);
      this.clearAnswerOverlay(v);
      const cuts = util.list(v['cuts']).map((c, idx) => {
        const o = record(c);
        const at = numOr(o['at'], 0);
        return {
          at,
          label: o['label'] !== undefined ? text(o['label']) : `x = ${fmtNum(at)}`,
          tone: toneKey(o['tone'], idx % 2 === 0 ? 'amber' : 'teal'),
        };
      });
      const defaultTones = ['amber', 'blue', 'teal', 'purple'];
      const regions = util.list(v['regions']).map((r, idx) => {
        const o = record(r);
        return {
          from: numOr(o['from'], -Infinity),
          to: numOr(o['to'], Infinity),
          label: text(o['label']),
          tone: toneKey(o['tone'], defaultTones[idx % defaultTones.length]),
          signs: util.list(o['signs']).map((sg) => {
            const so = record(sg);
            return { expr: text(so['expr']), sign: text(so['sign']) };
          }),
        };
      });
      this.state.mode = 'zones';
      this.state.zones = { cuts, regions, progress: hurry ? 1 : 0 };
      if (hurry) {
        this.renderStatic();
        return Promise.resolve();
      }
      const dur = numOr(v['duration'], 1150);
      this.cue('split');
      return this.runRaf(dur, (raw) => {
        if (!this.state.zones) return;
        this.state.zones.progress = raw;
        this.renderStatic();
      }, () => {
        if (this.state.zones) this.state.zones.progress = 1;
        this.renderStatic();
      });
    }

    cmdInterval(v, hurry) {
      this.cancelAnim(false);
      this.applyAxisPatch(v);
      this.clearAnswerOverlay(v);
      const intervals = util.list(v['intervals']).map((iv, idx) => {
        const o = record(iv);
        return {
          id: text(o['id']) || `iv-${idx}`,
          from: numOr(o['from'], -Infinity),
          to: numOr(o['to'], Infinity),
          fromOpen: o['fromOpen'] === true,
          toOpen: o['toOpen'] === true,
          label: text(o['label']),
          tone: toneKey(o['tone'], idx === 0 ? 'blue' : 'teal'),
        };
      });
      const bRaw = v['boundary'] ? record(v['boundary']) : null;
      const boundary = bRaw
        ? {
            fromAt: numOr(bRaw['fromAt'], 0),
            toAt: numOr(bRaw['toAt'], 2),
            currentAt: hurry ? numOr(bRaw['toAt'], 2) : numOr(bRaw['fromAt'], 0),
            fixedFrom: bRaw['fixedFrom'] !== undefined ? numOr(bRaw['fixedFrom'], -Infinity) : -Infinity,
            fixedFromOpen: bRaw['fixedFromOpen'] === true,
            side: text(bRaw['side']) === 'left' ? 'left' : 'right', // which end moves
            open: bRaw['open'] !== false,
            openAtEnd: bRaw['openAtEnd'] !== undefined ? bRaw['openAtEnd'] === true : bRaw['open'] !== false,
            currentOpen: hurry
              ? (bRaw['openAtEnd'] !== undefined ? bRaw['openAtEnd'] === true : bRaw['open'] !== false)
              : bRaw['open'] !== false,
            label: text(bRaw['label']) || 'a',
            countText: text(bRaw['countText']),
            tone: toneKey(bRaw['tone'], 'amber'),
          }
        : null;

      const explicitInts = Array.isArray(v['integers'])
        ? v['integers'].map(Number).filter(Number.isFinite)
        : null;

      this.state.mode = 'interval';
      this.state.interval = {
        intervals,
        integers: explicitInts,
        boundary,
        progress: hurry ? 1 : 0,
      };
      if (hurry) {
        this.renderStatic();
        return Promise.resolve();
      }
      const dur = numOr(v['duration'], boundary ? 1900 : 1050);
      this.cue('move');
      let lastIntCount = -1;
      let flippedOpen = false;
      return this.runRaf(dur, (raw) => {
        const st = this.state.interval;
        if (!st) return;
        st.progress = clamp01(raw * 1.45);
        if (st.boundary) {
          const b = st.boundary;
          const hasFlip = b.openAtEnd !== b.open;
          const slidePhase = hasFlip ? clamp01(raw / 0.76) : raw;
          const u = easeInOut(slidePhase);
          b.currentAt = lerp(b.fromAt, b.toAt, u);
          if (hasFlip && raw >= 0.8 && !flippedOpen) {
            flippedOpen = true;
            b.currentOpen = b.openAtEnd;
            this.cue('pop');
          }
          const ints = this.activeBoundaryIntegers(b);
          if (lastIntCount !== -1 && ints.length !== lastIntCount) {
            this.cue('tick');
          }
          lastIntCount = ints.length;
        }
        this.renderStatic();
      }, () => {
        const st = this.state.interval;
        if (st) {
          st.progress = 1;
          if (st.boundary) {
            st.boundary.currentAt = st.boundary.toAt;
            st.boundary.currentOpen = st.boundary.openAtEnd;
          }
        }
        this.renderStatic();
      });
    }

    activeBoundaryIntegers(b) {
      let from = b.side === 'right' ? b.fixedFrom : b.currentAt;
      let to = b.side === 'right' ? b.currentAt : Infinity;
      let fromOpen = b.side === 'right' ? b.fixedFromOpen : b.currentOpen;
      let toOpen = b.side === 'right' ? b.currentOpen : true;
      const fixedList = this.state.interval ? this.state.interval.intervals : [];
      for (const iv of fixedList) {
        if (iv.from > from) {
          from = iv.from;
          fromOpen = iv.fromOpen;
        } else if (iv.from === from) {
          fromOpen = fromOpen || iv.fromOpen;
        }
        if (iv.to < to) {
          to = iv.to;
          toOpen = iv.toOpen;
        } else if (iv.to === to) {
          toOpen = toOpen || iv.toOpen;
        }
      }
      return integersInInterval(from, to, fromOpen, toOpen, this.state.min, this.state.max);
    }

    cmdSlide(v, hurry) {
      this.cancelAnim(false);
      this.applyAxisPatch(v);
      this.clearAnswerOverlay(v);
      const toneCycle = ['blue', 'teal', 'amber', 'purple'];
      const targets = util.list(v['targets']).map((t, idx) => {
        if (typeof t === 'number' || typeof t === 'string') {
          const at = numOr(t, 0);
          return { at, label: fmtNum(at), tone: toneCycle[idx % toneCycle.length] };
        }
        const o = record(t);
        const at = numOr(o['at'], 0);
        return {
          at,
          label: o['label'] !== undefined ? text(o['label']) : fmtNum(at),
          tone: toneKey(o['tone'], toneCycle[idx % toneCycle.length]),
        };
      });
      const from = numOr(v['from'], this.state.min + 0.5);
      const to = numOr(v['to'], this.state.max - 0.5);
      const pauseAt = v['pauseAt'] !== undefined ? numOr(v['pauseAt'], NaN) : NaN;
      const sorted = targets.map((t) => t.at).sort((a, b) => a - b);
      const midVal =
        sorted.length > 0
          ? (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2
          : to;
      const settleX = Number.isFinite(pauseAt) ? pauseAt : hurry ? midVal : to;

      this.state.mode = 'slide';
      this.state.slide = {
        targets,
        from,
        to,
        x: hurry ? settleX : from,
        expr: text(v['expr']),
        showMeter: v['showMeter'] !== false,
        hidePlot: v['hidePlot'] === true,
        hideMinBadge: v['hideMinBadge'] === true,
      };
      if (hurry) {
        this.renderStatic();
        return Promise.resolve();
      }
      const dur = numOr(v['duration'], 2200);
      const minSum = this.slideMinInfo(targets).minSum;
      let hitMinSounded = false;
      this.cue('move');
      // Build smooth time warp if pauseAt lies between from and to
      const hasPause =
        Number.isFinite(pauseAt) &&
        ((from < pauseAt && pauseAt < to) || (to < pauseAt && pauseAt < from));
      const pauseFrac = hasPause ? (pauseAt - from) / (to - from) : -1;

      return this.runRaf(dur, (raw) => {
        const st = this.state.slide;
        if (!st) return;
        let u;
        if (hasPause) {
          // Gentle dwell around pauseFrac for 20% of timeline
          const pStart = pauseFrac * 0.8;
          const pEnd = pStart + 0.2;
          if (raw < pStart) u = easeInOut(raw / pStart) * pauseFrac;
          else if (raw <= pEnd) u = pauseFrac;
          else u = pauseFrac + easeInOut((raw - pEnd) / (1 - pEnd)) * (1 - pauseFrac);
        } else {
          u = easeInOut(raw);
        }
        st.x = lerp(from, to, u);
        const curSum = targets.reduce((acc, tg) => acc + Math.abs(st.x - tg.at), 0);
        if (!hitMinSounded && Math.abs(curSum - minSum) < 0.06) {
          hitMinSounded = true;
          this.cue('pop');
        }
        this.renderStatic();
      }, () => {
        if (this.state.slide) this.state.slide.x = to;
        this.renderStatic();
      });
    }

    slideMinInfo(targets) {
      if (!targets || targets.length === 0) {
        return { minSum: 0, low: 0, high: 0, isFlat: false };
      }
      const sorted = targets.map((t) => t.at).sort((a, b) => a - b);
      const n = sorted.length;
      const low = sorted[Math.floor((n - 1) / 2)];
      const high = sorted[Math.floor(n / 2)];
      const mid = (low + high) / 2;
      const minSum = sorted.reduce((acc, a) => acc + Math.abs(mid - a), 0);
      return { minSum, low, high, isFlat: n % 2 === 0 && high > low + 1e-6 };
    }

    cmdMotion(v, hurry) {
      this.cancelAnim(false);
      const keepFreezes = v['keepFreezes'] === true && this.state.motion !== null;
      const prevMotion = keepFreezes ? this.state.motion : null;
      this.applyAxisPatch(v);
      this.clearAnswerOverlay(v);

      const movers =
        v['movers'] !== undefined
          ? util.list(v['movers']).map((m, idx) => {
              const o = record(m);
              return {
                id: text(o['id']) || `M${idx + 1}`,
                label: text(o['label']) || text(o['id']) || `P${idx + 1}`,
                start: numOr(o['start'], 0),
                speed: numOr(o['speed'], 1),
                tone: toneKey(o['tone'], idx === 0 ? 'blue' : 'amber'),
              };
            })
          : prevMotion
            ? util.clone(prevMotion.movers)
            : [];
      const segments =
        v['segments'] !== undefined
          ? util.list(v['segments']).map((sg, idx) => {
              const o = record(sg);
              return {
                id: text(o['id']) || `S${idx + 1}`,
                label: text(o['label']) || 'A',
                labelB: text(o['labelB']) || 'B',
                startA: numOr(o['startA'], 0),
                startB: numOr(o['startB'], 2),
                speed: numOr(o['speed'], 1),
                midpointLabel: text(o['midpointLabel']),
                tone: toneKey(o['tone'], idx === 0 ? 'teal' : 'blue'),
              };
            })
          : prevMotion
            ? util.clone(prevMotion.segments)
            : [];
      const tStart = numOr(v['tStart'], prevMotion ? prevMotion.t : 0);
      const tEnd = Math.max(tStart + 0.1, numOr(v['tEnd'], tStart + 4));

      const prevCaptured = prevMotion
        ? prevMotion.freezes
            .filter((f) => f.captured || f.stamped)
            .map((f, idx) => ({
              ...f,
              id: f.id || `freeze-${idx}`,
              captured: true,
              stamped: true,
            }))
        : [];
      const seenFreezeIds = new Set(prevCaptured.map((f) => f.id));
      const newFreezes = [];
      for (const [idx, f] of util.list(v['freezes']).entries()) {
        const o = record(f);
        const ft = numOr(o['t'], tStart);
        const colorIdx = prevCaptured.length + idx;
        const fid = text(o['id']) || `freeze-${colorIdx}`;
        if (keepFreezes && seenFreezeIds.has(fid)) continue;
        seenFreezeIds.add(fid);
        newFreezes.push({
          id: fid,
          t: ft,
          label: text(o['label']) || `解 ${colorIdx + 1}`,
          tag: text(o['tag']) || `t = ${fmtNum(ft)} s`,
          tone: toneKey(o['tone'], colorIdx === 0 ? 'amber' : 'good'),
          captured: hurry,
          stamped: hurry,
        });
      }
      newFreezes.sort((a, b) => a.t - b.t);
      const freezes = keepFreezes ? [...prevCaptured, ...newFreezes] : newFreezes;

      const ldRaw = v['liveDist'] ? record(v['liveDist']) : null;
      const liveDist =
        v['liveDist'] !== undefined
          ? ldRaw
            ? {
                from: text(ldRaw['from']),
                to: text(ldRaw['to']),
                label: text(ldRaw['label']),
              }
            : null
          : prevMotion
            ? util.clone(prevMotion.liveDist)
            : null;

      this.state.mode = 'motion';
      this.state.motion = {
        movers,
        segments,
        tStart,
        tEnd,
        t: hurry ? tEnd : tStart,
        freezes,
        liveDist,
      };
      if (hurry) {
        this.renderStatic();
        return Promise.resolve();
      }

      // Build piecewise timeline with brief freeze pauses for uncaptured freezes within [tStart, tEnd]
      const activeFreezes = freezes
        .filter((f) => !f.captured && f.t >= tStart - 1e-6 && f.t <= tEnd + 1e-6)
        .sort((a, b) => a.t - b.t);
      const dur = numOr(v['duration'], 2200);
      const pauseShare = activeFreezes.length > 0 ? Math.min(0.36, activeFreezes.length * 0.14) : 0;
      const moveShare = 1 - pauseShare;
      const pausePerFreeze = activeFreezes.length > 0 ? pauseShare / activeFreezes.length : 0;

      const evalTime = (raw) => {
        if (activeFreezes.length === 0) return lerp(tStart, tEnd, easeInOut(raw));
        let cursor = 0;
        let prevT = tStart;
        const totalSpan = tEnd - tStart;
        for (const f of activeFreezes) {
          const frac = clamp01((f.t - prevT) / totalSpan);
          const segDur = frac * moveShare;
          if (raw <= cursor + segDur) {
            const local = segDur > 1e-6 ? (raw - cursor) / segDur : 1;
            return lerp(prevT, f.t, local);
          }
          cursor += segDur;
          if (raw <= cursor + pausePerFreeze) {
            return f.t;
          }
          cursor += pausePerFreeze;
          prevT = f.t;
        }
        const rem = Math.max(1e-6, 1 - cursor);
        return lerp(prevT, tEnd, clamp01((raw - cursor) / rem));
      };

      this.cue('move');
      return this.runRaf(dur, (raw) => {
        const st = this.state.motion;
        if (!st) return;
        const curT = evalTime(raw);
        st.t = curT;
        for (const f of st.freezes) {
          if (!f.captured && curT >= f.t - 1e-4) {
            f.captured = true;
            f.stamped = true;
            this.cue('pop');
          }
        }
        this.renderStatic();
      }, () => {
        const st = this.state.motion;
        if (st) {
          st.t = st.tEnd;
          for (const f of st.freezes) {
            f.captured = true;
            f.stamped = true;
          }
        }
        this.renderStatic();
      });
    }

    motionPosAt(key, t, motion) {
      if (key === '') return null;
      const asNum = Number(key);
      if (Number.isFinite(asNum)) return asNum;
      for (const m of motion.movers) {
        if (m.id === key || m.label === key) return m.start + m.speed * t;
      }
      for (const s of motion.segments) {
        const a = s.startA + s.speed * t;
        const b = s.startB + s.speed * t;
        if (key === `${s.id}:a` || key === s.label) return a;
        if (key === `${s.id}:b` || key === s.labelB) return b;
        if (key === `${s.id}:mid` || (s.midpointLabel && key === s.midpointLabel)) return (a + b) / 2;
      }
      return null;
    }

    cmdFold(v, hurry) {
      this.cancelAnim(false);
      const keepPairs = v['keepPairs'] === true && this.state.fold !== null;
      const prevFold = keepPairs ? this.state.fold : null;
      this.applyAxisPatch(v);
      this.clearAnswerOverlay(v);
      const center = numOr(v['center'], prevFold ? prevFold.center : 0);
      const toneCycle = ['blue', 'teal', 'amber', 'purple'];
      const prevPairs = prevFold
        ? prevFold.pairs.map((p) => ({ ...p, settled: true }))
        : [];
      const pairKey = (p) => (p.id ? `id:${p.id}` : `lr:${canonNum(p.left)}:${canonNum(p.right)}`);
      const seenPairKeys = new Set(prevPairs.map(pairKey));
      const newPairs = [];
      for (const [idx, p] of util.list(v['pairs']).entries()) {
        const o = record(p);
        const left = numOr(o['left'], center - 2);
        const right = numOr(o['right'], center + 2);
        const lo = Math.min(left, right);
        const hi = Math.max(left, right);
        const colorIdx = prevPairs.length + idx;
        const item = {
          id: text(o['id']),
          left: lo,
          right: hi,
          leftLabel: text(o['leftLabel']) || fmtNum(lo),
          rightLabel: text(o['rightLabel']) || fmtNum(hi),
          tone: toneKey(o['tone'], toneCycle[colorIdx % toneCycle.length]),
          settled: hurry,
          animIdx: newPairs.length,
        };
        const k = pairKey(item);
        if (keepPairs && seenPairKeys.has(k)) continue;
        seenPairKeys.add(k);
        newPairs.push(item);
      }
      const pairs = keepPairs ? [...prevPairs, ...newPairs] : newPairs;

      this.state.mode = 'fold';
      this.state.fold = {
        center,
        pairs,
        progress: hurry ? 1 : 0,
        creaseSettled: keepPairs || hurry,
      };
      if (hurry) {
        this.renderStatic();
        return Promise.resolve();
      }
      const dur = numOr(v['duration'], 2350);
      this.cue('branch');
      let mergedSounded = false;
      return this.runRaf(dur, (raw) => {
        if (!this.state.fold) return;
        this.state.fold.progress = raw;
        if (!mergedSounded && raw >= 0.72) {
          mergedSounded = true;
          this.cue('merge');
        }
        this.renderStatic();
      }, () => {
        if (this.state.fold) {
          this.state.fold.progress = 1;
          this.state.fold.creaseSettled = true;
          for (const p of this.state.fold.pairs) p.settled = true;
        }
        this.renderStatic();
      });
    }

    cmdRoll(v, hurry) {
      this.cancelAnim(false);
      const keepStamps = v['keepStamps'] === true && this.state.roll !== null;
      const prevRoll = keepStamps ? this.state.roll : null;
      this.applyAxisPatch(v);
      this.clearAnswerOverlay(v);

      const shapeKind =
        v['shape'] !== undefined
          ? text(v['shape']) === 'triangle'
            ? 'triangle'
            : 'square'
          : prevRoll
            ? prevRoll.shape
            : 'square';
      const sides = shapeKind === 'triangle' ? 3 : 4;
      const defaultVerts = sides === 3 ? ['A', 'B', 'C'] : ['A', 'B', 'C', 'D'];
      const rawVerts = util.list(v['vertices']).map(text).filter(Boolean);
      const vertices =
        rawVerts.length === sides
          ? rawVerts
          : prevRoll && prevRoll.sides === sides
            ? [...prevRoll.vertices]
            : defaultVerts;
      const startAt =
        v['startAt'] !== undefined
          ? numOr(v['startAt'], 0)
          : prevRoll
            ? prevRoll.startAt
            : 0;
      const stepLen =
        v['stepLen'] !== undefined
          ? Math.max(0.25, numOr(v['stepLen'], 1))
          : prevRoll
            ? prevRoll.stepLen
            : 1;
      const fromStep =
        v['startStep'] !== undefined
          ? Math.max(0, Math.round(numOr(v['startStep'], 0)))
          : prevRoll
            ? Math.floor(prevRoll.stepPos + 0.02)
            : 0;
      const deltaSteps = Math.max(1, Math.min(16, Math.round(numOr(v['steps'], 4))));
      const targetSteps = fromStep + deltaSteps;

      this.state.mode = 'roll';
      this.state.roll = {
        shape: shapeKind,
        sides,
        vertices,
        startAt,
        steps: targetSteps,
        stepLen,
        stepPos: hurry ? targetSteps : fromStep,
        showPeriod: v['showPeriod'] !== false,
      };
      if (hurry) {
        this.renderStatic();
        return Promise.resolve();
      }
      const dur = numOr(v['duration'], Math.max(1200, deltaSteps * 420));
      let lastLanded = fromStep;
      this.cue('move');
      return this.runRaf(dur, (raw) => {
        const st = this.state.roll;
        if (!st) return;
        const scaled = raw * deltaSteps;
        const k = Math.min(deltaSteps - 1, Math.floor(scaled));
        const localU = easeInOut(clamp01(scaled - k));
        st.stepPos = fromStep + k + localU;
        const landed = Math.floor(st.stepPos + 0.02);
        if (landed > lastLanded) {
          lastLanded = landed;
          this.cue('tick');
        }
        this.renderStatic();
      }, () => {
        if (this.state.roll) this.state.roll.stepPos = targetSteps;
        this.renderStatic();
      });
    }

    applyAxisPatch(v) {
      if (v['min'] !== undefined) this.state.min = numOr(v['min'], this.state.min);
      if (v['max'] !== undefined) this.state.max = Math.max(this.state.min + 1, numOr(v['max'], this.state.max));
      if (v['step'] !== undefined) {
        this.state.step = v['step'] === null || v['step'] === 0 ? 0 : Math.max(0.25, numOr(v['step'], 1));
        if (this.state.step > 0 && v['onlyCustomTicks'] === undefined) {
          this.state.onlyCustomTicks = false;
          if (!Array.isArray(v['ticks'])) this.state.ticks = null;
        }
      }
      if (v['onlyCustomTicks'] !== undefined) this.state.onlyCustomTicks = v['onlyCustomTicks'] === true;
      if (Array.isArray(v['ticks'])) this.state.ticks = parseTicks(v['ticks']);
      this.state.distances = Array.isArray(v['distances']) ? parseDistances(v['distances']) : [];
      if (v['title'] !== undefined) this.state.title = text(v['title']);
      if (v['badge'] !== undefined) this.state.badge = text(v['badge']);
      if (v['caption'] !== undefined) this.state.caption = text(v['caption']);
    }

    cmdPointHighlight(v, spotlight) {
      const ids = util.list(v).map((x) => text(x)).filter(Boolean);
      this.state.highlighted = ids;
      this.state.spotlight = spotlight && ids.length > 0;
      this.renderStatic();
    }

    cmdPointLabel(v) {
      const list = util.list(v).map((item) => {
        const o = record(item);
        return {
          at: numOr(o['at'], 0),
          text: text(o['text'] ?? o['label']),
          tone: toneKey(o['tone'], 'blue'),
        };
      });
      this.state.labels = list;
      this.renderStatic();
    }

    cmdPointClear() {
      this.state.highlighted = [];
      this.state.spotlight = false;
      this.state.labels = [];
      this.renderStatic();
    }

    cmdStrikeMark(v) {
      const incoming = util.list(v).map((x) => text(x)).filter(Boolean);
      for (const id of incoming) {
        if (!this.state.struck.includes(id)) this.state.struck.push(id);
      }
      this.renderStatic();
    }

    cmdStrikeClear(v) {
      const ids = util.list(v).map((x) => text(x)).filter(Boolean);
      this.state.struck = ids.length === 0 ? [] : this.state.struck.filter((id) => !ids.includes(id));
      this.renderStatic();
    }

    cmdPositionsRect(v) {
      const key = text(v);
      if (key === '') return TeachPaper.rect(this.root);
      const found = [...this.root.querySelectorAll('[data-nl-id]')].find(
        (el) => el.getAttribute('data-nl-id') === key,
      );
      return TeachPaper.rect(found ?? null);
    }

    /* ---------------- Answer Interface ---------------- */

    cmdAnswerWait(v) {
      this.cancelAnim(false);
      const o = record(v);
      this.applyAxisPatch(o);
      if (o['clearMode'] !== false && (o['answerMode'] || o['mode'])) {
        this.state.mode = 'idle';
      }
      const rawMode = text(o['answerMode'] ?? o['mode']);
      if (rawMode === 'points' || rawMode === 'interval') {
        this.state.answer.mode = rawMode;
      } else if (this.state.answer.mode === 'none') {
        this.state.answer.mode = 'points';
      }
      if (o['multi'] !== undefined) this.state.answer.multi = o['multi'] === true;
      if (Array.isArray(o['candidates'])) {
        this.state.answer.candidates = o['candidates'].map(Number).filter(Number.isFinite);
      }
      if (o['prompt'] !== undefined) this.state.answer.prompt = text(o['prompt']);
      if (o['reset'] !== false) {
        this.state.answer.points = [];
        this.state.answer.interval =
          this.state.answer.mode === 'interval'
            ? { dir: 'right', a: null, b: null, aOpen: true, bOpen: true }
            : null;
      }
      this.state.answer.locked = false;
      this.state.answer.check = null;
      this.state.answer.reveal = null;
      this.renderStatic();
    }

    cmdAnswerShow(v) {
      const o = typeof v === 'object' && v !== null && !Array.isArray(v) ? record(v) : null;
      const val = o && o['value'] !== undefined ? o['value'] : v;
      const parsedIv = typeof val === 'string' ? parseIntervalString(val) : null;
      if (parsedIv) {
        this.state.answer.mode = 'interval';
        this.state.answer.interval = this.canonicalToEditableInterval(parsedIv);
      } else {
        this.state.answer.mode = 'points';
        const pts = util
          .list(val)
          .map(Number)
          .filter(Number.isFinite)
          .sort((a, b) => a - b);
        this.state.answer.points = pts;
      }
      this.state.answer.check = true;
      this.cue('pop');
      this.renderStatic();
    }

    cmdAnswerLock(locked) {
      this.state.answer.locked = locked;
      this.renderStatic();
    }

    cmdAnswerClear() {
      this.state.answer.points = [];
      this.state.answer.interval =
        this.state.answer.mode === 'interval'
          ? { dir: 'right', a: null, b: null, aOpen: true, bOpen: true }
          : null;
      this.state.answer.check = null;
      this.state.answer.reveal = null;
      this.renderStatic();
    }

    cmdAnswerCheck(v, hurry, right) {
      let verdict = typeof right === 'boolean' ? right : null;
      if (verdict === null) {
        if (typeof v === 'boolean') verdict = v;
        else if (typeof record(v)['right'] === 'boolean') verdict = record(v)['right'];
      }
      this.state.answer.check = verdict;
      if (!hurry && typeof verdict === 'boolean') {
        this.chime(verdict ? 'right' : 'wrong');
      }
      this.renderStatic();
    }

    cmdAnswerReveal(v) {
      const o = typeof v === 'object' && v !== null && !Array.isArray(v) ? record(v) : null;
      const val = o && o['value'] !== undefined ? o['value'] : v;
      const parsedIv = typeof val === 'string' ? parseIntervalString(val) : null;
      if (parsedIv) {
        this.state.answer.reveal = { kind: 'interval', iv: parsedIv };
      } else {
        const pts = util
          .list(val)
          .map(Number)
          .filter(Number.isFinite)
          .sort((a, b) => a - b);
        this.state.answer.reveal = { kind: 'points', values: pts };
      }
      this.cue('branch');
      this.renderStatic();
    }

    canonicalToEditableInterval(iv) {
      if (iv.from === -Infinity && Number.isFinite(iv.to)) {
        return { dir: 'left', a: iv.to, b: null, aOpen: iv.toOpen, bOpen: true };
      }
      if (iv.to === Infinity && Number.isFinite(iv.from)) {
        return { dir: 'right', a: iv.from, b: null, aOpen: iv.fromOpen, bOpen: true };
      }
      return {
        dir: 'segment',
        a: Math.min(iv.from, iv.to),
        b: Math.max(iv.from, iv.to),
        aOpen: iv.from <= iv.to ? iv.fromOpen : iv.toOpen,
        bOpen: iv.from <= iv.to ? iv.toOpen : iv.fromOpen,
      };
    }

    editableToCanonicalInterval(ed) {
      if (!ed || ed.a === null) return null;
      if (ed.dir === 'left') {
        return { from: -Infinity, to: ed.a, fromOpen: true, toOpen: ed.aOpen };
      }
      if (ed.dir === 'right') {
        return { from: ed.a, to: Infinity, fromOpen: ed.aOpen, toOpen: true };
      }
      if (ed.b === null) return null;
      if (ed.a <= ed.b) {
        return { from: ed.a, to: ed.b, fromOpen: ed.aOpen, toOpen: ed.bOpen };
      }
      return { from: ed.b, to: ed.a, fromOpen: ed.bOpen, toOpen: ed.aOpen };
    }

    emitAnswer() {
      const a = this.state.answer;
      if (a.mode === 'points') {
        if (a.points.length === 0) {
          this.emit({ name: 'answer.taken' });
          return;
        }
        const sorted = [...a.points].sort((x, y) => x - y).map(canonNum);
        this.emit({ name: 'answer.given', value: a.multi ? sorted : sorted[0] });
        return;
      }
      if (a.mode === 'interval') {
        const iv = this.editableToCanonicalInterval(a.interval);
        if (!iv) {
          this.emit({ name: 'answer.taken' });
          return;
        }
        this.emit({ name: 'answer.given', value: formatCanonicalInterval(iv) });
      }
    }

    tapCandidateTick(val) {
      const a = this.state.answer;
      if (a.locked || a.mode === 'none') return;
      a.check = null;
      if (a.mode === 'points') {
        const idx = a.points.findIndex((p) => Math.abs(p - val) < 1e-6);
        if (a.multi) {
          if (idx >= 0) a.points.splice(idx, 1);
          else a.points.push(val);
        } else {
          a.points = idx >= 0 ? [] : [val];
        }
        a.points.sort((x, y) => x - y);
        this.cue('tick');
        this.renderStatic();
        this.emitAnswer();
        return;
      }
      if (a.mode === 'interval') {
        if (!a.interval) {
          a.interval = { dir: 'right', a: val, b: null, aOpen: true, bOpen: true };
        } else if (a.interval.dir === 'segment') {
          if (a.interval.a === null) {
            a.interval.a = val;
          } else if (a.interval.b === null && Math.abs(a.interval.a - val) > 1e-6) {
            if (val < a.interval.a) {
              a.interval.b = a.interval.a;
              a.interval.bOpen = a.interval.aOpen;
              a.interval.a = val;
              a.interval.aOpen = true;
            } else {
              a.interval.b = val;
            }
          } else if (Math.abs(a.interval.a - val) < 1e-6) {
            a.interval.aOpen = !a.interval.aOpen;
          } else if (a.interval.b !== null && Math.abs(a.interval.b - val) < 1e-6) {
            a.interval.bOpen = !a.interval.bOpen;
          } else {
            // Re-anchor nearest endpoint
            if (a.interval.b === null) {
              a.interval.a = val;
            } else if (Math.abs(val - a.interval.a) <= Math.abs(val - a.interval.b)) {
              a.interval.a = val;
            } else {
              a.interval.b = val;
            }
            if (a.interval.b !== null && a.interval.a > a.interval.b) {
              [a.interval.a, a.interval.b] = [a.interval.b, a.interval.a];
              [a.interval.aOpen, a.interval.bOpen] = [a.interval.bOpen, a.interval.aOpen];
            }
          }
        } else {
          // Ray mode ('left' or 'right')
          if (a.interval.a !== null && Math.abs(a.interval.a - val) < 1e-6) {
            a.interval.aOpen = !a.interval.aOpen;
          } else {
            a.interval.a = val;
          }
        }
        this.cue('tick');
        this.renderStatic();
        this.emitAnswer();
      }
    }

    toggleEndpointOpen(which) {
      const a = this.state.answer;
      if (a.locked || a.mode !== 'interval' || !a.interval) return;
      a.check = null;
      if (which === 'b') a.interval.bOpen = !a.interval.bOpen;
      else a.interval.aOpen = !a.interval.aOpen;
      this.cue('tick');
      this.renderStatic();
      this.emitAnswer();
    }

    setIntervalDir(dir) {
      const a = this.state.answer;
      if (a.locked || a.mode !== 'interval') return;
      a.check = null;
      if (!a.interval) {
        a.interval = { dir, a: null, b: null, aOpen: true, bOpen: true };
      } else {
        a.interval.dir = dir;
        if (dir !== 'segment') a.interval.b = null;
      }
      this.cue('tick');
      this.renderStatic();
      this.emitAnswer();
    }

    handleKey(ev) {
      const a = this.state.answer;
      if (a.locked || a.mode === 'none') return;
      if (ev.target && ev.target.closest('.lg-nl-btn')) return;
      const cands = this.answerCandidates();
      if (cands.length === 0) return;
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        this.focusIndex = (this.focusIndex + 1) % cands.length;
        this.focusTickNode(cands[this.focusIndex]);
      } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        this.focusIndex = (this.focusIndex - 1 + cands.length) % cands.length;
        this.focusTickNode(cands[this.focusIndex]);
      } else if (ev.key === 'Enter' || ev.key === ' ') {
        const active = document.activeElement;
        if (active && active.classList.contains('lg-nl-hit-group')) {
          ev.preventDefault();
          const v = Number(active.getAttribute('data-cand'));
          if (Number.isFinite(v)) this.tapCandidateTick(v);
        }
      }
    }

    focusTickNode(val) {
      const el = this.svg.querySelector(`.lg-nl-hit-group[data-cand="${canonNum(val)}"]`);
      if (el) el.focus();
    }

    /* ---------------- Animation Engine ---------------- */

    runRaf(duration, onFrame, onDone) {
      const dur = Math.max(120, duration);
      return new Promise((resolve) => {
        this.animResolve = resolve;
        this.pendingCommit = onDone;
        const start = performance.now();
        const step = (now) => {
          if (this.animResolve !== resolve) return;
          const raw = clamp01((now - start) / dur);
          onFrame(raw);
          if (raw < 1) {
            this.raf = requestAnimationFrame(step);
            return;
          }
          this.raf = 0;
          this.pendingCommit = null;
          onDone();
          this.animResolve = null;
          resolve();
        };
        this.raf = requestAnimationFrame(step);
      });
    }

    /* ---------------- Rendering ---------------- */

    renderStatic() {
      const s = this.state;
      this.root.classList.toggle('is-spotlight', s.spotlight);

      // Header — completely hidden when both title and badge are empty
      this.titleEl.replaceChildren();
      if (s.title) writeMath(this.titleEl, s.title);
      this.titleEl.hidden = !s.title;
      this.badgeEl.textContent = s.badge;
      this.badgeEl.hidden = !s.badge;
      this.headEl.hidden = !s.title && !s.badge;

      // Telemetry panel
      this.renderTelemetry();

      // Main SVG
      this.renderSvg();

      // Answer controls
      this.renderControls();

      // Caption
      this.captionEl.replaceChildren();
      if (s.caption) {
        writeMath(this.captionEl, s.caption);
        this.captionEl.hidden = false;
      } else {
        this.captionEl.hidden = true;
      }

      if (this.view !== null) {
        this.root.classList.toggle('is-tight', this.view.height <= 240);
        TeachPaper.fitScale(this.root, '--lg-nl-k', this.view, MIN_K);
      } else {
        this.root.classList.remove('is-tight');
      }
    }

    defaultBadge() {
      const s = this.state;
      if (s.answer.mode === 'points') return s.answer.multi ? '多解标点' : '数轴标点';
      if (s.answer.mode === 'interval') return '数轴画区间';
      if (s.mode === 'slide') return '距离和滑动';
      if (s.mode === 'zones') return '零点分段';
      if (s.mode === 'interval') return '区间验证';
      if (s.mode === 'motion') return '动点推演';
      if (s.mode === 'fold') return '数轴对折';
      if (s.mode === 'roll') return '滚动周期';
      return '数轴';
    }

    renderTelemetry() {
      const s = this.state;
      this.telemetryEl.replaceChildren();

      if (s.mode === 'slide' && s.slide && s.slide.showMeter) {
        this.telemetryEl.hidden = false;
        this.renderSlideTelemetry(s.slide);
        return;
      }
      if (s.mode === 'interval' && s.interval && s.interval.boundary) {
        this.telemetryEl.hidden = false;
        this.renderBoundaryTelemetry(s.interval.boundary);
        return;
      }
      if (s.mode === 'motion' && s.motion) {
        this.telemetryEl.hidden = false;
        this.renderMotionTelemetry(s.motion);
        return;
      }
      if (s.mode === 'fold' && s.fold) {
        this.telemetryEl.hidden = false;
        const info = element('div', 'lg-nl-meter-row');
        info.append(
          element('span', 'lg-nl-chip tone-amber', `折痕中心 c = ${fmtNum(s.fold.center)}`),
          element('span', 'lg-nl-chip tone-teal', '对称两点到折痕距离相等'),
        );
        this.telemetryEl.append(info);
        return;
      }
      if (s.mode === 'roll' && s.roll) {
        this.telemetryEl.hidden = false;
        this.renderRollTelemetry(s.roll);
        return;
      }
      this.telemetryEl.hidden = true;
    }

    renderSlideTelemetry(sl) {
      const info = element('div', 'lg-nl-meter-info');
      const row1 = element('div', 'lg-nl-meter-row');
      const curDists = sl.targets.map((tg) => Math.abs(sl.x - tg.at));
      const sum = curDists.reduce((a, b) => a + b, 0);
      const minInfo = this.slideMinInfo(sl.targets);
      const atMin = Math.abs(sum - minInfo.minSum) < 0.06;

      if (sl.expr) {
        const exprEl = element('span', 'lg-nl-meter-expr');
        writeMath(exprEl, sl.expr);
        row1.append(exprEl);
      }
      const sumPill = element(
        'span',
        atMin ? 'lg-nl-meter-sum is-min' : 'lg-nl-meter-sum',
        `= ${fmtNum(sum, 2)}`,
      );
      row1.append(sumPill);

      if (atMin && !sl.hideMinBadge) {
        const minText = minInfo.isFlat
          ? `平底谷锁定最小值 ${fmtNum(minInfo.minSum, 2)}`
          : `V谷最低点 ${fmtNum(minInfo.minSum, 2)}`;
        row1.append(element('span', 'lg-nl-chip tone-good', minText));
      }

      const row2 = element('div', 'lg-nl-meter-sub');
      row2.append(element('span', 'lg-nl-chip tone-blue', `x = ${fmtNum(sl.x, 2)}`));
      sl.targets.forEach((tg, idx) => {
        const d = curDists[idx];
        row2.append(element('span', `lg-nl-chip tone-${tg.tone}`, `d${idx + 1} = ${fmtNum(d, 2)}`));
      });
      info.append(row1, row2);

      if (sl.hidePlot) {
        this.telemetryEl.append(info);
        return;
      }

      // Mini V-curve / flat-bottom trapezoid SVG plot
      const plotW = 210;
      const plotH = 64;
      const pL = 14;
      const pR = 14;
      const pT = 10;
      const pB = 12;
      const plotSvg = shape('svg', {
        class: 'lg-nl-mini-plot',
        viewBox: `0 0 ${plotW} ${plotH}`,
        'aria-hidden': 'true',
      });
      const { min, max } = this.state;
      const xs = [min, ...sl.targets.map((t) => t.at).filter((a) => a > min && a < max), max].sort(
        (a, b) => a - b,
      );
      const evalS = (xv) => sl.targets.reduce((acc, tg) => acc + Math.abs(xv - tg.at), 0);
      const ys = xs.map(evalS);
      const yMin = Math.min(...ys);
      const yMax = Math.max(yMin + 1, ...ys);
      const pxOf = (xv) => {
        const clamped = Math.max(min, Math.min(max, xv));
        return pL + ((clamped - min) / Math.max(1e-6, max - min)) * (plotW - pL - pR);
      };
      const pyOf = (yv) => plotH - pB - ((yv - yMin) / Math.max(1e-6, yMax - yMin)) * (plotH - pT - pB);

      // Subtle baseline grid
      plotSvg.append(
        shape('line', {
          x1: pL,
          y1: plotH - pB,
          x2: plotW - pR,
          y2: plotH - pB,
          stroke: 'color-mix(in srgb, var(--th-edge) 50%, transparent)',
          'stroke-width': '1',
        }),
      );

      // Highlight flat valley or V-bottom
      if (minInfo.isFlat) {
        const vx1 = pxOf(minInfo.low);
        const vx2 = pxOf(minInfo.high);
        const vy = pyOf(minInfo.minSum);
        plotSvg.append(
          shape('rect', {
            x: vx1.toFixed(1),
            y: (vy - 4).toFixed(1),
            width: Math.max(2, vx2 - vx1).toFixed(1),
            height: '8',
            rx: '4',
            fill: 'color-mix(in srgb, var(--th-glass-right) 26%, transparent)',
          }),
        );
      }

      // Curve polyline
      const ptsStr = xs.map((xv, i) => `${pxOf(xv).toFixed(1)},${pyOf(ys[i]).toFixed(1)}`).join(' ');
      plotSvg.append(
        shape('polyline', {
          points: ptsStr,
          fill: 'none',
          stroke: 'var(--th-accent)',
          'stroke-width': '2.2',
          'stroke-linejoin': 'round',
          'stroke-linecap': 'round',
        }),
      );

      // Highlight minimum segment/vertex in bright green
      if (minInfo.isFlat) {
        plotSvg.append(
          shape('line', {
            x1: pxOf(minInfo.low).toFixed(1),
            y1: pyOf(minInfo.minSum).toFixed(1),
            x2: pxOf(minInfo.high).toFixed(1),
            y2: pyOf(minInfo.minSum).toFixed(1),
            stroke: 'var(--th-glass-right)',
            'stroke-width': '3.4',
            'stroke-linecap': 'round',
          }),
        );
      } else {
        plotSvg.append(
          shape('circle', {
            cx: pxOf(minInfo.low).toFixed(1),
            cy: pyOf(minInfo.minSum).toFixed(1),
            r: '3.6',
            fill: 'var(--th-glass-right)',
          }),
        );
      }

      // Live drop guide + glowing trace dot
      const dotX = pxOf(sl.x);
      const dotY = pyOf(sum);
      plotSvg.append(
        shape('line', {
          x1: dotX.toFixed(1),
          y1: dotY.toFixed(1),
          x2: dotX.toFixed(1),
          y2: (plotH - pB).toFixed(1),
          stroke: atMin ? 'var(--th-glass-right)' : 'var(--th-accent)',
          'stroke-width': '1.2',
          'stroke-dasharray': '2.5 2.5',
        }),
        shape('circle', {
          cx: dotX.toFixed(1),
          cy: dotY.toFixed(1),
          r: '7',
          fill: atMin
            ? 'color-mix(in srgb, var(--th-glass-right) 24%, transparent)'
            : 'color-mix(in srgb, var(--th-accent) 22%, transparent)',
        }),
        shape('circle', {
          cx: dotX.toFixed(1),
          cy: dotY.toFixed(1),
          r: '4',
          fill: atMin ? 'var(--th-glass-right)' : 'var(--th-accent)',
          stroke: 'var(--th-sheet-a)',
          'stroke-width': '1.6',
        }),
      );

      this.telemetryEl.append(info, plotSvg);
    }

    renderBoundaryTelemetry(b) {
      const ints = this.activeBoundaryIntegers(b);
      const row = element('div', 'lg-nl-meter-row');
      row.append(
        element('span', `lg-nl-chip tone-${b.tone}`, `${b.label} = ${fmtNum(b.currentAt, 2)}`),
        element('span', 'lg-nl-chip tone-blue', b.currentOpen ? '○ 空心 (不含端点)' : '● 实心 (包含端点)'),
        element(
          'span',
          'lg-nl-chip tone-good',
          `整数解 ${ints.length} 个${ints.length > 0 ? `：{${ints.join(', ')}}` : ''}`,
        ),
      );
      this.telemetryEl.append(row);
    }

    renderMotionTelemetry(mo) {
      const row = element('div', 'lg-nl-meter-row');
      row.append(element('span', 'lg-nl-chip tone-blue', `t = ${fmtNum(mo.t, 2)} s`));
      if (mo.liveDist) {
        const p1 = this.motionPosAt(mo.liveDist.from, mo.t, mo);
        const p2 = this.motionPosAt(mo.liveDist.to, mo.t, mo);
        if (p1 !== null && p2 !== null) {
          const dist = Math.abs(p2 - p1);
          const lbl = mo.liveDist.label || `${mo.liveDist.from}${mo.liveDist.to}`;
          row.append(element('span', 'lg-nl-chip tone-teal', `${lbl} = ${fmtNum(dist, 2)}`));
        }
      }
      if (mo.freezes.length > 0) {
        const capCount = mo.freezes.filter((f) => f.captured).length;
        row.append(
          element(
            'span',
            capCount === mo.freezes.length ? 'lg-nl-chip tone-good' : 'lg-nl-chip tone-amber',
            `已定格 ${capCount} / ${mo.freezes.length} 解`,
          ),
        );
      }
      this.telemetryEl.append(row);
    }

    renderRollTelemetry(ro) {
      const row = element('div', 'lg-nl-meter-row');
      const doneSteps = Math.floor(ro.stepPos + 0.02);
      const contactVert = ro.vertices[(doneSteps + 1) % ro.sides];
      const landedTick = ro.startAt + (doneSteps + 1) * ro.stepLen;
      row.append(element('span', 'lg-nl-chip tone-blue', `已滚动 ${doneSteps} / ${ro.steps} 步`));
      if (ro.showPeriod !== false) {
        row.append(element('span', 'lg-nl-chip tone-amber', `周期 T = ${ro.sides}`));
      }
      row.append(element('span', 'lg-nl-chip tone-teal', `刻度 ${fmtNum(landedTick)} 对应顶点 ${contactVert}`));
      this.telemetryEl.append(row);
    }

    /* ---------------- Main SVG Renderer ---------------- */

    renderSvg() {
      const s = this.state;
      const m = this.layoutMetrics();
      this.svg.setAttribute('viewBox', `0 0 ${VB_W} ${m.vbH}`);
      this.svg.replaceChildren();

      // 1. Defs (arrowheads + clipPaths)
      const defs = arrowDefs(
        [
          [`${this.uid}-arr-axis`, 'var(--th-staff)'],
          [`${this.uid}-arr-blue`, TONES.blue.stroke],
          [`${this.uid}-arr-teal`, TONES.teal.stroke],
          [`${this.uid}-arr-amber`, TONES.amber.stroke],
          [`${this.uid}-arr-good`, TONES.good.stroke],
          [`${this.uid}-arr-wrong`, TONES.wrong.stroke],
          [`${this.uid}-arr-purple`, TONES.purple.stroke],
        ],
        { width: 7, height: 7, refX: 7.5, refY: 5 },
      );
      this.svg.append(defs);

      // 2. Zones layer
      if (s.mode === 'zones' && s.zones) {
        this.renderZonesLayer(defs, m);
      }

      // 3. Motion freeze ghost lanes (above axis)
      if (s.mode === 'motion' && s.motion) {
        this.renderMotionFreezeLanes(m);
      }

      // 4. Base axis + ticks + labels + strike marks
      this.renderBaseAxis(m);

      // 4b. Static glowing distance markers (e.g. |a|, |b| to 0 on symbolic axes)
      if (Array.isArray(s.distances) && s.distances.length > 0) {
        this.renderDistancesLayer(m);
      }

      // 5. Mode-specific main layers
      if (s.mode === 'interval' && s.interval) {
        this.renderIntervalLayer(defs, m);
      } else if (s.mode === 'slide' && s.slide) {
        this.renderSlideLayer(m);
      } else if (s.mode === 'motion' && s.motion) {
        this.renderMotionLiveLayer(m);
      } else if (s.mode === 'fold' && s.fold) {
        this.renderFoldLayer(m);
      } else if (s.mode === 'roll' && s.roll) {
        this.renderRollLayer(m);
      }

      // 6. Point highlight / spotlight / custom point labels
      this.renderPointFxLayer(m);

      // 7. Interactive answer layer
      if (s.answer.mode !== 'none' || s.answer.reveal) {
        this.renderAnswerLayer(m);
      }
    }

    renderBaseAxis(m) {
      const s = this.state;
      const g = shape('g', { class: 'lg-nl-axis-layer' });
      const y = m.axisY;
      const xStart = PAD_L - (s.arrows === 'both' ? 16 : 10);
      const xEnd = VB_W - PAD_R + 22;

      const lineAttrs = {
        class: 'lg-nl-axis-line',
        x1: xStart.toFixed(1),
        y1: y.toFixed(1),
        x2: xEnd.toFixed(1),
        y2: y.toFixed(1),
      };
      if (s.arrows === 'right' || s.arrows === 'both') {
        lineAttrs['marker-end'] = `url(#${this.uid}-arr-axis)`;
      }
      if (s.arrows === 'both') {
        lineAttrs['marker-start'] = `url(#${this.uid}-arr-axis)`;
      }
      g.append(shape('line', lineAttrs));

      // Ticks with automatic zero-overlap label thinning
      const ticks = this.resolveTicks();
      let lastLblX = -999;
      for (const tk of ticks) {
        const x = this.mapX(tk.at);
        if (x < PAD_L - 8 || x > VB_W - PAD_R + 8) continue;
        const idStr = keyOfAt(tk.at);
        const isLit = s.highlighted.includes(idStr) || s.highlighted.includes(tk.label);
        const isStruck = s.struck.includes(idStr) || s.struck.includes(tk.label);
        const isOrigin = Math.abs(tk.at) < 1e-6 && !tk.symbolic;

        const tg = shape('g', {
          class: `lg-nl-dimmable${isLit ? ' is-lit' : ''}${s.answer.mode === 'none' ? ' lg-nl-tick-hit' : ''}`,
          'data-nl-id': idStr,
        });
        const tickH = isOrigin ? 8.5 : tk.major ? 6.5 : 4;
        const tkTone = tk.tone ? toneStyle(tk.tone) : null;
        if (s.answer.mode === 'none') {
          tg.append(
            shape('circle', {
              class: 'lg-nl-hit-area',
              cx: x.toFixed(1),
              cy: (y + 6).toFixed(1),
              r: '18',
            }),
            shape('circle', {
              class: 'lg-nl-tick-hover',
              cx: x.toFixed(1),
              cy: y.toFixed(1),
              r: '11',
              fill: tkTone ? tkTone.stroke : 'var(--th-accent)',
              opacity: '0',
            }),
          );
          tg.addEventListener('click', () => {
            if (this.env.mode !== 'practice') this.cue('tick');
            this.emit({ name: 'axis.tap', at: tk.at, label: tk.label });
          });
        }
        const tickLineAttrs = {
          class: isOrigin ? 'lg-nl-tick-origin' : tk.major ? 'lg-nl-tick' : 'lg-nl-tick-minor',
          x1: x.toFixed(1),
          y1: (y - tickH).toFixed(1),
          x2: x.toFixed(1),
          y2: (y + tickH).toFixed(1),
        };
        if (tkTone) tickLineAttrs.stroke = tkTone.stroke;
        tg.append(shape('line', tickLineAttrs));

        if (tk.symbolic && tkTone) {
          tg.append(
            shape('circle', {
              cx: x.toFixed(1),
              cy: y.toFixed(1),
              r: '5.2',
              fill: tkTone.stroke,
              stroke: 'var(--th-sheet-a)',
              'stroke-width': '1.8',
            }),
          );
        } else if (isOrigin && s.onlyCustomTicks) {
          tg.append(
            shape('circle', {
              cx: x.toFixed(1),
              cy: y.toFixed(1),
              r: '4.5',
              fill: 'var(--th-ink-strong)',
              stroke: 'var(--th-sheet-a)',
              'stroke-width': '1.6',
            }),
          );
        }

        const minGap = tk.symbolic ? 16 : 26;
        if (x - lastLblX >= minGap || isOrigin || tk.symbolic || isLit) {
          lastLblX = x;
          const lblAttrs = {
            class: `lg-nl-tick-lbl${tk.symbolic ? ' is-sym' : ''}${isStruck ? ' is-struck' : ''}`,
            x: x.toFixed(1),
            y: (y + 23).toFixed(1),
          };
          if (tkTone && !isStruck) lblAttrs.fill = tkTone.ink;
          const lbl = shape('text', lblAttrs);
          lbl.textContent = tk.label;
          tg.append(lbl);
        }

        if (isStruck) {
          const sx = x;
          const sy = y;
          tg.append(
            shape('path', {
              d: `M ${(sx - 7).toFixed(1)} ${(sy - 7).toFixed(1)} L ${(sx + 7).toFixed(1)} ${(sy + 7).toFixed(1)} M ${(sx + 7).toFixed(1)} ${(sy - 7).toFixed(1)} L ${(sx - 7).toFixed(1)} ${(sy + 7).toFixed(1)}`,
              stroke: 'var(--th-wrong)',
              'stroke-width': '2.6',
              'stroke-linecap': 'round',
            }),
          );
        }
        g.append(tg);
      }

      this.svg.append(g);
    }

    renderDistancesLayer(m) {
      const dists = this.state.distances;
      const g = shape('g', { class: 'lg-nl-distances-layer' });
      const y = m.axisY;

      // Assign non-overlapping horizontal tiers so adjacent segments share a level while overlapping ones stack cleanly
      const tierSpans = [];
      const placed = dists.map((d) => {
        const x1 = this.mapX(d.from);
        const x2 = this.mapX(d.to);
        const loX = Math.min(x1, x2);
        const hiX = Math.max(x1, x2);
        let tier = 0;
        while (tier < tierSpans.length) {
          const overlaps = tierSpans[tier].some(([a, b]) => loX < b + 12 && hiX > a - 12);
          if (!overlaps) break;
          tier += 1;
        }
        if (!tierSpans[tier]) tierSpans[tier] = [];
        tierSpans[tier].push([loX, hiX]);
        return { d, loX, hiX, tier };
      });

      placed.forEach(({ d, loX, hiX, tier }) => {
        const span = hiX - loX;
        if (span < 4) return;
        const t = toneStyle(d.tone);
        const midX = (loX + hiX) / 2;
        const barY = y - 34 - tier * 34;

        // Vertical drop-ticks straight down to axis endpoints + crisp horizontal dimension bar (├──────┤)
        g.append(
          shape('line', {
            x1: loX.toFixed(1),
            y1: (barY + 6).toFixed(1),
            x2: loX.toFixed(1),
            y2: (y - 5).toFixed(1),
            stroke: t.strong,
            'stroke-width': '1.4',
            'stroke-dasharray': '3 3',
          }),
          shape('line', {
            x1: hiX.toFixed(1),
            y1: (barY + 6).toFixed(1),
            x2: hiX.toFixed(1),
            y2: (y - 5).toFixed(1),
            stroke: t.strong,
            'stroke-width': '1.4',
            'stroke-dasharray': '3 3',
          }),
          shape('line', {
            x1: loX.toFixed(1),
            y1: barY.toFixed(1),
            x2: hiX.toFixed(1),
            y2: barY.toFixed(1),
            stroke: t.stroke,
            'stroke-width': '8',
            'stroke-linecap': 'round',
            opacity: '0.18',
          }),
          shape('line', {
            x1: loX.toFixed(1),
            y1: barY.toFixed(1),
            x2: hiX.toFixed(1),
            y2: barY.toFixed(1),
            stroke: t.stroke,
            'stroke-width': '2.8',
            'stroke-linecap': 'round',
          }),
          shape('line', {
            x1: loX.toFixed(1),
            y1: (barY - 6).toFixed(1),
            x2: loX.toFixed(1),
            y2: (barY + 6).toFixed(1),
            stroke: t.stroke,
            'stroke-width': '2.6',
            'stroke-linecap': 'round',
          }),
          shape('line', {
            x1: hiX.toFixed(1),
            y1: (barY - 6).toFixed(1),
            x2: hiX.toFixed(1),
            y2: (barY + 6).toFixed(1),
            stroke: t.stroke,
            'stroke-width': '2.6',
            'stroke-linecap': 'round',
          }),
          shape('circle', {
            cx: loX.toFixed(1),
            cy: y.toFixed(1),
            r: '10',
            fill: t.fill,
          }),
          shape('circle', {
            cx: hiX.toFixed(1),
            cy: y.toFixed(1),
            r: '10',
            fill: t.fill,
          }),
          shape('circle', {
            cx: loX.toFixed(1),
            cy: y.toFixed(1),
            r: '5.2',
            fill: t.stroke,
            stroke: 'var(--th-sheet-a)',
            'stroke-width': '2',
          }),
          shape('circle', {
            cx: hiX.toFixed(1),
            cy: y.toFixed(1),
            r: '5.2',
            fill: t.stroke,
            stroke: 'var(--th-sheet-a)',
            'stroke-width': '2',
          }),
        );

        if (d.label) {
          const safeMidX = Math.max(PAD_L + 28, Math.min(VB_W - PAD_R - 28, midX));
          const { g: pill } = svgPill(safeMidX, barY - 15, d.label, {
            stroke: t.stroke,
            ink: t.ink,
            fill: 'var(--th-sheet-a)',
            fontSize: 12,
            height: 21,
            padX: 9,
          });
          g.append(pill);
        }
      });

      this.svg.append(g);
    }

    renderZonesLayer(defs, m) {
      const z = this.state.zones;
      const g = shape('g', { class: 'lg-nl-zones-layer' });
      const cutP = easeOut(clamp01(z.progress / 0.44));
      const bandP = easeOut(clamp01((z.progress - 0.3) / 0.7));
      const bandTop = 10;
      const bandH = m.axisY - bandTop - 4;
      const leftEdge = PAD_L - 12;
      const rightEdge = VB_W - PAD_R + 12;

      // Region bands with clipPath sweep
      z.regions.forEach((reg, idx) => {
        const x1 = Math.max(leftEdge, reg.from === -Infinity ? leftEdge : this.mapX(reg.from));
        const x2 = Math.min(rightEdge, reg.to === Infinity ? rightEdge : this.mapX(reg.to));
        const fullW = Math.max(0, x2 - x1);
        if (fullW < 2) return;
        const t = toneStyle(reg.tone);
        const clipId = `${this.uid}-zclip-${idx}`;
        const clip = shape('clipPath', { id: clipId });
        clip.append(
          shape('rect', {
            x: x1.toFixed(1),
            y: String(bandTop - 4),
            width: (fullW * bandP).toFixed(1),
            height: String(bandH + 16),
          }),
        );
        defs.append(clip);

        const rg = shape('g', { 'clip-path': `url(#${clipId})` });
        rg.append(
          shape('rect', {
            x: (x1 + 1.5).toFixed(1),
            y: String(bandTop),
            width: Math.max(0, fullW - 3).toFixed(1),
            height: String(bandH),
            rx: '10',
            fill: t.fill,
            stroke: t.strong,
            'stroke-width': '1.2',
          }),
        );

        const midX = (x1 + x2) / 2;
        if (reg.label) {
          const { g: pill } = svgPill(midX, bandTop + 17, reg.label, {
            stroke: t.stroke,
            ink: t.ink,
            fontSize: fullW < 95 ? 10 : 11.5,
            height: 20,
            padX: fullW < 95 ? 5 : 8,
          });
          rg.append(pill);
        }
        (reg.signs || []).forEach((sg, sIdx) => {
          const isNeg = sg.sign === '-' || sg.sign === '−';
          const sTone = isNeg ? TONES.wrong : TONES.good;
          const signTxt = `${sg.expr}: ${sg.sign}`;
          const { g: sp } = svgPill(midX, bandTop + 42 + sIdx * 23, signTxt, {
            stroke: sTone.stroke,
            ink: sTone.ink,
            fill: 'var(--th-sheet-a)',
            fontSize: fullW < 95 ? 10 : 11,
            height: 19,
            padX: 6,
          });
          rg.append(sp);
        });
        g.append(rg);
      });

      // Vertical dashed cut lines dropping smoothly
      for (const c of z.cuts) {
        const cx = this.mapX(c.at);
        const t = toneStyle(c.tone);
        const curY2 = lerp(bandTop, m.axisY + 4, cutP);
        g.append(
          shape('line', {
            x1: cx.toFixed(1),
            y1: String(bandTop - 2),
            x2: cx.toFixed(1),
            y2: curY2.toFixed(1),
            stroke: t.stroke,
            'stroke-width': '2.4',
            'stroke-dasharray': '5 4',
            'stroke-linecap': 'round',
          }),
        );
        if (cutP > 0.7) {
          g.append(
            shape('circle', {
              cx: cx.toFixed(1),
              cy: m.axisY.toFixed(1),
              r: (5.5 * easeOut((cutP - 0.7) / 0.3)).toFixed(1),
              fill: t.stroke,
              stroke: 'var(--th-sheet-a)',
              'stroke-width': '2',
            }),
          );
        }
      }

      this.svg.append(g);
    }

    renderIntervalLayer(defs, m) {
      const ivState = this.state.interval;
      const g = shape('g', { class: 'lg-nl-interval-layer' });
      const p = easeOut(ivState.progress);

      // Build unified render list (static intervals + optional animated boundary interval)
      const list = ivState.intervals.map((iv) => ({ ...iv, isBoundary: false }));
      if (ivState.boundary) {
        const b = ivState.boundary;
        const from = b.side === 'right' ? b.fixedFrom : b.currentAt;
        const to = b.side === 'right' ? b.currentAt : Infinity;
        const fromOpen = b.side === 'right' ? b.fixedFromOpen : b.currentOpen;
        const toOpen = b.side === 'right' ? b.currentOpen : true;
        list.push({
          id: 'boundary',
          from,
          to,
          fromOpen,
          toOpen,
          label: `${b.label} = ${fmtNum(b.currentAt, 2)}`,
          tone: b.tone,
          isBoundary: true,
        });
      }

      // Highlight overlap region if 2+ intervals overlap
      if (list.length >= 2) {
        let ovFrom = -Infinity;
        let ovTo = Infinity;
        for (const iv of list) {
          ovFrom = Math.max(ovFrom, iv.from);
          ovTo = Math.min(ovTo, iv.to);
        }
        if (ovTo > ovFrom) {
          const ox1 = Math.max(PAD_L - 12, this.mapX(ovFrom));
          const ox2 = Math.min(VB_W - PAD_R + 12, this.mapX(ovTo));
          if (ox2 > ox1 + 2) {
            g.append(
              shape('rect', {
                x: ox1.toFixed(1),
                y: (m.axisY - 24).toFixed(1),
                width: ((ox2 - ox1) * p).toFixed(1),
                height: '24',
                rx: '6',
                fill: 'color-mix(in srgb, var(--th-glass-right) 16%, transparent)',
              }),
            );
          }
        }
      }

      // Render each interval at its own vertical tier
      list.forEach((iv, idx) => {
        const tierY = m.axisY - 26 - idx * 28;
        this.drawIntervalBar(g, defs, iv, tierY, m.axisY, iv.isBoundary ? 1 : p, `iv-${idx}`);
      });

      // Highlight integer solutions on the axis
      const activeInts = ivState.boundary
        ? this.activeBoundaryIntegers(ivState.boundary)
        : (ivState.integers || []);
      for (const n of activeInts) {
        const ix = this.mapX(n);
        if (ix < PAD_L - 4 || ix > VB_W - PAD_R + 4) continue;
        g.append(
          shape('circle', {
            cx: ix.toFixed(1),
            cy: m.axisY.toFixed(1),
            r: '9',
            fill: 'color-mix(in srgb, var(--th-glass-right) 22%, transparent)',
          }),
          shape('circle', {
            cx: ix.toFixed(1),
            cy: m.axisY.toFixed(1),
            r: '4.6',
            fill: 'var(--th-glass-right)',
            stroke: 'var(--th-sheet-a)',
            'stroke-width': '1.6',
          }),
        );
      }

      this.svg.append(g);
    }

    drawIntervalBar(parent, defs, iv, barY, axisY, sweepP, clipSuffix, opts = {}) {
      const t = toneStyle(iv.tone);
      const tKey = toneKey(iv.tone);
      const x1 = this.clampX(iv.from);
      const x2 = this.clampX(iv.to);
      const leftBound = Math.min(x1, x2);
      const rightBound = Math.max(x1, x2);

      // Animated clip sweeping out from finite endpoint
      const clipId = `${this.uid}-ivc-${clipSuffix}`;
      const clip = shape('clipPath', { id: clipId });
      const totalW = Math.max(2, rightBound - leftBound + 34);
      let clipX = leftBound - 17;
      const curW = totalW * sweepP;
      if (iv.from === -Infinity && Number.isFinite(iv.to)) {
        clipX = rightBound + 17 - curW;
      }
      clip.append(
        shape('rect', {
          x: clipX.toFixed(1),
          y: (barY - 28).toFixed(1),
          width: curW.toFixed(1),
          height: String(axisY - barY + 42),
        }),
      );
      defs.append(clip);

      const grp = shape('g', { 'clip-path': `url(#${clipId})` });

      // Shaded vertical band from bar down to axis
      grp.append(
        shape('rect', {
          x: leftBound.toFixed(1),
          y: barY.toFixed(1),
          width: Math.max(1, rightBound - leftBound).toFixed(1),
          height: Math.max(2, axisY - barY).toFixed(1),
          fill: opts.bandFill ?? t.fill,
        }),
      );

      // Vertical drop stems at finite endpoints
      const drawStem = (vx) => {
        grp.append(
          shape('line', {
            x1: vx.toFixed(1),
            y1: (barY + 6).toFixed(1),
            x2: vx.toFixed(1),
            y2: axisY.toFixed(1),
            stroke: t.stroke,
            'stroke-width': '2',
            'stroke-dasharray': '4 3',
          }),
        );
      };
      if (Number.isFinite(iv.from)) drawStem(x1);
      if (Number.isFinite(iv.to)) drawStem(x2);

      // Main ray/segment stroke
      const lineAttrs = {
        x1: (iv.from === -Infinity ? x2 : x1).toFixed(1),
        y1: barY.toFixed(1),
        x2: (iv.from === -Infinity ? x1 : x2).toFixed(1),
        y2: barY.toFixed(1),
        stroke: t.stroke,
        'stroke-width': opts.strokeWidth ?? '4.2',
        'stroke-linecap': 'round',
      };
      if (iv.from === -Infinity || iv.to === Infinity) {
        lineAttrs['marker-end'] = `url(#${this.uid}-arr-${tKey})`;
      }
      grp.append(shape('line', lineAttrs));

      // Floating label pill
      if (iv.label) {
        const lx =
          Number.isFinite(iv.from) && Number.isFinite(iv.to)
            ? (x1 + x2) / 2
            : Number.isFinite(iv.from)
              ? Math.min(VB_W - PAD_R - 36, x1 + 44)
              : Math.max(PAD_L + 36, x2 - 44);
        const { g: pill } = svgPill(lx, barY - 15, iv.label, {
          stroke: t.stroke,
          ink: t.ink,
          fontSize: 11,
          height: 19,
          padX: 7,
        });
        grp.append(pill);
      }

      parent.append(grp);

      // Endpoint circles drawn OUTSIDE clip so open/closed ring is crisp immediately
      const drawEndpoint = (vx, isOpen) => {
        if (iv.isBoundary) {
          parent.append(
            shape('circle', {
              class: 'lg-nl-pulse-ring',
              cx: vx.toFixed(1),
              cy: barY.toFixed(1),
              r: '11',
              fill: 'none',
              stroke: t.stroke,
            }),
          );
        }
        parent.append(
          shape('circle', {
            cx: vx.toFixed(1),
            cy: barY.toFixed(1),
            r: '6.8',
            fill: isOpen ? 'var(--th-paper-a)' : t.stroke,
            stroke: isOpen ? t.stroke : 'var(--th-paper-a)',
            'stroke-width': isOpen ? '3' : '2',
          }),
        );
      };
      if (Number.isFinite(iv.from)) drawEndpoint(x1, iv.fromOpen);
      if (Number.isFinite(iv.to)) drawEndpoint(x2, iv.toOpen);
    }

    renderSlideLayer(m) {
      const sl = this.state.slide;
      const g = shape('g', { class: 'lg-nl-slide-layer' });
      const y = m.axisY;
      const px = this.mapX(sl.x);
      const minInfo = this.slideMinInfo(sl.targets);
      const curSum = sl.targets.reduce((acc, tg) => acc + Math.abs(sl.x - tg.at), 0);
      const atMin = Math.abs(curSum - minInfo.minSum) < 0.06;

      // Highlight flat minimum segment directly on axis when targets are even
      if (minInfo.isFlat) {
        const vx1 = this.mapX(minInfo.low);
        const vx2 = this.mapX(minInfo.high);
        g.append(
          shape('line', {
            x1: vx1.toFixed(1),
            y1: y.toFixed(1),
            x2: vx2.toFixed(1),
            y2: y.toFixed(1),
            stroke: 'color-mix(in srgb, var(--th-glass-right) 44%, transparent)',
            'stroke-width': '10',
            'stroke-linecap': 'round',
          }),
        );
      }

      // Straight horizontal dimension brackets (├──────┤) connecting P(x) to every target anchor
      sl.targets.forEach((tg, idx) => {
        const ax = this.mapX(tg.at);
        const t = toneStyle(tg.tone);
        const dist = Math.abs(sl.x - tg.at);
        const barY = y - 28 - idx * 34;
        const midX = (px + ax) / 2;

        // Clean vertical drop-ticks straight down to both endpoints on the axis
        g.append(
          shape('line', {
            x1: ax.toFixed(1),
            y1: (barY + 5.5).toFixed(1),
            x2: ax.toFixed(1),
            y2: (y - 5).toFixed(1),
            stroke: t.strong,
            'stroke-width': '1.4',
            'stroke-dasharray': '3 3',
          }),
          shape('line', {
            x1: px.toFixed(1),
            y1: (barY + 5.5).toFixed(1),
            x2: px.toFixed(1),
            y2: (y - 6).toFixed(1),
            stroke: t.strong,
            'stroke-width': '1.4',
            'stroke-dasharray': '3 3',
          }),
        );

        if (Math.abs(px - ax) >= 3) {
          g.append(
            shape('line', {
              x1: ax.toFixed(1),
              y1: barY.toFixed(1),
              x2: px.toFixed(1),
              y2: barY.toFixed(1),
              stroke: t.stroke,
              'stroke-width': '7',
              'stroke-linecap': 'round',
              opacity: '0.16',
            }),
            shape('line', {
              x1: ax.toFixed(1),
              y1: barY.toFixed(1),
              x2: px.toFixed(1),
              y2: barY.toFixed(1),
              stroke: t.stroke,
              'stroke-width': '2.8',
              'stroke-linecap': 'round',
            }),
            shape('line', {
              x1: ax.toFixed(1),
              y1: (barY - 5.5).toFixed(1),
              x2: ax.toFixed(1),
              y2: (barY + 5.5).toFixed(1),
              stroke: t.stroke,
              'stroke-width': '2.4',
              'stroke-linecap': 'round',
            }),
            shape('line', {
              x1: px.toFixed(1),
              y1: (barY - 5.5).toFixed(1),
              x2: px.toFixed(1),
              y2: (barY + 5.5).toFixed(1),
              stroke: t.stroke,
              'stroke-width': '2.4',
              'stroke-linecap': 'round',
            }),
          );
        } else {
          g.append(
            shape('circle', {
              cx: ax.toFixed(1),
              cy: barY.toFixed(1),
              r: '4',
              fill: t.stroke,
            }),
          );
        }

        // Distance pill perched cleanly above the straight measuring bar
        const signStr = tg.at === 0 ? '|x|' : tg.at > 0 ? `|x-${fmtNum(tg.at)}|` : `|x+${fmtNum(-tg.at)}|`;
        const lbl = `${signStr}=${fmtNum(dist, 2)}`;
        const safeMidX = Math.max(PAD_L + 36, Math.min(VB_W - PAD_R - 36, midX));
        const { g: pill } = svgPill(safeMidX, barY - 14, lbl, {
          stroke: t.stroke,
          ink: t.ink,
          fontSize: 10.5,
          height: 19,
          padX: 6,
        });
        g.append(pill);

        // Anchor pin on axis
        g.append(
          shape('circle', {
            cx: ax.toFixed(1),
            cy: y.toFixed(1),
            r: '5.5',
            fill: t.stroke,
            stroke: 'var(--th-sheet-a)',
            'stroke-width': '2',
          }),
        );
      });

      // Glowing probe P(x)
      const pColor = atMin ? 'var(--th-glass-right)' : 'var(--th-accent)';
      g.append(
        shape('circle', {
          cx: px.toFixed(1),
          cy: y.toFixed(1),
          r: '13',
          fill: atMin
            ? 'color-mix(in srgb, var(--th-glass-right) 22%, transparent)'
            : 'color-mix(in srgb, var(--th-accent) 20%, transparent)',
        }),
        shape('circle', {
          cx: px.toFixed(1),
          cy: y.toFixed(1),
          r: '7',
          fill: pColor,
          stroke: 'var(--th-sheet-a)',
          'stroke-width': '2.2',
        }),
      );
      const { g: pBadge } = svgPill(
        Math.max(PAD_L + 28, Math.min(VB_W - PAD_R - 28, px)),
        y + 46,
        `P(${fmtNum(sl.x, 2)})`,
        {
          stroke: pColor,
          ink: 'var(--th-light)',
          fill: pColor,
          fontSize: 11.5,
          height: 21,
          padX: 8,
        },
      );
      g.append(pBadge);

      this.svg.append(g);
    }

    renderMotionFreezeLanes(m) {
      const mo = this.state.motion;
      const g = shape('g', { class: 'lg-nl-freeze-layer' });

      mo.freezes.forEach((f, idx) => {
        const laneTop = m.freezeStartY + idx * (m.freezeRowH + 8);
        const lineY = laneTop + m.freezeRowH - 16;
        const t = toneStyle(f.tone);
        const strip = shape('rect', {
          x: String(PAD_L - 16),
          y: String(laneTop),
          width: String(VB_W - PAD_L - PAD_R + 36),
          height: String(m.freezeRowH),
          rx: '11',
          fill: f.captured ? t.fill : 'color-mix(in srgb, var(--th-paper-back) 24%, transparent)',
          stroke: f.captured ? t.strong : 'color-mix(in srgb, var(--th-edge) 35%, transparent)',
          'stroke-width': '1.2',
          'stroke-dasharray': f.captured ? 'none' : '4 4',
        });
        g.append(strip);

        if (!f.captured) {
          const waitTxt = shape('text', {
            x: String(PAD_L - 2),
            y: String(laneTop + m.freezeRowH / 2),
            fill: 'var(--th-ink-soft)',
            'font-size': '11.5',
            'font-weight': '700',
            'dominant-baseline': 'central',
          });
          waitTxt.textContent = `待定格 · ${f.label}`;
          g.append(waitTxt);
          return;
        }

        // Freeze title badge cleanly in the upper-left header of the lane
        const badgeText = `${f.tag} · ${f.label}`;
        const bw = estTextWidth(badgeText, 6.8, 11.2) + 16;
        const badgeRight = PAD_L - 8 + bw;
        const { g: pill } = svgPill(PAD_L - 8 + bw / 2, laneTop + 13, badgeText, {
          stroke: t.stroke,
          ink: t.ink,
          fill: 'var(--th-sheet-a)',
          fontSize: 10.5,
          height: 19,
          padX: 7,
        });
        g.append(pill);

        // Faint ghost baseline in lower half of the lane
        g.append(
          shape('line', {
            x1: String(PAD_L - 8),
            y1: String(lineY),
            x2: String(VB_W - PAD_R + 10),
            y2: String(lineY),
            stroke: 'color-mix(in srgb, var(--th-staff) 26%, transparent)',
            'stroke-width': '1.4',
          }),
        );

        // Ghost movers at f.t
        for (const mv of mo.movers) {
          const x = this.clampX(mv.start + mv.speed * f.t);
          const mt = toneStyle(mv.tone);
          g.append(
            shape('line', {
              x1: x.toFixed(1),
              y1: String(lineY + 6),
              x2: x.toFixed(1),
              y2: String(m.axisY - 8),
              stroke: mt.strong,
              'stroke-width': '1.1',
              'stroke-dasharray': '3 3',
            }),
            shape('circle', {
              cx: x.toFixed(1),
              cy: String(lineY),
              r: '5',
              fill: mt.stroke,
              stroke: 'var(--th-sheet-a)',
              'stroke-width': '1.6',
            }),
          );
        }

        // Ghost moving segments (with endpoint dots + midpoint markers) at f.t
        mo.segments.forEach((sg, sIdx) => {
          const xa = this.clampX(sg.startA + sg.speed * f.t);
          const xb = this.clampX(sg.startB + sg.speed * f.t);
          const segY = mo.segments.length >= 2 ? lineY - sIdx * 12 : lineY;
          const st = toneStyle(sg.tone);
          const midColor = sIdx === 0 ? TONES.amber : TONES.purple;
          g.append(
            shape('line', {
              x1: xa.toFixed(1),
              y1: String(segY),
              x2: xb.toFixed(1),
              y2: String(segY),
              stroke: st.stroke,
              'stroke-width': '5',
              'stroke-linecap': 'round',
              opacity: '0.88',
            }),
            shape('circle', {
              cx: xa.toFixed(1),
              cy: String(segY),
              r: '3.8',
              fill: st.stroke,
              stroke: 'var(--th-sheet-a)',
              'stroke-width': '1.4',
            }),
            shape('circle', {
              cx: xb.toFixed(1),
              cy: String(segY),
              r: '3.8',
              fill: st.stroke,
              stroke: 'var(--th-sheet-a)',
              'stroke-width': '1.4',
            }),
          );
          if (sg.midpointLabel) {
            const xm = (xa + xb) / 2;
            g.append(
              shape('line', {
                x1: xm.toFixed(1),
                y1: String(segY + 5),
                x2: xm.toFixed(1),
                y2: String(m.axisY - 8),
                stroke: midColor.strong,
                'stroke-width': '1.1',
                'stroke-dasharray': '3 3',
              }),
              shape('polygon', {
                points: `${xm.toFixed(1)},${(segY - 5).toFixed(1)} ${(xm + 5).toFixed(1)},${segY.toFixed(1)} ${xm.toFixed(1)},${(segY + 5).toFixed(1)} ${(xm - 5).toFixed(1)},${segY.toFixed(1)}`,
                fill: midColor.stroke,
                stroke: 'var(--th-sheet-a)',
                'stroke-width': '1.4',
              }),
            );
            const mLbl = shape('text', {
              x: xm.toFixed(1),
              y: String(sIdx === 0 ? lineY + 11 : segY - 8),
              fill: midColor.ink,
              'font-size': '9.5',
              'font-weight': '800',
              'text-anchor': 'middle',
              'dominant-baseline': 'central',
            });
            mLbl.textContent = sg.midpointLabel;
            g.append(mLbl);
          }
        });

        // Ghost distance brace kept clear of upper-left header badge
        if (mo.liveDist) {
          const p1 = this.motionPosAt(mo.liveDist.from, f.t, mo);
          const p2 = this.motionPosAt(mo.liveDist.to, f.t, mo);
          if (p1 !== null && p2 !== null) {
            const bx1 = this.clampX(Math.min(p1, p2));
            const bx2 = this.clampX(Math.max(p1, p2));
            const dVal = Math.abs(p2 - p1);
            const topSegY = mo.segments.length >= 2 ? lineY - (mo.segments.length - 1) * 12 : lineY;
            const midB = (bx1 + bx2) / 2;
            const nearBadge = midB - 38 < badgeRight;
            g.append(
              svgBrace(bx1, bx2, nearBadge ? lineY + 8 : topSegY - 17, {
                dir: nearBadge ? 'down' : 'up',
                tip: 4,
                stroke: t.stroke,
                ink: t.ink,
                label: `${mo.liveDist.label || 'd'}=${fmtNum(dVal, 2)}`,
                labelOffset: nearBadge ? 10 : -11,
                fontSize: 10,
              }),
            );
          }
        }
      });

      this.svg.append(g);
    }

    renderMotionLiveLayer(m) {
      const mo = this.state.motion;
      const g = shape('g', { class: 'lg-nl-motion-layer' });
      const y = m.axisY;
      const multiSeg = mo.segments.length >= 2;
      const midpointPills = [];

      // Live moving segments (solid colored bars + endpoint dots + live midpoint diamonds)
      mo.segments.forEach((sg, sIdx) => {
        const a = sg.startA + sg.speed * mo.t;
        const b = sg.startB + sg.speed * mo.t;
        const xa = this.clampX(a);
        const xb = this.clampX(b);
        const segY = multiSeg ? y - 10 - sIdx * 28 : y;
        const st = toneStyle(sg.tone);
        const midColor = sIdx === 0 ? TONES.amber : TONES.purple;

        if (segY !== y) {
          g.append(
            shape('line', {
              x1: xa.toFixed(1),
              y1: (segY + 5).toFixed(1),
              x2: xa.toFixed(1),
              y2: y.toFixed(1),
              stroke: st.strong,
              'stroke-width': '1.2',
              'stroke-dasharray': '3 3',
            }),
            shape('line', {
              x1: xb.toFixed(1),
              y1: (segY + 5).toFixed(1),
              x2: xb.toFixed(1),
              y2: y.toFixed(1),
              stroke: st.strong,
              'stroke-width': '1.2',
              'stroke-dasharray': '3 3',
            }),
          );
        }

        g.append(
          shape('line', {
            x1: xa.toFixed(1),
            y1: segY.toFixed(1),
            x2: xb.toFixed(1),
            y2: segY.toFixed(1),
            stroke: st.stroke,
            'stroke-width': '12',
            'stroke-linecap': 'round',
            opacity: '0.16',
          }),
          shape('line', {
            x1: xa.toFixed(1),
            y1: segY.toFixed(1),
            x2: xb.toFixed(1),
            y2: segY.toFixed(1),
            stroke: st.stroke,
            'stroke-width': '6',
            'stroke-linecap': 'round',
          }),
          shape('circle', {
            cx: xa.toFixed(1),
            cy: segY.toFixed(1),
            r: '5.5',
            fill: st.stroke,
            stroke: 'var(--th-sheet-a)',
            'stroke-width': '2',
          }),
          shape('circle', {
            cx: xb.toFixed(1),
            cy: segY.toFixed(1),
            r: '5.5',
            fill: st.stroke,
            stroke: 'var(--th-sheet-a)',
            'stroke-width': '2',
          }),
        );

        const spread = Math.abs(xb - xa) < 58 ? (58 - Math.abs(xb - xa)) / 2 : 0;
        const leftIsA = xa <= xb;
        const laX = Math.max(PAD_L + 16, Math.min(VB_W - PAD_R - 16, xa + (leftIsA ? -spread : spread)));
        const lbX = Math.max(PAD_L + 16, Math.min(VB_W - PAD_R - 16, xb + (leftIsA ? spread : -spread)));

        const { g: la } = svgPill(laX, segY - 16, `${sg.label}(${fmtNum(a, 1)})`, {
          stroke: st.stroke,
          ink: st.ink,
          fontSize: 10,
          height: 18,
          padX: 5,
        });
        const { g: lb } = svgPill(lbX, segY - 16, `${sg.labelB}(${fmtNum(b, 1)})`, {
          stroke: st.stroke,
          ink: st.ink,
          fontSize: 10,
          height: 18,
          padX: 5,
        });
        g.append(la, lb);

        if (sg.midpointLabel) {
          const xm = (xa + xb) / 2;
          const midVal = (a + b) / 2;
          if (segY !== y) {
            g.append(
              shape('line', {
                x1: xm.toFixed(1),
                y1: (segY + 6).toFixed(1),
                x2: xm.toFixed(1),
                y2: y.toFixed(1),
                stroke: midColor.stroke,
                'stroke-width': '1.6',
                'stroke-dasharray': '3 2.5',
              }),
              shape('circle', {
                cx: xm.toFixed(1),
                cy: y.toFixed(1),
                r: '3.6',
                fill: midColor.stroke,
                stroke: 'var(--th-sheet-a)',
                'stroke-width': '1.4',
              }),
            );
          }
          g.append(
            shape('circle', {
              cx: xm.toFixed(1),
              cy: segY.toFixed(1),
              r: '10',
              fill: midColor.fill,
            }),
            shape('polygon', {
              points: `${xm.toFixed(1)},${(segY - 6.5).toFixed(1)} ${(xm + 6.5).toFixed(1)},${segY.toFixed(1)} ${xm.toFixed(1)},${(segY + 6.5).toFixed(1)} ${(xm - 6.5).toFixed(1)},${segY.toFixed(1)}`,
              fill: midColor.stroke,
              stroke: 'var(--th-sheet-a)',
              'stroke-width': '1.8',
            }),
          );
          midpointPills.push({
            x: xm,
            rawX: xm,
            label: `${sg.midpointLabel}(${fmtNum(midVal, 1)})`,
            color: midColor,
          });
        }
      });

      // Render midpoint readout pills below tick labels with automatic de-collision
      if (midpointPills.length === 2) {
        midpointPills.sort((p1, p2) => p1.x - p2.x);
        const gap = midpointPills[1].x - midpointPills[0].x;
        const minGap = 76;
        if (gap < minGap) {
          const push = (minGap - gap) / 2;
          midpointPills[0].x = Math.max(PAD_L + 24, midpointPills[0].x - push);
          midpointPills[1].x = Math.min(VB_W - PAD_R - 24, midpointPills[1].x + push);
        }
      }
      for (const mp of midpointPills) {
        const { g: lm } = svgPill(mp.x, y + 46, mp.label, {
          stroke: mp.color.stroke,
          ink: 'var(--th-light)',
          fill: mp.color.stroke,
          fontSize: 10.5,
          height: 19,
          padX: 7,
        });
        g.append(lm);
      }

      // Live moving points
      mo.movers.forEach((mv, idx) => {
        const pos = mv.start + mv.speed * mo.t;
        const x = this.clampX(pos);
        const mt = toneStyle(mv.tone);
        g.append(
          shape('circle', {
            cx: x.toFixed(1),
            cy: y.toFixed(1),
            r: '11',
            fill: mt.fill,
          }),
          shape('circle', {
            cx: x.toFixed(1),
            cy: y.toFixed(1),
            r: '6.5',
            fill: mt.stroke,
            stroke: 'var(--th-sheet-a)',
            'stroke-width': '2',
          }),
        );
        const dirSign = mv.speed >= 0 ? '→' : '←';
        const { g: pill } = svgPill(x, y - 22 - (idx % 2) * 20, `${mv.label}${dirSign} ${fmtNum(pos, 1)}`, {
          stroke: mt.stroke,
          ink: 'var(--th-light)',
          fill: mt.stroke,
          fontSize: 10.5,
          height: 19,
          padX: 6,
        });
        g.append(pill);
      });

      // Live distance brace cleanly above segment/mover pills
      if (mo.liveDist) {
        const p1 = this.motionPosAt(mo.liveDist.from, mo.t, mo);
        const p2 = this.motionPosAt(mo.liveDist.to, mo.t, mo);
        if (p1 !== null && p2 !== null) {
          const bx1 = this.clampX(Math.min(p1, p2));
          const bx2 = this.clampX(Math.max(p1, p2));
          const dVal = Math.abs(p2 - p1);
          const braceY = multiSeg ? y - 78 : y - 62;
          g.append(
            svgBrace(bx1, bx2, braceY, {
              dir: 'up',
              tip: 7,
              stroke: 'var(--th-accent)',
              ink: 'var(--th-accent-ink)',
              label: `${mo.liveDist.label || '距离'} = ${fmtNum(dVal, 2)}`,
              labelOffset: -12,
              fontSize: 11,
            }),
          );
        }
      }

      this.svg.append(g);
    }

    renderFoldLayer(m) {
      const fl = this.state.fold;
      const g = shape('g', { class: 'lg-nl-fold-layer' });
      const y = m.axisY;
      const cx = this.mapX(fl.center);
      const raw = clamp01(fl.progress);

      // 3-phase physical paper-flap fold timeline:
      //   Phase 1 (0.00 -> 0.72): fold right half around vertical crease (theta: 0 -> pi)
      //   Phase 2 (0.72 -> 0.86): hold at theta = pi with glowing coincidence ring
      //   Phase 3 (0.86 -> 1.00): gently open flap back to flat readable view (theta: pi -> 0)
      const isSettled = raw >= 0.999;
      let theta = 0;
      let foldU = 1;
      let flapActive = false;
      let coincidenceAlpha = 0;
      if (!isSettled) {
        if (raw <= 0.72) {
          foldU = easeInOut(clamp01(raw / 0.72));
          theta = foldU * Math.PI;
          flapActive = raw > 0.004;
          coincidenceAlpha = clamp01((foldU - 0.88) / 0.12);
        } else if (raw <= 0.86) {
          foldU = 1;
          theta = Math.PI;
          flapActive = true;
          coincidenceAlpha = 1;
        } else {
          const openU = easeInOut(clamp01((raw - 0.86) / 0.14));
          foldU = 1;
          theta = Math.PI * (1 - openU);
          flapActive = openU < 0.995;
          coincidenceAlpha = clamp01(1 - openU * 1.15);
        }
      }

      const creaseP = fl.creaseSettled ? 1 : easeOut(clamp01(raw / 0.18));
      const maxPairDx = Math.max(
        40,
        ...fl.pairs.map((p) => Math.max(0, this.mapX(p.right) - cx)),
      );
      const xRightEdge = Math.min(
        VB_W - PAD_R + 22,
        cx + Math.max(cx - 12, maxPairDx + 26),
      );
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Soft footprint veil over static right half while the physical flap lifts off it
      if (flapActive) {
        const veilAlpha = Math.min(0.76, Math.sin(theta / 2) * 0.76);
        g.append(
          shape('rect', {
            x: (cx + 1).toFixed(1),
            y: (y - 32).toFixed(1),
            width: Math.max(2, xRightEdge - cx + 4).toFixed(1),
            height: '66',
            fill: 'var(--th-sheet-a)',
            opacity: veilAlpha.toFixed(2),
          }),
        );
      }

      // Glowing vertical crease line + crease pill
      const creaseTop = 28;
      if (flapActive) {
        g.append(
          shape('line', {
            x1: cx.toFixed(1),
            y1: String(creaseTop),
            x2: cx.toFixed(1),
            y2: (y + 36).toFixed(1),
            stroke: 'var(--th-alert)',
            'stroke-width': '9',
            'stroke-linecap': 'round',
            opacity: (0.14 + 0.16 * sinT).toFixed(2),
          }),
        );
      }
      g.append(
        shape('line', {
          x1: cx.toFixed(1),
          y1: lerp(y, creaseTop, creaseP).toFixed(1),
          x2: cx.toFixed(1),
          y2: (y + 34).toFixed(1),
          stroke: 'var(--th-alert)',
          'stroke-width': '2.8',
          'stroke-dasharray': '6 4',
          'stroke-linecap': 'round',
        }),
        shape('circle', {
          cx: cx.toFixed(1),
          cy: y.toFixed(1),
          r: '5.5',
          fill: 'var(--th-alert)',
          stroke: 'var(--th-sheet-a)',
          'stroke-width': '2',
        }),
      );
      const { g: cPill } = svgPill(cx, 16, `折痕 ${fmtNum(fl.center)}`, {
        stroke: 'var(--th-alert)',
        ink: TONES.amber.ink,
        fontSize: 11.5,
        height: 21,
        padX: 9,
      });
      g.append(cPill);

      // 1. Semicircular rotational trajectory arcs & permanent partner pins + equal-distance braces
      const maxArcH = y - 52;
      const maxRx = Math.max(
        8,
        ...fl.pairs.map((p) => Math.abs(this.mapX(p.right) - this.mapX(p.left)) / 2),
      );
      const rxScale = Math.min(0.68, maxArcH / maxRx);
      const usedApexYs = [];
      fl.pairs.forEach((pair, idx) => {
        const xl = this.mapX(pair.left);
        const xr = this.mapX(pair.right);
        const rx = Math.max(8, (xr - xl) / 2);
        const ry = Math.max(26, Math.min(maxArcH, rx * rxScale));
        const t = toneStyle(pair.tone);
        const swingP = pair.settled ? 1 : foldU;

        // Dashed full rotational trajectory arc
        g.append(
          shape('path', {
            d: `M ${xr.toFixed(1)} ${y.toFixed(1)} A ${rx.toFixed(1)} ${ry.toFixed(1)} 0 0 0 ${xl.toFixed(1)} ${y.toFixed(1)}`,
            fill: 'none',
            stroke: t.strong,
            'stroke-width': '2',
            'stroke-dasharray': '5 4',
          }),
        );

        // Swept rotational arc (traces right -> left as the flap swings through mid-air)
        if (swingP > 0.01) {
          const arcTheta = swingP * Math.PI;
          const segs = 28;
          const pts = [];
          for (let sIdx = 0; sIdx <= segs; sIdx += 1) {
            const a = (sIdx / segs) * arcTheta;
            pts.push(`${(cx + rx * Math.cos(a)).toFixed(1)},${(y - ry * Math.sin(a)).toFixed(1)}`);
          }
          g.append(
            shape('polyline', {
              points: pts.join(' '),
              fill: 'none',
              stroke: t.stroke,
              'stroke-width': '3',
              'stroke-linecap': 'round',
            }),
          );
        }

        // Permanent left & right partner pins + cleanly staggered labels
        const lblY = idx % 2 === 0 ? y - 22 : y - 44;
        const rightHiddenByFlap = flapActive && !pair.settled && theta > 0.15;
        const partners = rightHiddenByFlap ? [[xl, pair.leftLabel]] : [[xl, pair.leftLabel], [xr, pair.rightLabel]];
        for (const [vx, lbl] of partners) {
          if (idx % 2 === 1) {
            g.append(
              shape('line', {
                x1: vx.toFixed(1),
                y1: (lblY + 10).toFixed(1),
                x2: vx.toFixed(1),
                y2: (y - 6).toFixed(1),
                stroke: t.strong,
                'stroke-width': '1.3',
              }),
            );
          }
          g.append(
            shape('circle', {
              cx: vx.toFixed(1),
              cy: y.toFixed(1),
              r: '5.5',
              fill: t.stroke,
              stroke: 'var(--th-sheet-a)',
              'stroke-width': '2',
            }),
          );
          const { g: lp } = svgPill(vx, lblY, lbl, {
            stroke: t.stroke,
            ink: t.ink,
            fontSize: 10.5,
            height: 19,
            padX: 6,
          });
          g.append(lp);
        }

        // Permanent coincidence badge perched at arc apex once flap starts opening/settled (de-collided vertically)
        if (pair.settled || raw >= 0.86) {
          let apexY = Math.max(40, y - ry);
          while (usedApexYs.some((uy) => Math.abs(uy - apexY) < 22) && apexY < y - 34) {
            apexY += 22;
          }
          usedApexYs.push(apexY);
          const { g: symBadge } = svgPill(cx, apexY, `${pair.leftLabel} ↔ ${pair.rightLabel} 重合`, {
            stroke: t.stroke,
            ink: t.ink,
            fill: 'var(--th-sheet-a)',
            fontSize: 10,
            height: 18,
            padX: 7,
          });
          g.append(symBadge);
        }

        // Equal-distance braces below axis (staggered neatly if multiple pairs)
        if (pair.settled || foldU > 0.65) {
          const dVal = Math.abs(pair.right - fl.center);
          const braceY = y + 44 + idx * 34;
          g.append(
            svgBrace(xl, cx, braceY, {
              dir: 'down',
              tip: 5.5,
              stroke: t.stroke,
              ink: t.ink,
              label: `d = ${fmtNum(dVal, 2)}`,
              labelOffset: 13,
              fontSize: 10,
            }),
            svgBrace(cx, xr, braceY, {
              dir: 'down',
              tip: 5.5,
              stroke: t.stroke,
              ink: t.ink,
              label: `d = ${fmtNum(dVal, 2)}`,
              labelOffset: 13,
              fontSize: 10,
            }),
          );
        }
      });

      // 2. Real physical 3D-perspective paper flap carrying right-side axis, ticks, numbers & points
      if (flapActive) {
        const flapTop = 26;
        const flapBot = 34;
        const proj = (x, baseY) => {
          const dx = x - cx;
          const px = cx + dx * cosT;
          const dy = -dx * sinT * 0.18;
          return {
            x: px,
            y: Math.max(24, Math.min(m.vbH - 16, baseY + dy)),
          };
        };

        const pTL = { x: cx, y: y - flapTop };
        const pTR = proj(xRightEdge, y - flapTop);
        const pBR = proj(xRightEdge, y + flapBot);
        const pBL = { x: cx, y: y + flapBot };

        // Soft projected ground shadow beneath the lifted flap
        const shadowEdgeX = cx + (xRightEdge - cx) * cosT;
        const shadowAlpha = 0.08 + 0.14 * sinT;
        g.append(
          shape('polygon', {
            points: `${cx.toFixed(1)},${(y - flapTop + 4).toFixed(1)} ${shadowEdgeX.toFixed(1)},${(y - flapTop + 4).toFixed(1)} ${shadowEdgeX.toFixed(1)},${(y + flapBot + 6).toFixed(1)} ${cx.toFixed(1)},${(y + flapBot + 6).toFixed(1)}`,
            fill: 'var(--th-shade)',
            opacity: shadowAlpha.toFixed(2),
          }),
        );

        // Translucent folding paper strip (subtle warm sheen when folded past 90deg)
        const pastHalf = theta > Math.PI / 2;
        const flapFill = pastHalf
          ? 'color-mix(in srgb, var(--th-alert) 15%, var(--th-sheet-a))'
          : 'color-mix(in srgb, var(--th-accent) 11%, var(--th-sheet-a))';
        const flapStroke = pastHalf
          ? 'color-mix(in srgb, var(--th-alert) 68%, transparent)'
          : 'color-mix(in srgb, var(--th-accent) 55%, transparent)';
        g.append(
          shape('polygon', {
            points: `${pTL.x.toFixed(1)},${pTL.y.toFixed(1)} ${pTR.x.toFixed(1)},${pTR.y.toFixed(1)} ${pBR.x.toFixed(1)},${pBR.y.toFixed(1)} ${pBL.x.toFixed(1)},${pBL.y.toFixed(1)}`,
            fill: flapFill,
            stroke: flapStroke,
            'stroke-width': '1.8',
            'stroke-linejoin': 'round',
            opacity: '0.88',
          }),
        );

        // Projected right-side axis segment on the paper flap
        const aStart = { x: cx, y };
        const aEnd = proj(xRightEdge, y);
        g.append(
          shape('line', {
            x1: aStart.x.toFixed(1),
            y1: aStart.y.toFixed(1),
            x2: aEnd.x.toFixed(1),
            y2: aEnd.y.toFixed(1),
            stroke: 'var(--th-staff)',
            'stroke-width': '2.4',
            'stroke-linecap': 'round',
            'marker-end': `url(#${this.uid}-arr-axis)`,
          }),
        );

        // Projected right-side tick marks & tick numbers carried on the folding flap
        const ticks = this.resolveTicks();
        const labelAlpha = clamp01((Math.abs(cosT) - 0.16) / 0.3);
        let lastProjX = -999;
        for (const tk of ticks) {
          const tx = this.mapX(tk.at);
          if (tx <= cx + 1 || tx > VB_W - PAD_R + 8) continue;
          const tickH = tk.major ? 6.5 : 4;
          const ptTop = proj(tx, y - tickH);
          const ptBot = proj(tx, y + tickH);
          g.append(
            shape('line', {
              x1: ptTop.x.toFixed(1),
              y1: ptTop.y.toFixed(1),
              x2: ptBot.x.toFixed(1),
              y2: ptBot.y.toFixed(1),
              stroke: 'var(--th-staff)',
              'stroke-width': tk.major ? '2' : '1.3',
              'stroke-linecap': 'round',
            }),
          );
          if (labelAlpha > 0.08 && Math.abs(ptBot.x - lastProjX) >= 20) {
            lastProjX = ptBot.x;
            const ptLbl = proj(tx, y + 22);
            const lbl = shape('text', {
              class: 'lg-nl-tick-lbl',
              x: ptLbl.x.toFixed(1),
              y: ptLbl.y.toFixed(1),
              opacity: (labelAlpha * 0.9).toFixed(2),
            });
            lbl.textContent = tk.label;
            g.append(lbl);
          }
        }

        // Projected active right-side partner point(s) riding on the folding flap
        for (const pair of fl.pairs) {
          if (pair.settled) continue;
          const xr = this.mapX(pair.right);
          const t = toneStyle(pair.tone);
          const pt = proj(xr, y);
          g.append(
            shape('circle', {
              cx: pt.x.toFixed(1),
              cy: pt.y.toFixed(1),
              r: '11',
              fill: t.fill,
            }),
            shape('circle', {
              cx: pt.x.toFixed(1),
              cy: pt.y.toFixed(1),
              r: '6.2',
              fill: t.stroke,
              stroke: 'var(--th-sheet-a)',
              'stroke-width': '2',
            }),
          );
          const pillPt = proj(xr, y - 20);
          const { g: rPill } = svgPill(
            Math.max(PAD_L + 16, Math.min(VB_W - PAD_R - 16, pillPt.x)),
            Math.max(22, pillPt.y),
            pair.rightLabel,
            {
              stroke: t.stroke,
              ink: 'var(--th-light)',
              fill: t.stroke,
              fontSize: 10.5,
              height: 19,
              padX: 6,
            },
          );
          g.append(rPill);
        }
      }

      // 3. Glowing coincidence ring when folded right-side partner lands dead-on top of left partner
      if (coincidenceAlpha > 0.02) {
        const activePairs = fl.pairs.filter((pair) => !pair.settled);
        activePairs.forEach((pair, aIdx) => {
          const xl = this.mapX(pair.left);
          const t = toneStyle(pair.tone);
          const ringG = shape('g', { opacity: coincidenceAlpha.toFixed(2) });
          ringG.append(
            shape('circle', {
              cx: xl.toFixed(1),
              cy: y.toFixed(1),
              r: '18',
              fill: 'color-mix(in srgb, var(--th-glass-right) 18%, transparent)',
              stroke: 'var(--th-glass-right)',
              'stroke-width': '2.4',
            }),
            shape('circle', {
              cx: xl.toFixed(1),
              cy: y.toFixed(1),
              r: '11',
              fill: 'none',
              stroke: t.stroke,
              'stroke-width': '2.2',
            }),
          );
          const pillY = Math.max(28, y - 46 - aIdx * 25);
          const { g: hitPill } = svgPill(
            Math.max(PAD_L + 56, Math.min(VB_W - PAD_R - 56, xl)),
            pillY,
            `重合！${pair.rightLabel} 落在 ${pair.leftLabel}`,
            {
              stroke: 'var(--th-glass-right)',
              ink: 'var(--th-light)',
              fill: 'var(--th-glass-right)',
              fontSize: 11,
              height: 21,
              padX: 8,
            },
          );
          ringG.append(hitPill);
          g.append(ringG);
        });
      }

      this.svg.append(g);
    }

    renderRollLayer(m) {
      const ro = this.state.roll;
      const g = shape('g', { class: 'lg-nl-roll-layer' });
      const y = m.axisY;
      const L = this.unitPx() * ro.stepLen;
      const N = ro.sides;
      const extAngle = (2 * Math.PI) / N;

      // Current step index & fractional roll angle
      const total = Math.min(ro.steps, Math.max(0, ro.stepPos));
      const k = Math.min(ro.steps - 1, Math.floor(total));
      const u = total >= ro.steps ? 1 : total - k;
      const theta = u * extAngle;

      // Pivot corner is bottom-right of step k
      const pivotAt = ro.startAt + (k + 1) * ro.stepLen;
      const pivotX = this.mapX(pivotAt);

      // Base offsets relative to bottom-right pivot before step k rotates
      const baseOffsets =
        N === 4
          ? [
              [-L, 0],
              [0, 0],
              [0, -L],
              [-L, -L],
            ]
          : [
              [-L, 0],
              [0, 0],
              [-L / 2, (-L * Math.sqrt(3)) / 2],
            ];

      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Rotate clockwise in SVG coordinates: (x', y') = (x cos - y sin, x sin + y cos)
      const pts = baseOffsets.map(([ox, oy], j) => ({
        x: pivotX + ox * cosT - oy * sinT,
        y: y + ox * sinT + oy * cosT,
        label: ro.vertices[(k + j) % N],
        isPivot: j === 1 && u > 0.01 && u < 0.99,
      }));

      // Stamped vertex badges along the axis for all contacted ticks so far
      const stampsCount = Math.floor(total + 0.02) + 2; // initial left & right + landed steps
      const stampTones = ['blue', 'teal', 'amber', 'purple'];
      for (let sIdx = 0; sIdx < stampsCount; sIdx += 1) {
        const tickAt = ro.startAt + sIdx * ro.stepLen;
        const sx = this.mapX(tickAt);
        if (sx < PAD_L - 10 || sx > VB_W - PAD_R + 10) continue;
        const vIdx = sIdx % N;
        const vLbl = ro.vertices[vIdx];
        const st = toneStyle(stampTones[vIdx % stampTones.length]);
        g.append(
          shape('circle', {
            cx: sx.toFixed(1),
            cy: y.toFixed(1),
            r: '4.8',
            fill: st.stroke,
            stroke: 'var(--th-sheet-a)',
            'stroke-width': '1.6',
          }),
        );
        const { g: pill } = svgPill(sx, y + 48, vLbl, {
          stroke: st.stroke,
          ink: st.ink,
          fill: st.fill,
          fontSize: 12,
          height: 22,
          minWidth: 24,
          padX: 6,
        });
        g.append(pill);
      }

      // Draw polygon body
      const polyStr = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
      g.append(
        shape('polygon', {
          points: polyStr,
          fill: 'color-mix(in srgb, var(--th-accent) 16%, transparent)',
          stroke: 'var(--th-accent)',
          'stroke-width': '2.8',
          'stroke-linejoin': 'round',
        }),
      );

      // Center label inside polygon
      const cx = pts.reduce((a, p) => a + p.x, 0) / N;
      const cy = pts.reduce((a, p) => a + p.y, 0) / N;
      const cTxt = shape('text', {
        x: cx.toFixed(1),
        y: (cy + 1).toFixed(1),
        fill: 'var(--th-accent-ink)',
        'font-size': '11.5',
        'font-weight': '800',
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
      });
      cTxt.textContent = `T=${N}`;
      g.append(cTxt);

      // Active pivot hinge halo
      if (u > 0.01 && u < 0.99) {
        g.append(
          shape('circle', {
            cx: pivotX.toFixed(1),
            cy: y.toFixed(1),
            r: '12',
            fill: 'color-mix(in srgb, var(--th-alert) 24%, transparent)',
            stroke: 'var(--th-alert)',
            'stroke-width': '2',
          }),
        );
      }

      // Upright vertex badges pushed gently outward from polygon centroid
      for (const p of pts) {
        const dx = p.x - cx;
        const dy = p.y - cy;
        const len = Math.hypot(dx, dy) || 1;
        const bx = p.x + (dx / len) * 14;
        const by = p.y + (dy / len) * 14;
        const vIdx = ro.vertices.indexOf(p.label);
        const vt = toneStyle(stampTones[Math.max(0, vIdx) % stampTones.length]);
        g.append(
          shape('circle', {
            cx: p.x.toFixed(1),
            cy: p.y.toFixed(1),
            r: '4.4',
            fill: vt.stroke,
            stroke: 'var(--th-sheet-a)',
            'stroke-width': '1.6',
          }),
        );
        const { g: vb } = svgPill(bx, by, p.label, {
          stroke: vt.stroke,
          ink: 'var(--th-light)',
          fill: vt.stroke,
          fontSize: 11,
          height: 19,
          minWidth: 20,
          padX: 4,
        });
        g.append(vb);
      }

      this.svg.append(g);
    }

    renderPointFxLayer(m) {
      const s = this.state;
      if (s.highlighted.length === 0 && s.labels.length === 0) return;
      const g = shape('g', { class: 'lg-nl-point-fx' });
      const y = m.axisY;

      for (const id of s.highlighted) {
        const num = Number(id);
        if (!Number.isFinite(num)) continue;
        const x = this.mapX(num);
        if (x < PAD_L - 10 || x > VB_W - PAD_R + 10) continue;
        g.append(
          shape('circle', {
            class: 'lg-nl-pulse-ring',
            cx: x.toFixed(1),
            cy: y.toFixed(1),
            r: '14',
            fill: 'none',
            stroke: 'var(--th-accent)',
          }),
          shape('circle', {
            cx: x.toFixed(1),
            cy: y.toFixed(1),
            r: '6.5',
            fill: 'var(--th-accent)',
            stroke: 'var(--th-sheet-a)',
            'stroke-width': '2',
          }),
        );
      }

      for (const lb of s.labels) {
        const x = this.mapX(lb.at);
        const t = toneStyle(lb.tone);
        g.append(
          shape('circle', {
            cx: x.toFixed(1),
            cy: y.toFixed(1),
            r: '5',
            fill: t.stroke,
            stroke: 'var(--th-sheet-a)',
            'stroke-width': '1.8',
          }),
        );
        if (lb.text) {
          const { g: pill } = svgPill(x, y - 24, lb.text, {
            stroke: t.stroke,
            ink: t.ink,
            fontSize: 11,
            height: 20,
            padX: 7,
          });
          g.append(pill);
        }
      }

      this.svg.append(g);
    }

    renderAnswerLayer(m) {
      const a = this.state.answer;
      const g = shape('g', { class: 'lg-nl-answer-layer' });
      const y = m.axisY;
      const defs = this.svg.querySelector('defs');

      // 1. Revealed answer (purple) drawn cleanly alongside child's answer
      if (a.reveal) {
        if (a.reveal.kind === 'interval' && defs) {
          this.drawIntervalBar(
            g,
            defs,
            { ...a.reveal.iv, label: `正解 ${formatInequalityText(a.reveal.iv)}`, tone: 'purple' },
            y - 62,
            y,
            1,
            'reveal-iv',
            { strokeWidth: '4' },
          );
        } else if (a.reveal.kind === 'points') {
          const ptTone = TONES.purple;
          for (const rv of a.reveal.values) {
            const rx = this.mapX(rv);
            g.append(
              shape('line', {
                x1: rx.toFixed(1),
                y1: (y - 34).toFixed(1),
                x2: rx.toFixed(1),
                y2: (y - 7).toFixed(1),
                stroke: ptTone.stroke,
                'stroke-width': '2.4',
                'stroke-dasharray': '3 3',
              }),
              shape('circle', {
                cx: rx.toFixed(1),
                cy: y.toFixed(1),
                r: '10.5',
                fill: 'none',
                stroke: ptTone.stroke,
                'stroke-width': '2.6',
              }),
            );
            const { g: pill } = svgPill(rx, y - 42, `正解 ${fmtNum(rv)}`, {
              stroke: ptTone.stroke,
              ink: 'var(--th-light)',
              fill: ptTone.stroke,
              fontSize: 10.5,
              height: 19,
              padX: 6,
            });
            g.append(pill);
          }
        }
      }

      // 2. Child's constructed interval (in interval mode)
      if (a.mode === 'interval' && a.interval && defs) {
        const iv = this.editableToCanonicalInterval(a.interval);
        const tone = a.check === true ? 'good' : a.check === false ? 'wrong' : 'blue';
        const barY = y - 28;
        if (iv) {
          this.drawIntervalBar(
            g,
            defs,
            { ...iv, label: formatInequalityText(iv), tone },
            barY,
            y,
            1,
            'user-iv',
          );
          // Invisible 44+ hit targets over endpoint circles to toggle open/closed directly!
          const addToggleHit = (val, which) => {
            if (!Number.isFinite(val)) return;
            const vx = this.mapX(val);
            const btn = shape('g', {
              class: 'lg-nl-endpoint-btn',
              tabindex: a.locked ? '-1' : '0',
              role: 'button',
              'aria-disabled': String(a.locked),
              'aria-label': `切换端点 ${fmtNum(val)} 空心或实心`,
            });
            btn.append(
              shape('circle', {
                class: 'lg-nl-hit-area',
                cx: vx.toFixed(1),
                cy: barY.toFixed(1),
                r: '22',
              }),
            );
            btn.addEventListener('click', (ev) => {
              ev.stopPropagation();
              this.toggleEndpointOpen(which);
            });
            g.append(btn);
          };
          if (a.interval.dir === 'segment') {
            addToggleHit(a.interval.a, 'a');
            addToggleHit(a.interval.b, 'b');
          } else {
            addToggleHit(a.interval.a, 'a');
          }
        } else if (a.interval.a !== null) {
          // Single anchor selected while awaiting second endpoint in segment mode
          const ax = this.mapX(a.interval.a);
          const st = toneStyle(tone);
          g.append(
            shape('line', {
              x1: ax.toFixed(1),
              y1: (barY + 6).toFixed(1),
              x2: ax.toFixed(1),
              y2: y.toFixed(1),
              stroke: st.stroke,
              'stroke-width': '2',
              'stroke-dasharray': '4 3',
            }),
            shape('circle', {
              cx: ax.toFixed(1),
              cy: barY.toFixed(1),
              r: '6.8',
              fill: a.interval.aOpen ? 'var(--th-paper-a)' : st.stroke,
              stroke: a.interval.aOpen ? st.stroke : 'var(--th-paper-a)',
              'stroke-width': a.interval.aOpen ? '3' : '2',
            }),
          );
        }
      }

      // 3. Interactive candidate tick hit areas (44x44px touch targets) & selected point pins
      if (a.mode !== 'none') {
        const cands = this.answerCandidates();
        const pinTone = a.check === true ? TONES.good : a.check === false ? TONES.wrong : TONES.blue;

        for (const val of cands) {
          const x = this.mapX(val);
          if (x < PAD_L - 10 || x > VB_W - PAD_R + 10) continue;
          const isPicked =
            a.mode === 'points'
              ? a.points.some((p) => Math.abs(p - val) < 1e-6)
              : a.interval !== null &&
                ((a.interval.a !== null && Math.abs(a.interval.a - val) < 1e-6) ||
                  (a.interval.b !== null && Math.abs(a.interval.b - val) < 1e-6));

          const hitG = shape('g', {
            class: 'lg-nl-hit-group',
            'data-cand': canonNum(val),
            'data-nl-id': `cand:${canonNum(val)}`,
            tabindex: a.locked ? '-1' : '0',
            role: 'button',
            'aria-disabled': String(a.locked),
            'aria-pressed': String(isPicked),
            'aria-label': `刻度 ${fmtNum(val)}`,
          });

          // Generous invisible SVG hit target (r=24 in 760px viewBox -> 44px+ even on compact screens)
          hitG.append(
            shape('circle', {
              class: 'lg-nl-hit-area',
              cx: x.toFixed(1),
              cy: y.toFixed(1),
              r: '24',
            }),
            shape('circle', {
              class: 'lg-nl-hit-hover',
              cx: x.toFixed(1),
              cy: y.toFixed(1),
              r: '13',
              fill: 'var(--th-accent)',
              opacity: '0',
            }),
            shape('circle', {
              class: 'lg-nl-hit-focus',
              cx: x.toFixed(1),
              cy: y.toFixed(1),
              r: '15',
              fill: 'none',
              stroke: 'var(--th-accent)',
              'stroke-width': '2',
              'stroke-dasharray': '3 2',
              opacity: '0',
            }),
          );

          if (a.mode === 'points' && isPicked) {
            hitG.append(
              shape('circle', {
                cx: x.toFixed(1),
                cy: y.toFixed(1),
                r: '12',
                fill: pinTone.fill,
              }),
              shape('circle', {
                class: 'lg-nl-hit-dot',
                cx: x.toFixed(1),
                cy: y.toFixed(1),
                r: '7.2',
                fill: pinTone.stroke,
                stroke: 'var(--th-sheet-a)',
                'stroke-width': '2.2',
              }),
            );
            const { g: pinLbl } = svgPill(x, y - 22, fmtNum(val), {
              stroke: pinTone.stroke,
              ink: 'var(--th-light)',
              fill: pinTone.stroke,
              fontSize: 11,
              height: 19,
              minWidth: 24,
              padX: 6,
            });
            hitG.append(pinLbl);
          } else if (!isPicked) {
            hitG.append(
              shape('circle', {
                class: 'lg-nl-hit-dot',
                cx: x.toFixed(1),
                cy: y.toFixed(1),
                r: '4',
                fill: 'var(--th-paper-a)',
                stroke: 'color-mix(in srgb, var(--th-accent) 60%, transparent)',
                'stroke-width': '1.6',
              }),
            );
          }

          hitG.addEventListener('click', () => this.tapCandidateTick(val));
          g.append(hitG);
        }
      }

      this.svg.append(g);
    }

    /* ---------------- Interactive Controls Bar ---------------- */

    renderControls() {
      const a = this.state.answer;
      this.controlsEl.replaceChildren();
      if (a.mode === 'none') {
        this.controlsEl.hidden = true;
        return;
      }
      this.controlsEl.hidden = false;

      const top = element('div', 'lg-nl-ctrl-top');
      const promptEl = element('div', 'lg-nl-prompt');
      const defaultPrompt =
        a.mode === 'points'
          ? a.multi
            ? '点击数轴上的点标出所有解：'
            : '点击数轴上的点作答：'
          : '点击数轴选端点，切换空/实心与方向：';
      writeMath(promptEl, a.prompt || defaultPrompt);

      const readoutCls =
        a.check === true
          ? 'lg-nl-ans-readout is-right'
          : a.check === false
            ? 'lg-nl-ans-readout is-wrong'
            : 'lg-nl-ans-readout';
      let readoutTxt = '未作答';
      if (a.mode === 'points') {
        readoutTxt =
          a.points.length > 0 ? `已选：${a.points.map((p) => fmtNum(p)).join('，')}` : '未选点';
      } else if (a.mode === 'interval') {
        const iv = this.editableToCanonicalInterval(a.interval);
        readoutTxt = iv
          ? `${formatInequalityText(iv)}  ${formatDisplayInterval(iv)}`
          : a.interval && a.interval.a !== null
            ? `已选左端点 ${fmtNum(a.interval.a)}，请再点一个端点`
            : '请先点击数轴选端点';
      }
      if (a.check === true) readoutTxt = `✓ ${readoutTxt}`;
      if (a.check === false) readoutTxt = `✕ ${readoutTxt}`;
      top.append(promptEl, element('span', readoutCls, readoutTxt));
      this.controlsEl.append(top);

      // Button row
      const row = element('div', 'lg-nl-btn-row');
      if (a.mode === 'points') {
        const cands = this.answerCandidates();
        if (cands.length <= 13) {
          for (const val of cands) {
            const picked = a.points.some((p) => Math.abs(p - val) < 1e-6);
            const cls = picked
              ? a.check === true
                ? 'lg-nl-btn is-right'
                : a.check === false
                  ? 'lg-nl-btn is-wrong'
                  : 'lg-nl-btn is-active'
              : 'lg-nl-btn';
            const btn = element('button', cls, fmtNum(val));
            btn.type = 'button';
            btn.disabled = a.locked;
            btn.setAttribute('aria-pressed', String(picked));
            btn.addEventListener('click', () => this.tapCandidateTick(val));
            row.append(btn);
          }
        }
        const clearBtn = element('button', 'lg-nl-btn is-ghost', '清空');
        clearBtn.type = 'button';
        clearBtn.disabled = a.locked || a.points.length === 0;
        clearBtn.addEventListener('click', () => {
          this.state.answer.points = [];
          this.state.answer.check = null;
          this.renderStatic();
          this.emitAnswer();
        });
        row.append(clearBtn);
      } else if (a.mode === 'interval') {
        const ed = a.interval || { dir: 'right', a: null, b: null, aOpen: true, bOpen: true };

        // Direction pills
        const dirs = [
          { id: 'left', label: '← 向左射线' },
          { id: 'right', label: '→ 向右射线' },
          { id: 'segment', label: '↔ 两端点区间' },
        ];
        for (const d of dirs) {
          const btn = element('button', ed.dir === d.id ? 'lg-nl-btn is-active' : 'lg-nl-btn', d.label);
          btn.type = 'button';
          btn.disabled = a.locked;
          btn.addEventListener('click', () => this.setIntervalDir(d.id));
          row.append(btn);
        }

        // Open/Closed toggle pill(s)
        const makeOpenBtn = (which, isOpen, prefix) => {
          const btn = element('button', 'lg-nl-btn');
          btn.type = 'button';
          btn.disabled = a.locked || ed.a === null;
          const ico = element('span', isOpen ? 'lg-nl-dot-ico is-open' : 'lg-nl-dot-ico is-solid');
          btn.append(ico, document.createTextNode(`${prefix}${isOpen ? '空心' : '实心'}`));
          btn.addEventListener('click', () => this.toggleEndpointOpen(which));
          return btn;
        };

        if (ed.dir === 'segment') {
          row.append(makeOpenBtn('a', ed.aOpen, '左端点：'));
          const bBtn = makeOpenBtn('b', ed.bOpen, '右端点：');
          bBtn.disabled = a.locked || ed.b === null;
          row.append(bBtn);
        } else {
          row.append(makeOpenBtn('a', ed.aOpen, '端点：'));
        }

        const clearBtn = element('button', 'lg-nl-btn is-ghost', '清空');
        clearBtn.type = 'button';
        clearBtn.disabled = a.locked || ed.a === null;
        clearBtn.addEventListener('click', () => {
          this.state.answer.interval = { dir: ed.dir, a: null, b: null, aOpen: true, bOpen: true };
          this.state.answer.check = null;
          this.renderStatic();
          this.emitAnswer();
        });
        row.append(clearBtn);
      }

      this.controlsEl.append(row);

      // Reveal bar when answer.reveal is active
      if (a.reveal) {
        const revText =
          a.reveal.kind === 'interval'
            ? `参考正解：${formatInequalityText(a.reveal.iv)}  （${formatCanonicalInterval(a.reveal.iv)}）`
            : `参考正解：x = ${a.reveal.values.map((v) => fmtNum(v)).join(' 或 ')}`;
        this.controlsEl.append(element('div', 'lg-nl-reveal-bar', revText));
      }
    }
  }

  LessonComponents.register('number-line', {
    interfaces: ['axis', 'answer', 'point', 'strike', 'positions'],
    fluid: true,
    create: (host, input, env) => new NumberLine(host, input, env),
  });
}
