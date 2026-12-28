// SegmentBoard (logic/segment-board): unified 1D segment, polyline, folded-rope,
// and multi-scale tick deduction board. Supports four cohesive modes:
//   - line     : line/ray/segment endpoints & extension arrows, multi-point
//                counting sweep (segment.count), proportional k-ratio division
//                (segment.divide), and multi-position ghosts (segment.ghost)
//   - polyline : multi-segment bent polyline straightening around bend vertices
//                at 60fps (segment.unfold) to reveal midpoints / evenly spaced
//                markers without double-counting corners
//   - ropeFold : 1D folded rope with scissors cut rotating 180deg around the
//                chosen fold end at 60fps (segment.unfold) to show single-layer
//                segments and the double-layer merged segment
//   - ticks    : ruler/stick stamping multiple equal-division tick groups
//                sequentially (segment.overlay) and flashing overlapping ticks
//                for inclusion-exclusion deduplication
//
// Interfaces: segment, point, positions.
//   segment.load / segment.set / segment.count / segment.divide /
//   segment.ghost / segment.unfold / segment.overlay
//   point.highlight / point.spotlight / point.clear
//   positions.rect
// Events: { name: 'segment.tap', id } (silent in practice mode).
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  type SbTone = 'blue' | 'amber' | 'teal' | 'good' | 'wrong' | 'purple' | 'ink';
  type SbKind = 'line' | 'polyline' | 'ropeFold' | 'ticks';
  type SbLineStyle = 'segment' | 'ray-right' | 'ray-left' | 'line';
  type SbSide = 'top' | 'bottom';
  type SbFoldEnd = 'left' | 'right';

  interface SbPalette {
    readonly stroke: string;
    readonly fill: string;
    readonly glow: string;
    readonly ink: string;
  }

  interface SbPoint {
    readonly id: string;
    readonly pos: number;
    readonly label: unknown;
    readonly tone: SbTone;
    readonly style: string;
    readonly below: boolean;
  }

  interface SbBrace {
    readonly id: string;
    readonly from: number;
    readonly to: number;
    readonly label: unknown;
    readonly side: SbSide;
    readonly level: number;
    readonly tone: SbTone;
    readonly dashed: boolean;
  }

  interface SbGhost {
    readonly id: string;
    readonly pos: number;
    readonly label: unknown;
    readonly tone: SbTone;
    readonly spanFrom: number | null;
    readonly spanTo: number | null;
    readonly spanLabel: unknown;
    readonly braceFrom: number | null;
    readonly braceTo: number | null;
    readonly braceLabel: unknown;
    readonly side: SbSide;
    readonly level: number;
    readonly midPos: number | null;
    readonly midLabel: unknown;
    revealed: boolean;
    progress: number;
    justPopped: boolean;
  }

  interface SbCountPair {
    readonly id: string;
    readonly fromId: string;
    readonly toId: string;
    readonly fromPos: number;
    readonly toPos: number;
    readonly groupIdx: number;
    readonly groupLabel?: string;
    readonly tone: SbTone;
    readonly label: unknown;
  }

  interface SbCountState {
    readonly pairs: SbCountPair[];
    progress: number;
    activeIndex: number;
  }

  interface SbDividePart {
    readonly id: string;
    readonly ratio: number;
    readonly label: unknown;
    readonly tone: SbTone;
  }

  interface SbTotalBrace {
    readonly id: string;
    readonly label: unknown;
    readonly side: SbSide;
    readonly level: number;
    readonly tone: SbTone;
  }

  interface SbDivideState {
    readonly from: number;
    readonly to: number;
    readonly unitVar: string;
    readonly side: SbSide;
    readonly totalRatio: number;
    readonly parts: SbDividePart[];
    readonly showUnitNotches: boolean;
    readonly totalBrace: SbTotalBrace | null;
    progress: number;
  }

  interface SbProbe {
    readonly pos: number;
    readonly tone: SbTone;
  }

  interface SbPolySeg {
    readonly id: string;
    readonly length: number;
    readonly angleDeg: number;
    readonly label: unknown;
    readonly tone: SbTone;
  }

  interface SbPolyVertex {
    readonly id: string;
    readonly label: unknown;
    readonly tone: SbTone;
  }

  interface SbPolyMarker {
    readonly id: string;
    readonly dist: number;
    readonly label: unknown;
    readonly tone: SbTone;
    readonly kind: string;
    readonly side: SbSide;
  }

  interface SbStraightBrace {
    readonly id: string;
    readonly fromDist: number;
    readonly toDist: number;
    readonly label: unknown;
    readonly side: SbSide;
    readonly level: number;
    readonly tone: SbTone;
  }

  interface SbRopeState {
    readonly totalLength: number;
    readonly upperLen: number;
    readonly lowerLen: number;
    readonly foldEnd: SbFoldEnd;
    readonly cutAt: number;
    readonly showScissors: boolean;
    readonly pieceLabels: unknown[];
    unfoldProgress: number;
  }

  interface SbTickGroup {
    readonly id: string;
    readonly divisions: number;
    readonly label: unknown;
    readonly tone: SbTone;
    readonly showFractions: boolean;
  }

  interface SbTicksState {
    readonly length: number;
    readonly barLabel: string;
    groups: SbTickGroup[];
    readonly showEndpoints: boolean;
    showSegments: boolean;
    dedupe: boolean;
    overlayProgress: number;
  }

  interface SbState {
    kind: SbKind;
    title: string;
    badge: string;
    readout: unknown;
    readoutTone: SbTone;
    caption: unknown;
    unit: string;
    lineStyle: SbLineStyle;
    min: number | null;
    max: number | null;
    points: SbPoint[];
    braces: SbBrace[];
    countState: SbCountState | null;
    divideState: SbDivideState | null;
    ghosts: SbGhost[];
    probe: SbProbe | null;
    segments: SbPolySeg[];
    vertices: SbPolyVertex[];
    markers: SbPolyMarker[];
    straightBraces: SbStraightBrace[];
    showCornerRing: boolean;
    staggerUnfold: boolean;
    unfoldProgress: number;
    rope: SbRopeState;
    ticks: SbTicksState;
    highlighted: string[];
    spotlighted: string[];
  }

  interface SbChipOpts {
    readonly id?: string;
    readonly x: number;
    readonly y: number;
    readonly content: unknown;
    readonly tone?: SbTone;
    readonly variant?: 'pill' | 'tag' | 'plain';
    readonly size?: 'sm';
    readonly ghost?: boolean;
    readonly pop?: boolean;
  }

  interface SbBraceDrawSpec {
    readonly id: string;
    readonly x1: number;
    readonly x2: number;
    readonly side: SbSide;
    readonly level: number;
    readonly label: unknown;
    readonly tone: SbTone;
    readonly dashed: boolean;
    readonly progress?: number;
    readonly ghost?: boolean;
    readonly pop?: boolean;
  }

  interface SbRenderCtx {
    readonly underLayer: SVGGElement;
    readonly mainLayer: SVGGElement;
    readonly fgLayer: SVGGElement;
    readonly state: SbState;
    readonly addChip: (opts: SbChipOpts) => HTMLElement;
    readonly registerTarget: (
      id: string,
      svgGroup: Element | null,
      chipEl: HTMLElement | null,
    ) => void;
  }

  interface Point2D {
    readonly x: number;
    readonly y: number;
  }

  interface SbTickEntry {
    readonly id: string;
    readonly groupId: string;
    readonly groupIdx: number;
    readonly k: number;
    readonly divisions: number;
    readonly frac: number;
    readonly key: number;
    readonly reducedNum: number;
    readonly reducedDen: number;
    readonly tone: SbTone;
  }

  interface SbTickBucket {
    readonly key: number;
    readonly frac: number;
    readonly reducedNum: number;
    readonly reducedDen: number;
    readonly ticks: SbTickEntry[];
  }

  interface SbTickAnalysis {
    readonly groupTicks: SbTickEntry[][];
    readonly overlaps: SbTickBucket[];
    readonly uniqueFracs: number[];
    readonly totalRaw: number;
  }

  interface SbRopePiece {
    readonly id: string;
    readonly len: number;
    readonly tone: SbTone;
    readonly kind: 'single' | 'merged';
    readonly defaultLabel: string;
  }

  const VW = 640;
  const VH = 276;
  const MIN_K = 0.65;
  const DEG2RAD = Math.PI / 180;
  const LINE_LEFT = 76;
  const LINE_RIGHT = 564;
  const LINE_Y = 144;
  const RULER_LEFT = 64;
  const RULER_RIGHT = 576;
  const RULER_Y = 140;
  const RULER_H = 30;

  const util = LessonComponents.util;
  const { element, shape, text, record, writeMath } = TeachPaper;
  const { clamp01, easeOut, easeInOut, lerp, arrowDefs } = AnimKit;

  let instanceCounter = 0;

  const mkPalette = (stroke: string, base: string, pct: number, ink: string): SbPalette => ({
    stroke,
    fill: `color-mix(in srgb, ${base} ${pct}%, var(--th-sheet-a))`,
    glow: `color-mix(in srgb, ${base} 28%, transparent)`,
    ink,
  });

  const TONE: Readonly<Record<SbTone, SbPalette>> = {
    blue: mkPalette('var(--th-accent)', 'var(--th-accent)', 18, 'var(--th-accent-ink)'),
    amber: mkPalette('var(--th-alert)', 'var(--th-alert)', 22, 'var(--th-ink-strong)'),
    teal: mkPalette('var(--th-wood-a)', 'var(--th-wood-a)', 18, 'var(--th-wood-b)'),
    good: mkPalette('var(--th-glass-right)', 'var(--th-glass-right)', 18, 'var(--th-glass-right)'),
    wrong: mkPalette('var(--th-wrong)', 'var(--th-wrong)', 15, 'var(--th-wrong)'),
    purple: mkPalette(
      'color-mix(in srgb, var(--th-frame-glow-b) 84%, var(--th-accent-ink))',
      'var(--th-frame-glow-b)',
      18,
      'color-mix(in srgb, var(--th-frame-glow-b) 70%, var(--th-ink-strong))',
    ),
    ink: mkPalette('var(--th-ink-strong)', 'var(--th-staff)', 14, 'var(--th-ink-strong)'),
  };
  const TONE_CYCLE: readonly SbTone[] = ['blue', 'teal', 'amber', 'purple', 'good'];

  const isTone = (s: string): s is SbTone => Object.hasOwn(TONE, s);
  const toneOf = (raw: unknown, fallback: SbTone = 'blue'): SbTone => {
    const s = text(raw);
    return isTone(s) ? s : fallback;
  };
  const toneStyle = (raw: SbTone): SbPalette => TONE[raw];
  const cycleTone = (idx: number): SbTone => TONE_CYCLE[idx % TONE_CYCLE.length];
  const numOf = (raw: unknown, fallback = 0): number =>
    Number.isFinite(Number(raw)) ? Number(raw) : fallback;
  const gcd = (a: number, b: number): number => {
    let x = Math.abs(Math.round(a));
    let y = Math.abs(Math.round(b));
    while (y !== 0) {
      const t = x % y;
      x = y;
      y = t;
    }
    return x || 1;
  };
  const optNum = (raw: unknown): number | null => {
    if (raw === null || raw === undefined) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };
  const clamp = (val: number, min: number, max: number): number =>
    val < min ? min : val > max ? max : val;
  const f1 = (val: number): string => val.toFixed(1);
  const fmt = (val: number, places = 2): string =>
    String(Number((Math.abs(val) < 1e-9 ? 0 : val).toFixed(places)));

  const contentKey = (value: unknown): string => {
    if (value === undefined || value === null || value === '') return '';
    if (typeof value !== 'object') return `s:${text(value)}`;
    const rec = record(value);
    const tex = text(rec['tex']);
    return tex !== '' ? `m:${tex}` : `p:${text(rec['text'])}`;
  };

  const isKind = (s: string): s is SbKind =>
    s === 'line' || s === 'polyline' || s === 'ropeFold' || s === 'ticks';
  const isLineStyle = (s: string): s is SbLineStyle =>
    s === 'segment' || s === 'ray-right' || s === 'ray-left' || s === 'line';
  const sideOf = (raw: unknown, fallback: SbSide): SbSide => {
    const s = text(raw);
    return s === 'top' || s === 'bottom' ? s : fallback;
  };
  const levelOf = (raw: unknown): number => clamp(Math.round(numOf(raw, 0)), 0, 1);

  /** Builds a smooth symmetric horizontal curly brace between x1 and x2 at baseline y. */
  const horizBracePath = (x1: number, x2: number, y: number, dirY: number): string => {
    const ax = Math.min(x1, x2);
    const bx = Math.max(x1, x2);
    const dx = bx - ax;
    if (dx < 8) return '';
    const mx = (ax + bx) / 2;
    const d = Math.min(12, dx * 0.24);
    const ny = dirY < 0 ? -1 : 1;
    const yMid = f1(y + ny * d * 0.52);
    const yTip = f1(y + ny * d);
    const y0 = f1(y);
    return (
      `M ${f1(ax)} ${y0} Q ${f1(ax)} ${yMid} ${f1(ax + dx * 0.14)} ${yMid}` +
      ` L ${f1(mx - dx * 0.08)} ${yMid} Q ${f1(mx)} ${yMid} ${f1(mx)} ${yTip}` +
      ` Q ${f1(mx)} ${yMid} ${f1(mx + dx * 0.08)} ${yMid}` +
      ` L ${f1(bx - dx * 0.14)} ${yMid} Q ${f1(bx)} ${yMid} ${f1(bx)} ${y0}`
    );
  };

  /** Builds a triangular arrowhead pointing left (-1) or right (+1). */
  const extArrowPoints = (tipX: number, y: number, dir: 1 | -1): string => {
    const bx = tipX - dir * 10;
    return `${f1(tipX)},${f1(y)} ${f1(bx)},${f1(y - 5)} ${f1(bx)},${f1(y + 5)}`;
  };

  const diamondPoints = (cx: number, cy: number, r: number): string =>
    `${f1(cx)},${f1(cy - r)} ${f1(cx + r)},${f1(cy)} ${f1(cx)},${f1(cy + r)} ${f1(cx - r)},${f1(cy)}`;

  /* ======================== State Parsers ======================== */

  const defaultState = (): SbState => ({
    kind: 'line',
    title: '',
    badge: '',
    readout: '',
    readoutTone: 'blue',
    caption: '',
    unit: '',
    lineStyle: 'line',
    min: null,
    max: null,
    points: [],
    braces: [],
    countState: null,
    divideState: null,
    ghosts: [],
    probe: null,
    segments: [],
    vertices: [],
    markers: [],
    straightBraces: [],
    showCornerRing: true,
    staggerUnfold: true,
    unfoldProgress: 0,
    rope: {
      totalLength: 24,
      upperLen: 12,
      lowerLen: 12,
      foldEnd: 'right',
      cutAt: 5,
      showScissors: true,
      pieceLabels: [],
      unfoldProgress: 0,
    },
    ticks: {
      length: 1,
      barLabel: '',
      groups: [],
      showEndpoints: true,
      showSegments: true,
      dedupe: true,
      overlayProgress: 1,
    },
    highlighted: [],
    spotlighted: [],
  });

  const parsePoints = (raw: unknown): SbPoint[] =>
    util.list(raw).map((item, idx) => {
      const p = record(item);
      return {
        id: text(p['id']) || `pt-${idx}`,
        pos: numOf(p['pos'], idx),
        label: p['label'] ?? String.fromCharCode(65 + (idx % 26)),
        tone: toneOf(p['tone'], 'ink'),
        style: text(p['style']) || 'solid',
        below: p['below'] !== false,
      };
    });

  const parseBraces = (raw: unknown): SbBrace[] =>
    util.list(raw).map((item, idx) => {
      const b = record(item);
      return {
        id: text(b['id']) || `brace-${idx}`,
        from: numOf(b['from'], 0),
        to: numOf(b['to'], 1),
        label: b['label'] ?? '',
        side: sideOf(b['side'], 'top'),
        level: levelOf(b['level']),
        tone: toneOf(b['tone'], cycleTone(idx)),
        dashed: b['dashed'] === true,
      };
    });

  const parseGhosts = (raw: unknown, offset = 0): SbGhost[] =>
    util.list(raw).map((item, idx) => {
      const g = record(item);
      const colorIdx = offset + idx;
      const revealed = g['revealed'] !== false;
      const rawProg = optNum(g['progress']);
      return {
        id: text(g['id']) || `ghost-${colorIdx}`,
        pos: numOf(g['pos'], 0),
        label: g['label'] ?? '',
        tone: toneOf(g['tone'], colorIdx % 2 === 0 ? 'teal' : 'amber'),
        spanFrom: optNum(g['spanFrom']),
        spanTo: optNum(g['spanTo']),
        spanLabel: g['spanLabel'] ?? '',
        braceFrom: optNum(g['braceFrom']),
        braceTo: optNum(g['braceTo']),
        braceLabel: g['braceLabel'] ?? '',
        side: sideOf(g['side'], colorIdx % 2 === 0 ? 'top' : 'bottom'),
        level: levelOf(g['level']),
        midPos: optNum(g['midPos']),
        midLabel: g['midLabel'] ?? '',
        revealed,
        progress: !revealed ? 0 : rawProg !== null ? clamp01(rawProg) : 1,
        justPopped: false,
      };
    });

  const parsePolylineSegments = (raw: unknown): SbPolySeg[] =>
    util.list(raw).map((item, idx) => {
      const s = record(item);
      return {
        id: text(s['id']) || `seg-${idx}`,
        length: Math.max(1, numOf(s['length'], 10)),
        angleDeg: numOf(s['angleDeg'], idx === 0 ? 0 : -45),
        label: s['label'] ?? '',
        tone: toneOf(s['tone'], cycleTone(idx)),
      };
    });

  const parsePolylineVertices = (raw: unknown, segCount: number): SbPolyVertex[] => {
    const list = util.list(raw);
    const count = Math.max(segCount + 1, list.length);
    return Array.from({ length: count }, (_, idx) => {
      const v = record(list.at(idx));
      return {
        id: text(v['id']) || `v-${idx}`,
        label: v['label'] ?? String.fromCharCode(65 + (idx % 26)),
        tone: toneOf(v['tone'], idx === 0 || idx === count - 1 ? 'ink' : 'amber'),
      };
    });
  };

  const parsePolylineMarkers = (raw: unknown): SbPolyMarker[] =>
    util.list(raw).map((item, idx) => {
      const m = record(item);
      return {
        id: text(m['id']) || `mk-${idx}`,
        dist: Math.max(0, numOf(m['dist'], 0)),
        label: m['label'] ?? '',
        tone: toneOf(m['tone'], m['kind'] === 'mid' ? 'good' : 'amber'),
        kind: text(m['kind']) || 'dot',
        side: sideOf(m['side'], 'top'),
      };
    });

  const parseStraightBraces = (raw: unknown): SbStraightBrace[] =>
    util.list(raw).map((item, idx) => {
      const b = record(item);
      return {
        id: text(b['id']) || `sbrace-${idx}`,
        fromDist: Math.max(0, numOf(b['fromDist'], 0)),
        toDist: Math.max(0, numOf(b['toDist'], 10)),
        label: b['label'] ?? '',
        side: sideOf(b['side'], 'bottom'),
        level: levelOf(b['level']),
        tone: toneOf(b['tone'], cycleTone(idx)),
      };
    });

  const resolveRopeCut = (
    r: Readonly<Record<string, unknown>>,
    prev: SbRopeState,
    dims: { readonly lowerLen: number; readonly upperLen: number; readonly foldEnd: SbFoldEnd },
  ): number => {
    const minOverlap = Math.min(dims.lowerLen, dims.upperLen);
    let cutAt = prev.cutAt;
    if (r['cutAt'] !== undefined) {
      cutAt = numOf(r['cutAt'], prev.cutAt);
    } else if (r['cutFromFold'] !== undefined) {
      const fromFold = numOf(r['cutFromFold'], minOverlap * 0.4);
      cutAt = dims.foldEnd === 'right' ? dims.lowerLen - fromFold : fromFold;
    }
    const loMin = dims.foldEnd === 'right' ? dims.lowerLen - minOverlap + 0.5 : 0.5;
    const hiMax = dims.foldEnd === 'right' ? dims.lowerLen - 0.5 : minOverlap - 0.5;
    return clamp(cutAt, Math.min(loMin, hiMax), Math.max(loMin, hiMax));
  };

  const resolveRopeLen = (
    r: Readonly<Record<string, unknown>>,
    prev: SbRopeState,
  ): { readonly lowerLen: number; readonly upperLen: number } => {
    const totalIn =
      r['totalLength'] !== undefined
        ? Math.max(2, numOf(r['totalLength'], prev.totalLength))
        : null;
    const lowerLen =
      r['lowerLen'] !== undefined
        ? Math.max(2, numOf(r['lowerLen'], prev.lowerLen))
        : (totalIn ?? prev.lowerLen * 2) / 2;
    const upperLen =
      r['upperLen'] !== undefined
        ? Math.max(2, numOf(r['upperLen'], prev.upperLen))
        : totalIn !== null
          ? Math.max(2, totalIn - lowerLen)
          : prev.upperLen;
    return { lowerLen, upperLen };
  };

  const parseRopeSpec = (raw: unknown, prev: SbRopeState): SbRopeState => {
    const r = record(raw);
    const { lowerLen, upperLen } = resolveRopeLen(r, prev);
    const feStr = text(r['foldEnd']);
    const foldEnd: SbFoldEnd = feStr === 'left' || feStr === 'right' ? feStr : prev.foldEnd;
    const cutAt = resolveRopeCut(r, prev, { lowerLen, upperLen, foldEnd });
    const rawProg = optNum(r['unfoldProgress']);
    return {
      totalLength: upperLen + lowerLen,
      upperLen,
      lowerLen,
      foldEnd,
      cutAt,
      showScissors:
        r['showScissors'] !== undefined ? r['showScissors'] !== false : prev.showScissors,
      pieceLabels: r['pieceLabels'] !== undefined ? util.list(r['pieceLabels']) : prev.pieceLabels,
      unfoldProgress: rawProg !== null ? clamp01(rawProg) : r['unfolded'] === true ? 1 : 0,
    };
  };

  const parseTickGroups = (raw: unknown): SbTickGroup[] =>
    util.list(raw).map((item, idx) => {
      const g = record(item);
      const divs = clamp(Math.round(numOf(g['divisions'], 6)), 2, 36);
      const fallbackTone: SbTone = idx === 0 ? 'blue' : idx === 1 ? 'teal' : 'purple';
      return {
        id: text(g['id']) || `grp-${idx}`,
        divisions: divs,
        label: g['label'] ?? `$${divs}$等分`,
        tone: toneOf(g['tone'], fallbackTone),
        showFractions: g['showFractions'] !== false,
      };
    });

  /* ======================== Helpers for Line Sub-states ======================== */

  const buildExplicitPairs = (
    rawPairs: readonly unknown[],
    chosen: readonly SbPoint[],
    pts: readonly SbPoint[],
  ): SbCountPair[] => {
    const pairs: SbCountPair[] = [];
    for (const raw of rawPairs) {
      const pr = record(raw);
      const fromId = text(pr['from']);
      const toId = text(pr['to']);
      const a = chosen.find((p) => p.id === fromId) ?? pts.find((p) => p.id === fromId);
      const b = chosen.find((p) => p.id === toId) ?? pts.find((p) => p.id === toId);
      if (a === undefined || b === undefined) continue;
      const la = text(a.label).replaceAll('$', '');
      const lb = text(b.label).replaceAll('$', '');
      pairs.push({
        id: text(pr['id']) || `pair-${a.id}-${b.id}`,
        fromId: a.id,
        toId: b.id,
        fromPos: a.pos,
        toPos: b.pos,
        groupIdx: Math.max(0, Math.round(numOf(pr['groupIdx'], 0))),
        tone: toneOf(pr['tone'], cycleTone(pairs.length)),
        label: pr['label'] ?? `$${la}${lb}$`,
      });
    }
    return pairs;
  };

  const buildAllPairs = (chosen: readonly SbPoint[]): SbCountPair[] => {
    const pairs: SbCountPair[] = [];
    for (let i = 0; i < chosen.length; i += 1) {
      const a = chosen[i];
      const la = text(a.label).replaceAll('$', '');
      const tone = cycleTone(i);
      for (let j = i + 1; j < chosen.length; j += 1) {
        const b = chosen[j];
        const lb = text(b.label).replaceAll('$', '');
        pairs.push({
          id: `pair-${a.id}-${b.id}`,
          fromId: a.id,
          toId: b.id,
          fromPos: a.pos,
          toPos: b.pos,
          groupIdx: i,
          groupLabel: la || a.id,
          tone,
          label: `$${la}${lb}$`,
        });
      }
    }
    return pairs;
  };

  const buildCountState = (
    opts: Readonly<Record<string, unknown>>,
    state: SbState,
    progress = 0,
  ): SbCountState => {
    const pts = [...state.points].sort((a, b) => a.pos - b.pos);
    const filterIds = util.list(opts['pointIds']).map(text).filter(Boolean);
    const chosen = filterIds.length >= 2 ? pts.filter((p) => filterIds.includes(p.id)) : pts;
    const pairs = Array.isArray(opts['pairs'])
      ? buildExplicitPairs(opts['pairs'], chosen, pts)
      : buildAllPairs(chosen);
    return {
      pairs,
      progress: clamp01(progress),
      activeIndex: progress >= 1 ? -1 : 0,
    };
  };

  const parseDivideParts = (raw: unknown, unitVar: string): SbDividePart[] =>
    util.list(raw).map((item, idx) => {
      const p = record(item);
      const ratio = Math.max(0.1, numOf(p['ratio'], 1));
      return {
        id: text(p['id']) || `part-${idx}`,
        ratio,
        label: p['label'] ?? `$${fmt(ratio, 1)}${unitVar}$`,
        tone: toneOf(p['tone'], cycleTone(idx)),
      };
    });

  const parseTotalBrace = (
    raw: unknown,
    meta: { readonly totalRatio: number; readonly unitVar: string; readonly side: SbSide },
  ): SbTotalBrace | null => {
    if (raw === undefined || raw === null) return null;
    const tb = record(raw);
    return {
      id: text(tb['id']) || 'div-total',
      label: tb['label'] ?? `$${fmt(meta.totalRatio, 1)}${meta.unitVar}$`,
      side: sideOf(tb['side'], meta.side === 'top' ? 'bottom' : 'top'),
      level: levelOf(tb['level']),
      tone: toneOf(tb['tone'], 'ink'),
    };
  };

  const buildDivideState = (
    opts: Readonly<Record<string, unknown>>,
    state: SbState,
    progress = 0,
  ): SbDivideState => {
    const sorted = [...state.points].sort((a, b) => a.pos - b.pos);
    const from = optNum(opts['from']) ?? sorted.at(0)?.pos ?? 0;
    const to = optNum(opts['to']) ?? sorted.at(-1)?.pos ?? from + 10;
    const unitVar = text(opts['unitVar']) || 'k';
    const parts = parseDivideParts(opts['parts'], unitVar);
    const totalRatio = parts.reduce((sum, p) => sum + p.ratio, 0) || 1;
    const side = sideOf(opts['side'], 'top');
    return {
      from,
      to,
      unitVar,
      side,
      totalRatio,
      parts,
      showUnitNotches: opts['showUnitNotches'] !== false,
      totalBrace: parseTotalBrace(opts['totalBrace'], { totalRatio, unitVar, side }),
      progress: clamp01(progress),
    };
  };

  const parseLineFields = (next: SbState, i: Readonly<Record<string, unknown>>): void => {
    const ls = text(i['lineStyle']);
    next.lineStyle = isLineStyle(ls) ? ls : 'line';
    next.min = optNum(i['min']);
    next.max = optNum(i['max']);
    next.points = parsePoints(i['points']);
    next.braces = parseBraces(i['braces']);
    next.ghosts = parseGhosts(i['ghosts']);
    if (i['divide'] !== undefined && i['divide'] !== null) {
      next.divideState = buildDivideState(record(i['divide']), next, 1);
    }
    if (i['count'] !== undefined && i['count'] !== null) {
      next.countState = buildCountState(record(i['count']), next, 1);
    }
  };

  const parsePolylineFields = (next: SbState, i: Readonly<Record<string, unknown>>): void => {
    next.segments = parsePolylineSegments(i['segments']);
    next.vertices = parsePolylineVertices(i['vertices'], next.segments.length);
    next.markers = parsePolylineMarkers(i['markers']);
    next.straightBraces = parseStraightBraces(i['straightBraces']);
    next.showCornerRing = i['showCornerRing'] !== false;
    next.staggerUnfold = i['stagger'] !== false;
    next.unfoldProgress =
      i['unfoldProgress'] !== undefined
        ? clamp01(numOf(i['unfoldProgress'], 0))
        : i['unfolded'] === true
          ? 1
          : 0;
  };

  const parseTicksFields = (next: SbState, i: Readonly<Record<string, unknown>>): void => {
    const tk = i['ticks'] !== undefined ? record(i['ticks']) : i;
    next.ticks = {
      length: Math.max(1, numOf(tk['length'], 1)),
      barLabel: text(tk['barLabel']),
      groups: parseTickGroups(tk['groups']),
      showEndpoints: tk['showEndpoints'] !== false,
      showSegments: tk['showSegments'] !== false,
      dedupe: tk['dedupe'] !== false,
      overlayProgress:
        tk['overlayProgress'] !== undefined
          ? clamp01(numOf(tk['overlayProgress'], 1))
          : tk['initialEmpty'] === true
            ? 0
            : 1,
    };
  };

  const parseSceneInto = (base: SbState, rawInput: unknown): SbState => {
    const i = record(rawInput);
    const next = defaultState();
    const kindStr = text(i['kind']);
    next.kind = isKind(kindStr) ? kindStr : base.kind;
    next.title = text(i['title']);
    next.badge = text(i['badge']);
    next.readout = i['readout'] ?? '';
    next.readoutTone = toneOf(i['readoutTone'], 'blue');
    next.caption = i['caption'] ?? '';
    next.unit = text(i['unit']);

    if (next.kind === 'line') parseLineFields(next, i);
    else if (next.kind === 'polyline') parsePolylineFields(next, i);
    else if (next.kind === 'ropeFold') {
      next.rope = parseRopeSpec(i['rope'] ?? i, next.rope);
    } else parseTicksFields(next, i);

    next.highlighted = util.list(i['highlighted']).map(text).filter(Boolean);
    next.spotlighted = util.list(i['spotlighted']).map(text).filter(Boolean);
    return next;
  };

  /* ======================== Mode 1: Line Renderer ======================== */

  const collectLinePositions = (state: SbState): number[] => {
    const xs: number[] = [];
    for (const p of state.points) xs.push(p.pos);
    for (const b of state.braces) xs.push(b.from, b.to);
    for (const g of state.ghosts) {
      xs.push(g.pos);
      for (const opt of [g.spanFrom, g.spanTo, g.braceFrom, g.braceTo, g.midPos]) {
        if (opt !== null) xs.push(opt);
      }
    }
    if (state.divideState !== null) xs.push(state.divideState.from, state.divideState.to);
    if (state.probe !== null) xs.push(state.probe.pos);
    return xs;
  };

  const computeLineDomain = (state: SbState): { readonly lo: number; readonly hi: number } => {
    const xs = collectLinePositions(state);
    const dataMin = xs.length > 0 ? Math.min(...xs) : 0;
    const dataMax = xs.length > 0 ? Math.max(...xs) : 10;
    let lo = state.min !== null ? Math.min(state.min, dataMin) : dataMin;
    let hi = state.max !== null ? Math.max(state.max, dataMax) : dataMax;
    if (hi - lo < 1e-6) {
      lo -= 5;
      hi += 5;
    }
    const pad = state.min === null && state.max === null ? (hi - lo) * 0.06 : 0;
    return { lo: lo - pad, hi: hi + pad };
  };

  const makeBraceChip = (
    ctx: SbRenderCtx,
    spec: SbBraceDrawSpec,
    midX: number,
    baseY: number,
  ): HTMLElement | null => {
    if (spec.label === '') return null;
    return ctx.addChip({
      id: spec.id,
      x: midX,
      y: spec.side === 'top' ? baseY - 26 : baseY + 26,
      content: spec.label,
      tone: spec.tone,
      variant: 'pill',
      ...(spec.level > 0 ? { size: 'sm' as const } : {}),
      ghost: spec.ghost === true,
      pop: spec.pop === true,
    });
  };

  const drawBraceWithChip = (ctx: SbRenderCtx, spec: SbBraceDrawSpec): void => {
    const t = easeOut(clamp01(spec.progress ?? 1));
    if (t <= 0.02 || Math.abs(spec.x2 - spec.x1) < 8) return;
    const midX = (spec.x1 + spec.x2) / 2;
    const curX1 = lerp(midX, spec.x1, t);
    const curX2 = lerp(midX, spec.x2, t);
    const isTop = spec.side === 'top';
    const baseY = isTop ? LINE_Y - 18 - spec.level * 42 : LINE_Y + 34 + spec.level * 40;
    const d = horizBracePath(curX1, curX2, baseY, isTop ? -1 : 1);
    if (d === '') return;
    const g = shape('g', { opacity: f1(clamp01(t * 1.35)) });
    g.append(
      shape('path', {
        class: spec.dashed ? 'lg-sb-brace lg-sb-brace-dashed' : 'lg-sb-brace',
        d,
        stroke: toneStyle(spec.tone).stroke,
      }),
      shape('rect', {
        x: Math.min(curX1, curX2),
        y: isTop ? baseY - 22 : baseY - 2,
        width: Math.max(12, Math.abs(curX2 - curX1)),
        height: 24,
        fill: 'transparent',
      }),
    );
    ctx.fgLayer.append(g);
    const chip = t > 0.35 ? makeBraceChip(ctx, spec, midX, baseY) : null;
    ctx.registerTarget(spec.id, g, chip);
  };

  const renderLineExtensions = (ctx: SbRenderCtx, segStart: number, segEnd: number): void => {
    const { lineStyle } = ctx.state;
    if (lineStyle === 'line' || lineStyle === 'ray-left') {
      ctx.mainLayer.append(
        shape('line', { class: 'lg-sb-line-ext', x1: segStart, y1: LINE_Y, x2: 28, y2: LINE_Y }),
        shape('polygon', { class: 'lg-sb-ext-arrow', points: extArrowPoints(20, LINE_Y, -1) }),
      );
    }
    if (lineStyle === 'line' || lineStyle === 'ray-right') {
      ctx.mainLayer.append(
        shape('line', {
          class: 'lg-sb-line-ext',
          x1: segEnd,
          y1: LINE_Y,
          x2: VW - 28,
          y2: LINE_Y,
        }),
        shape('polygon', { class: 'lg-sb-ext-arrow', points: extArrowPoints(VW - 20, LINE_Y, 1) }),
      );
    }
    const x1 = lineStyle === 'segment' ? segStart : Math.min(segStart, LINE_LEFT);
    const x2 = lineStyle === 'segment' ? segEnd : Math.max(segEnd, LINE_RIGHT);
    ctx.mainLayer.append(
      shape('line', { class: 'lg-sb-line-base', x1, y1: LINE_Y, x2, y2: LINE_Y }),
    );
  };

  const renderDivideNotches = (
    ctx: SbRenderCtx,
    dv: SbDivideState,
    mapX: (pos: number) => number,
  ): void => {
    const total = dv.totalRatio;
    if (!dv.showUnitNotches || !Number.isInteger(total) || total < 2 || total > 24) return;
    const span = dv.to - dv.from;
    const maxTicks = Math.floor(total * clamp01(dv.progress * 1.4));
    for (let u = 1; u < Math.min(total, maxTicks + 1); u += 1) {
      const ux = mapX(dv.from + (span * u) / total);
      ctx.mainLayer.append(
        shape('line', {
          class: 'lg-sb-unit-notch',
          x1: ux,
          y1: LINE_Y - 6,
          x2: ux,
          y2: LINE_Y + 6,
        }),
      );
    }
  };

  const renderDividePart = (
    ctx: SbRenderCtx,
    part: SbDividePart,
    geom: {
      readonly x1: number;
      readonly x2: number;
      readonly idx: number;
      readonly localP: number;
      readonly side: SbSide;
    },
  ): void => {
    if (geom.localP <= 0.01) return;
    const st = toneStyle(part.tone);
    const g = shape('g');
    g.append(
      shape('line', {
        class: 'lg-sb-subbar',
        x1: geom.x1,
        y1: LINE_Y,
        x2: lerp(geom.x1, geom.x2, easeOut(geom.localP)),
        y2: LINE_Y,
        stroke: st.stroke,
      }),
    );
    if (geom.idx > 0 && geom.localP > 0.1) {
      g.append(
        shape('circle', {
          class: 'lg-sb-point-dot',
          cx: geom.x1,
          cy: LINE_Y,
          r: 4.6,
          fill: st.stroke,
        }),
      );
    }
    ctx.underLayer.append(g);
    drawBraceWithChip(ctx, {
      id: part.id,
      x1: geom.x1,
      x2: geom.x2,
      side: geom.side,
      level: 0,
      label: part.label,
      tone: part.tone,
      dashed: false,
      progress: geom.localP,
    });
  };

  const renderDivideOverlay = (
    ctx: SbRenderCtx,
    dv: SbDivideState,
    mapX: (pos: number) => number,
  ): void => {
    renderDivideNotches(ctx, dv, mapX);
    const span = dv.to - dv.from;
    const nParts = Math.max(1, dv.parts.length);
    let acc = 0;
    dv.parts.forEach((part, idx) => {
      const pStart = (idx / nParts) * 0.78;
      const localP = clamp01((dv.progress - pStart) / Math.max(0.18, 0.78 / nParts));
      const x1 = mapX(dv.from + (span * acc) / dv.totalRatio);
      const x2 = mapX(dv.from + (span * (acc + part.ratio)) / dv.totalRatio);
      acc += part.ratio;
      renderDividePart(ctx, part, { x1, x2, idx, localP, side: dv.side });
    });
    if (dv.totalBrace !== null && dv.progress > 0.65) {
      drawBraceWithChip(ctx, {
        id: dv.totalBrace.id,
        x1: mapX(dv.from),
        x2: mapX(dv.to),
        side: dv.totalBrace.side,
        level: dv.totalBrace.level,
        label: dv.totalBrace.label,
        tone: dv.totalBrace.tone,
        dashed: false,
        progress: clamp01((dv.progress - 0.65) / 0.35),
      });
    }
  };

  const appendActiveCountAccent = (
    ctx: SbRenderCtx,
    g: SVGGElement,
    pair: SbCountPair,
    geom: {
      readonly x1: number;
      readonly x2: number;
      readonly ctrlX: number;
      readonly archH: number;
      readonly t: number;
      readonly ex: number;
      readonly ey: number;
      readonly stroke: string;
    },
  ): void => {
    g.append(
      shape('line', {
        class: 'lg-sb-subbar',
        x1: geom.x1,
        y1: LINE_Y,
        x2: lerp(geom.x1, geom.x2, geom.t),
        y2: LINE_Y,
        stroke: geom.stroke,
      }),
      shape('circle', {
        class: 'lg-sb-point-dot',
        cx: geom.ex,
        cy: geom.ey,
        r: 4.5,
        fill: geom.stroke,
      }),
    );
    ctx.addChip({
      id: pair.id,
      x: geom.ctrlX,
      y: Math.max(24, LINE_Y - geom.archH * 0.92 - 14),
      content: pair.label,
      tone: pair.tone,
      variant: 'pill',
      size: 'sm',
    });
  };

  const renderCountPair = (
    ctx: SbRenderCtx,
    pair: SbCountPair,
    meta: {
      readonly x1: number;
      readonly x2: number;
      readonly maxSpan: number;
      readonly segP: number;
      readonly isActive: boolean;
    },
  ): void => {
    const archH =
      26 + (Math.abs(pair.toPos - pair.fromPos) / meta.maxSpan) * 78 + pair.groupIdx * 8;
    const ctrlX = (meta.x1 + meta.x2) / 2;
    const ctrlY = LINE_Y - archH * 1.75;
    const t = easeOut(clamp01(meta.segP));
    const qx = lerp(meta.x1, ctrlX, t);
    const qy = lerp(LINE_Y, ctrlY, t);
    const ex = lerp(qx, lerp(ctrlX, meta.x2, t), t);
    const ey = lerp(qy, lerp(ctrlY, LINE_Y, t), t);
    const stroke = toneStyle(pair.tone).stroke;
    const g = shape('g', { opacity: meta.isActive ? '1' : '0.68' });
    g.append(
      shape('path', {
        class: meta.isActive ? 'lg-sb-count-arc lg-sb-count-arc-active' : 'lg-sb-count-arc',
        d: `M ${f1(meta.x1)} ${f1(LINE_Y)} Q ${f1(qx)} ${f1(qy)} ${f1(ex)} ${f1(ey)}`,
        stroke,
      }),
    );
    if (meta.isActive) {
      appendActiveCountAccent(ctx, g, pair, {
        x1: meta.x1,
        x2: meta.x2,
        ctrlX,
        archH,
        t,
        ex,
        ey,
        stroke,
      });
    }
    ctx.underLayer.append(g);
    ctx.registerTarget(pair.id, g, null);
  };

  const renderCountOverlay = (
    ctx: SbRenderCtx,
    cs: SbCountState,
    maxSpan: number,
    mapX: (pos: number) => number,
  ): void => {
    const total = cs.pairs.length;
    const exact = cs.progress * total;
    cs.pairs.forEach((pair, idx) => {
      if (idx > exact) return;
      renderCountPair(ctx, pair, {
        x1: mapX(pair.fromPos),
        x2: mapX(pair.toPos),
        maxSpan,
        segP: exact - idx,
        isActive: cs.progress < 1 && idx === Math.min(total - 1, Math.floor(exact)),
      });
    });
  };

  const appendGhostMidpoint = (
    ctx: SbRenderCtx,
    g: SVGGElement,
    gh: SbGhost,
    mapX: (pos: number) => number,
  ): void => {
    if (gh.midPos === null) return;
    const mx = mapX(gh.midPos);
    g.append(
      shape('polygon', {
        points: diamondPoints(mx, LINE_Y, 6),
        fill: toneStyle(gh.tone).stroke,
        stroke: 'var(--th-sheet-a)',
        'stroke-width': 1.6,
      }),
    );
    if (gh.midLabel !== '') {
      ctx.addChip({
        id: `${gh.id}-mid`,
        x: mx,
        y: LINE_Y + (gh.side === 'top' ? -22 : 22),
        content: gh.midLabel,
        tone: gh.tone,
        variant: 'tag',
        size: 'sm',
        ghost: true,
      });
    }
  };

  const drawGhostBrace = (
    ctx: SbRenderCtx,
    gh: SbGhost,
    t: number,
    mapX: (pos: number) => number,
  ): void => {
    if (gh.braceFrom === null || gh.braceTo === null) return;
    drawBraceWithChip(ctx, {
      id: `${gh.id}-brace`,
      x1: mapX(gh.braceFrom),
      x2: mapX(gh.braceTo),
      side: gh.side,
      level: gh.label !== '' ? gh.level + 1 : gh.level,
      label: gh.braceLabel !== '' ? gh.braceLabel : gh.spanLabel,
      tone: gh.tone,
      dashed: true,
      progress: t,
      ghost: true,
      pop: gh.justPopped,
    });
  };

  const renderLineGhost = (ctx: SbRenderCtx, gh: SbGhost, mapX: (pos: number) => number): void => {
    if (!gh.revealed || gh.progress <= 0.02) return;
    const t = easeOut(gh.progress);
    const gx = mapX(gh.pos);
    const stroke = toneStyle(gh.tone).stroke;
    const g = shape('g', { opacity: f1(clamp01(t * 1.25)) });
    if (gh.spanFrom !== null && gh.spanTo !== null) {
      const sx1 = mapX(gh.spanFrom);
      g.append(
        shape('line', {
          class: 'lg-sb-ghost-bar',
          x1: sx1,
          y1: LINE_Y,
          x2: lerp(sx1, mapX(gh.spanTo), t),
          y2: LINE_Y,
          stroke,
        }),
      );
    }
    const pinDir = gh.side === 'top' ? -1 : 1;
    g.append(
      shape('line', {
        class: 'lg-sb-ghost-pin',
        x1: gx,
        y1: LINE_Y,
        x2: gx,
        y2: lerp(LINE_Y, LINE_Y + pinDir * (22 + gh.level * 12), t),
        stroke,
      }),
      shape('circle', { class: 'lg-sb-ghost-dot', cx: gx, cy: LINE_Y, r: 6.2, stroke }),
    );
    if (t > 0.45) appendGhostMidpoint(ctx, g, gh, mapX);
    ctx.fgLayer.append(g);
    const labelChip =
      gh.label !== ''
        ? ctx.addChip({
            id: gh.id,
            x: gx,
            y: LINE_Y + pinDir * (32 + gh.level * 12),
            content: gh.label,
            tone: gh.tone,
            variant: 'pill',
            ghost: true,
            pop: gh.justPopped,
          })
        : null;
    ctx.registerTarget(gh.id, g, labelChip);
    drawGhostBrace(ctx, gh, t, mapX);
  };

  const renderLinePoint = (ctx: SbRenderCtx, p: SbPoint, mapX: (pos: number) => number): void => {
    const px = mapX(p.pos);
    const st = toneStyle(p.tone);
    const g = shape('g');
    if (p.style === 'open') {
      g.append(
        shape('circle', { class: 'lg-sb-point-open', cx: px, cy: LINE_Y, r: 6, stroke: st.stroke }),
      );
    } else if (p.style === 'mid') {
      g.append(
        shape('polygon', {
          points: diamondPoints(px, LINE_Y, 7),
          fill: st.stroke,
          stroke: 'var(--th-sheet-a)',
          'stroke-width': 2,
        }),
      );
    } else {
      g.append(
        shape('circle', { class: 'lg-sb-point-dot', cx: px, cy: LINE_Y, r: 6, fill: st.stroke }),
      );
    }
    g.append(shape('circle', { cx: px, cy: LINE_Y, r: 14, fill: 'transparent' }));
    ctx.fgLayer.append(g);
    const chip =
      p.label !== ''
        ? ctx.addChip({
            id: p.id,
            x: px,
            y: p.below ? LINE_Y + 21 : LINE_Y - 21,
            content: p.label,
            ...(p.tone === 'ink' ? {} : { tone: p.tone }),
            variant: 'plain',
          })
        : null;
    ctx.registerTarget(p.id, g, chip);
  };

  const renderLineScene = (ctx: SbRenderCtx): void => {
    const { state } = ctx;
    const { lo, hi } = computeLineDomain(state);
    const mapX = (pos: number): number =>
      LINE_LEFT + ((pos - lo) / (hi - lo)) * (LINE_RIGHT - LINE_LEFT);
    const ptsSorted = [...state.points].sort((a, b) => a.pos - b.pos);
    const segStart = ptsSorted.length > 0 ? mapX(ptsSorted[0].pos) : LINE_LEFT;
    const segEnd = ptsSorted.length > 0 ? mapX(ptsSorted[ptsSorted.length - 1].pos) : LINE_RIGHT;

    renderLineExtensions(ctx, segStart, segEnd);
    if (state.divideState !== null) renderDivideOverlay(ctx, state.divideState, mapX);
    if (state.countState !== null && state.countState.pairs.length > 0) {
      renderCountOverlay(ctx, state.countState, Math.max(1e-3, hi - lo), mapX);
    }
    for (const b of state.braces) {
      drawBraceWithChip(ctx, {
        id: b.id,
        x1: mapX(b.from),
        x2: mapX(b.to),
        side: b.side,
        level: b.level,
        label: b.label,
        tone: b.tone,
        dashed: b.dashed,
        progress: 1,
      });
    }
    for (const gh of state.ghosts) renderLineGhost(ctx, gh, mapX);
    for (const p of state.points) renderLinePoint(ctx, p, mapX);
    if (state.probe !== null) {
      const prx = mapX(state.probe.pos);
      const st = toneStyle(state.probe.tone);
      ctx.fgLayer.append(
        shape('circle', { cx: prx, cy: LINE_Y, r: 11, fill: st.glow }),
        shape('circle', { class: 'lg-sb-point-dot', cx: prx, cy: LINE_Y, r: 6.5, fill: st.stroke }),
      );
    }
  };

  /* ======================== Mode 2: Polyline Renderer ======================== */

  const evalPolylinePose = (
    segments: readonly SbPolySeg[],
    progress: number,
    stagger: boolean,
  ): { readonly pts: Point2D[]; readonly angles: number[] } => {
    const n = segments.length;
    const pts: Point2D[] = [{ x: 0, y: 0 }];
    const angles: number[] = [];
    for (let i = 0; i < n; i += 1) {
      const seg = segments[i];
      let localT = progress;
      if (stagger && n > 1) {
        const delay = i * 0.08;
        localT = clamp01((progress - delay) / Math.max(0.25, 1 - (n - 1) * 0.08));
      }
      const ang = lerp(seg.angleDeg, 0, easeInOut(localT));
      angles.push(ang);
      const prev = pts[i];
      const rad = ang * DEG2RAD;
      pts.push({ x: prev.x + seg.length * Math.cos(rad), y: prev.y + seg.length * Math.sin(rad) });
    }
    return { pts, angles };
  };

  const fitPointsToBox = (
    pts: readonly Point2D[],
    boxW: number,
    boxH: number,
  ): { readonly scale: number; readonly cx: number; readonly cy: number } => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    const sx = boxW / Math.max(1e-3, maxX - minX);
    const h = Math.max(1e-3, maxY - minY);
    const scale = Math.min(sx, h > 1e-2 ? boxH / h : sx);
    return { scale, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
  };

  const renderPolySegments = (ctx: SbRenderCtx, screenPts: readonly Point2D[], p: number): void => {
    ctx.state.segments.forEach((seg, idx) => {
      const a = screenPts[idx];
      const b = screenPts[idx + 1];
      const st = toneStyle(seg.tone);
      const g = shape('g');
      g.append(
        shape('line', {
          class: 'lg-sb-poly-seg',
          x1: a.x,
          y1: a.y,
          x2: b.x,
          y2: b.y,
          stroke: st.stroke,
        }),
        shape('line', {
          x1: a.x,
          y1: a.y,
          x2: b.x,
          y2: b.y,
          stroke: 'transparent',
          'stroke-width': 18,
        }),
      );
      ctx.mainLayer.append(g);
      let chip: HTMLElement | null = null;
      if (seg.label !== '') {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        let nx = dy / len;
        let ny = -dx / len;
        if (ny > 0.25) {
          nx = -nx;
          ny = -ny;
        }
        const off = lerp(22, 24, p);
        chip = ctx.addChip({
          id: seg.id,
          x: (a.x + b.x) / 2 + nx * off,
          y: (a.y + b.y) / 2 + ny * off,
          content: seg.label,
          tone: seg.tone,
          variant: 'tag',
          size: 'sm',
        });
      }
      ctx.registerTarget(seg.id, g, chip);
    });
  };

  const renderPolyHinges = (
    ctx: SbRenderCtx,
    screenPts: readonly Point2D[],
    angles: readonly number[],
  ): void => {
    for (let i = 1; i < screenPts.length - 1; i += 1) {
      const v = screenPts[i];
      const bendDiff = Math.abs(angles[i] - angles[i - 1]);
      if (bendDiff > 2.5) {
        const r = 18;
        const a1 = (angles[i - 1] + 180) * DEG2RAD;
        const a2 = angles[i] * DEG2RAD;
        const sweep = Math.cos(a1) * Math.sin(a2) - Math.sin(a1) * Math.cos(a2) >= 0 ? 1 : 0;
        ctx.underLayer.append(
          shape('path', {
            class: 'lg-sb-hinge-arc',
            d: `M ${f1(v.x)} ${f1(v.y)} L ${f1(v.x + r * Math.cos(a1))} ${f1(v.y + r * Math.sin(a1))} A ${r} ${r} 0 0 ${sweep} ${f1(v.x + r * Math.cos(a2))} ${f1(v.y + r * Math.sin(a2))} Z`,
            opacity: f1(clamp01(bendDiff / 24)),
          }),
        );
      }
      if (ctx.state.showCornerRing) {
        ctx.fgLayer.append(
          shape('circle', {
            class: 'lg-sb-point-ring',
            cx: v.x,
            cy: v.y,
            r: 11.5,
            stroke: TONE.amber.stroke,
          }),
        );
      }
    }
  };

  const locateOnPolyline = (
    segs: readonly SbPolySeg[],
    screenPts: readonly Point2D[],
    dist: number,
  ): Point2D => {
    let acc = 0;
    let segIdx = segs.length - 1;
    let frac = 1;
    for (let i = 0; i < segs.length; i += 1) {
      if (dist <= acc + segs[i].length + 1e-6) {
        segIdx = i;
        frac = clamp01((dist - acc) / segs[i].length);
        break;
      }
      acc += segs[i].length;
    }
    const a = screenPts[segIdx];
    const b = screenPts[segIdx + 1];
    return { x: lerp(a.x, b.x, frac), y: lerp(a.y, b.y, frac) };
  };

  const buildPolyMarkerGroup = (mk: SbPolyMarker, pos: Point2D): SVGGElement => {
    const st = toneStyle(mk.tone);
    const g = shape('g');
    if (mk.kind === 'lamp') {
      g.append(
        shape('circle', { class: 'lg-sb-lamp-glow', cx: pos.x, cy: pos.y, r: 10.5 }),
        shape('circle', { class: 'lg-sb-lamp-dot', cx: pos.x, cy: pos.y, r: 5.2, fill: st.stroke }),
      );
    } else if (mk.kind === 'mid') {
      g.append(
        shape('circle', { cx: pos.x, cy: pos.y, r: 11, fill: st.glow }),
        shape('polygon', {
          points: diamondPoints(pos.x, pos.y, 7.5),
          fill: st.stroke,
          stroke: 'var(--th-sheet-a)',
          'stroke-width': 2,
        }),
      );
    } else {
      g.append(
        shape('circle', {
          class: 'lg-sb-point-dot',
          cx: pos.x,
          cy: pos.y,
          r: 5.2,
          fill: st.stroke,
        }),
      );
    }
    g.append(shape('circle', { cx: pos.x, cy: pos.y, r: 13, fill: 'transparent' }));
    return g;
  };

  const renderPolyMarkers = (
    ctx: SbRenderCtx,
    screenPts: readonly Point2D[],
    totalLen: number,
  ): void => {
    for (const mk of ctx.state.markers) {
      const pos = locateOnPolyline(ctx.state.segments, screenPts, clamp(mk.dist, 0, totalLen));
      const g = buildPolyMarkerGroup(mk, pos);
      ctx.fgLayer.append(g);
      const chip =
        mk.label !== ''
          ? ctx.addChip({
              id: mk.id,
              x: pos.x,
              y: pos.y + (mk.side === 'bottom' ? 23 : -24),
              content: mk.label,
              tone: mk.tone,
              variant: 'pill',
              size: 'sm',
            })
          : null;
      ctx.registerTarget(mk.id, g, chip);
    }
  };

  const renderPolyVertices = (ctx: SbRenderCtx, screenPts: readonly Point2D[]): void => {
    screenPts.forEach((pt, idx) => {
      const v: SbPolyVertex = ctx.state.vertices.at(idx) ?? {
        id: `v-${idx}`,
        label: String.fromCharCode(65 + idx),
        tone: 'ink',
      };
      const st = toneStyle(v.tone);
      const g = shape('g');
      g.append(
        shape('circle', { class: 'lg-sb-point-dot', cx: pt.x, cy: pt.y, r: 6, fill: st.stroke }),
        shape('circle', { cx: pt.x, cy: pt.y, r: 14, fill: 'transparent' }),
      );
      ctx.fgLayer.append(g);
      const chip =
        v.label !== ''
          ? ctx.addChip({
              id: v.id,
              x: pt.x,
              y: pt.y + 21,
              content: v.label,
              ...(v.tone === 'ink' ? {} : { tone: v.tone }),
              variant: 'plain',
            })
          : null;
      ctx.registerTarget(v.id, g, chip);
    });
  };

  const renderPolyStraightBraces = (
    ctx: SbRenderCtx,
    leftX: number,
    rightX: number,
    meta: { readonly totalLen: number; readonly p: number },
  ): void => {
    if (meta.p <= 0.72 || ctx.state.straightBraces.length === 0) return;
    const braceT = clamp01((meta.p - 0.72) / 0.28);
    for (const sb of ctx.state.straightBraces) {
      drawBraceWithChip(ctx, {
        id: sb.id,
        x1: lerp(leftX, rightX, clamp01(sb.fromDist / meta.totalLen)),
        x2: lerp(leftX, rightX, clamp01(sb.toDist / meta.totalLen)),
        side: sb.side,
        level: sb.level,
        label: sb.label,
        tone: sb.tone,
        dashed: false,
        progress: braceT,
      });
    }
  };

  const renderPolylineScene = (ctx: SbRenderCtx): void => {
    const { state } = ctx;
    const segs = state.segments;
    if (segs.length === 0) return;
    const p = clamp01(state.unfoldProgress);
    const totalLen = segs.reduce((s, seg) => s + seg.length, 0) || 1;
    const curPose = evalPolylinePose(segs, p, state.staggerUnfold);
    const fBent = fitPointsToBox(evalPolylinePose(segs, 0, state.staggerUnfold).pts, 460, 146);
    const fCur = fitPointsToBox(curPose.pts, 500, 156);
    const fStraight = fitPointsToBox(evalPolylinePose(segs, 1, state.staggerUnfold).pts, 500, 146);
    const scale = Math.min(lerp(fBent.scale, fStraight.scale, easeInOut(p)), fCur.scale);
    const targetCY = lerp(138, 146, easeInOut(p));
    const screenPts = curPose.pts.map((pt) => ({
      x: VW / 2 + (pt.x - fCur.cx) * scale,
      y: targetCY + (pt.y - fCur.cy) * scale,
    }));

    const polyPath = screenPts
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${f1(pt.x)} ${f1(pt.y)}`)
      .join(' ');
    ctx.underLayer.append(shape('path', { class: 'lg-sb-poly-shadow', d: polyPath }));
    if (p > 0.2 && p < 0.99) {
      ctx.underLayer.append(
        shape('line', {
          class: 'lg-sb-line-ext',
          x1: screenPts[0].x,
          y1: targetCY,
          x2: screenPts[screenPts.length - 1].x,
          y2: targetCY,
          opacity: f1(clamp01((p - 0.2) / 0.5) * 0.45),
        }),
      );
    }
    renderPolySegments(ctx, screenPts, p);
    renderPolyHinges(ctx, screenPts, curPose.angles);
    renderPolyMarkers(ctx, screenPts, totalLen);
    renderPolyVertices(ctx, screenPts);
    renderPolyStraightBraces(ctx, screenPts[0].x, screenPts[screenPts.length - 1].x, {
      totalLen,
      p,
    });
  };

  /* ======================== Mode 3: RopeFold Renderer ======================== */

  const computeRopePieces = (rope: SbRopeState, unit: string): SbRopePiece[] => {
    const suffix = unit !== '' ? `\\text{ ${unit}}` : '';
    const isRight = rope.foldEnd === 'right';
    const foldHalf = isRight ? rope.lowerLen - rope.cutAt : rope.cutAt;
    const merged = 2 * foldHalf;
    const loOpen = isRight ? rope.cutAt : Math.max(0, rope.lowerLen - rope.cutAt);
    const hiOpen = Math.max(0, rope.upperLen - foldHalf);
    const loPiece: SbRopePiece = {
      id: 'piece-lo-open',
      len: loOpen,
      tone: 'blue',
      kind: 'single',
      defaultLabel: `$${fmt(loOpen, 1)}${suffix}$`,
    };
    const midPiece: SbRopePiece = {
      id: 'piece-merged',
      len: merged,
      tone: 'amber',
      kind: 'merged',
      defaultLabel: `$2\\times${fmt(foldHalf, 1)}=${fmt(merged, 1)}${suffix}$`,
    };
    const hiPiece: SbRopePiece = {
      id: 'piece-hi-open',
      len: hiOpen,
      tone: 'teal',
      kind: 'single',
      defaultLabel: `$${fmt(hiOpen, 1)}${suffix}$`,
    };
    return isRight ? [loPiece, midPiece, hiPiece] : [hiPiece, midPiece, loPiece];
  };

  const drawScissorsIcon = (layer: SVGGElement, x: number, y: number, closeT: number): void => {
    const g = shape('g', { transform: `translate(${f1(x)}, ${f1(y)})` });
    const spread = lerp(11, 2.5, easeInOut(closeT));
    g.append(
      shape('line', {
        class: 'lg-sb-scissors-blade',
        x1: -spread * 0.7,
        y1: -10,
        x2: spread * 0.45,
        y2: 14,
      }),
      shape('line', {
        class: 'lg-sb-scissors-blade',
        x1: spread * 0.7,
        y1: -10,
        x2: -spread * 0.45,
        y2: 14,
      }),
      shape('circle', { class: 'lg-sb-scissors-ring', cx: -spread * 0.78, cy: -13, r: 4.8 }),
      shape('circle', { class: 'lg-sb-scissors-ring', cx: spread * 0.78, cy: -13, r: 4.8 }),
      shape('circle', { cx: 0, cy: 1.5, r: 2, fill: 'var(--th-wrong)' }),
    );
    layer.append(g);
  };

  const drawRopeStrand = (
    ctx: SbRenderCtx,
    id: string,
    segsList: ReadonlyArray<readonly [Point2D, Point2D]>,
    tone: SbTone,
  ): void => {
    const st = toneStyle(tone);
    const g = shape('g');
    for (const [a, b] of segsList) {
      g.append(
        shape('line', { class: 'lg-sb-rope-bed', x1: a.x, y1: a.y, x2: b.x, y2: b.y }),
        shape('line', {
          class: 'lg-sb-rope-strand',
          x1: a.x,
          y1: a.y,
          x2: b.x,
          y2: b.y,
          stroke: st.stroke,
        }),
        shape('line', { class: 'lg-sb-rope-fiber', x1: a.x, y1: a.y, x2: b.x, y2: b.y }),
        shape('line', {
          x1: a.x,
          y1: a.y,
          x2: b.x,
          y2: b.y,
          stroke: 'transparent',
          'stroke-width': 18,
        }),
      );
    }
    ctx.mainLayer.append(g);
    ctx.registerTarget(id, g, null);
  };

  const drawRopeLoopOrCrease = (
    ctx: SbRenderCtx,
    a: Point2D,
    b: Point2D,
    halfGap: number,
  ): void => {
    if (halfGap > 1.2) {
      const d = `M ${f1(a.x)} ${f1(a.y)} A ${f1(halfGap)} ${f1(halfGap)} 0 0 0 ${f1(b.x)} ${f1(b.y)}`;
      ctx.mainLayer.append(
        shape('path', { class: 'lg-sb-rope-bed', d }),
        shape('path', { class: 'lg-sb-rope-strand', d, stroke: TONE.amber.stroke }),
      );
      return;
    }
    ctx.fgLayer.append(
      shape('circle', {
        class: 'lg-sb-point-dot',
        cx: a.x,
        cy: a.y,
        r: 4.8,
        fill: TONE.amber.stroke,
      }),
    );
  };

  interface RopeCamera {
    readonly foldedMin: number;
    readonly foldedMax: number;
    readonly unfoldedMin: number;
    readonly foldMax: number;
    readonly hingeX: number;
    readonly scale: number;
    readonly baseY: number;
    readonly halfGap: number;
    readonly toScr: (wx: number, wyPx: number) => Point2D;
    readonly rotUpper: (wx: number) => Point2D;
  }

  const buildRopeCamera = (rope: SbRopeState, rotT: number): RopeCamera => {
    const { upperLen, lowerLen, foldEnd } = rope;
    const total = upperLen + lowerLen;
    const foldMax = Math.max(upperLen, lowerLen);
    const hingeX = foldEnd === 'right' ? lowerLen : 0;
    const foldedMin = foldEnd === 'right' ? Math.min(0, lowerLen - upperLen) : 0;
    const foldedMax = foldEnd === 'right' ? lowerLen : foldMax;
    const unfoldedMin = foldEnd === 'right' ? 0 : -upperLen;
    const unfoldedMax = foldEnd === 'right' ? total : lowerLen;
    const wMid = (lerp(foldedMin, unfoldedMin, rotT) + lerp(foldedMax, unfoldedMax, rotT)) / 2;
    const scale = lerp(
      Math.min(340 / Math.max(1, foldedMax - foldedMin), 26),
      500 / Math.max(1, total),
      rotT,
    );
    const baseY = lerp(146, 152, rotT);
    const halfGap = lerp(17, 0, rotT);
    const theta = (foldEnd === 'right' ? 1 : -1) * rotT * Math.PI;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    return {
      foldedMin,
      foldedMax,
      unfoldedMin,
      foldMax,
      hingeX,
      scale,
      baseY,
      halfGap,
      toScr: (wx, wyPx) => ({ x: VW / 2 + (wx - wMid) * scale, y: baseY + wyPx }),
      rotUpper: (wx) => {
        const dx = (wx - hingeX) * scale;
        const dy = -halfGap;
        return {
          x: VW / 2 + (hingeX - wMid) * scale + dx * cosT - dy * sinT,
          y: baseY + dx * sinT + dy * cosT,
        };
      },
    };
  };

  const renderRopeStrandsRight = (
    ctx: SbRenderCtx,
    rope: SbRopeState,
    cam: RopeCamera,
    sep: number,
  ): void => {
    const { lowerLen, upperLen, cutAt } = rope;
    const loFoldB = cam.toScr(lowerLen, cam.halfGap);
    const hiStart = lowerLen - upperLen;
    const hiFoldB = cam.rotUpper(lowerLen);
    drawRopeStrand(
      ctx,
      'piece-lo-open',
      [[cam.toScr(0, cam.halfGap), cam.toScr(Math.max(0, cutAt - sep), cam.halfGap)]],
      'blue',
    );
    drawRopeStrand(
      ctx,
      'piece-merged',
      [
        [cam.toScr(Math.min(lowerLen, cutAt + sep), cam.halfGap), loFoldB],
        [hiFoldB, cam.rotUpper(Math.min(lowerLen, cutAt + sep))],
      ],
      'amber',
    );
    drawRopeStrand(
      ctx,
      'piece-hi-open',
      [[cam.rotUpper(Math.max(hiStart, cutAt - sep)), cam.rotUpper(hiStart)]],
      'teal',
    );
    drawRopeLoopOrCrease(ctx, loFoldB, hiFoldB, cam.halfGap);
  };

  const renderRopeStrands = (
    ctx: SbRenderCtx,
    rope: SbRopeState,
    cam: RopeCamera,
    cutT: number,
  ): void => {
    const sep = (easeOut(cutT) * 5) / Math.max(1, cam.scale);
    if (rope.foldEnd === 'right') {
      renderRopeStrandsRight(ctx, rope, cam, sep);
      return;
    }
    const { lowerLen, upperLen, cutAt } = rope;
    const loFoldA = cam.toScr(0, cam.halfGap);
    const hiFoldA = cam.rotUpper(0);
    drawRopeStrand(
      ctx,
      'piece-lo-open',
      [[cam.toScr(Math.min(lowerLen, cutAt + sep), cam.halfGap), cam.toScr(lowerLen, cam.halfGap)]],
      'blue',
    );
    drawRopeStrand(
      ctx,
      'piece-merged',
      [
        [loFoldA, cam.toScr(Math.max(0, cutAt - sep), cam.halfGap)],
        [hiFoldA, cam.rotUpper(Math.max(0, cutAt - sep))],
      ],
      'amber',
    );
    drawRopeStrand(
      ctx,
      'piece-hi-open',
      [[cam.rotUpper(Math.min(upperLen, cutAt + sep)), cam.rotUpper(upperLen)]],
      'teal',
    );
    drawRopeLoopOrCrease(ctx, hiFoldA, loFoldA, cam.halfGap);
  };

  const renderRopeFoldedLabels = (
    ctx: SbRenderCtx,
    cam: RopeCamera,
    p: number,
    rotT: number,
  ): void => {
    const { rope, unit } = ctx.state;
    const suffix = unit !== '' ? `\\text{ ${unit}}` : '';
    const alpha = f1(1 - rotT / 0.35);
    const foldChip = ctx.addChip({
      id: 'fold-bend',
      x: cam.toScr(cam.hingeX, 0).x + (rope.foldEnd === 'right' ? 38 : -38),
      y: cam.baseY,
      content: '折痕',
      tone: 'amber',
      variant: 'tag',
      size: 'sm',
    });
    foldChip.style.opacity = alpha;
    const cutChip = ctx.addChip({
      id: 'cut-label',
      x: cam.toScr(rope.cutAt, 0).x,
      y: cam.baseY + cam.halfGap + 42,
      content: `$${fmt(rope.cutAt, 1)}${suffix}$`,
      tone: 'wrong',
      variant: 'pill',
      size: 'sm',
    });
    cutChip.style.opacity = alpha;
    if (p < 0.05) {
      drawBraceWithChip(ctx, {
        id: 'folded-span',
        x1: cam.toScr(cam.foldedMin, 0).x,
        x2: cam.toScr(cam.foldedMax, 0).x,
        side: 'top',
        level: 1,
        label: `$${fmt(cam.foldMax, 1)}${suffix}$`,
        tone: 'blue',
        dashed: false,
        progress: 1,
      });
    }
  };

  const renderRopeUnfoldedLabels = (
    ctx: SbRenderCtx,
    cam: RopeCamera,
    p: number,
    rotT: number,
  ): void => {
    const { rope, unit } = ctx.state;
    const braceT = clamp01((rotT - 0.72) / 0.28);
    let cursor = cam.unfoldedMin;
    computeRopePieces(rope, unit).forEach((pc, idx) => {
      if (pc.len <= 1e-3) return;
      const x1 = cam.toScr(cursor, 0).x;
      const x2 = cam.toScr(cursor + pc.len, 0).x;
      cursor += pc.len;
      const custom = rope.pieceLabels.at(idx);
      drawBraceWithChip(ctx, {
        id: pc.id,
        x1,
        x2,
        side: idx === 1 ? 'top' : 'bottom',
        level: 0,
        label: custom !== undefined && custom !== '' ? custom : pc.defaultLabel,
        tone: pc.tone,
        dashed: false,
        progress: braceT,
        pop: braceT > 0.9 && p < 1,
      });
    });
    ctx.addChip({
      id: 'fold-crease',
      x: cam.toScr(cam.hingeX, 0).x,
      y: cam.baseY + 24,
      content: '折痕',
      tone: 'amber',
      variant: 'plain',
      size: 'sm',
    });
  };

  const renderRopeLabels = (ctx: SbRenderCtx, cam: RopeCamera, p: number, rotT: number): void => {
    if (rotT < 0.35) renderRopeFoldedLabels(ctx, cam, p, rotT);
    if (rotT > 0.72) renderRopeUnfoldedLabels(ctx, cam, p, rotT);
  };

  const renderRopeFoldScene = (ctx: SbRenderCtx): void => {
    const rope = ctx.state.rope;
    const p = clamp01(rope.unfoldProgress);
    const cutT = clamp01(p / 0.22);
    const rotT = easeInOut(clamp01((p - 0.22) / 0.78));
    const cam = buildRopeCamera(rope, rotT);

    renderRopeStrands(ctx, rope, cam, cutT);

    if (rope.showScissors && rotT < 0.7) {
      const cutX = cam.toScr(rope.cutAt, 0).x;
      const scGroup = shape('g', { opacity: f1(clamp01(1 - rotT / 0.65)) });
      scGroup.append(
        shape('line', {
          class: 'lg-sb-cut-line',
          x1: cutX,
          y1: cam.baseY - cam.halfGap - 38,
          x2: cutX,
          y2: cam.baseY + cam.halfGap + 28,
        }),
      );
      drawScissorsIcon(scGroup, cutX, cam.baseY - cam.halfGap - 40 + easeOut(cutT) * 14, cutT);
      ctx.fgLayer.append(scGroup);
      ctx.registerTarget('cut-mark', scGroup, null);
    }

    renderRopeLabels(ctx, cam, p, rotT);
  };

  /* ======================== Mode 4: Ticks Renderer ======================== */

  const buildGroupTicks = (
    grp: SbTickGroup,
    gIdx: number,
    buckets: Map<number, SbTickBucket>,
  ): SbTickEntry[] => {
    const list: SbTickEntry[] = [];
    for (let k = 1; k < grp.divisions; k += 1) {
      const frac = k / grp.divisions;
      const key = Math.round(frac * 1e6);
      const g = gcd(k, grp.divisions);
      const tick: SbTickEntry = {
        id: `tick-${grp.id}-${k}`,
        groupId: grp.id,
        groupIdx: gIdx,
        k,
        divisions: grp.divisions,
        frac,
        key,
        reducedNum: k / g,
        reducedDen: grp.divisions / g,
        tone: grp.tone,
      };
      list.push(tick);
      let bucket = buckets.get(key);
      if (bucket === undefined) {
        bucket = { key, frac, reducedNum: tick.reducedNum, reducedDen: tick.reducedDen, ticks: [] };
        buckets.set(key, bucket);
      }
      bucket.ticks.push(tick);
    }
    return list;
  };

  const analyzeTickGroups = (groups: readonly SbTickGroup[]): SbTickAnalysis => {
    const buckets = new Map<number, SbTickBucket>();
    const groupTicks = groups.map((grp, gIdx) => buildGroupTicks(grp, gIdx, buckets));
    const overlaps: SbTickBucket[] = [];
    const uniqueFracs: number[] = [];
    for (const bucket of buckets.values()) {
      uniqueFracs.push(bucket.frac);
      if (new Set(bucket.ticks.map((t) => t.groupIdx)).size >= 2) overlaps.push(bucket);
    }
    overlaps.sort((a, b) => a.frac - b.frac);
    uniqueFracs.sort((a, b) => a - b);
    const totalRaw = groupTicks.reduce((sum, list) => sum + list.length, 0);
    return { groupTicks, overlaps, uniqueFracs, totalRaw };
  };

  const renderTicksEndpoints = (ctx: SbRenderCtx, barTop: number, barBot: number): void => {
    ctx.mainLayer.append(
      shape('line', {
        class: 'lg-sb-tick-end',
        x1: RULER_LEFT,
        y1: barTop - 8,
        x2: RULER_LEFT,
        y2: barBot + 8,
      }),
      shape('line', {
        class: 'lg-sb-tick-end',
        x1: RULER_RIGHT,
        y1: barTop - 8,
        x2: RULER_RIGHT,
        y2: barBot + 8,
      }),
    );
    const suffix = ctx.state.unit !== '' ? `\\text{ ${ctx.state.unit}}` : '';
    ctx.addChip({
      id: 'end-0',
      x: RULER_LEFT - 18,
      y: RULER_Y,
      content: '$0$',
      variant: 'plain',
      size: 'sm',
    });
    ctx.addChip({
      id: 'end-1',
      x: RULER_RIGHT + 26,
      y: RULER_Y,
      content: `$${fmt(ctx.state.ticks.length, 1)}${suffix}$`,
      variant: 'plain',
      size: 'sm',
    });
  };

  const renderTicksBase = (ctx: SbRenderCtx, analysis: SbTickAnalysis, prog: number): void => {
    const tk = ctx.state.ticks;
    const barW = RULER_RIGHT - RULER_LEFT;
    const barTop = RULER_Y - RULER_H / 2;
    const barBot = RULER_Y + RULER_H / 2;
    ctx.underLayer.append(
      shape('rect', {
        class: 'lg-sb-ruler-body',
        x: RULER_LEFT,
        y: barTop,
        width: barW,
        height: RULER_H,
        rx: 6,
      }),
    );
    if (tk.showSegments && prog > 0.72 && analysis.uniqueFracs.length > 0) {
      const segAlpha = f1(clamp01((prog - 0.72) / 0.25));
      const stops = [0, ...analysis.uniqueFracs, 1];
      for (let i = 0; i < stops.length - 1; i += 1) {
        const sx1 = RULER_LEFT + stops[i] * barW;
        ctx.underLayer.append(
          shape('rect', {
            class: i % 2 === 0 ? 'lg-sb-ruler-seg-a' : 'lg-sb-ruler-seg-b',
            x: sx1,
            y: barTop + 1,
            width: Math.max(0, RULER_LEFT + stops[i + 1] * barW - sx1),
            height: RULER_H - 2,
            opacity: segAlpha,
          }),
        );
      }
    }
    if (tk.showEndpoints) renderTicksEndpoints(ctx, barTop, barBot);
  };

  const renderOneTick = (
    ctx: SbRenderCtx,
    tick: SbTickEntry,
    grp: SbTickGroup,
    opts: {
      readonly isTop: boolean;
      readonly localT: number;
      readonly showLabel: boolean;
    },
  ): void => {
    const barTop = RULER_Y - RULER_H / 2;
    const barBot = RULER_Y + RULER_H / 2;
    const yB = opts.isTop ? barTop - 22 : barBot + 22;
    const tx = RULER_LEFT + tick.frac * (RULER_RIGHT - RULER_LEFT);
    const curYB = lerp(RULER_Y, yB, easeOut(opts.localT));
    const stroke = toneStyle(grp.tone).stroke;
    const g = shape('g');
    g.append(
      shape('line', { class: 'lg-sb-tick-line', x1: tx, y1: RULER_Y, x2: tx, y2: curYB, stroke }),
      shape('circle', { cx: tx, cy: curYB, r: 3.2, fill: stroke }),
      shape('rect', {
        x: tx - 8,
        y: Math.min(RULER_Y, yB) - 4,
        width: 16,
        height: Math.abs(yB - RULER_Y) + 8,
        fill: 'transparent',
      }),
    );
    ctx.mainLayer.append(g);
    const tkLen = ctx.state.ticks.length;
    const chip = opts.showLabel
      ? ctx.addChip({
          id: tick.id,
          x: tx,
          y: opts.isTop ? barTop - 36 : barBot + 36,
          content:
            tkLen === 1
              ? `$\\frac{${tick.k}}{${tick.divisions}}$`
              : `$${fmt(tick.frac * tkLen, 1)}$`,
          tone: grp.tone,
          variant: 'plain',
          size: 'sm',
        })
      : null;
    ctx.registerTarget(tick.id, g, chip);
  };

  const shouldShowTickLabel = (opts: {
    readonly showFractions: boolean;
    readonly localT: number;
    readonly dense: boolean;
    readonly isOverlap: boolean;
    readonly tIdx: number;
    readonly dedupePhase: number;
    readonly isTop: boolean;
  }): boolean => {
    if (!opts.showFractions || opts.localT <= 0.6) return false;
    if (opts.dense && !opts.isOverlap && opts.tIdx % 2 !== 0) return false;
    return !(opts.isOverlap && opts.dedupePhase > 0.35 && !opts.isTop);
  };

  const renderTickGroup = (
    ctx: SbRenderCtx,
    grp: SbTickGroup,
    ticks: readonly SbTickEntry[],
    meta: {
      readonly gIdx: number;
      readonly gProg: number;
      readonly dedupePhase: number;
      readonly overlapKeys: ReadonlySet<number>;
    },
  ): void => {
    const isTop = meta.gIdx % 2 === 0;
    if (grp.label !== '') {
      ctx.addChip({
        id: grp.id,
        x: 112 + Math.floor(meta.gIdx / 2) * 160,
        y: isTop ? 36 : VH - 36,
        content: grp.label,
        tone: grp.tone,
        variant: 'tag',
        size: 'sm',
      });
    }
    const revealedCount = Math.ceil(meta.gProg * ticks.length);
    const dense = ticks.length > 10;
    for (let tIdx = 0; tIdx < revealedCount; tIdx += 1) {
      const tick = ticks[tIdx];
      const localT = clamp01(meta.gProg * ticks.length - tIdx);
      const showLabel = shouldShowTickLabel({
        showFractions: grp.showFractions,
        localT,
        dense,
        isOverlap: meta.overlapKeys.has(tick.key),
        tIdx,
        dedupePhase: meta.dedupePhase,
        isTop,
      });
      renderOneTick(ctx, tick, grp, { isTop, localT, showLabel });
    }
  };

  const renderTickOverlaps = (
    ctx: SbRenderCtx,
    overlaps: readonly SbTickBucket[],
    dedupePhase: number,
  ): void => {
    const tkLen = ctx.state.ticks.length;
    const barW = RULER_RIGHT - RULER_LEFT;
    const barTop = RULER_Y - RULER_H / 2;
    const ovAlpha = f1(easeOut(dedupePhase));
    overlaps.forEach((ov, idx) => {
      const ox = RULER_LEFT + ov.frac * barW;
      const ovId = `overlap-${ov.reducedNum}-${ov.reducedDen}`;
      const g = shape('g', { opacity: ovAlpha });
      g.append(
        shape('rect', {
          class: 'lg-sb-overlap-halo',
          x: ox - 8,
          y: barTop - 10,
          width: 16,
          height: RULER_H + 20,
          rx: 8,
        }),
        shape('circle', {
          class: 'lg-sb-point-dot',
          cx: ox,
          cy: RULER_Y,
          r: 5.5,
          fill: TONE.amber.stroke,
        }),
      );
      ctx.fgLayer.append(g);
      const valStr =
        tkLen === 1 ? `\\frac{${ov.reducedNum}}{${ov.reducedDen}}` : fmt(ov.frac * tkLen, 1);
      const chip =
        overlaps.length <= 5 || idx % 2 === 0
          ? ctx.addChip({
              id: ovId,
              x: ox,
              y: idx % 2 === 0 ? 36 : VH - 36,
              content: `$${valStr}$`,
              tone: 'amber',
              variant: 'pill',
              size: 'sm',
              pop: dedupePhase < 0.95,
            })
          : null;
      ctx.registerTarget(ovId, g, chip);
    });
  };

  const renderTicksScene = (ctx: SbRenderCtx): void => {
    const tk = ctx.state.ticks;
    const analysis = analyzeTickGroups(tk.groups);
    const prog = clamp01(tk.overlayProgress);
    const stampEnd = tk.dedupe && analysis.overlaps.length > 0 ? 0.74 : 1;
    const stampPhase = clamp01(prog / stampEnd);
    const dedupePhase = stampEnd < 1 ? clamp01((prog - stampEnd) / (1 - stampEnd)) : 0;

    renderTicksBase(ctx, analysis, prog);

    const gCount = Math.max(1, tk.groups.length);
    const overlapKeys = new Set(analysis.overlaps.map((o) => o.key));
    tk.groups.forEach((grp, gIdx) => {
      const gProg = clamp01((stampPhase - gIdx / gCount) / (1 / gCount));
      if (gProg > 0.001) {
        renderTickGroup(ctx, grp, analysis.groupTicks[gIdx], {
          gIdx,
          gProg,
          dedupePhase,
          overlapKeys,
        });
      }
    });
    if (tk.dedupe && dedupePhase > 0.05 && analysis.overlaps.length > 0) {
      renderTickOverlaps(ctx, analysis.overlaps, dedupePhase);
    }
  };

  /* ======================== Component Class ======================== */

  interface SbChromeDom {
    readonly head: HTMLElement;
    readonly left: HTMLElement;
    readonly title: HTMLElement;
    readonly badge: HTMLElement;
    readonly readout: HTMLElement;
    readonly caption: HTMLElement;
    readonly chips: HTMLElement;
  }

  interface SbSvgLayers {
    readonly bg: SVGGElement;
    readonly under: SVGGElement;
    readonly main: SVGGElement;
    readonly fg: SVGGElement;
  }

  const createBoardDom = (
    uid: number,
    practice: boolean,
  ): { readonly root: HTMLElement; readonly chrome: SbChromeDom; readonly layers: SbSvgLayers } => {
    const root = element('section', 'lg-sb');
    root.setAttribute('aria-label', '一维线段与折线动态板');
    root.dataset['mode'] = practice ? 'practice' : 'lecture';
    const chrome: SbChromeDom = {
      head: element('header', 'lg-sb-head'),
      left: element('div', 'lg-sb-head-left'),
      title: element('span', 'lg-sb-title'),
      badge: element('span', 'lg-sb-badge'),
      readout: element('div', 'lg-sb-readout'),
      caption: element('div', 'lg-sb-caption'),
      chips: element('div', 'lg-sb-chips'),
    };
    chrome.left.append(chrome.title, chrome.badge);
    chrome.head.append(chrome.left, chrome.readout);
    const svgEl = shape('svg', {
      class: 'lg-sb-svg',
      viewBox: `0 0 ${VW} ${VH}`,
      preserveAspectRatio: 'xMidYMid meet',
      role: 'img',
      'aria-label': '一维线段与折线图形',
    });
    const defsEl = arrowDefs(
      (Object.entries(TONE) as Array<[SbTone, SbPalette]>).map(
        ([k, v]) => [`lg-sb-${uid}-arr-${k}`, v.stroke] as const,
      ),
      { width: 6, height: 6, refX: 7.5, refY: 5 },
    );
    const layers: SbSvgLayers = {
      bg: shape('g', { class: 'lg-sb-layer-bg' }),
      under: shape('g', { class: 'lg-sb-layer-under' }),
      main: shape('g', { class: 'lg-sb-layer-main' }),
      fg: shape('g', { class: 'lg-sb-layer-fg' }),
    };
    svgEl.append(defsEl, layers.bg, layers.under, layers.main, layers.fg);
    const stageEl = element('div', 'lg-sb-stage');
    const canvasEl = element('div', 'lg-sb-canvas');
    canvasEl.append(svgEl, chrome.chips);
    stageEl.append(canvasEl);
    root.append(chrome.head, stageEl, chrome.caption);
    return { root, chrome, layers };
  };

  class SegmentBoard extends LessonComponents.Base implements LessonComponentInstance {
    readonly call: TeachCall;
    private readonly practiceMode: boolean;
    private readonly root: HTMLElement;
    private readonly chrome: SbChromeDom;
    private readonly layers: SbSvgLayers;
    private readonly idElements = new Map<string, Element>();
    private readonly chipElements = new Map<string, HTMLElement>();
    private state: SbState;
    private viewLimits: LessonSize | null = null;
    private animState: { raf: number | null; resolve: (() => void) | null; token: number } = {
      raf: null,
      resolve: null,
      token: 0,
    };
    private chromeSig = { title: '', badge: '', readout: '', caption: '', init: false };

    constructor(holder: HTMLElement, input: unknown, env: LessonComponentEnvironment) {
      super();
      const uid = ++instanceCounter;
      this.practiceMode =
        record(env)['mode'] === 'practice' || record(input)['mode'] === 'practice';
      this.state = parseSceneInto(defaultState(), input);
      const built = createBoardDom(uid, this.practiceMode);
      this.root = built.root;
      this.chrome = built.chrome;
      this.layers = built.layers;
      this.paintGrid();
      TeachPaper.mount(holder, this.root);
      this.call = TeachPaper.commands('segment-board', {
        'segment.load': (v) => this.cmdLoad(v),
        'segment.set': (v) => this.cmdLoad(v),
        'segment.count': (v, hurry) => this.cmdCount(v, hurry),
        'segment.divide': (v, hurry) => this.cmdDivide(v, hurry),
        'segment.ghost': (v, hurry) => this.cmdGhost(v, hurry),
        'segment.unfold': (v, hurry) => this.cmdUnfold(v, hurry),
        'segment.overlay': (v, hurry) => this.cmdOverlay(v, hurry),
        'point.highlight': (v) => this.cmdPoint('highlighted', v),
        'point.spotlight': (v) => this.cmdPoint('spotlighted', v),
        'point.clear': () => this.cmdClearPoint(),
        'positions.rect': (v) => this.cmdRect(v),
      });
      this.render();
    }

    private paintGrid(): void {
      this.layers.bg.replaceChildren();
      for (let x = 32; x < VW; x += 32) {
        this.layers.bg.append(
          shape('line', { class: 'lg-sb-grid-line', x1: x, y1: 0, x2: x, y2: VH }),
        );
      }
      for (let y = 32; y < VH; y += 32) {
        this.layers.bg.append(
          shape('line', { class: 'lg-sb-grid-line', x1: 0, y1: y, x2: VW, y2: y }),
        );
      }
    }

    override stop(): void {
      this.animState.token += 1;
      delete this.root.dataset['animating'];
      if (this.animState.raf !== null) {
        cancelAnimationFrame(this.animState.raf);
        this.animState.raf = null;
      }
      const pending = this.animState.resolve;
      this.animState.resolve = null;
      pending?.();
    }

    /** Runs a 60fps domain animation; never skipped for reduced motion, only hurry=true. */
    private animate(
      durationMs: number,
      hurry: boolean,
      onFrame: (rawT: number) => void,
      onDone?: () => void,
    ): Promise<void> {
      this.stop();
      if (!hurry && durationMs > 0) {
        return this.startFrameLoop(durationMs, onFrame, onDone);
      }
      onFrame(1);
      onDone?.();
      return Promise.resolve();
    }

    private startFrameLoop(
      durationMs: number,
      onFrame: (rawT: number) => void,
      onDone?: () => void,
    ): Promise<void> {
      const myToken = this.animState.token;
      this.root.dataset['animating'] = 'true';
      return new Promise((resolve) => {
        this.animState.resolve = resolve;
        const t0 = performance.now();
        const end = (ok: boolean): void => {
          this.animState.raf = null;
          delete this.root.dataset['animating'];
          if (this.animState.resolve === resolve) this.animState.resolve = null;
          if (ok) onDone?.();
          resolve();
        };
        const step = (now: number): void => {
          if (myToken !== this.animState.token || !this.root.isConnected) {
            end(false);
            return;
          }
          const raw = clamp01((now - t0) / durationMs);
          onFrame(raw);
          if (raw < 1) this.animState.raf = requestAnimationFrame(step);
          else end(true);
        };
        this.animState.raf = requestAnimationFrame(step);
      });
    }

    override fit(view: LessonSize | null): LessonSize | null {
      this.viewLimits = TeachPaper.view(view);
      TeachPaper.fitScale(this.root, '--lg-sb-k', this.viewLimits, MIN_K);
      return null;
    }

    override getState(): SbState {
      return util.clone(this.state);
    }

    override setState(snapshot: unknown): void {
      this.stop();
      const rec = util.clone(record(snapshot));
      const parsed = parseSceneInto(defaultState(), rec);
      if (rec['countState'] !== undefined) {
        parsed.countState = rec['countState'] as SbCountState | null;
      }
      if (rec['divideState'] !== undefined) {
        parsed.divideState = rec['divideState'] as SbDivideState | null;
      }
      if (rec['probe'] !== undefined) parsed.probe = rec['probe'] as SbProbe | null;
      this.state = parsed;
      this.render();
    }

    private cue(name: LessonSoundCueKind): void {
      if (!this.practiceMode) Sound.cue(name);
    }

    private onTap(id: string): void {
      if (this.practiceMode) return;
      this.cue('tick');
      this.emit({ name: 'segment.tap', id });
    }

    private bindNode(map: Map<string, Element>, id: string, el: Element): void {
      el.setAttribute('data-id', id);
      if (map.get(id) !== el) el.addEventListener('click', () => this.onTap(id));
      map.set(id, el);
    }

    private registerTarget(id: string, svgGroup: Element | null, chipEl: HTMLElement | null): void {
      if (id === '') return;
      if (svgGroup !== null) {
        svgGroup.classList.add('lg-sb-item');
        this.bindNode(this.idElements, id, svgGroup);
      }
      if (chipEl !== null) {
        this.bindNode(this.chipElements, id, chipEl);
        if (!this.idElements.has(id)) this.idElements.set(id, chipEl);
      }
    }

    private addChip(opts: SbChipOpts): HTMLElement {
      const chip = element('div', 'lg-sb-chip');
      const leftPct = clamp((opts.x / VW) * 100, 7, 93).toFixed(2);
      const topPct = clamp((opts.y / VH) * 100, 9, 91).toFixed(2);
      chip.style.cssText = `left:${leftPct}%;top:${topPct}%`;
      if (opts.variant !== undefined) chip.dataset['variant'] = opts.variant;
      if (opts.tone !== undefined) chip.dataset['tone'] = opts.tone;
      if (opts.size !== undefined) chip.dataset['size'] = opts.size;
      if (opts.pop === true) chip.dataset['pop'] = 'true';
      if (opts.ghost === true) chip.dataset['ghost'] = 'true';
      writeMath(chip, opts.content);
      this.chrome.chips.append(chip);
      if (opts.id !== undefined) this.registerTarget(opts.id, null, chip);
      return chip;
    }

    private chromeUnchanged(nextReadout: string, nextCaption: string): boolean {
      const sig = this.chromeSig;
      return (
        sig.init &&
        sig.title === this.state.title &&
        sig.badge === this.state.badge &&
        sig.readout === nextReadout &&
        sig.caption === nextCaption
      );
    }

    private toggleChromeVisibility(): void {
      const { title, badge, left, head, readout, caption } = this.chrome;
      const show = (el: HTMLElement, visible: boolean): void => {
        el.style.display = visible ? '' : 'none';
      };
      const titleOn = this.state.title !== '';
      const badgeOn = this.state.badge !== '';
      const leftOn = titleOn || badgeOn;
      const readoutOn = readout.childNodes.length > 0;
      show(title, titleOn);
      show(badge, badgeOn);
      show(left, leftOn);
      show(head, leftOn || readoutOn);
      head.dataset['onlyReadout'] = String(!leftOn && readoutOn);
      show(caption, caption.childNodes.length > 0);
    }

    private syncChromeBar(): boolean {
      const nextReadout = `${this.state.readoutTone}|${contentKey(this.state.readout)}`;
      const nextCaption = contentKey(this.state.caption);
      if (this.chromeUnchanged(nextReadout, nextCaption)) return false;
      const prevHead = this.chrome.head.style.display !== 'none';
      const prevCap = this.chrome.caption.style.display !== 'none';
      this.chrome.title.textContent = this.state.title;
      this.chrome.badge.textContent = this.state.badge;
      this.chrome.readout.dataset['tone'] = this.state.readoutTone;
      this.chrome.readout.replaceChildren();
      writeMath(this.chrome.readout, this.state.readout);
      this.chrome.caption.replaceChildren();
      writeMath(this.chrome.caption, this.state.caption);
      this.chromeSig = {
        title: this.state.title,
        badge: this.state.badge,
        readout: nextReadout,
        caption: nextCaption,
        init: true,
      };
      this.toggleChromeVisibility();
      return (
        (this.chrome.head.style.display !== 'none') !== prevHead ||
        (this.chrome.caption.style.display !== 'none') !== prevCap
      );
    }

    private applyPointAnnotations(): void {
      const hiSet = new Set(this.state.highlighted);
      const spSet = new Set(this.state.spotlighted);
      const mark = (el: Element, id: string): void => {
        el.toggleAttribute('data-highlighted', hiSet.has(id));
        el.toggleAttribute('data-spotlight', spSet.has(id));
        el.toggleAttribute('data-dimmed', spSet.size > 0 && !spSet.has(id));
        if (hiSet.has(id)) el.setAttribute('data-highlighted', 'true');
        if (spSet.has(id)) el.setAttribute('data-spotlight', 'true');
        if (spSet.size > 0 && !spSet.has(id)) el.setAttribute('data-dimmed', 'true');
      };
      for (const [id, el] of this.idElements) mark(el, id);
      for (const [id, el] of this.chipElements) mark(el, id);
    }

    private render(animating = false): void {
      const chromeResized = this.syncChromeBar();
      this.layers.under.replaceChildren();
      this.layers.main.replaceChildren();
      this.layers.fg.replaceChildren();
      this.chrome.chips.replaceChildren();
      this.idElements.clear();
      this.chipElements.clear();

      const ctx: SbRenderCtx = {
        underLayer: this.layers.under,
        mainLayer: this.layers.main,
        fgLayer: this.layers.fg,
        state: this.state,
        addChip: (opts) => this.addChip(opts),
        registerTarget: (id, svgG, chip) => this.registerTarget(id, svgG, chip),
      };

      if (this.state.kind === 'line') renderLineScene(ctx);
      else if (this.state.kind === 'polyline') renderPolylineScene(ctx);
      else if (this.state.kind === 'ropeFold') renderRopeFoldScene(ctx);
      else renderTicksScene(ctx);

      this.applyPointAnnotations();
      if (this.viewLimits !== null && (!animating || chromeResized)) {
        TeachPaper.fitScale(this.root, '--lg-sb-k', this.viewLimits, MIN_K);
      }
    }

    /* ---------------- Command Handlers ---------------- */

    private applyMetaPatch(opts: Readonly<Record<string, unknown>>): void {
      const s = this.state;
      if (opts['readout'] !== undefined) s.readout = opts['readout'];
      if (opts['readoutTone'] !== undefined) s.readoutTone = toneOf(opts['readoutTone'], 'blue');
      if (opts['unit'] !== undefined) s.unit = text(opts['unit']);
      if (opts['caption'] !== undefined) s.caption = opts['caption'];
      if (opts['badge'] !== undefined) s.badge = text(opts['badge']);
      if (opts['title'] !== undefined) s.title = text(opts['title']);
    }

    private ensureLineMode(opts: Readonly<Record<string, unknown>>): void {
      if (this.state.kind !== 'line' || opts['points'] !== undefined) {
        this.state = parseSceneInto(this.state, { ...opts, kind: 'line' });
      }
      if (opts['readout'] === undefined) this.state.readout = '';
      this.applyMetaPatch(opts);
    }

    private finishWithReadout(
      opts: Readonly<Record<string, unknown>>,
      hurry: boolean,
      cueKind: LessonSoundCueKind,
      fallbackTone: SbTone = 'good',
    ): void {
      if (opts['finalReadout'] !== undefined) {
        this.state.readout = opts['finalReadout'];
        this.state.readoutTone = toneOf(opts['readoutTone'], fallbackTone);
      }
      this.render();
      if (!hurry) this.cue(cueKind);
    }

    private cmdLoad(value: unknown): void {
      this.stop();
      this.state = parseSceneInto(this.state, value);
      this.render();
      this.cue('pop');
    }

    private cmdCount(value: unknown, hurry: boolean): Promise<void> {
      const opts = record(value);
      this.ensureLineMode(opts);
      this.state.divideState = null;
      const cs = buildCountState(opts, this.state, 0);
      this.state.countState = cs;
      const total = cs.pairs.length;
      if (total === 0) {
        this.render();
        return Promise.resolve();
      }
      let lastPairIdx = -1;
      this.cue('move');
      return this.animate(
        numOf(opts['duration'], Math.min(3200, Math.max(1100, total * 340))),
        hurry,
        (rawT) => {
          cs.progress = rawT;
          const idx = Math.min(total - 1, Math.floor(rawT * total));
          if (idx !== lastPairIdx) {
            lastPairIdx = idx;
            if (!hurry && rawT < 1) this.cue('tick');
          }
          this.render(true);
        },
        () => {
          cs.progress = 1;
          this.finishWithReadout(opts, hurry, 'pop');
        },
      );
    }

    private cmdDivide(value: unknown, hurry: boolean): Promise<void> {
      const opts = record(value);
      this.ensureLineMode(opts);
      this.state.countState = null;
      const dv = buildDivideState(opts, this.state, 0);
      this.state.divideState = dv;
      const nParts = Math.max(1, dv.parts.length);
      let lastTicked = -1;
      this.cue('branch');
      return this.animate(
        numOf(opts['duration'], 1250),
        hurry,
        (rawT) => {
          dv.progress = rawT;
          const stepIdx = Math.min(nParts - 1, Math.floor(rawT * nParts));
          if (stepIdx !== lastTicked && rawT < 0.98) {
            lastTicked = stepIdx;
            if (!hurry) this.cue('tick');
          }
          this.render(true);
        },
        () => {
          dv.progress = 1;
          this.finishWithReadout(opts, hurry, 'pop');
        },
      );
    }

    private prepareGhostList(opts: Readonly<Record<string, unknown>>): SbGhost[] {
      const keepGhosts = opts['keepGhosts'] === true && this.state.kind === 'line';
      const prevGhosts = keepGhosts
        ? this.state.ghosts.map((g) => ({ ...g, revealed: true, progress: 1, justPopped: false }))
        : [];
      this.ensureLineMode(opts);
      this.state.countState = null;
      const incoming = parseGhosts(opts['ghosts'], prevGhosts.length).map((g) => ({
        ...g,
        revealed: false,
        progress: 0,
        justPopped: false,
      }));
      const seen = new Set(prevGhosts.map((g) => g.id));
      const added = incoming.filter((g) => !seen.has(g.id));
      this.state.ghosts = keepGhosts ? [...prevGhosts, ...added] : incoming;
      return keepGhosts ? added : incoming;
    }

    private stepGhostItems(list: readonly SbGhost[], rawT: number, hurry: boolean): void {
      const nAnim = Math.max(1, list.length);
      list.forEach((gh, idx) => {
        const start = (idx / nAnim) * 0.45;
        const dur = Math.max(0.35, (0.95 - start) / Math.max(1, nAnim - idx));
        if (!gh.revealed && (rawT >= start || rawT >= 0.99)) {
          gh.revealed = true;
          gh.justPopped = !hurry;
          if (!hurry) this.cue('tick');
        } else {
          gh.justPopped = false;
        }
        if (gh.revealed) gh.progress = hurry ? 1 : clamp01((rawT - start) / dur);
      });
    }

    private cmdGhost(value: unknown, hurry: boolean): Promise<void> {
      const opts = record(value);
      const animateList = this.prepareGhostList(opts);
      const hasMove = opts['fromPos'] !== undefined && opts['toPos'] !== undefined;
      const fromPos = numOf(opts['fromPos'], this.state.points.at(0)?.pos ?? 0);
      const toPos = numOf(opts['toPos'], animateList.at(-1)?.pos ?? fromPos);
      const probeTone = toneOf(opts['tone'], animateList.at(0)?.tone ?? 'amber');
      this.cue('move');
      return this.animate(
        numOf(opts['duration'], 1100),
        hurry,
        (rawT) => {
          this.state.probe =
            hasMove && rawT < 0.99
              ? { pos: lerp(fromPos, toPos, easeInOut(rawT)), tone: probeTone }
              : null;
          this.stepGhostItems(animateList, rawT, hurry);
          this.render(true);
        },
        () => {
          this.state.probe = null;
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

    private prepareUnfoldKind(opts: Readonly<Record<string, unknown>>): void {
      const reqKind = text(opts['kind']);
      const isPoly =
        reqKind === 'polyline' || (opts['segments'] !== undefined && reqKind !== 'ropeFold');
      const isRope =
        reqKind === 'ropeFold' ||
        opts['rope'] !== undefined ||
        opts['cutAt'] !== undefined ||
        opts['foldEnd'] !== undefined;
      if (isPoly) {
        this.state = parseSceneInto(this.state, { ...opts, kind: 'polyline', unfoldProgress: 0 });
      } else if (isRope) {
        this.state = parseSceneInto(this.state, { ...opts, kind: 'ropeFold', unfoldProgress: 0 });
      }
      if (opts['readout'] === undefined) this.state.readout = '';
      this.applyMetaPatch(opts);
    }

    private cmdUnfold(value: unknown, hurry: boolean): Promise<void> {
      const opts = record(value);
      this.prepareUnfoldKind(opts);
      const isRope = this.state.kind === 'ropeFold';
      const curProg = isRope ? this.state.rope.unfoldProgress : this.state.unfoldProgress;
      const startP = opts['from'] !== undefined ? clamp01(numOf(opts['from'], 0)) : curProg;
      const endP = opts['to'] !== undefined ? clamp01(numOf(opts['to'], 1)) : 1;
      let cutCued = startP >= 0.16;
      this.cue('move');
      return this.animate(
        numOf(opts['duration'], isRope ? 1750 : 1500),
        hurry,
        (rawT) => {
          const cur = lerp(startP, endP, rawT);
          if (isRope) {
            this.state.rope.unfoldProgress = cur;
            if (!cutCued && cur >= 0.16) {
              cutCued = true;
              if (!hurry) this.cue('split');
            }
          } else {
            this.state.unfoldProgress = cur;
          }
          this.render(true);
        },
        () => {
          if (isRope) this.state.rope.unfoldProgress = endP;
          else this.state.unfoldProgress = endP;
          this.finishWithReadout(opts, hurry, 'merge');
        },
      );
    }

    private cmdOverlay(value: unknown, hurry: boolean): Promise<void> {
      const opts = record(value);
      if (
        this.state.kind !== 'ticks' ||
        opts['groups'] !== undefined ||
        opts['length'] !== undefined
      ) {
        this.state = parseSceneInto(this.state, { ...opts, kind: 'ticks', initialEmpty: true });
      }
      if (opts['addGroup'] !== undefined) {
        this.state.ticks.groups = [
          ...this.state.ticks.groups,
          ...parseTickGroups([opts['addGroup']]),
        ];
      }
      if (opts['dedupe'] !== undefined) this.state.ticks.dedupe = opts['dedupe'] !== false;
      if (opts['showSegments'] !== undefined) {
        this.state.ticks.showSegments = opts['showSegments'] !== false;
      }
      if (opts['readout'] === undefined) this.state.readout = '';
      this.applyMetaPatch(opts);

      const tk = this.state.ticks;
      const analysis = analyzeTickGroups(tk.groups);
      const stampEnd = tk.dedupe && analysis.overlaps.length > 0 ? 0.74 : 1;
      let lastStamped = -1;
      let dedupeCued = false;
      this.cue('move');
      return this.animate(
        numOf(opts['duration'], 1800),
        hurry,
        (rawT) => {
          tk.overlayProgress = rawT;
          const stampedNow = Math.floor(clamp01(rawT / stampEnd) * Math.max(1, analysis.totalRaw));
          if (stampedNow !== lastStamped && rawT < stampEnd) {
            lastStamped = stampedNow;
            if (!hurry) this.cue('tick');
          }
          if (!dedupeCued && rawT >= stampEnd && stampEnd < 1) {
            dedupeCued = true;
            if (!hurry) this.cue('merge');
          }
          this.render(true);
        },
        () => {
          tk.overlayProgress = 1;
          this.finishWithReadout(opts, hurry, 'pop');
        },
      );
    }

    private cmdPoint(field: 'highlighted' | 'spotlighted', value: unknown): void {
      const raw =
        typeof value === 'object' && value !== null && !Array.isArray(value)
          ? (record(value)['ids'] ?? record(value)['id'])
          : value;
      const ids = util.list(raw).map(text).filter(Boolean);
      this.state[field] = ids;
      this.applyPointAnnotations();
      if (ids.length > 0) this.cue('pop');
    }

    private cmdClearPoint(): void {
      this.state.spotlighted = [];
      this.state.highlighted = [];
      this.applyPointAnnotations();
    }

    private cmdRect(value: unknown): TeachRect | null {
      const key = typeof value === 'string' ? value : text(record(value)['id']);
      const node =
        key === '' ? this.root : (this.idElements.get(key) ?? this.chipElements.get(key));
      return TeachPaper.rect(node);
    }
  }

  LessonComponents.register('segment-board', {
    interfaces: ['segment', 'point', 'positions'],
    fluid: true,
    create: (holder, input, env) => new SegmentBoard(holder, input, env),
  });
}
