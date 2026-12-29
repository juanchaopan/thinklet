// ScaleArea (logic/scale-area): dynamic geometry-scaling & area-ratio board
// supporting three unified interactive modes:
//   - scale   : 1D length stretch (x k) -> 2D square-grid area expansion (1:k -> 1:k^2),
//               supporting map shrink (1:N), precision-part enlargement (N:1), and exact
//               rectangular grid tiling (rows x cols) for GCD square-cut problems
//   - overlap : two shapes (rect/circle) smoothly sliding into an overlapping bridge x
//               with toggleable overlap-fraction vs (1 - nonOverlap) complement labels
//   - split   : equal-height triangle subdivision (dropping dashed altitude h + base m:n)
//               and general polygon/rectangle cross-cut regions for area comparison
//
// Interfaces: area, point, positions.
//   area.load / area.set / area.stretch / area.overlap / area.cut
//   point.highlight / point.spotlight / point.clear
//   positions.rect
// Events: { name: 'area.tap', id } (audio cues silent in practice mode).
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  type SaTone = 'blue' | 'amber' | 'teal' | 'good' | 'wrong' | 'ink';
  type SaKind = 'scale' | 'overlap' | 'split';
  type SaLabelMode = 'fraction' | 'complement' | 'both';
  type SaBraceSide = 'top' | 'bottom' | 'left' | 'right';
  type SaChipVariant = 'pill' | 'tag' | 'plain';

  interface SaPalette {
    readonly stroke: string;
    readonly fill: string;
    readonly fillStrong: string;
  }

  interface Pt2 {
    readonly x: number;
    readonly y: number;
  }

  interface SaShapeSpec {
    readonly id: string;
    readonly shape: 'rect' | 'circle';
    readonly w: number;
    readonly h: number;
    readonly label: unknown;
    readonly fractionLabel: unknown;
    readonly nonOverlapLabel: unknown;
    readonly tone: SaTone;
  }

  interface SaBaseSplit {
    readonly id: string;
    readonly weight: number;
    readonly baseLabel: unknown;
    readonly areaLabel: unknown;
    readonly divLabel: string;
    readonly tone: SaTone;
  }

  interface SaRegion {
    readonly id: string;
    readonly points: Pt2[];
    readonly label: unknown;
    readonly tone: SaTone;
    revealed: boolean;
  }

  interface SaCutLine {
    readonly id: string;
    readonly x1: number;
    readonly y1: number;
    readonly x2: number;
    readonly y2: number;
    readonly dashed: boolean;
    readonly tone: SaTone;
  }

  interface SaVertex {
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly label: string;
    readonly dx: number;
    readonly dy: number;
  }

  interface SaSplitBrace {
    readonly id: string;
    readonly side: SaBraceSide;
    readonly start: number;
    readonly end: number;
    readonly label: unknown;
    readonly tone: SaTone;
  }

  interface SaState {
    kind: SaKind;
    title: string;
    badge: string;
    readout: unknown;
    readoutTone: SaTone;
    caption: unknown;
    highlighted: string[];
    spotlighted: string[];
    scaleLayout: 'factor' | 'grid';
    direction: 'shrink' | 'enlarge';
    factor: number;
    gridK: number;
    ratioLabel: unknown;
    fromLabel: unknown;
    toLabel: unknown;
    unitEdgeLabel: unknown;
    scaledEdgeLabel: unknown;
    unitAreaLabel: unknown;
    scaledAreaLabel: unknown;
    unitTone: SaTone;
    scaledTone: SaTone;
    rows: number;
    cols: number;
    widthLabel: unknown;
    heightLabel: unknown;
    tileLabel: unknown;
    gridTotalLabel: unknown;
    highlightTile: boolean;
    stretchProgress: number;
    shapeA: SaShapeSpec;
    shapeB: SaShapeSpec;
    overlapId: string;
    overlapRatio: number;
    overlapLabel: unknown;
    overlapTone: SaTone;
    labelMode: SaLabelMode;
    overlapProgress: number;
    splitLayout: 'triangle' | 'regions';
    apexRatio: number;
    apexLabel: string;
    baseLeftLabel: string;
    baseRightLabel: string;
    altitudeLabel: unknown;
    baseSplits: SaBaseSplit[];
    aspect: number;
    regions: SaRegion[];
    cutLines: SaCutLine[];
    vertices: SaVertex[];
    splitBraces: SaSplitBrace[];
    cutProgress: number;
  }

  interface SaChipOpts {
    readonly id?: string;
    readonly x: number;
    readonly y: number;
    readonly content: unknown;
    readonly tone?: SaTone;
    readonly variant?: SaChipVariant;
    readonly ghost?: boolean;
    readonly pop?: boolean;
  }

  interface SaRenderCtx {
    readonly defs: SVGDefsElement;
    readonly ghostLayer: SVGGElement;
    readonly mainLayer: SVGGElement;
    readonly fgLayer: SVGGElement;
    readonly state: SaState;
    readonly uid: number;
    readonly arrowId: (tone: SaTone) => string;
    readonly addChip: (opts: SaChipOpts) => HTMLElement;
    readonly bindTarget: (id: string, svgG: Element | null, chip: HTMLElement | null) => void;
  }

  const VIEW_W = 640;
  const VIEW_H = 290;
  const SCALE_FLOOR = 0.65;

  const { util } = LessonComponents;
  const { element, shape, text, record, writeMath } = TeachPaper;
  const {
    clamp01,
    easeOut,
    easeInOut,
    lerp,
    arrowDefs,
    curlyBracePath,
    createRunner,
    syncHighlights,
  } = AnimKit;

  let nextBoardId = 0;

  const makePalette = (stroke: string, base: string, fillPct: number): SaPalette => ({
    stroke,
    fill: `color-mix(in srgb, ${base} ${fillPct}%, var(--th-sheet-a))`,
    fillStrong: `color-mix(in srgb, ${base} ${Math.min(fillPct + 12, 42)}%, var(--th-sheet-a))`,
  });

  const PALETTE: Readonly<Record<SaTone, SaPalette>> = {
    blue: makePalette('var(--th-accent)', 'var(--th-accent)', 18),
    amber: makePalette('var(--th-alert)', 'var(--th-alert)', 22),
    teal: makePalette('var(--th-wood-a)', 'var(--th-wood-a)', 18),
    good: makePalette('var(--th-glass-right)', 'var(--th-glass-right)', 18),
    wrong: makePalette('var(--th-wrong)', 'var(--th-wrong)', 15),
    ink: makePalette('var(--th-ink-strong)', 'var(--th-staff)', 13),
  };
  const CYCLE_TONES: readonly SaTone[] = ['blue', 'teal', 'amber', 'good'];

  const isSaTone = (s: string): s is SaTone => Object.hasOwn(PALETTE, s);
  const asTone = (raw: unknown, fallback: SaTone = 'blue'): SaTone => {
    const s = text(raw);
    return isSaTone(s) ? s : fallback;
  };
  const asNum = (raw: unknown, fallback = 0): number => {
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
  };
  const bound = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
  const dec1 = (v: number): string => v.toFixed(1);
  const cleanNum = (n: number, places = 1): string => String(Number(n.toFixed(places)));
  const isSaKind = (s: string): s is SaKind => s === 'scale' || s === 'overlap' || s === 'split';
  const asLabelMode = (raw: unknown): SaLabelMode => {
    const lm = text(raw);
    return lm === 'complement' || lm === 'both' ? lm : 'fraction';
  };

  /** Cache key for comparing KaTeX or text chrome fields between frames. */
  const chromeHash = (val: unknown): string => {
    if (val === undefined || val === null || val === '') return '';
    if (typeof val !== 'object') return `s:${text(val)}`;
    const obj = record(val);
    const tex = text(obj['tex']);
    return tex !== '' ? `t:${tex}` : `p:${text(obj['text'])}`;
  };

  /** Area-weighted geometric centroid of a simple polygon. */
  const polygonCentroid = (pts: readonly Pt2[]): Pt2 => {
    if (pts.length === 0) return { x: VIEW_W / 2, y: VIEW_H / 2 };
    const mean = (): Pt2 => ({
      x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
      y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
    });
    if (pts.length <= 2) return mean();
    let area2 = 0;
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const cross = a.x * b.y - b.x * a.y;
      area2 += cross;
      cx += (a.x + b.x) * cross;
      cy += (a.y + b.y) * cross;
    }
    return Math.abs(area2) < 1e-4 ? mean() : { x: cx / (3 * area2), y: cy / (3 * area2) };
  };

  /* ==================== State Normalization ==================== */

  const defaultShapeA = (): SaShapeSpec => ({
    id: 'shapeA',
    shape: 'rect',
    w: 220,
    h: 118,
    label: '甲',
    fractionLabel: '$\\frac{2}{7}$',
    nonOverlapLabel: '$1-\\frac{2}{7}=\\frac{5}{7}$',
    tone: 'blue',
  });

  const defaultShapeB = (): SaShapeSpec => ({
    id: 'shapeB',
    shape: 'rect',
    w: 192,
    h: 118,
    label: '乙',
    fractionLabel: '$\\frac{2}{5}$',
    nonOverlapLabel: '$1-\\frac{2}{5}=\\frac{3}{5}$',
    tone: 'teal',
  });

  const defaultBaseSplits = (): SaBaseSplit[] => [
    { id: 'tri-1', weight: 3, baseLabel: '$3$', areaLabel: '$S_1$', divLabel: '', tone: 'blue' },
    { id: 'tri-2', weight: 4, baseLabel: '$4$', areaLabel: '$S_2$', divLabel: '', tone: 'teal' },
  ];

  const BASE_SCALE_STATE = {
    scaleLayout: 'factor' as const,
    direction: 'shrink' as const,
    factor: 3,
    gridK: 3,
    ratioLabel: '$1 : 3$',
    fromLabel: '图上',
    toLabel: '实际',
    unitEdgeLabel: '$1\\text{ cm}$',
    scaledEdgeLabel: '$3\\text{ cm}$',
    unitAreaLabel: '$1\\text{ cm}^2$',
    scaledAreaLabel: '$9\\text{ cm}^2$',
    unitTone: 'blue' as const,
    scaledTone: 'teal' as const,
    rows: 3,
    cols: 5,
    widthLabel: '$35\\text{ cm}$',
    heightLabel: '$21\\text{ cm}$',
    tileLabel: '$7\\text{ cm}$',
    gridTotalLabel: '$5 \\times 3 = 15$',
    highlightTile: true,
    stretchProgress: 0,
  };

  const initialBoardState = (): SaState => ({
    kind: 'scale',
    title: '',
    badge: '',
    readout: '',
    readoutTone: 'blue',
    caption: '',
    highlighted: [],
    spotlighted: [],
    ...BASE_SCALE_STATE,
    shapeA: defaultShapeA(),
    shapeB: defaultShapeB(),
    overlapId: 'overlap',
    overlapRatio: 0.36,
    overlapLabel: '$x$',
    overlapTone: 'amber',
    labelMode: 'fraction',
    overlapProgress: 0,
    splitLayout: 'triangle',
    apexRatio: 0.38,
    apexLabel: 'A',
    baseLeftLabel: 'B',
    baseRightLabel: 'C',
    altitudeLabel: '$h$',
    baseSplits: defaultBaseSplits(),
    aspect: 1.72,
    regions: [],
    cutLines: [],
    vertices: [],
    splitBraces: [],
    cutProgress: 0,
  });

  const parseShapeSpec = (raw: unknown, fallback: SaShapeSpec): SaShapeSpec => {
    const obj = record(raw);
    return {
      id: text(obj['id']) || fallback.id,
      shape: text(obj['shape']) === 'circle' ? 'circle' : 'rect',
      w: bound(asNum(obj['w'], fallback.w), 96, 260),
      h: bound(asNum(obj['h'], fallback.h), 86, 152),
      label: obj['label'] ?? fallback.label,
      fractionLabel: obj['fractionLabel'] ?? fallback.fractionLabel,
      nonOverlapLabel: obj['nonOverlapLabel'] ?? fallback.nonOverlapLabel,
      tone: asTone(obj['tone'], fallback.tone),
    };
  };

  const parseBaseSplits = (raw: unknown): SaBaseSplit[] => {
    const list = util.list(raw);
    if (list.length === 0) return initialBoardState().baseSplits;
    return list.map((item, idx) => {
      const s = record(item);
      const w = Math.max(0.2, asNum(s['weight'], 1));
      return {
        id: text(s['id']) || `tri-${idx + 1}`,
        weight: w,
        baseLabel: s['baseLabel'] ?? `$${cleanNum(w, 0)}$`,
        areaLabel: s['areaLabel'] ?? `$S_${idx + 1}$`,
        divLabel: text(s['divLabel']),
        tone: asTone(s['tone'], CYCLE_TONES[idx % CYCLE_TONES.length]),
      };
    });
  };

  const parsePolygonPoints = (raw: unknown): Pt2[] =>
    util
      .list(raw)
      .map((pt) => {
        if (Array.isArray(pt) && pt.length >= 2) {
          return { x: asNum(pt[0], 0), y: asNum(pt[1], 0) };
        }
        const p = record(pt);
        return { x: asNum(p['x'], 0), y: asNum(p['y'], 0) };
      })
      .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));

  const parseRegions = (raw: unknown): SaRegion[] =>
    util.list(raw).map((item, idx) => {
      const r = record(item);
      return {
        id: text(r['id']) || `reg-${idx + 1}`,
        points: parsePolygonPoints(r['points']),
        label: r['label'] ?? '',
        tone: asTone(r['tone'], CYCLE_TONES[idx % CYCLE_TONES.length]),
        revealed: r['revealed'] !== false,
      };
    });

  const parseCutLines = (raw: unknown): SaCutLine[] =>
    util.list(raw).map((item, idx) => {
      const l = record(item);
      return {
        id: text(l['id']) || `cut-${idx + 1}`,
        x1: asNum(l['x1'], 0),
        y1: asNum(l['y1'], 0),
        x2: asNum(l['x2'], 100),
        y2: asNum(l['y2'], 100),
        dashed: l['dashed'] === true,
        tone: asTone(l['tone'], 'ink'),
      };
    });

  const parseVertices = (raw: unknown): SaVertex[] =>
    util.list(raw).map((item, idx) => {
      const v = record(item);
      return {
        id: text(v['id']) || `v-${idx + 1}`,
        x: asNum(v['x'], 0),
        y: asNum(v['y'], 0),
        label: text(v['label']),
        dx: asNum(v['dx'], 0),
        dy: asNum(v['dy'], -12),
      };
    });

  const parseSplitBraces = (raw: unknown): SaSplitBrace[] =>
    util.list(raw).map((item, idx) => {
      const b = record(item);
      const s = text(b['side']);
      const side: SaBraceSide = s === 'bottom' || s === 'left' || s === 'right' ? s : 'top';
      return {
        id: text(b['id']) || `brace-${idx + 1}`,
        side,
        start: asNum(b['start'], 0),
        end: asNum(b['end'], 100),
        label: b['label'] ?? '',
        tone: asTone(b['tone'], 'blue'),
      };
    });

  const populateFactorTitles = (
    next: SaState,
    inp: Readonly<Record<string, unknown>>,
    isEnlarge: boolean,
  ): void => {
    const fStr = cleanNum(next.factor, 0);
    next.ratioLabel = inp['ratioLabel'] ?? (isEnlarge ? `$${fStr} : 1$` : `$1 : ${fStr}$`);
    next.fromLabel =
      inp['fromLabel'] !== undefined ? inp['fromLabel'] : isEnlarge ? '实物' : '图上';
    next.toLabel = inp['toLabel'] !== undefined ? inp['toLabel'] : isEnlarge ? '图纸' : '实际';
  };

  const populateFactorLabels = (next: SaState, inp: Readonly<Record<string, unknown>>): void => {
    const isEnlarge = next.direction === 'enlarge';
    const unitTag = isEnlarge ? 'mm' : 'cm';
    const fStr = cleanNum(next.factor, 0);
    populateFactorTitles(next, inp, isEnlarge);
    next.unitEdgeLabel = inp['unitEdgeLabel'] ?? `$1\\text{ ${unitTag}}$`;
    next.scaledEdgeLabel = inp['scaledEdgeLabel'] ?? `$${fStr}\\text{ ${unitTag}}$`;
    next.unitAreaLabel = inp['unitAreaLabel'] ?? `$1\\text{ ${unitTag}}^2$`;
    next.scaledAreaLabel =
      inp['scaledAreaLabel'] ?? `$${cleanNum(next.factor * next.factor, 0)}\\text{ ${unitTag}}^2$`;
    next.unitTone = asTone(inp['unitTone'], 'blue');
    next.scaledTone = asTone(inp['scaledTone'], isEnlarge ? 'amber' : 'teal');
  };

  const populateGridFields = (next: SaState, inp: Readonly<Record<string, unknown>>): void => {
    next.rows = bound(Math.round(asNum(inp['rows'], 3)), 1, 8);
    next.cols = bound(Math.round(asNum(inp['cols'], 5)), 1, 10);
    next.widthLabel = inp['widthLabel'] ?? `$${next.cols}$`;
    next.heightLabel = inp['heightLabel'] ?? `$${next.rows}$`;
    next.tileLabel = inp['tileLabel'] ?? '$1 \\times 1$';
    next.gridTotalLabel =
      inp['gridTotalLabel'] ?? `$${next.cols} \\times ${next.rows} = ${next.cols * next.rows}$`;
    next.highlightTile = inp['highlightTile'] !== false;
    next.stretchProgress = clamp01(
      asNum(inp['stretchProgress'], inp['stretched'] === true ? 1 : 0),
    );
  };

  const populateScaleFields = (next: SaState, inp: Readonly<Record<string, unknown>>): void => {
    const hasDims =
      inp['rows'] !== undefined || inp['cols'] !== undefined || text(inp['layout']) === 'grid';
    next.scaleLayout = hasDims && text(inp['layout']) !== 'factor' ? 'grid' : 'factor';
    next.direction = text(inp['direction']) === 'enlarge' ? 'enlarge' : 'shrink';
    next.factor = Math.max(1.5, asNum(inp['factor'], 3));
    next.gridK = bound(Math.round(asNum(inp['gridK'], next.factor)), 2, 6);
    populateFactorLabels(next, inp);
    populateGridFields(next, inp);
  };

  const copyDefined = <T extends object>(
    target: T,
    src: Readonly<Record<string, unknown>>,
    keys: ReadonlyArray<keyof T & string>,
  ): void => {
    for (const k of keys) {
      if (src[k] !== undefined) (target as Record<string, unknown>)[k] = src[k];
    }
  };

  const resolveProgressField = (
    inp: Readonly<Record<string, unknown>>,
    progKey: string,
    flagKey: string,
    fallback: number,
  ): number => {
    if (inp[progKey] !== undefined) return clamp01(asNum(inp[progKey], fallback));
    if (inp[flagKey] !== undefined) return inp[flagKey] === true ? 1 : 0;
    return fallback;
  };

  const mergeScaleLayout = (next: SaState, inp: Readonly<Record<string, unknown>>): void => {
    const prevLayout = next.scaleLayout;
    if (inp['layout'] !== undefined || inp['rows'] !== undefined || inp['cols'] !== undefined) {
      const hasDims =
        inp['rows'] !== undefined || inp['cols'] !== undefined || text(inp['layout']) === 'grid';
      next.scaleLayout = hasDims && text(inp['layout']) !== 'factor' ? 'grid' : 'factor';
    }
    if (prevLayout === next.scaleLayout) return;
    if (next.scaleLayout === 'grid') populateGridFields(next, inp);
    else populateFactorLabels(next, inp);
  };

  const mergeScaleNums = (next: SaState, inp: Readonly<Record<string, unknown>>): void => {
    if (inp['direction'] !== undefined) {
      next.direction = text(inp['direction']) === 'enlarge' ? 'enlarge' : 'shrink';
    }
    if (inp['factor'] !== undefined) {
      next.factor = Math.max(1.5, asNum(inp['factor'], next.factor));
      if (inp['gridK'] === undefined) next.gridK = bound(Math.round(next.factor), 2, 6);
    }
    if (inp['gridK'] !== undefined) {
      next.gridK = bound(Math.round(asNum(inp['gridK'], next.gridK)), 2, 6);
    }
    if (inp['rows'] !== undefined) {
      next.rows = bound(Math.round(asNum(inp['rows'], next.rows)), 1, 8);
    }
    if (inp['cols'] !== undefined) {
      next.cols = bound(Math.round(asNum(inp['cols'], next.cols)), 1, 10);
    }
  };

  const mergeScaleFields = (next: SaState, inp: Readonly<Record<string, unknown>>): void => {
    mergeScaleLayout(next, inp);
    mergeScaleNums(next, inp);
    copyDefined(next, inp, [
      'ratioLabel',
      'fromLabel',
      'toLabel',
      'unitEdgeLabel',
      'scaledEdgeLabel',
      'unitAreaLabel',
      'scaledAreaLabel',
      'widthLabel',
      'heightLabel',
      'tileLabel',
      'gridTotalLabel',
    ]);
    if (inp['unitTone'] !== undefined) next.unitTone = asTone(inp['unitTone'], next.unitTone);
    if (inp['scaledTone'] !== undefined) {
      next.scaledTone = asTone(inp['scaledTone'], next.scaledTone);
    }
    if (inp['highlightTile'] !== undefined) next.highlightTile = inp['highlightTile'] !== false;
    next.stretchProgress = resolveProgressField(
      inp,
      'stretchProgress',
      'stretched',
      next.stretchProgress,
    );
  };

  const populateOverlapFields = (
    next: SaState,
    base: SaState,
    inp: Readonly<Record<string, unknown>>,
  ): void => {
    next.shapeA = parseShapeSpec(inp['shapeA'], base.shapeA);
    next.shapeB = parseShapeSpec(inp['shapeB'], base.shapeB);
    next.overlapId = text(inp['overlapId']) || 'overlap';
    next.overlapRatio = bound(asNum(inp['overlapRatio'], 0.36), 0.14, 0.72);
    next.overlapLabel = inp['overlapLabel'] ?? '$x$';
    next.overlapTone = asTone(inp['overlapTone'], 'amber');
    next.labelMode = asLabelMode(inp['labelMode']);
    next.overlapProgress = clamp01(
      asNum(inp['overlapProgress'], inp['overlapped'] === true ? 1 : 0),
    );
  };

  const mergeOverlapFields = (next: SaState, inp: Readonly<Record<string, unknown>>): void => {
    if (inp['shapeA'] !== undefined) next.shapeA = parseShapeSpec(inp['shapeA'], next.shapeA);
    if (inp['shapeB'] !== undefined) next.shapeB = parseShapeSpec(inp['shapeB'], next.shapeB);
    if (inp['overlapId'] !== undefined) next.overlapId = text(inp['overlapId']) || next.overlapId;
    if (inp['overlapRatio'] !== undefined) {
      next.overlapRatio = bound(asNum(inp['overlapRatio'], next.overlapRatio), 0.14, 0.72);
    }
    copyDefined(next, inp, ['overlapLabel']);
    if (inp['overlapTone'] !== undefined) {
      next.overlapTone = asTone(inp['overlapTone'], next.overlapTone);
    }
    if (inp['labelMode'] !== undefined) next.labelMode = asLabelMode(inp['labelMode']);
    next.overlapProgress = resolveProgressField(
      inp,
      'overlapProgress',
      'overlapped',
      next.overlapProgress,
    );
  };

  const populateSplitFields = (next: SaState, inp: Readonly<Record<string, unknown>>): void => {
    const hasRegions = util.list(inp['regions']).length > 0 || text(inp['layout']) === 'regions';
    next.splitLayout = hasRegions && text(inp['layout']) !== 'triangle' ? 'regions' : 'triangle';
    next.apexRatio = bound(asNum(inp['apexRatio'], 0.38), -0.18, 1.18);
    next.apexLabel = inp['apexLabel'] !== undefined ? text(inp['apexLabel']) : 'A';
    next.baseLeftLabel = inp['baseLeftLabel'] !== undefined ? text(inp['baseLeftLabel']) : 'B';
    next.baseRightLabel = inp['baseRightLabel'] !== undefined ? text(inp['baseRightLabel']) : 'C';
    next.altitudeLabel = inp['altitudeLabel'] ?? '$h$';
    next.baseSplits = parseBaseSplits(inp['baseSplits']);
    next.aspect = bound(asNum(inp['aspect'], 1.72), 0.7, 2.5);
    next.regions = parseRegions(inp['regions']);
    next.cutLines = parseCutLines(inp['cutLines']);
    next.vertices = parseVertices(inp['vertices']);
    next.splitBraces = parseSplitBraces(inp['braces']);
    next.cutProgress = clamp01(asNum(inp['cutProgress'], inp['cut'] === true ? 1 : 0));
  };

  const mergeSplitTriangleFields = (
    next: SaState,
    inp: Readonly<Record<string, unknown>>,
  ): void => {
    if (inp['apexRatio'] !== undefined) {
      next.apexRatio = bound(asNum(inp['apexRatio'], next.apexRatio), -0.18, 1.18);
    }
    if (inp['apexLabel'] !== undefined) next.apexLabel = text(inp['apexLabel']);
    if (inp['baseLeftLabel'] !== undefined) next.baseLeftLabel = text(inp['baseLeftLabel']);
    if (inp['baseRightLabel'] !== undefined) next.baseRightLabel = text(inp['baseRightLabel']);
    copyDefined(next, inp, ['altitudeLabel']);
    if (inp['baseSplits'] !== undefined) next.baseSplits = parseBaseSplits(inp['baseSplits']);
  };

  const mergeSplitRegionFields = (next: SaState, inp: Readonly<Record<string, unknown>>): void => {
    if (inp['aspect'] !== undefined) {
      next.aspect = bound(asNum(inp['aspect'], next.aspect), 0.7, 2.5);
    }
    if (inp['regions'] !== undefined) next.regions = parseRegions(inp['regions']);
    if (inp['cutLines'] !== undefined) next.cutLines = parseCutLines(inp['cutLines']);
    if (inp['vertices'] !== undefined) next.vertices = parseVertices(inp['vertices']);
    if (inp['braces'] !== undefined) next.splitBraces = parseSplitBraces(inp['braces']);
  };

  const mergeSplitFields = (next: SaState, inp: Readonly<Record<string, unknown>>): void => {
    if (inp['layout'] !== undefined || inp['regions'] !== undefined) {
      const hasRegions = util.list(inp['regions']).length > 0 || text(inp['layout']) === 'regions';
      next.splitLayout = hasRegions && text(inp['layout']) !== 'triangle' ? 'regions' : 'triangle';
    }
    mergeSplitTriangleFields(next, inp);
    mergeSplitRegionFields(next, inp);
    next.cutProgress = resolveProgressField(inp, 'cutProgress', 'cut', next.cutProgress);
  };

  const mergeChromeFields = (next: SaState, inp: Readonly<Record<string, unknown>>): void => {
    if (inp['title'] !== undefined) next.title = text(inp['title']);
    if (inp['badge'] !== undefined) next.badge = text(inp['badge']);
    copyDefined(next, inp, ['readout', 'caption']);
    if (inp['readoutTone'] !== undefined) {
      next.readoutTone = asTone(inp['readoutTone'], next.readoutTone);
    }
    if (inp['highlighted'] !== undefined) {
      next.highlighted = util.list(inp['highlighted']).map(text).filter(Boolean);
    }
    if (inp['spotlighted'] !== undefined) {
      next.spotlighted = util.list(inp['spotlighted']).map(text).filter(Boolean);
    }
  };

  const buildFreshScene = (targetKind: SaKind, inp: Readonly<Record<string, unknown>>): SaState => {
    const base = initialBoardState();
    const next: SaState = {
      ...base,
      kind: targetKind,
      title: text(inp['title']),
      badge: text(inp['badge']),
      readout: inp['readout'] ?? '',
      readoutTone: asTone(inp['readoutTone'], 'blue'),
      caption: inp['caption'] ?? '',
      highlighted: util.list(inp['highlighted']).map(text).filter(Boolean),
      spotlighted: util.list(inp['spotlighted']).map(text).filter(Boolean),
    };
    if (next.kind === 'scale') populateScaleFields(next, inp);
    else if (next.kind === 'overlap') populateOverlapFields(next, base, inp);
    else populateSplitFields(next, inp);
    return next;
  };

  const parseSceneInto = (prev: SaState, rawInput: unknown, merge = false): SaState => {
    const inp = record(rawInput);
    const kindRaw = text(inp['kind']);
    const targetKind = isSaKind(kindRaw) ? kindRaw : prev.kind;
    if (!merge || targetKind !== prev.kind) return buildFreshScene(targetKind, inp);
    const next = util.clone(prev);
    mergeChromeFields(next, inp);
    if (next.kind === 'scale') mergeScaleFields(next, inp);
    else if (next.kind === 'overlap') mergeOverlapFields(next, inp);
    else mergeSplitFields(next, inp);
    return next;
  };

  /* ==================== Mode 1 Renderer: Scale & GCD Grid ==================== */

  const addSvgText = (
    layer: SVGGElement,
    cls: string,
    pos: { x: number; y: number },
    label: string,
  ): void => {
    if (label === '') return;
    const el = shape('text', {
      class: cls,
      x: dec1(pos.x),
      y: dec1(pos.y),
      'text-anchor': 'middle',
    });
    el.textContent = label;
    layer.append(el);
  };

  /** Renders a richOrTex sublabel as SVG text when plain, or a plain KaTeX chip when math is present. */
  const renderSublabel = (ctx: SaRenderCtx, pos: Pt2, label: unknown): void => {
    if (label === undefined || label === null || label === '') return;
    if (typeof label === 'string') {
      if (label.includes('$'))
        ctx.addChip({ x: pos.x, y: pos.y - 4, content: label, variant: 'plain' });
      else addSvgText(ctx.fgLayer, 'lg-sa-svg-sublabel', pos, label);
      return;
    }
    const rec = record(label);
    if (text(rec['tex']) !== '') {
      ctx.addChip({ x: pos.x, y: pos.y - 4, content: label, variant: 'plain' });
      return;
    }
    const plain = text(rec['text']);
    if (plain === '') return;
    if (plain.includes('$'))
      ctx.addChip({ x: pos.x, y: pos.y - 4, content: plain, variant: 'plain' });
    else addSvgText(ctx.fgLayer, 'lg-sa-svg-sublabel', pos, plain);
  };

  const appendBrace = (
    layer: SVGGElement,
    p1: Pt2,
    p2: Pt2,
    opts: { normal: Pt2; depth: number; stroke: string; opacity?: string },
  ): void => {
    const d = curlyBracePath(p1, p2, opts.normal, opts.depth);
    if (d === '') return;
    const attrs: Record<string, string> = { class: 'lg-sa-brace-path', d, stroke: opts.stroke };
    if (opts.opacity !== undefined) attrs['opacity'] = opts.opacity;
    layer.append(shape('path', attrs));
  };

  const renderUnitLabels = (
    ctx: SaRenderCtx,
    geom: { lx: number; uLeft: number; uTop: number; cell: number },
  ): void => {
    const { state } = ctx;
    appendBrace(
      ctx.fgLayer,
      { x: geom.uLeft, y: geom.uTop - 7 },
      { x: geom.uLeft + geom.cell, y: geom.uTop - 7 },
      { normal: { x: 0, y: -1 }, depth: 9, stroke: PALETTE[state.unitTone].stroke },
    );
    ctx.addChip({
      id: 'unit-edge',
      x: geom.lx,
      y: Math.max(24, geom.uTop - 28),
      content: state.unitEdgeLabel,
      tone: state.unitTone,
      variant: 'tag',
    });
    ctx.addChip({
      id: 'unit-area',
      x: geom.lx,
      y: Math.min(264, geom.uTop + geom.cell + 26),
      content: state.unitAreaLabel,
      tone: state.unitTone,
      variant: 'pill',
    });
    renderSublabel(
      ctx,
      { x: geom.lx, y: Math.min(282, geom.uTop + geom.cell + 50) },
      state.fromLabel,
    );
  };

  const renderFactorUnitLeft = (
    ctx: SaRenderCtx,
    geom: { lx: number; cy: number; cell: number },
  ): void => {
    const uTone = PALETTE[ctx.state.unitTone];
    const uLeft = geom.lx - geom.cell / 2;
    const uTop = geom.cy - geom.cell / 2;
    const unitG = shape('g');
    unitG.append(
      shape('rect', {
        class: 'lg-sa-unit-cell',
        x: dec1(uLeft),
        y: dec1(uTop),
        width: dec1(geom.cell),
        height: dec1(geom.cell),
        rx: 4,
        ry: 4,
        fill: uTone.fillStrong,
        stroke: uTone.stroke,
      }),
    );
    ctx.mainLayer.append(unitG);
    ctx.bindTarget('unit', unitG, null);
    renderUnitLabels(ctx, { lx: geom.lx, uLeft, uTop, cell: geom.cell });
  };

  const renderFactorExpandedGrid = (
    ctx: SaRenderCtx,
    geom: { rx: number; ry: number; cell: number; curW: number; curH: number },
  ): void => {
    const { state } = ctx;
    const uTone = PALETTE[state.unitTone];
    const sTone = PALETTE[state.scaledTone];
    const gridG = shape('g');
    for (let r = 0; r < state.gridK; r += 1) {
      const cyTop = geom.ry + r * geom.cell;
      if (cyTop >= geom.ry + geom.curH - 0.5) continue;
      const ch = Math.min(geom.cell, geom.ry + geom.curH - cyTop);
      for (let c = 0; c < state.gridK; c += 1) {
        const cxLeft = geom.rx + c * geom.cell;
        if (cxLeft >= geom.rx + geom.curW - 0.5) continue;
        const isOrigin = r === 0 && c === 0;
        gridG.append(
          shape('rect', {
            class: 'lg-sa-grid-cell',
            x: dec1(cxLeft),
            y: dec1(cyTop),
            width: dec1(Math.min(geom.cell, geom.rx + geom.curW - cxLeft)),
            height: dec1(ch),
            fill: isOrigin ? uTone.fillStrong : sTone.fill,
            stroke: isOrigin ? uTone.stroke : sTone.stroke,
          }),
        );
      }
    }
    gridG.append(
      shape('rect', {
        class: 'lg-sa-grid-outer',
        x: dec1(geom.rx),
        y: dec1(geom.ry),
        width: dec1(geom.curW),
        height: dec1(geom.curH),
        rx: 4,
        ry: 4,
        stroke: sTone.stroke,
      }),
    );
    ctx.mainLayer.append(gridG);
    ctx.bindTarget('scaled', gridG, null);
  };

  const renderFactorFooter = (
    ctx: SaRenderCtx,
    geom: { rx: number; ry: number; maxSide: number },
    prog: { p2: number; p3: number },
  ): void => {
    const { state } = ctx;
    if (prog.p2 > 0.6) {
      ctx.addChip({
        id: 'scaled-area',
        x: geom.rx + geom.maxSide / 2,
        y: Math.min(266, geom.ry + geom.maxSide + 28),
        content: state.scaledAreaLabel,
        tone: prog.p3 > 0.3 ? 'good' : state.scaledTone,
        variant: 'pill',
        pop: prog.p3 > 0.4,
      });
    }
    renderSublabel(
      ctx,
      { x: geom.rx + geom.maxSide / 2, y: geom.ry + geom.maxSide + (prog.p2 > 0.6 ? 51 : 22) },
      state.toLabel,
    );
  };

  const renderFactorLabels = (
    ctx: SaRenderCtx,
    geom: { rx: number; ry: number; maxSide: number; curW: number; curH: number },
    prog: { p1: number; p2: number; p3: number },
  ): void => {
    const { state } = ctx;
    const stroke = PALETTE[state.scaledTone].stroke;
    appendBrace(
      ctx.fgLayer,
      { x: geom.rx, y: geom.ry - 7 },
      { x: geom.rx + geom.curW, y: geom.ry - 7 },
      { normal: { x: 0, y: -1 }, depth: 10, stroke },
    );
    const edgeXText =
      prog.p1 <= 0.02
        ? state.unitEdgeLabel
        : prog.p1 > 0.85
          ? state.scaledEdgeLabel
          : `$\\times ${cleanNum(lerp(1, state.factor, prog.p1), 1)}$`;
    ctx.addChip({
      id: 'scaled-edge-x',
      x: geom.rx + geom.curW / 2,
      y: Math.max(24, geom.ry - 30),
      content: edgeXText,
      tone: state.scaledTone,
      variant: 'tag',
    });

    if (prog.p2 > 0.04) {
      appendBrace(
        ctx.fgLayer,
        { x: geom.rx + geom.curW + 8, y: geom.ry },
        { x: geom.rx + geom.curW + 8, y: geom.ry + geom.curH },
        { normal: { x: 1, y: 0 }, depth: 10, stroke },
      );
      ctx.addChip({
        id: 'scaled-edge-y',
        x: Math.min(606, geom.rx + geom.curW + 46),
        y: geom.ry + geom.curH / 2,
        content:
          prog.p2 > 0.85
            ? state.scaledEdgeLabel
            : `$\\times ${cleanNum(lerp(1, state.factor, prog.p2), 1)}$`,
        tone: state.scaledTone,
        variant: 'tag',
      });
    }
    renderFactorFooter(ctx, geom, prog);
  };

  const renderScaleArrowBridge = (
    ctx: SaRenderCtx,
    span: { arrX1: number; arrX2: number; cy: number },
    prog: { p1: number; p2: number; p3: number },
  ): void => {
    const { state } = ctx;
    const arrG = shape('g');
    arrG.append(
      shape('line', {
        class: 'lg-sa-arrow-line',
        x1: dec1(span.arrX1),
        y1: dec1(span.cy),
        x2: dec1(span.arrX2),
        y2: dec1(span.cy),
        stroke: PALETTE[state.scaledTone].stroke,
        'marker-end': `url(#${ctx.arrowId(state.scaledTone)})`,
      }),
    );
    ctx.mainLayer.append(arrG);
    ctx.bindTarget('ratio', arrG, null);

    const midX = (span.arrX1 + span.arrX2) / 2;
    ctx.addChip({
      id: 'ratio',
      x: midX,
      y: span.cy - 26,
      content: state.ratioLabel,
      tone: state.scaledTone,
      variant: 'pill',
    });
    if (prog.p1 <= 0.15) return;
    const badge =
      prog.p2 > 0.08
        ? `$\\times ${cleanNum(lerp(state.factor, state.factor * state.factor, prog.p2), 0)}$`
        : `$\\times ${cleanNum(lerp(1, state.factor, prog.p1), 1)}$`;
    ctx.addChip({
      id: 'ratio-area',
      x: midX,
      y: span.cy + 28,
      content: badge,
      tone: prog.p2 > 0.7 ? 'good' : 'amber',
      variant: 'tag',
      pop: prog.p3 > 0.5,
    });
  };

  const renderFactorScale = (ctx: SaRenderCtx): void => {
    const { state } = ctx;
    const maxSide = 152;
    const cell = maxSide / state.gridK;
    const cy = 154;
    const rx = 368;
    const ry = cy - maxSide / 2;
    const lx = 104;
    const t = clamp01(state.stretchProgress);
    const p1 = easeOut(clamp01(t / 0.42));
    const p2 = easeOut(clamp01((t - 0.42) / 0.44));
    const p3 = easeOut(clamp01((t - 0.86) / 0.14));

    ctx.ghostLayer.append(
      shape('rect', {
        class: 'lg-sa-ghost-frame',
        x: dec1(rx),
        y: dec1(ry),
        width: dec1(maxSide),
        height: dec1(maxSide),
        rx: 6,
        ry: 6,
      }),
    );
    renderFactorUnitLeft(ctx, { lx, cy, cell });
    renderScaleArrowBridge(
      ctx,
      { arrX1: Math.max(lx + cell / 2 + 24, 174), arrX2: rx - 24, cy },
      { p1, p2, p3 },
    );

    const curW = lerp(cell, maxSide, p1);
    const curH = lerp(cell, maxSide, p2);
    renderFactorExpandedGrid(ctx, { rx, ry, cell, curW, curH });
    renderFactorLabels(ctx, { rx, ry, maxSide, curW, curH }, { p1, p2, p3 });
  };

  const renderGridTiles = (
    ctx: SaRenderCtx,
    box: { bx: number; by: number; cell: number },
    pRows: number,
  ): void => {
    const { state } = ctx;
    const tileTone = PALETTE[state.scaledTone];
    const totalCells = Math.max(1, state.rows * state.cols);
    for (let r = 0; r < state.rows; r += 1) {
      for (let c = 0; c < state.cols; c += 1) {
        const delay = ((r * state.cols + c) / totalCells) * 0.55;
        const alpha = clamp01((pRows - delay) / 0.45);
        if (alpha <= 0.02) continue;
        const isUnit = state.highlightTile && r === 0 && c === 0;
        const fillTone = isUnit ? PALETTE.amber : tileTone;
        const tileG = shape('g');
        tileG.append(
          shape('rect', {
            class: 'lg-sa-grid-cell',
            x: dec1(box.bx + c * box.cell + 1),
            y: dec1(box.by + r * box.cell + 1),
            width: dec1(Math.max(2, box.cell - 2)),
            height: dec1(Math.max(2, box.cell - 2)),
            rx: 3,
            ry: 3,
            fill: isUnit ? fillTone.fillStrong : fillTone.fill,
            stroke: fillTone.stroke,
            opacity: alpha.toFixed(2),
          }),
        );
        ctx.mainLayer.append(tileG);
        if (isUnit) ctx.bindTarget('unit-tile', tileG, null);
      }
    }
  };

  const drawAxisCuts = (
    fgLayer: SVGGElement,
    count: number,
    progress: number,
    makeEndpoints: (idx: number, lp: number) => readonly [number, number, number, number, string],
  ): void => {
    if (progress <= 0.01) return;
    for (let i = 1; i < count; i += 1) {
      const frac = count > 2 ? ((i - 1) / (count - 1)) * 0.35 : 0;
      const lp = clamp01((progress - frac) / 0.65);
      if (lp <= 0) continue;
      const [x1, y1, x2, y2, stroke] = makeEndpoints(i, lp);
      fgLayer.append(
        shape('line', {
          class: 'lg-sa-cut-line',
          x1: dec1(x1),
          y1: dec1(y1),
          x2: dec1(x2),
          y2: dec1(y2),
          stroke,
          'stroke-dasharray': lp < 0.98 ? '5 4' : 'none',
        }),
      );
    }
  };

  const renderGridCutLines = (
    ctx: SaRenderCtx,
    box: { bx: number; by: number; bw: number; bh: number; cell: number },
    prog: { pCols: number; pRows: number },
  ): void => {
    const stroke = PALETTE[ctx.state.scaledTone].stroke;
    drawAxisCuts(ctx.fgLayer, ctx.state.cols, prog.pCols, (c, lp) => {
      const x = box.bx + c * box.cell;
      return [x, box.by, x, lerp(box.by, box.by + box.bh, lp), stroke];
    });
    drawAxisCuts(ctx.fgLayer, ctx.state.rows, prog.pRows, (r, lp) => {
      const y = box.by + r * box.cell;
      return [box.bx, y, lerp(box.bx, box.bx + box.bw, lp), y, stroke];
    });
  };

  const renderGridBraces = (
    ctx: SaRenderCtx,
    box: { bx: number; by: number; bw: number; bh: number; cx: number; cy: number },
  ): void => {
    const { state } = ctx;
    const stroke = PALETTE[state.unitTone].stroke;
    appendBrace(
      ctx.fgLayer,
      { x: box.bx, y: box.by - 8 },
      { x: box.bx + box.bw, y: box.by - 8 },
      { normal: { x: 0, y: -1 }, depth: 11, stroke },
    );
    appendBrace(
      ctx.fgLayer,
      { x: box.bx - 8, y: box.by },
      { x: box.bx - 8, y: box.by + box.bh },
      { normal: { x: -1, y: 0 }, depth: 11, stroke },
    );
    ctx.addChip({
      id: 'dim-w',
      x: box.cx,
      y: Math.max(24, box.by - 32),
      content: state.widthLabel,
      tone: state.unitTone,
      variant: 'tag',
    });
    ctx.addChip({
      id: 'dim-h',
      x: Math.max(58, box.bx - 54),
      y: box.cy,
      content: state.heightLabel,
      tone: state.unitTone,
      variant: 'tag',
    });
  };

  const renderGridLabels = (
    ctx: SaRenderCtx,
    box: { bx: number; by: number; bw: number; bh: number; cx: number; cy: number; cell: number },
    prog: { pRows: number; pDone: number },
  ): void => {
    const { state } = ctx;
    renderGridBraces(ctx, box);
    if (state.highlightTile && prog.pRows > 0.35) {
      ctx.addChip({
        id: 'unit-tile',
        x: box.bx + box.cell / 2,
        y: box.by + box.cell / 2,
        content: state.tileLabel,
        tone: 'amber',
        variant: 'tag',
        pop: prog.pDone > 0.2,
      });
    }
    if (prog.pRows > 0.72) {
      ctx.addChip({
        id: 'grid-total',
        x: box.cx,
        y: Math.min(266, box.by + box.bh + 28),
        content: state.gridTotalLabel,
        tone: 'good',
        variant: 'pill',
        pop: prog.pDone > 0.3,
      });
    }
  };

  const renderGridScale = (ctx: SaRenderCtx): void => {
    const { state } = ctx;
    const cell = Math.min(372 / state.cols, 162 / state.rows);
    const bw = state.cols * cell;
    const bh = state.rows * cell;
    const cx = 342;
    const cy = 152;
    const bx = cx - bw / 2;
    const by = cy - bh / 2;
    const baseTone = PALETTE[state.unitTone];
    const t = clamp01(state.stretchProgress);
    const pCols = easeOut(clamp01(t / 0.42));
    const pRows = easeOut(clamp01((t - 0.4) / 0.42));
    const pDone = easeOut(clamp01((t - 0.82) / 0.18));

    const boardG = shape('g');
    boardG.append(
      shape('rect', {
        class: 'lg-sa-unit-cell',
        x: dec1(bx),
        y: dec1(by),
        width: dec1(bw),
        height: dec1(bh),
        rx: 5,
        ry: 5,
        fill: baseTone.fill,
        stroke: baseTone.stroke,
      }),
    );
    ctx.mainLayer.append(boardG);
    ctx.bindTarget('board', boardG, null);

    if (pRows > 0.05) renderGridTiles(ctx, { bx, by, cell }, pRows);
    renderGridCutLines(ctx, { bx, by, bw, bh, cell }, { pCols, pRows });
    renderGridLabels(ctx, { bx, by, bw, bh, cx, cy, cell }, { pRows, pDone });
  };

  /* ==================== Mode 2 Renderer: Overlap Bridge ==================== */

  const makeSvgShape = (
    spec: SaShapeSpec,
    left: number,
    cy: number,
    attrs: Readonly<Record<string, string | number>>,
  ): SVGElement => {
    if (spec.shape === 'circle') {
      const r = Math.min(spec.w, spec.h) / 2;
      return shape('circle', { ...attrs, cx: dec1(left + r), cy: dec1(cy), r: dec1(r) });
    }
    return shape('rect', {
      ...attrs,
      x: dec1(left),
      y: dec1(cy - spec.h / 2),
      width: dec1(spec.w),
      height: dec1(spec.h),
      rx: 12,
      ry: 12,
    });
  };

  const appendClippedOverlap = (
    ctx: SaRenderCtx,
    ovG: SVGGElement,
    geom: { aLeft: number; bLeft: number; cy: number },
    hatchId: string,
  ): void => {
    const { state } = ctx;
    const clipId = `lg-sa-${ctx.uid}-clip-a`;
    ctx.defs.querySelector(`#${clipId}`)?.remove();
    const clip = shape('clipPath', { id: clipId });
    clip.append(makeSvgShape(state.shapeA, geom.aLeft, geom.cy, {}));
    ctx.defs.append(clip);
    const clipped = shape('g', { 'clip-path': `url(#${clipId})` });
    clipped.append(
      makeSvgShape(state.shapeB, geom.bLeft, geom.cy, {
        class: 'lg-sa-overlap-fill lg-sa-overlap-pulse',
        fill: PALETTE[state.overlapTone].fillStrong,
      }),
      makeSvgShape(state.shapeB, geom.bLeft, geom.cy, {
        fill: `url(#${hatchId})`,
        'pointer-events': 'none',
      }),
    );
    ovG.append(clipped);
  };

  const appendRectOverlap = (
    ovG: SVGGElement,
    box: { x: number; y: number; w: number; h: number },
    fill: string,
    hatchId: string,
  ): void => {
    ovG.append(
      shape('rect', {
        class: 'lg-sa-overlap-fill lg-sa-overlap-pulse',
        x: dec1(box.x),
        y: dec1(box.y),
        width: dec1(box.w),
        height: dec1(box.h),
        rx: 6,
        ry: 6,
        fill,
      }),
      shape('rect', {
        x: dec1(box.x + 1),
        y: dec1(box.y + 1),
        width: dec1(Math.max(1, box.w - 2)),
        height: dec1(Math.max(1, box.h - 2)),
        rx: 5,
        ry: 5,
        fill: `url(#${hatchId})`,
        'pointer-events': 'none',
      }),
    );
  };

  const renderOverlapBridge = (
    ctx: SaRenderCtx,
    geom: {
      aLeft: number;
      bLeft: number;
      cy: number;
      ix1: number;
      ix2: number;
      iy1: number;
      iy2: number;
    },
    p: number,
  ): void => {
    const { state } = ctx;
    const interW = geom.ix2 - geom.ix1;
    const interH = geom.iy2 - geom.iy1;
    const hatchId = `lg-sa-${ctx.uid}-hatch`;
    const ovG = shape('g');

    if (state.shapeA.shape === 'rect' && state.shapeB.shape === 'rect') {
      appendRectOverlap(
        ovG,
        { x: geom.ix1, y: geom.iy1, w: interW, h: interH },
        PALETTE[state.overlapTone].fillStrong,
        hatchId,
      );
    } else {
      appendClippedOverlap(ctx, ovG, geom, hatchId);
    }
    ctx.mainLayer.append(ovG);
    ctx.bindTarget(state.overlapId, ovG, null);

    if (interW >= 24) {
      ctx.addChip({
        id: state.overlapId,
        x: (geom.ix1 + geom.ix2) / 2,
        y: (geom.iy1 + geom.iy2) / 2,
        content: state.overlapLabel,
        tone: state.overlapTone,
        variant: 'pill',
        pop: p > 0.92,
      });
    }
  };

  const renderOneComplementWing = (
    ctx: SaRenderCtx,
    spec: SaShapeSpec,
    span: { start: number; end: number; cy: number; h: number; hasOverlap: boolean },
  ): void => {
    const w = span.end - span.start;
    if (w >= 48 && spec.nonOverlapLabel !== '') {
      ctx.addChip({
        id: `${spec.id}-non`,
        x: (span.start + span.end) / 2,
        y: span.cy,
        content: spec.nonOverlapLabel,
        tone: spec.tone,
        variant: 'tag',
      });
    }
    if (!span.hasOverlap || w <= 24) return;
    const y = span.cy + span.h / 2 + 7;
    appendBrace(
      ctx.fgLayer,
      { x: span.start, y },
      { x: span.end, y },
      { normal: { x: 0, y: 1 }, depth: 9, stroke: PALETTE[spec.tone].stroke },
    );
  };

  const renderWingFractionChips = (
    ctx: SaRenderCtx,
    pos: { leftCx: number; rightCx: number; botY: number },
  ): void => {
    const { shapeA: a, shapeB: b } = ctx.state;
    if (a.fractionLabel !== '')
      ctx.addChip({
        id: `${a.id}-frac`,
        x: Math.min(pos.leftCx + 10, VIEW_W / 2 - 96),
        y: pos.botY,
        content: a.fractionLabel,
        tone: a.tone,
        variant: 'pill',
      });
    if (b.fractionLabel !== '')
      ctx.addChip({
        id: `${b.id}-frac`,
        x: Math.max(pos.rightCx - 10, VIEW_W / 2 + 96),
        y: pos.botY,
        content: b.fractionLabel,
        tone: b.tone,
        variant: 'pill',
      });
  };

  interface SaOverlapWings {
    readonly aLeft: number;
    readonly wA: number;
    readonly hA: number;
    readonly bLeft: number;
    readonly wB: number;
    readonly hB: number;
    readonly ix1: number;
    readonly ix2: number;
    readonly cy: number;
    readonly hasOverlap: boolean;
  }

  const renderOverlapWingLabels = (ctx: SaRenderCtx, wings: SaOverlapWings): void => {
    const { state } = ctx;
    const { shapeA: a, shapeB: b } = state;
    const leftEnd = wings.hasOverlap ? wings.ix1 : wings.aLeft + wings.wA;
    const rightStart = wings.hasOverlap ? wings.ix2 : wings.bLeft;
    const leftCx = (wings.aLeft + leftEnd) / 2;
    const rightCx = (rightStart + wings.bLeft + wings.wB) / 2;
    const topY = Math.max(24, wings.cy - Math.max(wings.hA, wings.hB) / 2 - 26);
    const botY = Math.min(266, wings.cy + Math.max(wings.hA, wings.hB) / 2 + 28);

    ctx.addChip({
      id: `${a.id}-title`,
      x: Math.min(leftCx, VIEW_W / 2 - 78),
      y: topY,
      content: a.label,
      tone: a.tone,
      variant: 'tag',
    });
    ctx.addChip({
      id: `${b.id}-title`,
      x: Math.max(rightCx, VIEW_W / 2 + 78),
      y: topY,
      content: b.label,
      tone: b.tone,
      variant: 'tag',
    });

    if (state.labelMode !== 'fraction') {
      renderOneComplementWing(ctx, a, {
        start: wings.aLeft,
        end: leftEnd,
        cy: wings.cy,
        h: wings.hA,
        hasOverlap: wings.hasOverlap,
      });
      renderOneComplementWing(ctx, b, {
        start: rightStart,
        end: wings.bLeft + wings.wB,
        cy: wings.cy,
        h: wings.hB,
        hasOverlap: wings.hasOverlap,
      });
    }
    if (state.labelMode !== 'complement' && wings.hasOverlap && wings.ix2 - wings.ix1 >= 22) {
      renderWingFractionChips(ctx, { leftCx, rightCx, botY });
    }
  };

  const renderOverlapScene = (ctx: SaRenderCtx): void => {
    const { state } = ctx;
    const a = state.shapeA;
    const b = state.shapeB;
    const cy = 152;
    const wA = a.shape === 'circle' ? Math.min(a.w, a.h) : a.w;
    const hA = a.shape === 'circle' ? wA : a.h;
    const wB = b.shape === 'circle' ? Math.min(b.w, b.h) : b.w;
    const hB = b.shape === 'circle' ? wB : b.h;
    const targetOv = bound(state.overlapRatio, 0.14, 0.72) * Math.min(wA, wB);
    const aEnd = VIEW_W / 2 - (wA + wB - targetOv) / 2;
    const bEnd = aEnd + wA - targetOv;
    const aStart = Math.max(26, VIEW_W / 2 - (wA + wB + 38) / 2);
    const bStart = Math.min(VIEW_W - 26 - wB, aStart + wA + 38);
    const p = easeInOut(clamp01(state.overlapProgress));
    const aLeft = lerp(aStart, aEnd, p);
    const bLeft = lerp(bStart, bEnd, p);

    ctx.ghostLayer.append(
      shape('line', { class: 'lg-sa-guide', x1: 32, y1: dec1(cy), x2: VIEW_W - 32, y2: dec1(cy) }),
    );
    const gA = shape('g');
    gA.append(
      makeSvgShape(a, aLeft, cy, {
        class: 'lg-sa-shape-body',
        fill: PALETTE[a.tone].fill,
        stroke: PALETTE[a.tone].stroke,
      }),
    );
    ctx.mainLayer.append(gA);
    ctx.bindTarget(a.id, gA, null);

    const gB = shape('g');
    gB.append(
      makeSvgShape(b, bLeft, cy, {
        class: 'lg-sa-shape-body',
        fill: PALETTE[b.tone].fill,
        stroke: PALETTE[b.tone].stroke,
      }),
    );
    ctx.mainLayer.append(gB);
    ctx.bindTarget(b.id, gB, null);

    const ix1 = Math.max(aLeft, bLeft);
    const ix2 = Math.min(aLeft + wA, bLeft + wB);
    const iy1 = Math.max(cy - hA / 2, cy - hB / 2);
    const iy2 = Math.min(cy + hA / 2, cy + hB / 2);
    const hasOverlap = ix2 - ix1 > 2 && iy2 - iy1 > 2;
    if (hasOverlap) renderOverlapBridge(ctx, { aLeft, bLeft, cy, ix1, ix2, iy1, iy2 }, p);
    renderOverlapWingLabels(ctx, { aLeft, wA, hA, bLeft, wB, hB, ix1, ix2, cy, hasOverlap });
  };

  /* ==================== Mode 3 Renderer: Split & Cross-Cut ==================== */

  const renderTriangleVerts = (
    ctx: SaRenderCtx,
    geom: { ax: number; ay: number; bx1: number; bx2: number; by: number },
  ): void => {
    const { state } = ctx;
    const verts = [
      { x: geom.ax, y: geom.ay, label: state.apexLabel, dx: 0, dy: -12 },
      { x: geom.bx1, y: geom.by, label: state.baseLeftLabel, dx: -14, dy: 6 },
      { x: geom.bx2, y: geom.by, label: state.baseRightLabel, dx: 14, dy: 6 },
    ];
    for (const v of verts) {
      ctx.fgLayer.append(
        shape('circle', { class: 'lg-sa-vertex-dot', cx: dec1(v.x), cy: dec1(v.y), r: 4.2 }),
      );
      addSvgText(ctx.fgLayer, 'lg-sa-svg-label', { x: v.x + v.dx, y: v.y + v.dy }, v.label);
    }
  };

  const renderTriangleAltitudeAndVerts = (
    ctx: SaRenderCtx,
    geom: { ax: number; ay: number; bx1: number; bx2: number; by: number },
    pAlt: number,
  ): void => {
    if (pAlt > 0.01) {
      const altG = shape('g');
      altG.append(
        shape('line', {
          class: 'lg-sa-altitude',
          x1: dec1(geom.ax),
          y1: dec1(geom.ay),
          x2: dec1(geom.ax),
          y2: dec1(lerp(geom.ay, geom.by, pAlt)),
        }),
      );
      if (pAlt > 0.88) {
        const dir = geom.ax > (geom.bx1 + geom.bx2) / 2 ? -1 : 1;
        altG.append(
          shape('path', {
            class: 'lg-sa-right-angle',
            d: `M ${dec1(geom.ax)} ${dec1(geom.by - 11)} L ${dec1(geom.ax + dir * 11)} ${dec1(geom.by - 11)} L ${dec1(geom.ax + dir * 11)} ${dec1(geom.by)}`,
          }),
        );
      }
      ctx.fgLayer.append(altG);
      ctx.bindTarget('altitude', altG, null);
      if (pAlt > 0.55) {
        const sideDir = geom.ax > (geom.bx1 + geom.bx2) / 2 ? 22 : -22;
        ctx.addChip({
          id: 'altitude',
          x: bound(geom.ax + sideDir, 44, VIEW_W - 44),
          y: (geom.ay + geom.by) / 2 - 4,
          content: ctx.state.altitudeLabel,
          tone: 'wrong',
          variant: 'tag',
          pop: pAlt > 0.9,
        });
      }
    }
    renderTriangleVerts(ctx, geom);
  };

  const renderTriangleCevians = (
    ctx: SaRenderCtx,
    segs: ReadonlyArray<SaBaseSplit & { xL: number; xR: number }>,
    apex: { ax: number; ay: number; by: number },
    pCut: number,
  ): void => {
    if (pCut <= 0.01) return;
    for (let i = 0; i < segs.length - 1; i += 1) {
      const divX = segs[i].xR;
      ctx.fgLayer.append(
        shape('line', {
          class: 'lg-sa-cevian',
          x1: dec1(apex.ax),
          y1: dec1(apex.ay),
          x2: dec1(lerp(apex.ax, divX, pCut)),
          y2: dec1(lerp(apex.ay, apex.by, pCut)),
        }),
      );
      if (pCut <= 0.9) continue;
      ctx.fgLayer.append(
        shape('circle', { class: 'lg-sa-vertex-dot', cx: dec1(divX), cy: dec1(apex.by), r: 4 }),
      );
      addSvgText(
        ctx.fgLayer,
        'lg-sa-svg-sublabel',
        { x: divX, y: apex.by - 8 },
        segs[i].divLabel || (segs.length === 2 ? 'D' : `D${i + 1}`),
      );
    }
  };

  const renderTriBaseBrace = (
    ctx: SaRenderCtx,
    seg: SaBaseSplit & { xL: number; xR: number },
    by: number,
    pCut: number,
  ): void => {
    appendBrace(
      ctx.fgLayer,
      { x: seg.xL + 2, y: by + 8 },
      { x: seg.xR - 2, y: by + 8 },
      {
        normal: { x: 0, y: 1 },
        depth: 10,
        stroke: PALETTE[seg.tone].stroke,
        opacity: (0.28 + 0.72 * pCut).toFixed(2),
      },
    );
    if (pCut > 0.25) {
      ctx.addChip({
        id: `${seg.id}-base`,
        x: (seg.xL + seg.xR) / 2,
        y: Math.min(268, by + 34),
        content: seg.baseLabel,
        tone: seg.tone,
        variant: 'tag',
      });
    }
  };

  const renderOneTriSegment = (
    ctx: SaRenderCtx,
    seg: SaBaseSplit & { xL: number; xR: number },
    apex: { ax: number; ay: number; by: number },
    prog: { pCut: number; pFill: number },
  ): void => {
    const tone = PALETTE[seg.tone];
    const triG = shape('g');
    triG.append(
      shape('polygon', {
        class: 'lg-sa-poly-region',
        points: `${dec1(apex.ax)},${dec1(apex.ay)} ${dec1(seg.xL)},${dec1(apex.by)} ${dec1(seg.xR)},${dec1(apex.by)}`,
        fill: tone.fill,
        stroke: tone.stroke,
        opacity: (0.14 + 0.86 * prog.pFill).toFixed(2),
      }),
    );
    ctx.mainLayer.append(triG);
    ctx.bindTarget(seg.id, triG, null);
    if (prog.pFill > 0.3) {
      ctx.addChip({
        id: seg.id,
        x: (apex.ax + seg.xL + seg.xR) / 3,
        y: (apex.ay + apex.by * 2) / 3 + 10,
        content: seg.areaLabel,
        tone: seg.tone,
        variant: 'pill',
        pop: prog.pFill > 0.88,
      });
    }
    renderTriBaseBrace(ctx, seg, apex.by, prog.pCut);
  };

  const renderTriangleSegments = (
    ctx: SaRenderCtx,
    segs: ReadonlyArray<SaBaseSplit & { xL: number; xR: number }>,
    apex: { ax: number; ay: number; by: number },
    prog: { pCut: number; pFill: number },
  ): void => {
    for (const seg of segs) renderOneTriSegment(ctx, seg, apex, prog);
  };

  const renderTriangleSplit = (ctx: SaRenderCtx): void => {
    const { state } = ctx;
    const bx1 = 104;
    const bx2 = 536;
    const by = 220;
    const ay = 46;
    const ax = bx1 + state.apexRatio * (bx2 - bx1);
    const t = clamp01(state.cutProgress);
    const pAlt = easeOut(clamp01(t / 0.36));
    const pCut = easeOut(clamp01((t - 0.24) / 0.42));
    const pFill = easeOut(clamp01((t - 0.56) / 0.44));
    const totalW = state.baseSplits.reduce((s, item) => s + item.weight, 0) || 1;

    if (ax < bx1)
      ctx.ghostLayer.append(
        shape('line', {
          class: 'lg-sa-guide',
          x1: dec1(ax),
          y1: dec1(by),
          x2: dec1(bx1),
          y2: dec1(by),
        }),
      );
    else if (ax > bx2)
      ctx.ghostLayer.append(
        shape('line', {
          class: 'lg-sa-guide',
          x1: dec1(bx2),
          y1: dec1(by),
          x2: dec1(ax),
          y2: dec1(by),
        }),
      );

    let acc = 0;
    const segs = state.baseSplits.map((sp) => {
      const xL = bx1 + (acc / totalW) * (bx2 - bx1);
      acc += sp.weight;
      return { ...sp, xL, xR: bx1 + (acc / totalW) * (bx2 - bx1) };
    });
    renderTriangleSegments(ctx, segs, { ax, ay, by }, { pCut, pFill });
    ctx.fgLayer.append(
      shape('polygon', {
        class: 'lg-sa-poly-outline',
        points: `${dec1(ax)},${dec1(ay)} ${dec1(bx1)},${dec1(by)} ${dec1(bx2)},${dec1(by)}`,
      }),
    );
    renderTriangleCevians(ctx, segs, { ax, ay, by }, pCut);
    renderTriangleAltitudeAndVerts(ctx, { ax, ay, bx1, bx2, by }, pAlt);
  };

  const braceGeometry = (
    br: SaSplitBrace,
    mapPt: (pt: Pt2) => Pt2,
  ): { p1: Pt2; p2: Pt2; normal: Pt2; lx: number; ly: number } => {
    if (br.side === 'top' || br.side === 'bottom') {
      const yVal = br.side === 'top' ? 0 : 100;
      const dir = br.side === 'top' ? -1 : 1;
      const a = mapPt({ x: br.start, y: yVal });
      const b = mapPt({ x: br.end, y: yVal });
      const p1 = { x: a.x, y: a.y + dir * 7 };
      const p2 = { x: b.x, y: b.y + dir * 7 };
      const ly = dir < 0 ? Math.max(22, p1.y - 21) : Math.min(268, p1.y + 22);
      return { p1, p2, normal: { x: 0, y: dir }, lx: (p1.x + p2.x) / 2, ly };
    }
    const xVal = br.side === 'left' ? 0 : 100;
    const dir = br.side === 'left' ? -1 : 1;
    const a = mapPt({ x: xVal, y: br.start });
    const b = mapPt({ x: xVal, y: br.end });
    const p1 = { x: a.x + dir * 8, y: a.y };
    const p2 = { x: b.x + dir * 8, y: b.y };
    const lx = dir < 0 ? Math.max(46, p1.x - 32) : Math.min(VIEW_W - 46, p1.x + 32);
    return { p1, p2, normal: { x: dir, y: 0 }, lx, ly: (p1.y + p2.y) / 2 };
  };

  const buildRegionMapper = (state: SaState): ((pt: Pt2) => Pt2) => {
    let maxCoord = 0;
    for (const r of state.regions)
      for (const p of r.points) maxCoord = Math.max(maxCoord, p.x, p.y);
    for (const l of state.cutLines) maxCoord = Math.max(maxCoord, l.x1, l.y1, l.x2, l.y2);
    if (maxCoord > 105) return (pt) => ({ x: pt.x, y: pt.y });
    const boxW = Math.min(420, 186 * state.aspect);
    const boxH = boxW / state.aspect;
    const x0 = (VIEW_W - boxW) / 2;
    const y0 = (VIEW_H - boxH) / 2 + 4;
    return (pt) => ({ x: x0 + (pt.x / 100) * boxW, y: y0 + (pt.y / 100) * boxH });
  };

  const renderRegionOverlays = (
    ctx: SaRenderCtx,
    mapPt: (pt: Pt2) => Pt2,
    pLines: number,
  ): void => {
    const { state } = ctx;
    if (pLines > 0.01) {
      for (const ln of state.cutLines) {
        const p1 = mapPt({ x: ln.x1, y: ln.y1 });
        const p2 = mapPt({ x: ln.x2, y: ln.y2 });
        ctx.fgLayer.append(
          shape('line', {
            class: 'lg-sa-cut-line',
            x1: dec1(p1.x),
            y1: dec1(p1.y),
            x2: dec1(lerp(p1.x, p2.x, pLines)),
            y2: dec1(lerp(p1.y, p2.y, pLines)),
            stroke: PALETTE[ln.tone].stroke,
            'stroke-dasharray': ln.dashed ? '6 4' : 'none',
          }),
        );
      }
    }
    for (const br of state.splitBraces) {
      const g = braceGeometry(br, mapPt);
      appendBrace(ctx.fgLayer, g.p1, g.p2, {
        normal: g.normal,
        depth: 9,
        stroke: PALETTE[br.tone].stroke,
      });
      if (br.label !== '')
        ctx.addChip({
          id: br.id,
          x: g.lx,
          y: g.ly,
          content: br.label,
          tone: br.tone,
          variant: 'tag',
        });
    }
    for (const v of state.vertices) {
      const p = mapPt({ x: v.x, y: v.y });
      ctx.fgLayer.append(
        shape('circle', { class: 'lg-sa-vertex-dot', cx: dec1(p.x), cy: dec1(p.y), r: 3.6 }),
      );
      addSvgText(ctx.fgLayer, 'lg-sa-svg-label', { x: p.x + v.dx, y: p.y + v.dy }, v.label);
    }
  };

  const renderRegionsSplit = (ctx: SaRenderCtx): void => {
    const { state } = ctx;
    const mapPt = buildRegionMapper(state);
    const t = clamp01(state.cutProgress);
    const pLines = easeOut(clamp01(t / 0.48));
    const pReg = easeOut(clamp01((t - 0.36) / 0.64));

    state.regions.forEach((reg, idx) => {
      if (reg.points.length < 3) return;
      const mapped = reg.points.map(mapPt);
      const tone = PALETTE[reg.tone];
      const stagger = state.regions.length > 1 ? (idx / state.regions.length) * 0.35 : 0;
      const alpha = reg.revealed ? clamp01((pReg - stagger) / 0.65) : 0;
      const regG = shape('g');
      regG.append(
        shape('polygon', {
          class: 'lg-sa-poly-region',
          points: mapped.map((p) => `${dec1(p.x)},${dec1(p.y)}`).join(' '),
          fill: reg.revealed ? tone.fill : 'color-mix(in srgb, var(--th-sheet-a) 90%, transparent)',
          stroke: tone.stroke,
          opacity: reg.revealed ? (0.18 + 0.82 * alpha).toFixed(2) : '0.45',
        }),
      );
      ctx.mainLayer.append(regG);
      ctx.bindTarget(reg.id, regG, null);
      if (reg.revealed && alpha > 0.35 && reg.label !== '') {
        const c = polygonCentroid(mapped);
        ctx.addChip({
          id: reg.id,
          x: c.x,
          y: c.y,
          content: reg.label,
          tone: reg.tone,
          variant: 'pill',
          pop: alpha > 0.88,
        });
      }
    });
    renderRegionOverlays(ctx, mapPt, pLines);
  };

  /* ==================== Component Class ==================== */

  class ScaleArea extends LessonComponents.Base {
    private readonly uid: number;
    private readonly envQuiet: boolean;
    private inputQuiet: boolean;
    private readonly root: HTMLElement;
    private readonly headEl: HTMLElement;
    private readonly headLeftEl: HTMLElement;
    private readonly titleEl: HTMLElement;
    private readonly badgeEl: HTMLElement;
    private readonly readoutEl: HTMLElement;
    private readonly defsEl: SVGDefsElement;
    private readonly bgLayer: SVGGElement;
    private readonly ghostLayer: SVGGElement;
    private readonly mainLayer: SVGGElement;
    private readonly fgLayer: SVGGElement;
    private readonly chipsEl: HTMLElement;
    private readonly captionEl: HTMLElement;
    private readonly runner: LessonAnimRunner;
    private state: SaState;
    private limits: LessonSize | null = null;
    private readonly targets = new Map<string, Element>();
    private readonly chips = new Map<string, HTMLElement>();
    private prevChrome = '';
    readonly call: TeachCall;

    constructor(holder: HTMLElement, input: unknown, env: LessonComponentEnvironment) {
      super();
      this.uid = ++nextBoardId;
      this.envQuiet = record(env)['mode'] === 'practice';
      this.inputQuiet = record(input)['mode'] === 'practice';
      this.state = parseSceneInto(initialBoardState(), input);

      this.root = element('div', 'lg-sa');
      this.root.dataset['mode'] = this.isQuiet() ? 'practice' : 'lecture';
      this.runner = createRunner(this.root);
      this.headEl = element('div', 'lg-sa-head');
      this.headLeftEl = element('div', 'lg-sa-head-left');
      this.titleEl = element('span', 'lg-sa-title');
      this.badgeEl = element('span', 'lg-sa-badge');
      this.readoutEl = element('div', 'lg-sa-readout');
      this.headLeftEl.append(this.titleEl, this.badgeEl);
      this.headEl.append(this.headLeftEl, this.readoutEl);
      this.defsEl = arrowDefs(
        (Object.entries(PALETTE) as Array<[SaTone, SaPalette]>).map(([k, p]) => [
          this.arrowId(k),
          p.stroke,
        ]),
        { width: 6.5, height: 6.5 },
      );
      this.bgLayer = shape('g', { class: 'lg-sa-bg' });
      this.ghostLayer = shape('g', { class: 'lg-sa-ghost' });
      this.mainLayer = shape('g', { class: 'lg-sa-main' });
      this.fgLayer = shape('g', { class: 'lg-sa-fg' });
      this.chipsEl = element('div', 'lg-sa-chips');

      const stageEl = this.mountCanvasTree();
      this.captionEl = element('div', 'lg-sa-caption');
      this.root.append(this.headEl, stageEl, this.captionEl);

      TeachPaper.mount(holder, this.root);
      TeachPaper.onDetach(this.root, () => this.stop());
      this.call = TeachPaper.commands('scale-area', {
        'area.load': (v) => this.cmdLoad(v),
        'area.set': (v) => this.cmdSet(v),
        'area.stretch': (v, hurry) => this.cmdStretch(v, hurry),
        'area.overlap': (v, hurry) => this.cmdOverlap(v, hurry),
        'area.cut': (v, hurry) => this.cmdCut(v, hurry),
        'point.highlight': (v) => this.setMarked('highlighted', v),
        'point.spotlight': (v) => this.setMarked('spotlighted', v),
        'point.clear': () => this.clearMarked(),
        'positions.rect': (v) => this.measureTarget(v),
      });
      this.redraw();
    }

    private mountCanvasTree(): HTMLElement {
      const stageEl = element('div', 'lg-sa-stage');
      const canvasEl = element('div', 'lg-sa-canvas');
      const svgEl = shape('svg', {
        class: 'lg-sa-svg',
        viewBox: `0 0 ${VIEW_W} ${VIEW_H}`,
        role: 'img',
        'aria-label': '比例尺与面积比动态板',
      });
      const pat = shape('pattern', {
        id: `lg-sa-${this.uid}-hatch`,
        width: 8,
        height: 8,
        patternUnits: 'userSpaceOnUse',
        patternTransform: 'rotate(45)',
      });
      pat.append(shape('line', { class: 'lg-sa-overlap-hatch', x1: 0, y1: 0, x2: 0, y2: 8 }));
      this.defsEl.append(pat);
      svgEl.append(this.defsEl, this.bgLayer, this.ghostLayer, this.mainLayer, this.fgLayer);
      this.paintGrid();
      canvasEl.append(svgEl, this.chipsEl);
      stageEl.append(canvasEl);
      return stageEl;
    }

    private isQuiet(): boolean {
      return this.envQuiet || this.inputQuiet;
    }

    private arrowId(toneKey: SaTone): string {
      return `lg-sa-${this.uid}-arr-${toneKey}`;
    }

    private paintGrid(): void {
      this.bgLayer.replaceChildren();
      for (let x = 32; x < VIEW_W; x += 32) {
        this.bgLayer.append(
          shape('line', { class: 'lg-sa-grid-line', x1: x, y1: 0, x2: x, y2: VIEW_H }),
        );
      }
      for (let y = 32; y < VIEW_H; y += 32) {
        this.bgLayer.append(
          shape('line', { class: 'lg-sa-grid-line', x1: 0, y1: y, x2: VIEW_W, y2: y }),
        );
      }
    }

    override stop(): void {
      this.runner.stop();
    }

    override fit(view: LessonSize | null): LessonSize | null {
      this.limits = TeachPaper.view(view);
      TeachPaper.fitScale(this.root, '--lg-sa-k', this.limits, SCALE_FLOOR);
      return null;
    }

    override getState(): SaState {
      return util.clone(this.state);
    }

    override setState(snapshot: unknown): void {
      this.stop();
      const rec = record(snapshot);
      if (rec['mode'] !== undefined) this.inputQuiet = rec['mode'] === 'practice';
      this.root.dataset['mode'] = this.isQuiet() ? 'practice' : 'lecture';
      this.state = {
        ...initialBoardState(),
        ...(util.clone(rec) as Partial<SaState>),
      };
      TeachPaper.hold(this.root);
      this.redraw();
    }

    private playCue(kind: LessonSoundCueKind, hurry = false): void {
      if (!hurry && !this.isQuiet()) Sound.cue(kind);
    }

    private bindTarget(id: string, svgG: Element | null, chipEl: HTMLElement | null): void {
      if (id === '') return;
      if (svgG !== null) {
        const already = this.targets.get(id) === svgG;
        svgG.classList.add('lg-sa-item');
        svgG.setAttribute('data-id', id);
        if (!already) svgG.addEventListener('click', () => this.fireTap(id));
        this.targets.set(id, svgG);
      }
      if (chipEl !== null) {
        const already = this.chips.get(id) === chipEl;
        chipEl.dataset['id'] = id;
        if (!already) chipEl.addEventListener('click', () => this.fireTap(id));
        this.chips.set(id, chipEl);
        if (!this.targets.has(id)) this.targets.set(id, chipEl);
      }
    }

    private fireTap(id: string): void {
      if (this.isQuiet()) return;
      this.playCue('tick', false);
      this.emit({ name: 'area.tap', id });
    }

    private addChip(opts: SaChipOpts): HTMLElement {
      const el = element('div', 'lg-sa-chip');
      el.style.left = `${bound((opts.x / VIEW_W) * 100, 7, 93).toFixed(2)}%`;
      el.style.top = `${bound((opts.y / VIEW_H) * 100, 9, 91).toFixed(2)}%`;
      if (opts.tone !== undefined) el.dataset['tone'] = opts.tone;
      if (opts.variant !== undefined) el.dataset['variant'] = opts.variant;
      if (opts.ghost === true) el.dataset['ghost'] = 'true';
      if (opts.pop === true) el.dataset['pop'] = 'true';
      writeMath(el, opts.content);
      this.chipsEl.append(el);
      if (opts.id !== undefined) this.bindTarget(opts.id, null, el);
      return el;
    }

    private setVisible(el: HTMLElement, shown: boolean): void {
      el.style.display = shown ? '' : 'none';
    }

    private fillSlot(el: HTMLElement, content: unknown): boolean {
      el.replaceChildren();
      if (content !== undefined && content !== null && content !== '') writeMath(el, content);
      return el.childNodes.length > 0;
    }

    private refreshChrome(): boolean {
      const sig = `${this.state.title}\0${this.state.badge}\0${this.state.readoutTone}\0${chromeHash(this.state.readout)}\0${chromeHash(this.state.caption)}`;
      if (sig === this.prevChrome) return false;
      this.prevChrome = sig;

      const hadHead = this.headEl.style.display !== 'none';
      const hadCap = this.captionEl.style.display !== 'none';
      this.titleEl.textContent = this.state.title;
      this.badgeEl.textContent = this.state.badge;
      this.readoutEl.dataset['tone'] = this.state.readoutTone;
      const hasReadout = this.fillSlot(this.readoutEl, this.state.readout);
      const hasCap = this.fillSlot(this.captionEl, this.state.caption);
      const hasLeft = this.state.title !== '' || this.state.badge !== '';

      this.setVisible(this.titleEl, this.state.title !== '');
      this.setVisible(this.badgeEl, this.state.badge !== '');
      this.setVisible(this.headLeftEl, hasLeft);
      this.setVisible(this.headEl, hasLeft || hasReadout);
      this.headEl.dataset['onlyReadout'] = !hasLeft && hasReadout ? 'true' : 'false';
      this.setVisible(this.captionEl, hasCap);
      return (this.headEl.style.display !== 'none') !== hadHead || hasCap !== hadCap;
    }

    private syncHighlights(): void {
      syncHighlights([this.targets, this.chips], this.state.highlighted, this.state.spotlighted);
    }

    private redraw(animating = false): void {
      const chromeChanged = this.refreshChrome();
      this.ghostLayer.replaceChildren();
      this.mainLayer.replaceChildren();
      this.fgLayer.replaceChildren();
      this.chipsEl.replaceChildren();
      this.targets.clear();
      this.chips.clear();

      const ctx: SaRenderCtx = {
        defs: this.defsEl,
        ghostLayer: this.ghostLayer,
        mainLayer: this.mainLayer,
        fgLayer: this.fgLayer,
        state: this.state,
        uid: this.uid,
        arrowId: (tone) => this.arrowId(tone),
        addChip: (opts) => this.addChip(opts),
        bindTarget: (id, svgG, chip) => this.bindTarget(id, svgG, chip),
      };

      if (this.state.kind === 'scale') {
        if (this.state.scaleLayout === 'grid') renderGridScale(ctx);
        else renderFactorScale(ctx);
      } else if (this.state.kind === 'overlap') {
        renderOverlapScene(ctx);
      } else if (this.state.splitLayout === 'regions') {
        renderRegionsSplit(ctx);
      } else {
        renderTriangleSplit(ctx);
      }

      this.syncHighlights();
      if (this.limits !== null && (!animating || chromeChanged)) {
        TeachPaper.fitScale(this.root, '--lg-sa-k', this.limits, SCALE_FLOOR);
      }
    }

    /* ==================== Command Handlers ==================== */

    private patchChrome(opts: Readonly<Record<string, unknown>>): void {
      if (opts['title'] !== undefined) this.state.title = text(opts['title']);
      if (opts['badge'] !== undefined) this.state.badge = text(opts['badge']);
      if (opts['readout'] !== undefined) this.state.readout = opts['readout'];
      if (opts['readoutTone'] !== undefined) {
        this.state.readoutTone = asTone(opts['readoutTone'], this.state.readoutTone);
      }
      if (opts['caption'] !== undefined) this.state.caption = opts['caption'];
    }

    private revealMatchingRegions(rawIds: unknown): void {
      const set = new Set(util.list(rawIds).map(text));
      for (const r of this.state.regions) {
        if (set.has(r.id)) r.revealed = true;
      }
    }

    private cmdLoad(value: unknown): void {
      this.stop();
      const rec = record(value);
      if (rec['mode'] !== undefined) this.inputQuiet = rec['mode'] === 'practice';
      this.root.dataset['mode'] = this.isQuiet() ? 'practice' : 'lecture';
      this.state = parseSceneInto(this.state, rec);
      this.redraw();
    }

    private cmdSet(value: unknown): void {
      this.stop();
      const opts = record(value);
      if (opts['kind'] !== undefined && text(opts['kind']) !== this.state.kind) {
        this.state = parseSceneInto(this.state, opts);
        this.redraw();
        return;
      }
      this.patchChrome(opts);
      if (opts['stretchProgress'] !== undefined)
        this.state.stretchProgress = clamp01(
          asNum(opts['stretchProgress'], this.state.stretchProgress),
        );
      if (opts['overlapProgress'] !== undefined)
        this.state.overlapProgress = clamp01(
          asNum(opts['overlapProgress'], this.state.overlapProgress),
        );
      if (opts['cutProgress'] !== undefined)
        this.state.cutProgress = clamp01(asNum(opts['cutProgress'], this.state.cutProgress));
      if (opts['labelMode'] !== undefined) this.state.labelMode = asLabelMode(opts['labelMode']);
      if (opts['overlapLabel'] !== undefined) this.state.overlapLabel = opts['overlapLabel'];
      if (opts['revealIds'] !== undefined) this.revealMatchingRegions(opts['revealIds']);
      if (opts['regions'] !== undefined) this.state.regions = parseRegions(opts['regions']);
      this.redraw();
      this.playCue('pop', false);
    }

    private cmdStretch(value: unknown, hurry: boolean): Promise<void> {
      this.stop();
      const opts = record(value);
      const switching = this.state.kind !== 'scale';
      this.state = parseSceneInto(
        this.state,
        switching ? { ...opts, kind: 'scale', stretchProgress: 0 } : { ...opts, kind: 'scale' },
        !switching,
      );

      const fromP = asNum(opts['from'], 0);
      const toP = clamp01(asNum(opts['to'], 1));
      this.playCue('move', hurry);
      return this.runner.run(
        asNum(opts['duration'], 1350),
        hurry,
        (t) => {
          this.state.stretchProgress = lerp(fromP, toP, t);
          this.redraw(true);
        },
        () => {
          this.state.stretchProgress = toP;
          if (opts['finalReadout'] !== undefined) this.state.readout = opts['finalReadout'];
          this.redraw();
          this.playCue('merge', hurry);
        },
      );
    }

    private cmdOverlap(value: unknown, hurry: boolean): Promise<void> {
      this.stop();
      const opts = record(value);
      const switching = this.state.kind !== 'overlap';
      this.state = parseSceneInto(
        this.state,
        switching ? { ...opts, kind: 'overlap', overlapProgress: 0 } : { ...opts, kind: 'overlap' },
        !switching,
      );
      const startDefault = this.state.overlapProgress >= 0.98 ? 0 : this.state.overlapProgress;
      const fromP = asNum(opts['from'], startDefault);
      const toP = clamp01(asNum(opts['to'], 1));
      this.playCue('move', hurry);
      return this.runner.run(
        asNum(opts['duration'], 1100),
        hurry,
        (t) => {
          this.state.overlapProgress = lerp(fromP, toP, t);
          this.redraw(true);
        },
        () => {
          this.state.overlapProgress = toP;
          if (opts['finalReadout'] !== undefined) this.state.readout = opts['finalReadout'];
          this.redraw();
          this.playCue('merge', hurry);
        },
      );
    }

    private cmdCut(value: unknown, hurry: boolean): Promise<void> {
      this.stop();
      const opts = record(value);
      const switching = this.state.kind !== 'split';
      this.state = parseSceneInto(
        this.state,
        switching ? { ...opts, kind: 'split', cutProgress: 0 } : { ...opts, kind: 'split' },
        !switching,
      );
      if (opts['revealIds'] !== undefined) this.revealMatchingRegions(opts['revealIds']);
      const fromP = asNum(opts['from'], 0);
      const toP = clamp01(asNum(opts['to'], 1));
      this.playCue('split', hurry);
      return this.runner.run(
        asNum(opts['duration'], 1250),
        hurry,
        (t) => {
          this.state.cutProgress = lerp(fromP, toP, t);
          this.redraw(true);
        },
        () => {
          this.state.cutProgress = toP;
          if (opts['finalReadout'] !== undefined) this.state.readout = opts['finalReadout'];
          this.redraw();
          this.playCue('pop', hurry);
        },
      );
    }

    private setMarked(bucket: 'highlighted' | 'spotlighted', value: unknown): void {
      const src =
        typeof value === 'object' && value !== null && !Array.isArray(value)
          ? (record(value)['ids'] ?? record(value)['id'])
          : value;
      const ids = util.list(src).map(text).filter(Boolean);
      this.state[bucket] = ids;
      this.syncHighlights();
      if (ids.length > 0) this.playCue('pop', false);
    }

    private clearMarked(): void {
      this.state.highlighted = [];
      this.state.spotlighted = [];
      this.syncHighlights();
    }

    private measureTarget(value: unknown): TeachRect | null {
      const key = typeof value === 'string' ? value : text(record(value)['id']);
      const node = key === '' ? this.root : (this.targets.get(key) ?? this.chips.get(key));
      return TeachPaper.rect(node);
    }
  }

  LessonComponents.register('scale-area', {
    interfaces: ['area', 'point', 'positions'],
    fluid: true,
    create: (holder, input, env) => new ScaleArea(holder, input, env),
  });
}
