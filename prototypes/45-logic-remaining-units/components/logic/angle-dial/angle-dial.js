'use strict';
// AngleDial (logic/angle-dial): unified polar/angular measurement & rotation dial
// supporting five cohesive modes under one dial mental model:
//   - dms       : base-60 degrees-minutes-seconds vertical & mini-dial board with 60fps borrow/carry & conversion
//   - rays      : single/dual rotating rays, boundary bounce, live linked bisectors/trisectors, freezes & ghosts
//   - compass   : N/S/E/W navigation bearing compass with meridian sectors & cross-quadrant angle highlights
//   - clock     : analog clock dial with true 0.5°/min & 6°/min chase + pre/post-overtake freeze sectors
//   - setSquare : translucent 30°-60°-90° & 45°-45°-90° drafting set squares around a common vertex
//
// Interfaces: dial, point, positions.
//   dial.load / dial.set / dial.dmsStep / dial.rotate / dial.ghost / dial.angle
//   point.highlight / point.spotlight / point.clear
//   positions.rect
// Events: { name: 'dial.tap', id } (silent in practice mode).
//
// The script's top level is the page's global scope, so everything declared stays
// inside this block.
{
  const VW = 640;
  const VH = 300;
  const MIN_K = 0.65;
  const DEG2RAD = Math.PI / 180;

  const util = LessonComponents.util;
  const { element, shape, text, record, writeMath } = TeachPaper;
  const { clamp01, easeOut, easeInOut, lerp, quad, arrowDefs } = AnimKit;

  let instanceCounter = 0;

  const buildTone = (stroke, base, fillPct, ink) => ({
    stroke,
    fill: `color-mix(in srgb, ${base} ${fillPct}%, transparent)`,
    solidFill: `color-mix(in srgb, ${base} ${fillPct}%, var(--th-sheet-a))`,
    glow: `color-mix(in srgb, ${base} 28%, transparent)`,
    ink,
  });

  const TONE = {
    blue: buildTone('var(--th-accent)', 'var(--th-accent)', 20, 'var(--th-accent-ink)'),
    amber: buildTone('var(--th-alert)', 'var(--th-alert)', 24, 'var(--th-ink-strong)'),
    teal: buildTone('var(--th-wood-a)', 'var(--th-wood-a)', 20, 'var(--th-wood-b)'),
    good: buildTone('var(--th-glass-right)', 'var(--th-glass-right)', 20, 'var(--th-glass-right)'),
    wrong: buildTone('var(--th-wrong)', 'var(--th-wrong)', 17, 'var(--th-wrong)'),
    ink: buildTone('var(--th-ink-strong)', 'var(--th-staff)', 14, 'var(--th-ink-strong)'),
  };

  const isTone = (s) => Object.hasOwn(TONE, s);
  const toneOf = (raw, fallback = 'blue') => {
    const s = text(raw);
    return isTone(s) ? s : fallback;
  };
  const numOf = (raw, fallback = 0) => {
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
  };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const f1 = (v) => v.toFixed(1);
  const fmt = (n, decimals = 1) => {
    const rounded = Number(n.toFixed(decimals));
    return Object.is(rounded, -0) ? '0' : String(rounded);
  };
  const pad2 = (n) => String(Math.round(n)).padStart(2, '0');

  const isKind = (s) =>
    s === 'dms' || s === 'rays' || s === 'compass' || s === 'clock' || s === 'setSquare';

  const richKey = (value) => {
    if (value === undefined || value === null || value === '') return '';
    if (typeof value === 'object') {
      const obj = record(value);
      const tex = text(obj['tex']);
      if (tex !== '') return `tex:${tex}`;
      return `text:${text(obj['text'])}`;
    }
    return `str:${text(value)}`;
  };

  const polar = (cx, cy, r, deg) => ({
    x: cx + r * Math.cos(deg * DEG2RAD),
    y: cy - r * Math.sin(deg * DEG2RAD),
  });

  const norm360 = (deg) => ((deg % 360) + 360) % 360;

  const shortestDelta = (fromDeg, toDeg) => ((((toDeg - fromDeg) % 360) + 540) % 360) - 180;

  const arcPath = (cx, cy, r, a1, a2, closedSector) => {
    const diff = a2 - a1;
    const absDiff = Math.abs(diff);
    if (absDiff < 0.25) return '';
    const clampedDiff = absDiff >= 359.6 ? (diff > 0 ? 359.6 : -359.6) : diff;
    const p1 = polar(cx, cy, r, a1);
    const p2 = polar(cx, cy, r, a1 + clampedDiff);
    const largeArc = Math.abs(clampedDiff) > 180 ? 1 : 0;
    const sweepFlag = clampedDiff > 0 ? 0 : 1;
    const arc = `A ${f1(r)} ${f1(r)} 0 ${largeArc} ${sweepFlag} ${f1(p2.x)} ${f1(p2.y)}`;
    if (closedSector) return `M ${f1(cx)} ${f1(cy)} L ${f1(p1.x)} ${f1(p1.y)} ${arc} Z`;
    return `M ${f1(p1.x)} ${f1(p1.y)} ${arc}`;
  };

  const rightAnglePath = (cx, cy, a1, a2, size = 14) => {
    const u1x = Math.cos(a1 * DEG2RAD);
    const u1y = -Math.sin(a1 * DEG2RAD);
    const u2x = Math.cos(a2 * DEG2RAD);
    const u2y = -Math.sin(a2 * DEG2RAD);
    const p1x = cx + size * u1x;
    const p1y = cy + size * u1y;
    return `M ${f1(p1x)} ${f1(p1y)} L ${f1(p1x + size * u2x)} ${f1(p1y + size * u2y)} L ${f1(cx + size * u2x)} ${f1(cy + size * u2y)}`;
  };

  const equalTicksPaths = (cx, cy, r, midDeg, count) => {
    const ticks = [];
    const spread = count > 1 ? 4.5 : 0;
    for (let i = 0; i < count; i++) {
      const deg = midDeg + (i - (count - 1) / 2) * spread;
      const p1 = polar(cx, cy, r - 4.5, deg);
      const p2 = polar(cx, cy, r + 4.5, deg);
      ticks.push(`M ${f1(p1.x)} ${f1(p1.y)} L ${f1(p2.x)} ${f1(p2.y)}`);
    }
    return ticks.join(' ');
  };

  /** Evaluates a rotating ray with optional triangle-wave boundary bounce on [minDeg, maxDeg]. */
  const evalBoundedAngle = (startDeg, omega, t, bounds) => {
    const raw = startDeg + omega * t;
    if (!Array.isArray(bounds) || bounds.length < 2) {
      return { deg: raw, bounces: 0, dir: Math.sign(omega) || 1 };
    }
    const lo = Math.min(numOf(bounds[0], 0), numOf(bounds[1], 180));
    const hi = Math.max(numOf(bounds[0], 0), numOf(bounds[1], 180));
    const span = hi - lo;
    if (span <= 1e-6) return { deg: lo, bounces: 0, dir: 0 };
    const offset = raw - lo;
    const period = 2 * span;
    const bounces = Math.abs(Math.floor(offset / span));
    const m = ((offset % period) + period) % period;
    if (m <= span) return { deg: lo + m, bounces, dir: 1 };
    return { deg: hi - (m - span), bounces, dir: -1 };
  };

  /** Converts compass bearing ({ from: 'N'|'S', toward: 'E'|'W', deg } or azimuth) to math degrees. */
  const bearingToMathDeg = (b) => {
    if (b.mathDeg !== undefined && b.mathDeg !== null && Number.isFinite(Number(b.mathDeg))) {
      return Number(b.mathDeg);
    }
    if (b.azimuth !== undefined && b.azimuth !== null && Number.isFinite(Number(b.azimuth))) {
      return 90 - Number(b.azimuth);
    }
    const from = text(b.from).toUpperCase() || 'N';
    const toward = text(b.toward).toUpperCase() || 'E';
    const d = numOf(b.deg, 0);
    if (from === 'N') return toward === 'W' ? 90 + d : 90 - d;
    if (from === 'S') return toward === 'W' ? 270 - d : 270 + d;
    if (from === 'E') return toward === 'S' ? -d : d;
    if (from === 'W') return toward === 'N' ? 180 - d : 180 + d;
    return 90 - d;
  };

  const meridianMathDeg = (from) => {
    const f = text(from).toUpperCase() || 'N';
    if (f === 'S') return 270;
    if (f === 'E') return 0;
    if (f === 'W') return 180;
    return 90;
  };

  const formatBearingText = (b) => {
    const fromMap = { N: '北', S: '南', E: '东', W: '西' };
    const f = fromMap[text(b.from).toUpperCase()] ?? '北';
    const tw = fromMap[text(b.toward).toUpperCase()] ?? '东';
    return `${f}偏${tw} $${fmt(numOf(b.deg, 0), 0)}^\\circ$`;
  };

  const formatClockTime = (totalMin) => {
    const norm = ((totalMin % 720) + 720) % 720;
    let h = Math.floor(norm / 60);
    const m = norm - h * 60;
    if (h === 0) h = 12;
    const mWhole = Math.floor(m + 1e-6);
    const frac = m - mWhole;
    if (Math.abs(frac) < 0.05) return `${h}:${pad2(mWhole)}`;
    return `${h}:${pad2(mWhole)}.${Math.round(frac * 10)}`;
  };

  const clockHandDegs = (timeMin) => {
    const hourAz = norm360(timeMin * 0.5);
    const minAz = norm360(timeMin * 6);
    const hourDeg = 90 - hourAz;
    const minDeg = 90 - minAz;
    let gap = Math.abs(minAz - hourAz);
    if (gap > 180) gap = 360 - gap;
    return { hourAz, minAz, hourDeg, minDeg, gap };
  };

  /** Computes geometry of a drafting set square placed with `corner` at vertex O. */
  const setSquareGeom = (sq) => {
    const variant = sq.variant === '45-45-90' ? '45-45-90' : '30-60-90';
    const corner = numOf(sq.corner, 90);
    const size = numOf(sq.size, 134);
    const dir = sq.flip ? -1 : 1;
    let len1 = size;
    let len2 = size;
    if (variant === '45-45-90') {
      if (corner === 45) {
        len1 = size * 1.24;
        len2 = len1 / Math.SQRT2;
      } else {
        len1 = size * 0.96;
        len2 = size * 0.96;
      }
    } else if (corner === 60) {
      len1 = size * 1.26;
      len2 = size * 0.63;
    } else if (corner === 30) {
      len1 = size * 1.26;
      len2 = size * 1.26 * (Math.sqrt(3) / 2);
    } else {
      len1 = size * 1.15;
      len2 = len1 / Math.sqrt(3);
    }
    const a1 = sq.deg;
    const a2 = sq.deg + dir * corner;
    const lo = Math.min(a1, a2);
    const hi = Math.max(a1, a2);
    return { variant, corner, a1, a2, lo, hi, len1, len2 };
  };

  const defaultState = () => ({
    kind: 'rays',
    title: '',
    badge: '',
    readout: '',
    readoutTone: 'blue',
    caption: '',
    hideReadout: false,
    hideClock: false,
    showTimer: false,
    showClockReadout: false,
    showSpeeds: false,
    // DMS mode
    dmsMode: 'op',
    operator: '-',
    dmsRows: [],
    dmsResult: null,
    dmsDecimal: null,
    dmsActiveAnim: null,
    dmsMiniDeg: 54.27,
    // Rays mode
    protractor: 'auto',
    vertex: null,
    rays: [],
    bisectors: [],
    tStart: 0,
    tEnd: 0,
    tCur: 0,
    timeUnit: 's',
    // Compass mode
    vectors: [],
    // Clock mode
    timeMin: 240,
    clockStartMin: 240,
    clockEndMin: 240,
    showHandGap: true,
    showTrails: false,
    // SetSquare mode
    squares: [],
    // Shared overlays
    angles: [],
    ghosts: [],
    freezes: [],
    // Point annotations
    highlighted: [],
    spotlighted: [],
  });

  const parseDmsRow = (raw, idx) => {
    const r = record(raw);
    return {
      id: text(r['id']) || `row-${idx}`,
      label: r['label'] ?? '',
      deg: numOf(r['deg'], 0),
      min: numOf(r['min'], 0),
      sec: numOf(r['sec'], 0),
      oldDeg: r['oldDeg'] !== undefined && r['oldDeg'] !== null ? numOf(r['oldDeg'], 0) : null,
      oldMin: r['oldMin'] !== undefined && r['oldMin'] !== null ? numOf(r['oldMin'], 0) : null,
      oldSec: r['oldSec'] !== undefined && r['oldSec'] !== null ? numOf(r['oldSec'], 0) : null,
      tone: toneOf(r['tone'], idx === 0 ? 'blue' : 'teal'),
    };
  };

  const parseRays = (list) =>
    util.list(list).map((raw, idx) => {
      const r = record(raw);
      const deg = numOf(r['deg'], numOf(r['startDeg'], 0));
      const bounds = Array.isArray(r['bounds']) && r['bounds'].length >= 2
        ? [numOf(r['bounds'][0], 0), numOf(r['bounds'][1], 180)]
        : null;
      return {
        id: text(r['id']) || `ray-${idx}`,
        deg,
        startDeg: numOf(r['startDeg'], deg),
        omega: numOf(r['omega'], 0),
        bounds,
        length: r['length'] !== undefined ? numOf(r['length'], 0) : null,
        label: r['label'] ?? '',
        tone: toneOf(r['tone'], idx === 0 ? 'ink' : 'blue'),
        fixed: r['fixed'] === true || numOf(r['omega'], 0) === 0 && r['fixed'] !== false && idx === 0,
        style: text(r['style']) || 'ray',
      };
    });

  const parseBisectors = (list) =>
    util.list(list).map((raw, idx) => {
      const b = record(raw);
      return {
        id: text(b['id']) || `bis-${idx}`,
        fromRay: b['fromRay'] ?? '',
        toRay: b['toRay'] ?? '',
        ratio: numOf(b['ratio'], 0.5),
        mode: text(b['mode']) || 'direct',
        label: b['label'] ?? '',
        tone: toneOf(b['tone'], idx % 2 === 0 ? 'teal' : 'amber'),
        showTicks: b['showTicks'] !== false,
      };
    });

  const parseAngles = (list) =>
    util.list(list).map((raw, idx) => {
      const a = record(raw);
      return {
        id: text(a['id']) || `ang-${idx}`,
        fromRay: a['fromRay'] !== undefined ? text(a['fromRay']) : '',
        toRay: a['toRay'] !== undefined ? text(a['toRay']) : '',
        fromVector: a['fromVector'] !== undefined ? text(a['fromVector']) : '',
        toVector: a['toVector'] !== undefined ? text(a['toVector']) : '',
        role: text(a['role']),
        fromDeg: a['fromDeg'] !== undefined ? numOf(a['fromDeg'], 0) : null,
        toDeg: a['toDeg'] !== undefined ? numOf(a['toDeg'], 0) : null,
        dir: text(a['dir']) || 'auto',
        radius: numOf(a['radius'], 52 + idx * 14),
        label: a['label'] ?? '',
        tone: toneOf(a['tone'], idx % 2 === 0 ? 'good' : 'amber'),
        rightAngle: a['rightAngle'] !== false,
        equalTicks: numOf(a['equalTicks'], 0),
        progress: a['progress'] !== undefined ? numOf(a['progress'], 1) : 1,
      };
    });

  const parseVectors = (list) =>
    util.list(list).map((raw, idx) => {
      const v = record(raw);
      const from = text(v['from']).toUpperCase() || 'N';
      const toward = text(v['toward']).toUpperCase() || 'E';
      const targetDeg = bearingToMathDeg(v);
      const currentDeg =
        v['currentDeg'] !== undefined && v['currentDeg'] !== null
          ? numOf(v['currentDeg'], targetDeg)
          : targetDeg;
      return {
        id: text(v['id']) || `vec-${idx}`,
        from,
        toward,
        deg: numOf(v['deg'], 0),
        azimuth: v['azimuth'] !== undefined ? numOf(v['azimuth'], 0) : null,
        mathDeg: v['mathDeg'] !== undefined ? numOf(v['mathDeg'], targetDeg) : null,
        targetDeg,
        currentDeg,
        length: numOf(v['length'], 92),
        label: v['label'] ?? '',
        bearingLabel: v['bearingLabel'] ?? formatBearingText({ from, toward, deg: numOf(v['deg'], 0) }),
        tone: toneOf(v['tone'], idx === 0 ? 'blue' : idx === 1 ? 'teal' : 'amber'),
        showMeridianArc: v['showMeridianArc'] !== false,
      };
    });

  const parseSquares = (list) =>
    util.list(list).map((raw, idx) => {
      const s = record(raw);
      return {
        id: text(s['id']) || `sq-${idx}`,
        variant: text(s['variant']) === '45-45-90' ? '45-45-90' : '30-60-90',
        corner: numOf(s['corner'], 90),
        deg: numOf(s['deg'], idx === 0 ? 0 : 35),
        flip: s['flip'] === true,
        size: numOf(s['size'], 134),
        label: s['label'] ?? '',
        legLabels: Array.isArray(s['legLabels']) ? s['legLabels'] : ['', ''],
        tone: toneOf(s['tone'], idx === 0 ? 'blue' : 'teal'),
      };
    });

  const parseGhosts = (list) =>
    util.list(list).map((raw, idx) => {
      const g = record(raw);
      return {
        id: text(g['id']) || `ghost-${idx}`,
        deg: numOf(g['deg'], 45),
        arcFromDeg: g['arcFromDeg'] !== undefined && g['arcFromDeg'] !== null ? numOf(g['arcFromDeg'], 0) : null,
        arcRadius: numOf(g['arcRadius'], 68 + idx * 14),
        arcLabel: g['arcLabel'] ?? '',
        label: g['label'] ?? '',
        tone: toneOf(g['tone'], idx % 2 === 0 ? 'teal' : 'amber'),
        atMin: g['atMin'] !== undefined ? numOf(g['atMin'], 0) : null,
        variant: text(g['variant']),
        corner: numOf(g['corner'], 90),
        size: numOf(g['size'], 134),
        flip: g['flip'] === true,
        progress: g['progress'] !== undefined ? numOf(g['progress'], 1) : 1,
        revealed: g['revealed'] !== false,
        justPopped: false,
      };
    });

  const parseFreezes = (list) =>
    util.list(list).map((raw, idx) => {
      const f = record(raw);
      return {
        id: text(f['id']) || `freeze-${idx}`,
        t: numOf(f['t'], 0),
        atMin: f['atMin'] !== undefined ? numOf(f['atMin'], 0) : null,
        rayIds: Array.isArray(f['rayIds']) ? f['rayIds'].map(text) : null,
        label: f['label'] ?? '',
        tone: toneOf(f['tone'], idx % 2 === 0 ? 'good' : 'amber'),
        stamped: f['stamped'] === true,
        justStamped: false,
      };
    });

  const parseIntoState = (prev, rawInput) => {
    const inp = record(rawInput);
    const kindStr = text(inp['kind']);
    const kind = isKind(kindStr) ? kindStr : prev.kind;
    const next = defaultState();
    next.kind = kind;
    next.title = inp['title'] !== undefined ? text(inp['title']) : '';
    next.badge = inp['badge'] !== undefined ? text(inp['badge']) : '';
    next.readout = inp['readout'] !== undefined ? inp['readout'] : '';
    next.readoutTone = toneOf(inp['readoutTone'], 'blue');
    next.caption = inp['caption'] !== undefined ? inp['caption'] : '';
    next.hideReadout = inp['hideReadout'] === true;
    next.hideClock = inp['hideClock'] === true;
    next.showTimer = inp['showTimer'] === true;
    next.showClockReadout = inp['showClockReadout'] === true;
    next.showSpeeds = inp['showSpeeds'] === true;

    if (kind === 'dms') {
      next.dmsMode = text(inp['dmsMode'] ?? inp['mode']) === 'convert' ? 'convert' : 'op';
      next.operator = text(inp['operator']) || '-';
      next.dmsRows = util.list(inp['rows']).map(parseDmsRow);
      next.dmsResult = inp['result'] ? parseDmsRow(inp['result'], 99) : null;
      next.dmsDecimal =
        inp['decimal'] !== undefined && inp['decimal'] !== null ? numOf(inp['decimal'], 0) : null;
      if (next.dmsDecimal !== null) {
        next.dmsMiniDeg = next.dmsDecimal;
      } else if (next.dmsRows.length > 0) {
        const r0 = next.dmsRows[0];
        next.dmsMiniDeg = r0.deg + r0.min / 60 + r0.sec / 3600;
      }
    } else if (kind === 'rays') {
      next.protractor = text(inp['protractor']) || 'auto';
      if (inp['vertex'] && typeof inp['vertex'] === 'object') {
        const vx = record(inp['vertex']);
        next.vertex = {
          x: numOf(vx['x'], 320),
          y: numOf(vx['y'], 226),
          label: text(vx['label']) || 'O',
        };
      }
      next.rays = parseRays(inp['rays']);
      next.bisectors = parseBisectors(inp['bisectors']);
      next.tStart = numOf(inp['tStart'], 0);
      next.tEnd = numOf(inp['tEnd'], next.tStart);
      next.tCur = numOf(inp['tCur'], next.tStart);
      next.timeUnit = text(inp['timeUnit']) || 's';
    } else if (kind === 'compass') {
      next.vectors = parseVectors(inp['vectors'] ?? inp['bearings']);
    } else if (kind === 'clock') {
      let startMin = numOf(inp['timeMin'], NaN);
      if (!Number.isFinite(startMin)) {
        const h = numOf(inp['hour'], 4);
        const m = numOf(inp['min'], 0);
        startMin = h * 60 + m;
      }
      next.timeMin = startMin;
      next.clockStartMin = startMin;
      next.clockEndMin = startMin;
      next.showHandGap = inp['showHandGap'] !== false;
      next.showTrails = inp['showTrails'] === true;
    } else if (kind === 'setSquare') {
      if (inp['vertex'] && typeof inp['vertex'] === 'object') {
        const vx = record(inp['vertex']);
        next.vertex = {
          x: numOf(vx['x'], 320),
          y: numOf(vx['y'], 206),
          label: text(vx['label']) || 'O',
        };
      }
      next.squares = parseSquares(inp['squares']);
    }

    next.angles = parseAngles(inp['angles']);
    next.ghosts = parseGhosts(inp['ghosts']);
    next.freezes = parseFreezes(inp['freezes']);
    return next;
  };

  /** Computes current angle map for all rays and live linked bisectors in `rays` mode. */
  const resolveRayMap = (state, tOverride = null) => {
    const map = new Map();
    for (const r of state.rays) {
      let deg = r.deg;
      if (tOverride !== null && r.omega !== 0) {
        deg = evalBoundedAngle(r.startDeg, r.omega, tOverride, r.bounds).deg;
      }
      map.set(r.id, deg);
    }
    for (const b of state.bisectors) {
      const a1 = typeof b.fromRay === 'number' ? b.fromRay : (map.get(text(b.fromRay)) ?? 0);
      const a2 = typeof b.toRay === 'number' ? b.toRay : (map.get(text(b.toRay)) ?? 0);
      let deg;
      if (b.mode === 'short') {
        deg = a1 + shortestDelta(a1, a2) * b.ratio;
      } else {
        deg = lerp(a1, a2, b.ratio);
      }
      map.set(b.id, deg);
    }
    return map;
  };

  /** Determines vertex and radius for rays mode. */
  const raysGeometry = (state) => {
    const allDegs = [
      ...state.rays.map((r) => r.deg),
      ...state.ghosts.map((g) => g.deg),
    ];
    for (const r of state.rays) {
      if (r.bounds) allDegs.push(r.bounds[0], r.bounds[1]);
    }
    const needFull =
      state.protractor === 'full' ||
      (state.protractor !== 'semi' && allDegs.some((d) => d < -4 || d > 184));
    if (state.vertex) {
      return {
        cx: state.vertex.x,
        cy: state.vertex.y,
        label: state.vertex.label || 'O',
        r: needFull ? 108 : 158,
        isFull: needFull,
      };
    }
    return needFull
      ? { cx: 320, cy: 152, label: 'O', r: 108, isFull: true }
      : { cx: 320, cy: 236, label: 'O', r: 162, isFull: false };
  };

  /* ======================= Mode Renderers ======================= */

  const drawProtractor = (layer, cx, cy, r, isFull) => {
    const startA = 0;
    const endA = isFull ? 360 : 180;
    if (isFull) {
      layer.append(shape('circle', { class: 'lg-ad-dial-face', cx, cy, r }));
      layer.append(shape('circle', { class: 'lg-ad-dial-inner-ring', cx, cy, r: r * 0.62 }));
    } else {
      const pL = polar(cx, cy, r, 180);
      const pR = polar(cx, cy, r, 0);
      const d = `M ${f1(pL.x)} ${f1(pL.y)} A ${f1(r)} ${f1(r)} 0 0 1 ${f1(pR.x)} ${f1(pR.y)} Z`;
      layer.append(shape('path', { class: 'lg-ad-dial-face', d }));
      layer.append(shape('path', { class: 'lg-ad-dial-inner-ring', d: arcPath(cx, cy, r * 0.6, 0, 180, false) }));
    }
    const step = isFull ? 10 : 5;
    for (let deg = startA; deg <= endA; deg += step) {
      if (isFull && deg === 360) continue;
      const isMajor = deg % 30 === 0;
      const isMid = !isMajor && deg % 15 === 0;
      const len = isMajor ? 10 : isMid ? 6.5 : 4;
      const p1 = polar(cx, cy, r - len, deg);
      const p2 = polar(cx, cy, r, deg);
      layer.append(
        shape('line', {
          class: isMajor ? 'lg-ad-tick-major' : isMid ? 'lg-ad-tick-mid' : 'lg-ad-tick-minor',
          x1: f1(p1.x),
          y1: f1(p1.y),
          x2: f1(p2.x),
          y2: f1(p2.y),
        }),
      );
      if (isMajor && (!isFull || deg % 60 === 0 || deg % 90 === 0)) {
        const pt = polar(cx, cy, r - 20, deg);
        const lbl = shape('text', { class: 'lg-ad-dial-num', x: f1(pt.x), y: f1(pt.y) });
        lbl.textContent = `${deg}°`;
        layer.append(lbl);
      }
    }
  };

  /** Mode 1: Base-60 DMS vertical & mini-dial board. */
  const renderDms = (ctx) => {
    const { state, mainLayer, fgLayer, addChip, registerTarget } = ctx;

    // Left mini dial (unifies circular dial mental model)
    const cx = 112;
    const cy = 152;
    const r = 74;
    const dialG = shape('g', {});
    dialG.append(shape('circle', { class: 'lg-ad-dial-face', cx, cy, r }));
    dialG.append(shape('circle', { class: 'lg-ad-dial-inner-ring', cx, cy, r: r * 0.68 }));
    for (let i = 0; i < 60; i++) {
      const deg = 90 - i * 6;
      const isMajor = i % 5 === 0;
      const p1 = polar(cx, cy, r - (isMajor ? 8 : 4), deg);
      const p2 = polar(cx, cy, r, deg);
      dialG.append(
        shape('line', {
          class: isMajor ? 'lg-ad-tick-mid' : 'lg-ad-tick-minor',
          x1: f1(p1.x),
          y1: f1(p1.y),
          x2: f1(p2.x),
          y2: f1(p2.y),
        }),
      );
    }
    const angleVal = clamp(numOf(state.dmsMiniDeg, 45), 0, 359.5);
    const toneMini = TONE.blue;
    const secPath = arcPath(cx, cy, r * 0.66, 0, angleVal, true);
    if (secPath) {
      dialG.append(shape('path', { class: 'lg-ad-sector', d: secPath, fill: toneMini.fill }));
      dialG.append(
        shape('path', {
          class: 'lg-ad-arc',
          d: arcPath(cx, cy, r * 0.66, 0, angleVal, false),
          stroke: toneMini.stroke,
        }),
      );
    }
    // Minute sub-ring arc showing fractional minutes out of 60'
    const fracMin = (angleVal - Math.floor(angleVal)) * 60;
    if (fracMin > 0.2) {
      const minSweep = (fracMin / 60) * 360;
      dialG.append(
        shape('path', {
          class: 'lg-ad-arc',
          d: arcPath(cx, cy, r * 0.84, 90, 90 - minSweep, false),
          stroke: TONE.amber.stroke,
        }),
      );
    }
    const baseTip = polar(cx, cy, r - 6, 0);
    const armTip = polar(cx, cy, r - 6, angleVal);
    dialG.append(
      shape('line', {
        class: 'lg-ad-ray-fixed',
        x1: cx,
        y1: cy,
        x2: f1(baseTip.x),
        y2: f1(baseTip.y),
        stroke: TONE.ink.stroke,
      }),
    );
    dialG.append(
      shape('line', {
        class: 'lg-ad-ray',
        x1: cx,
        y1: cy,
        x2: f1(armTip.x),
        y2: f1(armTip.y),
        stroke: toneMini.stroke,
        'marker-end': `url(#${ctx.arrowId('blue')})`,
      }),
    );
    dialG.append(shape('circle', { class: 'lg-ad-vertex-dot', cx, cy, r: 4.5 }));
    mainLayer.append(dialG);
    registerTarget('dms-dial', dialG, null);

    addChip({
      id: 'dms-dial-lbl',
      x: cx,
      y: 254,
      tone: 'blue',
      variant: 'tag',
      content: `$${fmt(angleVal, 2)}^\\circ$`,
    });

    // Right Base-60 column board
    const boardX = 224;
    const boardY = 18;
    const boardW = 398;
    const boardH = 264;
    mainLayer.append(
      shape('rect', {
        class: 'lg-ad-dms-panel',
        x: boardX,
        y: boardY,
        width: boardW,
        height: boardH,
        rx: 14,
      }),
    );

    const cols = [
      { key: 'deg', cx: 320, title: '度 (°)', unit: '°' },
      { key: 'min', cx: 440, title: "分 (')", unit: "'" },
      { key: 'sec', cx: 560, title: "秒 ('')", unit: "''" },
    ];
    const colW = 104;
    for (const c of cols) {
      mainLayer.append(
        shape('rect', {
          class: 'lg-ad-dms-col-bg',
          x: c.cx - colW / 2,
          y: 30,
          width: colW,
          height: 240,
          rx: 10,
        }),
      );
      const hTxt = shape('text', { class: 'lg-ad-dms-col-head', x: c.cx, y: 46 });
      hTxt.textContent = c.title;
      mainLayer.append(hTxt);
    }

    // Base-60 bridge pills between columns
    const bridges = [
      { x: 380, label: "1°=60'" },
      { x: 500, label: "1'=60''" },
    ];
    for (const br of bridges) {
      mainLayer.append(
        shape('rect', { class: 'lg-ad-dms-bridge', x: br.x - 24, y: 36, width: 48, height: 19, rx: 9.5 }),
      );
      const bt = shape('text', { class: 'lg-ad-dms-bridge-txt', x: br.x, y: 45.5 });
      bt.textContent = br.label;
      mainLayer.append(bt);
    }

    const anim = state.dmsActiveAnim;

    const drawCell = (row, rowIdx, yCenter, isResult) => {
      const colData = [
        { key: 'deg', val: row.deg, old: row.oldDeg, unit: '°', cx: 320 },
        { key: 'min', val: row.min, old: row.oldMin, unit: "'", cx: 440 },
        { key: 'sec', val: row.sec, old: row.oldSec, unit: "''", cx: 560 },
      ];
      for (const cd of colData) {
        const cellId = `${row.id}-${cd.key}`;
        const g = shape('g', {});
        const isActive =
          anim !== null &&
          anim.rowIndex === rowIdx &&
          (anim.from === cd.key || (anim.to === cd.key && anim.t >= 0.65));
        const rect = shape('rect', {
          class: 'lg-ad-dms-cell',
          x: cd.cx - 42,
          y: yCenter - 20,
          width: 84,
          height: 40,
          rx: 9,
        });
        if (isActive) rect.setAttribute('data-active', 'true');
        if (isResult) rect.setAttribute('data-result', 'true');
        g.append(rect);

        if (cd.old !== null && cd.old !== cd.val) {
          const oldTxt = shape('text', { class: 'lg-ad-dms-old', x: cd.cx, y: yCenter - 11 });
          oldTxt.textContent = `${fmt(cd.old, 2)}${cd.unit}`;
          g.append(oldTxt);
          const valTxt = shape('text', { class: 'lg-ad-dms-val', x: cd.cx, y: yCenter + 5 });
          valTxt.textContent = `${fmt(cd.val, 2)}${cd.unit}`;
          g.append(valTxt);
        } else {
          const valTxt = shape('text', { class: 'lg-ad-dms-val', x: cd.cx, y: yCenter });
          valTxt.textContent = `${fmt(cd.val, 2)}${cd.unit}`;
          g.append(valTxt);
        }
        mainLayer.append(g);
        registerTarget(cellId, g, null);
      }
    };

    if (state.dmsMode === 'convert') {
      // Top decimal card
      const decVal = numOf(state.dmsDecimal, state.dmsMiniDeg);
      const decG = shape('g', {});
      const decRect = shape('rect', {
        class: 'lg-ad-dms-cell',
        x: 242,
        y: 72,
        width: 362,
        height: 44,
        rx: 10,
      });
      if (anim && (anim.action === 'toDms' || anim.action === 'toDec')) {
        decRect.setAttribute('data-active', 'true');
      }
      decG.append(decRect);
      mainLayer.append(decG);
      registerTarget('dms-decimal', decG, null);
      addChip({
        id: 'dms-decimal-chip',
        x: 423,
        y: 94,
        tone: 'blue',
        variant: 'plain',
        content: `$${fmt(decVal, 4)}^\\circ$`,
      });

      // Target DMS row
      const resRow = state.dmsResult ?? state.dmsRows[0] ?? { id: 'conv', deg: Math.floor(decVal), min: 0, sec: 0, oldDeg: null, oldMin: null, oldSec: null };
      drawCell(resRow, 0, 178, true);
    } else {
      // Vertical arithmetic board
      const ys = [92, 146];
      state.dmsRows.slice(0, 2).forEach((row, idx) => {
        drawCell(row, idx, ys[idx], false);
      });
      if (state.dmsRows.length >= 2) {
        const opTxt = shape('text', { class: 'lg-ad-dms-op', x: 248, y: 146 });
        opTxt.textContent = state.operator;
        mainLayer.append(opTxt);
      }
      mainLayer.append(
        shape('line', { class: 'lg-ad-dms-rule', x1: 238, y1: 178, x2: 610, y2: 178 }),
      );
      if (state.dmsResult) {
        drawCell(state.dmsResult, 2, 214, true);
      }
    }

    // Active 60fps flying borrow/carry/convert pill along quadratic Bezier arc
    if (anim && anim.pillLabel && anim.t > 0 && anim.t < 1) {
      const et = easeInOut(anim.t);
      const sx = anim.fromX;
      const sy = anim.fromY;
      const ex = anim.toX;
      const ey = anim.toY;
      const ctrlX = (sx + ex) / 2;
      const ctrlY = Math.min(sy, ey) - 56;
      fgLayer.append(
        shape('path', {
          class: 'lg-ad-dms-arc',
          d: `M ${f1(sx)} ${f1(sy)} Q ${f1(ctrlX)} ${f1(ctrlY)} ${f1(ex)} ${f1(ey)}`,
          'marker-end': `url(#${ctx.arrowId('amber')})`,
        }),
      );
      const fx = quad(sx, ctrlX, ex, et);
      const fy = quad(sy, ctrlY, ey, et);
      addChip({
        id: 'dms-fly-pill',
        x: fx,
        y: fy,
        tone: 'amber',
        variant: 'fly',
        content: anim.pillLabel,
      });
    }
  };

  /** Renders an angle sector + arc + right-angle square + equal-ticks + chip. */
  const drawAngleSector = (ctx, opts) => {
    const { layer, cx, cy, fromDeg, toDeg, radius, toneKey, label, rightAngle, equalTicks, progress, id, dashed } = opts;
    const tone = TONE[toneKey] ?? TONE.good;
    const p = clamp01(progress ?? 1);
    const curTo = lerp(fromDeg, toDeg, easeOut(p));
    const span = Math.abs(curTo - fromDeg);
    if (span < 0.3) return;

    const g = shape('g', {});
    const secD = arcPath(cx, cy, radius, fromDeg, curTo, true);
    const arcD = arcPath(cx, cy, radius, fromDeg, curTo, false);
    if (secD) g.append(shape('path', { class: 'lg-ad-sector', d: secD, fill: tone.fill }));
    if (arcD) {
      g.append(
        shape('path', {
          class: dashed ? 'lg-ad-arc-dashed' : 'lg-ad-arc',
          d: arcD,
          stroke: tone.stroke,
        }),
      );
    }
    if (rightAngle && Math.abs(span - 90) < 0.9) {
      g.append(
        shape('path', {
          class: 'lg-ad-right-angle',
          d: rightAnglePath(cx, cy, fromDeg, curTo, Math.min(15, radius * 0.32)),
          stroke: tone.stroke,
        }),
      );
    }
    const midDeg = (fromDeg + curTo) / 2;
    if (equalTicks > 0) {
      g.append(
        shape('path', {
          class: 'lg-ad-equal-tick',
          d: equalTicksPaths(cx, cy, radius, midDeg, equalTicks),
          stroke: tone.stroke,
        }),
      );
    }
    layer.append(g);

    let chip = null;
    if (label !== undefined && label !== null && label !== '' && p > 0.25) {
      const resolvedLabel =
        typeof label === 'string' ? label.replace('{deg}', fmt(span, 0)) : label;
      const chipPos = polar(cx, cy, radius + 20, midDeg);
      chip = ctx.addChip({
        id,
        x: chipPos.x,
        y: chipPos.y,
        tone: toneKey,
        ghost: dashed === true,
        content: resolvedLabel,
      });
    }
    if (id) ctx.registerTarget(id, g, chip);
  };

  /** Mode 2: Rays, bounce walls, live linked bisectors/trisectors, freezes & ghosts. */
  const renderRays = (ctx) => {
    const { state, ghostLayer, mainLayer, fgLayer, addChip, registerTarget } = ctx;
    const geom = raysGeometry(state);
    const { cx, cy, r, isFull } = geom;
    drawProtractor(mainLayer, cx, cy, r, isFull);

    const rayMap = resolveRayMap(state, null);

    // Draw bounce wall markers on any ray bounds
    const drawnBounds = new Set();
    for (const ray of state.rays) {
      if (!ray.bounds) continue;
      for (const bd of ray.bounds) {
        const key = bd.toFixed(1);
        if (drawnBounds.has(key)) continue;
        drawnBounds.add(key);
        const p1 = polar(cx, cy, r - 12, bd);
        const p2 = polar(cx, cy, r + 6, bd);
        mainLayer.append(
          shape('line', {
            class: 'lg-ad-bound-wall',
            x1: f1(p1.x),
            y1: f1(p1.y),
            x2: f1(p2.x),
            y2: f1(p2.y),
          }),
        );
      }
    }

    // Stamped multi-moment freeze ghosts (side-margin callouts so they never collide with ray tips)
    let leftFreezeIdx = 0;
    let rightFreezeIdx = 0;
    for (const f of state.freezes) {
      if (!f.stamped) continue;
      const fMap = resolveRayMap(state, f.t);
      const tone = TONE[f.tone] ?? TONE.amber;
      const g = shape('g', {});
      const targetRayIds = f.rayIds ?? state.rays.filter((rItem) => rItem.omega !== 0).map((rItem) => rItem.id);
      let anchorDeg = null;
      let anchorTip = null;
      for (const rid of targetRayIds) {
        const fDeg = fMap.get(rid);
        if (fDeg === undefined) continue;
        const tip = polar(cx, cy, r - 10, fDeg);
        if (anchorDeg === null) {
          anchorDeg = fDeg;
          anchorTip = tip;
        }
        g.append(
          shape('line', {
            class: 'lg-ad-ray-freeze',
            x1: cx,
            y1: cy,
            x2: f1(tip.x),
            y2: f1(tip.y),
            stroke: tone.stroke,
          }),
        );
        g.append(
          shape('circle', {
            cx: f1(tip.x),
            cy: f1(tip.y),
            r: 3.2,
            fill: tone.stroke,
            opacity: 0.72,
          }),
        );
      }
      let chip = null;
      if (anchorDeg !== null && anchorTip !== null && f.label) {
        const onLeft = Math.cos((anchorDeg * Math.PI) / 180) < 0;
        const idx = onLeft ? leftFreezeIdx++ : rightFreezeIdx++;
        const sideX = onLeft ? 92 : VW - 92;
        const sideY = 44 + idx * 36;
        g.append(
          shape('line', {
            class: 'lg-ad-ray-freeze',
            x1: f1(anchorTip.x),
            y1: f1(anchorTip.y),
            x2: f1(sideX + (onLeft ? 58 : -58)),
            y2: f1(sideY),
            stroke: tone.stroke,
            opacity: 0.5,
          }),
        );
        chip = addChip({
          id: f.id,
          x: sideX,
          y: sideY,
          tone: f.tone,
          ghost: true,
          pop: f.justStamped,
          content: f.label,
        });
      }
      ghostLayer.append(g);
      registerTarget(f.id, g, chip);
    }

    // Same-side / opposite-side ghost overlays (dial.ghost)
    for (const gh of state.ghosts) {
      if (!gh.revealed) continue;
      const tone = TONE[gh.tone] ?? TONE.teal;
      const g = shape('g', {});
      const len = (r - 8) * easeOut(clamp01(gh.progress));
      const tip = polar(cx, cy, len, gh.deg);
      g.append(
        shape('line', {
          class: 'lg-ad-ray-ghost',
          x1: cx,
          y1: cy,
          x2: f1(tip.x),
          y2: f1(tip.y),
          stroke: tone.stroke,
          'marker-end': `url(#${ctx.arrowId(gh.tone)})`,
        }),
      );
      if (gh.arcFromDeg !== null) {
        drawAngleSector(ctx, {
          layer: ghostLayer,
          cx,
          cy,
          fromDeg: gh.arcFromDeg,
          toDeg: gh.deg,
          radius: gh.arcRadius,
          toneKey: gh.tone,
          label: gh.arcLabel,
          rightAngle: true,
          equalTicks: 0,
          progress: gh.progress,
          id: `${gh.id}-arc`,
          dashed: true,
        });
      }
      ghostLayer.append(g);
      let chip = null;
      if (gh.label && gh.progress > 0.35) {
        const cp = polar(cx, cy, r + 14, gh.deg);
        chip = addChip({
          id: gh.id,
          x: cp.x,
          y: cp.y,
          tone: gh.tone,
          ghost: true,
          pop: gh.justPopped,
          content: gh.label,
        });
      }
      registerTarget(gh.id, g, chip);
    }

    // Angle sectors (both static and live-linked to rays/bisectors!)
    for (const ang of state.angles) {
      const a1 = ang.fromRay ? rayMap.get(ang.fromRay) : ang.fromDeg;
      const a2 = ang.toRay ? rayMap.get(ang.toRay) : ang.toDeg;
      if (a1 === null || a1 === undefined || a2 === null || a2 === undefined) continue;
      drawAngleSector(ctx, {
        layer: mainLayer,
        cx,
        cy,
        fromDeg: a1,
        toDeg: a2,
        radius: ang.radius,
        toneKey: ang.tone,
        label: ang.label,
        rightAngle: ang.rightAngle,
        equalTicks: ang.equalTicks,
        progress: ang.progress,
        id: ang.id,
        dashed: false,
      });
    }

    // Live linked bisector / 1:k trisector rays
    state.bisectors.forEach((b, bIdx) => {
      const bDeg = rayMap.get(b.id);
      if (bDeg === undefined) return;
      const a1 = typeof b.fromRay === 'number' ? b.fromRay : (rayMap.get(text(b.fromRay)) ?? 0);
      const a2 = typeof b.toRay === 'number' ? b.toRay : (rayMap.get(text(b.toRay)) ?? 0);
      const tone = TONE[b.tone] ?? TONE.teal;
      const g = shape('g', {});
      const len = r - 12;
      const tip = polar(cx, cy, len, bDeg);
      g.append(
        shape('line', {
          class: 'lg-ad-ray-bisector',
          x1: cx,
          y1: cy,
          x2: f1(tip.x),
          y2: f1(tip.y),
          stroke: tone.stroke,
          'marker-end': `url(#${ctx.arrowId(b.tone)})`,
        }),
      );
      // Equal-angle tick marks on the two sub-arcs when bisecting (ratio ≈ 0.5)
      if (b.showTicks && Math.abs(b.ratio - 0.5) < 0.02 && Math.abs(a2 - a1) > 8) {
        const subR = 34 + bIdx * 10;
        const tickCount = bIdx % 2 === 0 ? 1 : 2;
        const d1 = arcPath(cx, cy, subR, a1, bDeg, false);
        const d2 = arcPath(cx, cy, subR, bDeg, a2, false);
        if (d1) g.append(shape('path', { class: 'lg-ad-arc-dashed', d: d1, stroke: tone.stroke }));
        if (d2) g.append(shape('path', { class: 'lg-ad-arc-dashed', d: d2, stroke: tone.stroke }));
        g.append(
          shape('path', {
            class: 'lg-ad-equal-tick',
            d: equalTicksPaths(cx, cy, subR, (a1 + bDeg) / 2, tickCount),
            stroke: tone.stroke,
          }),
        );
        g.append(
          shape('path', {
            class: 'lg-ad-equal-tick',
            d: equalTicksPaths(cx, cy, subR, (bDeg + a2) / 2, tickCount),
            stroke: tone.stroke,
          }),
        );
      }
      fgLayer.append(g);
      let chip = null;
      if (b.label) {
        const cp = polar(cx, cy, r + 15, bDeg);
        chip = addChip({ id: b.id, x: cp.x, y: cp.y, tone: b.tone, content: b.label });
      }
      registerTarget(b.id, g, chip);
    });

    // Primary rays
    for (const ray of state.rays) {
      const tone = TONE[ray.tone] ?? TONE.blue;
      const len = ray.length ?? r - 4;
      const tip = polar(cx, cy, len, ray.deg);
      const g = shape('g', {});
      const lineAttrs = {
        class: ray.fixed ? 'lg-ad-ray-fixed' : 'lg-ad-ray',
        x1: cx,
        y1: cy,
        x2: f1(tip.x),
        y2: f1(tip.y),
        stroke: tone.stroke,
      };
      if (ray.style !== 'segment') {
        lineAttrs['marker-end'] = `url(#${ctx.arrowId(ray.tone)})`;
      }
      g.append(shape('line', lineAttrs));
      if (ray.style === 'line') {
        const opp = polar(cx, cy, len * 0.72, ray.deg + 180);
        g.append(
          shape('line', {
            class: 'lg-ad-ray-fixed',
            x1: cx,
            y1: cy,
            x2: f1(opp.x),
            y2: f1(opp.y),
            stroke: tone.stroke,
          }),
        );
      }
      fgLayer.append(g);
      let chip = null;
      if (ray.label) {
        const cp = polar(cx, cy, len + 18, ray.deg);
        chip = addChip({ id: ray.id, x: cp.x, y: cp.y, tone: ray.tone, content: ray.label });
      }
      registerTarget(ray.id, g, chip);
    }

    // Center vertex O
    const vG = shape('g', {});
    vG.append(shape('circle', { class: 'lg-ad-vertex-dot', cx, cy, r: 5.5 }));
    fgLayer.append(vG);
    const vChip = addChip({
      id: 'vertex',
      x: cx,
      y: isFull ? cy + 20 : cy + 22,
      tone: 'ink',
      variant: 'plain',
      content: `$${geom.label}$`,
    });
    registerTarget('vertex', vG, vChip);
  };

  /** Mode 3: Navigation bearing compass (N/S/E/W axes, meridian sectors, cross-quadrant angles). */
  const renderCompass = (ctx) => {
    const { state, ghostLayer, mainLayer, fgLayer, addChip, registerTarget } = ctx;
    const cx = 320;
    const cy = 152;
    const r = 104;

    mainLayer.append(shape('circle', { class: 'lg-ad-dial-face', cx, cy, r }));
    mainLayer.append(shape('circle', { class: 'lg-ad-dial-inner-ring', cx, cy, r: r * 0.56 }));

    // Degree ring ticks
    for (let deg = 0; deg < 360; deg += 5) {
      const isMajor = deg % 30 === 0;
      const isMid = !isMajor && deg % 15 === 0;
      const len = isMajor ? 9 : isMid ? 6 : 3.5;
      const p1 = polar(cx, cy, r - len, deg);
      const p2 = polar(cx, cy, r, deg);
      mainLayer.append(
        shape('line', {
          class: isMajor ? 'lg-ad-tick-major' : isMid ? 'lg-ad-tick-mid' : 'lg-ad-tick-minor',
          x1: f1(p1.x),
          y1: f1(p1.y),
          x2: f1(p2.x),
          y2: f1(p2.y),
        }),
      );
    }

    // Cardinal N/S/E/W axes + subtle compass star
    const axisLen = r + 14;
    mainLayer.append(
      shape('line', {
        class: 'lg-ad-compass-axis',
        x1: cx,
        y1: cy + axisLen,
        x2: cx,
        y2: cy - axisLen,
        'marker-end': `url(#${ctx.arrowId('ink')})`,
      }),
    );
    mainLayer.append(
      shape('line', {
        class: 'lg-ad-compass-axis',
        x1: cx - axisLen,
        y1: cy,
        x2: cx + axisLen,
        y2: cy,
        'marker-end': `url(#${ctx.arrowId('ink')})`,
      }),
    );
    // Subtle 4-point compass star at center
    const starPts = [];
    for (let i = 0; i < 8; i++) {
      const sr = i % 2 === 0 ? 18 : 6;
      const pt = polar(cx, cy, sr, 90 - i * 45);
      starPts.push(`${f1(pt.x)},${f1(pt.y)}`);
    }
    mainLayer.append(shape('polygon', { class: 'lg-ad-compass-star', points: starPts.join(' ') }));

    const cardinals = [
      { id: 'dir-N', x: cx, y: cy - r - 25, label: '北 N' },
      { id: 'dir-S', x: cx, y: cy + r + 24, label: '南 S' },
      { id: 'dir-E', x: cx + r + 30, y: cy, label: '东 E' },
      { id: 'dir-W', x: cx - r - 30, y: cy, label: '西 W' },
    ];
    for (const c of cardinals) {
      addChip({ id: c.id, x: c.x, y: c.y, tone: 'ink', variant: 'plain', content: c.label });
    }

    const vecMap = new Map();
    state.vectors.forEach((v) => vecMap.set(v.id, v.currentDeg));

    // Highlighted cross-quadrant angle sectors (dial.angle)
    for (const ang of state.angles) {
      let a1 = ang.fromVector ? vecMap.get(ang.fromVector) : ang.fromDeg;
      let a2 = ang.toVector ? vecMap.get(ang.toVector) : ang.toDeg;
      if (a1 === null || a1 === undefined || a2 === null || a2 === undefined) continue;
      if (ang.dir === 'auto' && ang.fromVector && ang.toVector) {
        a2 = a1 + shortestDelta(a1, a2);
      }
      drawAngleSector(ctx, {
        layer: mainLayer,
        cx,
        cy,
        fromDeg: a1,
        toDeg: a2,
        radius: ang.radius,
        toneKey: ang.tone,
        label: ang.label,
        rightAngle: ang.rightAngle,
        equalTicks: ang.equalTicks,
        progress: ang.progress,
        id: ang.id,
        dashed: false,
      });
    }

    // Ghost bearings (dial.ghost)
    for (const gh of state.ghosts) {
      if (!gh.revealed) continue;
      const tone = TONE[gh.tone] ?? TONE.amber;
      const tip = polar(cx, cy, r - 12, gh.deg);
      const g = shape('g', {});
      g.append(
        shape('line', {
          class: 'lg-ad-ray-ghost',
          x1: cx,
          y1: cy,
          x2: f1(tip.x),
          y2: f1(tip.y),
          stroke: tone.stroke,
          'marker-end': `url(#${ctx.arrowId(gh.tone)})`,
        }),
      );
      ghostLayer.append(g);
      let chip = null;
      if (gh.label) {
        const cp = polar(cx, cy, r + 16, gh.deg);
        chip = addChip({ id: gh.id, x: cp.x, y: cp.y, tone: gh.tone, ghost: true, content: gh.label });
      }
      registerTarget(gh.id, g, chip);
    }

    // Bearing vectors + meridian sectors
    state.vectors.forEach((v, idx) => {
      const tone = TONE[v.tone] ?? TONE.blue;
      const mDeg = meridianMathDeg(v.from);
      const delta = shortestDelta(mDeg, v.currentDeg);
      if (v.showMeridianArc && Math.abs(delta) > 0.5) {
        const mr = 42 + (idx % 2) * 14;
        const secD = arcPath(cx, cy, mr, mDeg, mDeg + delta, true);
        const arcD = arcPath(cx, cy, mr, mDeg, mDeg + delta, false);
        if (secD) mainLayer.append(shape('path', { class: 'lg-ad-sector', d: secD, fill: tone.fill }));
        if (arcD) mainLayer.append(shape('path', { class: 'lg-ad-arc', d: arcD, stroke: tone.stroke }));
      }
      const tip = polar(cx, cy, v.length, v.currentDeg);
      const g = shape('g', {});
      g.append(
        shape('line', {
          class: 'lg-ad-ray',
          x1: cx,
          y1: cy,
          x2: f1(tip.x),
          y2: f1(tip.y),
          stroke: tone.stroke,
          'marker-end': `url(#${ctx.arrowId(v.tone)})`,
        }),
      );
      fgLayer.append(g);

      // Place endpoint + bearing chip neatly outside the compass ring
      const outPos = polar(cx, cy, r + 24, v.currentDeg);
      const isRight = Math.cos(v.currentDeg * DEG2RAD) >= 0;
      const chipX = clamp(outPos.x + (isRight ? 36 : -36), 88, VW - 88);
      const chipY = clamp(outPos.y, 34, VH - 34);
      const lbl = v.label && v.bearingLabel ? `${v.label} · ${v.bearingLabel}` : v.label || v.bearingLabel;
      const chip = lbl
        ? addChip({ id: v.id, x: chipX, y: chipY, tone: v.tone, content: lbl })
        : null;
      registerTarget(v.id, g, chip);
    });

    const oG = shape('g', {});
    oG.append(shape('circle', { class: 'lg-ad-vertex-dot', cx, cy, r: 5 }));
    fgLayer.append(oG);
    registerTarget('origin', oG, null);
  };

  /** Mode 4: Analog clock dial with true 0.5°/min hour & 6°/min minute hand chase + freeze sectors. */
  const renderClock = (ctx) => {
    const { state, ghostLayer, mainLayer, fgLayer, addChip, registerTarget } = ctx;
    const cx = 320;
    const cy = 150;
    const r = 112;

    // Bezel & dial face
    mainLayer.append(shape('circle', { class: 'lg-ad-clock-bezel', cx, cy, r }));
    mainLayer.append(shape('circle', { class: 'lg-ad-dial-inner-ring', cx, cy, r: r * 0.62 }));

    // 60 minute ticks & 12 hour ticks + numerals
    for (let i = 0; i < 60; i++) {
      const deg = 90 - i * 6;
      const isHour = i % 5 === 0;
      const p1 = polar(cx, cy, r - (isHour ? 11 : 5.5), deg);
      const p2 = polar(cx, cy, r - 2, deg);
      mainLayer.append(
        shape('line', {
          class: isHour ? 'lg-ad-tick-major' : 'lg-ad-tick-minor',
          x1: f1(p1.x),
          y1: f1(p1.y),
          x2: f1(p2.x),
          y2: f1(p2.y),
        }),
      );
      if (isHour) {
        const hourNum = i === 0 ? 12 : i / 5;
        const np = polar(cx, cy, r - 22, deg);
        const nt = shape('text', { class: 'lg-ad-clock-num', x: f1(np.x), y: f1(np.y) });
        nt.textContent = String(hourNum);
        mainLayer.append(nt);
      }
    }

    // Swept motion trail arcs when chasing
    if (state.showTrails && Math.abs(state.timeMin - state.clockStartMin) > 0.2) {
      const deltaMin = state.timeMin - state.clockStartMin;
      const hStart = 90 - state.clockStartMin * 0.5;
      const mStart = 90 - state.clockStartMin * 6;
      const hTrail = arcPath(cx, cy, r * 0.44, hStart, hStart - deltaMin * 0.5, false);
      const mTrail = arcPath(cx, cy, r * 0.72, mStart, mStart - clamp(deltaMin * 6, -355, 355), false);
      if (hTrail) mainLayer.append(shape('path', { class: 'lg-ad-clock-trail', d: hTrail, stroke: TONE.ink.stroke }));
      if (mTrail) mainLayer.append(shape('path', { class: 'lg-ad-clock-trail', d: mTrail, stroke: TONE.blue.stroke }));
    }

    // Stamped pre-overtake / post-overtake multi-solution freeze sectors
    const stampedFreezes = state.freezes.filter((f) => f.stamped);
    stampedFreezes.forEach((f, idx) => {
      const fMin = f.atMin !== null ? f.atMin : f.t;
      const fh = clockHandDegs(fMin);
      const sd = shortestDelta(fh.hourDeg, fh.minDeg);
      const tone = TONE[f.tone] ?? TONE.good;
      const fR = 54 + (idx % 2) * 14;
      const g = shape('g', {});
      const secD = arcPath(cx, cy, fR, fh.hourDeg, fh.hourDeg + sd, true);
      const arcD = arcPath(cx, cy, fR, fh.hourDeg, fh.hourDeg + sd, false);
      if (secD) g.append(shape('path', { class: 'lg-ad-sector', d: secD, fill: tone.fill }));
      if (arcD) g.append(shape('path', { class: 'lg-ad-arc-dashed', d: arcD, stroke: tone.stroke }));

      const hTip = polar(cx, cy, 56, fh.hourDeg);
      const mTip = polar(cx, cy, 80, fh.minDeg);
      g.append(
        shape('line', {
          class: 'lg-ad-clock-hand-ghost',
          x1: cx,
          y1: cy,
          x2: f1(hTip.x),
          y2: f1(hTip.y),
          stroke: tone.stroke,
        }),
      );
      g.append(
        shape('line', {
          class: 'lg-ad-clock-hand-ghost',
          x1: cx,
          y1: cy,
          x2: f1(mTip.x),
          y2: f1(mTip.y),
          stroke: tone.stroke,
        }),
      );
      ghostLayer.append(g);

      let chip = null;
      if (f.label) {
        const midDeg = fh.hourDeg + sd / 2;
        const onRight = Math.cos(midDeg * DEG2RAD) >= 0;
        const sideX = onRight ? cx + r + 88 : cx - r - 88;
        const sideY = clamp(cy - Math.sin(midDeg * DEG2RAD) * 76 + (idx % 2 === 0 ? -10 : 14), 48, VH - 48);
        // Subtle leader line from freeze arc midpoint to chip
        const arcPt = polar(cx, cy, r + 4, midDeg);
        ghostLayer.append(
          shape('line', {
            class: 'lg-ad-ray-freeze',
            x1: f1(arcPt.x),
            y1: f1(arcPt.y),
            x2: f1(sideX + (onRight ? -46 : 46)),
            y2: f1(sideY),
            stroke: tone.stroke,
          }),
        );
        chip = addChip({
          id: f.id,
          x: sideX,
          y: sideY,
          tone: f.tone,
          ghost: true,
          pop: f.justStamped,
          content: f.label,
        });
      }
      registerTarget(f.id, g, chip);
    });

    // Ghost clock solutions via dial.ghost
    for (const gh of state.ghosts) {
      if (!gh.revealed || gh.atMin === null) continue;
      const fh = clockHandDegs(gh.atMin);
      const sd = shortestDelta(fh.hourDeg, fh.minDeg);
      drawAngleSector(ctx, {
        layer: ghostLayer,
        cx,
        cy,
        fromDeg: fh.hourDeg,
        toDeg: fh.hourDeg + sd,
        radius: 62,
        toneKey: gh.tone,
        label: gh.label,
        rightAngle: true,
        equalTicks: 0,
        progress: gh.progress,
        id: gh.id,
        dashed: true,
      });
    }

    // Current hour & minute hands
    const cur = clockHandDegs(state.timeMin);
    const curSd = shortestDelta(cur.hourDeg, cur.minDeg);

    // Live hand-gap sector
    if (state.showHandGap && Math.abs(curSd) > 0.6) {
      const gapLabel = state.hideClock || state.hideReadout ? '' : `$${fmt(cur.gap, 1)}^\\circ$`;
      drawAngleSector(ctx, {
        layer: mainLayer,
        cx,
        cy,
        fromDeg: cur.hourDeg,
        toDeg: cur.hourDeg + curSd,
        radius: 44,
        toneKey: Math.abs(cur.gap - 90) < 1 ? 'good' : 'blue',
        label: gapLabel,
        rightAngle: true,
        equalTicks: 0,
        progress: 1,
        id: 'clock-gap',
        dashed: false,
      });
    }

    // Explicit dial.angle sectors on clock
    for (const ang of state.angles) {
      const a1 = ang.fromDeg !== null ? ang.fromDeg : cur.hourDeg;
      const a2 = ang.toDeg !== null ? ang.toDeg : cur.hourDeg + curSd;
      drawAngleSector(ctx, {
        layer: mainLayer,
        cx,
        cy,
        fromDeg: a1,
        toDeg: a2,
        radius: ang.radius,
        toneKey: ang.tone,
        label: ang.label,
        rightAngle: ang.rightAngle,
        equalTicks: ang.equalTicks,
        progress: ang.progress,
        id: ang.id,
        dashed: false,
      });
    }

    // Hour hand (0.5°/min)
    const hTip = polar(cx, cy, 58, cur.hourDeg);
    const hG = shape('g', {});
    hG.append(
      shape('line', {
        class: 'lg-ad-clock-hand-hour',
        x1: cx,
        y1: cy,
        x2: f1(hTip.x),
        y2: f1(hTip.y),
        stroke: TONE.ink.stroke,
      }),
    );
    fgLayer.append(hG);
    registerTarget('hour-hand', hG, null);

    // Minute hand (6°/min)
    const mTip = polar(cx, cy, 86, cur.minDeg);
    const mG = shape('g', {});
    mG.append(
      shape('line', {
        class: 'lg-ad-clock-hand-min',
        x1: cx,
        y1: cy,
        x2: f1(mTip.x),
        y2: f1(mTip.y),
        stroke: TONE.blue.stroke,
        'marker-end': `url(#${ctx.arrowId('blue')})`,
      }),
    );
    fgLayer.append(mG);
    registerTarget('minute-hand', mG, null);

    // Optional speed legend chips on left side only when explicitly requested
    if (state.showSpeeds) {
      addChip({
        id: 'speed-min',
        x: 96,
        y: 62,
        tone: 'blue',
        variant: 'tag',
        content: '分针 $6^\\circ/\\text{分}$',
      });
      addChip({
        id: 'speed-hour',
        x: 96,
        y: 98,
        tone: 'ink',
        variant: 'tag',
        content: '时针 $0.5^\\circ/\\text{分}$',
      });
    }

    // Center jewel
    fgLayer.append(shape('circle', { class: 'lg-ad-clock-jewel', cx, cy, r: 5.5 }));
  };

  /** Builds SVG path with even-odd inner cutout for a realistic translucent drafting set square. */
  const setSquarePath = (cx, cy, geom) => {
    const p0 = { x: cx, y: cy };
    const p1 = polar(cx, cy, geom.len1, geom.a1);
    const p2 = polar(cx, cy, geom.len2, geom.a2);
    // Inset inner cutout triangle toward centroid
    const gx = (p0.x + p1.x + p2.x) / 3;
    const gy = (p0.y + p1.y + p2.y) / 3;
    const shrink = 0.54;
    const i0 = { x: lerp(gx, p0.x, shrink), y: lerp(gy, p0.y, shrink) };
    const i1 = { x: lerp(gx, p1.x, shrink), y: lerp(gy, p1.y, shrink) };
    const i2 = { x: lerp(gx, p2.x, shrink), y: lerp(gy, p2.y, shrink) };
    const outer = `M ${f1(p0.x)} ${f1(p0.y)} L ${f1(p1.x)} ${f1(p1.y)} L ${f1(p2.x)} ${f1(p2.y)} Z`;
    const inner = `M ${f1(i0.x)} ${f1(i0.y)} L ${f1(i1.x)} ${f1(i1.y)} L ${f1(i2.x)} ${f1(i2.y)} Z`;
    return { d: `${outer} ${inner}`, p1, p2, gx, gy };
  };

  const resolveSetSquareAngle = (ang, geoms) => {
    if (ang.role && geoms.length >= 2) {
      const g0 = geoms[0];
      const g1 = geoms[1];
      if (ang.role === 'overlap') {
        const ovLo = Math.max(g0.lo, g1.lo);
        const ovHi = Math.min(g0.hi, g1.hi);
        return ovHi > ovLo + 0.5 ? [ovLo, ovHi] : null;
      }
      if (ang.role === 'outer-left') {
        const loA = Math.min(g0.lo, g1.lo);
        const loB = Math.max(g0.lo, g1.lo);
        return loB > loA + 0.5 ? [loA, loB] : null;
      }
      if (ang.role === 'outer-right') {
        const hiA = Math.min(g0.hi, g1.hi);
        const hiB = Math.max(g0.hi, g1.hi);
        return hiB > hiA + 0.5 ? [hiA, hiB] : null;
      }
      if (ang.role === 'total') {
        return [Math.min(g0.lo, g1.lo), Math.max(g0.hi, g1.hi)];
      }
    }
    if (ang.fromDeg !== null && ang.toDeg !== null) return [ang.fromDeg, ang.toDeg];
    return null;
  };

  /** Mode 5: Translucent 30°-60°-90° and 45°-45°-90° drafting set squares around common vertex O. */
  const renderSetSquare = (ctx) => {
    const { state, ghostLayer, mainLayer, fgLayer, addChip, registerTarget } = ctx;
    const cx = state.vertex ? state.vertex.x : 320;
    const cy = state.vertex ? state.vertex.y : 214;
    const vLabel = state.vertex ? state.vertex.label || 'O' : 'O';

    drawProtractor(mainLayer, cx, cy, 154, false);

    // Ghost set-square outlines (dial.ghost)
    for (const gh of state.ghosts) {
      if (!gh.revealed) continue;
      const gGeom = setSquareGeom({
        variant: gh.variant || '45-45-90',
        corner: gh.corner,
        deg: gh.deg,
        flip: gh.flip,
        size: gh.size,
      });
      const built = setSquarePath(cx, cy, gGeom);
      const tone = TONE[gh.tone] ?? TONE.amber;
      const g = shape('g', {});
      g.append(
        shape('path', {
          class: 'lg-ad-setsquare-ghost',
          d: built.d,
          fill: tone.fill,
          stroke: tone.stroke,
        }),
      );
      ghostLayer.append(g);
      let chip = null;
      if (gh.label) {
        chip = addChip({ id: gh.id, x: built.gx, y: built.gy, tone: gh.tone, ghost: true, content: gh.label });
      }
      registerTarget(gh.id, g, chip);
    }

    const geoms = state.squares.map(setSquareGeom);

    // Draw translucent drafting set squares
    state.squares.forEach((sq, idx) => {
      const geom = geoms[idx];
      const built = setSquarePath(cx, cy, geom);
      const tone = TONE[sq.tone] ?? TONE.blue;
      const g = shape('g', {});

      g.append(
        shape('path', {
          class: 'lg-ad-setsquare-body',
          d: built.d,
          fill: tone.fill,
          stroke: tone.stroke,
        }),
      );

      // Subtle ruler ticks along leg 1
      const tickCount = 8;
      const perpX = Math.cos((geom.a1 + (sq.flip ? -90 : 90)) * DEG2RAD);
      const perpY = -Math.sin((geom.a1 + (sq.flip ? -90 : 90)) * DEG2RAD);
      for (let i = 1; i < tickCount; i++) {
        const dist = (geom.len1 * i) / tickCount;
        const p = polar(cx, cy, dist, geom.a1);
        const tl = i % 2 === 0 ? 7 : 4;
        g.append(
          shape('line', {
            class: 'lg-ad-setsquare-tick',
            x1: f1(p.x),
            y1: f1(p.y),
            x2: f1(p.x + perpX * tl),
            y2: f1(p.y + perpY * tl),
            stroke: tone.stroke,
          }),
        );
      }

      // Corner right-angle marker at vertex O when corner is 90°
      if (Math.abs(geom.corner - 90) < 0.5) {
        g.append(
          shape('path', {
            class: 'lg-ad-right-angle',
            d: rightAnglePath(cx, cy, geom.a1, geom.a2, 13 + idx * 3),
            stroke: tone.stroke,
          }),
        );
      }

      mainLayer.append(g);

      // Endpoint vertex chips along leg1 and leg2
      if (sq.legLabels[0]) {
        const lp1 = polar(cx, cy, geom.len1 + 15, geom.a1);
        addChip({ id: `${sq.id}-leg1`, x: lp1.x, y: lp1.y, tone: sq.tone, variant: 'plain', content: sq.legLabels[0] });
      }
      if (sq.legLabels[1]) {
        const lp2 = polar(cx, cy, geom.len2 + 15, geom.a2);
        addChip({ id: `${sq.id}-leg2`, x: lp2.x, y: lp2.y, tone: sq.tone, variant: 'plain', content: sq.legLabels[1] });
      }
      let chip = null;
      if (sq.label) {
        chip = addChip({ id: sq.id, x: built.gx, y: built.gy, tone: sq.tone, variant: 'tag', content: sq.label });
      }
      registerTarget(sq.id, g, chip);
    });

    // Dynamic overlap / outer equal / total angle sectors
    for (const ang of state.angles) {
      const span = resolveSetSquareAngle(ang, geoms);
      if (!span) continue;
      drawAngleSector(ctx, {
        layer: fgLayer,
        cx,
        cy,
        fromDeg: span[0],
        toDeg: span[1],
        radius: ang.radius,
        toneKey: ang.tone,
        label: ang.label,
        rightAngle: ang.rightAngle,
        equalTicks: ang.equalTicks,
        progress: ang.progress,
        id: ang.id,
        dashed: false,
      });
    }

    // Common vertex O
    const vG = shape('g', {});
    vG.append(shape('circle', { class: 'lg-ad-vertex-dot', cx, cy, r: 5.5 }));
    fgLayer.append(vG);
    const vChip = addChip({
      id: 'vertex',
      x: cx,
      y: cy + 22,
      tone: 'ink',
      variant: 'plain',
      content: `$${vLabel}$`,
    });
    registerTarget('vertex', vG, vChip);
  };

  /* ======================= Component Class ======================= */

  class AngleDial extends LessonComponents.Base {
    constructor(holder, input, env) {
      super();
      this.uid = ++instanceCounter;
      this.practiceMode = record(env)['mode'] === 'practice';
      this.viewLimits = null;
      this.animToken = 0;
      this.rafId = null;
      this.timers = new Set();
      this.animResolve = null;
      this.idElements = new Map();
      this.chipElements = new Map();
      this.lastTitle = null;
      this.lastBadge = null;
      this.lastReadoutKey = null;
      this.lastCaptionKey = null;

      this.state = parseIntoState(defaultState(), input);

      this.root = element('section', 'lg-ad');
      this.root.setAttribute('aria-label', '动态角与旋转仪表板');
      this.root.dataset['mode'] = this.practiceMode ? 'practice' : 'lecture';

      this.headEl = element('header', 'lg-ad-head');
      this.headLeftEl = element('div', 'lg-ad-head-left');
      this.titleEl = element('span', 'lg-ad-title');
      this.badgeEl = element('span', 'lg-ad-badge');
      this.readoutEl = element('div', 'lg-ad-readout');
      this.headLeftEl.append(this.titleEl, this.badgeEl);
      this.headEl.append(this.headLeftEl, this.readoutEl);

      const stageEl = element('div', 'lg-ad-stage');
      const canvasEl = element('div', 'lg-ad-canvas');
      this.svgEl = shape('svg', {
        class: 'lg-ad-svg',
        viewBox: `0 0 ${VW} ${VH}`,
        preserveAspectRatio: 'xMidYMid meet',
        role: 'img',
        'aria-label': '角与旋转仪表图形',
      });
      this.chipsEl = element('div', 'lg-ad-chips');
      canvasEl.append(this.svgEl, this.chipsEl);
      stageEl.append(canvasEl);

      this.captionEl = element('div', 'lg-ad-caption');
      this.root.append(this.headEl, stageEl, this.captionEl);

      const defsEl = arrowDefs(
        Object.entries(TONE).map(([k, v]) => [this.arrowId(k), v.stroke]),
        { width: 6, height: 6, refX: 7.5, refY: 5 },
      );
      this.bgLayer = shape('g', { class: 'lg-ad-layer-bg' });
      this.ghostLayer = shape('g', { class: 'lg-ad-layer-ghost' });
      this.mainLayer = shape('g', { class: 'lg-ad-layer-main' });
      this.fgLayer = shape('g', { class: 'lg-ad-layer-fg' });
      this.svgEl.append(defsEl, this.bgLayer, this.ghostLayer, this.mainLayer, this.fgLayer);

      this.drawGrid();
      TeachPaper.mount(holder, this.root);
      this.call = this.buildCommands();
      this.render();
    }

    buildCommands() {
      return TeachPaper.commands('angle-dial', {
        'dial.load': (v) => this.cmdLoad(v),
        'dial.set': (v) => this.cmdSet(v),
        'dial.dmsStep': (v, hurry) => this.cmdDmsStep(v, hurry),
        'dial.rotate': (v, hurry) => this.cmdRotate(v, hurry),
        'dial.ghost': (v, hurry) => this.cmdGhost(v, hurry),
        'dial.angle': (v, hurry) => this.cmdAngle(v, hurry),
        'point.highlight': (v) => this.cmdHighlight(v),
        'point.spotlight': (v) => this.cmdSpotlight(v),
        'point.clear': () => this.cmdClearPoint(),
        'positions.rect': (v) => this.cmdRect(v),
      });
    }

    arrowId(toneKey) {
      return `lg-ad-${this.uid}-arr-${toneKey}`;
    }

    drawGrid() {
      this.bgLayer.replaceChildren();
      for (let x = 32; x < VW; x += 32) {
        this.bgLayer.append(shape('line', { class: 'lg-ad-grid-line', x1: x, y1: 0, x2: x, y2: VH }));
      }
      for (let y = 32; y < VH; y += 32) {
        this.bgLayer.append(shape('line', { class: 'lg-ad-grid-line', x1: 0, y1: y, x2: VW, y2: y }));
      }
    }

    cue(name) {
      if (this.practiceMode) return;
      const snd = globalThis.Sound ?? globalThis.LessonSound;
      snd?.cue?.(name);
    }

    stop() {
      this.animToken += 1;
      delete this.root.dataset['animating'];
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      for (const tid of this.timers) clearTimeout(tid);
      this.timers.clear();
      if (this.animResolve !== null) {
        const done = this.animResolve;
        this.animResolve = null;
        done();
      }
    }

    /**
     * Runs a 60fps domain animation via rAF.
     * Strict rule: NEVER skips animations for prefers-reduced-motion; only `hurry` or `durationMs <= 0` jumps to end.
     */
    animate(durationMs, hurry, onFrame, onDone) {
      this.stop();
      if (hurry || durationMs <= 0) {
        onFrame(1);
        onDone?.();
        return Promise.resolve();
      }
      const token = this.animToken;
      this.root.dataset['animating'] = 'true';
      return new Promise((resolve) => {
        this.animResolve = resolve;
        const start = performance.now();
        const step = (now) => {
          if (token !== this.animToken || !this.root.isConnected) {
            this.rafId = null;
            delete this.root.dataset['animating'];
            if (this.animResolve === resolve) this.animResolve = null;
            resolve();
            return;
          }
          const raw = clamp01((now - start) / durationMs);
          onFrame(raw);
          if (raw < 1) {
            this.rafId = requestAnimationFrame(step);
            return;
          }
          this.rafId = null;
          delete this.root.dataset['animating'];
          if (this.animResolve === resolve) this.animResolve = null;
          onDone?.();
          resolve();
        };
        this.rafId = requestAnimationFrame(step);
      });
    }

    fit(view) {
      this.viewLimits = TeachPaper.view(view);
      TeachPaper.fitScale(this.root, '--lg-ad-k', this.viewLimits, MIN_K);
      return null;
    }

    getState() {
      return util.clone({
        ...this.state,
        dmsActiveAnim: null,
      });
    }

    setState(snapshot) {
      this.stop();
      this.state = {
        ...defaultState(),
        ...util.clone(record(snapshot)),
        dmsActiveAnim: null,
      };
      this.render();
    }

    onTap(id) {
      this.cue('tick');
      this.emit({ name: 'dial.tap', id });
    }

    registerTarget(id, svgGroup, chipEl) {
      if (id === '') return;
      if (svgGroup !== null) {
        const bound = this.idElements.get(id) === svgGroup;
        svgGroup.classList.add('lg-ad-item');
        svgGroup.setAttribute('data-id', id);
        if (!bound) svgGroup.addEventListener('click', () => this.onTap(id));
        this.idElements.set(id, svgGroup);
      }
      if (chipEl !== null) {
        const boundChip = this.chipElements.get(id) === chipEl;
        chipEl.dataset['id'] = id;
        if (!boundChip) chipEl.addEventListener('click', () => this.onTap(id));
        this.chipElements.set(id, chipEl);
        if (!this.idElements.has(id)) this.idElements.set(id, chipEl);
      }
    }

    addChip(opts) {
      const chip = element('div', 'lg-ad-chip');
      chip.style.left = `${clamp((opts.x / VW) * 100, 7, 93).toFixed(2)}%`;
      chip.style.top = `${clamp((opts.y / VH) * 100, 8, 92).toFixed(2)}%`;
      if (opts.tone !== undefined) chip.dataset['tone'] = opts.tone;
      if (opts.variant !== undefined) chip.dataset['variant'] = opts.variant;
      if (opts.ghost === true) chip.dataset['ghost'] = 'true';
      if (opts.pop === true) chip.dataset['pop'] = 'true';
      writeMath(chip, opts.content);
      this.chipsEl.append(chip);
      if (opts.id !== undefined) this.registerTarget(opts.id, null, chip);
      return chip;
    }

    writeRichEl(el, content) {
      el.replaceChildren();
      if (content !== undefined && content !== null && content !== '') writeMath(el, content);
    }

    updateChrome() {
      let changed = false;
      if (this.lastTitle !== this.state.title) {
        this.lastTitle = this.state.title;
        this.titleEl.textContent = this.state.title;
        changed = true;
      }
      if (this.lastBadge !== this.state.badge) {
        this.lastBadge = this.state.badge;
        this.badgeEl.textContent = this.state.badge;
        changed = true;
      }
      const rKey = `${this.state.readoutTone}|${richKey(this.state.readout)}`;
      if (this.lastReadoutKey !== rKey) {
        this.lastReadoutKey = rKey;
        this.readoutEl.dataset['tone'] = this.state.readoutTone;
        this.writeRichEl(this.readoutEl, this.state.readout);
        changed = true;
      }
      const cKey = richKey(this.state.caption);
      if (this.lastCaptionKey !== cKey) {
        this.lastCaptionKey = cKey;
        this.writeRichEl(this.captionEl, this.state.caption);
        changed = true;
      }
      return changed;
    }

    syncChrome() {
      const hasTitle = this.state.title !== '';
      const hasBadge = this.state.badge !== '';
      const hasLeft = hasTitle || hasBadge;
      const hasReadout = this.readoutEl.childNodes.length > 0;
      const show = (el, visible) => {
        el.style.display = visible ? '' : 'none';
      };
      show(this.titleEl, hasTitle);
      show(this.badgeEl, hasBadge);
      show(this.headLeftEl, hasLeft);
      show(this.headEl, hasLeft || hasReadout);
      this.headEl.dataset['onlyReadout'] = !hasLeft && hasReadout ? 'true' : 'false';
      show(this.captionEl, this.captionEl.childNodes.length > 0);
    }

    syncChromeVisibility() {
      const prevHead = this.headEl.style.display !== 'none';
      const prevCap = this.captionEl.style.display !== 'none';
      if (!this.updateChrome()) return false;
      this.syncChrome();
      return (
        (this.headEl.style.display !== 'none') !== prevHead ||
        (this.captionEl.style.display !== 'none') !== prevCap
      );
    }

    applyPointAnnotations() {
      const hiSet = new Set(this.state.highlighted);
      const spSet = new Set(this.state.spotlighted);
      const hasSp = spSet.size > 0;
      const applyEl = (el, id) => {
        if (hiSet.has(id)) el.setAttribute('data-highlighted', 'true');
        else el.removeAttribute('data-highlighted');
        if (spSet.has(id)) el.setAttribute('data-spotlight', 'true');
        else el.removeAttribute('data-spotlight');
        if (hasSp && !spSet.has(id)) el.setAttribute('data-dimmed', 'true');
        else el.removeAttribute('data-dimmed');
      };
      for (const [id, el] of this.idElements) applyEl(el, id);
      for (const [id, el] of this.chipElements) applyEl(el, id);
    }

    render(animating = false) {
      const chromeResized = this.syncChromeVisibility();
      this.ghostLayer.replaceChildren();
      this.mainLayer.replaceChildren();
      this.fgLayer.replaceChildren();
      this.chipsEl.replaceChildren();
      this.idElements.clear();
      this.chipElements.clear();

      const ctx = {
        ghostLayer: this.ghostLayer,
        mainLayer: this.mainLayer,
        fgLayer: this.fgLayer,
        state: this.state,
        arrowId: (tone) => this.arrowId(tone),
        addChip: (opts) => this.addChip(opts),
        registerTarget: (id, svgG, chip) => this.registerTarget(id, svgG, chip),
      };

      if (this.state.kind === 'dms') renderDms(ctx);
      else if (this.state.kind === 'rays') renderRays(ctx);
      else if (this.state.kind === 'compass') renderCompass(ctx);
      else if (this.state.kind === 'clock') renderClock(ctx);
      else renderSetSquare(ctx);

      this.applyPointAnnotations();
      if (this.viewLimits !== null && (!animating || chromeResized)) {
        TeachPaper.fitScale(this.root, '--lg-ad-k', this.viewLimits, MIN_K);
      }
    }

    /* ---------------- Command Handlers ---------------- */

    applyMetaPatch(opts) {
      if (opts['title'] !== undefined) this.state.title = text(opts['title']);
      if (opts['badge'] !== undefined) this.state.badge = text(opts['badge']);
      if (opts['caption'] !== undefined) this.state.caption = opts['caption'];
      if (opts['readout'] !== undefined) this.state.readout = opts['readout'];
      if (opts['readoutTone'] !== undefined) {
        this.state.readoutTone = toneOf(opts['readoutTone'], this.state.readoutTone);
      }
      if (opts['hideReadout'] !== undefined) this.state.hideReadout = opts['hideReadout'] === true;
      if (opts['hideClock'] !== undefined) this.state.hideClock = opts['hideClock'] === true;
      if (opts['showTimer'] !== undefined) this.state.showTimer = opts['showTimer'] === true;
      if (opts['showClockReadout'] !== undefined) {
        this.state.showClockReadout = opts['showClockReadout'] === true;
      }
      if (opts['showSpeeds'] !== undefined) this.state.showSpeeds = opts['showSpeeds'] === true;
    }

    cmdLoad(value) {
      this.stop();
      this.state = parseIntoState(this.state, value);
      this.render();
      this.cue('pop');
    }

    cmdSet(value) {
      this.stop();
      const opts = record(value);
      if (opts['kind'] !== undefined && isKind(text(opts['kind']))) {
        this.state = parseIntoState(this.state, opts);
      } else {
        this.applyMetaPatch(opts);
        if (opts['rays'] !== undefined) this.state.rays = parseRays(opts['rays']);
        if (opts['bisectors'] !== undefined) this.state.bisectors = parseBisectors(opts['bisectors']);
        if (opts['angles'] !== undefined) this.state.angles = parseAngles(opts['angles']);
        if (opts['vectors'] !== undefined) this.state.vectors = parseVectors(opts['vectors']);
        if (opts['squares'] !== undefined) this.state.squares = parseSquares(opts['squares']);
        if (opts['timeMin'] !== undefined) this.state.timeMin = numOf(opts['timeMin'], this.state.timeMin);
      }
      this.render();
    }

    /** 60fps DMS borrow / carry / decimal↔DMS / compute animation. */
    cmdDmsStep(value, hurry) {
      const opts = record(value);
      if (this.state.kind !== 'dms' || opts['rows'] !== undefined || opts['dmsMode'] !== undefined) {
        this.state = parseIntoState(this.state, { ...opts, kind: 'dms' });
      }
      this.applyMetaPatch(opts);
      const action = text(opts['action']) || 'borrow';
      const duration = numOf(opts['duration'], 1150);
      const colX = { deg: 320, min: 440, sec: 560 };

      if (action === 'borrow' || action === 'carry') {
        const isBorrow = action === 'borrow';
        const rowIndex = numOf(opts['rowIndex'], isBorrow ? 0 : 2);
        const targetRow =
          rowIndex === 2
            ? this.state.dmsResult ?? (this.state.dmsResult = parseDmsRow({ id: 'res', deg: 0, min: 0, sec: 0 }, 2))
            : this.state.dmsRows[rowIndex];
        if (!targetRow) return Promise.resolve();
        const fromKey = text(opts['from']) || (isBorrow ? 'deg' : 'min');
        const toKey = text(opts['to']) || (isBorrow ? 'min' : 'deg');
        const amount = numOf(opts['amount'], 1);
        const factor = numOf(opts['factor'], 60);
        const yRow = rowIndex === 0 ? 92 : rowIndex === 1 ? 146 : 214;
        const unitOf = (k) => (k === 'deg' ? '^\\circ' : k === 'min' ? "'" : "''");
        const pillLabel =
          opts['pillLabel'] ??
          (isBorrow
            ? `$${amount}${unitOf(fromKey)} \\to ${amount * factor}${unitOf(toKey)}$`
            : `$${amount * factor}${unitOf(fromKey)} \\to ${amount}${unitOf(toKey)}$`);

        const origFrom = targetRow[fromKey];
        const origTo = targetRow[toKey];
        const newFrom = isBorrow ? origFrom - amount : origFrom - amount * factor;
        const newTo = isBorrow ? origTo + amount * factor : origTo + amount;
        const oldProp = (k) => (k === 'deg' ? 'oldDeg' : k === 'min' ? 'oldMin' : 'oldSec');
        let swapped = false;

        this.cue(isBorrow ? 'split' : 'merge');
        return this.animate(
          duration,
          hurry,
          (rawT) => {
            if (rawT >= 0.16) {
              targetRow[oldProp(fromKey)] = origFrom;
              targetRow[fromKey] = newFrom;
            }
            if (!swapped && rawT >= 0.72) {
              swapped = true;
              targetRow[oldProp(toKey)] = origTo;
              targetRow[toKey] = newTo;
              if (!hurry) this.cue('tick');
            }
            this.state.dmsActiveAnim = {
              action,
              rowIndex,
              from: fromKey,
              to: toKey,
              fromX: colX[fromKey] ?? 320,
              fromY: yRow - 10,
              toX: colX[toKey] ?? 440,
              toY: yRow - 10,
              pillLabel,
              t: rawT,
            };
            this.render(true);
          },
          () => {
            targetRow[oldProp(fromKey)] = origFrom;
            targetRow[fromKey] = newFrom;
            targetRow[oldProp(toKey)] = origTo;
            targetRow[toKey] = newTo;
            this.state.dmsActiveAnim = null;
            if (opts['finalReadout'] !== undefined) this.state.readout = opts['finalReadout'];
            this.render();
            if (!hurry) this.cue('pop');
          },
        );
      }

      if (action === 'toDms' || action === 'toDec') {
        this.state.dmsMode = 'convert';
        const isToDms = action === 'toDms';
        const decStart = numOf(opts['decimal'], this.state.dmsDecimal ?? 38.45);
        this.state.dmsDecimal = decStart;
        const totalSec = Math.round(decStart * 3600);
        const degPart = Math.floor(totalSec / 3600);
        const minPart = Math.floor((totalSec % 3600) / 60);
        const secPart = totalSec % 60;
        const fracDeg = Number((decStart - degPart).toFixed(4));
        const resRow =
          this.state.dmsResult ??
          parseDmsRow({ id: 'conv', deg: degPart, min: 0, sec: 0 }, 0);
        this.state.dmsResult = resRow;
        const startMini = isToDms ? degPart : decStart;
        const endMini = decStart;

        this.cue(isToDms ? 'split' : 'merge');
        return this.animate(
          duration,
          hurry,
          (rawT) => {
            const et = easeInOut(rawT);
            this.state.dmsMiniDeg = lerp(startMini, endMini, et);
            if (isToDms) {
              resRow.deg = degPart;
              resRow.min = rawT >= 0.68 ? minPart : Math.round(minPart * clamp01(rawT / 0.68));
              resRow.sec = rawT >= 0.85 ? secPart : 0;
            } else {
              resRow.deg = degPart;
              resRow.min = minPart;
              resRow.sec = secPart;
            }
            this.state.dmsActiveAnim = {
              action,
              rowIndex: 0,
              from: isToDms ? 'deg' : 'min',
              to: isToDms ? 'min' : 'deg',
              fromX: isToDms ? 380 : 440,
              fromY: isToDms ? 104 : 168,
              toX: isToDms ? 440 : 380,
              toY: isToDms ? 168 : 104,
              pillLabel: isToDms
                ? `$${fmt(fracDeg, 2)} \\times 60' = ${fmt(fracDeg * 60, 1)}'$`
                : `$${minPart}' \\div 60 = ${fmt(minPart / 60, 3)}^\\circ$`,
              t: rawT,
            };
            this.render(true);
          },
          () => {
            resRow.deg = degPart;
            resRow.min = minPart;
            resRow.sec = secPart;
            this.state.dmsMiniDeg = decStart;
            this.state.dmsActiveAnim = null;
            if (opts['finalReadout'] !== undefined) this.state.readout = opts['finalReadout'];
            this.render();
            if (!hurry) this.cue('pop');
          },
        );
      }

      // 'compute': reveal vertical result row at 60fps
      const r0 = this.state.dmsRows[0];
      const r1 = this.state.dmsRows[1];
      const computed = opts['result']
        ? parseDmsRow(opts['result'], 2)
        : r0 && r1
          ? parseDmsRow(
              {
                id: 'res',
                deg: this.state.operator === '+' ? r0.deg + r1.deg : r0.deg - r1.deg,
                min: this.state.operator === '+' ? r0.min + r1.min : r0.min - r1.min,
                sec: this.state.operator === '+' ? r0.sec + r1.sec : r0.sec - r1.sec,
              },
              2,
            )
          : parseDmsRow({ id: 'res', deg: 0, min: 0, sec: 0 }, 2);
      const startMini = this.state.dmsMiniDeg;
      const targetMini = Math.max(0, computed.deg + computed.min / 60 + computed.sec / 3600);
      this.cue('merge');
      return this.animate(
        duration,
        hurry,
        (rawT) => {
          const et = easeOut(rawT);
          this.state.dmsResult = {
            ...computed,
            sec: Math.round(computed.sec * clamp01(rawT * 2.5)),
            min: Math.round(computed.min * clamp01((rawT - 0.18) * 2.5)),
            deg: Math.round(computed.deg * clamp01((rawT - 0.36) * 2.5)),
          };
          this.state.dmsMiniDeg = lerp(startMini, targetMini, et);
          this.render(true);
        },
        () => {
          this.state.dmsResult = computed;
          this.state.dmsMiniDeg = targetMini;
          if (opts['finalReadout'] !== undefined) {
            this.state.readout = opts['finalReadout'];
            this.state.readoutTone = toneOf(opts['readoutTone'], 'good');
          }
          this.render();
          if (!hurry) this.cue('pop');
        },
      );
    }

    /** Universal 60fps rotation command across rays, compass, clock, and setSquare modes. */
    cmdRotate(value, hurry) {
      const opts = record(value);
      if (opts['kind'] !== undefined && isKind(text(opts['kind']))) {
        this.state = parseIntoState(this.state, opts);
      }
      this.applyMetaPatch(opts);
      const duration = numOf(opts['duration'], 1600);

      if (this.state.kind === 'clock') return this.rotateClock(opts, duration, hurry);
      if (this.state.kind === 'compass') return this.rotateCompass(opts, duration, hurry);
      if (this.state.kind === 'setSquare') return this.rotateSetSquare(opts, duration, hurry);
      return this.rotateRays(opts, duration, hurry);
    }

    mergeFreezes(opts, keepFreezes) {
      const prevStamped = keepFreezes
        ? this.state.freezes.filter((f) => f.stamped).map((f) => ({ ...f, stamped: true, justStamped: false }))
        : [];
      if (opts['freezes'] !== undefined) {
        const seen = new Set(prevStamped.map((f) => f.id));
        const incoming = parseFreezes(opts['freezes']).map((f) => ({
          ...f,
          stamped: false,
          justStamped: false,
        }));
        this.state.freezes = keepFreezes
          ? [...prevStamped, ...incoming.filter((f) => !seen.has(f.id))]
          : incoming;
      } else if (keepFreezes) {
        this.state.freezes = prevStamped;
      } else {
        for (const f of this.state.freezes) {
          f.stamped = false;
          f.justStamped = false;
        }
      }
    }

    rotateRays(opts, duration, hurry) {
      const keepFreezes = opts['keepFreezes'] === true;
      this.mergeFreezes(opts, keepFreezes);
      if (opts['rays'] !== undefined) this.state.rays = parseRays(opts['rays']);
      if (opts['bisectors'] !== undefined) this.state.bisectors = parseBisectors(opts['bisectors']);
      if (opts['angles'] !== undefined) this.state.angles = parseAngles(opts['angles']);

      // Explicit target-degree mode vs kinematic omega/time mode
      const hasTargets = opts['targets'] !== undefined || opts['rayId'] !== undefined;
      if (hasTargets) {
        const targets = opts['targets']
          ? util.list(opts['targets']).map((item) => {
              const t = record(item);
              const ray = this.state.rays.find((r) => r.id === text(t['id']));
              return {
                ray,
                fromDeg: numOf(t['fromDeg'], ray?.deg ?? 0),
                toDeg: numOf(t['toDeg'], ray?.deg ?? 0),
              };
            })
          : (() => {
              const rid = text(opts['rayId']);
              const ray = this.state.rays.find((r) => r.id === rid) ?? this.state.rays.at(-1);
              return ray
                ? [{ ray, fromDeg: numOf(opts['fromDeg'], ray.deg), toDeg: numOf(opts['toDeg'], ray.deg + 45) }]
                : [];
            })();
        this.cue('move');
        return this.animate(
          duration,
          hurry,
          (rawT) => {
            const et = easeInOut(rawT);
            for (const t of targets) {
              if (t.ray) t.ray.deg = lerp(t.fromDeg, t.toDeg, et);
            }
            this.render(true);
          },
          () => {
            for (const t of targets) {
              if (t.ray) t.ray.deg = t.toDeg;
            }
            if (opts['finalReadout'] !== undefined) this.state.readout = opts['finalReadout'];
            this.render();
            if (!hurry) this.cue('pop');
          },
        );
      }

      // Kinematic time-based rotation with optional boundary bounce & multi-moment freezes
      const tStart = numOf(opts['tStart'], this.state.tCur);
      const tEnd = numOf(opts['tEnd'], tStart + 10);
      this.state.tStart = tStart;
      this.state.tEnd = tEnd;
      const bounceCounts = new Map();
      for (const r of this.state.rays) {
        bounceCounts.set(r.id, evalBoundedAngle(r.startDeg, r.omega, tStart, r.bounds).bounces);
      }

      this.cue('move');
      return this.animate(
        duration,
        hurry,
        (rawT) => {
          const tCur = lerp(tStart, tEnd, rawT);
          this.state.tCur = tCur;
          for (const r of this.state.rays) {
            if (r.omega !== 0) {
              const ev = evalBoundedAngle(r.startDeg, r.omega, tCur, r.bounds);
              r.deg = ev.deg;
              const prevB = bounceCounts.get(r.id) ?? 0;
              if (ev.bounces > prevB) {
                bounceCounts.set(r.id, ev.bounces);
                if (!hurry) this.cue('tick');
              }
            }
          }
          for (const f of this.state.freezes) {
            const hit = tEnd >= tStart ? tCur >= f.t - 1e-6 : tCur <= f.t + 1e-6;
            if (!f.stamped && hit) {
              f.stamped = true;
              f.justStamped = !hurry;
              if (!hurry) this.cue('tick');
            } else {
              f.justStamped = false;
            }
          }
          if (!this.state.hideReadout && opts['readout'] === undefined) {
            const liveTpl = typeof opts['liveReadout'] === 'string' ? opts['liveReadout'] : null;
            if (liveTpl) {
              this.state.readout = liveTpl.replace('{t}', fmt(tCur, 1));
              this.state.readoutTone = 'blue';
            } else if (this.state.showTimer || opts['showTimer'] === true) {
              this.state.readout = `$t = ${fmt(tCur, 1)}\\text{ ${this.state.timeUnit}}$`;
              this.state.readoutTone = 'blue';
            }
          }
          this.render(true);
        },
        () => {
          this.state.tCur = tEnd;
          for (const r of this.state.rays) {
            if (r.omega !== 0) r.deg = evalBoundedAngle(r.startDeg, r.omega, tEnd, r.bounds).deg;
          }
          for (const f of this.state.freezes) {
            const hit = tEnd >= tStart ? tEnd >= f.t - 1e-6 : tEnd <= f.t + 1e-6;
            if (hit) f.stamped = true;
            f.justStamped = false;
          }
          if (opts['finalReadout'] !== undefined) this.state.readout = opts['finalReadout'];
          this.render();
          if (!hurry) this.cue('pop');
        },
      );
    }

    rotateCompass(opts, duration, hurry) {
      if (opts['vectors'] !== undefined || opts['bearings'] !== undefined) {
        this.state.vectors = parseVectors(opts['vectors'] ?? opts['bearings']);
      }
      const targetIds = opts['vectorId']
        ? [text(opts['vectorId'])]
        : opts['vectorIds']
          ? util.list(opts['vectorIds']).map(text)
          : this.state.vectors.map((v) => v.id);
      const animList = this.state.vectors
        .filter((v) => targetIds.includes(v.id))
        .map((v) => {
          const fromDeg =
            opts['fromMeridian'] !== false ? meridianMathDeg(v.from) : v.currentDeg;
          const delta = shortestDelta(fromDeg, v.targetDeg);
          return { v, fromDeg, toDeg: fromDeg + delta };
        });

      this.cue('move');
      return this.animate(
        duration,
        hurry,
        (rawT) => {
          const et = easeInOut(rawT);
          for (const item of animList) {
            item.v.currentDeg = lerp(item.fromDeg, item.toDeg, et);
          }
          this.render(true);
        },
        () => {
          for (const item of animList) item.v.currentDeg = item.v.targetDeg;
          if (opts['finalReadout'] !== undefined) this.state.readout = opts['finalReadout'];
          this.render();
          if (!hurry) this.cue('pop');
        },
      );
    }

    rotateClock(opts, duration, hurry) {
      const keepFreezes = opts['keepFreezes'] === true;
      this.mergeFreezes(opts, keepFreezes);
      const fromMin = opts['fromMin'] !== undefined ? numOf(opts['fromMin'], this.state.timeMin) : this.state.timeMin;
      const toMin =
        opts['toMin'] !== undefined
          ? numOf(opts['toMin'], fromMin)
          : opts['deltaMin'] !== undefined
            ? fromMin + numOf(opts['deltaMin'], 30)
            : fromMin + 40;
      this.state.clockStartMin = keepFreezes ? Math.min(this.state.clockStartMin, fromMin) : fromMin;
      this.state.clockEndMin = toMin;
      this.state.showTrails = opts['showTrails'] !== false;
      this.cue('move');

      return this.animate(
        duration,
        hurry,
        (rawT) => {
          const curMin = lerp(fromMin, toMin, rawT);
          this.state.timeMin = curMin;
          for (const f of this.state.freezes) {
            const fMin = f.atMin !== null ? f.atMin : f.t;
            const hit = toMin >= fromMin ? curMin >= fMin - 1e-5 : curMin <= fMin + 1e-5;
            if (!f.stamped && hit) {
              f.stamped = true;
              f.justStamped = !hurry;
              if (!hurry) this.cue('tick');
            } else {
              f.justStamped = false;
            }
          }
          if (
            (this.state.showClockReadout || opts['showClockReadout'] === true) &&
            !this.state.hideClock &&
            !this.state.hideReadout &&
            opts['readout'] === undefined
          ) {
            const hands = clockHandDegs(curMin);
            this.state.readout = formatClockTime(curMin);
            this.state.readoutTone = Math.abs(hands.gap - 90) < 1.2 ? 'good' : 'blue';
          }
          this.render(true);
        },
        () => {
          this.state.timeMin = toMin;
          for (const f of this.state.freezes) {
            const fMin = f.atMin !== null ? f.atMin : f.t;
            const hit = toMin >= fromMin ? toMin >= fMin - 1e-5 : toMin <= fMin + 1e-5;
            if (hit) f.stamped = true;
            f.justStamped = false;
          }
          if (opts['finalReadout'] !== undefined) this.state.readout = opts['finalReadout'];
          this.render();
          if (!hurry) this.cue('pop');
        },
      );
    }

    rotateSetSquare(opts, duration, hurry) {
      if (opts['squares'] !== undefined) this.state.squares = parseSquares(opts['squares']);
      if (opts['angles'] !== undefined) this.state.angles = parseAngles(opts['angles']);
      const targets = opts['targets']
        ? util.list(opts['targets']).map((item) => {
            const t = record(item);
            const sq = this.state.squares.find((s) => s.id === text(t['id']));
            return {
              sq,
              fromDeg: numOf(t['fromDeg'], sq?.deg ?? 0),
              toDeg: numOf(t['toDeg'], sq?.deg ?? 0),
            };
          })
        : (() => {
            const sid = text(opts['squareId'] ?? opts['id']);
            const sq = this.state.squares.find((s) => s.id === sid) ?? this.state.squares.at(-1);
            return sq
              ? [{ sq, fromDeg: numOf(opts['fromDeg'], sq.deg), toDeg: numOf(opts['toDeg'], sq.deg + 30) }]
              : [];
          })();

      this.cue('move');
      return this.animate(
        duration,
        hurry,
        (rawT) => {
          const et = easeInOut(rawT);
          for (const t of targets) {
            if (t.sq) t.sq.deg = lerp(t.fromDeg, t.toDeg, et);
          }
          this.render(true);
        },
        () => {
          for (const t of targets) {
            if (t.sq) t.sq.deg = t.toDeg;
          }
          if (opts['finalReadout'] !== undefined) this.state.readout = opts['finalReadout'];
          this.render();
          if (!hurry) this.cue('pop');
        },
      );
    }

    /** Reveals same-side / opposite-side ghost overlays across modes. */
    cmdGhost(value, hurry) {
      const opts = record(value);
      this.applyMetaPatch(opts);
      const keepGhosts = opts['keepGhosts'] === true;
      const prev = keepGhosts
        ? this.state.ghosts.map((g) => ({ ...g, revealed: true, progress: 1, justPopped: false }))
        : [];
      const incoming = parseGhosts(opts['ghosts'] ?? (opts['deg'] !== undefined ? [opts] : [])).map((g) => ({
        ...g,
        revealed: false,
        progress: 0,
        justPopped: false,
      }));
      const seen = new Set(prev.map((g) => g.id));
      const added = incoming.filter((g) => !seen.has(g.id));
      this.state.ghosts = keepGhosts ? [...prev, ...added] : added;
      const count = Math.max(1, added.length);

      this.cue('branch');
      return this.animate(
        numOf(opts['duration'], 900),
        hurry,
        (rawT) => {
          added.forEach((gh, idx) => {
            const start = (idx / count) * 0.42;
            const span = Math.max(0.4, 0.9 - start);
            if (!gh.revealed && (rawT >= start || rawT >= 0.99)) {
              gh.revealed = true;
              gh.justPopped = !hurry;
              if (!hurry) this.cue('tick');
            } else {
              gh.justPopped = false;
            }
            if (gh.revealed) gh.progress = hurry ? 1 : clamp01((rawT - start) / span);
          });
          this.render(true);
        },
        () => {
          for (const gh of this.state.ghosts) {
            gh.revealed = true;
            gh.progress = 1;
            gh.justPopped = false;
          }
          if (opts['finalReadout'] !== undefined) this.state.readout = opts['finalReadout'];
          this.render();
          if (!hurry) this.cue('pop');
        },
      );
    }

    /** Highlights/draws angle sectors smoothly at 60fps across modes. */
    cmdAngle(value, hurry) {
      const opts = record(value);
      this.applyMetaPatch(opts);
      const keepAngles = opts['keepAngles'] === true;
      const prev = keepAngles
        ? this.state.angles.map((a) => ({ ...a, progress: 1 }))
        : [];
      const rawList = opts['angles'] !== undefined ? opts['angles'] : [opts];
      const incoming = parseAngles(rawList).map((a) => ({ ...a, progress: 0 }));
      const seen = new Set(prev.map((a) => a.id));
      const added = incoming.filter((a) => !seen.has(a.id));
      this.state.angles = keepAngles ? [...prev, ...added] : added;

      this.cue('branch');
      return this.animate(
        numOf(opts['duration'], 720),
        hurry,
        (rawT) => {
          for (const a of added) a.progress = rawT;
          this.render(true);
        },
        () => {
          for (const a of this.state.angles) a.progress = 1;
          if (opts['finalReadout'] !== undefined) this.state.readout = opts['finalReadout'];
          this.render();
          if (!hurry) this.cue('pop');
        },
      );
    }

    extractIds(value) {
      if (Array.isArray(value)) return value.map(text).filter(Boolean);
      if (typeof value === 'string') return value !== '' ? [value] : [];
      const rec = record(value);
      return util.list(rec['ids'] ?? rec['id']).map(text).filter(Boolean);
    }

    cmdHighlight(value) {
      const ids = this.extractIds(value);
      this.state.highlighted = ids;
      this.applyPointAnnotations();
      if (ids.length > 0) this.cue('pop');
    }

    cmdSpotlight(value) {
      const ids = this.extractIds(value);
      this.state.spotlighted = ids;
      this.applyPointAnnotations();
      if (ids.length > 0) this.cue('pop');
    }

    cmdClearPoint() {
      this.state.highlighted = [];
      this.state.spotlighted = [];
      this.applyPointAnnotations();
    }

    cmdRect(value) {
      const id = typeof value === 'string' ? value : text(record(value)['id']);
      if (id === '') return TeachPaper.rect(this.root);
      const target = this.idElements.get(id) ?? this.chipElements.get(id) ?? null;
      return TeachPaper.rect(target);
    }
  }

  LessonComponents.register('angle-dial', {
    interfaces: ['dial', 'point', 'positions'],
    fluid: true,
    create: (holder, input, env) => new AngleDial(holder, input, env),
  });
}
