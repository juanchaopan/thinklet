// NumberLine (logic/number-line): interactive dynamic number line and interval
// deduction stage supporting 60fps absolute-value sliding with straight
// horizontal ruler segments, zero-point zone partitioning, inequality intervals
// with sliding open/closed boundaries, moving points and segments with
// multi-solution freeze-frame lanes, 3D-perspective paper-flap folding, rolling
// polygon cycle stamps, and interactive point/interval answering.
// Zero dependency on music/.
//
// Interfaces: axis, answer, point, strike, positions.
//   axis.load / axis.set / axis.zones / axis.interval / axis.slide /
//   axis.motion / axis.fold / axis.roll
//   answer.wait / answer.show / answer.demo / answer.lock / answer.clear /
//   answer.check / answer.reveal
//   point.highlight / point.spotlight / point.label / point.clear
//   strike / strike.mark / strike.set / strike.clear
//   positions.rect
// Events:
//   { name: 'answer.given', value }
//   { name: 'answer.taken' }
//   { name: 'axis.tap', at, label }
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  type NlTone = 'blue' | 'teal' | 'amber' | 'good' | 'wrong' | 'purple';
  type NlMode = 'idle' | 'zones' | 'interval' | 'slide' | 'motion' | 'fold' | 'roll';
  type NlAnswerMode = 'none' | 'points' | 'interval';
  type NlIntervalDir = 'left' | 'right' | 'segment';

  interface TonePalette {
    readonly stroke: string;
    readonly ink: string;
    readonly fill: string;
    readonly strong: string;
  }

  interface NlTick {
    readonly at: number;
    readonly label: string;
    readonly major: boolean;
    readonly tone?: NlTone;
    readonly symbolic?: boolean;
  }

  interface NlDistance {
    readonly from: number;
    readonly to: number;
    readonly label: string;
    readonly tone: NlTone;
  }

  interface NlZoneCut {
    readonly at: number;
    readonly label: string;
    readonly tone: NlTone;
  }

  interface NlZoneSign {
    readonly expr: string;
    readonly sign: string;
  }

  interface NlZoneRegion {
    readonly from: number;
    readonly to: number;
    readonly label: string;
    readonly tone: NlTone;
    readonly signs: readonly NlZoneSign[];
  }

  interface NlZonesState {
    readonly cuts: readonly NlZoneCut[];
    readonly regions: readonly NlZoneRegion[];
    progress: number;
  }

  interface NlIntervalItem {
    readonly id: string;
    readonly from: number;
    readonly to: number;
    readonly fromOpen: boolean;
    readonly toOpen: boolean;
    readonly label: string;
    readonly tone: NlTone;
    readonly isBoundary?: boolean;
  }

  interface NlBoundaryState {
    readonly fromAt: number;
    readonly toAt: number;
    currentAt: number;
    readonly fixedFrom: number;
    readonly fixedFromOpen: boolean;
    readonly side: 'left' | 'right';
    readonly open: boolean;
    readonly openAtEnd: boolean;
    currentOpen: boolean;
    readonly label: string;
    readonly tone: NlTone;
  }

  interface NlIntervalState {
    readonly intervals: readonly NlIntervalItem[];
    readonly integers: readonly number[] | null;
    readonly boundary: NlBoundaryState | null;
    progress: number;
  }

  interface NlSlideTarget {
    readonly at: number;
    readonly label: string;
    readonly tone: NlTone;
  }

  interface NlSlideState {
    readonly targets: readonly NlSlideTarget[];
    readonly from: number;
    readonly to: number;
    x: number;
    readonly expr: string;
    readonly showMeter: boolean;
    readonly hidePlot: boolean;
    readonly hideMinBadge: boolean;
  }

  type NlBounds = readonly [number, number];

  interface NlSpeedZone {
    readonly id: string;
    readonly from: number;
    readonly to: number;
    readonly factor: number;
    readonly label: string;
    readonly tone: NlTone;
  }

  interface KinematicsResult {
    readonly pos: number;
    readonly vel: number;
    readonly factor: number;
    readonly bounces: number;
  }

  interface SegmentKinematics {
    readonly a: number;
    readonly b: number;
    readonly mid: number;
    readonly vel: number;
    readonly factor: number;
    readonly bounces: number;
  }

  interface KinematicsQuery {
    readonly x0: number;
    readonly speed: number;
    readonly t: number;
    readonly zones: readonly NlSpeedZone[];
    readonly bounds: NlBounds | null;
  }

  interface NlMover {
    readonly id: string;
    readonly label: string;
    readonly start: number;
    readonly speed: number;
    readonly bounds?: NlBounds | null;
    readonly tone: NlTone;
  }

  interface NlSegment {
    readonly id: string;
    readonly label: string;
    readonly labelB: string;
    readonly startA: number;
    readonly startB: number;
    readonly speed: number;
    readonly bounds?: NlBounds | null;
    readonly midpointLabel: string;
    readonly tone: NlTone;
  }

  interface NlFreeze {
    readonly id: string;
    readonly t: number;
    readonly label: string;
    readonly tag: string;
    readonly tone: NlTone;
    captured: boolean;
  }

  interface NlLiveDist {
    readonly from: string;
    readonly to: string;
    readonly label: string;
  }

  interface NlMotionState {
    readonly movers: readonly NlMover[];
    readonly segments: readonly NlSegment[];
    readonly tStart: number;
    readonly tEnd: number;
    t: number;
    readonly freezes: NlFreeze[];
    readonly liveDist: NlLiveDist | null;
    readonly countIntegers?: boolean;
    readonly hideCount?: boolean;
    readonly speedZones?: readonly NlSpeedZone[];
    readonly bounds?: NlBounds | null;
  }

  interface NlFoldPair {
    readonly id: string;
    readonly left: number;
    readonly right: number;
    readonly leftLabel: string;
    readonly rightLabel: string;
    readonly tone: NlTone;
    settled: boolean;
  }

  interface NlFoldState {
    readonly center: number;
    readonly pairs: NlFoldPair[];
    progress: number;
    creaseSettled: boolean;
  }

  interface NlRollState {
    readonly shape: 'square' | 'triangle';
    readonly sides: 3 | 4;
    readonly vertices: readonly string[];
    readonly startAt: number;
    readonly steps: number;
    readonly stepLen: number;
    stepPos: number;
    readonly showPeriod: boolean;
  }

  interface NlPointLabel {
    readonly at: number;
    readonly text: string;
    readonly tone: NlTone;
  }

  interface NlCanonInterval {
    readonly from: number;
    readonly to: number;
    readonly fromOpen: boolean;
    readonly toOpen: boolean;
  }

  interface NlEditableInterval {
    dir: NlIntervalDir;
    a: number | null;
    b: number | null;
    aOpen: boolean;
    bOpen: boolean;
  }

  type NlReveal =
    | { readonly kind: 'points'; readonly values: readonly number[] }
    | { readonly kind: 'interval'; readonly iv: NlCanonInterval };

  interface NlAnswerState {
    mode: NlAnswerMode;
    multi: boolean;
    candidates: number[] | null;
    prompt: string;
    locked: boolean;
    points: number[];
    interval: NlEditableInterval | null;
    check: boolean | null;
    reveal: NlReveal | null;
  }

  interface NlState {
    min: number;
    max: number;
    step: number;
    ticks: NlTick[] | null;
    onlyCustomTicks: boolean;
    distances: NlDistance[];
    arrows: string;
    title: string;
    badge: string;
    caption: string;
    mode: NlMode;
    zones: NlZonesState | null;
    interval: NlIntervalState | null;
    slide: NlSlideState | null;
    motion: NlMotionState | null;
    fold: NlFoldState | null;
    roll: NlRollState | null;
    highlighted: string[];
    spotlight: boolean;
    labels: NlPointLabel[];
    struck: string[];
    answer: NlAnswerState;
  }

  interface NlLayoutMetrics {
    readonly vbH: number;
    readonly axisY: number;
    readonly freezeStartY?: number;
    readonly freezeRowH?: number;
    readonly fSpace?: number;
  }

  interface PillOpts {
    readonly cls?: string;
    readonly fontSize?: number;
    readonly height?: number;
    readonly padX?: number;
    readonly minWidth?: number;
    readonly fill?: string;
    readonly stroke?: string;
    readonly strokeWidth?: string;
    readonly ink?: string;
  }

  interface BraceOpts {
    readonly dir?: 'up' | 'down';
    readonly tip?: number;
    readonly stroke?: string;
    readonly strokeWidth?: string;
    readonly ink?: string;
    readonly label?: string;
    readonly labelOffset?: number;
    readonly pillFill?: string;
    readonly fontSize?: number;
  }

  interface IntervalDrawSpec {
    readonly parent: SVGElement;
    readonly iv: NlIntervalItem;
    readonly barY: number;
    readonly sweepP: number;
    readonly clipSuffix: string;
    readonly strokeWidth?: string;
    readonly bandFill?: string;
  }

  interface FoldPhase {
    readonly theta: number;
    readonly foldU: number;
    readonly flapActive: boolean;
    readonly coincidenceAlpha: number;
  }

  interface SvgCtx {
    readonly svg: SVGSVGElement;
    readonly defs: SVGDefsElement;
    readonly uid: string;
    readonly state: NlState;
    readonly m: NlLayoutMetrics;
    readonly mapX: (val: number) => number;
    readonly clampX: (val: number) => number;
    readonly unitPx: () => number;
    readonly ticks: () => readonly NlTick[];
    readonly candidates: () => readonly number[];
    readonly boundaryInts: (b: NlBoundaryState) => number[];
    readonly onTickTap: (tk: NlTick) => void;
    readonly onCandTap: (val: number) => void;
    readonly onEndpointToggle: (which: 'a' | 'b') => void;
  }

  const VB_W = 760;
  const PAD_L = 48;
  const PAD_R = 56;
  const MIN_K = 0.6;
  const TONE_CYCLE: readonly NlTone[] = ['blue', 'teal', 'amber', 'purple'];
  const ZONE_TONES: readonly NlTone[] = ['amber', 'blue', 'teal', 'purple'];

  const util = LessonComponents.util;
  const { element, shape, text, record, writeMath } = TeachPaper;
  const { clamp01, easeOut, easeInOut, lerp, arrowDefs } = AnimKit;

  let instanceSeq = 0;

  const makeTone = (stroke: string, ink: string, base: string): TonePalette => ({
    stroke,
    ink,
    fill: `color-mix(in srgb, ${base} 15%, transparent)`,
    strong: `color-mix(in srgb, ${base} 26%, transparent)`,
  });

  const TONES: Readonly<Record<NlTone, TonePalette>> = {
    blue: makeTone('var(--th-accent)', 'var(--th-accent-ink)', 'var(--th-accent)'),
    teal: makeTone('var(--th-wood-a)', 'var(--th-wood-b)', 'var(--th-wood-a)'),
    amber: makeTone(
      'var(--th-alert)',
      'color-mix(in srgb, var(--th-alert) 76%, var(--th-ink-strong))',
      'var(--th-alert)',
    ),
    good: makeTone('var(--th-glass-right)', 'var(--th-glass-right)', 'var(--th-glass-right)'),
    wrong: makeTone('var(--th-wrong)', 'var(--th-wrong)', 'var(--th-wrong)'),
    purple: makeTone(
      'color-mix(in srgb, var(--th-frame-glow-b) 84%, var(--th-accent-ink))',
      'color-mix(in srgb, var(--th-frame-glow-b) 72%, var(--th-ink-strong))',
      'var(--th-frame-glow-b)',
    ),
  };

  const isTone = (key: string): key is NlTone => Object.hasOwn(TONES, key);

  const toneKey = (raw: unknown, fallback: NlTone = 'blue'): NlTone => {
    const key = text(raw);
    return isTone(key) ? key : fallback;
  };

  const toneStyle = (raw: unknown): TonePalette => TONES[toneKey(raw)];

  const fx = (val: number): string => val.toFixed(1);

  const numOr = (raw: unknown, fallback: number): number => {
    if (raw === Infinity || raw === '+inf' || raw === 'inf') return Infinity;
    if (raw === -Infinity || raw === '-inf') return -Infinity;
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
  };

  const fmtNum = (val: number, maxDec = 2): string => {
    if (val === Infinity) return '+∞';
    if (val === -Infinity) return '-∞';
    if (!Number.isFinite(val)) return '0';
    const clean = Math.abs(val) < 1e-9 ? 0 : val;
    return clean.toFixed(maxDec).replace(/\.?0+$/, '') || '0';
  };

  const canonNum = (val: number): string => {
    if (val === Infinity) return '+inf';
    if (val === -Infinity) return '-inf';
    return fmtNum(val, 4);
  };

  const estTextWidth = (str: string, charW = 7.4, cjkW = 12.6): number => {
    let w = 0;
    for (const ch of str) {
      w += /[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? cjkW : charW;
    }
    return w;
  };

  const clampAxisX = (x: number, pad = 28): number =>
    Math.max(PAD_L + pad, Math.min(VB_W - PAD_R - pad, x));

  const NEG_INF_TOKENS = new Set(['-inf', '-infinity', '-∞']);
  const POS_INF_TOKENS = new Set(['+inf', 'inf', '+infinity', 'infinity', '+∞', '∞']);

  const parseBoundVal = (tok: string): number | null => {
    const t = tok.trim().toLowerCase();
    if (NEG_INF_TOKENS.has(t)) return -Infinity;
    if (POS_INF_TOKENS.has(t)) return Infinity;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  };

  const parseIntervalString = (raw: unknown): NlCanonInterval | null => {
    const m = /^([[(])\s*([^,\s]+)\s*,\s*([^,\])\s]+)\s*([\])])$/.exec(text(raw).trim());
    if (m === null) return null;
    const from = parseBoundVal(m[2]);
    const to = parseBoundVal(m[3]);
    if (from === null || to === null) return null;
    return { from, to, fromOpen: m[1] === '(', toOpen: m[4] === ')' };
  };

  const formatCanonicalInterval = (iv: NlCanonInterval | null): string => {
    if (iv === null) return '';
    const lb = iv.from === -Infinity || iv.fromOpen ? '(' : '[';
    const rb = iv.to === Infinity || iv.toOpen ? ')' : ']';
    return `${lb}${canonNum(iv.from)},${canonNum(iv.to)}${rb}`;
  };

  const formatDisplayInterval = (iv: NlCanonInterval | null): string => {
    if (iv === null) return '未设置';
    const lb = iv.from === -Infinity || iv.fromOpen ? '(' : '[';
    const rb = iv.to === Infinity || iv.toOpen ? ')' : ']';
    return `${lb}${fmtNum(iv.from)}, ${fmtNum(iv.to)}${rb}`;
  };

  const cmpLt = (open: boolean): string => (open ? '<' : '≤');

  const formatInequalityText = (iv: NlCanonInterval | null): string => {
    if (iv === null) return '';
    const finFrom = Number.isFinite(iv.from);
    const finTo = Number.isFinite(iv.to);
    if (iv.from === -Infinity && finTo) return `x ${cmpLt(iv.toOpen)} ${fmtNum(iv.to)}`;
    if (iv.to === Infinity && finFrom) return `x ${iv.fromOpen ? '>' : '≥'} ${fmtNum(iv.from)}`;
    if (!finFrom || !finTo) return '';
    return `${fmtNum(iv.from)} ${cmpLt(iv.fromOpen)} x ${cmpLt(iv.toOpen)} ${fmtNum(iv.to)}`;
  };

  const integersInInterval = (
    iv: NlCanonInterval,
    minBound: number,
    maxBound: number,
  ): number[] => {
    const lo = Math.max(
      Math.ceil(Number.isFinite(iv.from) ? iv.from : minBound),
      Math.ceil(minBound),
    );
    const hi = Math.min(
      Math.floor(Number.isFinite(iv.to) ? iv.to : maxBound),
      Math.floor(maxBound),
    );
    const eps = 1e-6;
    const out: number[] = [];
    for (let n = lo; n <= hi; n += 1) {
      const okLo = iv.from === -Infinity || (iv.fromOpen ? n > iv.from + eps : n >= iv.from - eps);
      const okHi = iv.to === Infinity || (iv.toOpen ? n < iv.to - eps : n <= iv.to + eps);
      if (okLo && okHi) out.push(n);
    }
    return out;
  };

  const parseTicks = (raw: unknown): NlTick[] =>
    util.list(raw).map((entry) => {
      if (typeof entry === 'number' || typeof entry === 'string') {
        const at = Number(entry);
        return { at: Number.isFinite(at) ? at : 0, label: String(entry), major: true };
      }
      const o = record(entry);
      const at = numOr(o['at'], 0);
      const label = o['label'] !== undefined ? text(o['label']) : fmtNum(at);
      return {
        at,
        label,
        major: o['major'] !== false,
        tone: o['tone'] !== undefined ? toneKey(o['tone']) : undefined,
        symbolic: o['symbolic'] === true || (label !== '' && Number.isNaN(Number(label))),
      };
    });

  const parseDistances = (raw: unknown): NlDistance[] =>
    util.list(raw).map((entry, idx) => {
      const o = record(entry);
      return {
        from: numOr(o['from'], 0),
        to: numOr(o['to'], 0),
        label: text(o['label']),
        tone: toneKey(o['tone'], idx % 2 === 0 ? 'blue' : 'teal'),
      };
    });

  const parseIntervalsList = (raw: unknown): NlIntervalItem[] =>
    util.list(raw).map((iv, idx) => {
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

  const parseBoundarySpec = (raw: unknown, hurry: boolean): NlBoundaryState | null => {
    if (raw === null || raw === undefined) return null;
    const b = record(raw);
    const open = b['open'] !== false;
    const openAtEnd = b['openAtEnd'] !== undefined ? b['openAtEnd'] === true : open;
    const fromAt = numOr(b['fromAt'], 0);
    const toAt = numOr(b['toAt'], 2);
    return {
      fromAt,
      toAt,
      currentAt: hurry ? toAt : fromAt,
      fixedFrom: b['fixedFrom'] !== undefined ? numOr(b['fixedFrom'], -Infinity) : -Infinity,
      fixedFromOpen: b['fixedFromOpen'] === true,
      side: text(b['side']) === 'left' ? 'left' : 'right',
      open,
      openAtEnd,
      currentOpen: hurry ? openAtEnd : open,
      label: text(b['label']) || 'a',
      tone: toneKey(b['tone'], 'amber'),
    };
  };

  const parseZonesSpec = (v: Readonly<Record<string, unknown>>, hurry: boolean): NlZonesState => {
    const cuts = util.list(v['cuts']).map((c, idx) => {
      const o = record(c);
      const at = numOr(o['at'], 0);
      return {
        at,
        label: o['label'] !== undefined ? text(o['label']) : `x = ${fmtNum(at)}`,
        tone: toneKey(o['tone'], idx % 2 === 0 ? 'amber' : 'teal'),
      };
    });
    const regions = util.list(v['regions']).map((r, idx) => {
      const o = record(r);
      return {
        from: numOr(o['from'], -Infinity),
        to: numOr(o['to'], Infinity),
        label: text(o['label']),
        tone: toneKey(o['tone'], ZONE_TONES[idx % ZONE_TONES.length]),
        signs: util.list(o['signs']).map((sg) => {
          const so = record(sg);
          return { expr: text(so['expr']), sign: text(so['sign']) };
        }),
      };
    });
    return { cuts, regions, progress: hurry ? 1 : 0 };
  };

  const parseSlideTargets = (raw: unknown): NlSlideTarget[] =>
    util.list(raw).map((t, idx) => {
      const fallbackTone = TONE_CYCLE[idx % TONE_CYCLE.length];
      if (typeof t === 'number' || typeof t === 'string') {
        const at = numOr(t, 0);
        return { at, label: fmtNum(at), tone: fallbackTone };
      }
      const o = record(t);
      const at = numOr(o['at'], 0);
      return {
        at,
        label: o['label'] !== undefined ? text(o['label']) : fmtNum(at),
        tone: toneKey(o['tone'], fallbackTone),
      };
    });

  const slideMinInfo = (
    targets: readonly NlSlideTarget[],
  ): {
    readonly minSum: number;
    readonly low: number;
    readonly high: number;
    readonly isFlat: boolean;
  } => {
    if (targets.length === 0) return { minSum: 0, low: 0, high: 0, isFlat: false };
    const sorted = targets.map((t) => t.at).sort((a, b) => a - b);
    const n = sorted.length;
    const low = sorted[Math.floor((n - 1) / 2)];
    const high = sorted[Math.floor(n / 2)];
    const mid = (low + high) / 2;
    const minSum = sorted.reduce((acc, a) => acc + Math.abs(mid - a), 0);
    return { minSum, low, high, isFlat: n % 2 === 0 && high > low + 1e-6 };
  };

  const makeBoundsPair = (a: number, b: number): NlBounds | null =>
    Number.isFinite(a) && Number.isFinite(b) && Math.abs(b - a) > 1e-6
      ? [Math.min(a, b), Math.max(a, b)]
      : null;

  const parseBounds = (raw: unknown): NlBounds | null => {
    if (raw === null || raw === undefined) return null;
    if (Array.isArray(raw) && raw.length >= 2) {
      return makeBoundsPair(Number(raw[0]), Number(raw[1]));
    }
    const o = record(raw);
    return makeBoundsPair(Number(o['min'] ?? o['from']), Number(o['max'] ?? o['to']));
  };

  const parseSpeedZones = (raw: unknown): NlSpeedZone[] => {
    const out: NlSpeedZone[] = [];
    for (const [idx, entry] of util.list(raw).entries()) {
      const o = record(entry);
      const pair = makeBoundsPair(Number(o['from']), Number(o['to']));
      if (pair === null) continue;
      const factorRaw = Number(o['factor']);
      const factor = Number.isFinite(factorRaw) && factorRaw > 1e-4 ? factorRaw : 1;
      out.push({
        id: text(o['id']) || `sz-${idx}`,
        from: pair[0],
        to: pair[1],
        factor,
        label: text(o['label']),
        tone: toneKey(o['tone'], ZONE_TONES[idx % ZONE_TONES.length]),
      });
    }
    return out;
  };

  const parseMovers = (raw: unknown): NlMover[] =>
    util.list(raw).map((m, idx) => {
      const o = record(m);
      return {
        id: text(o['id']) || `M${idx + 1}`,
        label: text(o['label']) || text(o['id']) || `P${idx + 1}`,
        start: numOr(o['start'], 0),
        speed: numOr(o['speed'], 1),
        bounds: parseBounds(o['bounds']),
        tone: toneKey(o['tone'], idx === 0 ? 'blue' : 'amber'),
      };
    });

  const parseSegments = (raw: unknown): NlSegment[] =>
    util.list(raw).map((sg, idx) => {
      const o = record(sg);
      return {
        id: text(o['id']) || `S${idx + 1}`,
        label: text(o['label']) || 'A',
        labelB: text(o['labelB']) || 'B',
        startA: numOr(o['startA'], 0),
        startB: numOr(o['startB'], 2),
        speed: numOr(o['speed'], 1),
        bounds: parseBounds(o['bounds']),
        midpointLabel: text(o['midpointLabel']),
        tone: toneKey(o['tone'], idx === 0 ? 'teal' : 'blue'),
      };
    });

  const parseMotionFreezes = (
    raw: unknown,
    tStart: number,
    prevCaptured: readonly NlFreeze[],
    hurry: boolean,
  ): NlFreeze[] => {
    const seen = new Set(prevCaptured.map((f) => f.id));
    const added: NlFreeze[] = [];
    for (const [idx, entry] of util.list(raw).entries()) {
      const o = record(entry);
      const ft = numOr(o['t'], tStart);
      const colorIdx = prevCaptured.length + idx;
      const fid = text(o['id']) || `freeze-${colorIdx}`;
      if (seen.has(fid)) continue;
      seen.add(fid);
      added.push({
        id: fid,
        t: ft,
        label: text(o['label']) || `解 ${colorIdx + 1}`,
        tag: text(o['tag']) || `t = ${fmtNum(ft)} s`,
        tone: toneKey(o['tone'], colorIdx === 0 ? 'amber' : 'good'),
        captured: hurry,
      });
    }
    added.sort((a, b) => a.t - b.t);
    return [...prevCaptured, ...added];
  };

  const parseLiveDist = (
    v: Readonly<Record<string, unknown>>,
    prev: NlMotionState | null,
  ): NlLiveDist | null => {
    if (v['liveDist'] === undefined) return prev !== null ? util.clone(prev.liveDist) : null;
    if (v['liveDist'] === null) return null;
    const o = record(v['liveDist']);
    return { from: text(o['from']), to: text(o['to']), label: text(o['label']) };
  };

  const optFlag = (raw: unknown, fallback: boolean | undefined): boolean =>
    raw !== undefined ? raw === true : fallback === true;

  const resolveMotionExtras = (
    v: Readonly<Record<string, unknown>>,
    prev: NlMotionState | null,
  ): Pick<NlMotionState, 'countIntegers' | 'hideCount' | 'speedZones' | 'bounds'> => ({
    countIntegers: optFlag(v['countIntegers'], prev?.countIntegers),
    hideCount: optFlag(v['hideCount'], prev?.hideCount),
    speedZones:
      v['speedZones'] !== undefined
        ? parseSpeedZones(v['speedZones'])
        : util.clone(prev?.speedZones ?? []),
    bounds: v['bounds'] !== undefined ? parseBounds(v['bounds']) : util.clone(prev?.bounds ?? null),
  });

  const buildMotionState = (
    v: Readonly<Record<string, unknown>>,
    prev: NlMotionState | null,
    hurry: boolean,
  ): NlMotionState => {
    const movers =
      v['movers'] !== undefined
        ? parseMovers(v['movers'])
        : prev !== null
          ? util.clone(prev.movers)
          : [];
    const segments =
      v['segments'] !== undefined
        ? parseSegments(v['segments'])
        : prev !== null
          ? util.clone(prev.segments)
          : [];
    const tStart = numOr(v['tStart'], prev !== null ? prev.t : 0);
    const tEnd = Math.max(tStart + 0.1, numOr(v['tEnd'], tStart + 4));
    const prevCaptured =
      prev !== null
        ? prev.freezes
            .filter((f) => f.captured)
            .map((f, idx) => ({ ...f, id: f.id || `freeze-${idx}`, captured: true }))
        : [];
    const freezes = parseMotionFreezes(v['freezes'], tStart, prevCaptured, hurry);
    const initT = v['t'] !== undefined ? numOr(v['t'], tStart) : hurry ? tEnd : tStart;
    return {
      movers,
      segments,
      tStart,
      tEnd,
      t: initT,
      freezes,
      liveDist: parseLiveDist(v, prev),
      ...resolveMotionExtras(v, prev),
    };
  };

  const foldPairKey = (p: Pick<NlFoldPair, 'id' | 'left' | 'right'>): string =>
    p.id !== '' ? `id:${p.id}` : `lr:${canonNum(p.left)}:${canonNum(p.right)}`;

  const buildFoldState = (
    v: Readonly<Record<string, unknown>>,
    prev: NlFoldState | null,
    hurry: boolean,
  ): NlFoldState => {
    const center = numOr(v['center'], prev !== null ? prev.center : 0);
    const prevPairs = prev !== null ? prev.pairs.map((p) => ({ ...p, settled: true })) : [];
    const seen = new Set(prevPairs.map(foldPairKey));
    const added: NlFoldPair[] = [];
    for (const [idx, entry] of util.list(v['pairs']).entries()) {
      const o = record(entry);
      const lo = Math.min(numOr(o['left'], center - 2), numOr(o['right'], center + 2));
      const hi = Math.max(numOr(o['left'], center - 2), numOr(o['right'], center + 2));
      const item: NlFoldPair = {
        id: text(o['id']),
        left: lo,
        right: hi,
        leftLabel: text(o['leftLabel']) || fmtNum(lo),
        rightLabel: text(o['rightLabel']) || fmtNum(hi),
        tone: toneKey(o['tone'], TONE_CYCLE[(prevPairs.length + idx) % TONE_CYCLE.length]),
        settled: hurry,
      };
      const k = foldPairKey(item);
      if (seen.has(k)) continue;
      seen.add(k);
      added.push(item);
    }
    return {
      center,
      pairs: [...prevPairs, ...added],
      progress: hurry ? 1 : 0,
      creaseSettled: prev !== null || hurry,
    };
  };

  const resolveRollVertices = (raw: unknown, sides: 3 | 4, prev: NlRollState | null): string[] => {
    const parsed = util.list(raw).map(text).filter(Boolean);
    if (parsed.length === sides) return parsed;
    if (prev !== null && prev.sides === sides) return [...prev.vertices];
    return sides === 3 ? ['A', 'B', 'C'] : ['A', 'B', 'C', 'D'];
  };

  const resolveRollShape = (raw: unknown, prev: NlRollState | null): 'square' | 'triangle' => {
    if (raw !== undefined) return text(raw) === 'triangle' ? 'triangle' : 'square';
    return prev?.shape ?? 'square';
  };

  const optNum = (raw: unknown, fallback: number): number =>
    raw !== undefined ? numOr(raw, fallback) : fallback;

  const buildRollState = (
    v: Readonly<Record<string, unknown>>,
    prev: NlRollState | null,
    hurry: boolean,
  ): { readonly roll: NlRollState; readonly fromStep: number; readonly deltaSteps: number } => {
    const shapeKind = resolveRollShape(v['shape'], prev);
    const sides: 3 | 4 = shapeKind === 'triangle' ? 3 : 4;
    const prevStep = prev !== null ? Math.floor(prev.stepPos + 0.02) : 0;
    const fromStep = Math.max(0, Math.round(optNum(v['startStep'], prevStep)));
    const deltaSteps = Math.max(1, Math.min(16, Math.round(numOr(v['steps'], 4))));
    const targetSteps = fromStep + deltaSteps;
    const roll: NlRollState = {
      shape: shapeKind,
      sides,
      vertices: resolveRollVertices(v['vertices'], sides, prev),
      startAt: optNum(v['startAt'], prev?.startAt ?? 0),
      stepLen: Math.max(0.25, optNum(v['stepLen'], prev?.stepLen ?? 1)),
      steps: targetSteps,
      stepPos: hurry ? targetSteps : fromStep,
      showPeriod: v['showPeriod'] !== false,
    };
    return { roll, fromStep, deltaSteps };
  };

  const parseCandidatesList = (raw: unknown): number[] | null =>
    Array.isArray(raw) ? raw.map(Number).filter(Number.isFinite) : null;

  const buildAnswerState = (i: Readonly<Record<string, unknown>>): NlAnswerState => {
    const nested = i['answer'] !== undefined ? record(i['answer']) : {};
    const modeRaw = text(nested['mode'] ?? i['answerMode']);
    const mode: NlAnswerMode = modeRaw === 'points' || modeRaw === 'interval' ? modeRaw : 'none';
    const interval: NlEditableInterval | null =
      mode === 'interval' ? { dir: 'right', a: null, b: null, aOpen: true, bOpen: true } : null;
    return {
      mode,
      multi: (nested['multi'] ?? i['multi']) === true,
      candidates: parseCandidatesList(nested['candidates'] ?? i['candidates']),
      prompt: text(nested['prompt'] ?? i['prompt']),
      locked: (nested['locked'] ?? i['locked']) === true,
      points: [],
      interval,
      check: null,
      reveal: null,
    };
  };

  const applyInitialMode = (state: NlState, i: Readonly<Record<string, unknown>>): void => {
    if (i['zones'] !== undefined) {
      state.mode = 'zones';
      state.zones = parseZonesSpec(record(i['zones']), true);
    } else if (Array.isArray(i['intervals'])) {
      state.mode = 'interval';
      state.interval = {
        intervals: parseIntervalsList(i['intervals']),
        integers: null,
        boundary: null,
        progress: 1,
      };
    } else if (i['slide'] !== undefined) {
      const sl = record(i['slide']);
      const targets = parseSlideTargets(sl['targets']);
      const from = numOr(sl['from'], state.min + 0.5);
      const to = numOr(sl['to'], state.max - 0.5);
      const minInfo = slideMinInfo(targets);
      state.mode = 'slide';
      state.slide = {
        targets,
        from,
        to,
        x: numOr(sl['x'] ?? sl['pauseAt'], (minInfo.low + minInfo.high) / 2),
        expr: text(sl['expr']),
        showMeter: sl['showMeter'] !== false,
        hidePlot: sl['hidePlot'] === true,
        hideMinBadge: sl['hideMinBadge'] === true,
      };
    } else if (i['motion'] !== undefined) {
      state.mode = 'motion';
      state.motion = buildMotionState(record(i['motion']), null, true);
    } else if (i['fold'] !== undefined) {
      state.mode = 'fold';
      state.fold = buildFoldState(record(i['fold']), null, true);
    } else if (i['roll'] !== undefined) {
      state.mode = 'roll';
      state.roll = buildRollState(record(i['roll']), null, true).roll;
    }
  };

  const buildBaseState = (raw: unknown): NlState => {
    const i = record(raw);
    const min = numOr(i['min'], -5);
    const max = Math.max(min + 1, numOr(i['max'], 5));
    const stepRaw = i['step'];
    const step = stepRaw === null || stepRaw === 0 ? 0 : Math.max(0.25, numOr(stepRaw, 1));
    const state: NlState = {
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
      mode: 'idle',
      zones: null,
      interval: null,
      slide: null,
      motion: null,
      fold: null,
      roll: null,
      highlighted: util.list(i['highlighted']).map(text),
      spotlight: i['spotlight'] === true,
      labels: [],
      struck: util.list(i['struck']).map(text),
      answer: buildAnswerState(i),
    };
    applyInitialMode(state, i);
    return state;
  };

  /** Exact piecewise speed factor at a strictly interior coordinate across all speed zones. */
  const zoneFactorAt = (x: number, zones: readonly NlSpeedZone[]): number => {
    let f = 1;
    for (const z of zones) {
      if (x > z.from && x < z.to) f *= z.factor;
    }
    return f;
  };

  const collectZoneBreaks = (zones: readonly NlSpeedZone[], lo: number, hi: number): number[] => {
    const raw: number[] = [];
    for (const z of zones) {
      if (z.from > lo + 1e-9 && z.from < hi - 1e-9) raw.push(z.from);
      if (z.to > lo + 1e-9 && z.to < hi - 1e-9) raw.push(z.to);
    }
    raw.sort((a, b) => a - b);
    const uniq: number[] = [];
    for (const p of raw) {
      if (uniq.length === 0 || p - uniq[uniq.length - 1] > 1e-9) uniq.push(p);
    }
    return uniq;
  };

  const findIntervalIdx = (pts: readonly number[], x: number, dir: 1 | -1): number => {
    const last = pts.length - 2;
    if (dir > 0) {
      let idx = 0;
      for (let i = 0; i <= last; i += 1) {
        if (pts[i] <= x + 1e-11) idx = i;
      }
      return idx;
    }
    let idx = last;
    for (let i = last; i >= 0; i -= 1) {
      if (pts[i + 1] >= x - 1e-11) idx = i;
    }
    return idx;
  };

  const intervalMidpoint = (lo: number, hi: number): number => {
    if (Number.isFinite(lo) && Number.isFinite(hi)) return (lo + hi) / 2;
    if (Number.isFinite(hi)) return hi - 1;
    return Number.isFinite(lo) ? lo + 1 : 0;
  };

  /** Exact analytical piecewise integration without wall bounds. */
  const solvePiecewiseUnbounded = (
    x0: number,
    speed: number,
    t: number,
    zones: readonly NlSpeedZone[],
  ): KinematicsResult => {
    const dir: 1 | -1 = speed > 0 ? 1 : -1;
    const baseV = Math.abs(speed);
    const pts = [-Infinity, ...collectZoneBreaks(zones, -Infinity, Infinity), Infinity];
    let x = x0;
    let rem = t;
    let idx = findIntervalIdx(pts, x, dir);
    let lastFactor = 1;
    const maxIter = pts.length + 4;
    for (let iter = 0; iter < maxIter; iter += 1) {
      lastFactor = zoneFactorAt(intervalMidpoint(pts[idx], pts[idx + 1]), zones);
      const v = baseV * lastFactor;
      const edge = dir > 0 ? pts[idx + 1] : pts[idx];
      if (!Number.isFinite(edge)) {
        x += dir * v * rem;
        break;
      }
      const dt = Math.abs(edge - x) / v;
      if (rem <= dt + 1e-12) {
        x += dir * v * rem;
        break;
      }
      rem -= dt;
      x = edge;
      idx += dir;
      if (idx < 0 || idx >= pts.length - 1) break;
    }
    return { pos: x, vel: dir * baseV * lastFactor, factor: lastFactor, bounces: 0 };
  };

  interface BoundedCursor {
    x: number;
    rem: number;
    dir: 1 | -1;
    idx: number;
    bounces: number;
    lastFactor: number;
  }

  const buildBoundedProfile = (
    pts: readonly number[],
    baseV: number,
    zones: readonly NlSpeedZone[],
  ): { readonly factors: readonly number[]; readonly cycleTime: number } => {
    const factors: number[] = [];
    let oneWayTime = 0;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const f = zoneFactorAt((pts[i] + pts[i + 1]) / 2, zones);
      factors.push(f);
      oneWayTime += (pts[i + 1] - pts[i]) / (baseV * f);
    }
    return { factors, cycleTime: 2 * oneWayTime };
  };

  const finishBoundedPartial = (
    cur: BoundedCursor,
    v: number,
    dt: number,
    meta: { readonly wMin: number; readonly wMax: number; readonly lastIdx: number },
  ): void => {
    const hitWall = cur.rem > 1e-12 && Math.abs(cur.rem - dt) <= 1e-9;
    cur.x += cur.dir * v * cur.rem;
    if (hitWall && cur.dir > 0 && cur.idx === meta.lastIdx) {
      cur.x = meta.wMax;
      cur.dir = -1;
      cur.bounces += 1;
    } else if (hitWall && cur.dir < 0 && cur.idx === 0) {
      cur.x = meta.wMin;
      cur.dir = 1;
      cur.bounces += 1;
    }
  };

  const stepBoundedCursor = (
    cur: BoundedCursor,
    pts: readonly number[],
    factors: readonly number[],
    baseV: number,
  ): boolean => {
    const lastIdx = factors.length - 1;
    cur.lastFactor = factors[cur.idx];
    const v = baseV * cur.lastFactor;
    const edge = cur.dir > 0 ? pts[cur.idx + 1] : pts[cur.idx];
    const dt = Math.abs(edge - cur.x) / v;
    if (cur.rem <= dt + 1e-12) {
      finishBoundedPartial(cur, v, dt, { wMin: pts[0], wMax: pts[pts.length - 1], lastIdx });
      return true;
    }
    cur.rem -= dt;
    cur.x = edge;
    const atWall = cur.dir > 0 ? cur.idx === lastIdx : cur.idx === 0;
    if (atWall) {
      cur.dir = cur.dir > 0 ? -1 : 1;
      cur.bounces += 1;
    } else {
      cur.idx += cur.dir;
    }
    return false;
  };

  const initBoundedCursor = (
    q: KinematicsQuery & { readonly bounds: NlBounds },
    pts: readonly number[],
    factors: readonly number[],
    cycleTime: number,
  ): BoundedCursor => {
    const [wMin, wMax] = q.bounds;
    const xInit = Math.max(wMin, Math.min(wMax, q.x0));
    const cycles = cycleTime > 1e-12 && q.t >= cycleTime ? Math.floor(q.t / cycleTime) : 0;
    const remInit = Math.max(0, q.t - cycles * cycleTime);
    let dir: 1 | -1 = q.speed > 0 ? 1 : -1;
    let bounces = cycles * 2;
    const atWallOutward = (xInit >= wMax - 1e-11 && dir > 0) || (xInit <= wMin + 1e-11 && dir < 0);
    if (remInit > 1e-12 && atWallOutward) {
      dir = dir > 0 ? -1 : 1;
      bounces += 1;
    }
    const idx = findIntervalIdx(pts, xInit, dir);
    return { x: xInit, rem: remInit, dir, idx, bounces, lastFactor: factors[idx] };
  };

  /** Exact analytical piecewise integration with periodic wall bounce inside `[wMin, wMax]`. */
  const solvePiecewiseBounded = (
    q: KinematicsQuery & { readonly bounds: NlBounds },
  ): KinematicsResult => {
    const [wMin, wMax] = q.bounds;
    if (wMax - wMin <= 1e-9) {
      const c = (wMin + wMax) / 2;
      return { pos: c, vel: 0, factor: zoneFactorAt(c, q.zones), bounces: 0 };
    }
    const baseV = Math.abs(q.speed);
    const pts = [wMin, ...collectZoneBreaks(q.zones, wMin, wMax), wMax];
    const { factors, cycleTime } = buildBoundedProfile(pts, baseV, q.zones);
    const cur = initBoundedCursor(q, pts, factors, cycleTime);
    const maxIter = factors.length * 4 + 16;
    for (let iter = 0; iter < maxIter; iter += 1) {
      if (stepBoundedCursor(cur, pts, factors, baseV)) break;
    }
    return {
      pos: Math.max(wMin, Math.min(wMax, cur.x)),
      vel: cur.dir * baseV * cur.lastFactor,
      factor: cur.lastFactor,
      bounces: cur.bounces,
    };
  };

  const solveKinematics = (q: KinematicsQuery): KinematicsResult => {
    if (q.zones.length === 0 && q.bounds === null) {
      return { pos: q.x0 + q.speed * q.t, vel: q.speed, factor: 1, bounces: 0 };
    }
    const x0 = q.bounds !== null ? Math.max(q.bounds[0], Math.min(q.bounds[1], q.x0)) : q.x0;
    if (Math.abs(q.speed) <= 1e-12) {
      return { pos: x0, vel: 0, factor: zoneFactorAt(x0, q.zones), bounces: 0 };
    }
    if (Math.abs(q.t) <= 1e-12) {
      const f = zoneFactorAt(x0 + (q.speed > 0 ? 1e-7 : -1e-7), q.zones);
      return { pos: x0, vel: q.speed * f, factor: f, bounces: 0 };
    }
    if (q.t < 0) {
      const rev = solveKinematics({ ...q, x0, speed: -q.speed, t: -q.t });
      return { pos: rev.pos, vel: -rev.vel, factor: rev.factor, bounces: rev.bounces };
    }
    return q.bounds !== null
      ? solvePiecewiseBounded({ ...q, x0, bounds: q.bounds })
      : solvePiecewiseUnbounded(x0, q.speed, q.t, q.zones);
  };

  const evalMoverKinematics = (mv: NlMover, t: number, mo: NlMotionState): KinematicsResult =>
    solveKinematics({
      x0: mv.start,
      speed: mv.speed,
      t,
      zones: mo.speedZones ?? [],
      bounds: mv.bounds ?? mo.bounds ?? null,
    });

  const evalSegmentKinematics = (
    sg: NlSegment,
    t: number,
    mo: NlMotionState,
  ): SegmentKinematics => {
    const rawBounds = sg.bounds ?? mo.bounds ?? null;
    const len = Math.abs(sg.startB - sg.startA);
    const mid0 = (sg.startA + sg.startB) / 2;
    const halfA = sg.startA - mid0;
    const halfB = sg.startB - mid0;
    if (rawBounds !== null && rawBounds[1] - rawBounds[0] <= len + 1e-9) {
      const center = (rawBounds[0] + rawBounds[1]) / 2;
      return {
        a: center + halfA,
        b: center + halfB,
        mid: center,
        vel: 0,
        factor: zoneFactorAt(center, mo.speedZones ?? []),
        bounces: 0,
      };
    }
    const effBounds: NlBounds | null =
      rawBounds !== null ? [rawBounds[0] + len / 2, rawBounds[1] - len / 2] : null;
    const res = solveKinematics({
      x0: mid0,
      speed: sg.speed,
      t,
      zones: mo.speedZones ?? [],
      bounds: effBounds,
    });
    return {
      a: res.pos + halfA,
      b: res.pos + halfB,
      mid: res.pos,
      vel: res.vel,
      factor: res.factor,
      bounces: res.bounces,
    };
  };

  const coveredIntegers = (a: number, b: number): number[] => {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const eps = 1e-6;
    const start = Math.ceil(lo - eps);
    const end = Math.floor(hi + eps);
    const out: number[] = [];
    for (let n = start; n <= end; n += 1) out.push(n);
    return out;
  };

  const segmentEndpointsOnInt = (a: number, b: number): boolean =>
    Math.abs(a - Math.round(a)) < 1e-3 && Math.abs(b - Math.round(b)) < 1e-3;

  const collectMotionBounds = (mo: NlMotionState): NlBounds[] => {
    const seen = new Set<string>();
    const out: NlBounds[] = [];
    const add = (b: NlBounds | null | undefined): void => {
      if (b === null || b === undefined) return;
      const k = `${canonNum(b[0])}:${canonNum(b[1])}`;
      if (seen.has(k)) return;
      seen.add(k);
      out.push(b);
    };
    add(mo.bounds);
    for (const m of mo.movers) add(m.bounds);
    for (const sg of mo.segments) add(sg.bounds);
    return out;
  };

  const segmentPosAt = (key: string, t: number, mo: NlMotionState): number | null => {
    for (const s of mo.segments) {
      const kin = evalSegmentKinematics(s, t, mo);
      if (key === `${s.id}:a` || key === s.label) return kin.a;
      if (key === `${s.id}:b` || key === s.labelB) return kin.b;
      if (key === `${s.id}:mid` || (s.midpointLabel !== '' && key === s.midpointLabel)) {
        return kin.mid;
      }
    }
    return null;
  };

  const motionPosAt = (key: string, t: number, motion: NlMotionState): number | null => {
    if (key === '') return null;
    const asNum = Number(key);
    if (Number.isFinite(asNum)) return asNum;
    for (const m of motion.movers) {
      if (m.id === key || m.label === key) return evalMoverKinematics(m, t, motion).pos;
    }
    return segmentPosAt(key, t, motion);
  };

  const liveDistSpan = (
    mo: NlMotionState,
    t: number,
  ): {
    readonly p1: number;
    readonly p2: number;
    readonly dist: number;
    readonly ld: NlLiveDist;
  } | null => {
    if (mo.liveDist === null) return null;
    const p1 = motionPosAt(mo.liveDist.from, t, mo);
    const p2 = motionPosAt(mo.liveDist.to, t, mo);
    if (p1 === null || p2 === null) return null;
    return { p1, p2, dist: Math.abs(p2 - p1), ld: mo.liveDist };
  };

  const canonicalToEditableInterval = (iv: NlCanonInterval): NlEditableInterval => {
    if (iv.from === -Infinity && Number.isFinite(iv.to)) {
      return { dir: 'left', a: iv.to, b: null, aOpen: iv.toOpen, bOpen: true };
    }
    if (iv.to === Infinity && Number.isFinite(iv.from)) {
      return { dir: 'right', a: iv.from, b: null, aOpen: iv.fromOpen, bOpen: true };
    }
    const ordered = iv.from <= iv.to;
    return {
      dir: 'segment',
      a: ordered ? iv.from : iv.to,
      b: ordered ? iv.to : iv.from,
      aOpen: ordered ? iv.fromOpen : iv.toOpen,
      bOpen: ordered ? iv.toOpen : iv.fromOpen,
    };
  };

  const editableToCanonicalInterval = (ed: NlEditableInterval | null): NlCanonInterval | null => {
    if (ed?.a === undefined || ed.a === null) return null;
    if (ed.dir === 'left') return { from: -Infinity, to: ed.a, fromOpen: true, toOpen: ed.aOpen };
    if (ed.dir === 'right') return { from: ed.a, to: Infinity, fromOpen: ed.aOpen, toOpen: true };
    if (ed.b === null) return null;
    if (ed.a <= ed.b) return { from: ed.a, to: ed.b, fromOpen: ed.aOpen, toOpen: ed.bOpen };
    return { from: ed.b, to: ed.a, fromOpen: ed.bOpen, toOpen: ed.aOpen };
  };

  const evalSlideU = (raw: number, hasPause: boolean, pauseFrac: number): number => {
    if (!hasPause) return easeInOut(raw);
    const pStart = pauseFrac * 0.8;
    const pEnd = pStart + 0.2;
    if (raw < pStart) return easeInOut(raw / pStart) * pauseFrac;
    if (raw <= pEnd) return pauseFrac;
    return pauseFrac + easeInOut((raw - pEnd) / (1 - pEnd)) * (1 - pauseFrac);
  };

  const evalMotionTime = (
    raw: number,
    tStart: number,
    tEnd: number,
    activeFreezes: readonly NlFreeze[],
  ): number => {
    if (activeFreezes.length === 0) return lerp(tStart, tEnd, easeInOut(raw));
    const pauseShare = Math.min(0.36, activeFreezes.length * 0.14);
    const moveShare = 1 - pauseShare;
    const pauseEach = pauseShare / activeFreezes.length;
    const span = tEnd - tStart;
    let cursor = 0;
    let prevT = tStart;
    for (const f of activeFreezes) {
      const segDur = clamp01((f.t - prevT) / span) * moveShare;
      if (raw <= cursor + segDur) {
        return lerp(prevT, f.t, segDur > 1e-6 ? (raw - cursor) / segDur : 1);
      }
      cursor += segDur;
      if (raw <= cursor + pauseEach) return f.t;
      cursor += pauseEach;
      prevT = f.t;
    }
    return lerp(prevT, tEnd, clamp01((raw - cursor) / Math.max(1e-6, 1 - cursor)));
  };

  const evalFoldPhase = (raw: number): FoldPhase => {
    if (raw >= 0.999) return { theta: 0, foldU: 1, flapActive: false, coincidenceAlpha: 0 };
    if (raw <= 0.72) {
      const foldU = easeInOut(clamp01(raw / 0.72));
      return {
        theta: foldU * Math.PI,
        foldU,
        flapActive: raw > 0.004,
        coincidenceAlpha: clamp01((foldU - 0.88) / 0.12),
      };
    }
    if (raw <= 0.86) return { theta: Math.PI, foldU: 1, flapActive: true, coincidenceAlpha: 1 };
    const openU = easeInOut(clamp01((raw - 0.86) / 0.14));
    return {
      theta: Math.PI * (1 - openU),
      foldU: 1,
      flapActive: openU < 0.995,
      coincidenceAlpha: clamp01(1 - openU * 1.15),
    };
  };

  /* ---------------- SVG Primitive Builders ---------------- */

  const DEFAULT_PILL_STROKE = 'color-mix(in srgb, var(--th-edge) 60%, transparent)';

  const ringDot = (
    x: number,
    y: number,
    r: number,
    style: { readonly fill: string; readonly sw?: string; readonly cls?: string },
  ): SVGCircleElement => {
    const attrs: Record<string, string | number> = {
      cx: fx(x),
      cy: fx(y),
      r: String(r),
      fill: style.fill,
      stroke: 'var(--th-sheet-a)',
      'stroke-width': style.sw ?? '2',
    };
    if (style.cls !== undefined) attrs['class'] = style.cls;
    return shape('circle', attrs);
  };

  const strokeSeg = (
    p: { readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number },
    stroke: string,
    sw: string,
    extra: Readonly<Record<string, string | number>> = {},
  ): SVGLineElement =>
    shape('line', {
      x1: fx(p.x1),
      y1: fx(p.y1),
      x2: fx(p.x2),
      y2: fx(p.y2),
      stroke,
      'stroke-width': sw,
      'stroke-linecap': 'round',
      ...extra,
    });

  const pillDefaults = (
    opts: PillOpts,
  ): {
    readonly fontSize: number;
    readonly h: number;
    readonly padX: number;
    readonly minW: number;
  } => ({
    fontSize: opts.fontSize ?? 11.5,
    h: opts.height ?? 21,
    padX: opts.padX ?? 9,
    minW: opts.minWidth ?? 24,
  });

  const svgPill = (x: number, y: number, label: string, opts: PillOpts = {}): SVGGElement => {
    const g = shape('g', {
      class: opts.cls !== undefined ? `lg-nl-pill ${opts.cls}` : 'lg-nl-pill',
    });
    const d = pillDefaults(opts);
    const w = Math.max(
      d.minW,
      estTextWidth(label, d.fontSize * 0.64, d.fontSize * 1.06) + d.padX * 2,
    );
    const rect = shape('rect', {
      x: fx(x - w / 2),
      y: fx(y - d.h / 2),
      width: fx(w),
      height: fx(d.h),
      rx: fx(d.h / 2),
      fill: opts.fill ?? 'var(--th-sheet-a)',
      stroke: opts.stroke ?? DEFAULT_PILL_STROKE,
      'stroke-width': opts.strokeWidth ?? '1.3',
    });
    const txt = shape('text', {
      x: fx(x),
      y: fx(y + 0.5),
      fill: opts.ink ?? 'var(--th-ink-strong)',
      'font-size': String(d.fontSize),
      'font-weight': '800',
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
    });
    txt.textContent = label;
    g.append(rect, txt);
    return g;
  };

  const bracePillOpts = (stroke: string, opts: BraceOpts): PillOpts => ({
    stroke,
    ink: opts.ink ?? stroke,
    fill: opts.pillFill ?? 'var(--th-sheet-a)',
    fontSize: opts.fontSize ?? 11,
    height: 19,
    padX: 7,
  });

  const appendBraceLabel = (
    g: SVGGElement,
    pos: { readonly x: number; readonly y: number; readonly dir: number },
    stroke: string,
    opts: BraceOpts,
  ): void => {
    const label = opts.label ?? '';
    if (label === '') return;
    const pillY = pos.y + (opts.labelOffset ?? (pos.dir < 0 ? -12 : 13));
    g.append(svgPill(pos.x, pillY, label, bracePillOpts(stroke, opts)));
  };

  const svgBrace = (x1: number, x2: number, y: number, opts: BraceOpts = {}): SVGGElement => {
    const g = shape('g');
    if (Math.abs(x2 - x1) < 2) return g;
    const dir = opts.dir === 'down' ? 1 : -1;
    const tip = (opts.tip ?? 7) * dir;
    const stroke = opts.stroke ?? 'var(--th-accent)';
    g.append(
      shape('path', {
        d: `M ${fx(x1)} ${fx(y - tip)} L ${fx(x1)} ${fx(y)} L ${fx(x2)} ${fx(y)} L ${fx(x2)} ${fx(y - tip)}`,
        fill: 'none',
        stroke,
        'stroke-width': opts.strokeWidth ?? '2',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }),
    );
    appendBraceLabel(g, { x: (x1 + x2) / 2, y, dir }, stroke, opts);
    return g;
  };

  const appendDashedDrop = (
    g: SVGElement,
    pos: { readonly x: number; readonly y1: number; readonly y2: number },
    stroke: string,
  ): void => {
    g.append(
      strokeSeg({ x1: pos.x, y1: pos.y1, x2: pos.x, y2: pos.y2 }, stroke, '1.4', {
        'stroke-dasharray': '3 3',
      }),
    );
  };

  const appendPinDot = (g: SVGElement, x: number, y: number, t: TonePalette): void => {
    g.append(
      shape('circle', { cx: fx(x), cy: fx(y), r: '10', fill: t.fill }),
      ringDot(x, y, 5.2, { fill: t.stroke }),
    );
  };

  /** Draws a straight horizontal ruler segment with vertical end-ticks (├────┤). */
  const appendRulerSegment = (
    g: SVGElement,
    coords: {
      readonly x1: number;
      readonly x2: number;
      readonly barY: number;
      readonly cap: number;
    },
    t: TonePalette,
  ): void => {
    const { x1, x2, barY, cap } = coords;
    const bar = { x1, y1: barY, x2, y2: barY };
    g.append(
      strokeSeg(bar, t.stroke, '7.5', { opacity: '0.17' }),
      strokeSeg(bar, t.stroke, '2.8'),
      strokeSeg({ x1, y1: barY - cap, x2: x1, y2: barY + cap }, t.stroke, '2.5'),
      strokeSeg({ x1: x2, y1: barY - cap, x2: x2, y2: barY + cap }, t.stroke, '2.5'),
    );
  };

  const diamondPoints = (cx: number, cy: number, r: number): string =>
    `${fx(cx)},${fx(cy - r)} ${fx(cx + r)},${fx(cy)} ${fx(cx)},${fx(cy + r)} ${fx(cx - r)},${fx(cy)}`;

  /* ---------------- SVG Layer Renderers ---------------- */

  const appendTickMarker = (
    tg: SVGGElement,
    tk: NlTick,
    pos: {
      readonly x: number;
      readonly y: number;
      readonly isOrigin: boolean;
      readonly onlyCustom: boolean;
    },
    tkTone: TonePalette | null,
  ): void => {
    const tickH = pos.isOrigin ? 8.5 : tk.major ? 6.5 : 4;
    const cls = pos.isOrigin ? 'lg-nl-tick-origin' : tk.major ? 'lg-nl-tick' : 'lg-nl-tick-minor';
    const lineAttrs: Record<string, string | number> = {
      class: cls,
      x1: fx(pos.x),
      y1: fx(pos.y - tickH),
      x2: fx(pos.x),
      y2: fx(pos.y + tickH),
    };
    if (tkTone !== null) lineAttrs['stroke'] = tkTone.stroke;
    tg.append(shape('line', lineAttrs));

    if (tk.symbolic === true && tkTone !== null) {
      tg.append(
        shape('circle', {
          cx: fx(pos.x),
          cy: fx(pos.y),
          r: '5.2',
          fill: tkTone.stroke,
          stroke: 'var(--th-sheet-a)',
          'stroke-width': '1.8',
        }),
      );
    } else if (pos.isOrigin && pos.onlyCustom) {
      tg.append(
        shape('circle', {
          cx: fx(pos.x),
          cy: fx(pos.y),
          r: '4.5',
          fill: 'var(--th-ink-strong)',
          stroke: 'var(--th-sheet-a)',
          'stroke-width': '1.6',
        }),
      );
    }
  };

  const appendTickLabelAndStrike = (
    tg: SVGGElement,
    tk: NlTick,
    pos: {
      readonly x: number;
      readonly y: number;
      readonly showLabel: boolean;
      readonly isStruck: boolean;
    },
    tkTone: TonePalette | null,
  ): void => {
    if (pos.showLabel) {
      const lblAttrs: Record<string, string | number> = {
        class: `lg-nl-tick-lbl${tk.symbolic === true ? ' is-sym' : ''}${pos.isStruck ? ' is-struck' : ''}`,
        x: fx(pos.x),
        y: fx(pos.y + 23),
      };
      if (tkTone !== null && !pos.isStruck) lblAttrs['fill'] = tkTone.ink;
      const lbl = shape('text', lblAttrs);
      lbl.textContent = tk.label;
      tg.append(lbl);
    }
    if (pos.isStruck) {
      tg.append(
        shape('path', {
          d: `M ${fx(pos.x - 7)} ${fx(pos.y - 7)} L ${fx(pos.x + 7)} ${fx(pos.y + 7)} M ${fx(pos.x + 7)} ${fx(pos.y - 7)} L ${fx(pos.x - 7)} ${fx(pos.y + 7)}`,
          stroke: 'var(--th-wrong)',
          'stroke-width': '2.6',
          'stroke-linecap': 'round',
        }),
      );
    }
  };

  const renderTickItem = (ctx: SvgCtx, tk: NlTick, x: number, showLabel: boolean): SVGGElement => {
    const { state: s, m } = ctx;
    const y = m.axisY;
    const idStr = canonNum(tk.at);
    const isLit = s.highlighted.includes(idStr) || s.highlighted.includes(tk.label);
    const isStruck = s.struck.includes(idStr) || s.struck.includes(tk.label);
    const isOrigin = Math.abs(tk.at) < 1e-6 && tk.symbolic !== true;
    const tkTone = tk.tone !== undefined ? toneStyle(tk.tone) : null;
    const cls = `lg-nl-dimmable${isLit ? ' is-lit' : ''}${s.answer.mode === 'none' ? ' lg-nl-tick-hit' : ''}`;
    const tg = shape('g', { class: cls, 'data-nl-id': idStr });

    if (s.answer.mode === 'none') {
      tg.append(
        shape('circle', { class: 'lg-nl-hit-area', cx: fx(x), cy: fx(y + 6), r: '18' }),
        shape('circle', {
          class: 'lg-nl-tick-hover',
          cx: fx(x),
          cy: fx(y),
          r: '11',
          fill: tkTone?.stroke ?? 'var(--th-accent)',
          opacity: '0',
        }),
      );
      tg.addEventListener('click', () => ctx.onTickTap(tk));
    }
    appendTickMarker(tg, tk, { x, y, isOrigin, onlyCustom: s.onlyCustomTicks }, tkTone);
    appendTickLabelAndStrike(tg, tk, { x, y, showLabel, isStruck }, tkTone);
    return tg;
  };

  const shouldShowTickLabel = (s: NlState, tk: NlTick, x: number, lastLblX: number): boolean => {
    const idStr = canonNum(tk.at);
    if (tk.symbolic === true || Math.abs(tk.at) < 1e-6) return true;
    if (s.highlighted.includes(idStr) || s.highlighted.includes(tk.label)) return true;
    return x - lastLblX >= 26;
  };

  const renderBaseAxis = (ctx: SvgCtx): void => {
    const { state: s, m, uid } = ctx;
    const g = shape('g', { class: 'lg-nl-axis-layer' });
    const y = m.axisY;
    const lineAttrs: Record<string, string | number> = {
      class: 'lg-nl-axis-line',
      x1: fx(PAD_L - (s.arrows === 'both' ? 16 : 10)),
      y1: fx(y),
      x2: fx(VB_W - PAD_R + 22),
      y2: fx(y),
    };
    if (s.arrows === 'right' || s.arrows === 'both')
      lineAttrs['marker-end'] = `url(#${uid}-arr-axis)`;
    if (s.arrows === 'both') lineAttrs['marker-start'] = `url(#${uid}-arr-axis)`;
    g.append(shape('line', lineAttrs));

    let lastLblX = -999;
    for (const tk of ctx.ticks()) {
      const x = ctx.mapX(tk.at);
      if (x < PAD_L - 8 || x > VB_W - PAD_R + 8) continue;
      const showLabel = shouldShowTickLabel(s, tk, x, lastLblX);
      if (showLabel) lastLblX = x;
      g.append(renderTickItem(ctx, tk, x, showLabel));
    }
    ctx.svg.append(g);
  };

  const assignDistanceTiers = (
    ctx: SvgCtx,
    dists: readonly NlDistance[],
  ): Array<{
    readonly d: NlDistance;
    readonly loX: number;
    readonly hiX: number;
    readonly tier: number;
  }> => {
    const tierSpans: Array<Array<readonly [number, number]>> = [];
    return dists.map((d) => {
      const x1 = ctx.mapX(d.from);
      const x2 = ctx.mapX(d.to);
      const loX = Math.min(x1, x2);
      const hiX = Math.max(x1, x2);
      let tier = 0;
      while (tier < tierSpans.length) {
        if (!tierSpans[tier].some(([a, b]) => loX < b + 12 && hiX > a - 12)) break;
        tier += 1;
      }
      tierSpans[tier] ??= [];
      tierSpans[tier].push([loX, hiX]);
      return { d, loX, hiX, tier };
    });
  };

  const renderDistancesLayer = (ctx: SvgCtx): void => {
    const g = shape('g', { class: 'lg-nl-distances-layer' });
    const y = ctx.m.axisY;
    for (const { d, loX, hiX, tier } of assignDistanceTiers(ctx, ctx.state.distances)) {
      if (hiX - loX < 4) continue;
      const t = toneStyle(d.tone);
      const barY = y - 34 - tier * 34;
      appendDashedDrop(g, { x: loX, y1: barY + 6, y2: y - 5 }, t.strong);
      appendDashedDrop(g, { x: hiX, y1: barY + 6, y2: y - 5 }, t.strong);
      appendRulerSegment(g, { x1: loX, x2: hiX, barY, cap: 6 }, t);
      appendPinDot(g, loX, y, t);
      appendPinDot(g, hiX, y, t);
      if (d.label !== '') {
        g.append(
          svgPill(clampAxisX((loX + hiX) / 2, 28), barY - 15, d.label, {
            stroke: t.stroke,
            ink: t.ink,
            fill: 'var(--th-sheet-a)',
            fontSize: 12,
            height: 21,
            padX: 9,
          }),
        );
      }
    }
    ctx.svg.append(g);
  };

  const appendZoneLabels = (
    rg: SVGGElement,
    reg: NlZoneRegion,
    midX: number,
    fullW: number,
  ): void => {
    const t = toneStyle(reg.tone);
    if (reg.label !== '') {
      rg.append(
        svgPill(midX, 27, reg.label, {
          stroke: t.stroke,
          ink: t.ink,
          fontSize: fullW < 95 ? 10 : 11.5,
          height: 20,
          padX: fullW < 95 ? 5 : 8,
        }),
      );
    }
    reg.signs.forEach((sg, sIdx) => {
      const sTone = sg.sign === '-' || sg.sign === '−' ? TONES.wrong : TONES.good;
      rg.append(
        svgPill(midX, 52 + sIdx * 23, `${sg.expr}: ${sg.sign}`, {
          stroke: sTone.stroke,
          ink: sTone.ink,
          fill: 'var(--th-sheet-a)',
          fontSize: fullW < 95 ? 10 : 11,
          height: 19,
          padX: 6,
        }),
      );
    });
  };

  const drawZoneRegion = (
    ctx: SvgCtx,
    reg: NlZoneRegion,
    idx: number,
    bandP: number,
  ): SVGGElement | null => {
    const bandH = ctx.m.axisY - 14;
    const leftEdge = PAD_L - 12;
    const rightEdge = VB_W - PAD_R + 12;
    const x1 = Math.max(leftEdge, reg.from === -Infinity ? leftEdge : ctx.mapX(reg.from));
    const x2 = Math.min(rightEdge, reg.to === Infinity ? rightEdge : ctx.mapX(reg.to));
    const fullW = Math.max(0, x2 - x1);
    if (fullW < 2) return null;

    const t = toneStyle(reg.tone);
    const clipId = `${ctx.uid}-zclip-${idx}`;
    const clip = shape('clipPath', { id: clipId });
    clip.append(
      shape('rect', { x: fx(x1), y: '6', width: fx(fullW * bandP), height: String(bandH + 16) }),
    );
    ctx.defs.append(clip);

    const rg = shape('g', { 'clip-path': `url(#${clipId})` });
    rg.append(
      shape('rect', {
        x: fx(x1 + 1.5),
        y: '10',
        width: fx(Math.max(0, fullW - 3)),
        height: String(bandH),
        rx: '10',
        fill: t.fill,
        stroke: t.strong,
        'stroke-width': '1.2',
      }),
    );
    appendZoneLabels(rg, reg, (x1 + x2) / 2, fullW);
    return rg;
  };

  const renderZonesLayer = (ctx: SvgCtx, z: NlZonesState): void => {
    const g = shape('g', { class: 'lg-nl-zones-layer' });
    const cutP = easeOut(clamp01(z.progress / 0.44));
    const bandP = easeOut(clamp01((z.progress - 0.3) / 0.7));
    z.regions.forEach((reg, idx) => {
      const rg = drawZoneRegion(ctx, reg, idx, bandP);
      if (rg !== null) g.append(rg);
    });
    for (const c of z.cuts) {
      const cx = ctx.mapX(c.at);
      const t = toneStyle(c.tone);
      g.append(
        shape('line', {
          x1: fx(cx),
          y1: '8',
          x2: fx(cx),
          y2: fx(lerp(10, ctx.m.axisY + 4, cutP)),
          stroke: t.stroke,
          'stroke-width': '2.4',
          'stroke-dasharray': '5 4',
          'stroke-linecap': 'round',
        }),
      );
      if (cutP > 0.7) {
        g.append(
          shape('circle', {
            cx: fx(cx),
            cy: fx(ctx.m.axisY),
            r: fx(5.5 * easeOut((cutP - 0.7) / 0.3)),
            fill: t.stroke,
            stroke: 'var(--th-sheet-a)',
            'stroke-width': '2',
          }),
        );
      }
    }
    ctx.svg.append(g);
  };

  const drawIntervalEndpoint = (
    parent: SVGElement,
    pos: {
      readonly x: number;
      readonly y: number;
      readonly isOpen: boolean;
      readonly pulse: boolean;
    },
    stroke: string,
  ): void => {
    if (pos.pulse) {
      parent.append(
        shape('circle', {
          class: 'lg-nl-pulse-ring',
          cx: fx(pos.x),
          cy: fx(pos.y),
          r: '11',
          fill: 'none',
          stroke,
        }),
      );
    }
    parent.append(
      shape('circle', {
        cx: fx(pos.x),
        cy: fx(pos.y),
        r: '6.8',
        fill: pos.isOpen ? 'var(--th-paper-a)' : stroke,
        stroke: pos.isOpen ? stroke : 'var(--th-paper-a)',
        'stroke-width': pos.isOpen ? '3' : '2',
      }),
    );
  };

  const intervalLabelX = (iv: NlIntervalItem, x1: number, x2: number): number => {
    if (Number.isFinite(iv.from) && Number.isFinite(iv.to)) return (x1 + x2) / 2;
    if (Number.isFinite(iv.from)) return Math.min(VB_W - PAD_R - 36, x1 + 44);
    return Math.max(PAD_L + 36, x2 - 44);
  };

  const appendIntervalStem = (grp: SVGElement, vx: number, barY: number, axisY: number): void => {
    grp.append(
      shape('line', {
        x1: fx(vx),
        y1: fx(barY + 6),
        x2: fx(vx),
        y2: fx(axisY),
        'stroke-width': '2',
        'stroke-dasharray': '4 3',
      }),
    );
  };

  const addIntervalClip = (
    ctx: SvgCtx,
    spec: IntervalDrawSpec,
    bounds: { readonly left: number; readonly right: number },
  ): string => {
    const clipId = `${ctx.uid}-ivc-${spec.clipSuffix}`;
    const curW = Math.max(2, bounds.right - bounds.left + 34) * spec.sweepP;
    const fromNegInf = spec.iv.from === -Infinity && Number.isFinite(spec.iv.to);
    const clipX = fromNegInf ? bounds.right + 17 - curW : bounds.left - 17;
    const clip = shape('clipPath', { id: clipId });
    clip.append(
      shape('rect', {
        x: fx(clipX),
        y: fx(spec.barY - 28),
        width: fx(curW),
        height: String(ctx.m.axisY - spec.barY + 42),
      }),
    );
    ctx.defs.append(clip);
    return clipId;
  };

  const appendIntervalRay = (
    ctx: SvgCtx,
    grp: SVGGElement,
    spec: IntervalDrawSpec,
    xs: { readonly x1: number; readonly x2: number; readonly stroke: string },
  ): void => {
    const { iv, barY } = spec;
    const extra: Record<string, string | number> =
      iv.from === -Infinity || iv.to === Infinity
        ? { 'marker-end': `url(#${ctx.uid}-arr-${iv.tone})` }
        : {};
    const ray =
      iv.from === -Infinity
        ? { x1: xs.x2, y1: barY, x2: xs.x1, y2: barY }
        : { x1: xs.x1, y1: barY, x2: xs.x2, y2: barY };
    grp.append(strokeSeg(ray, xs.stroke, spec.strokeWidth ?? '4.2', extra));
  };

  const drawIntervalBar = (ctx: SvgCtx, spec: IntervalDrawSpec): void => {
    const { parent, iv, barY } = spec;
    const axisY = ctx.m.axisY;
    const t = toneStyle(iv.tone);
    const x1 = ctx.clampX(iv.from);
    const x2 = ctx.clampX(iv.to);
    const left = Math.min(x1, x2);
    const right = Math.max(x1, x2);
    const clipId = addIntervalClip(ctx, spec, { left, right });

    const grp = shape('g', { 'clip-path': `url(#${clipId})`, stroke: t.stroke });
    grp.append(
      shape('rect', {
        x: fx(left),
        y: fx(barY),
        width: fx(Math.max(1, right - left)),
        height: fx(Math.max(2, axisY - barY)),
        fill: spec.bandFill ?? t.fill,
        stroke: 'none',
      }),
    );
    if (Number.isFinite(iv.from)) appendIntervalStem(grp, x1, barY, axisY);
    if (Number.isFinite(iv.to)) appendIntervalStem(grp, x2, barY, axisY);
    appendIntervalRay(ctx, grp, spec, { x1, x2, stroke: t.stroke });
    if (iv.label !== '') {
      grp.append(
        svgPill(intervalLabelX(iv, x1, x2), barY - 15, iv.label, {
          stroke: t.stroke,
          ink: t.ink,
          fontSize: 11,
          height: 19,
          padX: 7,
        }),
      );
    }
    parent.append(grp);

    const pulse = iv.isBoundary === true;
    for (const [val, isOpen] of [
      [iv.from, iv.fromOpen],
      [iv.to, iv.toOpen],
    ] as const) {
      if (Number.isFinite(val))
        drawIntervalEndpoint(parent, { x: ctx.clampX(val), y: barY, isOpen, pulse }, t.stroke);
    }
  };

  const buildIntervalRenderList = (ivState: NlIntervalState): NlIntervalItem[] => {
    const list: NlIntervalItem[] = ivState.intervals.map((iv) => ({ ...iv, isBoundary: false }));
    if (ivState.boundary === null) return list;
    const b = ivState.boundary;
    const isRight = b.side === 'right';
    list.push({
      id: 'boundary',
      from: isRight ? b.fixedFrom : b.currentAt,
      to: isRight ? b.currentAt : Infinity,
      fromOpen: isRight ? b.fixedFromOpen : b.currentOpen,
      toOpen: isRight ? b.currentOpen : true,
      label: `${b.label} = ${fmtNum(b.currentAt, 2)}`,
      tone: b.tone,
      isBoundary: true,
    });
    return list;
  };

  const appendIntervalOverlap = (
    ctx: SvgCtx,
    g: SVGGElement,
    list: readonly NlIntervalItem[],
    p: number,
  ): void => {
    if (list.length < 2) return;
    const ovFrom = Math.max(...list.map((iv) => iv.from));
    const ovTo = Math.min(...list.map((iv) => iv.to));
    const ox1 = Math.max(PAD_L - 12, ctx.mapX(ovFrom));
    const ox2 = Math.min(VB_W - PAD_R + 12, ctx.mapX(ovTo));
    if (ovTo <= ovFrom || ox2 <= ox1 + 2) return;
    g.append(
      shape('rect', {
        x: fx(ox1),
        y: fx(ctx.m.axisY - 24),
        width: fx((ox2 - ox1) * p),
        height: '24',
        rx: '6',
        fill: 'color-mix(in srgb, var(--th-glass-right) 16%, transparent)',
      }),
    );
  };

  const renderIntervalLayer = (ctx: SvgCtx, ivState: NlIntervalState): void => {
    const g = shape('g', { class: 'lg-nl-interval-layer' });
    const p = easeOut(ivState.progress);
    const list = buildIntervalRenderList(ivState);
    appendIntervalOverlap(ctx, g, list, p);
    list.forEach((iv, idx) => {
      drawIntervalBar(ctx, {
        parent: g,
        iv,
        barY: ctx.m.axisY - 26 - idx * 28,
        sweepP: iv.isBoundary === true ? 1 : p,
        clipSuffix: `iv-${idx}`,
      });
    });
    const ints =
      ivState.boundary !== null ? ctx.boundaryInts(ivState.boundary) : (ivState.integers ?? []);
    for (const n of ints) {
      const ix = ctx.mapX(n);
      if (ix < PAD_L - 4 || ix > VB_W - PAD_R + 4) continue;
      g.append(
        shape('circle', {
          cx: fx(ix),
          cy: fx(ctx.m.axisY),
          r: '9',
          fill: 'color-mix(in srgb, var(--th-glass-right) 22%, transparent)',
        }),
        ringDot(ix, ctx.m.axisY, 4.6, { fill: 'var(--th-glass-right)', sw: '1.6' }),
      );
    }
    ctx.svg.append(g);
  };

  const drawSlideTarget = (ctx: SvgCtx, g: SVGGElement, tg: NlSlideTarget, idx: number): void => {
    const sl = ctx.state.slide;
    if (sl === null) return;
    const y = ctx.m.axisY;
    const px = ctx.mapX(sl.x);
    const ax = ctx.mapX(tg.at);
    const t = toneStyle(tg.tone);
    const barY = y - 28 - idx * 34;

    appendDashedDrop(g, { x: ax, y1: barY + 5.5, y2: y - 5 }, t.strong);
    appendDashedDrop(g, { x: px, y1: barY + 5.5, y2: y - 6 }, t.strong);
    if (Math.abs(px - ax) >= 3) {
      appendRulerSegment(g, { x1: ax, x2: px, barY, cap: 5.5 }, t);
    } else {
      g.append(shape('circle', { cx: fx(ax), cy: fx(barY), r: '4', fill: t.stroke }));
    }

    const signStr =
      tg.at === 0 ? '|x|' : tg.at > 0 ? `|x-${fmtNum(tg.at)}|` : `|x+${fmtNum(-tg.at)}|`;
    const lbl = `${signStr}=${fmtNum(Math.abs(sl.x - tg.at), 2)}`;
    g.append(
      svgPill(clampAxisX((px + ax) / 2, 36), barY - 14, lbl, {
        stroke: t.stroke,
        ink: t.ink,
        fontSize: 10.5,
        height: 19,
        padX: 6,
      }),
      shape('circle', {
        cx: fx(ax),
        cy: fx(y),
        r: '5.5',
        fill: t.stroke,
        stroke: 'var(--th-sheet-a)',
        'stroke-width': '2',
      }),
    );
  };

  const renderSlideLayer = (ctx: SvgCtx, sl: NlSlideState): void => {
    const g = shape('g', { class: 'lg-nl-slide-layer' });
    const y = ctx.m.axisY;
    const px = ctx.mapX(sl.x);
    const minInfo = slideMinInfo(sl.targets);
    const curSum = sl.targets.reduce((acc, tg) => acc + Math.abs(sl.x - tg.at), 0);
    const atMin = Math.abs(curSum - minInfo.minSum) < 0.06;

    if (minInfo.isFlat) {
      g.append(
        shape('line', {
          x1: fx(ctx.mapX(minInfo.low)),
          y1: fx(y),
          x2: fx(ctx.mapX(minInfo.high)),
          y2: fx(y),
          stroke: 'color-mix(in srgb, var(--th-glass-right) 44%, transparent)',
          'stroke-width': '10',
          'stroke-linecap': 'round',
        }),
      );
    }
    sl.targets.forEach((tg, idx) => drawSlideTarget(ctx, g, tg, idx));

    const pColor = atMin ? 'var(--th-glass-right)' : 'var(--th-accent)';
    g.append(
      shape('circle', {
        cx: fx(px),
        cy: fx(y),
        r: '13',
        fill: atMin
          ? 'color-mix(in srgb, var(--th-glass-right) 22%, transparent)'
          : 'color-mix(in srgb, var(--th-accent) 20%, transparent)',
      }),
      shape('circle', {
        cx: fx(px),
        cy: fx(y),
        r: '7',
        fill: pColor,
        stroke: 'var(--th-sheet-a)',
        'stroke-width': '2.2',
      }),
      svgPill(clampAxisX(px, 28), y + 46, `P(${fmtNum(sl.x, 2)})`, {
        stroke: pColor,
        ink: 'var(--th-light)',
        fill: pColor,
        fontSize: 11.5,
        height: 21,
        padX: 8,
      }),
    );
    ctx.svg.append(g);
  };

  interface IntDotStyle {
    readonly y: number;
    readonly dotR: number;
    readonly dotSw: string;
    readonly haloR?: number;
    readonly haloFill?: string;
    readonly haloStroke?: string;
  }

  const drawIntDotMarkers = (
    ctx: SvgCtx,
    g: SVGGElement,
    ints: readonly number[],
    st: IntDotStyle,
  ): void => {
    for (const n of ints) {
      const ix = ctx.mapX(n);
      if (ix < PAD_L - 4 || ix > VB_W - PAD_R + 4) continue;
      if (st.haloR !== undefined && st.haloFill !== undefined) {
        g.append(
          shape('circle', {
            cx: fx(ix),
            cy: fx(st.y),
            r: String(st.haloR),
            fill: st.haloFill,
            ...(st.haloStroke !== undefined
              ? { stroke: st.haloStroke, 'stroke-width': '1.4' }
              : {}),
          }),
        );
      }
      g.append(ringDot(ix, st.y, st.dotR, { fill: 'var(--th-glass-right)', sw: st.dotSw }));
    }
  };

  const drawSegmentIntCoverage = (
    ctx: SvgCtx,
    g: SVGGElement,
    mo: NlMotionState,
    seg: {
      readonly a: number;
      readonly b: number;
      readonly xa: number;
      readonly xb: number;
      readonly segY: number;
      readonly compact: boolean;
    },
  ): void => {
    if (mo.countIntegers !== true) return;
    const ints = coveredIntegers(seg.a, seg.b);
    drawIntDotMarkers(
      ctx,
      g,
      ints,
      seg.compact
        ? { y: seg.segY, dotR: 3.2, dotSw: '1.2' }
        : {
            y: ctx.m.axisY,
            dotR: 5,
            dotSw: '1.8',
            haloR: 11,
            haloFill: 'color-mix(in srgb, var(--th-glass-right) 24%, transparent)',
            haloStroke: 'color-mix(in srgb, var(--th-glass-right) 54%, transparent)',
          },
    );
    if (mo.hideCount === true) return;
    const cTone = segmentEndpointsOnInt(seg.a, seg.b) ? TONES.good : TONES.amber;
    const pad = seg.compact ? 24 : 28;
    const dy = seg.compact ? 13 : 40;
    const opts: PillOpts = seg.compact
      ? { stroke: cTone.stroke, ink: cTone.ink, fontSize: 9.5, height: 16, padX: 5 }
      : {
          stroke: cTone.stroke,
          ink: 'var(--th-light)',
          fill: cTone.stroke,
          fontSize: 11,
          height: 21,
          padX: 9,
        };
    g.append(
      svgPill(clampAxisX((seg.xa + seg.xb) / 2, pad), seg.segY - dy, `${ints.length} 个`, opts),
    );
  };

  const drawFreezeOneSegment = (
    ctx: SvgCtx,
    g: SVGGElement,
    sg: NlSegment,
    lane: {
      readonly t: number;
      readonly lineY: number;
      readonly sIdx: number;
      readonly multi: boolean;
    },
  ): void => {
    const mo = ctx.state.motion;
    if (mo === null) return;
    const kin = evalSegmentKinematics(sg, lane.t, mo);
    const xa = ctx.clampX(kin.a);
    const xb = ctx.clampX(kin.b);
    const segY = lane.multi ? lane.lineY - lane.sIdx * 12 : lane.lineY;
    const st = toneStyle(sg.tone);
    const midColor = lane.sIdx === 0 ? TONES.amber : TONES.purple;
    g.append(
      strokeSeg({ x1: xa, y1: segY, x2: xb, y2: segY }, st.stroke, '5', { opacity: '0.88' }),
      ringDot(xa, segY, 3.8, { fill: st.stroke, sw: '1.4' }),
      ringDot(xb, segY, 3.8, { fill: st.stroke, sw: '1.4' }),
    );
    drawSegmentIntCoverage(ctx, g, mo, { a: kin.a, b: kin.b, xa, xb, segY, compact: true });
    if (sg.midpointLabel === '') return;
    const xm = (xa + xb) / 2;
    g.append(
      strokeSeg({ x1: xm, y1: segY + 5, x2: xm, y2: ctx.m.axisY - 8 }, midColor.strong, '1.1', {
        'stroke-dasharray': '3 3',
      }),
      shape('polygon', {
        points: diamondPoints(xm, segY, 5),
        fill: midColor.stroke,
        stroke: 'var(--th-sheet-a)',
        'stroke-width': '1.4',
      }),
    );
    const mLbl = shape('text', {
      x: fx(xm),
      y: String(lane.sIdx === 0 ? lane.lineY + 11 : segY - 8),
      fill: midColor.ink,
      'font-size': '9.5',
      'font-weight': '800',
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
    });
    mLbl.textContent = sg.midpointLabel;
    g.append(mLbl);
  };

  const drawFreezeSegments = (
    ctx: SvgCtx,
    g: SVGGElement,
    mo: NlMotionState,
    lane: { readonly t: number; readonly lineY: number },
  ): void => {
    const multi = mo.segments.length >= 2;
    mo.segments.forEach((sg, sIdx) => drawFreezeOneSegment(ctx, g, sg, { ...lane, sIdx, multi }));
  };

  const drawFreezeDist = (
    ctx: SvgCtx,
    g: SVGGElement,
    mo: NlMotionState,
    lane: {
      readonly t: number;
      readonly lineY: number;
      readonly badgeRight: number;
      readonly tone: TonePalette;
    },
  ): void => {
    const span = liveDistSpan(mo, lane.t);
    if (span === null) return;
    const bx1 = ctx.clampX(Math.min(span.p1, span.p2));
    const bx2 = ctx.clampX(Math.max(span.p1, span.p2));
    const topSegY =
      mo.segments.length >= 2 ? lane.lineY - (mo.segments.length - 1) * 12 : lane.lineY;
    const nearBadge = (bx1 + bx2) / 2 - 38 < lane.badgeRight;
    g.append(
      svgBrace(bx1, bx2, nearBadge ? lane.lineY + 8 : topSegY - 17, {
        dir: nearBadge ? 'down' : 'up',
        tip: 4,
        stroke: lane.tone.stroke,
        ink: lane.tone.ink,
        label: `${span.ld.label || 'd'}=${fmtNum(span.dist, 2)}`,
        labelOffset: nearBadge ? 10 : -11,
        fontSize: 10,
      }),
    );
  };

  const drawFreezeWallTicks = (
    ctx: SvgCtx,
    g: SVGGElement,
    mo: NlMotionState,
    lineY: number,
  ): void => {
    const stroke = 'color-mix(in srgb, var(--th-alert) 72%, var(--th-ink-strong))';
    for (const b of collectMotionBounds(mo)) {
      for (const edge of b) {
        const wx = ctx.mapX(edge);
        if (wx < PAD_L - 8 || wx > VB_W - PAD_R + 8) continue;
        g.append(strokeSeg({ x1: wx, y1: lineY - 9, x2: wx, y2: lineY + 7 }, stroke, '2.4'));
      }
    }
  };

  const drawFreezeCaptured = (
    ctx: SvgCtx,
    g: SVGGElement,
    mo: NlMotionState,
    lane: { readonly f: NlFreeze; readonly laneTop: number; readonly lineY: number },
  ): void => {
    const { f, laneTop, lineY } = lane;
    const t = toneStyle(f.tone);
    const badgeText = f.label && f.label !== f.tag ? `${f.tag} · ${f.label}` : f.tag;
    const bw = estTextWidth(badgeText, 6.8, 11.2) + 16;
    g.append(
      svgPill(PAD_L - 8 + bw / 2, laneTop + 13, badgeText, {
        stroke: t.stroke,
        ink: t.ink,
        fontSize: 10.5,
        height: 19,
        padX: 7,
      }),
      strokeSeg(
        { x1: PAD_L - 8, y1: lineY, x2: VB_W - PAD_R + 10, y2: lineY },
        'color-mix(in srgb, var(--th-staff) 26%, transparent)',
        '1.4',
      ),
    );
    drawFreezeWallTicks(ctx, g, mo, lineY);
    for (const mv of mo.movers) {
      const x = ctx.clampX(evalMoverKinematics(mv, f.t, mo).pos);
      const mt = toneStyle(mv.tone);
      g.append(
        strokeSeg({ x1: x, y1: lineY + 6, x2: x, y2: ctx.m.axisY - 8 }, mt.strong, '1.1', {
          'stroke-dasharray': '3 3',
        }),
        ringDot(x, lineY, 5, { fill: mt.stroke, sw: '1.6' }),
      );
    }
    drawFreezeSegments(ctx, g, mo, { t: f.t, lineY });
    drawFreezeDist(ctx, g, mo, { t: f.t, lineY, badgeRight: PAD_L - 8 + bw, tone: t });
  };

  const drawFreezeLane = (ctx: SvgCtx, g: SVGGElement, mo: NlMotionState, idx: number): void => {
    const f = mo.freezes[idx];
    const rowH = ctx.m.freezeRowH ?? 56;
    const laneTop = (ctx.m.freezeStartY ?? 10) + idx * (rowH + 8);
    const t = toneStyle(f.tone);
    g.append(
      shape('rect', {
        x: String(PAD_L - 16),
        y: String(laneTop),
        width: String(VB_W - PAD_L - PAD_R + 36),
        height: String(rowH),
        rx: '11',
        fill: f.captured ? t.fill : 'color-mix(in srgb, var(--th-paper-back) 24%, transparent)',
        stroke: f.captured ? t.strong : 'color-mix(in srgb, var(--th-edge) 35%, transparent)',
        'stroke-width': '1.2',
        'stroke-dasharray': f.captured ? 'none' : '4 4',
      }),
    );
    if (!f.captured) {
      const waitTxt = shape('text', {
        x: String(PAD_L - 2),
        y: String(laneTop + rowH / 2),
        fill: 'var(--th-ink-soft)',
        'font-size': '11.5',
        'font-weight': '700',
        'dominant-baseline': 'central',
      });
      waitTxt.textContent = `待定格 · ${f.label}`;
      g.append(waitTxt);
      return;
    }
    drawFreezeCaptured(ctx, g, mo, { f, laneTop, lineY: laneTop + rowH - 16 });
  };

  const renderMotionFreezeLanes = (ctx: SvgCtx, mo: NlMotionState): void => {
    const g = shape('g', { class: 'lg-nl-freeze-layer' });
    mo.freezes.forEach((_f, idx) => drawFreezeLane(ctx, g, mo, idx));
    ctx.svg.append(g);
  };

  const renderMotionSpeedZones = (ctx: SvgCtx, mo: NlMotionState): void => {
    const g = shape('g', { class: 'lg-nl-speed-zones-layer' });
    const bandTop = (ctx.m.fSpace ?? 0) + 8;
    const bandH = Math.max(24, ctx.m.axisY + 34 - bandTop);
    for (const z of mo.speedZones ?? []) {
      const x1 = ctx.clampX(z.from);
      const x2 = ctx.clampX(z.to);
      const w = x2 - x1;
      if (w < 2) continue;
      const t = toneStyle(z.tone);
      g.append(
        shape('rect', {
          x: fx(x1),
          y: fx(bandTop),
          width: fx(w),
          height: fx(bandH),
          rx: '9',
          fill: t.fill,
          stroke: t.strong,
          'stroke-width': '1.3',
          'stroke-dasharray': '4 3',
        }),
      );
      const lbl = z.label || (Math.abs(z.factor - 1) < 1e-4 ? '1×' : `${fmtNum(z.factor)}×`);
      g.append(
        svgPill(clampAxisX((x1 + x2) / 2, 28), bandTop + 12, lbl, {
          stroke: t.stroke,
          ink: t.ink,
          fill: 'var(--th-sheet-a)',
          fontSize: w < 96 ? 9.5 : 10.5,
          height: 18,
          padX: 6,
        }),
      );
    }
    ctx.svg.append(g);
  };

  const isWallHit = (mo: NlMotionState, edge: number, side: 0 | 1): boolean => {
    const tol = 0.12;
    const hitMover = mo.movers.some((mv) => {
      const b = mv.bounds ?? mo.bounds ?? null;
      return (
        b !== null &&
        Math.abs(b[side] - edge) <= 1e-6 &&
        Math.abs(evalMoverKinematics(mv, mo.t, mo).pos - edge) <= tol
      );
    });
    if (hitMover) return true;
    return mo.segments.some((sg) => {
      const b = sg.bounds ?? mo.bounds ?? null;
      if (b === null || Math.abs(b[side] - edge) > 1e-6) return false;
      const kin = evalSegmentKinematics(sg, mo.t, mo);
      const endPos = side === 0 ? Math.min(kin.a, kin.b) : Math.max(kin.a, kin.b);
      return Math.abs(endPos - edge) <= tol;
    });
  };

  const drawWallBar = (
    g: SVGGElement,
    wall: { readonly wx: number; readonly y: number; readonly side: 0 | 1; readonly hit: boolean },
  ): void => {
    const yTop = wall.y - 34;
    const yBot = wall.y + 16;
    const dirOut = wall.side === 0 ? -1 : 1;
    const wallStroke = wall.hit
      ? 'var(--th-alert)'
      : 'color-mix(in srgb, var(--th-alert) 78%, var(--th-ink-strong))';
    const hatchStroke = 'color-mix(in srgb, var(--th-alert) 58%, var(--th-staff))';
    g.append(
      shape('rect', {
        x: fx(wall.side === 0 ? wall.wx : wall.wx - 4),
        y: fx(yTop + 2),
        width: '4',
        height: fx(yBot - yTop - 4),
        rx: '2',
        fill: wall.hit
          ? 'color-mix(in srgb, var(--th-alert) 38%, transparent)'
          : 'color-mix(in srgb, var(--th-alert) 18%, transparent)',
      }),
    );
    for (let hy = yTop + 4; hy <= yBot - 4; hy += 9) {
      g.append(
        strokeSeg(
          { x1: wall.wx, y1: hy, x2: wall.wx + dirOut * 6, y2: hy + 4.5 },
          hatchStroke,
          '1.4',
        ),
      );
    }
    g.append(strokeSeg({ x1: wall.wx, y1: yTop, x2: wall.wx, y2: yBot }, wallStroke, '3.6'));
    if (wall.hit) {
      g.append(
        shape('circle', {
          cx: fx(wall.wx),
          cy: fx(wall.y),
          r: '12',
          fill: 'color-mix(in srgb, var(--th-alert) 26%, transparent)',
          stroke: 'var(--th-alert)',
          'stroke-width': '2',
        }),
      );
    }
  };

  const drawMotionWalls = (ctx: SvgCtx, g: SVGGElement, mo: NlMotionState): void => {
    const boundsList = collectMotionBounds(mo);
    if (boundsList.length === 0) return;
    const y = ctx.m.axisY;
    for (const b of boundsList) {
      const edges: ReadonlyArray<readonly [0 | 1, number]> = [
        [0, b[0]],
        [1, b[1]],
      ];
      for (const [side, edge] of edges) {
        const wx = ctx.mapX(edge);
        if (wx < PAD_L - 12 || wx > VB_W - PAD_R + 12) continue;
        drawWallBar(g, { wx, y, side, hit: isWallHit(mo, edge, side) });
      }
    }
  };

  interface MidpointPill {
    x: number;
    readonly label: string;
    readonly color: TonePalette;
  }

  const drawSegmentMidpoint = (
    g: SVGGElement,
    pos: { readonly xm: number; readonly segY: number; readonly axisY: number },
    midColor: TonePalette,
  ): void => {
    if (pos.segY !== pos.axisY) {
      g.append(
        strokeSeg(
          { x1: pos.xm, y1: pos.segY + 6, x2: pos.xm, y2: pos.axisY },
          midColor.stroke,
          '1.6',
          { 'stroke-dasharray': '3 2.5' },
        ),
        ringDot(pos.xm, pos.axisY, 3.6, { fill: midColor.stroke, sw: '1.4' }),
      );
    }
    g.append(
      shape('circle', { cx: fx(pos.xm), cy: fx(pos.segY), r: '10', fill: midColor.fill }),
      shape('polygon', {
        points: diamondPoints(pos.xm, pos.segY, 6.5),
        fill: midColor.stroke,
        stroke: 'var(--th-sheet-a)',
        'stroke-width': '1.8',
      }),
    );
  };

  const drawLiveSegment = (
    ctx: SvgCtx,
    g: SVGGElement,
    sg: NlSegment,
    sIdx: number,
  ): MidpointPill | null => {
    const mo = ctx.state.motion;
    if (mo === null) return null;
    const y = ctx.m.axisY;
    const kin = evalSegmentKinematics(sg, mo.t, mo);
    const { a, b } = kin;
    const xa = ctx.clampX(a);
    const xb = ctx.clampX(b);
    const segY = mo.segments.length >= 2 ? y - 10 - sIdx * 28 : y;
    const st = toneStyle(sg.tone);
    const midColor = sIdx === 0 ? TONES.amber : TONES.purple;

    if (segY !== y) {
      appendDashedDrop(g, { x: xa, y1: segY + 5, y2: y }, st.strong);
      appendDashedDrop(g, { x: xb, y1: segY + 5, y2: y }, st.strong);
    }
    const bar = { x1: xa, y1: segY, x2: xb, y2: segY };
    g.append(
      strokeSeg(bar, st.stroke, '12', { opacity: '0.16' }),
      strokeSeg(bar, st.stroke, '6'),
      ringDot(xa, segY, 5.5, { fill: st.stroke }),
      ringDot(xb, segY, 5.5, { fill: st.stroke }),
    );
    drawSegmentIntCoverage(ctx, g, mo, { a, b, xa, xb, segY, compact: false });
    const spread = Math.abs(xb - xa) < 58 ? (58 - Math.abs(xb - xa)) / 2 : 0;
    const sign = xa <= xb ? -spread : spread;
    const endOpts: PillOpts = { stroke: st.stroke, ink: st.ink, fontSize: 10, height: 18, padX: 5 };
    g.append(
      svgPill(clampAxisX(xa + sign, 16), segY - 16, `${sg.label}(${fmtNum(a, 1)})`, endOpts),
      svgPill(clampAxisX(xb - sign, 16), segY - 16, `${sg.labelB}(${fmtNum(b, 1)})`, endOpts),
    );
    if (sg.midpointLabel === '') return null;
    const xm = (xa + xb) / 2;
    drawSegmentMidpoint(g, { xm, segY, axisY: y }, midColor);
    return { x: xm, label: `${sg.midpointLabel}(${fmtNum(kin.mid, 1)})`, color: midColor };
  };

  const drawLiveMovers = (ctx: SvgCtx, g: SVGGElement, mo: NlMotionState): void => {
    const y = ctx.m.axisY;
    mo.movers.forEach((mv, idx) => {
      const kin = evalMoverKinematics(mv, mo.t, mo);
      const x = ctx.clampX(kin.pos);
      const mt = toneStyle(mv.tone);
      const arrow = (Math.abs(kin.vel) > 1e-9 ? kin.vel : mv.speed) >= 0 ? '→' : '←';
      const factorTag = Math.abs(kin.factor - 1) > 1e-4 ? ` ×${fmtNum(kin.factor)}` : '';
      const tag = `${mv.label}${arrow} ${fmtNum(kin.pos, 1)}${factorTag}`;
      g.append(
        shape('circle', { cx: fx(x), cy: fx(y), r: '11', fill: mt.fill }),
        ringDot(x, y, 6.5, { fill: mt.stroke }),
        svgPill(clampAxisX(x, 30), y - 22 - (idx % 2) * 20, tag, {
          stroke: mt.stroke,
          ink: 'var(--th-light)',
          fill: mt.stroke,
          fontSize: 10.5,
          height: 19,
          padX: 6,
        }),
      );
    });
    const span = liveDistSpan(mo, mo.t);
    if (span === null) return;
    const hasCount = mo.countIntegers === true && mo.hideCount !== true && mo.segments.length > 0;
    const braceY = mo.segments.length >= 2 ? y - 82 : hasCount ? y - 70 : y - 62;
    g.append(
      svgBrace(
        ctx.clampX(Math.min(span.p1, span.p2)),
        ctx.clampX(Math.max(span.p1, span.p2)),
        braceY,
        {
          dir: 'up',
          tip: 7,
          stroke: 'var(--th-accent)',
          ink: 'var(--th-accent-ink)',
          label: `${span.ld.label || '距离'} = ${fmtNum(span.dist, 2)}`,
          labelOffset: -12,
          fontSize: 11,
        },
      ),
    );
  };

  const renderMotionLiveLayer = (ctx: SvgCtx, mo: NlMotionState): void => {
    const g = shape('g', { class: 'lg-nl-motion-layer' });
    drawMotionWalls(ctx, g, mo);
    const midpointPills: MidpointPill[] = [];
    mo.segments.forEach((sg, idx) => {
      const mp = drawLiveSegment(ctx, g, sg, idx);
      if (mp !== null) midpointPills.push(mp);
    });
    if (midpointPills.length === 2) {
      midpointPills.sort((p1, p2) => p1.x - p2.x);
      const gap = midpointPills[1].x - midpointPills[0].x;
      if (gap < 76) {
        const push = (76 - gap) / 2;
        midpointPills[0].x = Math.max(PAD_L + 24, midpointPills[0].x - push);
        midpointPills[1].x = Math.min(VB_W - PAD_R - 24, midpointPills[1].x + push);
      }
    }
    for (const mp of midpointPills) {
      g.append(
        svgPill(mp.x, ctx.m.axisY + 46, mp.label, {
          stroke: mp.color.stroke,
          ink: 'var(--th-light)',
          fill: mp.color.stroke,
          fontSize: 10.5,
          height: 19,
          padX: 7,
        }),
      );
    }
    drawLiveMovers(ctx, g, mo);
    ctx.svg.append(g);
  };

  interface FoldGeom {
    readonly cx: number;
    readonly y: number;
    readonly xRightEdge: number;
    readonly phase: FoldPhase;
    readonly raw: number;
    readonly rxScale: number;
    readonly maxArcH: number;
  }

  const drawFoldPartners = (
    g: SVGGElement,
    pair: NlFoldPair,
    pos: {
      readonly xl: number;
      readonly xr: number;
      readonly y: number;
      readonly idx: number;
      readonly hideRight: boolean;
    },
  ): void => {
    const t = toneStyle(pair.tone);
    const lblY = pos.idx % 2 === 0 ? pos.y - 22 : pos.y - 44;
    const partners: Array<readonly [number, string]> = pos.hideRight
      ? [[pos.xl, pair.leftLabel]]
      : [
          [pos.xl, pair.leftLabel],
          [pos.xr, pair.rightLabel],
        ];
    for (const [vx, lbl] of partners) {
      if (pos.idx % 2 === 1)
        g.append(strokeSeg({ x1: vx, y1: lblY + 10, x2: vx, y2: pos.y - 6 }, t.strong, '1.3'));
      g.append(
        ringDot(vx, pos.y, 5.5, { fill: t.stroke }),
        svgPill(vx, lblY, lbl, {
          stroke: t.stroke,
          ink: t.ink,
          fontSize: 10.5,
          height: 19,
          padX: 6,
        }),
      );
    }
  };

  const drawFoldArcs = (
    g: SVGGElement,
    arc: {
      readonly cx: number;
      readonly y: number;
      readonly xl: number;
      readonly xr: number;
      readonly rx: number;
      readonly ry: number;
      readonly swingP: number;
    },
    t: TonePalette,
  ): void => {
    g.append(
      shape('path', {
        d: `M ${fx(arc.xr)} ${fx(arc.y)} A ${fx(arc.rx)} ${fx(arc.ry)} 0 0 0 ${fx(arc.xl)} ${fx(arc.y)}`,
        fill: 'none',
        stroke: t.strong,
        'stroke-width': '2',
        'stroke-dasharray': '5 4',
      }),
    );
    if (arc.swingP <= 0.01) return;
    const pts: string[] = [];
    for (let s = 0; s <= 28; s += 1) {
      const a = (s / 28) * arc.swingP * Math.PI;
      pts.push(`${fx(arc.cx + arc.rx * Math.cos(a))},${fx(arc.y - arc.ry * Math.sin(a))}`);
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
  };

  const appendFoldCoincidePill = (
    g: SVGGElement,
    pos: { readonly cx: number; readonly y: number; readonly ry: number },
    pair: NlFoldPair,
    usedApexYs: number[],
  ): void => {
    const t = toneStyle(pair.tone);
    let apexY = Math.max(40, pos.y - pos.ry);
    while (usedApexYs.some((uy) => Math.abs(uy - apexY) < 22) && apexY < pos.y - 34) apexY += 22;
    usedApexYs.push(apexY);
    g.append(
      svgPill(pos.cx, apexY, `${pair.leftLabel} ↔ ${pair.rightLabel} 重合`, {
        stroke: t.stroke,
        ink: t.ink,
        fontSize: 10,
        height: 18,
        padX: 7,
      }),
    );
  };

  const drawFoldPair = (
    ctx: SvgCtx,
    g: SVGGElement,
    pair: NlFoldPair,
    geom: FoldGeom & {
      readonly idx: number;
      readonly usedApexYs: number[];
      readonly center: number;
    },
  ): void => {
    const { cx, y, phase, raw, rxScale, maxArcH, idx, usedApexYs, center } = geom;
    const xl = ctx.mapX(pair.left);
    const xr = ctx.mapX(pair.right);
    const rx = Math.max(8, (xr - xl) / 2);
    const ry = Math.max(26, Math.min(maxArcH, rx * rxScale));
    const t = toneStyle(pair.tone);
    drawFoldArcs(g, { cx, y, xl, xr, rx, ry, swingP: pair.settled ? 1 : phase.foldU }, t);
    drawFoldPartners(g, pair, {
      xl,
      xr,
      y,
      idx,
      hideRight: phase.flapActive && !pair.settled && phase.theta > 0.15,
    });
    if (pair.settled || raw >= 0.86) appendFoldCoincidePill(g, { cx, y, ry }, pair, usedApexYs);
    if (!pair.settled && phase.foldU <= 0.65) return;
    const bOpts: BraceOpts = {
      dir: 'down',
      tip: 5.5,
      stroke: t.stroke,
      ink: t.ink,
      label: `d = ${fmtNum(Math.abs(pair.right - center), 2)}`,
      labelOffset: 13,
      fontSize: 10,
    };
    const braceY = y + 44 + idx * 34;
    g.append(svgBrace(xl, cx, braceY, bOpts), svgBrace(cx, xr, braceY, bOpts));
  };

  type FlapProj = (x: number, baseY: number) => { readonly x: number; readonly y: number };

  const drawFoldFlapTicks = (ctx: SvgCtx, g: SVGGElement, geom: FoldGeom, proj: FlapProj): void => {
    const labelAlpha = clamp01((Math.abs(Math.cos(geom.phase.theta)) - 0.16) / 0.3);
    let lastProjX = -999;
    for (const tk of ctx.ticks()) {
      const tx = ctx.mapX(tk.at);
      if (tx <= geom.cx + 1 || tx > VB_W - PAD_R + 8) continue;
      const tickH = tk.major ? 6.5 : 4;
      const ptTop = proj(tx, geom.y - tickH);
      const ptBot = proj(tx, geom.y + tickH);
      g.append(
        shape('line', {
          x1: fx(ptTop.x),
          y1: fx(ptTop.y),
          x2: fx(ptBot.x),
          y2: fx(ptBot.y),
          stroke: 'var(--th-staff)',
          'stroke-width': tk.major ? '2' : '1.3',
          'stroke-linecap': 'round',
        }),
      );
      if (labelAlpha > 0.08 && Math.abs(ptBot.x - lastProjX) >= 20) {
        lastProjX = ptBot.x;
        const ptLbl = proj(tx, geom.y + 22);
        const lbl = shape('text', {
          class: 'lg-nl-tick-lbl',
          x: fx(ptLbl.x),
          y: fx(ptLbl.y),
          opacity: (labelAlpha * 0.9).toFixed(2),
        });
        lbl.textContent = tk.label;
        g.append(lbl);
      }
    }
  };

  const drawFoldFlapPoints = (
    ctx: SvgCtx,
    g: SVGGElement,
    fl: NlFoldState,
    proj: FlapProj,
  ): void => {
    const y = ctx.m.axisY;
    for (const pair of fl.pairs) {
      if (pair.settled) continue;
      const xr = ctx.mapX(pair.right);
      const t = toneStyle(pair.tone);
      const pt = proj(xr, y);
      const pillPt = proj(xr, y - 20);
      g.append(
        shape('circle', { cx: fx(pt.x), cy: fx(pt.y), r: '11', fill: t.fill }),
        ringDot(pt.x, pt.y, 6.2, { fill: t.stroke }),
        svgPill(clampAxisX(pillPt.x, 16), Math.max(22, pillPt.y), pair.rightLabel, {
          stroke: t.stroke,
          ink: 'var(--th-light)',
          fill: t.stroke,
          fontSize: 10.5,
          height: 19,
          padX: 6,
        }),
      );
    }
  };

  const drawFoldFlap = (ctx: SvgCtx, g: SVGGElement, fl: NlFoldState, geom: FoldGeom): void => {
    const { cx, y, xRightEdge, phase } = geom;
    const cosT = Math.cos(phase.theta);
    const sinT = Math.sin(phase.theta);
    const proj: FlapProj = (x, baseY) => ({
      x: cx + (x - cx) * cosT,
      y: Math.max(24, Math.min(ctx.m.vbH - 16, baseY - (x - cx) * sinT * 0.18)),
    });
    const pTR = proj(xRightEdge, y - 26);
    const pBR = proj(xRightEdge, y + 34);
    const shadowX = cx + (xRightEdge - cx) * cosT;
    const pastHalf = phase.theta > Math.PI / 2;
    const aEnd = proj(xRightEdge, y);
    g.append(
      shape('polygon', {
        points: `${fx(cx)},${fx(y - 22)} ${fx(shadowX)},${fx(y - 22)} ${fx(shadowX)},${fx(y + 40)} ${fx(cx)},${fx(y + 40)}`,
        fill: 'var(--th-shade)',
        opacity: (0.08 + 0.14 * sinT).toFixed(2),
      }),
      shape('polygon', {
        points: `${fx(cx)},${fx(y - 26)} ${fx(pTR.x)},${fx(pTR.y)} ${fx(pBR.x)},${fx(pBR.y)} ${fx(cx)},${fx(y + 34)}`,
        fill: pastHalf
          ? 'color-mix(in srgb, var(--th-alert) 15%, var(--th-sheet-a))'
          : 'color-mix(in srgb, var(--th-accent) 11%, var(--th-sheet-a))',
        stroke: pastHalf
          ? 'color-mix(in srgb, var(--th-alert) 68%, transparent)'
          : 'color-mix(in srgb, var(--th-accent) 55%, transparent)',
        'stroke-width': '1.8',
        'stroke-linejoin': 'round',
        opacity: '0.88',
      }),
      strokeSeg({ x1: cx, y1: y, x2: aEnd.x, y2: aEnd.y }, 'var(--th-staff)', '2.4', {
        'marker-end': `url(#${ctx.uid}-arr-axis)`,
      }),
    );
    drawFoldFlapTicks(ctx, g, geom, proj);
    drawFoldFlapPoints(ctx, g, fl, proj);
  };

  const drawFoldCoincidence = (
    ctx: SvgCtx,
    g: SVGGElement,
    fl: NlFoldState,
    alpha: number,
  ): void => {
    if (alpha <= 0.02) return;
    const y = ctx.m.axisY;
    fl.pairs
      .filter((pair) => !pair.settled)
      .forEach((pair, aIdx) => {
        const xl = ctx.mapX(pair.left);
        const t = toneStyle(pair.tone);
        const ringG = shape('g', { opacity: alpha.toFixed(2) });
        ringG.append(
          shape('circle', {
            cx: fx(xl),
            cy: fx(y),
            r: '18',
            fill: 'color-mix(in srgb, var(--th-glass-right) 18%, transparent)',
            stroke: 'var(--th-glass-right)',
            'stroke-width': '2.4',
          }),
          shape('circle', {
            cx: fx(xl),
            cy: fx(y),
            r: '11',
            fill: 'none',
            stroke: t.stroke,
            'stroke-width': '2.2',
          }),
          svgPill(
            clampAxisX(xl, 56),
            Math.max(28, y - 46 - aIdx * 25),
            `重合！${pair.rightLabel} 落在 ${pair.leftLabel}`,
            {
              stroke: 'var(--th-glass-right)',
              ink: 'var(--th-light)',
              fill: 'var(--th-glass-right)',
              fontSize: 11,
              height: 21,
              padX: 8,
            },
          ),
        );
        g.append(ringG);
      });
  };

  const drawFoldCrease = (g: SVGGElement, fl: NlFoldState, geom: FoldGeom): void => {
    const { cx, y, xRightEdge, phase, raw } = geom;
    const creaseP = fl.creaseSettled ? 1 : easeOut(clamp01(raw / 0.18));
    if (phase.flapActive) {
      g.append(
        shape('rect', {
          x: fx(cx + 1),
          y: fx(y - 32),
          width: fx(Math.max(2, xRightEdge - cx + 4)),
          height: '66',
          fill: 'var(--th-sheet-a)',
          opacity: Math.min(0.76, Math.sin(phase.theta / 2) * 0.76).toFixed(2),
        }),
        strokeSeg({ x1: cx, y1: 28, x2: cx, y2: y + 36 }, 'var(--th-alert)', '9', {
          opacity: (0.14 + 0.16 * Math.sin(phase.theta)).toFixed(2),
        }),
      );
    }
    g.append(
      strokeSeg(
        { x1: cx, y1: lerp(y, 28, creaseP), x2: cx, y2: y + 34 },
        'var(--th-alert)',
        '2.8',
        { 'stroke-dasharray': '6 4' },
      ),
      ringDot(cx, y, 5.5, { fill: 'var(--th-alert)' }),
      svgPill(cx, 16, `折痕 ${fmtNum(fl.center)}`, {
        stroke: 'var(--th-alert)',
        ink: TONES.amber.ink,
        fontSize: 11.5,
        height: 21,
        padX: 9,
      }),
    );
  };

  const renderFoldLayer = (ctx: SvgCtx, fl: NlFoldState): void => {
    const g = shape('g', { class: 'lg-nl-fold-layer' });
    const y = ctx.m.axisY;
    const cx = ctx.mapX(fl.center);
    const raw = clamp01(fl.progress);
    const phase = evalFoldPhase(raw);
    const maxPairDx = Math.max(40, ...fl.pairs.map((p) => Math.max(0, ctx.mapX(p.right) - cx)));
    const xRightEdge = Math.min(VB_W - PAD_R + 22, cx + Math.max(cx - 12, maxPairDx + 26));
    const maxArcH = y - 52;
    const maxRx = Math.max(
      8,
      ...fl.pairs.map((p) => Math.abs(ctx.mapX(p.right) - ctx.mapX(p.left)) / 2),
    );
    const geom: FoldGeom = {
      cx,
      y,
      xRightEdge,
      phase,
      raw,
      rxScale: Math.min(0.68, maxArcH / maxRx),
      maxArcH,
    };

    drawFoldCrease(g, fl, geom);
    const usedApexYs: number[] = [];
    fl.pairs.forEach((pair, idx) =>
      drawFoldPair(ctx, g, pair, { ...geom, idx, usedApexYs, center: fl.center }),
    );
    if (phase.flapActive) drawFoldFlap(ctx, g, fl, geom);
    drawFoldCoincidence(ctx, g, fl, phase.coincidenceAlpha);
    ctx.svg.append(g);
  };

  const drawRollVertices = (
    g: SVGGElement,
    pts: ReadonlyArray<{ readonly x: number; readonly y: number; readonly label: string }>,
    center: { readonly cx: number; readonly cy: number },
    vertices: readonly string[],
  ): void => {
    for (const p of pts) {
      const len = Math.hypot(p.x - center.cx, p.y - center.cy) || 1;
      const vt = toneStyle(TONE_CYCLE[Math.max(0, vertices.indexOf(p.label)) % TONE_CYCLE.length]);
      g.append(
        ringDot(p.x, p.y, 4.4, { fill: vt.stroke, sw: '1.6' }),
        svgPill(
          p.x + ((p.x - center.cx) / len) * 14,
          p.y + ((p.y - center.cy) / len) * 14,
          p.label,
          {
            stroke: vt.stroke,
            ink: 'var(--th-light)',
            fill: vt.stroke,
            fontSize: 11,
            height: 19,
            minWidth: 20,
            padX: 4,
          },
        ),
      );
    }
  };

  const drawRollStamps = (ctx: SvgCtx, g: SVGGElement, ro: NlRollState, total: number): void => {
    const stampsCount = Math.floor(total + 0.02) + 2;
    for (let sIdx = 0; sIdx < stampsCount; sIdx += 1) {
      const sx = ctx.mapX(ro.startAt + sIdx * ro.stepLen);
      if (sx < PAD_L - 10 || sx > VB_W - PAD_R + 10) continue;
      const vIdx = sIdx % ro.sides;
      const st = toneStyle(TONE_CYCLE[vIdx % TONE_CYCLE.length]);
      g.append(
        ringDot(sx, ctx.m.axisY, 4.8, { fill: st.stroke, sw: '1.6' }),
        svgPill(sx, ctx.m.axisY + 48, ro.vertices[vIdx], {
          stroke: st.stroke,
          ink: st.ink,
          fill: st.fill,
          fontSize: 12,
          height: 22,
          minWidth: 24,
          padX: 6,
        }),
      );
    }
  };

  const rollPolygonPts = (
    ro: NlRollState,
    L: number,
    pivot: { readonly x: number; readonly y: number; readonly k: number; readonly theta: number },
  ): Array<{ readonly x: number; readonly y: number; readonly label: string }> => {
    const offsets: ReadonlyArray<readonly [number, number]> =
      ro.sides === 4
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
    const cosT = Math.cos(pivot.theta);
    const sinT = Math.sin(pivot.theta);
    return offsets.map(([ox, oy], j) => ({
      x: pivot.x + ox * cosT - oy * sinT,
      y: pivot.y + ox * sinT + oy * cosT,
      label: ro.vertices[(pivot.k + j) % ro.sides],
    }));
  };

  const appendRollPolygon = (
    g: SVGGElement,
    pts: ReadonlyArray<{ readonly x: number; readonly y: number }>,
    sides: number,
  ): { readonly cx: number; readonly cy: number } => {
    g.append(
      shape('polygon', {
        points: pts.map((p) => `${fx(p.x)},${fx(p.y)}`).join(' '),
        fill: 'color-mix(in srgb, var(--th-accent) 16%, transparent)',
        stroke: 'var(--th-accent)',
        'stroke-width': '2.8',
        'stroke-linejoin': 'round',
      }),
    );
    const cx = pts.reduce((a, p) => a + p.x, 0) / sides;
    const cy = pts.reduce((a, p) => a + p.y, 0) / sides;
    const cTxt = shape('text', {
      x: fx(cx),
      y: fx(cy + 1),
      fill: 'var(--th-accent-ink)',
      'font-size': '11.5',
      'font-weight': '800',
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
    });
    cTxt.textContent = `T=${sides}`;
    g.append(cTxt);
    return { cx, cy };
  };

  const renderRollLayer = (ctx: SvgCtx, ro: NlRollState): void => {
    const g = shape('g', { class: 'lg-nl-roll-layer' });
    const y = ctx.m.axisY;
    const total = Math.min(ro.steps, Math.max(0, ro.stepPos));
    const k = Math.min(ro.steps - 1, Math.floor(total));
    const u = total >= ro.steps ? 1 : total - k;
    const pivotX = ctx.mapX(ro.startAt + (k + 1) * ro.stepLen);
    const pts = rollPolygonPts(ro, ctx.unitPx() * ro.stepLen, {
      x: pivotX,
      y,
      k,
      theta: u * ((2 * Math.PI) / ro.sides),
    });

    drawRollStamps(ctx, g, ro, total);
    const center = appendRollPolygon(g, pts, ro.sides);
    if (u > 0.01 && u < 0.99) {
      g.append(
        shape('circle', {
          cx: fx(pivotX),
          cy: fx(y),
          r: '12',
          fill: 'color-mix(in srgb, var(--th-alert) 24%, transparent)',
          stroke: 'var(--th-alert)',
          'stroke-width': '2',
        }),
      );
    }
    drawRollVertices(g, pts, center, ro.vertices);
    ctx.svg.append(g);
  };

  const renderPointFxLayer = (ctx: SvgCtx): void => {
    const s = ctx.state;
    if (s.highlighted.length === 0 && s.labels.length === 0) return;
    const g = shape('g', { class: 'lg-nl-point-fx' });
    const y = ctx.m.axisY;
    for (const id of s.highlighted) {
      const num = Number(id);
      if (!Number.isFinite(num)) continue;
      const x = ctx.mapX(num);
      if (x < PAD_L - 10 || x > VB_W - PAD_R + 10) continue;
      g.append(
        shape('circle', {
          class: 'lg-nl-pulse-ring',
          cx: fx(x),
          cy: fx(y),
          r: '14',
          fill: 'none',
          stroke: 'var(--th-accent)',
        }),
        ringDot(x, y, 6.5, { fill: 'var(--th-accent)' }),
      );
    }
    for (const lb of s.labels) {
      const x = ctx.mapX(lb.at);
      const t = toneStyle(lb.tone);
      g.append(ringDot(x, y, 5, { fill: t.stroke, sw: '1.8' }));
      if (lb.text !== '')
        g.append(
          svgPill(x, y - 24, lb.text, {
            stroke: t.stroke,
            ink: t.ink,
            fontSize: 11,
            height: 20,
            padX: 7,
          }),
        );
    }
    ctx.svg.append(g);
  };

  const drawRevealOverlay = (ctx: SvgCtx, g: SVGGElement, reveal: NlReveal): void => {
    const y = ctx.m.axisY;
    if (reveal.kind === 'interval') {
      drawIntervalBar(ctx, {
        parent: g,
        iv: {
          id: 'reveal',
          ...reveal.iv,
          label: `正解 ${formatInequalityText(reveal.iv)}`,
          tone: 'purple',
        },
        barY: y - 62,
        sweepP: 1,
        clipSuffix: 'reveal-iv',
        strokeWidth: '4',
      });
      return;
    }
    const ptTone = TONES.purple;
    for (const rv of reveal.values) {
      const rx = ctx.mapX(rv);
      g.append(
        shape('line', {
          x1: fx(rx),
          y1: fx(y - 34),
          x2: fx(rx),
          y2: fx(y - 7),
          stroke: ptTone.stroke,
          'stroke-width': '2.4',
          'stroke-dasharray': '3 3',
        }),
        shape('circle', {
          cx: fx(rx),
          cy: fx(y),
          r: '10.5',
          fill: 'none',
          stroke: ptTone.stroke,
          'stroke-width': '2.6',
        }),
        svgPill(rx, y - 42, `正解 ${fmtNum(rv)}`, {
          stroke: ptTone.stroke,
          ink: 'var(--th-light)',
          fill: ptTone.stroke,
          fontSize: 10.5,
          height: 19,
          padX: 6,
        }),
      );
    }
  };

  const appendEndpointToggle = (
    ctx: SvgCtx,
    g: SVGGElement,
    val: number | null,
    opts: { readonly which: 'a' | 'b'; readonly barY: number },
  ): void => {
    if (val === null || !Number.isFinite(val)) return;
    const locked = ctx.state.answer.locked;
    const cx = fx(ctx.mapX(val));
    const cy = fx(opts.barY);
    const btn = shape('g', {
      class: 'lg-nl-endpoint-btn',
      'data-endpoint': opts.which,
      tabindex: locked ? '-1' : '0',
      role: 'button',
      'aria-disabled': String(locked),
      'aria-label': `切换端点 ${fmtNum(val)} 空心或实心`,
    });
    btn.append(
      shape('circle', {
        class: 'lg-nl-hit-area',
        cx,
        cy,
        r: '22',
      }),
      shape('circle', {
        class: 'lg-nl-endpoint-focus',
        cx,
        cy,
        r: '13',
        fill: 'none',
        stroke: 'var(--th-accent)',
        'stroke-width': '2.5',
        'stroke-dasharray': '3 2',
        opacity: '0',
      }),
    );
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      ctx.onEndpointToggle(opts.which);
    });
    g.append(btn);
  };

  const drawUserIntervalOverlay = (ctx: SvgCtx, g: SVGGElement, ed: NlEditableInterval): void => {
    const a = ctx.state.answer;
    const y = ctx.m.axisY;
    const barY = y - 28;
    const tone: NlTone = a.check === true ? 'good' : a.check === false ? 'wrong' : 'blue';
    const iv = editableToCanonicalInterval(ed);

    if (iv !== null) {
      drawIntervalBar(ctx, {
        parent: g,
        iv: { id: 'user', ...iv, label: formatInequalityText(iv), tone },
        barY,
        sweepP: 1,
        clipSuffix: 'user-iv',
      });
      appendEndpointToggle(ctx, g, ed.a, { which: 'a', barY });
      if (ed.dir === 'segment') appendEndpointToggle(ctx, g, ed.b, { which: 'b', barY });
      return;
    }
    if (ed.a === null) return;
    const ax = ctx.mapX(ed.a);
    const st = toneStyle(tone);
    g.append(
      strokeSeg({ x1: ax, y1: barY + 6, x2: ax, y2: y }, st.stroke, '2', {
        'stroke-dasharray': '4 3',
      }),
    );
    drawIntervalEndpoint(g, { x: ax, y: barY, isOpen: ed.aOpen, pulse: false }, st.stroke);
  };

  const isCandPicked = (a: NlAnswerState, val: number): boolean => {
    if (a.mode === 'points') return a.points.some((p) => Math.abs(p - val) < 1e-6);
    if (a.interval === null) return false;
    const hitA = a.interval.a !== null && Math.abs(a.interval.a - val) < 1e-6;
    const hitB = a.interval.b !== null && Math.abs(a.interval.b - val) < 1e-6;
    return hitA || hitB;
  };

  const appendCandidateState = (
    hitG: SVGGElement,
    pos: { readonly x: number; readonly y: number; readonly val: number },
    state: {
      readonly mode: NlAnswerMode;
      readonly isPicked: boolean;
      readonly pinTone: TonePalette;
    },
  ): void => {
    if (state.mode === 'points' && state.isPicked) {
      hitG.append(
        shape('circle', { cx: fx(pos.x), cy: fx(pos.y), r: '12', fill: state.pinTone.fill }),
        ringDot(pos.x, pos.y, 7.2, { fill: state.pinTone.stroke, sw: '2.2', cls: 'lg-nl-hit-dot' }),
        svgPill(pos.x, pos.y - 22, fmtNum(pos.val), {
          stroke: state.pinTone.stroke,
          ink: 'var(--th-light)',
          fill: state.pinTone.stroke,
          fontSize: 11,
          height: 19,
          minWidth: 24,
          padX: 6,
        }),
      );
      return;
    }
    if (!state.isPicked) {
      hitG.append(
        shape('circle', {
          class: 'lg-nl-hit-dot',
          cx: fx(pos.x),
          cy: fx(pos.y),
          r: '4',
          fill: 'var(--th-paper-a)',
          stroke: 'color-mix(in srgb, var(--th-accent) 60%, transparent)',
          'stroke-width': '1.6',
        }),
      );
    }
  };

  const drawCandidateHit = (ctx: SvgCtx, val: number, pinTone: TonePalette): SVGGElement => {
    const a = ctx.state.answer;
    const x = ctx.mapX(val);
    const y = ctx.m.axisY;
    const isPicked = isCandPicked(a, val);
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
    hitG.append(
      shape('circle', { class: 'lg-nl-hit-area', cx: fx(x), cy: fx(y), r: '24' }),
      shape('circle', {
        class: 'lg-nl-hit-hover',
        cx: fx(x),
        cy: fx(y),
        r: '13',
        fill: 'var(--th-accent)',
        opacity: '0',
      }),
      shape('circle', {
        class: 'lg-nl-hit-focus',
        cx: fx(x),
        cy: fx(y),
        r: '15',
        fill: 'none',
        stroke: 'var(--th-accent)',
        'stroke-width': '2',
        'stroke-dasharray': '3 2',
        opacity: '0',
      }),
    );
    appendCandidateState(hitG, { x, y, val }, { mode: a.mode, isPicked, pinTone });
    hitG.addEventListener('click', () => ctx.onCandTap(val));
    return hitG;
  };

  const renderAnswerLayer = (ctx: SvgCtx): void => {
    const a = ctx.state.answer;
    const g = shape('g', { class: 'lg-nl-answer-layer' });
    if (a.reveal !== null) drawRevealOverlay(ctx, g, a.reveal);
    if (a.mode === 'interval' && a.interval !== null) drawUserIntervalOverlay(ctx, g, a.interval);
    if (a.mode !== 'none') {
      const pinTone = a.check === true ? TONES.good : a.check === false ? TONES.wrong : TONES.blue;
      for (const val of ctx.candidates()) {
        const x = ctx.mapX(val);
        if (x < PAD_L - 10 || x > VB_W - PAD_R + 10) continue;
        g.append(drawCandidateHit(ctx, val, pinTone));
      }
    }
    ctx.svg.append(g);
  };

  /* ---------------- Telemetry & Controls Renderers ---------------- */

  const appendMiniPlotMin = (
    svg: SVGSVGElement,
    minInfo: ReturnType<typeof slideMinInfo>,
    pxOf: (v: number) => number,
    pyOf: (v: number) => number,
  ): void => {
    const vy = pyOf(minInfo.minSum);
    if (!minInfo.isFlat) {
      svg.append(
        shape('circle', {
          cx: fx(pxOf(minInfo.low)),
          cy: fx(vy),
          r: '3.6',
          fill: 'var(--th-glass-right)',
        }),
      );
      return;
    }
    const vx1 = pxOf(minInfo.low);
    const vx2 = pxOf(minInfo.high);
    svg.append(
      shape('rect', {
        x: fx(vx1),
        y: fx(vy - 4),
        width: fx(Math.max(2, vx2 - vx1)),
        height: '8',
        rx: '4',
        fill: 'color-mix(in srgb, var(--th-glass-right) 26%, transparent)',
      }),
      strokeSeg({ x1: vx1, y1: vy, x2: vx2, y2: vy }, 'var(--th-glass-right)', '3.4'),
    );
  };

  const appendMiniPlotTrace = (
    svg: SVGSVGElement,
    dotX: number,
    dotY: number,
    atMin: boolean,
  ): void => {
    const col = atMin ? 'var(--th-glass-right)' : 'var(--th-accent)';
    svg.append(
      strokeSeg({ x1: dotX, y1: dotY, x2: dotX, y2: 52 }, col, '1.2', {
        'stroke-dasharray': '2.5 2.5',
      }),
      shape('circle', {
        cx: fx(dotX),
        cy: fx(dotY),
        r: '7',
        fill: `color-mix(in srgb, ${col} 22%, transparent)`,
      }),
      ringDot(dotX, dotY, 4, { fill: col, sw: '1.6' }),
    );
  };

  const buildMiniPlot = (
    sl: NlSlideState,
    bounds: { readonly min: number; readonly max: number },
    sum: number,
    atMin: boolean,
  ): SVGSVGElement => {
    const svg = shape('svg', {
      class: 'lg-nl-mini-plot',
      viewBox: '0 0 210 64',
      'aria-hidden': 'true',
    });
    const xs = [
      bounds.min,
      ...sl.targets.map((t) => t.at).filter((a) => a > bounds.min && a < bounds.max),
      bounds.max,
    ].sort((a, b) => a - b);
    const ys = xs.map((xv) => sl.targets.reduce((acc, tg) => acc + Math.abs(xv - tg.at), 0));
    const yMin = Math.min(...ys);
    const ySpan = Math.max(1, Math.max(...ys) - yMin);
    const xSpan = Math.max(1e-6, bounds.max - bounds.min);
    const pxOf = (xv: number): number =>
      14 + ((Math.max(bounds.min, Math.min(bounds.max, xv)) - bounds.min) / xSpan) * 182;
    const pyOf = (yv: number): number => 52 - ((yv - yMin) / ySpan) * 42;

    svg.append(
      strokeSeg(
        { x1: 14, y1: 52, x2: 196, y2: 52 },
        'color-mix(in srgb, var(--th-edge) 50%, transparent)',
        '1',
      ),
      shape('polyline', {
        points: xs.map((xv, i) => `${fx(pxOf(xv))},${fx(pyOf(ys[i]))}`).join(' '),
        fill: 'none',
        stroke: 'var(--th-accent)',
        'stroke-width': '2.2',
        'stroke-linejoin': 'round',
        'stroke-linecap': 'round',
      }),
    );
    appendMiniPlotMin(svg, slideMinInfo(sl.targets), pxOf, pyOf);
    appendMiniPlotTrace(svg, pxOf(sl.x), pyOf(sum), atMin);
    return svg;
  };

  const renderSlideTelemetry = (el: HTMLElement, sl: NlSlideState, state: NlState): void => {
    const info = element('div', 'lg-nl-meter-info');
    const row1 = element('div', 'lg-nl-meter-row');
    const curDists = sl.targets.map((tg) => Math.abs(sl.x - tg.at));
    const sum = curDists.reduce((a, b) => a + b, 0);
    const minInfo = slideMinInfo(sl.targets);
    const atMin = Math.abs(sum - minInfo.minSum) < 0.06;

    if (sl.expr !== '') {
      const exprEl = element('span', 'lg-nl-meter-expr');
      writeMath(exprEl, sl.expr);
      row1.append(exprEl);
    }
    row1.append(
      element('span', atMin ? 'lg-nl-meter-sum is-min' : 'lg-nl-meter-sum', `= ${fmtNum(sum, 2)}`),
    );
    if (atMin && !sl.hideMinBadge) {
      const minText = minInfo.isFlat
        ? `平底谷锁定最小值 ${fmtNum(minInfo.minSum, 2)}`
        : `V谷最低点 ${fmtNum(minInfo.minSum, 2)}`;
      row1.append(element('span', 'lg-nl-chip tone-good', minText));
    }

    const row2 = element('div', 'lg-nl-meter-sub');
    row2.append(element('span', 'lg-nl-chip tone-blue', `x = ${fmtNum(sl.x, 2)}`));
    sl.targets.forEach((tg, idx) => {
      row2.append(
        element('span', `lg-nl-chip tone-${tg.tone}`, `d${idx + 1} = ${fmtNum(curDists[idx], 2)}`),
      );
    });
    info.append(row1, row2);
    if (sl.hidePlot) {
      el.append(info);
      return;
    }
    el.append(info, buildMiniPlot(sl, state, sum, atMin));
  };

  const makeOpenBtn = (
    label: string,
    isOpen: boolean,
    disabled: boolean,
    onClick: () => void,
  ): HTMLButtonElement => {
    const btn = element('button', 'lg-nl-btn');
    btn.type = 'button';
    btn.disabled = disabled;
    btn.append(
      element('span', isOpen ? 'lg-nl-dot-ico is-open' : 'lg-nl-dot-ico is-solid'),
      document.createTextNode(`${label}${isOpen ? '空心' : '实心'}`),
    );
    btn.addEventListener('click', onClick);
    return btn;
  };

  const formatAnswerReadout = (a: NlAnswerState): string => {
    let txt = '未作答';
    if (a.mode === 'points') {
      txt = a.points.length > 0 ? `已选：${a.points.map((p) => fmtNum(p)).join('，')}` : '未选点';
    } else if (a.mode === 'interval') {
      const iv = editableToCanonicalInterval(a.interval);
      txt =
        iv !== null
          ? `${formatInequalityText(iv)}  ${formatDisplayInterval(iv)}`
          : a.interval !== null && a.interval.a !== null
            ? `已选左端点 ${fmtNum(a.interval.a)}，请再点一个端点`
            : '请先点击数轴选端点';
    }
    if (a.check === true) return `✓ ${txt}`;
    if (a.check === false) return `✕ ${txt}`;
    return txt;
  };

  /* ---------------- Component Class ---------------- */

  class NumberLine extends LessonComponents.Base implements LessonComponentInstance {
    readonly call: TeachCall;
    private readonly uid: string;
    private readonly practiceMode: boolean;
    private readonly root: HTMLElement;
    private readonly headEl: HTMLElement;
    private readonly titleEl: HTMLElement;
    private readonly badgeEl: HTMLElement;
    private readonly telemetryEl: HTMLElement;
    private readonly svg: SVGSVGElement;
    private readonly controlsEl: HTMLElement;
    private readonly captionEl: HTMLElement;
    private state: NlState;
    private view: LessonSize | null = null;
    private raf = 0;
    private animResolve: (() => void) | null = null;
    private focusIndex = 0;

    constructor(host: HTMLElement, rawInput: unknown, env: LessonComponentEnvironment) {
      super();
      this.uid = `nl-${++instanceSeq}`;
      this.practiceMode = record(env)['mode'] === 'practice';
      this.root = element('div', 'lg-nl');
      this.headEl = element('div', 'lg-nl-head');
      this.titleEl = element('div', 'lg-nl-title');
      this.badgeEl = element('span', 'lg-nl-badge');
      this.headEl.append(this.titleEl, this.badgeEl);

      this.telemetryEl = element('div', 'lg-nl-telemetry');
      this.telemetryEl.hidden = true;

      const canvasEl = element('div', 'lg-nl-canvas');
      this.svg = shape('svg', {
        class: 'lg-nl-svg',
        viewBox: `0 0 ${VB_W} 200`,
        role: 'img',
        'aria-label': '动态数轴',
      });
      canvasEl.append(this.svg);

      this.controlsEl = element('div', 'lg-nl-controls');
      this.controlsEl.hidden = true;
      this.captionEl = element('div', 'lg-nl-caption');
      this.captionEl.hidden = true;

      this.root.append(this.headEl, this.telemetryEl, canvasEl, this.controlsEl, this.captionEl);
      this.state = buildBaseState(rawInput);
      this.call = this.buildCommands();

      TeachPaper.mount(host, this.root);
      TeachPaper.keyboard(this.root, (ev) => this.handleKey(ev));
      this.renderStatic();
    }

    override stop(): void {
      this.cancelAnim();
    }

    override fit(view: LessonSize | null): LessonSize | null {
      this.view = TeachPaper.view(view);
      this.root.classList.toggle('is-tight', this.view !== null && this.view.height <= 240);
      TeachPaper.fitScale(this.root, '--lg-nl-k', this.view, MIN_K);
      return null;
    }

    override getState(): NlState {
      return util.clone(this.state);
    }

    override setState(raw: unknown): void {
      this.cancelAnim();
      const s = record(raw);
      if (Object.keys(s).length === 0) return;
      this.state = util.clone(s as unknown as NlState);
      this.renderStatic();
    }

    private cue(kind: LessonSoundCueKind): void {
      if (!this.practiceMode) Sound.cue(kind);
    }

    private chime(kind: LessonSoundChimeKind): void {
      if (!this.practiceMode) Sound.chime(kind);
    }

    private cancelAnim(): void {
      if (this.raf !== 0) {
        cancelAnimationFrame(this.raf);
        this.raf = 0;
      }
      const res = this.animResolve;
      this.animResolve = null;
      if (res !== null) res();
    }

    private runRaf(
      duration: number,
      onFrame: (raw: number) => void,
      onDone: () => void,
    ): Promise<void> {
      const dur = Math.max(20, duration);
      return new Promise((resolve) => {
        this.animResolve = resolve;
        const start = performance.now();
        const settle = (commit: boolean): void => {
          this.raf = 0;
          if (commit) onDone();
          this.animResolve = null;
          resolve();
        };
        const step = (now: number): void => {
          if (this.animResolve !== resolve) {
            this.raf = 0;
            return;
          }
          if (!this.root.isConnected) {
            settle(false);
            return;
          }
          const raw = clamp01((now - start) / dur);
          onFrame(raw);
          if (raw >= 1) settle(true);
          else this.raf = requestAnimationFrame(step);
        };
        this.raf = requestAnimationFrame(step);
      });
    }

    private mapX(val: number): number {
      const { min, max } = this.state;
      if (val === -Infinity) return PAD_L - 22;
      if (val === Infinity) return VB_W - PAD_R + 24;
      return PAD_L + ((val - min) / Math.max(1e-6, max - min)) * (VB_W - PAD_L - PAD_R);
    }

    private clampX(val: number): number {
      return Math.max(PAD_L - 22, Math.min(VB_W - PAD_R + 24, this.mapX(val)));
    }

    private unitPx(): number {
      return (VB_W - PAD_L - PAD_R) / Math.max(1e-6, this.state.max - this.state.min);
    }

    private motionBaseAbove(mo: NlMotionState, hasMultiSeg: boolean): number {
      if (hasMultiSeg) return 118;
      const hasZones = (mo.speedZones?.length ?? 0) > 0;
      const hasCount = mo.countIntegers === true && mo.hideCount !== true && mo.segments.length > 0;
      return hasZones || hasCount ? 106 : 94;
    }

    private motionLayout(mo: NlMotionState): NlLayoutMetrics {
      const hasMultiSeg = mo.segments.length >= 2;
      const freezeRowH = hasMultiSeg ? 74 : 56;
      const fSpace = mo.freezes.length > 0 ? 12 + mo.freezes.length * (freezeRowH + 8) : 0;
      const axisY = fSpace + this.motionBaseAbove(mo, hasMultiSeg);
      const bottom = mo.segments.some((sg) => sg.midpointLabel !== '') ? 68 : 60;
      return { vbH: axisY + bottom, axisY, freezeStartY: 10, freezeRowH, fSpace };
    }

    private idleLayout(): NlLayoutMetrics {
      const s = this.state;
      const hasRevealIv = s.answer.mode === 'interval' && s.answer.reveal !== null;
      const distY =
        s.distances.length > 0 ? Math.max(106, 68 + Math.min(4, s.distances.length) * 32) : 104;
      const axisY = hasRevealIv ? 124 : distY;
      return { vbH: axisY + 58, axisY };
    }

    private modeLayout(mode: NlMode): NlLayoutMetrics {
      const s = this.state;
      const builders: Record<NlMode, () => NlLayoutMetrics> = {
        idle: () => this.idleLayout(),
        slide: () => {
          const top = 44 + Math.max(1, s.slide?.targets.length ?? 1) * 34;
          return { vbH: top + 68, axisY: top };
        },
        motion: () => (s.motion !== null ? this.motionLayout(s.motion) : this.idleLayout()),
        fold: () => ({ vbH: 180 + ((s.fold?.pairs.length ?? 0) >= 2 ? 116 : 88), axisY: 180 }),
        roll: () => {
          const axisY = Math.round(
            Math.max(96, Math.min(170, this.unitPx() * (s.roll?.stepLen ?? 1) * 1.45 + 34)) + 24,
          );
          return { vbH: axisY + 74, axisY };
        },
        zones: () => {
          const maxSigns = (s.zones?.regions ?? []).reduce(
            (m, r) => Math.max(m, r.signs.length),
            0,
          );
          return { vbH: 122 + maxSigns * 23, axisY: 66 + maxSigns * 23 };
        },
        interval: () => {
          const iv = s.interval;
          const count = Math.max(1, (iv?.intervals.length ?? 0) + (iv?.boundary !== null ? 1 : 0));
          return { vbH: 122 + count * 28, axisY: 64 + count * 28 };
        },
      };
      return builders[mode]();
    }

    private layoutMetrics(): NlLayoutMetrics {
      return this.modeLayout(this.state.mode);
    }

    private resolveTicks(): NlTick[] {
      const s = this.state;
      const map = new Map<string, NlTick>();
      if (!s.onlyCustomTicks && s.step > 0) {
        const safeCount = Math.min(60, Math.max(1, Math.round((s.max - s.min) / s.step)));
        for (let k = 0; k <= safeCount; k += 1) {
          const val = Number((s.min + k * s.step).toFixed(6));
          if (val > s.max + 1e-6) break;
          map.set(canonNum(val), { at: val, label: fmtNum(val), major: true, symbolic: false });
        }
      }
      if (s.ticks !== null) {
        for (const t of s.ticks) map.set(canonNum(t.at), t);
      }
      return [...map.values()].sort((a, b) => a.at - b.at);
    }

    private answerCandidates(): number[] {
      const cands = this.state.answer.candidates;
      if (cands !== null && cands.length > 0) return [...cands].sort((a, b) => a - b);
      return this.resolveTicks().map((t) => t.at);
    }

    private intersectBound(acc: NlCanonInterval, iv: NlIntervalItem): NlCanonInterval {
      const from = Math.max(acc.from, iv.from);
      const to = Math.min(acc.to, iv.to);
      const fromOpen =
        iv.from > acc.from
          ? iv.fromOpen
          : iv.from === acc.from
            ? acc.fromOpen || iv.fromOpen
            : acc.fromOpen;
      const toOpen =
        iv.to < acc.to ? iv.toOpen : iv.to === acc.to ? acc.toOpen || iv.toOpen : acc.toOpen;
      return { from, to, fromOpen, toOpen };
    }

    private activeBoundaryIntegers(b: NlBoundaryState): number[] {
      const isRight = b.side === 'right';
      let range: NlCanonInterval = {
        from: isRight ? b.fixedFrom : b.currentAt,
        to: isRight ? b.currentAt : Infinity,
        fromOpen: isRight ? b.fixedFromOpen : b.currentOpen,
        toOpen: isRight ? b.currentOpen : true,
      };
      for (const iv of this.state.interval?.intervals ?? []) {
        range = this.intersectBound(range, iv);
      }
      return integersInInterval(range, this.state.min, this.state.max);
    }

    private buildCommands(): TeachCall {
      return TeachPaper.commands('number-line', {
        'axis.load': (v) => this.cmdLoad(record(v)),
        'axis.set': (v) => this.cmdLoad(record(v)),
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
        'strike.set': (v) => this.cmdStrikeSet(v),
        'strike.clear': (v) => this.cmdStrikeClear(v),
        'positions.rect': (v) => this.cmdPositionsRect(v),
        'answer.wait': (v) => this.cmdAnswerWait(record(v)),
        'answer.show': (v) => this.cmdAnswerShow(v),
        'answer.demo': (v) => this.cmdAnswerShow(v),
        'answer.lock': (v) => this.cmdAnswerLock(v !== false),
        'answer.clear': () => this.cmdAnswerClear(),
        'answer.check': (v, hurry, right) => this.cmdAnswerCheck(v, hurry, right),
        'answer.reveal': (v) => this.cmdAnswerReveal(v),
      });
    }

    /* ---------------- Command Handlers ---------------- */

    private cmdLoad(v: Readonly<Record<string, unknown>>): void {
      this.cancelAnim();
      const next = buildBaseState(v);
      if (v['keepOverlays'] === true) {
        next.highlighted = this.state.highlighted;
        next.struck = this.state.struck;
      }
      this.state = next;
      this.renderStatic();
    }

    private clearAnswerOverlay(v: Readonly<Record<string, unknown>>): void {
      if (v['keepAnswer'] === true) return;
      this.state.answer.mode = 'none';
      this.state.answer.check = null;
      this.state.answer.reveal = null;
    }

    private applyStepPatch(v: Readonly<Record<string, unknown>>): void {
      if (v['step'] === undefined) return;
      const s = v['step'] === null || v['step'] === 0 ? 0 : Math.max(0.25, numOr(v['step'], 1));
      this.state.step = s;
      if (s > 0 && v['onlyCustomTicks'] === undefined) {
        this.state.onlyCustomTicks = false;
        if (!Array.isArray(v['ticks'])) this.state.ticks = null;
      }
    }

    private applyAxisPatch(v: Readonly<Record<string, unknown>>): void {
      if (v['min'] !== undefined) this.state.min = numOr(v['min'], this.state.min);
      if (v['max'] !== undefined)
        this.state.max = Math.max(this.state.min + 1, numOr(v['max'], this.state.max));
      this.applyStepPatch(v);
      if (v['onlyCustomTicks'] !== undefined)
        this.state.onlyCustomTicks = v['onlyCustomTicks'] === true;
      if (Array.isArray(v['ticks'])) this.state.ticks = parseTicks(v['ticks']);
      this.state.distances = Array.isArray(v['distances']) ? parseDistances(v['distances']) : [];
      if (v['title'] !== undefined) this.state.title = text(v['title']);
      if (v['badge'] !== undefined) this.state.badge = text(v['badge']);
      if (v['caption'] !== undefined) this.state.caption = text(v['caption']);
    }

    private cmdZones(v: Readonly<Record<string, unknown>>, hurry: boolean): Promise<void> {
      this.cancelAnim();
      this.applyAxisPatch(v);
      this.clearAnswerOverlay(v);
      this.state.mode = 'zones';
      this.state.zones = parseZonesSpec(v, hurry);
      this.renderStatic();
      if (hurry) return Promise.resolve();
      this.cue('split');
      return this.runRaf(
        numOr(v['duration'], 1150),
        (raw) => {
          if (this.state.zones !== null) this.state.zones.progress = raw;
          this.renderFrame();
        },
        () => {
          if (this.state.zones !== null) this.state.zones.progress = 1;
          this.renderStatic();
        },
      );
    }

    private finishInterval(): void {
      const st = this.state.interval;
      if (st !== null) {
        st.progress = 1;
        if (st.boundary !== null) {
          st.boundary.currentAt = st.boundary.toAt;
          st.boundary.currentOpen = st.boundary.openAtEnd;
        }
      }
      this.renderStatic();
    }

    private cmdInterval(v: Readonly<Record<string, unknown>>, hurry: boolean): Promise<void> {
      this.cancelAnim();
      this.applyAxisPatch(v);
      this.clearAnswerOverlay(v);
      const boundary = parseBoundarySpec(v['boundary'], hurry);
      const integers = parseCandidatesList(v['integers']);
      this.state.mode = 'interval';
      this.state.interval = {
        intervals: parseIntervalsList(v['intervals']),
        integers,
        boundary,
        progress: hurry ? 1 : 0,
      };
      this.renderStatic();
      if (hurry) return Promise.resolve();
      this.cue('move');
      let lastCount = -1;
      let flipped = false;
      return this.runRaf(
        numOr(v['duration'], boundary !== null ? 1900 : 1050),
        (raw) => {
          const st = this.state.interval;
          if (st === null) return;
          st.progress = clamp01(raw * 1.45);
          if (st.boundary !== null) {
            const b = st.boundary;
            const hasFlip = b.openAtEnd !== b.open;
            b.currentAt = lerp(b.fromAt, b.toAt, easeInOut(hasFlip ? clamp01(raw / 0.76) : raw));
            if (hasFlip && raw >= 0.8 && !flipped) {
              flipped = true;
              b.currentOpen = b.openAtEnd;
              this.cue('pop');
            }
            const cnt = this.activeBoundaryIntegers(b).length;
            if (lastCount !== -1 && cnt !== lastCount) this.cue('tick');
            lastCount = cnt;
          }
          this.renderFrame();
        },
        () => this.finishInterval(),
      );
    }

    private initSlideState(
      v: Readonly<Record<string, unknown>>,
      hurry: boolean,
    ): { readonly slide: NlSlideState; readonly pauseAt: number } {
      const targets = parseSlideTargets(v['targets']);
      const from = numOr(v['from'], this.state.min + 0.5);
      const to = numOr(v['to'], this.state.max - 0.5);
      const pauseAt = v['pauseAt'] !== undefined ? numOr(v['pauseAt'], NaN) : NaN;
      const minInfo = slideMinInfo(targets);
      const settleX = Number.isFinite(pauseAt)
        ? pauseAt
        : targets.length > 0
          ? (minInfo.low + minInfo.high) / 2
          : to;
      return {
        pauseAt,
        slide: {
          targets,
          from,
          to,
          x: hurry ? settleX : from,
          expr: text(v['expr']),
          showMeter: v['showMeter'] !== false,
          hidePlot: v['hidePlot'] === true,
          hideMinBadge: v['hideMinBadge'] === true,
        },
      };
    }

    private cmdSlide(v: Readonly<Record<string, unknown>>, hurry: boolean): Promise<void> {
      this.cancelAnim();
      this.applyAxisPatch(v);
      this.clearAnswerOverlay(v);
      const { slide, pauseAt } = this.initSlideState(v, hurry);
      this.state.mode = 'slide';
      this.state.slide = slide;
      this.renderStatic();
      if (hurry) return Promise.resolve();
      const { targets, from, to } = slide;
      const minSum = slideMinInfo(targets).minSum;
      const hasPause =
        Number.isFinite(pauseAt) && pauseAt > Math.min(from, to) && pauseAt < Math.max(from, to);
      const pauseFrac = hasPause ? (pauseAt - from) / (to - from) : -1;
      let hitMin = false;
      this.cue('move');
      return this.runRaf(
        numOr(v['duration'], 2200),
        (raw) => {
          const st = this.state.slide;
          if (st === null) return;
          st.x = lerp(from, to, evalSlideU(raw, hasPause, pauseFrac));
          if (
            !hitMin &&
            Math.abs(targets.reduce((a, tg) => a + Math.abs(st.x - tg.at), 0) - minSum) < 0.06
          ) {
            hitMin = true;
            this.cue('pop');
          }
          this.renderFrame();
        },
        () => {
          if (this.state.slide !== null) this.state.slide.x = to;
          this.renderStatic();
        },
      );
    }

    private sampleMotionSignals(st: NlMotionState): {
      readonly intCount: number;
      readonly bounces: number;
    } {
      let intCount = -1;
      if (st.countIntegers === true && st.segments.length > 0) {
        const k0 = evalSegmentKinematics(st.segments[0], st.t, st);
        intCount = coveredIntegers(k0.a, k0.b).length;
      }
      let bounces = 0;
      for (const m of st.movers) bounces += evalMoverKinematics(m, st.t, st).bounces;
      for (const sg of st.segments) bounces += evalSegmentKinematics(sg, st.t, st).bounces;
      return { intCount, bounces };
    }

    private stepMotionFrame(
      st: NlMotionState,
      nextT: number,
      prevSig: { readonly intCount: number; readonly bounces: number },
    ): { readonly intCount: number; readonly bounces: number } {
      st.t = nextT;
      let popped = false;
      for (const f of st.freezes) {
        if (!f.captured && st.t >= f.t - 1e-4) {
          f.captured = true;
          popped = true;
        }
      }
      const sig = this.sampleMotionSignals(st);
      if (sig.bounces > prevSig.bounces) popped = true;
      else if (
        sig.intCount !== -1 &&
        prevSig.intCount !== -1 &&
        sig.intCount !== prevSig.intCount
      ) {
        this.cue('tick');
      }
      if (popped) this.cue('pop');
      this.renderFrame();
      return sig;
    }

    private cmdMotion(v: Readonly<Record<string, unknown>>, hurry: boolean): Promise<void> {
      this.cancelAnim();
      const prev = v['keepFreezes'] === true ? this.state.motion : null;
      this.applyAxisPatch(v);
      this.clearAnswerOverlay(v);
      const motion = buildMotionState(v, prev, hurry);
      this.state.mode = 'motion';
      this.state.motion = motion;
      this.renderStatic();
      if (hurry) return Promise.resolve();
      const activeFreezes = motion.freezes
        .filter((f) => !f.captured && f.t >= motion.tStart - 1e-6 && f.t <= motion.tEnd + 1e-6)
        .sort((a, b) => a.t - b.t);
      let prevSig = this.sampleMotionSignals(motion);
      this.cue('move');
      return this.runRaf(
        numOr(v['duration'], 2200),
        (raw) => {
          const st = this.state.motion;
          if (st === null) return;
          const nextT = evalMotionTime(raw, st.tStart, st.tEnd, activeFreezes);
          prevSig = this.stepMotionFrame(st, nextT, prevSig);
        },
        () => {
          const st = this.state.motion;
          if (st !== null) {
            st.t = st.tEnd;
            for (const f of st.freezes) f.captured = true;
          }
          this.renderStatic();
        },
      );
    }

    private cmdFold(v: Readonly<Record<string, unknown>>, hurry: boolean): Promise<void> {
      this.cancelAnim();
      const prev = v['keepPairs'] === true ? this.state.fold : null;
      this.applyAxisPatch(v);
      this.clearAnswerOverlay(v);
      this.state.mode = 'fold';
      this.state.fold = buildFoldState(v, prev, hurry);
      this.renderStatic();
      if (hurry) return Promise.resolve();
      this.cue('branch');
      let merged = false;
      return this.runRaf(
        numOr(v['duration'], 2350),
        (raw) => {
          if (this.state.fold === null) return;
          this.state.fold.progress = raw;
          if (!merged && raw >= 0.72) {
            merged = true;
            this.cue('merge');
          }
          this.renderFrame();
        },
        () => {
          if (this.state.fold !== null) {
            this.state.fold.progress = 1;
            this.state.fold.creaseSettled = true;
            for (const p of this.state.fold.pairs) p.settled = true;
          }
          this.renderStatic();
        },
      );
    }

    private cmdRoll(v: Readonly<Record<string, unknown>>, hurry: boolean): Promise<void> {
      this.cancelAnim();
      const prev = v['keepStamps'] === true ? this.state.roll : null;
      this.applyAxisPatch(v);
      this.clearAnswerOverlay(v);
      const { roll, fromStep, deltaSteps } = buildRollState(v, prev, hurry);
      this.state.mode = 'roll';
      this.state.roll = roll;
      this.renderStatic();
      if (hurry) return Promise.resolve();
      let lastLanded = fromStep;
      this.cue('move');
      return this.runRaf(
        numOr(v['duration'], Math.max(1200, deltaSteps * 420)),
        (raw) => {
          const st = this.state.roll;
          if (st === null) return;
          const scaled = raw * deltaSteps;
          const k = Math.min(deltaSteps - 1, Math.floor(scaled));
          st.stepPos = fromStep + k + easeInOut(clamp01(scaled - k));
          const landed = Math.floor(st.stepPos + 0.02);
          if (landed > lastLanded) {
            lastLanded = landed;
            this.cue('tick');
          }
          this.renderFrame();
        },
        () => {
          if (this.state.roll !== null) this.state.roll.stepPos = roll.steps;
          this.renderStatic();
        },
      );
    }

    private cmdPointHighlight(v: unknown, spotlight: boolean): void {
      const ids = util.list(v).map(text).filter(Boolean);
      this.state.highlighted = ids;
      this.state.spotlight = spotlight && ids.length > 0;
      this.renderStatic();
    }

    private cmdPointLabel(v: unknown): void {
      this.state.labels = util.list(v).map((item) => {
        const o = record(item);
        return {
          at: numOr(o['at'], 0),
          text: text(o['text'] ?? o['label']),
          tone: toneKey(o['tone'], 'blue'),
        };
      });
      this.renderStatic();
    }

    private cmdPointClear(): void {
      this.state.highlighted = [];
      this.state.spotlight = false;
      this.state.labels = [];
      this.renderStatic();
    }

    private cmdStrikeMark(v: unknown): void {
      for (const id of util.list(v).map(text).filter(Boolean)) {
        if (!this.state.struck.includes(id)) this.state.struck.push(id);
      }
      this.renderStatic();
    }

    private cmdStrikeSet(v: unknown): void {
      const next: string[] = [];
      for (const id of util.list(v).map(text).filter(Boolean)) {
        if (!next.includes(id)) next.push(id);
      }
      this.state.struck = next;
      this.renderStatic();
    }

    private cmdStrikeClear(v: unknown): void {
      const ids = util.list(v).map(text).filter(Boolean);
      this.state.struck =
        ids.length === 0 ? [] : this.state.struck.filter((id) => !ids.includes(id));
      this.renderStatic();
    }

    private cmdPositionsRect(v: unknown): TeachRect | null {
      const key = text(v);
      if (key === '') return TeachPaper.rect(this.root);
      const found = [...this.root.querySelectorAll('[data-nl-id]')].find(
        (el) => el.getAttribute('data-nl-id') === key,
      );
      return TeachPaper.rect(found ?? null);
    }

    /* ---------------- Answer Commands & Interaction ---------------- */

    private resolveWaitMode(o: Readonly<Record<string, unknown>>): NlAnswerMode {
      const rawMode = text(o['answerMode'] ?? o['mode']);
      if (rawMode === 'points' || rawMode === 'interval') return rawMode;
      return this.state.answer.mode === 'none' ? 'points' : this.state.answer.mode;
    }

    private cmdAnswerWait(o: Readonly<Record<string, unknown>>): void {
      this.cancelAnim();
      this.applyAxisPatch(o);
      if (o['clearMode'] !== false && (o['answerMode'] ?? o['mode']) !== undefined) {
        this.state.mode = 'idle';
      }
      const ans = this.state.answer;
      ans.mode = this.resolveWaitMode(o);
      if (o['multi'] !== undefined) ans.multi = o['multi'] === true;
      const cands = parseCandidatesList(o['candidates']);
      if (cands !== null) ans.candidates = cands;
      if (o['prompt'] !== undefined) ans.prompt = text(o['prompt']);
      if (o['reset'] !== false) {
        ans.points = [];
        ans.interval =
          ans.mode === 'interval'
            ? { dir: 'right', a: null, b: null, aOpen: true, bOpen: true }
            : null;
      }
      ans.locked = false;
      ans.check = null;
      ans.reveal = null;
      this.renderStatic();
    }

    private unwrapAnswerValue(v: unknown): unknown {
      if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
        const rec = record(v);
        if (rec['value'] !== undefined) return rec['value'];
      }
      return v;
    }

    private cmdAnswerShow(v: unknown): void {
      const val = this.unwrapAnswerValue(v);
      const parsedIv = typeof val === 'string' ? parseIntervalString(val) : null;
      if (parsedIv !== null) {
        this.state.answer.mode = 'interval';
        this.state.answer.interval = canonicalToEditableInterval(parsedIv);
      } else {
        this.state.answer.mode = 'points';
        this.state.answer.points = util
          .list(val)
          .map(Number)
          .filter(Number.isFinite)
          .sort((a, b) => a - b);
      }
      this.state.answer.check = true;
      this.cue('pop');
      this.renderStatic();
    }

    private cmdAnswerLock(locked: boolean): void {
      this.state.answer.locked = locked;
      this.renderStatic();
    }

    private cmdAnswerClear(): void {
      this.state.answer.points = [];
      this.state.answer.interval =
        this.state.answer.mode === 'interval'
          ? { dir: 'right', a: null, b: null, aOpen: true, bOpen: true }
          : null;
      this.state.answer.check = null;
      this.state.answer.reveal = null;
      this.renderStatic();
    }

    private cmdAnswerCheck(v: unknown, hurry: boolean, right: unknown): void {
      let verdict: boolean | null = typeof right === 'boolean' ? right : null;
      if (verdict === null) {
        if (typeof v === 'boolean') verdict = v;
        else if (typeof record(v)['right'] === 'boolean') verdict = record(v)['right'] as boolean;
      }
      this.state.answer.check = verdict;
      if (!hurry && typeof verdict === 'boolean') this.chime(verdict ? 'right' : 'wrong');
      this.renderStatic();
    }

    private cmdAnswerReveal(v: unknown): void {
      const val = this.unwrapAnswerValue(v);
      const parsedIv = typeof val === 'string' ? parseIntervalString(val) : null;
      if (parsedIv !== null) {
        this.state.answer.reveal = { kind: 'interval', iv: parsedIv };
      } else {
        this.state.answer.reveal = {
          kind: 'points',
          values: util
            .list(val)
            .map(Number)
            .filter(Number.isFinite)
            .sort((a, b) => a - b),
        };
      }
      this.cue('branch');
      this.renderStatic();
    }

    private emitAnswer(): void {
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
        const iv = editableToCanonicalInterval(a.interval);
        if (iv === null) {
          this.emit({ name: 'answer.taken' });
          return;
        }
        this.emit({ name: 'answer.given', value: formatCanonicalInterval(iv) });
      }
    }

    private normalizeSegmentOrder(ed: NlEditableInterval): void {
      if (ed.a === null || ed.b === null || ed.a <= ed.b) return;
      [ed.a, ed.b] = [ed.b, ed.a];
      [ed.aOpen, ed.bOpen] = [ed.bOpen, ed.aOpen];
    }

    private tapSegmentTick(ed: NlEditableInterval, val: number): void {
      if (ed.a === null) {
        ed.a = val;
        return;
      }
      if (Math.abs(ed.a - val) < 1e-6) {
        ed.aOpen = !ed.aOpen;
        return;
      }
      if (ed.b === null) {
        ed.b = val;
        this.normalizeSegmentOrder(ed);
        return;
      }
      if (Math.abs(ed.b - val) < 1e-6) {
        ed.bOpen = !ed.bOpen;
        return;
      }
      if (Math.abs(val - ed.a) <= Math.abs(val - ed.b)) ed.a = val;
      else ed.b = val;
      this.normalizeSegmentOrder(ed);
    }

    private tapPointAnswer(val: number): void {
      const a = this.state.answer;
      const idx = a.points.findIndex((p) => Math.abs(p - val) < 1e-6);
      if (!a.multi) {
        a.points = idx >= 0 ? [] : [val];
        return;
      }
      if (idx >= 0) a.points.splice(idx, 1);
      else a.points.push(val);
      a.points.sort((x, y) => x - y);
    }

    /** In lecture mode, multi-step selection waits for an explicit confirm click before emitting. */
    private needsConfirm(): boolean {
      const a = this.state.answer;
      return !this.practiceMode && ((a.mode === 'points' && a.multi) || a.mode === 'interval');
    }

    private tapCandidateTick(val: number): void {
      const a = this.state.answer;
      if (a.locked || a.mode === 'none') return;
      a.check = null;
      if (a.mode === 'points') {
        this.tapPointAnswer(val);
      } else {
        a.interval ??= { dir: 'right', a: null, b: null, aOpen: true, bOpen: true };
        if (a.interval.dir === 'segment') this.tapSegmentTick(a.interval, val);
        else if (a.interval.a !== null && Math.abs(a.interval.a - val) < 1e-6)
          a.interval.aOpen = !a.interval.aOpen;
        else a.interval.a = val;
      }
      this.cue('tick');
      this.renderStatic();
      if (!this.needsConfirm()) this.emitAnswer();
    }

    private toggleEndpointOpen(which: 'a' | 'b'): void {
      const a = this.state.answer;
      if (a.locked || a.mode !== 'interval' || a.interval === null) return;
      a.check = null;
      if (which === 'b') a.interval.bOpen = !a.interval.bOpen;
      else a.interval.aOpen = !a.interval.aOpen;
      this.cue('tick');
      this.renderStatic();
      if (!this.needsConfirm()) this.emitAnswer();
    }

    private setIntervalDir(dir: NlIntervalDir): void {
      const a = this.state.answer;
      if (a.locked || a.mode !== 'interval') return;
      a.check = null;
      if (a.interval === null) a.interval = { dir, a: null, b: null, aOpen: true, bOpen: true };
      else {
        a.interval.dir = dir;
        if (dir !== 'segment') a.interval.b = null;
      }
      this.cue('tick');
      this.renderStatic();
      if (!this.needsConfirm()) this.emitAnswer();
    }

    private keyStep(key: string): number {
      const steps: Partial<Record<string, number>> = {
        ArrowRight: 1,
        ArrowUp: 1,
        ArrowLeft: -1,
        ArrowDown: -1,
      };
      return steps[key] ?? 0;
    }

    private activateFocusedControl(ev: KeyboardEvent): void {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      const active = document.activeElement;
      if (active?.classList.contains('lg-nl-endpoint-btn') === true) {
        ev.preventDefault();
        const which = active.getAttribute('data-endpoint') === 'b' ? 'b' : 'a';
        this.toggleEndpointOpen(which);
        this.svg
          .querySelector<SVGElement>(`.lg-nl-endpoint-btn[data-endpoint="${which}"]`)
          ?.focus();
        return;
      }
      if (active?.classList.contains('lg-nl-hit-group') !== true) return;
      ev.preventDefault();
      const v = Number(active.getAttribute('data-cand'));
      if (Number.isFinite(v)) this.tapCandidateTick(v);
    }

    private handleKey(ev: KeyboardEvent): void {
      const a = this.state.answer;
      if (a.locked || a.mode === 'none') return;
      if (ev.target instanceof Element && ev.target.closest('.lg-nl-btn') !== null) return;
      const cands = this.answerCandidates();
      if (cands.length === 0) return;
      const step = this.keyStep(ev.key);
      if (step !== 0) {
        ev.preventDefault();
        this.focusIndex = (this.focusIndex + step + cands.length) % cands.length;
        this.focusTickNode(cands[this.focusIndex]);
        return;
      }
      this.activateFocusedControl(ev);
    }

    private focusTickNode(val: number): void {
      const el = this.svg.querySelector<SVGElement>(
        `.lg-nl-hit-group[data-cand="${canonNum(val)}"]`,
      );
      el?.focus();
    }

    /* ---------------- Top-Level Rendering ---------------- */

    /** Lightweight 60fps animation frame update skipping header, caption, controls and fitScale reflow. */
    private renderFrame(): void {
      this.renderTelemetry();
      this.renderSvg();
    }

    private renderStatic(): void {
      const s = this.state;
      this.root.classList.toggle('is-spotlight', s.spotlight);

      this.titleEl.replaceChildren();
      if (s.title !== '') writeMath(this.titleEl, s.title);
      this.titleEl.hidden = s.title === '';
      this.badgeEl.textContent = s.badge;
      this.badgeEl.hidden = s.badge === '';
      this.headEl.hidden = s.title === '' && s.badge === '';

      this.renderTelemetry();
      this.renderSvg();
      this.renderControls();

      this.captionEl.replaceChildren();
      if (s.caption !== '') {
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

    private renderBoundaryTelemetry(b: NlBoundaryState): void {
      const ints = this.activeBoundaryIntegers(b);
      const row = element('div', 'lg-nl-meter-row');
      row.append(
        element('span', `lg-nl-chip tone-${b.tone}`, `${b.label} = ${fmtNum(b.currentAt, 2)}`),
        element(
          'span',
          'lg-nl-chip tone-blue',
          b.currentOpen ? '○ 空心 (不含端点)' : '● 实心 (包含端点)',
        ),
        element(
          'span',
          'lg-nl-chip tone-good',
          `整数解 ${ints.length} 个${ints.length > 0 ? `：{${ints.join(', ')}}` : ''}`,
        ),
      );
      this.telemetryEl.append(row);
    }

    private renderRollTelemetry(ro: NlRollState): void {
      const done = Math.floor(ro.stepPos + 0.02);
      const row = element('div', 'lg-nl-meter-row');
      row.append(element('span', 'lg-nl-chip tone-blue', `已滚动 ${done} / ${ro.steps} 步`));
      if (ro.showPeriod)
        row.append(element('span', 'lg-nl-chip tone-amber', `周期 T = ${ro.sides}`));
      row.append(
        element(
          'span',
          'lg-nl-chip tone-teal',
          `刻度 ${fmtNum(ro.startAt + (done + 1) * ro.stepLen)} 对应顶点 ${ro.vertices[(done + 1) % ro.sides]}`,
        ),
      );
      this.telemetryEl.append(row);
    }

    private renderFoldTelemetry(fl: NlFoldState): void {
      const row = element('div', 'lg-nl-meter-row');
      row.append(
        element('span', 'lg-nl-chip tone-amber', `折痕中心 c = ${fmtNum(fl.center)}`),
        element('span', 'lg-nl-chip tone-teal', '对称两点到折痕距离相等'),
      );
      this.telemetryEl.append(row);
    }

    private renderTelemetry(): void {
      const s = this.state;
      this.telemetryEl.replaceChildren();
      const renderers: Record<NlMode, () => boolean> = {
        idle: () => false,
        zones: () => false,
        slide: () => {
          if (s.slide?.showMeter !== true) return false;
          renderSlideTelemetry(this.telemetryEl, s.slide, s);
          return true;
        },
        interval: () => {
          const b = s.interval?.boundary ?? null;
          if (b === null) return false;
          this.renderBoundaryTelemetry(b);
          return true;
        },
        motion: () => {
          if (s.motion === null) return false;
          this.renderMotionTelemetry(s.motion);
          return true;
        },
        fold: () => {
          if (s.fold === null) return false;
          this.renderFoldTelemetry(s.fold);
          return true;
        },
        roll: () => {
          if (s.roll === null) return false;
          this.renderRollTelemetry(s.roll);
          return true;
        },
      };
      this.telemetryEl.hidden = !renderers[s.mode]();
    }

    private appendMotionSpeedChip(row: HTMLElement, mo: NlMotionState): void {
      const zones = mo.speedZones ?? [];
      if (zones.length === 0) return;
      const kin =
        mo.movers.length > 0
          ? evalMoverKinematics(mo.movers[0], mo.t, mo)
          : mo.segments.length > 0
            ? evalSegmentKinematics(mo.segments[0], mo.t, mo)
            : null;
      if (kin === null) return;
      const posVal = 'pos' in kin ? kin.pos : kin.mid;
      const activeZone = zones.find((z) => posVal > z.from + 1e-6 && posVal < z.to - 1e-6);
      const tone = activeZone !== undefined ? activeZone.tone : 'blue';
      const txt =
        activeZone !== undefined
          ? `${activeZone.label || `${fmtNum(kin.factor)}×`} · v = ${fmtNum(Math.abs(kin.vel), 2)}`
          : `v = ${fmtNum(Math.abs(kin.vel), 2)}`;
      row.append(element('span', `lg-nl-chip tone-${tone}`, txt));
    }

    private appendMotionBounceChip(row: HTMLElement, mo: NlMotionState): void {
      if (collectMotionBounds(mo).length === 0) return;
      let totalBounces = 0;
      for (const mv of mo.movers) totalBounces += evalMoverKinematics(mv, mo.t, mo).bounces;
      for (const sg of mo.segments) totalBounces += evalSegmentKinematics(sg, mo.t, mo).bounces;
      if (totalBounces > 0) {
        row.append(element('span', 'lg-nl-chip tone-amber', `折返 ${totalBounces}`));
      }
    }

    private renderMotionTelemetry(mo: NlMotionState): void {
      const row = element('div', 'lg-nl-meter-row');
      row.append(element('span', 'lg-nl-chip tone-blue', `t = ${fmtNum(mo.t, 2)} s`));
      const span = liveDistSpan(mo, mo.t);
      if (span !== null) {
        const lbl = span.ld.label || `${span.ld.from}${span.ld.to}`;
        row.append(element('span', 'lg-nl-chip tone-teal', `${lbl} = ${fmtNum(span.dist, 2)}`));
      }
      if (mo.countIntegers === true && mo.hideCount !== true && mo.segments.length > 0) {
        const kin = evalSegmentKinematics(mo.segments[0], mo.t, mo);
        const ints = coveredIntegers(kin.a, kin.b);
        const cls = segmentEndpointsOnInt(kin.a, kin.b)
          ? 'lg-nl-chip tone-good'
          : 'lg-nl-chip tone-amber';
        row.append(element('span', cls, `整点：${ints.length}`));
      }
      this.appendMotionSpeedChip(row, mo);
      this.appendMotionBounceChip(row, mo);
      if (mo.freezes.length > 0) {
        const capCount = mo.freezes.filter((f) => f.captured).length;
        const cls =
          capCount === mo.freezes.length ? 'lg-nl-chip tone-good' : 'lg-nl-chip tone-amber';
        row.append(element('span', cls, `已定格 ${capCount} / ${mo.freezes.length} 解`));
      }
      this.telemetryEl.append(row);
    }

    private renderSvg(): void {
      const s = this.state;
      const m = this.layoutMetrics();
      this.svg.setAttribute('viewBox', `0 0 ${VB_W} ${m.vbH}`);
      this.svg.setAttribute('role', s.answer.mode !== 'none' ? 'group' : 'img');
      this.svg.replaceChildren();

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

      const ctx: SvgCtx = {
        svg: this.svg,
        defs,
        uid: this.uid,
        state: s,
        m,
        mapX: (val) => this.mapX(val),
        clampX: (val) => this.clampX(val),
        unitPx: () => this.unitPx(),
        ticks: () => this.resolveTicks(),
        candidates: () => this.answerCandidates(),
        boundaryInts: (b) => this.activeBoundaryIntegers(b),
        onTickTap: (tk) => {
          this.cue('tick');
          this.emit({ name: 'axis.tap', at: tk.at, label: tk.label });
        },
        onCandTap: (val) => this.tapCandidateTick(val),
        onEndpointToggle: (which) => this.toggleEndpointOpen(which),
      };

      this.renderSvgBackdrop(ctx);
      renderBaseAxis(ctx);
      if (s.distances.length > 0) renderDistancesLayer(ctx);
      this.renderActiveModeLayer(ctx);
      renderPointFxLayer(ctx);
      if (s.answer.mode !== 'none' || s.answer.reveal !== null) renderAnswerLayer(ctx);
    }

    private renderSvgBackdrop(ctx: SvgCtx): void {
      const s = this.state;
      if (s.mode === 'zones' && s.zones !== null) renderZonesLayer(ctx, s.zones);
      if (s.mode !== 'motion' || s.motion === null) return;
      renderMotionFreezeLanes(ctx, s.motion);
      if ((s.motion.speedZones?.length ?? 0) > 0) renderMotionSpeedZones(ctx, s.motion);
    }

    private renderActiveModeLayer(ctx: SvgCtx): void {
      const s = this.state;
      const drawers: Partial<Record<NlMode, () => void>> = {
        interval: () => {
          if (s.interval !== null) renderIntervalLayer(ctx, s.interval);
        },
        slide: () => {
          if (s.slide !== null) renderSlideLayer(ctx, s.slide);
        },
        motion: () => {
          if (s.motion !== null) renderMotionLiveLayer(ctx, s.motion);
        },
        fold: () => {
          if (s.fold !== null) renderFoldLayer(ctx, s.fold);
        },
        roll: () => {
          if (s.roll !== null) renderRollLayer(ctx, s.roll);
        },
      };
      drawers[s.mode]?.();
    }

    private renderControls(): void {
      const a = this.state.answer;
      this.controlsEl.replaceChildren();
      if (a.mode === 'none') {
        this.controlsEl.hidden = true;
        return;
      }
      this.controlsEl.hidden = false;

      const top = element('div', 'lg-nl-ctrl-top');
      const promptEl = element('div', 'lg-nl-prompt');
      const fallback =
        a.mode === 'points'
          ? a.multi
            ? '点击数轴上的点标出所有解：'
            : '点击数轴上的点作答：'
          : '点击数轴选端点，切换空/实心与方向：';
      writeMath(promptEl, a.prompt || fallback);
      const readoutCls =
        a.check === true
          ? 'lg-nl-ans-readout is-right'
          : a.check === false
            ? 'lg-nl-ans-readout is-wrong'
            : 'lg-nl-ans-readout';
      top.append(promptEl, element('span', readoutCls, formatAnswerReadout(a)));
      this.controlsEl.append(top);

      const row = element('div', 'lg-nl-btn-row');
      if (a.mode === 'points') this.fillPointButtons(row);
      else this.fillIntervalButtons(row);
      this.controlsEl.append(row);

      if (a.reveal !== null) {
        const revText =
          a.reveal.kind === 'interval'
            ? `参考正解：${formatInequalityText(a.reveal.iv)}  （${formatCanonicalInterval(a.reveal.iv)}）`
            : `参考正解：x = ${a.reveal.values.map((v) => fmtNum(v)).join(' 或 ')}`;
        this.controlsEl.append(element('div', 'lg-nl-reveal-bar', revText));
      }
    }

    private appendConfirmButton(row: HTMLElement, label: string, ready: boolean): void {
      if (!this.needsConfirm()) return;
      const btn = element('button', 'lg-nl-btn lg-nl-btn-confirm', label);
      btn.type = 'button';
      btn.dataset['confirmAnswer'] = '1';
      btn.disabled = this.state.answer.locked || !ready;
      btn.addEventListener('click', () => this.emitAnswer());
      row.append(btn);
    }

    private fillPointButtons(row: HTMLElement): void {
      const a = this.state.answer;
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
        if (!this.needsConfirm()) this.emitAnswer();
      });
      row.append(clearBtn);
      this.appendConfirmButton(row, '确认所选', a.points.length > 0);
    }

    private appendEndpointButtons(row: HTMLElement, ed: NlEditableInterval, locked: boolean): void {
      if (ed.dir === 'segment') {
        row.append(
          makeOpenBtn('左端点：', ed.aOpen, locked || ed.a === null, () =>
            this.toggleEndpointOpen('a'),
          ),
          makeOpenBtn('右端点：', ed.bOpen, locked || ed.b === null, () =>
            this.toggleEndpointOpen('b'),
          ),
        );
        return;
      }
      row.append(
        makeOpenBtn('端点：', ed.aOpen, locked || ed.a === null, () =>
          this.toggleEndpointOpen('a'),
        ),
      );
    }

    private fillIntervalButtons(row: HTMLElement): void {
      const a = this.state.answer;
      const ed: NlEditableInterval = a.interval ?? {
        dir: 'right',
        a: null,
        b: null,
        aOpen: true,
        bOpen: true,
      };
      const dirs: ReadonlyArray<{ readonly id: NlIntervalDir; readonly label: string }> = [
        { id: 'left', label: '← 向左射线' },
        { id: 'right', label: '→ 向右射线' },
        { id: 'segment', label: '↔ 两端点区间' },
      ];
      for (const d of dirs) {
        const btn = element(
          'button',
          ed.dir === d.id ? 'lg-nl-btn is-active' : 'lg-nl-btn',
          d.label,
        );
        btn.type = 'button';
        btn.disabled = a.locked;
        btn.addEventListener('click', () => this.setIntervalDir(d.id));
        row.append(btn);
      }
      this.appendEndpointButtons(row, ed, a.locked);
      const clearBtn = element('button', 'lg-nl-btn is-ghost', '清空');
      clearBtn.type = 'button';
      clearBtn.disabled = a.locked || ed.a === null;
      clearBtn.addEventListener('click', () => {
        this.state.answer.interval = { dir: ed.dir, a: null, b: null, aOpen: true, bOpen: true };
        this.state.answer.check = null;
        this.renderStatic();
        if (!this.needsConfirm()) this.emitAnswer();
      });
      row.append(clearBtn);
      this.appendConfirmButton(row, '确认区间', editableToCanonicalInterval(ed) !== null);
    }
  }

  LessonComponents.register('number-line', {
    interfaces: ['axis', 'answer', 'point', 'strike', 'positions'],
    fluid: true,
    create: (host, input, env) => new NumberLine(host, input, env),
  });
}
