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
  type AdTone = 'blue' | 'amber' | 'teal' | 'good' | 'wrong' | 'ink';
  type AdKind = 'dms' | 'rays' | 'compass' | 'clock' | 'setSquare';
  type DmsColKey = 'deg' | 'min' | 'sec';

  interface AdPalette {
    readonly stroke: string;
    readonly fill: string;
    readonly solidFill: string;
    readonly glow: string;
    readonly ink: string;
  }

  interface AdVertex {
    readonly x: number;
    readonly y: number;
    readonly label: string;
  }

  interface AdDmsRow {
    readonly id: string;
    readonly label: unknown;
    deg: number;
    min: number;
    sec: number;
    oldDeg: number | null;
    oldMin: number | null;
    oldSec: number | null;
    readonly tone: AdTone;
  }

  interface AdDmsAnim {
    readonly action: string;
    readonly rowIndex: number;
    readonly from: DmsColKey;
    readonly to: DmsColKey;
    readonly fromX: number;
    readonly fromY: number;
    readonly toX: number;
    readonly toY: number;
    readonly pillLabel: unknown;
    readonly t: number;
  }

  interface AdRay {
    readonly id: string;
    deg: number;
    readonly startDeg: number;
    readonly omega: number;
    readonly bounds: readonly [number, number] | null;
    readonly length: number | null;
    readonly label: unknown;
    readonly tone: AdTone;
    readonly fixed: boolean;
    readonly style: string;
  }

  interface AdBisector {
    readonly id: string;
    readonly fromRay: string | number;
    readonly toRay: string | number;
    readonly ratio: number;
    readonly mode: string;
    readonly label: unknown;
    readonly tone: AdTone;
    readonly showTicks: boolean;
  }

  interface AdAngle {
    readonly id: string;
    readonly fromRay: string;
    readonly toRay: string;
    readonly fromVector: string;
    readonly toVector: string;
    readonly role: string;
    readonly fromDeg: number | null;
    readonly toDeg: number | null;
    readonly dir: string;
    readonly radius: number;
    readonly label: unknown;
    readonly tone: AdTone;
    readonly rightAngle: boolean;
    readonly equalTicks: number;
    progress: number;
  }

  interface AdVector {
    readonly id: string;
    readonly from: string;
    readonly toward: string;
    readonly deg: number;
    readonly azimuth: number | null;
    readonly mathDeg: number | null;
    readonly targetDeg: number;
    currentDeg: number;
    readonly length: number;
    readonly label: unknown;
    readonly bearingLabel: unknown;
    readonly tone: AdTone;
    readonly showMeridianArc: boolean;
  }

  interface AdSetSquare {
    readonly id: string;
    readonly variant: '30-60-90' | '45-45-90';
    readonly corner: number;
    deg: number;
    readonly flip: boolean;
    readonly size: number;
    readonly label: unknown;
    readonly legLabels: readonly unknown[];
    readonly tone: AdTone;
  }

  interface AdGhost {
    readonly id: string;
    readonly deg: number;
    readonly arcFromDeg: number | null;
    readonly arcRadius: number;
    readonly arcLabel: unknown;
    readonly label: unknown;
    readonly tone: AdTone;
    readonly atMin: number | null;
    readonly variant: string;
    readonly corner: number;
    readonly size: number;
    readonly flip: boolean;
    progress: number;
    revealed: boolean;
    justPopped: boolean;
  }

  interface AdFreeze {
    readonly id: string;
    readonly t: number;
    readonly atMin: number | null;
    readonly rayIds: readonly string[] | null;
    readonly label: unknown;
    readonly tone: AdTone;
    stamped: boolean;
    justStamped: boolean;
  }

  interface AdState {
    kind: AdKind;
    title: string;
    badge: string;
    readout: unknown;
    readoutTone: AdTone;
    caption: unknown;
    hideReadout: boolean;
    hideClock: boolean;
    showTimer: boolean;
    showClockReadout: boolean;
    showSpeeds: boolean;
    dmsMode: 'op' | 'convert';
    operator: string;
    dmsRows: AdDmsRow[];
    dmsResult: AdDmsRow | null;
    dmsDecimal: number | null;
    dmsActiveAnim: AdDmsAnim | null;
    dmsMiniDeg: number;
    protractor: string;
    vertex: AdVertex | null;
    rays: AdRay[];
    bisectors: AdBisector[];
    tStart: number;
    tEnd: number;
    tCur: number;
    timeUnit: string;
    vectors: AdVector[];
    timeMin: number;
    clockStartMin: number;
    clockEndMin: number;
    showHandGap: boolean;
    showTrails: boolean;
    squares: AdSetSquare[];
    angles: AdAngle[];
    ghosts: AdGhost[];
    freezes: AdFreeze[];
    highlighted: string[];
    spotlighted: string[];
  }

  interface AdChipOpts {
    readonly id?: string;
    readonly x: number;
    readonly y: number;
    readonly content: unknown;
    readonly tone?: AdTone;
    readonly variant?: 'tag' | 'plain' | 'fly';
    readonly ghost?: boolean;
    readonly pop?: boolean;
  }

  interface AdRenderCtx {
    readonly ghostLayer: SVGGElement;
    readonly mainLayer: SVGGElement;
    readonly fgLayer: SVGGElement;
    readonly state: AdState;
    readonly arrowId: (tone: AdTone) => string;
    readonly addChip: (opts: AdChipOpts) => HTMLElement;
    readonly registerTarget: (
      id: string,
      svgGroup: Element | null,
      chipEl: HTMLElement | null,
    ) => void;
  }

  interface SectorDrawOpts {
    readonly layer: SVGGElement;
    readonly cx: number;
    readonly cy: number;
    readonly fromDeg: number;
    readonly toDeg: number;
    readonly radius: number;
    readonly toneKey: AdTone;
    readonly label: unknown;
    readonly rightAngle: boolean;
    readonly equalTicks: number;
    readonly progress?: number;
    readonly id?: string;
    readonly dashed?: boolean;
  }

  interface SetSquareGeom {
    readonly variant: '30-60-90' | '45-45-90';
    readonly corner: number;
    readonly a1: number;
    readonly a2: number;
    readonly lo: number;
    readonly hi: number;
    readonly len1: number;
    readonly len2: number;
  }

  const VW = 640;
  const VH = 300;
  const MIN_K = 0.65;
  const DEG2RAD = Math.PI / 180;

  const util = LessonComponents.util;
  const { element, shape, text, record, writeMath } = TeachPaper;
  const { clamp01, easeOut, easeInOut, lerp, quad, arrowDefs } = AnimKit;

  let instanceCounter = 0;

  const paletteOf = (stroke: string, base: string, pct: number, ink: string): AdPalette => ({
    ink,
    glow: `color-mix(in srgb, ${base} 28%, transparent)`,
    solidFill: `color-mix(in srgb, ${base} ${pct}%, var(--th-sheet-a))`,
    fill: `color-mix(in srgb, ${base} ${pct}%, transparent)`,
    stroke,
  });

  const TONE: Readonly<Record<AdTone, AdPalette>> = {
    blue: paletteOf('var(--th-accent)', 'var(--th-accent)', 20, 'var(--th-accent-ink)'),
    amber: paletteOf('var(--th-alert)', 'var(--th-alert)', 24, 'var(--th-ink-strong)'),
    teal: paletteOf('var(--th-wood-a)', 'var(--th-wood-a)', 20, 'var(--th-wood-b)'),
    good: paletteOf('var(--th-glass-right)', 'var(--th-glass-right)', 20, 'var(--th-glass-right)'),
    wrong: paletteOf('var(--th-wrong)', 'var(--th-wrong)', 17, 'var(--th-wrong)'),
    ink: paletteOf('var(--th-ink-strong)', 'var(--th-staff)', 14, 'var(--th-ink-strong)'),
  };

  const toneOf = (raw: unknown, fallback: AdTone = 'blue'): AdTone => {
    const key = text(raw);
    return Object.hasOwn(TONE, key) ? (key as AdTone) : fallback;
  };
  const numOf = (raw: unknown, fallback = 0): number => {
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  };
  const optNum = (raw: unknown): number | null => {
    if (raw === null || raw === undefined) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  };
  const clamp = (val: number, minVal: number, maxVal: number): number =>
    Math.min(maxVal, Math.max(minVal, val));
  const f1 = (val: number): string => val.toFixed(1);
  const fmt = (val: number, decimals = 1): string => {
    const rounded = Number(val.toFixed(decimals));
    return Object.is(rounded, -0) ? '0' : String(rounded);
  };
  const pad2 = (n: number): string => String(Math.round(n)).padStart(2, '0');
  const isKind = (s: string): s is AdKind =>
    s === 'dms' || s === 'rays' || s === 'compass' || s === 'clock' || s === 'setSquare';
  const isDmsCol = (s: string): s is DmsColKey => s === 'deg' || s === 'min' || s === 'sec';
  const hasContent = (value: unknown): boolean =>
    value !== undefined && value !== null && value !== '';

  const dialContentKey = (value: unknown): string => {
    if (!hasContent(value)) return '';
    if (typeof value !== 'object') return `str:${text(value)}`;
    const obj = record(value);
    const tex = text(obj['tex']);
    return tex !== '' ? `tex:${tex}` : `txt:${text(obj['text'])}`;
  };

  const polar = (
    cx: number,
    cy: number,
    r: number,
    deg: number,
  ): { readonly x: number; readonly y: number } => {
    const rad = deg * DEG2RAD;
    return { x: cx + r * Math.cos(rad), y: cy - r * Math.sin(rad) };
  };

  const norm360 = (deg: number): number => ((deg % 360) + 360) % 360;
  const shortestDelta = (fromDeg: number, toDeg: number): number =>
    ((((toDeg - fromDeg) % 360) + 540) % 360) - 180;

  const sweepArcPath = (
    center: { readonly x: number; readonly y: number; readonly r: number },
    a1: number,
    a2: number,
    closed: boolean,
  ): string => {
    const delta = a2 - a1;
    if (Math.abs(delta) < 0.25) return '';
    const clamped = Math.abs(delta) >= 359.6 ? Math.sign(delta) * 359.6 : delta;
    const pStart = polar(center.x, center.y, center.r, a1);
    const pEnd = polar(center.x, center.y, center.r, a1 + clamped);
    const largeArc = Math.abs(clamped) > 180 ? 1 : 0;
    const cw = clamped > 0 ? 0 : 1;
    const arcCmd = `A ${f1(center.r)} ${f1(center.r)} 0 ${largeArc} ${cw} ${f1(pEnd.x)} ${f1(pEnd.y)}`;
    if (!closed) return `M ${f1(pStart.x)} ${f1(pStart.y)} ${arcCmd}`;
    return `M ${f1(center.x)} ${f1(center.y)} L ${f1(pStart.x)} ${f1(pStart.y)} ${arcCmd} Z`;
  };

  const squareCornerPath = (
    origin: { readonly x: number; readonly y: number },
    a1: number,
    a2: number,
    size = 14,
  ): string => {
    const u1 = polar(0, 0, size, a1);
    const u2 = polar(0, 0, size, a2);
    return `M ${f1(origin.x + u1.x)} ${f1(origin.y + u1.y)} L ${f1(origin.x + u1.x + u2.x)} ${f1(origin.y + u1.y + u2.y)} L ${f1(origin.x + u2.x)} ${f1(origin.y + u2.y)}`;
  };

  const equalTicksPaths = (
    center: { readonly x: number; readonly y: number; readonly r: number },
    midDeg: number,
    count: number,
  ): string => {
    const spread = count > 1 ? 4.5 : 0;
    return Array.from({ length: count }, (_, i) => {
      const deg = midDeg + (i - (count - 1) / 2) * spread;
      const p1 = polar(center.x, center.y, center.r - 4.5, deg);
      const p2 = polar(center.x, center.y, center.r + 4.5, deg);
      return `M ${f1(p1.x)} ${f1(p1.y)} L ${f1(p2.x)} ${f1(p2.y)}`;
    }).join(' ');
  };

  /** Evaluates a rotating ray with optional triangle-wave boundary bounce on [minDeg, maxDeg]. */
  const evalBoundedAngle = (
    startDeg: number,
    omega: number,
    t: number,
    bounds: readonly [number, number] | null,
  ): { readonly deg: number; readonly bounces: number; readonly dir: number } => {
    const raw = startDeg + omega * t;
    if (bounds === null) return { deg: raw, bounces: 0, dir: Math.sign(omega) || 1 };
    const lo = Math.min(bounds[0], bounds[1]);
    const hi = Math.max(bounds[0], bounds[1]);
    const span = hi - lo;
    if (span <= 1e-6) return { deg: lo, bounces: 0, dir: 0 };
    const offset = raw - lo;
    const period = 2 * span;
    const bounces = Math.abs(Math.floor(offset / span));
    const m = ((offset % period) + period) % period;
    return m <= span
      ? { deg: lo + m, bounces, dir: 1 }
      : { deg: hi - (m - span), bounces, dir: -1 };
  };

  const BEARING_BASE: Readonly<
    Record<string, { readonly base: number; readonly ccw: string } | undefined>
  > = {
    N: { base: 90, ccw: 'W' },
    S: { base: 270, ccw: 'E' },
    E: { base: 0, ccw: 'N' },
    W: { base: 180, ccw: 'S' },
  };

  /** Converts compass bearing ({ from, toward, deg } or azimuth) to math degrees. */
  const bearingToMathDeg = (b: Readonly<Record<string, unknown>>): number => {
    const mathDeg = optNum(b['mathDeg']);
    if (mathDeg !== null) return mathDeg;
    const azimuth = optNum(b['azimuth']);
    if (azimuth !== null) return 90 - azimuth;
    const from = text(b['from']).toUpperCase() || 'N';
    const toward = text(b['toward']).toUpperCase() || 'E';
    const d = numOf(b['deg'], 0);
    const entry = BEARING_BASE[from] ?? { base: 90, ccw: 'W' };
    return entry.base + (toward === entry.ccw ? d : -d);
  };

  const meridianMathDeg = (from: string): number => {
    const f = from.toUpperCase() || 'N';
    if (f === 'S') return 270;
    if (f === 'E') return 0;
    if (f === 'W') return 180;
    return 90;
  };

  const formatBearingText = (from: string, toward: string, deg: number): string => {
    const map: Readonly<Record<string, string | undefined>> = {
      N: '北',
      S: '南',
      E: '东',
      W: '西',
    };
    return `${map[from.toUpperCase()] ?? '北'}偏${map[toward.toUpperCase()] ?? '东'} $${fmt(deg, 0)}^\\circ$`;
  };

  const formatClockTime = (totalMin: number): string => {
    const norm = ((totalMin % 720) + 720) % 720;
    const h = Math.floor(norm / 60) || 12;
    const m = norm - Math.floor(norm / 60) * 60;
    const mWhole = Math.floor(m + 1e-6);
    const frac = m - mWhole;
    return Math.abs(frac) < 0.05
      ? `${h}:${pad2(mWhole)}`
      : `${h}:${pad2(mWhole)}.${Math.round(frac * 10)}`;
  };

  const clockHandDegs = (
    timeMin: number,
  ): {
    readonly hourAz: number;
    readonly minAz: number;
    readonly hourDeg: number;
    readonly minDeg: number;
    readonly gap: number;
  } => {
    const hourAz = norm360(timeMin * 0.5);
    const minAz = norm360(timeMin * 6);
    const rawGap = Math.abs(minAz - hourAz);
    return {
      hourAz,
      minAz,
      hourDeg: 90 - hourAz,
      minDeg: 90 - minAz,
      gap: rawGap > 180 ? 360 - rawGap : rawGap,
    };
  };

  /** Computes leg lengths and angles of a drafting set square placed with `corner` at O. */
  const setSquareGeom = (sq: {
    readonly variant: string;
    readonly corner: number;
    readonly deg: number;
    readonly flip: boolean;
    readonly size: number;
  }): SetSquareGeom => {
    const variant = sq.variant === '45-45-90' ? '45-45-90' : '30-60-90';
    const corner = sq.corner;
    const s = sq.size;
    let len1 = s * 1.15;
    let len2 = len1 / Math.sqrt(3);
    if (variant === '45-45-90') {
      len1 = corner === 45 ? s * 1.24 : s * 0.96;
      len2 = corner === 45 ? len1 / Math.SQRT2 : s * 0.96;
    } else if (corner === 60) {
      len1 = s * 1.26;
      len2 = s * 0.63;
    } else if (corner === 30) {
      len1 = s * 1.26;
      len2 = s * 1.26 * (Math.sqrt(3) / 2);
    }
    const a1 = sq.deg;
    const a2 = sq.deg + (sq.flip ? -1 : 1) * corner;
    return { variant, corner, a1, a2, lo: Math.min(a1, a2), hi: Math.max(a1, a2), len1, len2 };
  };

  /* ======================= State Builders ======================= */

  const defaultState = (): AdState => ({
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
    dmsMode: 'op',
    operator: '-',
    dmsRows: [],
    dmsResult: null,
    dmsDecimal: null,
    dmsActiveAnim: null,
    dmsMiniDeg: 54.27,
    protractor: 'auto',
    vertex: null,
    rays: [],
    bisectors: [],
    tStart: 0,
    tEnd: 0,
    tCur: 0,
    timeUnit: 's',
    vectors: [],
    timeMin: 240,
    clockStartMin: 240,
    clockEndMin: 240,
    showHandGap: true,
    showTrails: false,
    squares: [],
    angles: [],
    ghosts: [],
    freezes: [],
    highlighted: [],
    spotlighted: [],
  });

  const parseDmsRow = (raw: unknown, idx: number): AdDmsRow => {
    const r = record(raw);
    return {
      id: text(r['id']) || `row-${idx}`,
      label: r['label'] ?? '',
      deg: numOf(r['deg'], 0),
      min: numOf(r['min'], 0),
      sec: numOf(r['sec'], 0),
      oldDeg: optNum(r['oldDeg']),
      oldMin: optNum(r['oldMin']),
      oldSec: optNum(r['oldSec']),
      tone: toneOf(r['tone'], idx === 0 ? 'blue' : 'teal'),
    };
  };

  const parseRays = (list: unknown): AdRay[] =>
    util.list(list).map((raw, idx) => {
      const r = record(raw);
      const deg = numOf(r['deg'], numOf(r['startDeg'], 0));
      const rawBounds = r['bounds'];
      const bounds: readonly [number, number] | null =
        Array.isArray(rawBounds) && rawBounds.length >= 2
          ? [numOf(rawBounds[0], 0), numOf(rawBounds[1], 180)]
          : null;
      const omega = numOf(r['omega'], 0);
      return {
        id: text(r['id']) || `ray-${idx}`,
        deg,
        startDeg: numOf(r['startDeg'], deg),
        omega,
        bounds,
        length: optNum(r['length']),
        label: r['label'] ?? '',
        tone: toneOf(r['tone'], idx === 0 ? 'ink' : 'blue'),
        fixed: r['fixed'] === true || (omega === 0 && r['fixed'] !== false && idx === 0),
        style: text(r['style']) || 'ray',
      };
    });

  const parseBisectors = (list: unknown): AdBisector[] =>
    util.list(list).map((raw, idx) => {
      const b = record(raw);
      const fromRay = typeof b['fromRay'] === 'number' ? b['fromRay'] : text(b['fromRay']);
      const toRay = typeof b['toRay'] === 'number' ? b['toRay'] : text(b['toRay']);
      return {
        id: text(b['id']) || `bis-${idx}`,
        fromRay,
        toRay,
        ratio: numOf(b['ratio'], 0.5),
        mode: text(b['mode']) || 'direct',
        label: b['label'] ?? '',
        tone: toneOf(b['tone'], idx % 2 === 0 ? 'teal' : 'amber'),
        showTicks: b['showTicks'] !== false,
      };
    });

  const parseAngles = (list: unknown): AdAngle[] =>
    util.list(list).map((raw, idx) => {
      const a = record(raw);
      return {
        id: text(a['id']) || `ang-${idx}`,
        fromRay: text(a['fromRay']),
        toRay: text(a['toRay']),
        fromVector: text(a['fromVector']),
        toVector: text(a['toVector']),
        role: text(a['role']),
        fromDeg: optNum(a['fromDeg']),
        toDeg: optNum(a['toDeg']),
        dir: text(a['dir']) || 'auto',
        radius: numOf(a['radius'], 52 + idx * 14),
        label: a['label'] ?? '',
        tone: toneOf(a['tone'], idx % 2 === 0 ? 'good' : 'amber'),
        rightAngle: a['rightAngle'] !== false,
        equalTicks: numOf(a['equalTicks'], 0),
        progress: a['progress'] !== undefined ? numOf(a['progress'], 1) : 1,
      };
    });

  const parseVectors = (list: unknown): AdVector[] =>
    util.list(list).map((raw, idx) => {
      const v = record(raw);
      const from = text(v['from']).toUpperCase() || 'N';
      const toward = text(v['toward']).toUpperCase() || 'E';
      const deg = numOf(v['deg'], 0);
      const targetDeg = bearingToMathDeg(v);
      const cur = optNum(v['currentDeg']);
      return {
        id: text(v['id']) || `vec-${idx}`,
        from,
        toward,
        deg,
        azimuth: optNum(v['azimuth']),
        mathDeg: optNum(v['mathDeg']),
        targetDeg,
        currentDeg: cur ?? targetDeg,
        length: numOf(v['length'], 92),
        label: v['label'] ?? '',
        bearingLabel: v['bearingLabel'] ?? formatBearingText(from, toward, deg),
        tone: toneOf(v['tone'], idx === 0 ? 'blue' : idx === 1 ? 'teal' : 'amber'),
        showMeridianArc: v['showMeridianArc'] !== false,
      };
    });

  const parseSquares = (list: unknown): AdSetSquare[] =>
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

  const parseGhosts = (list: unknown): AdGhost[] =>
    util.list(list).map((raw, idx) => {
      const g = record(raw);
      return {
        id: text(g['id']) || `ghost-${idx}`,
        deg: numOf(g['deg'], 45),
        arcFromDeg: optNum(g['arcFromDeg']),
        arcRadius: numOf(g['arcRadius'], 68 + idx * 14),
        arcLabel: g['arcLabel'] ?? '',
        label: g['label'] ?? '',
        tone: toneOf(g['tone'], idx % 2 === 0 ? 'teal' : 'amber'),
        atMin: optNum(g['atMin']),
        variant: text(g['variant']),
        corner: numOf(g['corner'], 90),
        size: numOf(g['size'], 134),
        flip: g['flip'] === true,
        progress: g['progress'] !== undefined ? numOf(g['progress'], 1) : 1,
        revealed: g['revealed'] !== false,
        justPopped: false,
      };
    });

  const parseFreezes = (list: unknown): AdFreeze[] =>
    util.list(list).map((raw, idx) => {
      const f = record(raw);
      return {
        id: text(f['id']) || `freeze-${idx}`,
        t: numOf(f['t'], 0),
        atMin: optNum(f['atMin']),
        rayIds: Array.isArray(f['rayIds']) ? f['rayIds'].map(text) : null,
        label: f['label'] ?? '',
        tone: toneOf(f['tone'], idx % 2 === 0 ? 'good' : 'amber'),
        stamped: f['stamped'] === true,
        justStamped: false,
      };
    });

  const parseVertex = (raw: unknown, defY: number): AdVertex | null => {
    if (typeof raw !== 'object' || raw === null) return null;
    const vx = record(raw);
    return { x: numOf(vx['x'], 320), y: numOf(vx['y'], defY), label: text(vx['label']) || 'O' };
  };

  const parseDmsInto = (next: AdState, inp: Readonly<Record<string, unknown>>): void => {
    next.dmsMode = text(inp['dmsMode'] ?? inp['mode']) === 'convert' ? 'convert' : 'op';
    next.operator = text(inp['operator']) || '-';
    next.dmsRows = util.list(inp['rows']).map(parseDmsRow);
    next.dmsResult =
      inp['result'] !== undefined && inp['result'] !== null ? parseDmsRow(inp['result'], 99) : null;
    next.dmsDecimal = optNum(inp['decimal']);
    if (next.dmsDecimal !== null) {
      next.dmsMiniDeg = next.dmsDecimal;
    } else if (next.dmsRows.length > 0) {
      const r0 = next.dmsRows[0];
      next.dmsMiniDeg = r0.deg + r0.min / 60 + r0.sec / 3600;
    }
  };

  const parseKindFields = (next: AdState, inp: Readonly<Record<string, unknown>>): void => {
    if (next.kind === 'dms') {
      parseDmsInto(next, inp);
    } else if (next.kind === 'rays') {
      next.protractor = text(inp['protractor']) || 'auto';
      next.vertex = parseVertex(inp['vertex'], 226);
      next.rays = parseRays(inp['rays']);
      next.bisectors = parseBisectors(inp['bisectors']);
      next.tStart = numOf(inp['tStart'], 0);
      next.tEnd = numOf(inp['tEnd'], next.tStart);
      next.tCur = numOf(inp['tCur'], next.tStart);
      next.timeUnit = text(inp['timeUnit']) || 's';
    } else if (next.kind === 'compass') {
      next.vectors = parseVectors(inp['vectors'] ?? inp['bearings']);
    } else if (next.kind === 'clock') {
      const explicit = optNum(inp['timeMin']);
      const startMin = explicit ?? numOf(inp['hour'], 4) * 60 + numOf(inp['min'], 0);
      next.timeMin = startMin;
      next.clockStartMin = startMin;
      next.clockEndMin = startMin;
      next.showHandGap = inp['showHandGap'] !== false;
      next.showTrails = inp['showTrails'] === true;
    } else {
      next.vertex = parseVertex(inp['vertex'], 206);
      next.squares = parseSquares(inp['squares']);
    }
  };

  const parseIntoState = (prev: AdState, rawInput: unknown): AdState => {
    const inp = record(rawInput);
    const kindStr = text(inp['kind']);
    const next = defaultState();
    next.kind = isKind(kindStr) ? kindStr : prev.kind;
    next.title = text(inp['title']);
    next.badge = text(inp['badge']);
    next.readout = inp['readout'] ?? '';
    next.readoutTone = toneOf(inp['readoutTone'], 'blue');
    next.caption = inp['caption'] ?? '';
    next.hideReadout = inp['hideReadout'] === true;
    next.hideClock = inp['hideClock'] === true;
    next.showTimer = inp['showTimer'] === true;
    next.showClockReadout = inp['showClockReadout'] === true;
    next.showSpeeds = inp['showSpeeds'] === true;

    parseKindFields(next, inp);
    next.angles = parseAngles(inp['angles']);
    next.ghosts = parseGhosts(inp['ghosts']);
    next.freezes = parseFreezes(inp['freezes']);
    next.highlighted = util.list(inp['highlighted']).map(text).filter(Boolean);
    next.spotlighted = util.list(inp['spotlighted']).map(text).filter(Boolean);
    return next;
  };

  const resolveEndpointDeg = (ref: string | number, map: ReadonlyMap<string, number>): number =>
    typeof ref === 'number' ? ref : (map.get(ref) ?? 0);

  /** Computes current angle map for all rays and live linked bisectors in `rays` mode. */
  const resolveRayMap = (state: AdState, tOverride: number | null = null): Map<string, number> => {
    const map = new Map<string, number>();
    for (const r of state.rays) {
      const deg =
        tOverride !== null && r.omega !== 0
          ? evalBoundedAngle(r.startDeg, r.omega, tOverride, r.bounds).deg
          : r.deg;
      map.set(r.id, deg);
    }
    for (const b of state.bisectors) {
      const a1 = resolveEndpointDeg(b.fromRay, map);
      const a2 = resolveEndpointDeg(b.toRay, map);
      map.set(
        b.id,
        b.mode === 'short' ? a1 + shortestDelta(a1, a2) * b.ratio : lerp(a1, a2, b.ratio),
      );
    }
    return map;
  };

  interface DialGeom {
    readonly cx: number;
    readonly cy: number;
    readonly label: string;
    readonly r: number;
    readonly isFull: boolean;
  }

  const raysGeometry = (state: AdState): DialGeom => {
    const allDegs = [...state.rays.map((r) => r.deg), ...state.ghosts.map((g) => g.deg)];
    for (const r of state.rays) {
      if (r.bounds !== null) allDegs.push(r.bounds[0], r.bounds[1]);
    }
    const needFull =
      state.protractor === 'full' ||
      (state.protractor !== 'semi' && allDegs.some((d) => d < -4 || d > 184));
    if (state.vertex !== null) {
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

  /* ======================= Shared Drawing Helpers ======================= */

  const tickStyleFor = (
    deg: number,
    lens: readonly [number, number, number],
  ): { readonly cls: string; readonly len: number; readonly isMajor: boolean } => {
    if (deg % 30 === 0) return { cls: 'lg-ad-tick-major', len: lens[0], isMajor: true };
    if (deg % 15 === 0) return { cls: 'lg-ad-tick-mid', len: lens[1], isMajor: false };
    return { cls: 'lg-ad-tick-minor', len: lens[2], isMajor: false };
  };

  const shouldLabelDegree = (deg: number, labelStep?: number): boolean =>
    labelStep !== undefined && (labelStep === 30 || deg % 60 === 0 || deg % 90 === 0);

  const drawRadialTicks = (
    layer: SVGGElement,
    spec: {
      readonly cx: number;
      readonly cy: number;
      readonly r: number;
      readonly endDeg: number;
      readonly step: number;
      readonly lens: readonly [number, number, number];
      readonly labelStep?: number;
    },
  ): void => {
    for (let deg = 0; deg <= spec.endDeg; deg += spec.step) {
      const { cls, len, isMajor } = tickStyleFor(deg, spec.lens);
      const p1 = polar(spec.cx, spec.cy, spec.r - len, deg);
      const p2 = polar(spec.cx, spec.cy, spec.r, deg);
      layer.append(
        shape('line', { class: cls, x1: f1(p1.x), y1: f1(p1.y), x2: f1(p2.x), y2: f1(p2.y) }),
      );
      if (isMajor && shouldLabelDegree(deg, spec.labelStep)) {
        const pt = polar(spec.cx, spec.cy, spec.r - 20, deg);
        const lbl = shape('text', { class: 'lg-ad-dial-num', x: f1(pt.x), y: f1(pt.y) });
        lbl.textContent = `${deg}°`;
        layer.append(lbl);
      }
    }
  };

  const drawProtractor = (
    layer: SVGGElement,
    geom: {
      readonly cx: number;
      readonly cy: number;
      readonly r: number;
      readonly isFull: boolean;
    },
  ): void => {
    const { cx, cy, r, isFull } = geom;
    if (isFull) {
      layer.append(
        shape('circle', { class: 'lg-ad-dial-face', cx, cy, r }),
        shape('circle', { class: 'lg-ad-dial-inner-ring', cx, cy, r: r * 0.62 }),
      );
    } else {
      const pL = polar(cx, cy, r, 180);
      const pR = polar(cx, cy, r, 0);
      layer.append(
        shape('path', {
          class: 'lg-ad-dial-face',
          d: `M ${f1(pL.x)} ${f1(pL.y)} A ${f1(r)} ${f1(r)} 0 0 1 ${f1(pR.x)} ${f1(pR.y)} Z`,
        }),
        shape('path', {
          class: 'lg-ad-dial-inner-ring',
          d: sweepArcPath({ x: cx, y: cy, r: r * 0.6 }, 0, 180, false),
        }),
      );
    }
    drawRadialTicks(layer, {
      cx,
      cy,
      r,
      endDeg: isFull ? 350 : 180,
      step: isFull ? 10 : 5,
      lens: [10, 6.5, 4],
      labelStep: isFull ? 60 : 30,
    });
  };

  const appendSectorDetails = (
    g: SVGGElement,
    opts: SectorDrawOpts,
    curTo: number,
    span: number,
  ): void => {
    const stroke = TONE[opts.toneKey].stroke;
    const center = { x: opts.cx, y: opts.cy, r: opts.radius };
    if (opts.rightAngle && Math.abs(span - 90) < 0.9) {
      g.append(
        shape('path', {
          class: 'lg-ad-right-angle',
          d: squareCornerPath(center, opts.fromDeg, curTo, Math.min(15, opts.radius * 0.32)),
          stroke,
        }),
      );
    }
    if (opts.equalTicks > 0) {
      g.append(
        shape('path', {
          class: 'lg-ad-equal-tick',
          d: equalTicksPaths(center, (opts.fromDeg + curTo) / 2, opts.equalTicks),
          stroke,
        }),
      );
    }
  };

  const addSectorChip = (
    ctx: AdRenderCtx,
    opts: SectorDrawOpts,
    midDeg: number,
    span: number,
  ): HTMLElement | null => {
    if (!hasContent(opts.label)) return null;
    const content =
      typeof opts.label === 'string' ? opts.label.replace('{deg}', fmt(span, 0)) : opts.label;
    const chipPos = polar(opts.cx, opts.cy, opts.radius + 20, midDeg);
    return ctx.addChip({
      ...(opts.id !== undefined ? { id: opts.id } : {}),
      x: chipPos.x,
      y: chipPos.y,
      tone: opts.toneKey,
      ghost: opts.dashed === true,
      content,
    });
  };

  const drawAngleSector = (ctx: AdRenderCtx, opts: SectorDrawOpts): void => {
    const tone = TONE[opts.toneKey];
    const p = clamp01(opts.progress ?? 1);
    const curTo = lerp(opts.fromDeg, opts.toDeg, easeOut(p));
    const span = Math.abs(curTo - opts.fromDeg);
    if (span < 0.3) return;
    const center = { x: opts.cx, y: opts.cy, r: opts.radius };
    const g = shape('g');
    const secD = sweepArcPath(center, opts.fromDeg, curTo, true);
    const arcD = sweepArcPath(center, opts.fromDeg, curTo, false);
    if (secD !== '') g.append(shape('path', { class: 'lg-ad-sector', d: secD, fill: tone.fill }));
    if (arcD !== '') {
      g.append(
        shape('path', {
          class: opts.dashed === true ? 'lg-ad-arc-dashed' : 'lg-ad-arc',
          d: arcD,
          stroke: tone.stroke,
        }),
      );
    }
    appendSectorDetails(g, opts, curTo, span);
    opts.layer.append(g);
    const chip = p > 0.25 ? addSectorChip(ctx, opts, (opts.fromDeg + curTo) / 2, span) : null;
    if (opts.id !== undefined && opts.id !== '') ctx.registerTarget(opts.id, g, chip);
  };

  const drawExplicitAngle = (
    ctx: AdRenderCtx,
    ang: AdAngle,
    placement: {
      readonly layer: SVGGElement;
      readonly cx: number;
      readonly cy: number;
      readonly a1: number;
      readonly a2: number;
    },
  ): void => {
    drawAngleSector(ctx, {
      layer: placement.layer,
      cx: placement.cx,
      cy: placement.cy,
      fromDeg: placement.a1,
      toDeg: placement.a2,
      radius: ang.radius,
      toneKey: ang.tone,
      label: ang.label,
      rightAngle: ang.rightAngle,
      equalTicks: ang.equalTicks,
      progress: ang.progress,
      id: ang.id,
      dashed: false,
    });
  };

  const drawVertexBadge = (
    ctx: AdRenderCtx,
    cx: number,
    cy: number,
    opts: { readonly label: string; readonly offsetY: number },
  ): void => {
    const vG = shape('g');
    vG.append(shape('circle', { class: 'lg-ad-vertex-dot', cx, cy, r: 5.5 }));
    ctx.fgLayer.append(vG);
    const vChip = ctx.addChip({
      id: 'vertex',
      x: cx,
      y: cy + opts.offsetY,
      tone: 'ink',
      variant: 'plain',
      content: `$${opts.label}$`,
    });
    ctx.registerTarget('vertex', vG, vChip);
  };

  /* ======================= Mode 1: DMS Renderer ======================= */

  const appendMiniDialArcs = (
    dialG: SVGGElement,
    center: { readonly x: number; readonly y: number; readonly r: number },
    angleVal: number,
  ): void => {
    const secPath = sweepArcPath({ ...center, r: center.r * 0.66 }, 0, angleVal, true);
    if (secPath !== '') {
      dialG.append(
        shape('path', { class: 'lg-ad-sector', d: secPath, fill: TONE.blue.fill }),
        shape('path', {
          class: 'lg-ad-arc',
          d: sweepArcPath({ ...center, r: center.r * 0.66 }, 0, angleVal, false),
          stroke: TONE.blue.stroke,
        }),
      );
    }
    const fracMin = (angleVal - Math.floor(angleVal)) * 60;
    if (fracMin > 0.2) {
      dialG.append(
        shape('path', {
          class: 'lg-ad-arc',
          d: sweepArcPath({ ...center, r: center.r * 0.84 }, 90, 90 - (fracMin / 60) * 360, false),
          stroke: TONE.amber.stroke,
        }),
      );
    }
  };

  const appendMiniDialTicks = (dialG: SVGGElement, cx: number, cy: number, r: number): void => {
    for (let i = 0; i < 60; i += 1) {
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
  };

  const renderDmsMiniDial = (ctx: AdRenderCtx): void => {
    const cx = 112;
    const cy = 152;
    const r = 74;
    const dialG = shape('g');
    dialG.append(
      shape('circle', { class: 'lg-ad-dial-face', cx, cy, r }),
      shape('circle', { class: 'lg-ad-dial-inner-ring', cx, cy, r: r * 0.68 }),
    );
    appendMiniDialTicks(dialG, cx, cy, r);
    const angleVal = clamp(ctx.state.dmsMiniDeg, 0, 359.5);
    appendMiniDialArcs(dialG, { x: cx, y: cy, r }, angleVal);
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
      shape('line', {
        class: 'lg-ad-ray',
        x1: cx,
        y1: cy,
        x2: f1(armTip.x),
        y2: f1(armTip.y),
        stroke: TONE.blue.stroke,
        'marker-end': `url(#${ctx.arrowId('blue')})`,
      }),
      shape('circle', { class: 'lg-ad-vertex-dot', cx, cy, r: 4.5 }),
    );
    ctx.mainLayer.append(dialG);
    ctx.registerTarget('dms-dial', dialG, null);
    ctx.addChip({
      id: 'dms-dial-lbl',
      x: cx,
      y: 254,
      tone: 'blue',
      variant: 'tag',
      content: `$${fmt(angleVal, 2)}^\\circ$`,
    });
  };

  const drawDmsRow = (
    ctx: AdRenderCtx,
    row: AdDmsRow,
    rowIdx: number,
    opts: { readonly yCenter: number; readonly isResult: boolean },
  ): void => {
    const anim = ctx.state.dmsActiveAnim;
    const cols: ReadonlyArray<{
      readonly key: DmsColKey;
      readonly val: number;
      readonly old: number | null;
      readonly unit: string;
      readonly cx: number;
    }> = [
      { key: 'deg', val: row.deg, old: row.oldDeg, unit: '°', cx: 320 },
      { key: 'min', val: row.min, old: row.oldMin, unit: "'", cx: 440 },
      { key: 'sec', val: row.sec, old: row.oldSec, unit: "''", cx: 560 },
    ];
    for (const cd of cols) {
      const g = shape('g');
      const isActive =
        anim !== null &&
        anim.rowIndex === rowIdx &&
        (anim.from === cd.key || (anim.to === cd.key && anim.t >= 0.65));
      const rect = shape('rect', {
        class: 'lg-ad-dms-cell',
        x: cd.cx - 42,
        y: opts.yCenter - 20,
        width: 84,
        height: 40,
        rx: 9,
      });
      if (isActive) rect.setAttribute('data-active', 'true');
      if (opts.isResult) rect.setAttribute('data-result', 'true');
      g.append(rect);
      if (cd.old !== null && cd.old !== cd.val) {
        const oldTxt = shape('text', { class: 'lg-ad-dms-old', x: cd.cx, y: opts.yCenter - 11 });
        oldTxt.textContent = `${fmt(cd.old, 2)}${cd.unit}`;
        const valTxt = shape('text', { class: 'lg-ad-dms-val', x: cd.cx, y: opts.yCenter + 5 });
        valTxt.textContent = `${fmt(cd.val, 2)}${cd.unit}`;
        g.append(oldTxt, valTxt);
      } else {
        const valTxt = shape('text', { class: 'lg-ad-dms-val', x: cd.cx, y: opts.yCenter });
        valTxt.textContent = `${fmt(cd.val, 2)}${cd.unit}`;
        g.append(valTxt);
      }
      ctx.mainLayer.append(g);
      ctx.registerTarget(`${row.id}-${cd.key}`, g, null);
    }
  };

  const drawDmsBoardGrid = (mainLayer: SVGGElement): void => {
    mainLayer.append(
      shape('rect', { class: 'lg-ad-dms-panel', x: 224, y: 18, width: 398, height: 264, rx: 14 }),
    );
    for (const c of [
      { cx: 320, title: '度 (°)' },
      { cx: 440, title: "分 (')" },
      { cx: 560, title: "秒 ('')" },
    ]) {
      mainLayer.append(
        shape('rect', {
          class: 'lg-ad-dms-col-bg',
          x: c.cx - 52,
          y: 30,
          width: 104,
          height: 240,
          rx: 10,
        }),
      );
      const hTxt = shape('text', { class: 'lg-ad-dms-col-head', x: c.cx, y: 46 });
      hTxt.textContent = c.title;
      mainLayer.append(hTxt);
    }
    for (const br of [
      { x: 380, label: "1°=60'" },
      { x: 500, label: "1'=60''" },
    ]) {
      mainLayer.append(
        shape('rect', {
          class: 'lg-ad-dms-bridge',
          x: br.x - 24,
          y: 36,
          width: 48,
          height: 19,
          rx: 9.5,
        }),
      );
      const bt = shape('text', { class: 'lg-ad-dms-bridge-txt', x: br.x, y: 45.5 });
      bt.textContent = br.label;
      mainLayer.append(bt);
    }
  };

  const renderDmsConvert = (ctx: AdRenderCtx): void => {
    const { state, mainLayer } = ctx;
    const anim = state.dmsActiveAnim;
    const decVal = state.dmsDecimal ?? state.dmsMiniDeg;
    const decG = shape('g');
    const decRect = shape('rect', {
      class: 'lg-ad-dms-cell',
      x: 242,
      y: 72,
      width: 362,
      height: 44,
      rx: 10,
    });
    if (anim !== null && (anim.action === 'toDms' || anim.action === 'toDec')) {
      decRect.setAttribute('data-active', 'true');
    }
    decG.append(decRect);
    mainLayer.append(decG);
    ctx.registerTarget('dms-decimal', decG, null);
    ctx.addChip({
      id: 'dms-decimal-chip',
      x: 423,
      y: 94,
      tone: 'blue',
      variant: 'plain',
      content: `$${fmt(decVal, 4)}^\\circ$`,
    });
    const resRow: AdDmsRow = state.dmsResult ??
      state.dmsRows.at(0) ?? {
        id: 'conv',
        label: '',
        deg: Math.floor(decVal),
        min: 0,
        sec: 0,
        oldDeg: null,
        oldMin: null,
        oldSec: null,
        tone: 'blue',
      };
    drawDmsRow(ctx, resRow, 0, { yCenter: 178, isResult: true });
  };

  const renderDmsOp = (ctx: AdRenderCtx): void => {
    const { state, mainLayer } = ctx;
    state.dmsRows.slice(0, 2).forEach((row, idx) => {
      drawDmsRow(ctx, row, idx, { yCenter: idx === 0 ? 92 : 146, isResult: false });
    });
    if (state.dmsRows.length >= 2) {
      const opTxt = shape('text', { class: 'lg-ad-dms-op', x: 248, y: 146 });
      opTxt.textContent = state.operator;
      mainLayer.append(opTxt);
    }
    mainLayer.append(
      shape('line', { class: 'lg-ad-dms-rule', x1: 238, y1: 178, x2: 610, y2: 178 }),
    );
    if (state.dmsResult !== null)
      drawDmsRow(ctx, state.dmsResult, 2, { yCenter: 214, isResult: true });
  };

  const renderDms = (ctx: AdRenderCtx): void => {
    renderDmsMiniDial(ctx);
    drawDmsBoardGrid(ctx.mainLayer);
    if (ctx.state.dmsMode === 'convert') renderDmsConvert(ctx);
    else renderDmsOp(ctx);

    const anim = ctx.state.dmsActiveAnim;
    if (anim === null || !hasContent(anim.pillLabel) || anim.t <= 0 || anim.t >= 1) return;
    const et = easeInOut(anim.t);
    const ctrlX = (anim.fromX + anim.toX) / 2;
    const ctrlY = Math.min(anim.fromY, anim.toY) - 56;
    ctx.fgLayer.append(
      shape('path', {
        class: 'lg-ad-dms-arc',
        d: `M ${f1(anim.fromX)} ${f1(anim.fromY)} Q ${f1(ctrlX)} ${f1(ctrlY)} ${f1(anim.toX)} ${f1(anim.toY)}`,
        'marker-end': `url(#${ctx.arrowId('amber')})`,
      }),
    );
    ctx.addChip({
      id: 'dms-fly-pill',
      x: quad(anim.fromX, ctrlX, anim.toX, et),
      y: quad(anim.fromY, ctrlY, anim.toY, et),
      tone: 'amber',
      variant: 'fly',
      content: anim.pillLabel,
    });
  };

  /* ======================= Mode 2: Rays Renderer ======================= */

  const attachFreezeCallout = (
    ctx: AdRenderCtx,
    f: AdFreeze,
    leader: {
      readonly parent: SVGGElement;
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly sideX: number;
      readonly sideY: number;
      readonly opacity?: number;
    },
  ): HTMLElement | null => {
    if (!hasContent(f.label)) return null;
    leader.parent.append(
      shape('line', {
        class: 'lg-ad-ray-freeze',
        x1: f1(leader.x1),
        y1: f1(leader.y1),
        x2: f1(leader.x2),
        y2: f1(leader.sideY),
        stroke: TONE[f.tone].stroke,
        ...(leader.opacity !== undefined ? { opacity: leader.opacity } : {}),
      }),
    );
    return ctx.addChip({
      id: f.id,
      x: leader.sideX,
      y: leader.sideY,
      tone: f.tone,
      ghost: true,
      pop: f.justStamped,
      content: f.label,
    });
  };

  const renderOneRayFreeze = (
    ctx: AdRenderCtx,
    f: AdFreeze,
    geom: { readonly cx: number; readonly cy: number; readonly r: number },
    counters: { left: number; right: number },
  ): void => {
    const fMap = resolveRayMap(ctx.state, f.t);
    const stroke = TONE[f.tone].stroke;
    const g = shape('g');
    const ids =
      f.rayIds ?? ctx.state.rays.filter((item) => item.omega !== 0).map((item) => item.id);
    let anchor: { readonly deg: number; readonly x: number; readonly y: number } | null = null;
    for (const rid of ids) {
      const fDeg = fMap.get(rid);
      if (fDeg === undefined) continue;
      const tip = polar(geom.cx, geom.cy, geom.r - 10, fDeg);
      anchor ??= { deg: fDeg, x: tip.x, y: tip.y };
      g.append(
        shape('line', {
          class: 'lg-ad-ray-freeze',
          x1: geom.cx,
          y1: geom.cy,
          x2: f1(tip.x),
          y2: f1(tip.y),
          stroke,
        }),
        shape('circle', { cx: f1(tip.x), cy: f1(tip.y), r: 3.2, fill: stroke, opacity: 0.72 }),
      );
    }
    let chip: HTMLElement | null = null;
    if (anchor !== null) {
      const onLeft = Math.cos(anchor.deg * DEG2RAD) < 0;
      const sideX = onLeft ? 92 : VW - 92;
      const sideY = 44 + (onLeft ? counters.left++ : counters.right++) * 36;
      chip = attachFreezeCallout(ctx, f, {
        parent: g,
        x1: anchor.x,
        y1: anchor.y,
        x2: sideX + (onLeft ? 58 : -58),
        sideX,
        sideY,
        opacity: 0.5,
      });
    }
    ctx.ghostLayer.append(g);
    ctx.registerTarget(f.id, g, chip);
  };

  const renderOneRayGhost = (
    ctx: AdRenderCtx,
    gh: AdGhost,
    geom: { readonly cx: number; readonly cy: number; readonly r: number },
  ): void => {
    const stroke = TONE[gh.tone].stroke;
    const g = shape('g');
    const tip = polar(geom.cx, geom.cy, (geom.r - 8) * easeOut(clamp01(gh.progress)), gh.deg);
    g.append(
      shape('line', {
        class: 'lg-ad-ray-ghost',
        x1: geom.cx,
        y1: geom.cy,
        x2: f1(tip.x),
        y2: f1(tip.y),
        stroke,
        'marker-end': `url(#${ctx.arrowId(gh.tone)})`,
      }),
    );
    if (gh.arcFromDeg !== null) {
      drawAngleSector(ctx, {
        layer: ctx.ghostLayer,
        cx: geom.cx,
        cy: geom.cy,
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
    ctx.ghostLayer.append(g);
    const chip =
      hasContent(gh.label) && gh.progress > 0.35
        ? ctx.addChip({
            id: gh.id,
            ...polar(geom.cx, geom.cy, geom.r + 14, gh.deg),
            tone: gh.tone,
            ghost: true,
            pop: gh.justPopped,
            content: gh.label,
          })
        : null;
    ctx.registerTarget(gh.id, g, chip);
  };

  const appendBisectorTicks = (
    g: SVGGElement,
    center: { readonly x: number; readonly y: number; readonly r: number },
    span: { readonly a1: number; readonly bDeg: number; readonly a2: number },
    style: { readonly stroke: string; readonly tickCount: number },
  ): void => {
    const d1 = sweepArcPath(center, span.a1, span.bDeg, false);
    const d2 = sweepArcPath(center, span.bDeg, span.a2, false);
    if (d1 !== '')
      g.append(shape('path', { class: 'lg-ad-arc-dashed', d: d1, stroke: style.stroke }));
    if (d2 !== '')
      g.append(shape('path', { class: 'lg-ad-arc-dashed', d: d2, stroke: style.stroke }));
    g.append(
      shape('path', {
        class: 'lg-ad-equal-tick',
        d: equalTicksPaths(center, (span.a1 + span.bDeg) / 2, style.tickCount),
        stroke: style.stroke,
      }),
      shape('path', {
        class: 'lg-ad-equal-tick',
        d: equalTicksPaths(center, (span.bDeg + span.a2) / 2, style.tickCount),
        stroke: style.stroke,
      }),
    );
  };

  const renderRayBisectors = (
    ctx: AdRenderCtx,
    geom: { readonly cx: number; readonly cy: number; readonly r: number },
    rayMap: ReadonlyMap<string, number>,
  ): void => {
    ctx.state.bisectors.forEach((b, bIdx) => {
      const bDeg = rayMap.get(b.id);
      if (bDeg === undefined) return;
      const a1 = resolveEndpointDeg(b.fromRay, rayMap);
      const a2 = resolveEndpointDeg(b.toRay, rayMap);
      const stroke = TONE[b.tone].stroke;
      const g = shape('g');
      const tip = polar(geom.cx, geom.cy, geom.r - 12, bDeg);
      g.append(
        shape('line', {
          class: 'lg-ad-ray-bisector',
          x1: geom.cx,
          y1: geom.cy,
          x2: f1(tip.x),
          y2: f1(tip.y),
          stroke,
          'marker-end': `url(#${ctx.arrowId(b.tone)})`,
        }),
      );
      if (b.showTicks && Math.abs(b.ratio - 0.5) < 0.02 && Math.abs(a2 - a1) > 8) {
        appendBisectorTicks(
          g,
          { x: geom.cx, y: geom.cy, r: 34 + bIdx * 10 },
          { a1, bDeg, a2 },
          { stroke, tickCount: bIdx % 2 === 0 ? 1 : 2 },
        );
      }
      ctx.fgLayer.append(g);
      const chip = hasContent(b.label)
        ? ctx.addChip({
            id: b.id,
            ...polar(geom.cx, geom.cy, geom.r + 15, bDeg),
            tone: b.tone,
            content: b.label,
          })
        : null;
      ctx.registerTarget(b.id, g, chip);
    });
  };

  const drawRayBoundWalls = (ctx: AdRenderCtx, geom: DialGeom): void => {
    const drawn = new Set<string>();
    for (const ray of ctx.state.rays) {
      if (ray.bounds === null) continue;
      for (const bd of ray.bounds) {
        const key = f1(bd);
        if (drawn.has(key)) continue;
        drawn.add(key);
        const p1 = polar(geom.cx, geom.cy, geom.r - 12, bd);
        const p2 = polar(geom.cx, geom.cy, geom.r + 6, bd);
        ctx.mainLayer.append(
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
  };

  const renderPrimaryRays = (ctx: AdRenderCtx, geom: DialGeom): void => {
    for (const ray of ctx.state.rays) {
      const stroke = TONE[ray.tone].stroke;
      const len = ray.length ?? geom.r - 4;
      const tip = polar(geom.cx, geom.cy, len, ray.deg);
      const g = shape('g');
      g.append(
        shape('line', {
          class: ray.fixed ? 'lg-ad-ray-fixed' : 'lg-ad-ray',
          x1: geom.cx,
          y1: geom.cy,
          x2: f1(tip.x),
          y2: f1(tip.y),
          stroke,
          ...(ray.style !== 'segment' ? { 'marker-end': `url(#${ctx.arrowId(ray.tone)})` } : {}),
        }),
      );
      if (ray.style === 'line') {
        const opp = polar(geom.cx, geom.cy, len * 0.72, ray.deg + 180);
        g.append(
          shape('line', {
            class: 'lg-ad-ray-fixed',
            x1: geom.cx,
            y1: geom.cy,
            x2: f1(opp.x),
            y2: f1(opp.y),
            stroke,
          }),
        );
      }
      ctx.fgLayer.append(g);
      const chip = hasContent(ray.label)
        ? ctx.addChip({
            id: ray.id,
            ...polar(geom.cx, geom.cy, len + 18, ray.deg),
            tone: ray.tone,
            content: ray.label,
          })
        : null;
      ctx.registerTarget(ray.id, g, chip);
    }
  };

  const renderRayAngles = (
    ctx: AdRenderCtx,
    geom: DialGeom,
    rayMap: ReadonlyMap<string, number>,
  ): void => {
    for (const ang of ctx.state.angles) {
      const a1 = ang.fromRay !== '' ? (rayMap.get(ang.fromRay) ?? null) : ang.fromDeg;
      const a2 = ang.toRay !== '' ? (rayMap.get(ang.toRay) ?? null) : ang.toDeg;
      if (a1 !== null && a2 !== null) {
        drawExplicitAngle(ctx, ang, { layer: ctx.mainLayer, cx: geom.cx, cy: geom.cy, a1, a2 });
      }
    }
  };

  const renderRays = (ctx: AdRenderCtx): void => {
    const geom = raysGeometry(ctx.state);
    drawProtractor(ctx.mainLayer, geom);
    drawRayBoundWalls(ctx, geom);
    const rayMap = resolveRayMap(ctx.state, null);
    const freezeCounters = { left: 0, right: 0 };
    for (const f of ctx.state.freezes) {
      if (f.stamped) renderOneRayFreeze(ctx, f, geom, freezeCounters);
    }
    for (const gh of ctx.state.ghosts) {
      if (gh.revealed) renderOneRayGhost(ctx, gh, geom);
    }
    renderRayAngles(ctx, geom, rayMap);
    renderRayBisectors(ctx, geom, rayMap);
    renderPrimaryRays(ctx, geom);
    drawVertexBadge(ctx, geom.cx, geom.cy, { label: geom.label, offsetY: geom.isFull ? 20 : 22 });
  };

  /* ======================= Mode 3: Compass Renderer ======================= */

  const renderCompassBase = (ctx: AdRenderCtx, cx: number, cy: number, r: number): void => {
    ctx.mainLayer.append(
      shape('circle', { class: 'lg-ad-dial-face', cx, cy, r }),
      shape('circle', { class: 'lg-ad-dial-inner-ring', cx, cy, r: r * 0.56 }),
    );
    drawRadialTicks(ctx.mainLayer, { cx, cy, r, endDeg: 355, step: 5, lens: [9, 6, 3.5] });
    const axisLen = r + 14;
    const inkArrow = `url(#${ctx.arrowId('ink')})`;
    const starPts = Array.from({ length: 8 }, (_, i) => {
      const pt = polar(cx, cy, i % 2 === 0 ? 18 : 6, 90 - i * 45);
      return `${f1(pt.x)},${f1(pt.y)}`;
    }).join(' ');
    ctx.mainLayer.append(
      shape('line', {
        class: 'lg-ad-compass-axis',
        x1: cx,
        y1: cy + axisLen,
        x2: cx,
        y2: cy - axisLen,
        'marker-end': inkArrow,
      }),
      shape('line', {
        class: 'lg-ad-compass-axis',
        x1: cx - axisLen,
        y1: cy,
        x2: cx + axisLen,
        y2: cy,
        'marker-end': inkArrow,
      }),
      shape('polygon', { class: 'lg-ad-compass-star', points: starPts }),
    );
    for (const c of [
      { id: 'dir-N', x: cx, y: cy - r - 25, label: '北 N' },
      { id: 'dir-S', x: cx, y: cy + r + 24, label: '南 S' },
      { id: 'dir-E', x: cx + r + 30, y: cy, label: '东 E' },
      { id: 'dir-W', x: cx - r - 30, y: cy, label: '西 W' },
    ]) {
      ctx.addChip({ id: c.id, x: c.x, y: c.y, tone: 'ink', variant: 'plain', content: c.label });
    }
  };

  const renderCompassVector = (
    ctx: AdRenderCtx,
    v: AdVector,
    meta: { readonly cx: number; readonly cy: number; readonly r: number; readonly idx: number },
  ): void => {
    const tone = TONE[v.tone];
    const mDeg = meridianMathDeg(v.from);
    const delta = shortestDelta(mDeg, v.currentDeg);
    if (v.showMeridianArc && Math.abs(delta) > 0.5) {
      const center = { x: meta.cx, y: meta.cy, r: 42 + (meta.idx % 2) * 14 };
      const secD = sweepArcPath(center, mDeg, mDeg + delta, true);
      const arcD = sweepArcPath(center, mDeg, mDeg + delta, false);
      if (secD !== '')
        ctx.mainLayer.append(shape('path', { class: 'lg-ad-sector', d: secD, fill: tone.fill }));
      if (arcD !== '')
        ctx.mainLayer.append(shape('path', { class: 'lg-ad-arc', d: arcD, stroke: tone.stroke }));
    }
    const tip = polar(meta.cx, meta.cy, v.length, v.currentDeg);
    const g = shape('g');
    g.append(
      shape('line', {
        class: 'lg-ad-ray',
        x1: meta.cx,
        y1: meta.cy,
        x2: f1(tip.x),
        y2: f1(tip.y),
        stroke: tone.stroke,
        'marker-end': `url(#${ctx.arrowId(v.tone)})`,
      }),
    );
    ctx.fgLayer.append(g);
    const outPos = polar(meta.cx, meta.cy, meta.r + 24, v.currentDeg);
    const lbl =
      hasContent(v.label) && hasContent(v.bearingLabel)
        ? `${text(v.label)} · ${text(v.bearingLabel)}`
        : hasContent(v.label)
          ? v.label
          : v.bearingLabel;
    const chip = hasContent(lbl)
      ? ctx.addChip({
          id: v.id,
          x: clamp(outPos.x + (Math.cos(v.currentDeg * DEG2RAD) >= 0 ? 36 : -36), 88, VW - 88),
          y: clamp(outPos.y, 34, VH - 34),
          tone: v.tone,
          content: lbl,
        })
      : null;
    ctx.registerTarget(v.id, g, chip);
  };

  const resolveCompassEndpoints = (
    ang: AdAngle,
    vecMap: ReadonlyMap<string, number>,
  ): readonly [number, number] | null => {
    const a1 = ang.fromVector !== '' ? (vecMap.get(ang.fromVector) ?? null) : ang.fromDeg;
    const rawA2 = ang.toVector !== '' ? (vecMap.get(ang.toVector) ?? null) : ang.toDeg;
    if (a1 === null || rawA2 === null) return null;
    const useShortest = ang.dir === 'auto' && ang.fromVector !== '' && ang.toVector !== '';
    return [a1, useShortest ? a1 + shortestDelta(a1, rawA2) : rawA2];
  };

  const renderCompassAngles = (
    ctx: AdRenderCtx,
    cx: number,
    cy: number,
    vecMap: ReadonlyMap<string, number>,
  ): void => {
    for (const ang of ctx.state.angles) {
      const span = resolveCompassEndpoints(ang, vecMap);
      if (span === null) continue;
      drawExplicitAngle(ctx, ang, { layer: ctx.mainLayer, cx, cy, a1: span[0], a2: span[1] });
    }
  };

  const renderCompassGhosts = (ctx: AdRenderCtx, cx: number, cy: number, r: number): void => {
    for (const gh of ctx.state.ghosts) {
      if (!gh.revealed) continue;
      const tip = polar(cx, cy, r - 12, gh.deg);
      const g = shape('g');
      g.append(
        shape('line', {
          class: 'lg-ad-ray-ghost',
          x1: cx,
          y1: cy,
          x2: f1(tip.x),
          y2: f1(tip.y),
          stroke: TONE[gh.tone].stroke,
          'marker-end': `url(#${ctx.arrowId(gh.tone)})`,
        }),
      );
      ctx.ghostLayer.append(g);
      const chip = hasContent(gh.label)
        ? ctx.addChip({
            id: gh.id,
            ...polar(cx, cy, r + 16, gh.deg),
            tone: gh.tone,
            ghost: true,
            content: gh.label,
          })
        : null;
      ctx.registerTarget(gh.id, g, chip);
    }
  };

  const renderCompass = (ctx: AdRenderCtx): void => {
    const cx = 320;
    const cy = 152;
    const r = 104;
    renderCompassBase(ctx, cx, cy, r);
    const vecMap = new Map<string, number>(ctx.state.vectors.map((v) => [v.id, v.currentDeg]));
    renderCompassAngles(ctx, cx, cy, vecMap);
    renderCompassGhosts(ctx, cx, cy, r);
    ctx.state.vectors.forEach((v, idx) => renderCompassVector(ctx, v, { cx, cy, r, idx }));
    const oG = shape('g');
    oG.append(shape('circle', { class: 'lg-ad-vertex-dot', cx, cy, r: 5 }));
    ctx.fgLayer.append(oG);
    ctx.registerTarget('origin', oG, null);
  };

  /* ======================= Mode 4: Clock Renderer ======================= */

  const renderClockTrails = (ctx: AdRenderCtx, cx: number, cy: number, r: number): void => {
    const { state } = ctx;
    if (!state.showTrails || Math.abs(state.timeMin - state.clockStartMin) <= 0.2) return;
    const deltaMin = state.timeMin - state.clockStartMin;
    const hStart = 90 - state.clockStartMin * 0.5;
    const mStart = 90 - state.clockStartMin * 6;
    const hTrail = sweepArcPath(
      { x: cx, y: cy, r: r * 0.44 },
      hStart,
      hStart - deltaMin * 0.5,
      false,
    );
    const mTrail = sweepArcPath(
      { x: cx, y: cy, r: r * 0.72 },
      mStart,
      mStart - clamp(deltaMin * 6, -355, 355),
      false,
    );
    if (hTrail !== '')
      ctx.mainLayer.append(
        shape('path', { class: 'lg-ad-clock-trail', d: hTrail, stroke: TONE.ink.stroke }),
      );
    if (mTrail !== '')
      ctx.mainLayer.append(
        shape('path', { class: 'lg-ad-clock-trail', d: mTrail, stroke: TONE.blue.stroke }),
      );
  };

  const renderClockFace = (ctx: AdRenderCtx, cx: number, cy: number, r: number): void => {
    ctx.mainLayer.append(
      shape('circle', { class: 'lg-ad-clock-bezel', cx, cy, r }),
      shape('circle', { class: 'lg-ad-dial-inner-ring', cx, cy, r: r * 0.62 }),
    );
    for (let i = 0; i < 60; i += 1) {
      const deg = 90 - i * 6;
      const isHour = i % 5 === 0;
      const p1 = polar(cx, cy, r - (isHour ? 11 : 5.5), deg);
      const p2 = polar(cx, cy, r - 2, deg);
      ctx.mainLayer.append(
        shape('line', {
          class: isHour ? 'lg-ad-tick-major' : 'lg-ad-tick-minor',
          x1: f1(p1.x),
          y1: f1(p1.y),
          x2: f1(p2.x),
          y2: f1(p2.y),
        }),
      );
      if (isHour) {
        const np = polar(cx, cy, r - 22, deg);
        const nt = shape('text', { class: 'lg-ad-clock-num', x: f1(np.x), y: f1(np.y) });
        nt.textContent = String(i === 0 ? 12 : i / 5);
        ctx.mainLayer.append(nt);
      }
    }
    renderClockTrails(ctx, cx, cy, r);
  };

  const buildClockFreezeGroup = (
    cx: number,
    cy: number,
    fh: ReturnType<typeof clockHandDegs>,
    meta: { readonly sd: number; readonly idx: number; readonly tone: AdPalette },
  ): SVGGElement => {
    const center = { x: cx, y: cy, r: 54 + (meta.idx % 2) * 14 };
    const g = shape('g');
    const secD = sweepArcPath(center, fh.hourDeg, fh.hourDeg + meta.sd, true);
    const arcD = sweepArcPath(center, fh.hourDeg, fh.hourDeg + meta.sd, false);
    if (secD !== '')
      g.append(shape('path', { class: 'lg-ad-sector', d: secD, fill: meta.tone.fill }));
    if (arcD !== '')
      g.append(shape('path', { class: 'lg-ad-arc-dashed', d: arcD, stroke: meta.tone.stroke }));
    const hTip = polar(cx, cy, 56, fh.hourDeg);
    const mTip = polar(cx, cy, 80, fh.minDeg);
    g.append(
      shape('line', {
        class: 'lg-ad-clock-hand-ghost',
        x1: cx,
        y1: cy,
        x2: f1(hTip.x),
        y2: f1(hTip.y),
        stroke: meta.tone.stroke,
      }),
      shape('line', {
        class: 'lg-ad-clock-hand-ghost',
        x1: cx,
        y1: cy,
        x2: f1(mTip.x),
        y2: f1(mTip.y),
        stroke: meta.tone.stroke,
      }),
    );
    return g;
  };

  const renderOneClockFreeze = (
    ctx: AdRenderCtx,
    f: AdFreeze,
    meta: { readonly cx: number; readonly cy: number; readonly r: number; readonly idx: number },
  ): void => {
    const fh = clockHandDegs(f.atMin ?? f.t);
    const sd = shortestDelta(fh.hourDeg, fh.minDeg);
    const g = buildClockFreezeGroup(meta.cx, meta.cy, fh, {
      sd,
      idx: meta.idx,
      tone: TONE[f.tone],
    });
    ctx.ghostLayer.append(g);
    const midDeg = fh.hourDeg + sd / 2;
    const onRight = Math.cos(midDeg * DEG2RAD) >= 0;
    const sideX = onRight ? meta.cx + meta.r + 88 : meta.cx - meta.r - 88;
    const sideY = clamp(
      meta.cy - Math.sin(midDeg * DEG2RAD) * 76 + (meta.idx % 2 === 0 ? -10 : 14),
      48,
      VH - 48,
    );
    const arcPt = polar(meta.cx, meta.cy, meta.r + 4, midDeg);
    const chip = attachFreezeCallout(ctx, f, {
      parent: ctx.ghostLayer,
      x1: arcPt.x,
      y1: arcPt.y,
      x2: sideX + (onRight ? -46 : 46),
      sideX,
      sideY,
    });
    ctx.registerTarget(f.id, g, chip);
  };

  const renderClockHands = (
    ctx: AdRenderCtx,
    cx: number,
    cy: number,
    cur: ReturnType<typeof clockHandDegs>,
  ): void => {
    const hTip = polar(cx, cy, 58, cur.hourDeg);
    const mTip = polar(cx, cy, 86, cur.minDeg);
    const hG = shape('g');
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
    const mG = shape('g');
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
    ctx.fgLayer.append(hG, mG, shape('circle', { class: 'lg-ad-clock-jewel', cx, cy, r: 5.5 }));
    ctx.registerTarget('hour-hand', hG, null);
    ctx.registerTarget('minute-hand', mG, null);
  };

  const renderClockGhostSectors = (ctx: AdRenderCtx, cx: number, cy: number): void => {
    for (const gh of ctx.state.ghosts) {
      if (!gh.revealed || gh.atMin === null) continue;
      const fh = clockHandDegs(gh.atMin);
      drawAngleSector(ctx, {
        layer: ctx.ghostLayer,
        cx,
        cy,
        fromDeg: fh.hourDeg,
        toDeg: fh.hourDeg + shortestDelta(fh.hourDeg, fh.minDeg),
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
  };

  const renderClockOverlays = (
    ctx: AdRenderCtx,
    cx: number,
    cy: number,
    cur: ReturnType<typeof clockHandDegs>,
  ): void => {
    renderClockGhostSectors(ctx, cx, cy);
    const curSd = shortestDelta(cur.hourDeg, cur.minDeg);
    if (ctx.state.showHandGap && Math.abs(curSd) > 0.6) {
      const hideGapLabel = ctx.state.hideClock || ctx.state.hideReadout;
      drawAngleSector(ctx, {
        layer: ctx.mainLayer,
        cx,
        cy,
        fromDeg: cur.hourDeg,
        toDeg: cur.hourDeg + curSd,
        radius: 44,
        toneKey: Math.abs(cur.gap - 90) < 1 ? 'good' : 'blue',
        label: hideGapLabel ? '' : `$${fmt(cur.gap, 1)}^\\circ$`,
        rightAngle: true,
        equalTicks: 0,
        progress: 1,
        id: 'clock-gap',
        dashed: false,
      });
    }
    for (const ang of ctx.state.angles) {
      drawExplicitAngle(ctx, ang, {
        layer: ctx.mainLayer,
        cx,
        cy,
        a1: ang.fromDeg ?? cur.hourDeg,
        a2: ang.toDeg ?? cur.hourDeg + curSd,
      });
    }
  };

  const renderClock = (ctx: AdRenderCtx): void => {
    const cx = 320;
    const cy = 150;
    const r = 112;
    renderClockFace(ctx, cx, cy, r);
    ctx.state.freezes
      .filter((f) => f.stamped)
      .forEach((f, idx) => renderOneClockFreeze(ctx, f, { cx, cy, r, idx }));
    const cur = clockHandDegs(ctx.state.timeMin);
    renderClockOverlays(ctx, cx, cy, cur);
    renderClockHands(ctx, cx, cy, cur);
    if (ctx.state.showSpeeds) {
      ctx.addChip({
        id: 'speed-min',
        x: 96,
        y: 62,
        tone: 'blue',
        variant: 'tag',
        content: '分针 $6^\\circ/\\text{分}$',
      });
      ctx.addChip({
        id: 'speed-hour',
        x: 96,
        y: 98,
        tone: 'ink',
        variant: 'tag',
        content: '时针 $0.5^\\circ/\\text{分}$',
      });
    }
  };

  /* ======================= Mode 5: SetSquare Renderer ======================= */

  const setSquarePath = (
    cx: number,
    cy: number,
    geom: SetSquareGeom,
  ): { readonly d: string; readonly gx: number; readonly gy: number } => {
    const p1 = polar(cx, cy, geom.len1, geom.a1);
    const p2 = polar(cx, cy, geom.len2, geom.a2);
    const gx = (cx + p1.x + p2.x) / 3;
    const gy = (cy + p1.y + p2.y) / 3;
    const s = 0.54;
    const i0x = lerp(gx, cx, s);
    const i0y = lerp(gy, cy, s);
    const i1x = lerp(gx, p1.x, s);
    const i1y = lerp(gy, p1.y, s);
    const i2x = lerp(gx, p2.x, s);
    const i2y = lerp(gy, p2.y, s);
    return {
      d: `M ${f1(cx)} ${f1(cy)} L ${f1(p1.x)} ${f1(p1.y)} L ${f1(p2.x)} ${f1(p2.y)} Z M ${f1(i0x)} ${f1(i0y)} L ${f1(i1x)} ${f1(i1y)} L ${f1(i2x)} ${f1(i2y)} Z`,
      gx,
      gy,
    };
  };

  const validSpan = (lo: number, hi: number): readonly [number, number] | null =>
    hi > lo + 0.5 ? [lo, hi] : null;

  const resolveRoleSpan = (
    role: string,
    g0: SetSquareGeom,
    g1: SetSquareGeom,
  ): readonly [number, number] | null => {
    if (role === 'overlap') return validSpan(Math.max(g0.lo, g1.lo), Math.min(g0.hi, g1.hi));
    if (role === 'outer-left') return validSpan(Math.min(g0.lo, g1.lo), Math.max(g0.lo, g1.lo));
    if (role === 'outer-right') return validSpan(Math.min(g0.hi, g1.hi), Math.max(g0.hi, g1.hi));
    if (role === 'total') return [Math.min(g0.lo, g1.lo), Math.max(g0.hi, g1.hi)];
    return null;
  };

  const resolveSetSquareAngle = (
    ang: AdAngle,
    geoms: readonly SetSquareGeom[],
  ): readonly [number, number] | null => {
    if (ang.role !== '' && geoms.length >= 2) return resolveRoleSpan(ang.role, geoms[0], geoms[1]);
    return ang.fromDeg !== null && ang.toDeg !== null ? [ang.fromDeg, ang.toDeg] : null;
  };

  const appendSetSquareTicks = (
    g: SVGGElement,
    sq: AdSetSquare,
    geom: SetSquareGeom,
    origin: { readonly cx: number; readonly cy: number; readonly stroke: string },
  ): void => {
    const perpDeg = (geom.a1 + (sq.flip ? -90 : 90)) * DEG2RAD;
    const perpX = Math.cos(perpDeg);
    const perpY = -Math.sin(perpDeg);
    for (let i = 1; i < 8; i += 1) {
      const p = polar(origin.cx, origin.cy, (geom.len1 * i) / 8, geom.a1);
      const tl = i % 2 === 0 ? 7 : 4;
      g.append(
        shape('line', {
          class: 'lg-ad-setsquare-tick',
          x1: f1(p.x),
          y1: f1(p.y),
          x2: f1(p.x + perpX * tl),
          y2: f1(p.y + perpY * tl),
          stroke: origin.stroke,
        }),
      );
    }
  };

  const appendSetSquareLegChips = (
    ctx: AdRenderCtx,
    sq: AdSetSquare,
    geom: SetSquareGeom,
    origin: { readonly cx: number; readonly cy: number },
  ): void => {
    const legs: ReadonlyArray<readonly [string, number, number, unknown]> = [
      [`${sq.id}-leg1`, geom.len1 + 15, geom.a1, sq.legLabels.at(0)],
      [`${sq.id}-leg2`, geom.len2 + 15, geom.a2, sq.legLabels.at(1)],
    ];
    for (const [id, len, deg, content] of legs) {
      if (hasContent(content)) {
        ctx.addChip({
          id,
          ...polar(origin.cx, origin.cy, len, deg),
          tone: sq.tone,
          variant: 'plain',
          content,
        });
      }
    }
  };

  const renderOneSetSquare = (
    ctx: AdRenderCtx,
    sq: AdSetSquare,
    geom: SetSquareGeom,
    meta: { readonly cx: number; readonly cy: number; readonly idx: number },
  ): void => {
    const built = setSquarePath(meta.cx, meta.cy, geom);
    const tone = TONE[sq.tone];
    const g = shape('g');
    g.append(
      shape('path', {
        class: 'lg-ad-setsquare-body',
        d: built.d,
        fill: tone.fill,
        stroke: tone.stroke,
      }),
    );
    appendSetSquareTicks(g, sq, geom, { cx: meta.cx, cy: meta.cy, stroke: tone.stroke });
    if (Math.abs(geom.corner - 90) < 0.5) {
      g.append(
        shape('path', {
          class: 'lg-ad-right-angle',
          d: squareCornerPath({ x: meta.cx, y: meta.cy }, geom.a1, geom.a2, 13 + meta.idx * 3),
          stroke: tone.stroke,
        }),
      );
    }
    ctx.mainLayer.append(g);
    appendSetSquareLegChips(ctx, sq, geom, meta);
    const chip = hasContent(sq.label)
      ? ctx.addChip({
          id: sq.id,
          x: built.gx,
          y: built.gy,
          tone: sq.tone,
          variant: 'tag',
          content: sq.label,
        })
      : null;
    ctx.registerTarget(sq.id, g, chip);
  };

  const renderSetSquareGhosts = (ctx: AdRenderCtx, cx: number, cy: number): void => {
    for (const gh of ctx.state.ghosts) {
      if (!gh.revealed) continue;
      const gGeom = setSquareGeom({
        variant: gh.variant || '45-45-90',
        corner: gh.corner,
        deg: gh.deg,
        flip: gh.flip,
        size: gh.size,
      });
      const built = setSquarePath(cx, cy, gGeom);
      const tone = TONE[gh.tone];
      const g = shape('g');
      g.append(
        shape('path', {
          class: 'lg-ad-setsquare-ghost',
          d: built.d,
          fill: tone.fill,
          stroke: tone.stroke,
        }),
      );
      ctx.ghostLayer.append(g);
      const chip = hasContent(gh.label)
        ? ctx.addChip({
            id: gh.id,
            x: built.gx,
            y: built.gy,
            tone: gh.tone,
            ghost: true,
            content: gh.label,
          })
        : null;
      ctx.registerTarget(gh.id, g, chip);
    }
  };

  const renderSetSquare = (ctx: AdRenderCtx): void => {
    const cx = ctx.state.vertex?.x ?? 320;
    const cy = ctx.state.vertex?.y ?? 214;
    const vLabel = ctx.state.vertex?.label || 'O';
    drawProtractor(ctx.mainLayer, { cx, cy, r: 154, isFull: false });
    renderSetSquareGhosts(ctx, cx, cy);

    const geoms = ctx.state.squares.map(setSquareGeom);
    ctx.state.squares.forEach((sq, idx) =>
      renderOneSetSquare(ctx, sq, geoms[idx], { cx, cy, idx }),
    );
    for (const ang of ctx.state.angles) {
      const span = resolveSetSquareAngle(ang, geoms);
      if (span !== null) {
        drawExplicitAngle(ctx, ang, { layer: ctx.fgLayer, cx, cy, a1: span[0], a2: span[1] });
      }
    }
    drawVertexBadge(ctx, cx, cy, { label: vLabel, offsetY: 22 });
  };

  /* ======================= DMS Field Helpers ======================= */

  const dmsColVal = (row: AdDmsRow, col: DmsColKey): number => row[col];

  const setDmsCol = (row: AdDmsRow, col: DmsColKey, val: number, old: number): void => {
    row[col] = val;
    if (col === 'deg') row.oldDeg = old;
    else if (col === 'min') row.oldMin = old;
    else row.oldSec = old;
  };

  const dmsUnitTex = (col: DmsColKey): string =>
    col === 'deg' ? '^\\circ' : col === 'min' ? "'" : "''";

  /* ======================= Component Class ======================= */

  interface AdChromeNodes {
    readonly head: HTMLElement;
    readonly left: HTMLElement;
    readonly title: HTMLElement;
    readonly badge: HTMLElement;
    readonly readout: HTMLElement;
    readonly chips: HTMLElement;
    readonly caption: HTMLElement;
  }

  interface AdLayerNodes {
    readonly bg: SVGGElement;
    readonly ghost: SVGGElement;
    readonly main: SVGGElement;
    readonly fg: SVGGElement;
  }

  interface DegreeTarget {
    readonly item: { deg: number };
    readonly fromDeg: number;
    readonly toDeg: number;
  }

  const buildDialShell = (
    uid: number,
    practice: boolean,
  ): { readonly root: HTMLElement; readonly dom: AdChromeNodes; readonly svg: AdLayerNodes } => {
    const root = element('section', 'lg-ad');
    root.setAttribute('aria-label', '动态角与旋转仪表板');
    root.dataset['mode'] = practice ? 'practice' : 'lecture';
    const dom: AdChromeNodes = {
      head: element('header', 'lg-ad-head'),
      left: element('div', 'lg-ad-head-left'),
      title: element('span', 'lg-ad-title'),
      badge: element('span', 'lg-ad-badge'),
      readout: element('div', 'lg-ad-readout'),
      chips: element('div', 'lg-ad-chips'),
      caption: element('div', 'lg-ad-caption'),
    };
    dom.left.append(dom.title, dom.badge);
    dom.head.append(dom.left, dom.readout);
    const svgEl = shape('svg', {
      class: 'lg-ad-svg',
      viewBox: `0 0 ${VW} ${VH}`,
      preserveAspectRatio: 'xMidYMid meet',
      role: 'img',
      'aria-label': '角与旋转仪表图形',
    });
    const defsEl = arrowDefs(
      (Object.entries(TONE) as Array<[AdTone, AdPalette]>).map(
        ([k, v]) => [`lg-ad-${uid}-arr-${k}`, v.stroke] as const,
      ),
      { width: 6, height: 6, refX: 7.5, refY: 5 },
    );
    const svg: AdLayerNodes = {
      bg: shape('g', { class: 'lg-ad-layer-bg' }),
      ghost: shape('g', { class: 'lg-ad-layer-ghost' }),
      main: shape('g', { class: 'lg-ad-layer-main' }),
      fg: shape('g', { class: 'lg-ad-layer-fg' }),
    };
    svgEl.append(defsEl, svg.bg, svg.ghost, svg.main, svg.fg);
    const canvasEl = element('div', 'lg-ad-canvas');
    canvasEl.append(svgEl, dom.chips);
    const stageEl = element('div', 'lg-ad-stage');
    stageEl.append(canvasEl);
    root.append(dom.head, stageEl, dom.caption);
    return { root, dom, svg };
  };

  const resolveBorrowCfg = (
    opts: Readonly<Record<string, unknown>>,
    action: 'borrow' | 'carry',
    rowIndex: number,
  ): {
    readonly fromKey: DmsColKey;
    readonly toKey: DmsColKey;
    readonly amount: number;
    readonly factor: number;
    readonly yRow: number;
    readonly pillLabel: unknown;
  } => {
    const isBorrow = action === 'borrow';
    const rawFrom = text(opts['from']);
    const rawTo = text(opts['to']);
    const fromKey: DmsColKey = isDmsCol(rawFrom) ? rawFrom : isBorrow ? 'deg' : 'min';
    const toKey: DmsColKey = isDmsCol(rawTo) ? rawTo : isBorrow ? 'min' : 'deg';
    const amount = numOf(opts['amount'], 1);
    const factor = numOf(opts['factor'], 60);
    const yRow = rowIndex === 0 ? 92 : rowIndex === 1 ? 146 : 214;
    const pillLabel =
      opts['pillLabel'] ??
      (isBorrow
        ? `$${amount}${dmsUnitTex(fromKey)} \\to ${amount * factor}${dmsUnitTex(toKey)}$`
        : `$${amount * factor}${dmsUnitTex(fromKey)} \\to ${amount}${dmsUnitTex(toKey)}$`);
    return { fromKey, toKey, amount, factor, yRow, pillLabel };
  };

  const collectDegreeTargets = (
    list: ReadonlyArray<{ readonly id: string; deg: number }>,
    opts: Readonly<Record<string, unknown>>,
    idKey: string,
    defaultDelta: number,
  ): DegreeTarget[] => {
    if (opts['targets'] !== undefined) {
      const out: DegreeTarget[] = [];
      for (const raw of util.list(opts['targets'])) {
        const t = record(raw);
        const item = list.find((it) => it.id === text(t['id']));
        if (item !== undefined) {
          out.push({
            item,
            fromDeg: numOf(t['fromDeg'], item.deg),
            toDeg: numOf(t['toDeg'], item.deg),
          });
        }
      }
      return out;
    }
    const sid = text(opts[idKey] ?? opts['id']);
    const item = list.find((it) => it.id === sid) ?? list.at(-1);
    return item !== undefined
      ? [
          {
            item,
            fromDeg: numOf(opts['fromDeg'], item.deg),
            toDeg: numOf(opts['toDeg'], item.deg + defaultDelta),
          },
        ]
      : [];
  };

  class AngleDial extends LessonComponents.Base implements LessonComponentInstance {
    readonly call: TeachCall;
    private readonly uid: number;
    private readonly practiceMode: boolean;
    private readonly root: HTMLElement;
    private readonly dom: AdChromeNodes;
    private readonly svg: AdLayerNodes;
    private readonly targets = new Map<string, Element>();
    private readonly chips = new Map<string, HTMLElement>();
    private state: AdState;
    private viewLimits: LessonSize | null = null;
    private anim: { id: number | null; done: (() => void) | null; seq: number } = {
      id: null,
      done: null,
      seq: 0,
    };
    private chromeKey = '';

    constructor(holder: HTMLElement, input: unknown, env: LessonComponentEnvironment) {
      super();
      this.uid = ++instanceCounter;
      this.practiceMode =
        record(env)['mode'] === 'practice' || record(input)['mode'] === 'practice';
      this.state = parseIntoState(defaultState(), input);
      const shell = buildDialShell(this.uid, this.practiceMode);
      this.root = shell.root;
      this.dom = shell.dom;
      this.svg = shell.svg;
      this.paintGrid();
      TeachPaper.mount(holder, this.root);
      this.call = TeachPaper.commands('angle-dial', {
        'dial.load': (v) => this.cmdLoad(v),
        'dial.set': (v) => this.cmdSet(v),
        'dial.dmsStep': (v, hurry) => this.cmdDmsStep(v, hurry),
        'dial.rotate': (v, hurry) => this.cmdRotate(v, hurry),
        'dial.ghost': (v, hurry) => this.cmdGhost(v, hurry),
        'dial.angle': (v, hurry) => this.cmdAngle(v, hurry),
        'point.highlight': (v) => this.cmdHighlightSet('highlighted', v),
        'point.spotlight': (v) => this.cmdHighlightSet('spotlighted', v),
        'point.clear': () => this.cmdClearPoint(),
        'positions.rect': (v) => this.cmdRect(v),
      });
      this.render();
    }

    private arrowId(toneKey: AdTone): string {
      return `lg-ad-${this.uid}-arr-${toneKey}`;
    }

    private paintGrid(): void {
      const lines: SVGLineElement[] = [];
      for (let x = 32; x < VW; x += 32) {
        lines.push(shape('line', { class: 'lg-ad-grid-line', x1: x, y1: 0, x2: x, y2: VH }));
      }
      for (let y = 32; y < VH; y += 32) {
        lines.push(shape('line', { class: 'lg-ad-grid-line', x1: 0, y1: y, x2: VW, y2: y }));
      }
      this.svg.bg.replaceChildren(...lines);
    }

    private cue(name: LessonSoundCueKind): void {
      if (!this.practiceMode) Sound.cue(name);
    }

    override stop(): void {
      this.anim.seq += 1;
      delete this.root.dataset['animating'];
      if (this.anim.id !== null) cancelAnimationFrame(this.anim.id);
      this.anim.id = null;
      const done = this.anim.done;
      this.anim.done = null;
      done?.();
    }

    /** Runs a 60fps rAF animation; only `hurry` or `durationMs <= 0` jumps directly to end. */
    private runFrames(
      durationMs: number,
      hurry: boolean,
      onFrame: (rawT: number) => void,
      onDone?: () => void,
    ): Promise<void> {
      this.stop();
      const instant = hurry || durationMs <= 0;
      if (instant) {
        onFrame(1);
        onDone?.();
        return Promise.resolve();
      }
      return this.stepAnimationLoop(durationMs, onFrame, onDone);
    }

    private stepAnimationLoop(
      durationMs: number,
      onFrame: (rawT: number) => void,
      onDone?: () => void,
    ): Promise<void> {
      const seq = this.anim.seq;
      const rootEl = this.root;
      rootEl.dataset['animating'] = 'true';
      return new Promise((resolve) => {
        this.anim.done = resolve;
        const originMs = performance.now();
        const finishLoop = (completed: boolean): void => {
          this.anim.id = null;
          delete rootEl.dataset['animating'];
          if (this.anim.done === resolve) this.anim.done = null;
          if (completed) onDone?.();
          resolve();
        };
        const tick = (ts: number): void => {
          if (seq !== this.anim.seq || !rootEl.isConnected) {
            finishLoop(false);
            return;
          }
          const frac = clamp01((ts - originMs) / durationMs);
          onFrame(frac);
          if (frac < 1) this.anim.id = requestAnimationFrame(tick);
          else finishLoop(true);
        };
        this.anim.id = requestAnimationFrame(tick);
      });
    }

    override fit(view: LessonSize | null): LessonSize | null {
      this.viewLimits = TeachPaper.view(view);
      TeachPaper.fitScale(this.root, '--lg-ad-k', this.viewLimits, MIN_K);
      return null;
    }

    override getState(): AdState {
      return util.clone({ ...this.state, dmsActiveAnim: null });
    }

    override setState(snapshot: unknown): void {
      this.stop();
      this.state = {
        ...defaultState(),
        ...(util.clone(record(snapshot)) as unknown as Partial<AdState>),
        dmsActiveAnim: null,
      };
      this.render();
    }

    private onTap(id: string): void {
      this.cue('tick');
      this.emit({ name: 'dial.tap', id });
    }

    private attachClick(store: Map<string, Element>, id: string, el: Element): void {
      el.setAttribute('data-id', id);
      if (store.get(id) !== el) el.addEventListener('click', () => this.onTap(id));
      store.set(id, el);
    }

    private registerTarget(id: string, svgGroup: Element | null, chipEl: HTMLElement | null): void {
      if (id === '') return;
      if (chipEl !== null) {
        this.attachClick(this.chips, id, chipEl);
      }
      const primary = svgGroup ?? chipEl;
      if (svgGroup !== null) svgGroup.classList.add('lg-ad-item');
      if (primary !== null) {
        if (primary === svgGroup) this.attachClick(this.targets, id, primary);
        else if (!this.targets.has(id)) this.targets.set(id, primary);
      }
    }

    private addChip(opts: AdChipOpts): HTMLElement {
      const chip = element('div', 'lg-ad-chip');
      chip.style.setProperty('left', `${clamp((opts.x / VW) * 100, 7, 93).toFixed(2)}%`);
      chip.style.setProperty('top', `${clamp((opts.y / VH) * 100, 8, 92).toFixed(2)}%`);
      if (opts.ghost === true) chip.dataset['ghost'] = 'true';
      if (opts.pop === true) chip.dataset['pop'] = 'true';
      if (opts.tone !== undefined) chip.dataset['tone'] = opts.tone;
      if (opts.variant !== undefined) chip.dataset['variant'] = opts.variant;
      writeMath(chip, opts.content);
      this.dom.chips.append(chip);
      if (opts.id !== undefined) this.registerTarget(opts.id, null, chip);
      return chip;
    }

    private applyChromeDisplay(): void {
      const { title, badge, left, head, readout, caption } = this.dom;
      const vis = (el: HTMLElement, on: boolean): void => {
        el.style.display = on ? '' : 'none';
      };
      const hasT = this.state.title !== '';
      const hasB = this.state.badge !== '';
      const hasL = hasT || hasB;
      const hasR = readout.childNodes.length > 0;
      vis(caption, caption.childNodes.length > 0);
      vis(title, hasT);
      vis(badge, hasB);
      vis(left, hasL);
      vis(head, hasL || hasR);
      head.dataset['onlyReadout'] = !hasL && hasR ? 'true' : 'false';
    }

    private refreshChrome(): boolean {
      const sig = [
        this.state.title,
        this.state.badge,
        this.state.readoutTone,
        dialContentKey(this.state.readout),
        dialContentKey(this.state.caption),
      ].join('\u0000');
      if (sig === this.chromeKey) return false;
      const hadHead = this.dom.head.style.display !== 'none';
      const hadCap = this.dom.caption.style.display !== 'none';
      this.dom.title.textContent = this.state.title;
      this.dom.badge.textContent = this.state.badge;
      this.dom.readout.dataset['tone'] = this.state.readoutTone;
      this.dom.readout.replaceChildren();
      writeMath(this.dom.readout, this.state.readout);
      this.dom.caption.replaceChildren();
      writeMath(this.dom.caption, this.state.caption);
      this.chromeKey = sig;
      this.applyChromeDisplay();
      return (
        (this.dom.head.style.display !== 'none') !== hadHead ||
        (this.dom.caption.style.display !== 'none') !== hadCap
      );
    }

    private applyPointAnnotations(): void {
      const hi = new Set(this.state.highlighted);
      const sp = new Set(this.state.spotlighted);
      const setFlag = (el: Element, attr: string, on: boolean): void => {
        if (on) el.setAttribute(attr, 'true');
        else el.removeAttribute(attr);
      };
      for (const map of [this.targets, this.chips]) {
        for (const [id, el] of map) {
          setFlag(el, 'data-highlighted', hi.has(id));
          setFlag(el, 'data-spotlight', sp.has(id));
          setFlag(el, 'data-dimmed', sp.size > 0 && !sp.has(id));
        }
      }
    }

    private render(animating = false): void {
      const chromeResized = this.refreshChrome();
      for (const g of [this.svg.ghost, this.svg.main, this.svg.fg]) g.replaceChildren();
      this.dom.chips.replaceChildren();
      this.targets.clear();
      this.chips.clear();

      const ctx: AdRenderCtx = {
        state: this.state,
        ghostLayer: this.svg.ghost,
        mainLayer: this.svg.main,
        fgLayer: this.svg.fg,
        arrowId: (tone) => this.arrowId(tone),
        addChip: (opts) => this.addChip(opts),
        registerTarget: (id, svgG, chip) => this.registerTarget(id, svgG, chip),
      };

      const kind = this.state.kind;
      if (kind === 'dms') renderDms(ctx);
      else if (kind === 'rays') renderRays(ctx);
      else if (kind === 'compass') renderCompass(ctx);
      else if (kind === 'clock') renderClock(ctx);
      else renderSetSquare(ctx);

      this.applyPointAnnotations();
      if (this.viewLimits !== null && (!animating || chromeResized)) {
        TeachPaper.fitScale(this.root, '--lg-ad-k', this.viewLimits, MIN_K);
      }
    }

    /* ---------------- Command Handlers ---------------- */

    private applyDisplayFlags(opts: Readonly<Record<string, unknown>>): void {
      const st = this.state;
      if (opts['hideReadout'] !== undefined) st.hideReadout = opts['hideReadout'] === true;
      if (opts['hideClock'] !== undefined) st.hideClock = opts['hideClock'] === true;
      if (opts['showTimer'] !== undefined) st.showTimer = opts['showTimer'] === true;
      if (opts['showClockReadout'] !== undefined)
        st.showClockReadout = opts['showClockReadout'] === true;
      if (opts['showSpeeds'] !== undefined) st.showSpeeds = opts['showSpeeds'] === true;
    }

    private applyMetaPatch(opts: Readonly<Record<string, unknown>>): void {
      const st = this.state;
      this.applyDisplayFlags(opts);
      if (opts['readoutTone'] !== undefined)
        st.readoutTone = toneOf(opts['readoutTone'], st.readoutTone);
      if (opts['readout'] !== undefined) st.readout = opts['readout'];
      if (opts['caption'] !== undefined) st.caption = opts['caption'];
      if (opts['badge'] !== undefined) st.badge = text(opts['badge']);
      if (opts['title'] !== undefined) st.title = text(opts['title']);
    }

    private patchRayLists(opts: Readonly<Record<string, unknown>>): void {
      if (opts['rays'] !== undefined) this.state.rays = parseRays(opts['rays']);
      if (opts['bisectors'] !== undefined) this.state.bisectors = parseBisectors(opts['bisectors']);
      if (opts['angles'] !== undefined) this.state.angles = parseAngles(opts['angles']);
    }

    private finishAnim(opts: Readonly<Record<string, unknown>>, hurry: boolean): void {
      if (opts['finalReadout'] !== undefined) this.state.readout = opts['finalReadout'];
      this.render();
      if (!hurry) this.cue('pop');
    }

    private stampFreezesAt(
      cur: number,
      bounds: {
        readonly start: number;
        readonly end: number;
        readonly eps: number;
        readonly useAtMin: boolean;
      },
      hurry: boolean,
      isFinal: boolean,
    ): void {
      for (const f of this.state.freezes) {
        const mark = bounds.useAtMin ? (f.atMin ?? f.t) : f.t;
        const hit =
          bounds.end >= bounds.start ? cur >= mark - bounds.eps : cur <= mark + bounds.eps;
        if (isFinal) {
          if (hit) f.stamped = true;
          f.justStamped = false;
        } else if (!f.stamped && hit) {
          f.stamped = true;
          f.justStamped = !hurry;
          if (!hurry) this.cue('tick');
        } else {
          f.justStamped = false;
        }
      }
    }

    private animateDegreeTargets(
      targets: readonly DegreeTarget[],
      duration: number,
      hurry: boolean,
      opts: Readonly<Record<string, unknown>>,
    ): Promise<void> {
      this.cue('move');
      return this.runFrames(
        duration,
        hurry,
        (rawT) => {
          const et = easeInOut(rawT);
          for (const t of targets) t.item.deg = lerp(t.fromDeg, t.toDeg, et);
          this.render(true);
        },
        () => {
          for (const t of targets) t.item.deg = t.toDeg;
          this.finishAnim(opts, hurry);
        },
      );
    }

    private cmdLoad(value: unknown): void {
      this.stop();
      this.state = parseIntoState(this.state, value);
      this.render();
      this.cue('pop');
    }

    private cmdSet(value: unknown): void {
      this.stop();
      const opts = record(value);
      const kindStr = text(opts['kind']);
      if (kindStr !== '' && isKind(kindStr)) {
        this.state = parseIntoState(this.state, opts);
      } else {
        this.applyMetaPatch(opts);
        this.patchRayLists(opts);
        if (opts['vectors'] !== undefined) this.state.vectors = parseVectors(opts['vectors']);
        if (opts['squares'] !== undefined) this.state.squares = parseSquares(opts['squares']);
        if (opts['timeMin'] !== undefined)
          this.state.timeMin = numOf(opts['timeMin'], this.state.timeMin);
      }
      this.render();
    }

    private resolveBorrowTargetRow(rowIndex: number): AdDmsRow | undefined {
      if (rowIndex === 2) {
        this.state.dmsResult ??= parseDmsRow({ id: 'res', deg: 0, min: 0, sec: 0 }, 2);
        return this.state.dmsResult;
      }
      return this.state.dmsRows.at(rowIndex);
    }

    private runDmsBorrowCarry(
      opts: Readonly<Record<string, unknown>>,
      action: 'borrow' | 'carry',
      duration: number,
      hurry: boolean,
    ): Promise<void> {
      const isBorrow = action === 'borrow';
      const rowIndex = numOf(opts['rowIndex'], isBorrow ? 0 : 2);
      const targetRow = this.resolveBorrowTargetRow(rowIndex);
      if (targetRow === undefined) return Promise.resolve();
      const cfg = resolveBorrowCfg(opts, action, rowIndex);
      const colX: Readonly<Record<DmsColKey, number>> = { deg: 320, min: 440, sec: 560 };
      const origFrom = dmsColVal(targetRow, cfg.fromKey);
      const origTo = dmsColVal(targetRow, cfg.toKey);
      const newFrom = isBorrow ? origFrom - cfg.amount : origFrom - cfg.amount * cfg.factor;
      const newTo = isBorrow ? origTo + cfg.amount * cfg.factor : origTo + cfg.amount;
      const baseAnim = {
        action,
        rowIndex,
        from: cfg.fromKey,
        to: cfg.toKey,
        fromX: colX[cfg.fromKey],
        fromY: cfg.yRow - 10,
        toX: colX[cfg.toKey],
        toY: cfg.yRow - 10,
        pillLabel: cfg.pillLabel,
      };
      let swapped = false;
      this.cue(isBorrow ? 'split' : 'merge');
      return this.runFrames(
        duration,
        hurry,
        (rawT) => {
          if (rawT >= 0.16) setDmsCol(targetRow, cfg.fromKey, newFrom, origFrom);
          if (!swapped && rawT >= 0.72) {
            swapped = true;
            setDmsCol(targetRow, cfg.toKey, newTo, origTo);
            if (!hurry) this.cue('tick');
          }
          this.state.dmsActiveAnim = { ...baseAnim, t: rawT };
          this.render(true);
        },
        () => {
          setDmsCol(targetRow, cfg.fromKey, newFrom, origFrom);
          setDmsCol(targetRow, cfg.toKey, newTo, origTo);
          this.state.dmsActiveAnim = null;
          this.finishAnim(opts, hurry);
        },
      );
    }

    private runDmsConvert(
      opts: Readonly<Record<string, unknown>>,
      action: 'toDms' | 'toDec',
      duration: number,
      hurry: boolean,
    ): Promise<void> {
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
        this.state.dmsResult ?? parseDmsRow({ id: 'conv', deg: degPart, min: 0, sec: 0 }, 0);
      this.state.dmsResult = resRow;
      const startMini = isToDms ? degPart : decStart;
      const pillLabel = isToDms
        ? `$${fmt(fracDeg, 2)} \\times 60' = ${fmt(fracDeg * 60, 1)}'$`
        : `$${minPart}' \\div 60 = ${fmt(minPart / 60, 3)}^\\circ$`;
      const arcCoords = isToDms
        ? { from: 'deg' as const, to: 'min' as const, fromX: 380, fromY: 104, toX: 440, toY: 168 }
        : { from: 'min' as const, to: 'deg' as const, fromX: 440, fromY: 168, toX: 380, toY: 104 };
      this.cue(isToDms ? 'split' : 'merge');
      return this.runFrames(
        duration,
        hurry,
        (rawT) => {
          this.state.dmsMiniDeg = lerp(startMini, decStart, easeInOut(rawT));
          resRow.deg = degPart;
          resRow.min = isToDms ? Math.round(minPart * clamp01(rawT / 0.68)) : minPart;
          resRow.sec = isToDms && rawT < 0.85 ? 0 : secPart;
          this.state.dmsActiveAnim = { action, rowIndex: 0, ...arcCoords, pillLabel, t: rawT };
          this.render(true);
        },
        () => {
          resRow.deg = degPart;
          resRow.min = minPart;
          resRow.sec = secPart;
          this.state.dmsMiniDeg = decStart;
          this.state.dmsActiveAnim = null;
          this.finishAnim(opts, hurry);
        },
      );
    }

    private runDmsCompute(
      opts: Readonly<Record<string, unknown>>,
      duration: number,
      hurry: boolean,
    ): Promise<void> {
      const r0 = this.state.dmsRows.at(0);
      const r1 = this.state.dmsRows.at(1);
      const sign = this.state.operator === '+' ? 1 : -1;
      const computed =
        opts['result'] !== undefined
          ? parseDmsRow(opts['result'], 2)
          : r0 !== undefined && r1 !== undefined
            ? parseDmsRow(
                {
                  id: 'res',
                  deg: r0.deg + sign * r1.deg,
                  min: r0.min + sign * r1.min,
                  sec: r0.sec + sign * r1.sec,
                },
                2,
              )
            : parseDmsRow({ id: 'res', deg: 0, min: 0, sec: 0 }, 2);
      const startMini = this.state.dmsMiniDeg;
      const targetMini = Math.max(0, computed.deg + computed.min / 60 + computed.sec / 3600);
      this.cue('merge');
      return this.runFrames(
        duration,
        hurry,
        (rawT) => {
          this.state.dmsResult = {
            ...computed,
            sec: Math.round(computed.sec * clamp01(rawT * 2.5)),
            min: Math.round(computed.min * clamp01((rawT - 0.18) * 2.5)),
            deg: Math.round(computed.deg * clamp01((rawT - 0.36) * 2.5)),
          };
          this.state.dmsMiniDeg = lerp(startMini, targetMini, easeOut(rawT));
          this.render(true);
        },
        () => {
          this.state.dmsResult = computed;
          this.state.dmsMiniDeg = targetMini;
          if (opts['finalReadout'] !== undefined) {
            this.state.readoutTone = toneOf(opts['readoutTone'], 'good');
          }
          this.finishAnim(opts, hurry);
        },
      );
    }

    private cmdDmsStep(value: unknown, hurry: boolean): Promise<void> {
      const opts = record(value);
      if (
        this.state.kind !== 'dms' ||
        opts['rows'] !== undefined ||
        opts['dmsMode'] !== undefined
      ) {
        this.state = parseIntoState(this.state, { ...opts, kind: 'dms' });
      }
      this.applyMetaPatch(opts);
      const action = text(opts['action']) || 'borrow';
      const duration = numOf(opts['duration'], 1150);
      if (action === 'borrow' || action === 'carry') {
        return this.runDmsBorrowCarry(opts, action, duration, hurry);
      }
      if (action === 'toDms' || action === 'toDec') {
        return this.runDmsConvert(opts, action, duration, hurry);
      }
      return this.runDmsCompute(opts, duration, hurry);
    }

    private cmdRotate(value: unknown, hurry: boolean): Promise<void> {
      const opts = record(value);
      const kindStr = text(opts['kind']);
      if (kindStr !== '' && isKind(kindStr)) this.state = parseIntoState(this.state, opts);
      this.applyMetaPatch(opts);
      const duration = numOf(opts['duration'], 1600);
      if (this.state.kind === 'clock') return this.rotateClock(opts, duration, hurry);
      if (this.state.kind === 'compass') return this.rotateCompass(opts, duration, hurry);
      if (this.state.kind === 'setSquare') return this.rotateSetSquare(opts, duration, hurry);
      return this.rotateRays(opts, duration, hurry);
    }

    private mergeFreezes(opts: Readonly<Record<string, unknown>>, keepFreezes: boolean): void {
      const kept = keepFreezes
        ? this.state.freezes
            .filter((item) => item.stamped)
            .map((item) => ({ ...item, stamped: true, justStamped: false }))
        : [];
      if (opts['freezes'] === undefined) {
        this.state.freezes = keepFreezes
          ? kept
          : this.state.freezes.map((item) => ({ ...item, stamped: false, justStamped: false }));
        return;
      }
      const existing = new Set(kept.map((item) => item.id));
      const fresh = parseFreezes(opts['freezes']).map((item) => ({
        ...item,
        stamped: false,
        justStamped: false,
      }));
      this.state.freezes = keepFreezes
        ? [...kept, ...fresh.filter((item) => !existing.has(item.id))]
        : fresh;
    }

    private updateRayTimerReadout(opts: Readonly<Record<string, unknown>>, tCur: number): void {
      if (this.state.hideReadout || opts['readout'] !== undefined) return;
      const liveTpl = typeof opts['liveReadout'] === 'string' ? opts['liveReadout'] : null;
      if (liveTpl !== null) {
        this.state.readout = liveTpl.replace('{t}', fmt(tCur, 1));
        this.state.readoutTone = 'blue';
      } else if (this.state.showTimer || opts['showTimer'] === true) {
        this.state.readout = `$t = ${fmt(tCur, 1)}\\text{ ${this.state.timeUnit}}$`;
        this.state.readoutTone = 'blue';
      }
    }

    private advanceRaysAt(tCur: number, bounceCounts: Map<string, number>, hurry: boolean): void {
      this.state.tCur = tCur;
      for (const r of this.state.rays) {
        if (r.omega === 0) continue;
        const ev = evalBoundedAngle(r.startDeg, r.omega, tCur, r.bounds);
        r.deg = ev.deg;
        if (ev.bounces > (bounceCounts.get(r.id) ?? 0)) {
          bounceCounts.set(r.id, ev.bounces);
          if (!hurry) this.cue('tick');
        }
      }
    }

    private rotateRays(
      opts: Readonly<Record<string, unknown>>,
      duration: number,
      hurry: boolean,
    ): Promise<void> {
      this.mergeFreezes(opts, opts['keepFreezes'] === true);
      this.patchRayLists(opts);
      if (opts['targets'] !== undefined || opts['rayId'] !== undefined) {
        const targets = collectDegreeTargets(this.state.rays, opts, 'rayId', 45);
        return this.animateDegreeTargets(targets, duration, hurry, opts);
      }
      const tStart = numOf(opts['tStart'], this.state.tCur);
      const tEnd = numOf(opts['tEnd'], tStart + 10);
      this.state.tStart = tStart;
      this.state.tEnd = tEnd;
      const bounceCounts = new Map<string, number>(
        this.state.rays.map((r) => [
          r.id,
          evalBoundedAngle(r.startDeg, r.omega, tStart, r.bounds).bounces,
        ]),
      );
      const freezeBounds = { start: tStart, end: tEnd, eps: 1e-6, useAtMin: false };
      this.cue('move');
      return this.runFrames(
        duration,
        hurry,
        (rawT) => {
          const tCur = lerp(tStart, tEnd, rawT);
          this.advanceRaysAt(tCur, bounceCounts, hurry);
          this.stampFreezesAt(tCur, freezeBounds, hurry, false);
          this.updateRayTimerReadout(opts, tCur);
          this.render(true);
        },
        () => {
          this.state.tCur = tEnd;
          for (const r of this.state.rays) {
            if (r.omega !== 0) r.deg = evalBoundedAngle(r.startDeg, r.omega, tEnd, r.bounds).deg;
          }
          this.stampFreezesAt(tEnd, freezeBounds, hurry, true);
          this.finishAnim(opts, hurry);
        },
      );
    }

    private rotateCompass(
      opts: Readonly<Record<string, unknown>>,
      duration: number,
      hurry: boolean,
    ): Promise<void> {
      if (opts['vectors'] !== undefined || opts['bearings'] !== undefined) {
        this.state.vectors = parseVectors(opts['vectors'] ?? opts['bearings']);
      }
      const targetIds =
        opts['vectorId'] !== undefined
          ? [text(opts['vectorId'])]
          : opts['vectorIds'] !== undefined
            ? util.list(opts['vectorIds']).map(text)
            : this.state.vectors.map((v) => v.id);
      const animList = this.state.vectors
        .filter((v) => targetIds.includes(v.id))
        .map((v) => {
          const fromDeg = opts['fromMeridian'] !== false ? meridianMathDeg(v.from) : v.currentDeg;
          return { v, fromDeg, toDeg: fromDeg + shortestDelta(fromDeg, v.targetDeg) };
        });
      this.cue('move');
      return this.runFrames(
        duration,
        hurry,
        (rawT) => {
          const et = easeInOut(rawT);
          for (const item of animList) item.v.currentDeg = lerp(item.fromDeg, item.toDeg, et);
          this.render(true);
        },
        () => {
          for (const item of animList) item.v.currentDeg = item.v.targetDeg;
          this.finishAnim(opts, hurry);
        },
      );
    }

    private updateClockReadout(opts: Readonly<Record<string, unknown>>, curMin: number): void {
      const wantsClock =
        (this.state.showClockReadout || opts['showClockReadout'] === true) &&
        !this.state.hideClock &&
        !this.state.hideReadout &&
        opts['readout'] === undefined;
      if (!wantsClock) return;
      this.state.readout = formatClockTime(curMin);
      this.state.readoutTone = Math.abs(clockHandDegs(curMin).gap - 90) < 1.2 ? 'good' : 'blue';
    }

    private rotateClock(
      opts: Readonly<Record<string, unknown>>,
      duration: number,
      hurry: boolean,
    ): Promise<void> {
      const keepFreezes = opts['keepFreezes'] === true;
      this.mergeFreezes(opts, keepFreezes);
      const fromMin = optNum(opts['fromMin']) ?? this.state.timeMin;
      const toMin =
        optNum(opts['toMin']) ??
        (opts['deltaMin'] !== undefined ? fromMin + numOf(opts['deltaMin'], 30) : fromMin + 40);
      this.state.clockStartMin = keepFreezes
        ? Math.min(this.state.clockStartMin, fromMin)
        : fromMin;
      this.state.clockEndMin = toMin;
      this.state.showTrails = opts['showTrails'] !== false;
      const freezeBounds = { start: fromMin, end: toMin, eps: 1e-5, useAtMin: true };
      this.cue('move');
      return this.runFrames(
        duration,
        hurry,
        (rawT) => {
          const curMin = lerp(fromMin, toMin, rawT);
          this.state.timeMin = curMin;
          this.stampFreezesAt(curMin, freezeBounds, hurry, false);
          this.updateClockReadout(opts, curMin);
          this.render(true);
        },
        () => {
          this.state.timeMin = toMin;
          this.stampFreezesAt(toMin, freezeBounds, hurry, true);
          this.finishAnim(opts, hurry);
        },
      );
    }

    private rotateSetSquare(
      opts: Readonly<Record<string, unknown>>,
      duration: number,
      hurry: boolean,
    ): Promise<void> {
      if (opts['squares'] !== undefined) this.state.squares = parseSquares(opts['squares']);
      if (opts['angles'] !== undefined) this.state.angles = parseAngles(opts['angles']);
      const targets = collectDegreeTargets(this.state.squares, opts, 'squareId', 30);
      return this.animateDegreeTargets(targets, duration, hurry, opts);
    }

    private cmdGhost(value: unknown, hurry: boolean): Promise<void> {
      const opts = record(value);
      this.applyMetaPatch(opts);
      const keep = opts['keepGhosts'] === true;
      const settled = keep
        ? this.state.ghosts.map((g) => ({ ...g, revealed: true, progress: 1, justPopped: false }))
        : [];
      const fresh = parseGhosts(opts['ghosts'] ?? (opts['deg'] !== undefined ? [opts] : [])).map(
        (g) => ({ ...g, revealed: false, progress: 0, justPopped: false }),
      );
      const ids = new Set(settled.map((g) => g.id));
      const added = fresh.filter((g) => !ids.has(g.id));
      this.state.ghosts = keep ? [...settled, ...added] : added;
      const count = Math.max(1, added.length);
      this.cue('branch');
      return this.runFrames(
        numOf(opts['duration'], 900),
        hurry,
        (rawT) => {
          for (let idx = 0; idx < added.length; idx += 1) {
            const gh = added[idx];
            const delay = (idx / count) * 0.42;
            const win = Math.max(0.4, 0.9 - delay);
            const trigger = !gh.revealed && (rawT >= delay || rawT >= 0.99);
            gh.justPopped = trigger && !hurry;
            if (trigger) {
              gh.revealed = true;
              if (!hurry) this.cue('tick');
            }
            if (gh.revealed) gh.progress = hurry ? 1 : clamp01((rawT - delay) / win);
          }
          this.render(true);
        },
        () => {
          for (const gh of this.state.ghosts) {
            gh.revealed = true;
            gh.progress = 1;
            gh.justPopped = false;
          }
          this.finishAnim(opts, hurry);
        },
      );
    }

    private cmdAngle(value: unknown, hurry: boolean): Promise<void> {
      const opts = record(value);
      this.applyMetaPatch(opts);
      const keep = opts['keepAngles'] === true;
      const prev = keep ? this.state.angles.map((a) => ({ ...a, progress: 1 })) : [];
      const fresh = parseAngles(opts['angles'] ?? [opts]).map((a) => ({ ...a, progress: 0 }));
      const ids = new Set(prev.map((a) => a.id));
      const added = fresh.filter((a) => !ids.has(a.id));
      this.state.angles = keep ? [...prev, ...added] : added;
      this.cue('branch');
      return this.runFrames(
        numOf(opts['duration'], 720),
        hurry,
        (rawT) => {
          for (const a of added) a.progress = rawT;
          this.render(true);
        },
        () => {
          for (const a of this.state.angles) a.progress = 1;
          this.finishAnim(opts, hurry);
        },
      );
    }

    private cmdHighlightSet(prop: 'highlighted' | 'spotlighted', value: unknown): void {
      const box =
        typeof value === 'object' && value !== null && !Array.isArray(value) ? record(value) : null;
      const list = util
        .list(box !== null ? (box['ids'] ?? box['id']) : value)
        .map(text)
        .filter(Boolean);
      this.state[prop] = list;
      this.applyPointAnnotations();
      if (list.length > 0) this.cue('pop');
    }

    private cmdClearPoint(): void {
      this.state.highlighted.length = 0;
      this.state.spotlighted.length = 0;
      this.applyPointAnnotations();
    }

    private cmdRect(value: unknown): TeachRect | null {
      const id = typeof value === 'string' ? value : text(record(value)['id']);
      const node = id === '' ? this.root : (this.targets.get(id) ?? this.chips.get(id) ?? null);
      return TeachPaper.rect(node);
    }
  }

  LessonComponents.register('angle-dial', {
    interfaces: ['dial', 'point', 'positions'],
    fluid: true,
    create: (holder, input, env) => new AngleDial(holder, input, env),
  });
}
