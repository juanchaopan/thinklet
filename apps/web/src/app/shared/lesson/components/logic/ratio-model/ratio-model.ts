// RatioModel (logic/ratio-model): proportional bar strips & physical laboratory
// beaker concentration board supporting two clean modes:
//   - bars   : pair-ratio LCM bridging into continued ratios (ratio.bridge),
//              Unit "1" percentage increase/decrease & inverse-proportion
//              speed-vs-time scaling (ratio.scaleBar), and set-k stamping (ratio.tagK)
//   - beaker : graduated beaker(s) with bottom solute crystal/band layer, upper
//              solvent liquid layer, anti-spoiler concentration gauge (hidePercent),
//              and 60fps addSolute / addSolvent / mix pour physics (ratio.pour)
//
// Interfaces: ratio, point, positions.
//   ratio.load / ratio.set / ratio.bridge / ratio.scaleBar / ratio.tagK / ratio.pour
//   point.highlight / point.spotlight / point.clear
//   positions.rect
// Events: { name: 'ratio.tap', id } (silent in practice mode).
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  type RmTone = 'blue' | 'amber' | 'teal' | 'good' | 'wrong' | 'ink';
  type RmKind = 'bars' | 'beaker';
  type RmBarMode = 'plain' | 'pairs' | 'percent' | 'inverse';
  type RmBridgeStage = 'pairs' | 'bridging' | 'merged';
  type RmChipVariant = 'tag' | 'plain' | 'kstamp' | 'mystery' | 'meta';

  interface RmPalette {
    readonly stroke: string;
    readonly fill: string;
    readonly soft: string;
    readonly ink: string;
  }

  interface RmBarItem {
    readonly id: string;
    readonly label: unknown;
    parts: number;
    baseParts: number;
    percent: number;
    readonly tone: RmTone;
    readonly role: string;
    readonly unitText: string;
    readonly valueLabel: unknown;
  }

  interface RmPairs {
    readonly leftPair: readonly [RmBarItem, RmBarItem];
    readonly rightPair: readonly [RmBarItem, RmBarItem];
    readonly factorA: number;
    readonly factorB: number;
    readonly lcmVal: number;
    readonly sharedId: string;
    readonly sharedLabel: unknown;
    readonly pairALabel: string;
    readonly pairBLabel: string;
  }

  interface RmBeakerItem {
    readonly id: string;
    readonly label: unknown;
    solute: number;
    total: number;
    capacity: number;
    readonly tone: RmTone;
    readonly role: string;
    readonly soluteName: string;
    readonly solventName: string;
    readonly solutionName: string;
    readonly unit: string;
    drained: boolean;
    initialSolute: number;
    initialTotal: number;
  }

  type RmPourAnim =
    | {
        readonly action: 'addSolute' | 'addSolvent';
        readonly beakerId: string;
        readonly amount: number;
        progress: number;
      }
    | {
        readonly action: 'mix';
        readonly fromIds: readonly [string, string];
        readonly toId: string;
        progress: number;
      };

  interface RmState {
    kind: RmKind;
    barMode: RmBarMode;
    title: string;
    badge: string;
    readout: unknown;
    readoutTone: RmTone;
    caption: unknown;
    bars: RmBarItem[];
    pairs: RmPairs | null;
    bridgeStage: RmBridgeStage;
    bridgeProgress: number;
    bridgeJustMerged: boolean;
    unitLabel: string;
    deltaPercent: number;
    scaleFromPercent: number;
    scaleToPercent: number;
    scaleProgress: number;
    inverseProductLabel: unknown;
    inverseFactor: number;
    inverseFromFactor: number;
    kTagged: boolean;
    kSymbol: string;
    kLabels: Record<string, unknown>;
    kShowPerUnit: boolean;
    kSumLabel: unknown;
    kProgress: number;
    beakers: RmBeakerItem[];
    hidePercent: boolean;
    showFraction: boolean;
    soluteName: string;
    solventName: string;
    solutionName: string;
    unit: string;
    compareLabel: unknown;
    pourAnim: RmPourAnim | null;
    highlighted: string[];
    spotlighted: string[];
  }

  interface RmChipOpts {
    readonly id?: string;
    readonly x: number;
    readonly y: number;
    readonly content: unknown;
    readonly tone?: RmTone;
    readonly variant?: RmChipVariant;
    readonly ghost?: boolean;
    readonly pop?: boolean;
  }

  interface RmRenderCtx {
    readonly uid: number;
    readonly state: RmState;
    readonly mainLayer: SVGGElement;
    readonly fgLayer: SVGGElement;
    readonly arrowId: (tone: RmTone) => string;
    readonly addChip: (opts: RmChipOpts) => HTMLElement;
    readonly registerTarget: (
      id: string,
      svgGroup: Element | null,
      chipEl: HTMLElement | null,
    ) => void;
  }

  interface RmSegBarOpts {
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
    readonly baseParts: number;
    readonly subFactor: number;
    readonly subProgress: number;
    readonly tone: RmTone;
    readonly opacity?: number;
    readonly showUnitK?: boolean;
    readonly kSymbol?: string;
    readonly kAlpha?: number;
    readonly registerTarget: RmRenderCtx['registerTarget'];
  }

  interface RmBeakerGeom {
    readonly cx: number;
    readonly topY: number;
    readonly bottomY: number;
    readonly xL: number;
    readonly xR: number;
    readonly surfaceY: number;
    readonly innerBottom: number;
    readonly innerH: number;
  }

  interface RmBeakerDrawSpec {
    readonly beaker: RmBeakerItem;
    readonly cx: number;
    readonly topY: number;
    readonly bottomY: number;
    readonly width: number;
    readonly tiltDeg?: number;
    readonly wavePhase?: number;
    readonly waveAmp?: number;
    readonly dimmedEmpty?: boolean;
  }

  interface RmPairGeom {
    readonly x0: number;
    readonly barH: number;
    readonly wA0: number;
    readonly wA1: number;
    readonly wB0: number;
    readonly wB1: number;
    readonly yA0: number;
    readonly yA1: number;
    readonly yB0: number;
    readonly yB1: number;
    readonly tSub: number;
    readonly tMerge: number;
  }

  interface RmPercentSpec {
    readonly x0: number;
    readonly y: number;
    readonly h: number;
    readonly w100: number;
    readonly wCur: number;
    readonly tone: RmTone;
    readonly delta: number;
  }

  const VW = 640;
  const VH = 290;
  const MIN_K = 0.65;

  const util = LessonComponents.util;
  const { element, shape, text, record, writeMath } = TeachPaper;
  const { clamp01, easeOut, easeInOut, lerp, quad, arrowDefs } = AnimKit;

  let ratioSerial = 0;

  const buildTone = (stroke: string, base: string, fillPct: number, ink: string): RmPalette => ({
    stroke,
    fill: `color-mix(in srgb, ${base} ${fillPct}%, var(--th-sheet-a))`,
    soft: `color-mix(in srgb, ${base} ${Math.max(8, fillPct - 8)}%, var(--th-sheet-a))`,
    ink,
  });

  const TONE: Readonly<Record<RmTone, RmPalette>> = {
    blue: buildTone('var(--th-accent)', 'var(--th-accent)', 20, 'var(--th-accent-ink)'),
    amber: buildTone('var(--th-alert)', 'var(--th-alert)', 24, 'var(--th-ink-strong)'),
    teal: buildTone('var(--th-wood-a)', 'var(--th-wood-a)', 20, 'var(--th-wood-b)'),
    good: buildTone('var(--th-glass-right)', 'var(--th-glass-right)', 20, 'var(--th-glass-right)'),
    wrong: buildTone('var(--th-wrong)', 'var(--th-wrong)', 16, 'var(--th-wrong)'),
    ink: buildTone('var(--th-ink-strong)', 'var(--th-staff)', 14, 'var(--th-ink-strong)'),
  };

  const BAR_TONES: readonly RmTone[] = ['blue', 'amber', 'teal'];
  const BEAKER_TONES: readonly RmTone[] = ['blue', 'teal', 'amber'];

  const isRmTone = (s: string): s is RmTone => Object.hasOwn(TONE, s);
  const resolveTone = (raw: unknown, fallback: RmTone = 'blue'): RmTone => {
    const k = text(raw);
    return isRmTone(k) ? k : fallback;
  };
  const readNum = (raw: unknown, fallback = 0): number =>
    Number.isFinite(Number(raw)) ? Number(raw) : fallback;
  const limitRange = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
  const f1 = (v: number): string => v.toFixed(1);
  const fmt = (n: number, decimals = 1): string => {
    const rounded = Number(n.toFixed(decimals));
    return String(Object.is(rounded, -0) ? 0 : rounded);
  };
  const calcGcd = (a: number, b: number): number => {
    let x = Math.abs(Math.round(a)) || 1;
    let y = Math.abs(Math.round(b)) || 1;
    while (y !== 0) {
      const rem = x % y;
      x = y;
      y = rem;
    }
    return x;
  };
  const calcLcm = (a: number, b: number): number =>
    Math.round((Math.abs(a) * Math.abs(b)) / calcGcd(a, b));

  /** Stable signature for comparing KaTeX or text chrome fields across frames. */
  const encodeRichKey = (val: unknown): string => {
    if (val === undefined || val === null || val === '') return '';
    if (typeof val !== 'object') return `str:${text(val)}`;
    const obj = record(val);
    const tex = text(obj['tex']);
    return tex !== '' ? `tex:${tex}` : `txt:${text(obj['text'])}`;
  };

  const isKind = (s: string): s is RmKind => s === 'bars' || s === 'beaker';
  const parseBarMode = (raw: unknown): RmBarMode => {
    const s = text(raw);
    return s === 'pairs' || s === 'percent' || s === 'inverse' ? s : 'plain';
  };

  /** Curly horizontal brace between (x1, y) and (x2, y), arching upward (dir = -1) or downward (dir = 1). */
  const hBracePath = (x1: number, x2: number, y: number, dir = -1): string => {
    const len = Math.abs(x2 - x1);
    if (len < 10) return '';
    const left = Math.min(x1, x2);
    const right = Math.max(x1, x2);
    const mid = (left + right) / 2;
    const d = Math.min(10, len * 0.28) * dir;
    const h = d * 0.52;
    return [
      `M ${f1(left)} ${f1(y)}`,
      `Q ${f1(left)} ${f1(y + h)} ${f1(left + Math.min(10, len * 0.16))} ${f1(y + h)}`,
      `L ${f1(mid - Math.min(8, len * 0.12))} ${f1(y + h)}`,
      `Q ${f1(mid)} ${f1(y + h)} ${f1(mid)} ${f1(y + d)}`,
      `Q ${f1(mid)} ${f1(y + h)} ${f1(mid + Math.min(8, len * 0.12))} ${f1(y + h)}`,
      `L ${f1(right - Math.min(10, len * 0.16))} ${f1(y + h)}`,
      `Q ${f1(right)} ${f1(y + h)} ${f1(right)} ${f1(y)}`,
    ].join(' ');
  };

  const makeBarRect = (
    box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
    tone: RmTone,
    rx = 7,
  ): SVGRectElement => {
    const pal = TONE[tone];
    return shape('rect', {
      class: 'lg-rm-bar-body',
      x: f1(box.x),
      y: f1(box.y),
      width: f1(box.w),
      height: f1(box.h),
      rx,
      ry: rx,
      fill: pal.fill,
      stroke: pal.stroke,
    });
  };

  /* ==================== State Parsers ==================== */

  const defaultState = (): RmState => ({
    kind: 'bars',
    barMode: 'plain',
    title: '',
    badge: '',
    readout: '',
    readoutTone: 'blue',
    caption: '',
    bars: [],
    pairs: null,
    bridgeStage: 'pairs',
    bridgeProgress: 0,
    bridgeJustMerged: false,
    unitLabel: '',
    deltaPercent: 0,
    scaleFromPercent: 100,
    scaleToPercent: 100,
    scaleProgress: 1,
    inverseProductLabel: '',
    inverseFactor: 1,
    inverseFromFactor: 1,
    kTagged: false,
    kSymbol: 'k',
    kLabels: {},
    kShowPerUnit: true,
    kSumLabel: '',
    kProgress: 0,
    beakers: [],
    hidePercent: false,
    showFraction: false,
    soluteName: '溶质',
    solventName: '水',
    solutionName: '溶液',
    unit: 'g',
    compareLabel: '',
    pourAnim: null,
    highlighted: [],
    spotlighted: [],
  });

  const parseBarItem = (raw: unknown, idx: number): RmBarItem => {
    const rec = record(raw);
    const parts = Math.max(0.01, readNum(rec['parts'] ?? rec['value'], 1));
    return {
      id: text(rec['id']) || `bar-${idx}`,
      label: rec['label'] ?? `量 ${idx + 1}`,
      parts,
      baseParts: Math.max(0.01, readNum(rec['baseParts'], parts)),
      percent: readNum(rec['percent'], parts),
      tone: resolveTone(rec['tone'], BAR_TONES[idx % BAR_TONES.length]),
      role: text(rec['role']),
      unitText: text(rec['unitText']),
      valueLabel: rec['valueLabel'] ?? '',
    };
  };

  const firstListOf = (
    rec: Readonly<Record<string, unknown>>,
    keys: readonly string[],
  ): unknown[] => {
    for (const k of keys) {
      if (rec[k] !== undefined) return util.list(rec[k]);
    }
    return [];
  };

  const parsePairs = (raw: unknown): RmPairs | null => {
    const rec = record(raw);
    const listA = firstListOf(rec, ['pairA', 'first', 'leftPair']);
    const listB = firstListOf(rec, ['pairB', 'second', 'rightPair']);
    if (listA.length < 2 || listB.length < 2) return null;
    const a0 = parseBarItem(listA[0], 0);
    const a1 = parseBarItem(listA[1], 1);
    const b0 = parseBarItem(listB[0], 1);
    const b1 = parseBarItem(listB[1], 2);
    const p1 = Math.max(1, Math.round(a1.parts));
    const p2 = Math.max(1, Math.round(b0.parts));
    const sharedLcm = calcLcm(p1, p2);
    const factorA = Math.max(1, Math.round(readNum(rec['factorA'], sharedLcm / p1)));
    const factorB = Math.max(1, Math.round(readNum(rec['factorB'], sharedLcm / p2)));
    return {
      leftPair: [a0, a1],
      rightPair: [b0, b1],
      factorA,
      factorB,
      lcmVal: p1 * factorA,
      sharedId: text(rec['sharedId']) || a1.id,
      sharedLabel: rec['sharedLabel'] ?? a1.label,
      pairALabel: text(rec['pairALabel']) || '比 ①',
      pairBLabel: text(rec['pairBLabel']) || '比 ②',
    };
  };

  const parseBeakerItem = (raw: unknown, idx: number): RmBeakerItem => {
    const rec = record(raw);
    const solute = Math.max(0, readNum(rec['solute'], 0));
    const total = Math.max(solute, readNum(rec['total'] ?? rec['solution'], 0));
    const capacity = Math.max(total > 0 ? total * 1.25 : 100, readNum(rec['capacity'], 200));
    return {
      id: text(rec['id']) || `beaker-${idx}`,
      label: rec['label'] ?? `${String.fromCharCode(65 + idx)} 杯`,
      solute,
      total,
      capacity,
      tone: resolveTone(rec['tone'], BEAKER_TONES[idx % BEAKER_TONES.length]),
      role: text(rec['role']),
      soluteName: text(rec['soluteName']),
      solventName: text(rec['solventName']),
      solutionName: text(rec['solutionName']),
      unit: text(rec['unit']),
      drained: rec['drained'] === true,
      initialSolute: readNum(rec['initialSolute'], solute),
      initialTotal: readNum(rec['initialTotal'], total),
    };
  };

  const unifiedBarsFromPairs = (pairs: RmPairs): RmBarItem[] => {
    const [a0, a1] = pairs.leftPair;
    const [, b1] = pairs.rightPair;
    return [
      { ...a0, parts: Math.round(a0.parts * pairs.factorA), baseParts: a0.parts },
      {
        ...a1,
        id: pairs.sharedId,
        label: pairs.sharedLabel,
        parts: pairs.lcmVal,
        baseParts: a1.parts,
      },
      { ...b1, parts: Math.round(b1.parts * pairs.factorB), baseParts: b1.parts },
    ];
  };

  const inferBarMode = (bars: readonly RmBarItem[]): RmBarMode => {
    if (bars.some((b) => b.role === 'inverse')) return 'inverse';
    if (bars.some((b) => b.role === 'base' || b.role === 'target')) return 'percent';
    return 'plain';
  };

  const applyBarFields = (next: RmState, raw: Readonly<Record<string, unknown>>): void => {
    if (raw['barMode'] !== undefined) next.barMode = parseBarMode(raw['barMode']);
    if (raw['unitLabel'] !== undefined) next.unitLabel = text(raw['unitLabel']);
    if (raw['inverseProductLabel'] !== undefined) {
      next.inverseProductLabel = raw['inverseProductLabel'];
    }
    if (raw['deltaPercent'] !== undefined) {
      next.deltaPercent = readNum(raw['deltaPercent'], 0);
      next.scaleFromPercent = 100 + next.deltaPercent;
      next.scaleToPercent = 100 + next.deltaPercent;
      next.scaleProgress = 1;
    }
    if (raw['inverseFactor'] !== undefined) {
      next.inverseFactor = Math.max(0.25, readNum(raw['inverseFactor'], 1));
      next.inverseFromFactor = next.inverseFactor;
    }
  };

  const applyPairsField = (next: RmState, raw: Readonly<Record<string, unknown>>): void => {
    if (raw['pairs'] === undefined) return;
    next.pairs = parsePairs(raw['pairs']);
    if (next.pairs === null) return;
    next.barMode = 'pairs';
    const merged = raw['merged'] === true || raw['bridgeStage'] === 'merged';
    next.bridgeStage = merged ? 'merged' : 'pairs';
    next.bridgeProgress = merged ? 1 : 0;
    next.bars = unifiedBarsFromPairs(next.pairs);
  };

  const applyBarsField = (next: RmState, raw: Readonly<Record<string, unknown>>): void => {
    if (raw['bars'] === undefined) return;
    next.bars = util.list(raw['bars']).map(parseBarItem);
    if (raw['barMode'] === undefined && next.pairs === null) next.barMode = inferBarMode(next.bars);
    if (next.barMode !== 'percent') return;
    const target = next.bars.find((b) => b.role === 'target') ?? next.bars.at(1);
    if (target === undefined) return;
    next.deltaPercent = target.percent - 100;
    next.scaleFromPercent = target.percent;
    next.scaleToPercent = target.percent;
    next.scaleProgress = 1;
  };

  const applyKFields = (next: RmState, raw: Readonly<Record<string, unknown>>): void => {
    if (raw['kTagged'] !== undefined) {
      next.kTagged = raw['kTagged'] === true;
      next.kProgress = next.kTagged ? 1 : 0;
    }
    if (raw['kSymbol'] !== undefined) next.kSymbol = text(raw['kSymbol']) || 'k';
    if (raw['kLabels'] !== undefined && typeof raw['kLabels'] === 'object') {
      next.kLabels = util.clone({ ...record(raw['kLabels']) });
    }
    if (raw['kShowPerUnit'] !== undefined) next.kShowPerUnit = raw['kShowPerUnit'] !== false;
    if (raw['kSumLabel'] !== undefined) next.kSumLabel = raw['kSumLabel'];
  };

  const strOr = (raw: Readonly<Record<string, unknown>>, key: string, fallback: string): string =>
    text(raw[key]) || fallback;

  const applyBeakerFields = (next: RmState, raw: Readonly<Record<string, unknown>>): void => {
    if (raw['beakers'] !== undefined) next.beakers = util.list(raw['beakers']).map(parseBeakerItem);
    if (raw['hidePercent'] !== undefined) next.hidePercent = raw['hidePercent'] === true;
    if (raw['showFraction'] !== undefined) next.showFraction = raw['showFraction'] === true;
    if (raw['soluteName'] !== undefined) next.soluteName = strOr(raw, 'soluteName', '溶质');
    if (raw['solventName'] !== undefined) next.solventName = strOr(raw, 'solventName', '水');
    if (raw['solutionName'] !== undefined) next.solutionName = strOr(raw, 'solutionName', '溶液');
    if (raw['unit'] !== undefined) next.unit = strOr(raw, 'unit', 'g');
    if (raw['compareLabel'] !== undefined) next.compareLabel = raw['compareLabel'];
  };

  const applyChromeFields = (next: RmState, raw: Readonly<Record<string, unknown>>): void => {
    if (raw['title'] !== undefined) next.title = text(raw['title']);
    if (raw['badge'] !== undefined) next.badge = text(raw['badge']);
    if (raw['readout'] !== undefined) next.readout = raw['readout'];
    if (raw['readoutTone'] !== undefined)
      next.readoutTone = resolveTone(raw['readoutTone'], 'blue');
    if (raw['caption'] !== undefined) next.caption = raw['caption'];
    if (raw['highlighted'] !== undefined) {
      next.highlighted = util.list(raw['highlighted']).map(text).filter(Boolean);
    }
    if (raw['spotlighted'] !== undefined) {
      next.spotlighted = util.list(raw['spotlighted']).map(text).filter(Boolean);
    }
  };

  const parseStateInto = (prev: RmState, rawInput: unknown, partial = false): RmState => {
    const raw = record(rawInput);
    const next = partial ? util.clone(prev) : defaultState();
    const kindStr = text(raw['kind']);
    if (isKind(kindStr)) next.kind = kindStr;
    else if (!partial) next.kind = raw['beakers'] !== undefined ? 'beaker' : 'bars';

    applyChromeFields(next, raw);
    applyBarFields(next, raw);
    applyPairsField(next, raw);
    applyBarsField(next, raw);
    applyKFields(next, raw);
    applyBeakerFields(next, raw);
    next.pourAnim = null;
    next.bridgeJustMerged = false;
    return next;
  };

  /* ==================== Bars Rendering Helpers ==================== */

  const appendSubDividers = (
    g: SVGGElement,
    opts: RmSegBarOpts,
    count: number,
    bigStep: number,
  ): void => {
    const sp = clamp01(opts.subProgress);
    const yEnd = lerp(opts.y + 2, opts.y + opts.h - 2, sp);
    const stroke = TONE[opts.tone].stroke;
    for (let i = 0; i < count; i += 1) {
      const bx = opts.x + i * bigStep;
      for (let s = 1; s < opts.subFactor; s += 1) {
        const sx = bx + (s / opts.subFactor) * bigStep;
        g.append(
          shape('line', {
            class: 'lg-rm-bar-sub-line',
            x1: f1(sx),
            y1: f1(opts.y + 2),
            x2: f1(sx),
            y2: f1(yEnd),
            stroke,
            opacity: f1(0.75 * sp),
          }),
        );
      }
    }
  };

  const appendUnitKText = (
    g: SVGGElement,
    pos: { readonly x: number; readonly y: number },
    sym: string,
    style: { readonly ink: string; readonly alpha: number },
  ): void => {
    const txt = shape('text', {
      class: 'lg-rm-unit-k-text',
      x: f1(pos.x),
      y: f1(pos.y),
      fill: style.ink,
      opacity: f1(style.alpha),
    });
    txt.textContent = sym;
    g.append(txt);
  };

  const appendUnitKMarkers = (
    g: SVGGElement,
    opts: RmSegBarOpts,
    safeW: number,
    totalCells: number,
  ): void => {
    const t = TONE[opts.tone];
    const alpha = opts.kAlpha ?? 0;
    const sym = opts.kSymbol ?? 'k';
    const cellW = safeW / totalCells;
    const midY = opts.y + opts.h / 2 + 0.5;
    if (totalCells <= 10 && cellW >= 18) {
      for (let c = 0; c < totalCells; c += 1) {
        appendUnitKText(g, { x: opts.x + (c + 0.5) * cellW, y: midY }, sym, { ink: t.ink, alpha });
      }
    } else if (cellW >= 8) {
      g.append(
        shape('rect', {
          x: f1(opts.x + 1.5),
          y: f1(opts.y + 1.5),
          width: f1(Math.max(4, cellW - 2)),
          height: f1(opts.h - 3),
          rx: 5,
          fill: `color-mix(in srgb, ${t.stroke} 24%, transparent)`,
          opacity: f1(alpha),
          'pointer-events': 'none',
        }),
      );
      appendUnitKText(g, { x: opts.x + cellW / 2, y: midY }, sym, { ink: t.ink, alpha });
    }
  };

  const drawSegmentedBar = (layer: SVGGElement, opts: RmSegBarOpts): SVGGElement => {
    const t = TONE[opts.tone];
    const g = shape('g', { opacity: f1(opts.opacity ?? 1) });
    const safeW = Math.max(8, opts.w);
    g.append(
      makeBarRect({ x: opts.x, y: opts.y, w: safeW, h: opts.h }, opts.tone),
      shape('rect', {
        x: f1(opts.x + 3),
        y: f1(opts.y + 2.5),
        width: f1(Math.max(2, safeW - 6)),
        height: f1(Math.max(3, opts.h * 0.22)),
        rx: 3,
        fill: 'color-mix(in srgb, var(--th-light) 55%, transparent)',
        'pointer-events': 'none',
      }),
    );
    const count = Math.max(1, Math.round(opts.baseParts));
    const bigStep = safeW / count;
    for (let i = 1; i < count; i += 1) {
      const lx = opts.x + i * bigStep;
      g.append(
        shape('line', {
          class: 'lg-rm-bar-cell-line',
          x1: f1(lx),
          y1: f1(opts.y + 2),
          x2: f1(lx),
          y2: f1(opts.y + opts.h - 2),
          stroke: t.stroke,
          opacity: '0.58',
        }),
      );
    }
    if (opts.subFactor > 1 && opts.subProgress > 0.01) appendSubDividers(g, opts, count, bigStep);
    if (opts.showUnitK === true && (opts.kAlpha ?? 0) > 0.02) {
      appendUnitKMarkers(g, opts, safeW, count * Math.max(1, opts.subFactor));
    }
    layer.append(g);
    if (opts.id !== '') opts.registerTarget(opts.id, g, null);
    return g;
  };

  const computePairGeom = (pairs: RmPairs, p: number): RmPairGeom => {
    const [a0, a1] = pairs.leftPair;
    const [b0, b1] = pairs.rightPair;
    const maxW = 416;
    const tSub = easeInOut(clamp01(p / 0.48));
    const tMerge = easeInOut(clamp01((p - 0.48) / 0.42));
    const maxFinal = Math.max(a0.parts * pairs.factorA, pairs.lcmVal, b1.parts * pairs.factorB);
    const unitFinal = Math.min(36, maxW / Math.max(1, maxFinal));
    const unitA0 = Math.min(68, (maxW * 0.68) / Math.max(a0.parts, a1.parts));
    const unitB0 = Math.min(68, (maxW * 0.68) / Math.max(b0.parts, b1.parts));
    const bigUnitA = lerp(unitA0, unitFinal * pairs.factorA, tSub);
    const bigUnitB = lerp(unitB0, unitFinal * pairs.factorB, tSub);
    return {
      x0: 108,
      barH: lerp(31, 38, tMerge),
      wA0: a0.parts * bigUnitA,
      wA1: a1.parts * bigUnitA,
      wB0: b0.parts * bigUnitB,
      wB1: b1.parts * bigUnitB,
      yA0: lerp(32, 49, tMerge),
      yA1: lerp(78, 126, tMerge),
      yB0: lerp(164, 126, tMerge),
      yB1: lerp(210, 203, tMerge),
      tSub,
      tMerge,
    };
  };

  const renderPairContainers = (ctx: RmRenderCtx, pairs: RmPairs, geom: RmPairGeom): void => {
    const boxAlpha = 1 - geom.tMerge;
    if (boxAlpha <= 0.03) return;
    for (const y of ['18', '150']) {
      ctx.mainLayer.append(
        shape('rect', {
          class: 'lg-rm-pair-box',
          x: '18',
          y,
          width: '604',
          height: '104',
          rx: '13',
          opacity: f1(boxAlpha),
        }),
      );
    }
    ctx.addChip({
      x: 56,
      y: 20,
      content: pairs.pairALabel,
      variant: 'meta',
      tone: 'blue',
    }).style.opacity = f1(boxAlpha);
    ctx.addChip({
      x: 56,
      y: 152,
      content: pairs.pairBLabel,
      variant: 'meta',
      tone: 'teal',
    }).style.opacity = f1(boxAlpha);
    if (geom.tSub <= 0.08) return;
    const multAlpha = f1(clamp01(geom.tSub * 1.4) * boxAlpha);
    ctx.addChip({
      x: 584,
      y: 20,
      content: `$\\times ${pairs.factorA}$`,
      tone: 'amber',
      variant: 'tag',
    }).style.opacity = multAlpha;
    ctx.addChip({
      x: 584,
      y: 152,
      content: `$\\times ${pairs.factorB}$`,
      tone: 'amber',
      variant: 'tag',
    }).style.opacity = multAlpha;
  };

  const renderBridgeGuides = (ctx: RmRenderCtx, geom: RmPairGeom): void => {
    const boxAlpha = 1 - geom.tMerge;
    if (boxAlpha <= 0.05) return;
    ctx.fgLayer.append(
      shape('line', {
        class: 'lg-rm-bridge-guide',
        x1: f1(geom.x0 + geom.wA1),
        y1: f1(geom.yA1 + geom.barH),
        x2: f1(geom.x0 + geom.wB0),
        y2: f1(geom.yB0),
        opacity: f1(0.85 * boxAlpha),
      }),
    );
    if (geom.tSub > 0.82 && geom.tMerge < 0.45) {
      const guideX = geom.x0 + Math.max(geom.wA1, geom.wB0);
      ctx.fgLayer.append(
        shape('line', {
          class: 'lg-rm-bridge-guide',
          x1: f1(guideX),
          y1: f1(geom.yA1 - 6),
          x2: f1(guideX),
          y2: f1(geom.yB0 + geom.barH + 6),
          opacity: f1((1 - geom.tMerge * 2) * 0.8),
        }),
      );
    }
  };

  interface RmPairChipRow {
    readonly id?: string;
    readonly y: number;
    readonly w: number;
    readonly bar: RmBarItem;
    readonly count: number;
    readonly label: unknown;
    readonly opacity?: string;
  }

  const addPairChipRow = (ctx: RmRenderCtx, geom: RmPairGeom, row: RmPairChipRow): void => {
    const cy = row.y + geom.barH / 2;
    const left = ctx.addChip({ id: row.id, x: 58, y: cy, content: row.label, tone: row.bar.tone });
    const right = ctx.addChip({
      x: limitRange(geom.x0 + row.w + 36, 150, 594),
      y: cy,
      content: `$${row.count}$ 份`,
      tone: row.bar.tone,
      variant: 'tag',
    });
    if (row.opacity === undefined) return;
    left.style.opacity = row.opacity;
    right.style.opacity = row.opacity;
  };

  const renderPairChips = (ctx: RmRenderCtx, pairs: RmPairs, geom: RmPairGeom): void => {
    const [a0, a1] = pairs.leftPair;
    const [b0, b1] = pairs.rightPair;
    const scaled = geom.tSub > 0.65;
    addPairChipRow(ctx, geom, {
      id: a0.id,
      y: geom.yA0,
      w: geom.wA0,
      bar: a0,
      count: scaled ? Math.round(a0.parts * pairs.factorA) : a0.parts,
      label: a0.label,
    });
    addPairChipRow(ctx, geom, {
      id: pairs.sharedId,
      y: geom.yA1,
      w: geom.wA1,
      bar: a1,
      count: scaled ? pairs.lcmVal : a1.parts,
      label: pairs.sharedLabel,
    });
    addPairChipRow(ctx, geom, {
      id: b1.id,
      y: geom.yB1,
      w: geom.wB1,
      bar: b1,
      count: scaled ? Math.round(b1.parts * pairs.factorB) : b1.parts,
      label: b1.label,
    });
    if (1 - geom.tMerge > 0.15) {
      addPairChipRow(ctx, geom, {
        y: geom.yB0,
        w: geom.wB0,
        bar: b0,
        count: scaled ? pairs.lcmVal : b0.parts,
        label: b0.label,
        opacity: f1(1 - geom.tMerge),
      });
    }
  };

  const renderPairsBridgeScene = (ctx: RmRenderCtx): void => {
    const pairs = ctx.state.pairs;
    if (pairs === null) return;
    const p = clamp01(ctx.state.bridgeProgress);
    if (ctx.state.bridgeStage === 'merged' && p >= 1) {
      renderUnifiedBarsScene(ctx, true);
      return;
    }
    const geom = computePairGeom(pairs, p);
    const [a0, a1] = pairs.leftPair;
    const [b0, b1] = pairs.rightPair;
    renderPairContainers(ctx, pairs, geom);
    renderBridgeGuides(ctx, geom);

    const drawBar = (
      id: string,
      bar: RmBarItem,
      layout: { y: number; w: number; f: number; op?: number },
    ): void => {
      drawSegmentedBar(ctx.mainLayer, {
        id,
        x: geom.x0,
        y: layout.y,
        w: layout.w,
        h: geom.barH,
        baseParts: bar.parts,
        subFactor: layout.f,
        subProgress: geom.tSub,
        tone: bar.tone,
        opacity: layout.op,
        registerTarget: ctx.registerTarget,
      });
    };
    drawBar(a0.id, a0, { y: geom.yA0, w: geom.wA0, f: pairs.factorA });
    drawBar(pairs.sharedId, a1, { y: geom.yA1, w: geom.wA1, f: pairs.factorA });
    if (1 - geom.tMerge > 0.04) {
      drawBar(b0.id === pairs.sharedId ? '' : b0.id, b0, {
        y: geom.yB0,
        w: geom.wB0,
        f: pairs.factorB,
        op: 1 - geom.tMerge * 0.96,
      });
    }
    drawBar(b1.id, b1, { y: geom.yB1, w: geom.wB1, f: pairs.factorB });
    renderPairChips(ctx, pairs, geom);
  };

  const renderSumBrace = (ctx: RmRenderCtx, topY: number, botY: number, kP: number): void => {
    const bx = 540;
    const midY = (topY + botY) / 2;
    ctx.fgLayer.append(
      shape('path', {
        class: 'lg-rm-brace-path',
        d: `M ${bx - 12} ${f1(topY)} Q ${bx - 4} ${f1(topY)} ${bx - 4} ${f1(topY + 12)} L ${bx - 4} ${f1(midY - 8)} Q ${bx - 4} ${f1(midY)} ${bx + 4} ${f1(midY)} Q ${bx - 4} ${f1(midY)} ${bx - 4} ${f1(midY + 8)} L ${bx - 4} ${f1(botY - 12)} Q ${bx - 4} ${f1(botY)} ${bx - 12} ${f1(botY)}`,
        stroke: 'var(--th-glass-right)',
        opacity: f1(clamp01((kP - 0.72) / 0.28)),
      }),
    );
    ctx.addChip({
      id: 'sum',
      x: 584,
      y: midY,
      content: ctx.state.kSumLabel,
      tone: 'good',
      variant: 'tag',
    });
  };

  const resolveBarRightLabel = (state: RmState, bar: RmBarItem, rowKP: number): unknown => {
    if (rowKP > 0.12) {
      const customK = state.kLabels[bar.id];
      if (customK !== undefined && customK !== '') return customK;
      return `$${fmt(bar.parts, 0)}${state.kSymbol}$`;
    }
    return bar.valueLabel !== '' ? bar.valueLabel : `$${fmt(bar.parts, 0)}$ 份`;
  };

  const appendMergePulse = (
    layer: SVGGElement,
    box: { x: number; y: number; w: number; h: number },
  ): void => {
    layer.append(
      shape('rect', {
        class: 'lg-rm-merge-pulse',
        x: f1(box.x - 4),
        y: f1(box.y - 4),
        width: f1(box.w + 8),
        height: f1(box.h + 8),
        rx: 10,
        ry: 10,
      }),
    );
  };

  const renderUnifiedBarRow = (
    ctx: RmRenderCtx,
    bar: RmBarItem,
    row: {
      idx: number;
      y: number;
      w: number;
      h: number;
      rowKP: number;
      hasSum: boolean;
      pulse: boolean;
    },
  ): void => {
    const { state } = ctx;
    const x0 = 108;
    drawSegmentedBar(ctx.mainLayer, {
      id: bar.id,
      x: x0,
      y: row.y,
      w: row.w,
      h: row.h,
      baseParts: bar.parts,
      subFactor: 1,
      subProgress: 0,
      tone: bar.tone,
      showUnitK: state.kTagged && state.kShowPerUnit,
      kSymbol: state.kSymbol,
      kAlpha: row.rowKP,
      registerTarget: ctx.registerTarget,
    });
    if (row.pulse) appendMergePulse(ctx.fgLayer, { x: x0, y: row.y, w: row.w, h: row.h });
    ctx.addChip({ id: bar.id, x: 58, y: row.y + row.h / 2, content: bar.label, tone: bar.tone });
    const kActive = row.rowKP > 0.12;
    const rChip = ctx.addChip({
      id: `${bar.id}-val`,
      x: limitRange(x0 + row.w + 34, 150, row.hasSum ? 504 : 576),
      y: row.y + row.h / 2,
      content: resolveBarRightLabel(state, bar, row.rowKP),
      tone: kActive ? 'amber' : bar.tone,
      variant: 'tag',
      pop: kActive && row.rowKP < 0.85,
    });
    if (kActive)
      rChip.style.transform = `translate(-50%, -50%) scale(${(0.85 + 0.15 * row.rowKP).toFixed(3)})`;
  };

  const unifiedRowYs = (count: number): readonly number[] =>
    count === 1 ? [123] : count === 2 ? [86, 174] : [49, 126, 203];

  const renderUnifiedFooter = (
    ctx: RmRenderCtx,
    fromBridge: boolean,
    meta: { hasSum: boolean; kP: number; topY: number; botY: number },
  ): void => {
    const { state } = ctx;
    if (meta.hasSum && meta.kP > 0.72) renderSumBrace(ctx, meta.topY, meta.botY, meta.kP);
    if (!fromBridge || state.bars.length !== 3 || state.kTagged) return;
    const [b0, b1, b2] = state.bars;
    ctx.addChip({
      id: 'ratio-summary',
      x: 320,
      y: 268,
      content: `$${fmt(b0.parts, 0)} : ${fmt(b1.parts, 0)} : ${fmt(b2.parts, 0)}$`,
      tone: 'good',
    });
  };

  const renderUnifiedBarsScene = (ctx: RmRenderCtx, fromBridge = false): void => {
    const { state } = ctx;
    const count = state.bars.length;
    if (count === 0) return;
    const hasSum = state.kSumLabel !== '' && state.kTagged;
    const maxParts = Math.max(...state.bars.map((b) => b.parts), 1);
    const unitW = Math.min(46, (hasSum ? 336 : 410) / maxParts);
    const barH = count <= 2 ? 44 : 38;
    const ys = unifiedRowYs(count);
    const kP = state.kTagged ? clamp01(state.kProgress) : 0;

    state.bars.forEach((bar, idx) => {
      const rowDelay = idx * 0.22;
      const rowKP = kP > 0 ? easeOut(clamp01((kP - rowDelay) / Math.max(0.25, 1 - rowDelay))) : 0;
      renderUnifiedBarRow(ctx, bar, {
        idx,
        y: ys.at(idx) ?? 49 + idx * 74,
        w: bar.parts * unitW,
        h: barH,
        rowKP,
        hasSum,
        pulse: fromBridge && state.bridgeJustMerged && idx === 1,
      });
    });
    renderUnifiedFooter(ctx, fromBridge, {
      hasSum,
      kP,
      topY: ys[0],
      botY: (ys.at(count - 1) ?? 203) + barH,
    });
  };

  const renderPercentTargetGrow = (
    ctx: RmRenderCtx,
    targetG: SVGGElement,
    spec: RmPercentSpec,
  ): void => {
    const refX = spec.x0 + spec.w100;
    targetG.append(makeBarRect({ x: spec.x0, y: spec.y, w: spec.w100, h: spec.h }, spec.tone));
    const extW = Math.max(0, spec.wCur - spec.w100);
    if (extW <= 2) return;
    targetG.append(makeBarRect({ x: refX, y: spec.y, w: extW, h: spec.h }, 'good', 6));
    const braceD = hBracePath(refX + 2, refX + extW - 2, spec.y - 5, -1);
    if (braceD !== '') {
      ctx.fgLayer.append(
        shape('path', { class: 'lg-rm-brace-path', d: braceD, stroke: TONE.good.stroke }),
      );
    }
    ctx.addChip({
      id: 'delta-chip',
      x: limitRange(refX + extW / 2, 160, 580),
      y: spec.y - 25,
      content: `$+${fmt(spec.delta, 0)}\\%$`,
      tone: 'good',
      variant: 'tag',
    });
  };

  const renderPercentTargetShrink = (
    ctx: RmRenderCtx,
    targetG: SVGGElement,
    spec: RmPercentSpec,
  ): void => {
    const refX = spec.x0 + spec.w100;
    const cutW = Math.max(2, spec.w100 - spec.wCur);
    targetG.append(
      makeBarRect({ x: spec.x0, y: spec.y, w: spec.wCur, h: spec.h }, spec.tone),
      shape('rect', {
        class: 'lg-rm-bar-ghost',
        x: f1(spec.x0 + spec.wCur),
        y: f1(spec.y + 1),
        width: f1(cutW),
        height: f1(spec.h - 2),
        rx: 6,
        ry: 6,
      }),
    );
    for (let hx = spec.x0 + spec.wCur + 8; hx < refX - 2; hx += 12) {
      targetG.append(
        shape('line', {
          x1: f1(hx),
          y1: f1(spec.y + 4),
          x2: f1(Math.max(spec.x0 + spec.wCur + 2, hx - 10)),
          y2: f1(spec.y + spec.h - 4),
          stroke: 'color-mix(in srgb, var(--th-wrong) 36%, transparent)',
          'stroke-width': '1.2',
        }),
      );
    }
    const braceD = hBracePath(spec.x0 + spec.wCur + 2, refX - 2, spec.y - 5, -1);
    if (braceD !== '') {
      ctx.fgLayer.append(
        shape('path', { class: 'lg-rm-brace-path', d: braceD, stroke: TONE.wrong.stroke }),
      );
    }
    ctx.addChip({
      id: 'delta-chip',
      x: limitRange(spec.x0 + spec.wCur + cutW / 2, 160, 580),
      y: spec.y - 25,
      content: `$-${fmt(Math.abs(spec.delta), 0)}\\%$`,
      tone: 'wrong',
      variant: 'tag',
    });
  };

  const renderPercentBaseline = (
    ctx: RmRenderCtx,
    baseBar: RmBarItem,
    geom: { x0: number; w100: number; refX: number; showK: boolean },
  ): void => {
    const { state } = ctx;
    ctx.fgLayer.append(
      shape('line', {
        class: 'lg-rm-ref-line',
        x1: f1(geom.refX),
        y1: '40',
        x2: f1(geom.refX),
        y2: '248',
      }),
    );
    ctx.addChip({
      id: 'unit-ref',
      x: limitRange(geom.refX, 180, 520),
      y: 28,
      content: state.unitLabel !== '' ? state.unitLabel : '$100\\%$',
      tone: 'blue',
      variant: 'tag',
    });
    drawSegmentedBar(ctx.mainLayer, {
      id: baseBar.id,
      x: geom.x0,
      y: 80,
      w: geom.w100,
      h: 44,
      baseParts: 10,
      subFactor: 1,
      subProgress: 0,
      tone: baseBar.tone,
      registerTarget: ctx.registerTarget,
    });
    ctx.addChip({ id: baseBar.id, x: 64, y: 102, content: baseBar.label, tone: baseBar.tone });
    ctx.addChip({
      id: `${baseBar.id}-pct`,
      x: limitRange(geom.refX + 38, 170, 594),
      y: 102,
      content: geom.showK ? `$${state.kSymbol}$` : '$100\\%$',
      tone: geom.showK ? 'amber' : baseBar.tone,
      variant: 'tag',
    });
  };

  const renderPercentScaleScene = (ctx: RmRenderCtx): void => {
    const { state } = ctx;
    const baseBar =
      state.bars.at(0) ??
      parseBarItem({ id: 'base', label: '原价', parts: 100, tone: 'blue', role: 'base' }, 0);
    const targetBar =
      state.bars.at(1) ??
      parseBarItem({ id: 'target', label: '现价', parts: 100, tone: 'teal', role: 'target' }, 1);
    const x0 = 122;
    const curPct = lerp(
      state.scaleFromPercent,
      state.scaleToPercent,
      easeInOut(clamp01(state.scaleProgress)),
    );
    const maxPct = Math.max(125, curPct + 5, state.scaleToPercent + 5, state.scaleFromPercent + 5);
    const w100 = Math.min(280, (408 / maxPct) * 100);
    const wCur = Math.max(12, (curPct / 100) * w100);
    const refX = x0 + w100;
    const showK = state.kTagged && state.kProgress > 0.12;

    renderPercentBaseline(ctx, baseBar, { x0, w100, refX, showK });

    const delta = curPct - 100;
    const targetG = shape('g');
    const spec: RmPercentSpec = { x0, y: 186, h: 44, w100, wCur, tone: targetBar.tone, delta };
    if (delta >= -0.4) renderPercentTargetGrow(ctx, targetG, spec);
    else renderPercentTargetShrink(ctx, targetG, spec);
    ctx.mainLayer.append(targetG);
    ctx.registerTarget(targetBar.id, targetG, null);

    ctx.addChip({
      id: targetBar.id,
      x: 64,
      y: 208,
      content: targetBar.label,
      tone: targetBar.tone,
    });
    const pctTone: RmTone = showK
      ? 'amber'
      : delta > 0.4
        ? 'good'
        : delta < -0.4
          ? 'wrong'
          : targetBar.tone;
    ctx.addChip({
      id: `${targetBar.id}-pct`,
      x: limitRange(Math.max(x0 + wCur, refX) + 40, 170, 594),
      y: 208,
      content: showK ? `$${fmt(curPct / 100, 2)}${state.kSymbol}$` : `$${fmt(curPct, 0)}\\%$`,
      tone: pctTone,
      variant: 'tag',
    });
  };

  const renderInverseArrows = (
    ctx: RmRenderCtx,
    geom: { x0: number; yV: number; yT: number; wV0: number; wV: number; wT0: number; wT: number },
    curFactor: number,
  ): void => {
    const growing = curFactor > 1;
    const drawArrow = (y: number, x1: number, x2: number, tone: 'good' | 'wrong'): void => {
      ctx.fgLayer.append(
        shape('line', {
          x1: f1(x1),
          y1: f1(y),
          x2: f1(x2),
          y2: f1(y),
          stroke: TONE[tone].stroke,
          'stroke-width': '2.2',
          'marker-end': `url(#${ctx.arrowId(tone)})`,
        }),
      );
    };
    drawArrow(geom.yV - 10, geom.x0 + geom.wV0, geom.x0 + geom.wV, 'good');
    drawArrow(geom.yT - 10, geom.x0 + geom.wT0, geom.x0 + geom.wT, 'wrong');
    const invF = fmt(1 / curFactor, 2);
    const dirF = fmt(curFactor, 2);
    ctx.addChip({
      x: limitRange(geom.x0 + (geom.wV0 + geom.wV) / 2, 168, 540),
      y: geom.yV - 24,
      content: growing ? `$\\times ${dirF}$` : `$\\div ${invF}$`,
      tone: 'good',
      variant: 'tag',
    });
    ctx.addChip({
      x: limitRange(geom.x0 + (geom.wT0 + geom.wT) / 2, 168, 540),
      y: geom.yT - 24,
      content: growing ? `$\\div ${dirF}$` : `$\\times ${invF}$`,
      tone: 'wrong',
      variant: 'tag',
    });
  };

  const renderInverseGhostPair = (
    layer: SVGGElement,
    x0: number,
    rows: ReadonlyArray<{ y: number; w: number; stroke: string }>,
  ): void => {
    for (const r of rows) {
      layer.append(
        shape('rect', {
          x: f1(x0),
          y: f1(r.y),
          width: f1(r.w),
          height: '44.0',
          rx: 7,
          fill: 'none',
          stroke: r.stroke,
          'stroke-width': '1.6',
          'stroke-dasharray': '5 3.5',
        }),
      );
    }
  };

  const renderInverseRow = (
    ctx: RmRenderCtx,
    bar: RmBarItem,
    row: { x0: number; y: number; w: number; w0: number; val: number },
  ): void => {
    drawSegmentedBar(ctx.mainLayer, {
      id: bar.id,
      x: row.x0,
      y: row.y,
      w: row.w,
      h: 44,
      baseParts: Math.max(1, Math.round(row.val)),
      subFactor: 1,
      subProgress: 0,
      tone: bar.tone,
      registerTarget: ctx.registerTarget,
    });
    ctx.addChip({ id: bar.id, x: 64, y: row.y + 22, content: bar.label, tone: bar.tone });
    ctx.addChip({
      x: limitRange(row.x0 + Math.max(row.w, row.w0) + 38, 175, 594),
      y: row.y + 22,
      content: `$${fmt(row.val, 1)}$`,
      tone: bar.tone,
      variant: 'tag',
    });
  };

  const renderInverseScaleScene = (ctx: RmRenderCtx): void => {
    const { state } = ctx;
    const barD =
      state.bars.at(0) ??
      parseBarItem({ id: 'speed', label: '速度 $v$', parts: 4, tone: 'blue', role: 'direct' }, 0);
    const barI =
      state.bars.at(1) ??
      parseBarItem({ id: 'time', label: '时间 $t$', parts: 5, tone: 'amber', role: 'inverse' }, 1);
    const x0 = 122;
    const curFactor = lerp(
      state.inverseFromFactor,
      state.inverseFactor,
      easeInOut(clamp01(state.scaleProgress)),
    );
    const curV = barD.baseParts * curFactor;
    const curT = barI.baseParts / curFactor;
    const maxVal = Math.max(
      barD.baseParts * Math.max(1, state.inverseFactor),
      barI.baseParts * Math.max(1, 1 / state.inverseFactor),
      curV,
      curT,
      1,
    );
    const unitW = Math.min(54, 394 / maxVal);
    const wV0 = barD.baseParts * unitW;
    const wV = curV * unitW;
    const wT0 = barI.baseParts * unitW;
    const wT = curT * unitW;

    ctx.addChip({
      id: 'product-pill',
      x: 320,
      y: 28,
      content:
        state.inverseProductLabel !== ''
          ? state.inverseProductLabel
          : `$${fmt(curV, 1)} \\times ${fmt(curT, 1)} = ${fmt(barD.baseParts * barI.baseParts, 0)}$`,
      tone: 'good',
    });
    if (Math.abs(curFactor - 1) > 0.01) {
      renderInverseGhostPair(ctx.mainLayer, x0, [
        { y: 78, w: wV0, stroke: 'color-mix(in srgb, var(--th-accent) 44%, transparent)' },
        { y: 184, w: wT0, stroke: 'color-mix(in srgb, var(--th-alert) 55%, transparent)' },
      ]);
    }
    renderInverseRow(ctx, barD, { x0, y: 78, w: wV, w0: wV0, val: curV });
    renderInverseRow(ctx, barI, { x0, y: 184, w: wT, w0: wT0, val: curT });
    if (Math.abs(curFactor - 1) > 0.02)
      renderInverseArrows(ctx, { x0, yV: 78, yT: 184, wV0, wV, wT0, wT }, curFactor);
  };

  /* ==================== Beaker Rendering Helpers ==================== */

  const beakerPctText = (
    solute: number,
    total: number,
    hidePercent: boolean,
    showFraction: boolean,
  ): string => {
    if (hidePercent) return '浓度 $?$';
    if (total <= 0) return '$0\\%$';
    const pct = (solute / total) * 100;
    if (showFraction) return `$\\frac{${fmt(solute, 0)}}{${fmt(total, 0)}} = ${fmt(pct, 1)}\\%$`;
    return `$${fmt(pct, pct % 1 === 0 ? 0 : 1)}\\%$`;
  };

  const appendSoluteBand = (
    liqGroup: SVGGElement,
    box: { innerL: number; innerR: number; innerBottom: number },
    soluteH: number,
  ): void => {
    const innerW = box.innerR - box.innerL;
    const soluteTopY = box.innerBottom - soluteH;
    liqGroup.append(
      shape('rect', {
        class: 'lg-rm-liquid-solute',
        x: f1(box.innerL),
        y: f1(soluteTopY),
        width: f1(innerW),
        height: f1(soluteH + 2),
      }),
    );
    const grains = Math.min(7, Math.max(3, Math.round(innerW / 20)));
    for (let i = 0; i < grains; i += 1) {
      const gx = box.innerL + ((i + 0.5) / grains) * innerW;
      const gy = box.innerBottom - Math.min(soluteH * 0.45, 7) - (i % 2) * 2.2;
      liqGroup.append(
        shape('polygon', {
          class: 'lg-rm-crystal',
          points: `${f1(gx)},${f1(gy - 3)} ${f1(gx + 3)},${f1(gy)} ${f1(gx)},${f1(gy + 3)} ${f1(gx - 3)},${f1(gy)}`,
          opacity: '0.62',
        }),
      );
    }
    liqGroup.append(
      shape('line', {
        class: 'lg-rm-liquid-solute-sep',
        x1: f1(box.innerL + 2),
        y1: f1(soluteTopY),
        x2: f1(box.innerR - 2),
        y2: f1(soluteTopY),
      }),
    );
  };

  const appendBeakerLiquid = (
    liqGroup: SVGGElement,
    spec: RmBeakerDrawSpec,
    box: { innerL: number; innerR: number; innerBottom: number; innerH: number; cap: number },
  ): number => {
    const { beaker } = spec;
    const totalH =
      beaker.total > 0 ? Math.max(10, clamp01(beaker.total / box.cap) * box.innerH) : 0;
    const surfaceY = box.innerBottom - totalH;
    if (totalH <= 0.5) return surfaceY;

    const innerW = box.innerR - box.innerL;
    const waveAmp = spec.waveAmp ?? 0;
    const wavePhase = spec.wavePhase ?? 0;
    const pts: string[] = [];
    for (let i = 0; i <= 10; i += 1) {
      const px = box.innerL + (i / 10) * innerW;
      const py =
        surfaceY + (waveAmp > 0.05 ? Math.sin(wavePhase + (px - box.innerL) * 0.09) * waveAmp : 0);
      pts.push(`${i === 0 ? 'M' : 'L'} ${f1(px)} ${f1(py)}`);
    }
    liqGroup.append(
      shape('path', {
        class: 'lg-rm-liquid-solvent',
        d: `${pts.join(' ')} L ${f1(box.innerR)} ${f1(box.innerBottom)} L ${f1(box.innerL)} ${f1(box.innerBottom)} Z`,
      }),
    );
    const soluteH =
      beaker.solute > 0
        ? Math.min(totalH - 2, Math.max(8, (beaker.solute / box.cap) * box.innerH))
        : 0;
    if (soluteH > 0.5) appendSoluteBand(liqGroup, box, soluteH);
    liqGroup.append(shape('path', { class: 'lg-rm-meniscus', d: pts.join(' ') }));
    return surfaceY;
  };

  const appendBeakerTicks = (
    g: SVGGElement,
    box: { innerR: number; innerBottom: number; innerH: number; cap: number; width: number },
  ): void => {
    for (let tIdx = 1; tIdx <= 4; tIdx += 1) {
      const frac = tIdx / 4;
      const ty = box.innerBottom - frac * box.innerH;
      const tickLen = tIdx % 2 === 0 ? 11 : 6;
      g.append(
        shape('line', {
          class: 'lg-rm-tick-line',
          x1: f1(box.innerR - tickLen),
          y1: f1(ty),
          x2: f1(box.innerR - 1),
          y2: f1(ty),
        }),
      );
      if (tIdx % 2 === 0 && box.width >= 100) {
        const tl = shape('text', {
          class: 'lg-rm-tick-label',
          x: f1(box.innerR - tickLen - 3),
          y: f1(ty + 3),
          'text-anchor': 'end',
        });
        tl.textContent = fmt(box.cap * frac, 0);
        g.append(tl);
      }
    }
  };

  const addBeakerChips = (ctx: RmRenderCtx, spec: RmBeakerDrawSpec): void => {
    const { beaker, cx, topY, bottomY } = spec;
    const { hidePercent, showFraction, soluteName, unit } = ctx.state;
    if (beaker.total > 0 || spec.dimmedEmpty !== true) {
      ctx.addChip({
        id: `${beaker.id}-pct`,
        x: cx,
        y: Math.max(22, topY - 18),
        content: beakerPctText(beaker.solute, beaker.total, hidePercent, showFraction),
        tone: hidePercent ? 'amber' : beaker.tone,
        variant: hidePercent ? 'mystery' : 'tag',
      });
    }
    const sName = beaker.soluteName || soluteName;
    const u = beaker.unit || unit;
    ctx.addChip({
      id: beaker.id,
      x: cx,
      y: bottomY + 18,
      content: beaker.label,
      tone: beaker.tone,
    });
    ctx.addChip({
      x: cx,
      y: bottomY + 40,
      content: `${sName} $${fmt(beaker.solute, 0)}${u} / $${fmt(beaker.total, 0)}${u}`,
      variant: 'meta',
    });
  };

  const buildBeakerClipDefs = (
    clipId: string,
    box: { innerL: number; innerR: number; topY: number; innerBottom: number },
  ): SVGDefsElement => {
    const defs = shape('defs');
    const cp = shape('clipPath', { id: clipId });
    cp.append(
      shape('path', {
        d: `M ${f1(box.innerL)} ${f1(box.topY + 6)} L ${f1(box.innerL)} ${f1(box.innerBottom - 10)} Q ${f1(box.innerL)} ${f1(box.innerBottom)} ${f1(box.innerL + 10)} ${f1(box.innerBottom)} L ${f1(box.innerR - 10)} ${f1(box.innerBottom)} Q ${f1(box.innerR)} ${f1(box.innerBottom)} ${f1(box.innerR)} ${f1(box.innerBottom - 10)} L ${f1(box.innerR)} ${f1(box.topY + 6)} Z`,
      }),
    );
    defs.append(cp);
    return defs;
  };

  const drawSingleBeakerSvg = (ctx: RmRenderCtx, spec: RmBeakerDrawSpec): RmBeakerGeom => {
    const { beaker, cx, topY, bottomY, width } = spec;
    const xL = cx - width / 2;
    const xR = cx + width / 2;
    const innerL = xL + 5;
    const innerR = xR - 5;
    const innerBottom = bottomY - 4;
    const innerH = bottomY - topY - 14;
    const cap = Math.max(beaker.capacity, beaker.total, 1);
    const tiltDeg = spec.tiltDeg ?? 0;

    const gAttrs: Record<string, string> = { opacity: spec.dimmedEmpty === true ? '0.52' : '1' };
    if (Math.abs(tiltDeg) > 0.05)
      gAttrs['transform'] = `rotate(${f1(tiltDeg)} ${f1(xR + 4)} ${f1(topY + 4)})`;
    const g = shape('g', gAttrs);
    const clipId = `lg-rm-${ctx.uid}-clip-${beaker.id}`;
    g.append(buildBeakerClipDefs(clipId, { innerL, innerR, topY, innerBottom }));

    const glassPath = `M ${f1(xL - 5)} ${f1(topY)} L ${f1(xL)} ${f1(topY + 7)} L ${f1(xL)} ${f1(bottomY - 12)} Q ${f1(xL)} ${f1(bottomY)} ${f1(xL + 12)} ${f1(bottomY)} L ${f1(xR - 12)} ${f1(bottomY)} Q ${f1(xR)} ${f1(bottomY)} ${f1(xR)} ${f1(bottomY - 12)} L ${f1(xR)} ${f1(topY + 7)} L ${f1(xR + 7)} ${f1(topY - 2)}`;
    g.append(shape('path', { class: 'lg-rm-beaker-glass', d: glassPath }));
    const liqGroup = shape('g', { 'clip-path': `url(#${clipId})` });
    const surfaceY = appendBeakerLiquid(liqGroup, spec, {
      innerL,
      innerR,
      innerBottom,
      innerH,
      cap,
    });
    g.append(liqGroup);
    appendBeakerTicks(g, { innerR, innerBottom, innerH, cap, width });
    g.append(
      shape('rect', {
        class: 'lg-rm-beaker-sheen',
        x: f1(xL + 7),
        y: f1(topY + 14),
        width: '5',
        height: f1(Math.max(16, bottomY - topY - 32)),
        rx: '2.5',
      }),
      shape('path', { class: 'lg-rm-beaker-rim', d: glassPath }),
    );
    ctx.mainLayer.append(g);
    ctx.registerTarget(beaker.id, g, null);
    addBeakerChips(ctx, spec);
    return { cx, topY, bottomY, xL, xR, surfaceY, innerBottom, innerH };
  };

  const appendGaugeBar = (
    layer: SVGGElement,
    cls: string,
    rect: { x: number; y: number; w: number; h: number; rx: number },
  ): void => {
    layer.append(
      shape('rect', {
        class: cls,
        x: f1(rect.x),
        y: f1(rect.y),
        width: f1(rect.w),
        height: f1(rect.h),
        rx: String(rect.rx),
      }),
    );
  };

  const renderTelemetryColumn = (
    ctx: RmRenderCtx,
    beaker: RmBeakerItem,
    geom: RmBeakerGeom,
    panel: { x: number; y: number },
  ): void => {
    const gx = panel.x + 20;
    const gy = geom.topY + 6;
    const gh = geom.bottomY - geom.topY - 10;
    const cap = Math.max(beaker.capacity, beaker.total, 1);
    const totH = clamp01(beaker.total / cap) * gh;
    const solH = beaker.solute > 0 ? Math.min(totH, Math.max(7, (beaker.solute / cap) * gh)) : 0;

    appendGaugeBar(ctx.mainLayer, 'lg-rm-gauge-panel', {
      x: panel.x,
      y: panel.y,
      w: 224,
      h: 204,
      rx: 14,
    });
    appendGaugeBar(ctx.mainLayer, 'lg-rm-gauge-track', { x: gx, y: gy, w: 16, h: gh, rx: 8 });
    if (totH > 0.5)
      appendGaugeBar(ctx.mainLayer, 'lg-rm-liquid-solvent', {
        x: gx + 1,
        y: gy + gh - totH,
        w: 14,
        h: totH,
        rx: 7,
      });
    if (solH > 0.5)
      appendGaugeBar(ctx.mainLayer, 'lg-rm-liquid-solute', {
        x: gx + 1,
        y: gy + gh - solH,
        w: 14,
        h: solH,
        rx: 6,
      });
    if (beaker.total <= 0) return;
    ctx.fgLayer.append(
      shape('line', {
        x1: f1(geom.xR + 6),
        y1: f1(geom.surfaceY),
        x2: f1(gx - 4),
        y2: f1(gy + gh - totH),
        stroke: 'color-mix(in srgb, var(--th-accent) 55%, transparent)',
        'stroke-width': '1.4',
        'stroke-dasharray': '4 3',
      }),
    );
  };

  const renderSingleBeakerTelemetry = (
    ctx: RmRenderCtx,
    beaker: RmBeakerItem,
    geom: RmBeakerGeom,
  ): void => {
    const { state } = ctx;
    const panelX = 392;
    const panelY = 42;
    renderTelemetryColumn(ctx, beaker, geom, { x: panelX, y: panelY });

    const sName = beaker.soluteName || state.soluteName;
    const wName = beaker.solventName || state.solventName;
    const solName = beaker.solutionName || state.solutionName;
    const u = beaker.unit || state.unit;
    const infoX = panelX + 128;
    ctx.addChip({
      id: 'gauge-solute',
      x: infoX,
      y: panelY + 34,
      content: `${sName}：$${fmt(beaker.solute, 0)}\\text{ ${u}}$`,
      tone: 'amber',
      variant: 'tag',
    });
    ctx.addChip({
      id: 'gauge-solvent',
      x: infoX,
      y: panelY + 78,
      content: `${wName}：$${fmt(Math.max(0, beaker.total - beaker.solute), 0)}\\text{ ${u}}$`,
      tone: 'blue',
      variant: 'tag',
    });
    ctx.addChip({
      id: 'gauge-total',
      x: infoX,
      y: panelY + 122,
      content: `${solName}：$${fmt(beaker.total, 0)}\\text{ ${u}}$`,
      tone: 'ink',
      variant: 'tag',
    });
    ctx.addChip({
      id: 'gauge-conc',
      x: infoX,
      y: panelY + 170,
      content: state.hidePercent
        ? '浓度：$?$'
        : `浓度：${beakerPctText(beaker.solute, beaker.total, false, state.showFraction)}`,
      tone: state.hidePercent ? 'amber' : 'good',
      variant: state.hidePercent ? 'mystery' : 'tag',
    });
  };

  const renderMixPourStream = (
    ctx: RmRenderCtx,
    fromGeom: RmBeakerGeom,
    toGeom: RmBeakerGeom,
    phaseP: number,
  ): void => {
    if (phaseP <= 0.08 || phaseP >= 0.92) return;
    const sx = fromGeom.xR + 6;
    const sy = fromGeom.topY + 4;
    const ex = toGeom.cx - 8;
    const ey = toGeom.surfaceY + 2;
    const ctrlX = (sx + ex) / 2 + 16;
    const ctrlY = Math.min(sy, toGeom.topY) - 24;
    ctx.fgLayer.append(
      shape('path', {
        class: 'lg-rm-pour-stream lg-rm-pour-stream-mix',
        d: `M ${f1(sx)} ${f1(sy)} Q ${f1(ctrlX)} ${f1(ctrlY)} ${f1(ex)} ${f1(ey)}`,
        'stroke-width': '6',
        opacity: '0.82',
      }),
    );
    for (let i = 0; i < 3; i += 1) {
      const dt = (phaseP * 3 + i * 0.33) % 1;
      ctx.fgLayer.append(
        shape('circle', {
          cx: f1(quad(sx, ctrlX, ex, dt)),
          cy: f1(quad(sy, ctrlY, ey, dt)),
          r: '3.2',
          fill: 'var(--th-alert)',
          opacity: '0.85',
        }),
      );
    }
  };

  const renderSoluteDrops = (
    ctx: RmRenderCtx,
    g: RmBeakerGeom,
    amount: number,
    p: number,
  ): void => {
    if (p >= 0.94) return;
    for (let i = 0; i < 7; i += 1) {
      const localP = (p * 2.2 + i * 0.16) % 1;
      const dx = Math.sin(i * 2.3) * 18;
      const cy = lerp(g.topY - 26, g.innerBottom - 12, localP * localP);
      ctx.fgLayer.append(
        shape('polygon', {
          class: 'lg-rm-crystal',
          points: `${f1(g.cx + dx)},${f1(cy - 4)} ${f1(g.cx + dx + 3.8)},${f1(cy)} ${f1(g.cx + dx)},${f1(cy + 4)} ${f1(g.cx + dx - 3.8)},${f1(cy)}`,
          opacity: f1(clamp01(localP < 0.85 ? 0.92 : (1 - localP) * 6)),
        }),
      );
    }
    ctx.addChip({
      x: g.cx + 58,
      y: Math.max(24, g.topY - 12),
      content: `$+${fmt(amount, 0)}${ctx.state.unit}$ ${ctx.state.soluteName}`,
      tone: 'amber',
      variant: 'tag',
    });
  };

  const renderSolventStream = (
    ctx: RmRenderCtx,
    g: RmBeakerGeom,
    amount: number,
    p: number,
  ): void => {
    if (p >= 0.95) return;
    const topY = g.topY - 28;
    ctx.fgLayer.append(
      shape('path', {
        class: 'lg-rm-pour-stream lg-rm-pour-stream-water',
        d: `M ${f1(g.cx + 26)} ${f1(topY)} Q ${f1(g.cx + 2)} ${f1(topY + 12)} ${f1(g.cx)} ${f1(lerp(topY, g.surfaceY + 4, clamp01(p * 6)))}`,
        'stroke-width': f1(lerp(7.5, 4.5, p)),
        opacity: f1(p > 0.85 ? (0.95 - p) * 10 : 0.85),
      }),
    );
    ctx.addChip({
      x: g.cx + 66,
      y: Math.max(24, g.topY - 12),
      content: `$+${fmt(amount, 0)}${ctx.state.unit}$ ${ctx.state.solventName}`,
      tone: 'blue',
      variant: 'tag',
    });
  };

  const renderPourEffects = (ctx: RmRenderCtx, geoms: ReadonlyMap<string, RmBeakerGeom>): void => {
    const anim = ctx.state.pourAnim;
    if (anim === null) return;
    const p = clamp01(anim.progress);
    if (anim.action === 'mix') {
      const toGeom = geoms.get(anim.toId);
      const fromGeom = geoms.get(p < 0.5 ? anim.fromIds[0] : anim.fromIds[1]);
      if (toGeom !== undefined && fromGeom !== undefined) {
        renderMixPourStream(ctx, fromGeom, toGeom, p < 0.5 ? p / 0.5 : (p - 0.5) / 0.44);
      }
      return;
    }
    const g = geoms.get(anim.beakerId);
    if (g === undefined) return;
    if (anim.action === 'addSolute') renderSoluteDrops(ctx, g, anim.amount, p);
    else renderSolventStream(ctx, g, anim.amount, p);
  };

  const mixBeakerMotion = (
    id: string,
    anim: RmPourAnim | null,
  ): { tiltDeg: number; waveAmp: number; wavePhase: number } => {
    if (anim?.action !== 'mix') return { tiltDeg: 0, waveAmp: 0, wavePhase: 0 };
    const p = anim.progress;
    if (id === anim.fromIds[0] && p < 0.52) {
      return { tiltDeg: Math.sin(clamp01(p / 0.5) * Math.PI) * 18, waveAmp: 0, wavePhase: 0 };
    }
    if (id === anim.fromIds[1] && p >= 0.48 && p < 0.96) {
      return {
        tiltDeg: Math.sin(clamp01((p - 0.5) / 0.44) * Math.PI) * 18,
        waveAmp: 0,
        wavePhase: 0,
      };
    }
    if (id === anim.toId) {
      return { tiltDeg: 0, waveAmp: p < 0.94 ? 2.8 : 0, wavePhase: p * 32 };
    }
    return { tiltDeg: 0, waveAmp: 0, wavePhase: 0 };
  };

  const renderThreeBeakers = (ctx: RmRenderCtx, geoms: Map<string, RmBeakerGeom>): void => {
    const specs = [
      { cx: 108, width: 102, topY: 80, bottomY: 226 },
      { cx: 266, width: 102, topY: 80, bottomY: 226 },
      { cx: 486, width: 148, topY: 54, bottomY: 226 },
    ];
    const plusEl = shape('text', { class: 'lg-rm-op-symbol', x: '187', y: '154' });
    plusEl.textContent = '+';
    const arrowEl = shape('text', { class: 'lg-rm-op-symbol', x: '362', y: '154' });
    arrowEl.textContent = '→';
    ctx.mainLayer.append(plusEl, arrowEl);

    const anim = ctx.state.pourAnim;
    ctx.state.beakers.slice(0, 3).forEach((b, idx) => {
      const motion = mixBeakerMotion(b.id, anim);
      geoms.set(
        b.id,
        drawSingleBeakerSvg(ctx, {
          beaker: b,
          ...specs[idx],
          ...motion,
          dimmedEmpty: b.drained && b.total <= 0.01,
        }),
      );
    });
  };

  const renderTwoBeakers = (ctx: RmRenderCtx, geoms: Map<string, RmBeakerGeom>): void => {
    const xs = [184, 456];
    const anim = ctx.state.pourAnim;
    ctx.state.beakers.forEach((b, idx) => {
      const active = anim !== null && anim.action !== 'mix' && anim.beakerId === b.id;
      geoms.set(
        b.id,
        drawSingleBeakerSvg(ctx, {
          beaker: b,
          cx: xs[idx],
          topY: 62,
          bottomY: 226,
          width: 146,
          waveAmp: active ? 2.4 : 0,
          wavePhase: anim !== null ? anim.progress * 24 : 0,
        }),
      );
    });
    if (ctx.state.compareLabel !== '') {
      ctx.addChip({
        id: 'compare',
        x: 320,
        y: 144,
        content: ctx.state.compareLabel,
        tone: 'amber',
      });
    }
  };

  const renderBeakerScene = (ctx: RmRenderCtx): void => {
    const { beakers, pourAnim } = ctx.state;
    if (beakers.length === 0) return;
    ctx.mainLayer.append(
      shape('line', { class: 'lg-rm-bench-line', x1: '30', y1: '228', x2: '610', y2: '228' }),
    );
    const geoms = new Map<string, RmBeakerGeom>();
    if (beakers.length === 1) {
      const b = beakers[0];
      const active = pourAnim !== null && pourAnim.action !== 'mix' && pourAnim.beakerId === b.id;
      const geom = drawSingleBeakerSvg(ctx, {
        beaker: b,
        cx: 222,
        topY: 56,
        bottomY: 226,
        width: 158,
        waveAmp: active ? 2.6 : 0,
        wavePhase: pourAnim !== null ? pourAnim.progress * 26 : 0,
      });
      geoms.set(b.id, geom);
      renderSingleBeakerTelemetry(ctx, b, geom);
    } else if (beakers.length === 2) {
      renderTwoBeakers(ctx, geoms);
    } else {
      renderThreeBeakers(ctx, geoms);
    }
    renderPourEffects(ctx, geoms);
  };

  const defaultScaleBars = (mode: RmBarMode): ReadonlyArray<Record<string, unknown>> =>
    mode === 'inverse'
      ? [
          { id: 'speed', label: '速度 $v$', parts: 4, baseParts: 4, tone: 'blue', role: 'direct' },
          { id: 'time', label: '时间 $t$', parts: 5, baseParts: 5, tone: 'amber', role: 'inverse' },
        ]
      : [
          { id: 'base', label: '原价', parts: 100, percent: 100, tone: 'blue', role: 'base' },
          { id: 'target', label: '现价', parts: 100, percent: 100, tone: 'teal', role: 'target' },
        ];

  const writeSlotRich = (el: HTMLElement, content: unknown): boolean => {
    el.replaceChildren();
    if (content !== undefined && content !== null && content !== '') writeMath(el, content);
    return el.childNodes.length > 0;
  };

  /* ==================== Main Component Class ==================== */

  class RatioModel extends LessonComponents.Base {
    private readonly uid: number;
    private readonly quiet: boolean;
    private state: RmState;
    private readonly root: HTMLElement;
    private readonly headEl: HTMLElement;
    private readonly headLeftEl: HTMLElement;
    private readonly titleEl: HTMLElement;
    private readonly badgeEl: HTMLElement;
    private readonly readoutEl: HTMLElement;
    private readonly bgLayer: SVGGElement;
    private readonly mainLayer: SVGGElement;
    private readonly fgLayer: SVGGElement;
    private readonly chipsEl: HTMLElement;
    private readonly captionEl: HTMLElement;
    readonly call: TeachCall;
    private bounds: LessonSize | null = null;
    private rafHandle: number | null = null;
    private runId = 0;
    private resolveRun: (() => void) | null = null;
    private readonly svgMap = new Map<string, Element>();
    private readonly chipMap = new Map<string, HTMLElement>();
    private chromeKey = '';

    constructor(holder: HTMLElement, input: unknown, env: LessonComponentEnvironment) {
      super();
      this.uid = ++ratioSerial;
      this.quiet = record(env)['mode'] === 'practice' || record(input)['mode'] === 'practice';
      this.state = parseStateInto(defaultState(), input, false);

      this.root = element('section', 'lg-rm');
      this.root.setAttribute('aria-label', '比例条与烧杯浓度板');
      this.root.dataset['mode'] = this.quiet ? 'practice' : 'lecture';

      this.titleEl = element('span', 'lg-rm-title');
      this.badgeEl = element('span', 'lg-rm-badge');
      this.readoutEl = element('div', 'lg-rm-readout');
      this.headLeftEl = element('div', 'lg-rm-head-left');
      this.headEl = element('header', 'lg-rm-head');
      this.headLeftEl.append(this.titleEl, this.badgeEl);
      this.headEl.append(this.headLeftEl, this.readoutEl);

      this.bgLayer = shape('g', { class: 'lg-rm-layer-bg' });
      this.mainLayer = shape('g', { class: 'lg-rm-layer-main' });
      this.fgLayer = shape('g', { class: 'lg-rm-layer-fg' });
      this.chipsEl = element('div', 'lg-rm-chips');
      this.captionEl = element('div', 'lg-rm-caption');

      const stageEl = this.createStage();
      this.root.append(this.headEl, stageEl, this.captionEl);
      TeachPaper.mount(holder, this.root);
      TeachPaper.onDetach(this.root, () => this.stop());
      this.call = this.registerCommands();
      this.paintScene(false);
    }

    private createStage(): HTMLElement {
      const stageEl = element('div', 'lg-rm-stage');
      const canvasEl = element('div', 'lg-rm-canvas');
      const svgEl = shape('svg', {
        class: 'lg-rm-svg',
        viewBox: `0 0 ${VW} ${VH}`,
        preserveAspectRatio: 'xMidYMid meet',
        role: 'img',
        'aria-label': '比例与浓度图示',
      });
      const defsEl = arrowDefs(
        (Object.entries(TONE) as Array<[RmTone, RmPalette]>).map(([k, v]) => [
          this.markerId(k),
          v.stroke,
        ]),
        { width: 6, height: 6, refX: 7.5, refY: 5 },
      );
      svgEl.append(defsEl, this.bgLayer, this.mainLayer, this.fgLayer);
      this.drawBackdropGrid();
      canvasEl.append(svgEl, this.chipsEl);
      stageEl.append(canvasEl);
      return stageEl;
    }

    private registerCommands(): TeachCall {
      return TeachPaper.commands('ratio-model', {
        'ratio.load': (v) => this.cmdLoad(v),
        'ratio.set': (v) => this.cmdSet(v),
        'ratio.bridge': (v, hurry) => this.cmdBridge(v, hurry),
        'ratio.scaleBar': (v, hurry) => this.cmdScaleBar(v, hurry),
        'ratio.tagK': (v, hurry) => this.cmdTagK(v, hurry),
        'ratio.pour': (v, hurry) => this.cmdPour(v, hurry),
        'point.highlight': (v) => this.applyMarks('highlighted', v),
        'point.spotlight': (v) => this.applyMarks('spotlighted', v),
        'point.clear': () => this.clearMarks(),
        'positions.rect': (v) => this.lookupRect(v),
      });
    }

    private markerId(toneKey: RmTone): string {
      return `lg-rm-${this.uid}-arr-${toneKey}`;
    }

    private drawBackdropGrid(): void {
      this.bgLayer.replaceChildren();
      const addLine = (x1: number, y1: number, x2: number, y2: number): void => {
        this.bgLayer.append(shape('line', { class: 'lg-rm-grid-line', x1, y1, x2, y2 }));
      };
      for (let x = 32; x < VW; x += 32) addLine(x, 0, x, VH);
      for (let y = 32; y < VH; y += 32) addLine(0, y, VW, y);
    }

    override stop(): void {
      this.runId += 1;
      if (this.rafHandle !== null) {
        cancelAnimationFrame(this.rafHandle);
        this.rafHandle = null;
      }
      this.root.removeAttribute('data-animating');
      const finish = this.resolveRun;
      this.resolveRun = null;
      finish?.();
    }

    // Domain animations never skip for prefers-reduced-motion; only { hurry: true } snaps.
    private driveTimeline(
      ms: number,
      hurry: boolean,
      onTick: (rawT: number) => void,
      onComplete: () => void,
    ): Promise<void> {
      this.stop();
      if (hurry || ms <= 0) {
        onTick(1);
        onComplete();
        return Promise.resolve();
      }
      const id = this.runId;
      this.root.dataset['animating'] = 'true';
      return new Promise<void>((done) => {
        this.resolveRun = done;
        const origin = performance.now();
        const loop = (ts: number): void => {
          if (id !== this.runId || !this.root.isConnected) {
            this.finishTimeline(done, false, onComplete);
            return;
          }
          const frac = clamp01((ts - origin) / ms);
          onTick(frac);
          if (frac < 1) {
            this.rafHandle = requestAnimationFrame(loop);
            return;
          }
          this.finishTimeline(done, true, onComplete);
        };
        this.rafHandle = requestAnimationFrame(loop);
      });
    }

    private finishTimeline(done: () => void, completed: boolean, onComplete: () => void): void {
      this.rafHandle = null;
      this.root.removeAttribute('data-animating');
      if (this.resolveRun === done) this.resolveRun = null;
      if (completed) onComplete();
      done();
    }

    override fit(view: LessonSize | null): LessonSize | null {
      this.bounds = TeachPaper.view(view);
      TeachPaper.fitScale(this.root, '--lg-rm-k', this.bounds, MIN_K);
      return null;
    }

    override getState(): RmState {
      const copy = util.clone(this.state);
      copy.pourAnim = null;
      copy.bridgeJustMerged = false;
      return copy;
    }

    override setState(snapshot: unknown): void {
      this.stop();
      this.state = {
        ...defaultState(),
        ...(util.clone(record(snapshot)) as Partial<RmState>),
        pourAnim: null,
        bridgeJustMerged: false,
      };
      this.paintScene(false);
    }

    private sound(kind: LessonSoundCueKind): void {
      if (!this.quiet) Sound.cue(kind);
    }

    private attachInteractive(id: string, svgG: Element | null, chipEl: HTMLElement | null): void {
      if (id === '') return;
      if (svgG !== null) {
        const seen = this.svgMap.get(id) === svgG;
        svgG.classList.add('lg-rm-item');
        svgG.setAttribute('data-id', id);
        if (!seen) svgG.addEventListener('click', () => this.emitTap(id));
        this.svgMap.set(id, svgG);
      }
      if (chipEl !== null) {
        const seen = this.chipMap.get(id) === chipEl;
        chipEl.dataset['id'] = id;
        if (!seen) chipEl.addEventListener('click', () => this.emitTap(id));
        this.chipMap.set(id, chipEl);
        if (!this.svgMap.has(id)) this.svgMap.set(id, chipEl);
      }
    }

    private emitTap(id: string): void {
      if (this.quiet) return;
      this.sound('tick');
      this.emit({ name: 'ratio.tap', id });
    }

    private placeOverlayChip(opts: RmChipOpts): HTMLElement {
      const node = element('div', 'lg-rm-chip');
      node.style.left = `${limitRange((opts.x / VW) * 100, 6, 94).toFixed(2)}%`;
      node.style.top = `${limitRange((opts.y / VH) * 100, 7, 94).toFixed(2)}%`;
      if (opts.tone !== undefined) node.dataset['tone'] = opts.tone;
      if (opts.variant !== undefined) node.dataset['variant'] = opts.variant;
      if (opts.ghost === true) node.dataset['ghost'] = 'true';
      if (opts.pop === true) node.dataset['pop'] = 'true';
      writeMath(node, opts.content);
      this.chipsEl.append(node);
      if (opts.id !== undefined) this.attachInteractive(opts.id, null, node);
      return node;
    }

    private showEl(el: HTMLElement, visible: boolean): void {
      el.style.display = visible ? '' : 'none';
    }

    private updateChromeBar(): boolean {
      const key = `${this.state.title}|${this.state.badge}|${this.state.readoutTone}|${encodeRichKey(this.state.readout)}|${encodeRichKey(this.state.caption)}`;
      if (key === this.chromeKey) return false;
      this.chromeKey = key;

      const prevHead = this.headEl.style.display !== 'none';
      const prevCap = this.captionEl.style.display !== 'none';
      this.titleEl.textContent = this.state.title;
      this.badgeEl.textContent = this.state.badge;
      this.readoutEl.dataset['tone'] = this.state.readoutTone;
      const hasReadout = writeSlotRich(this.readoutEl, this.state.readout);
      const hasCap = writeSlotRich(this.captionEl, this.state.caption);
      const hasLeft = this.state.title !== '' || this.state.badge !== '';

      this.showEl(this.titleEl, this.state.title !== '');
      this.showEl(this.badgeEl, this.state.badge !== '');
      this.showEl(this.headLeftEl, hasLeft);
      this.showEl(this.headEl, hasLeft || hasReadout);
      this.headEl.dataset['onlyReadout'] = !hasLeft && hasReadout ? 'true' : 'false';
      this.showEl(this.captionEl, hasCap);
      return (this.headEl.style.display !== 'none') !== prevHead || hasCap !== prevCap;
    }

    private setFlagAttr(el: Element, attr: string, active: boolean): void {
      if (active) el.setAttribute(attr, 'true');
      else el.removeAttribute(attr);
    }

    private refreshPointAttrs(): void {
      const hi = new Set(this.state.highlighted);
      const sp = new Set(this.state.spotlighted);
      const update = (el: Element, id: string): void => {
        this.setFlagAttr(el, 'data-highlighted', hi.has(id));
        this.setFlagAttr(el, 'data-spotlight', sp.has(id));
        this.setFlagAttr(el, 'data-dimmed', sp.size > 0 && !sp.has(id));
      };
      this.svgMap.forEach(update);
      this.chipMap.forEach(update);
    }

    private paintScene(inMotion: boolean): void {
      const chromeChanged = this.updateChromeBar();
      this.mainLayer.replaceChildren();
      this.fgLayer.replaceChildren();
      this.chipsEl.replaceChildren();
      this.svgMap.clear();
      this.chipMap.clear();

      const ctx: RmRenderCtx = {
        uid: this.uid,
        state: this.state,
        mainLayer: this.mainLayer,
        fgLayer: this.fgLayer,
        arrowId: (tone) => this.markerId(tone),
        addChip: (opts) => this.placeOverlayChip(opts),
        registerTarget: (id, svgG, chip) => this.attachInteractive(id, svgG, chip),
      };

      if (this.state.kind === 'beaker') renderBeakerScene(ctx);
      else if (this.state.barMode === 'pairs' && this.state.pairs !== null)
        renderPairsBridgeScene(ctx);
      else if (this.state.barMode === 'percent') renderPercentScaleScene(ctx);
      else if (this.state.barMode === 'inverse') renderInverseScaleScene(ctx);
      else renderUnifiedBarsScene(ctx, false);

      this.refreshPointAttrs();
      if (this.bounds !== null && (!inMotion || chromeChanged)) {
        TeachPaper.fitScale(this.root, '--lg-rm-k', this.bounds, MIN_K);
      }
    }

    /* ---------------- Command Handlers ---------------- */

    private applyMetaPatch(opts: Readonly<Record<string, unknown>>): void {
      const target = this.state;
      if (opts['caption'] !== undefined) target.caption = opts['caption'];
      if (opts['readout'] !== undefined) target.readout = opts['readout'];
      if (opts['title'] !== undefined) target.title = text(opts['title']);
      if (opts['badge'] !== undefined) target.badge = text(opts['badge']);
      if (opts['readoutTone'] !== undefined) {
        target.readoutTone = resolveTone(opts['readoutTone'], 'blue');
      }
    }

    private applyFinalReadout(
      opts: Readonly<Record<string, unknown>>,
      defaultGoodTone: boolean,
    ): void {
      if (opts['finalReadout'] === undefined) return;
      this.state.readout = opts['finalReadout'];
      if (defaultGoodTone && opts['readoutTone'] === undefined) this.state.readoutTone = 'good';
    }

    private cmdLoad(value: unknown): void {
      this.stop();
      this.state = parseStateInto(defaultState(), value, false);
      this.paintScene(false);
    }

    private cmdSet(value: unknown): void {
      this.stop();
      const rec = record(value);
      const isFull =
        rec['kind'] !== undefined ||
        rec['pairs'] !== undefined ||
        rec['bars'] !== undefined ||
        rec['beakers'] !== undefined;
      this.state = parseStateInto(this.state, rec, !isFull);
      this.paintScene(false);
    }

    private cmdBridge(value: unknown, hurry: boolean): Promise<void> {
      const opts = record(value);
      if (opts['pairs'] !== undefined) {
        this.state = parseStateInto(this.state, { ...opts, kind: 'bars', merged: false }, false);
      }
      const pairs = this.state.pairs;
      if (this.state.kind !== 'bars' || pairs === null) return Promise.resolve();
      this.applyMetaPatch(opts);
      this.state.barMode = 'pairs';
      this.state.bridgeStage = 'bridging';
      this.state.bridgeProgress = 0;
      this.state.bridgeJustMerged = false;
      this.state.kTagged = false;
      this.state.kProgress = 0;

      let splitCued = false;
      let mergeCued = false;
      this.sound('move');
      return this.driveTimeline(
        readNum(opts['duration'], 1750),
        hurry,
        (rawT) => {
          this.state.bridgeProgress = rawT;
          if (!hurry && !splitCued && rawT >= 0.08) {
            splitCued = true;
            this.sound('split');
          }
          if (!hurry && !mergeCued && rawT >= 0.5) {
            mergeCued = true;
            this.sound('merge');
          }
          this.paintScene(true);
        },
        () => {
          this.state.bridgeStage = 'merged';
          this.state.bridgeProgress = 1;
          this.state.bridgeJustMerged = !hurry;
          this.state.bars = unifiedBarsFromPairs(pairs);
          this.applyFinalReadout(opts, true);
          this.paintScene(false);
          this.state.bridgeJustMerged = false;
          if (!hurry) this.sound('pop');
        },
      );
    }

    private runInverseScale(
      opts: Readonly<Record<string, unknown>>,
      hurry: boolean,
    ): Promise<void> {
      const fromF =
        opts['fromFactor'] !== undefined
          ? Math.max(0.25, readNum(opts['fromFactor'], 1))
          : this.state.inverseFactor;
      const toF = Math.max(0.25, readNum(opts['factor'], 1.25));
      this.state.inverseFromFactor = fromF;
      this.state.inverseFactor = toF;
      this.state.scaleProgress = 0;
      this.sound('move');
      return this.driveTimeline(
        readNum(opts['duration'], 1150),
        hurry,
        (rawT) => {
          this.state.scaleProgress = rawT;
          this.paintScene(true);
        },
        () => {
          this.state.scaleProgress = 1;
          this.state.inverseFromFactor = toF;
          this.applyFinalReadout(opts, true);
          this.paintScene(false);
          if (!hurry) this.sound('pop');
        },
      );
    }

    private runPercentScale(
      opts: Readonly<Record<string, unknown>>,
      hurry: boolean,
    ): Promise<void> {
      const target = this.state.bars.at(1) ?? this.state.bars.at(0);
      const fromPct =
        opts['fromPercent'] !== undefined
          ? readNum(opts['fromPercent'], 100)
          : (target?.percent ?? this.state.scaleToPercent);
      const deltaPct = readNum(opts['deltaPercent'], 25);
      const toPct =
        opts['toPercent'] !== undefined
          ? Math.max(5, readNum(opts['toPercent'], 100))
          : opts['relative'] === 'current'
            ? Math.max(5, fromPct * (1 + deltaPct / 100))
            : Math.max(5, 100 + deltaPct);

      this.state.scaleFromPercent = fromPct;
      this.state.scaleToPercent = toPct;
      this.state.deltaPercent = toPct - 100;
      this.state.scaleProgress = 0;
      this.sound('move');
      return this.driveTimeline(
        readNum(opts['duration'], 1100),
        hurry,
        (rawT) => {
          this.state.scaleProgress = rawT;
          if (target !== undefined) target.percent = lerp(fromPct, toPct, easeInOut(rawT));
          this.paintScene(true);
        },
        () => {
          this.state.scaleProgress = 1;
          this.state.scaleFromPercent = toPct;
          if (target !== undefined) target.percent = toPct;
          this.applyFinalReadout(opts, false);
          this.paintScene(false);
          if (!hurry) this.sound('pop');
        },
      );
    }

    private cmdScaleBar(value: unknown, hurry: boolean): Promise<void> {
      const opts = record(value);
      const reqMode = text(opts['mode']);
      const isInv =
        reqMode === 'inverse' ||
        (reqMode === '' && (opts['factor'] !== undefined || this.state.barMode === 'inverse'));
      const mode: RmBarMode = isInv ? 'inverse' : 'percent';
      if (opts['bars'] !== undefined || this.state.kind !== 'bars' || this.state.barMode !== mode) {
        this.state = parseStateInto(
          this.state,
          { ...opts, kind: 'bars', barMode: mode, bars: opts['bars'] ?? defaultScaleBars(mode) },
          false,
        );
      }
      this.applyMetaPatch(opts);
      return isInv ? this.runInverseScale(opts, hurry) : this.runPercentScale(opts, hurry);
    }

    private finalizeBridgeIfPending(): void {
      if (
        this.state.barMode === 'pairs' &&
        this.state.pairs !== null &&
        this.state.bridgeStage !== 'merged'
      ) {
        this.state.bridgeStage = 'merged';
        this.state.bridgeProgress = 1;
        this.state.bars = unifiedBarsFromPairs(this.state.pairs);
      }
    }

    private cmdTagK(value: unknown, hurry: boolean): Promise<void> {
      const opts = record(value);
      if (this.state.kind !== 'bars') return Promise.resolve();
      this.finalizeBridgeIfPending();
      this.applyMetaPatch(opts);
      this.state.kSymbol = text(opts['symbol']) || this.state.kSymbol || 'k';
      this.state.kLabels =
        opts['labels'] !== undefined && typeof opts['labels'] === 'object'
          ? util.clone({ ...record(opts['labels']) })
          : {};
      if (opts['showPerUnit'] !== undefined)
        this.state.kShowPerUnit = opts['showPerUnit'] !== false;
      if (opts['sumLabel'] !== undefined) this.state.kSumLabel = opts['sumLabel'];

      this.state.kTagged = true;
      this.state.kProgress = 0;
      let popped = 0;
      return this.driveTimeline(
        readNum(opts['duration'], 860),
        hurry,
        (rawT) => {
          this.state.kProgress = rawT;
          const step = Math.floor(rawT * Math.max(1, this.state.bars.length));
          if (!hurry && step > popped) {
            popped = step;
            this.sound('pop');
          }
          this.paintScene(true);
        },
        () => {
          this.state.kProgress = 1;
          this.applyFinalReadout(opts, false);
          this.paintScene(false);
          if (!hurry) this.sound('merge');
        },
      );
    }

    private runAddPour(
      action: 'addSolute' | 'addSolvent',
      opts: Readonly<Record<string, unknown>>,
      hurry: boolean,
    ): Promise<void> {
      const targetId = text(opts['beakerId']) || this.state.beakers[0].id;
      const beaker = this.state.beakers.find((b) => b.id === targetId) ?? this.state.beakers[0];
      const amount = Math.max(1, readNum(opts['amount'], 20));
      const s0 = beaker.solute;
      const t0 = beaker.total;
      const s1 = action === 'addSolute' ? s0 + amount : s0;
      const t1 = t0 + amount;
      if (t1 > beaker.capacity * 0.96) beaker.capacity = Math.ceil((t1 * 1.18) / 20) * 20;

      this.state.pourAnim = { action, beakerId: beaker.id, amount, progress: 0 };
      this.sound('move');
      return this.driveTimeline(
        readNum(opts['duration'], 1250),
        hurry,
        (rawT) => {
          const e = easeInOut(rawT);
          beaker.solute = lerp(s0, s1, e);
          beaker.total = lerp(t0, t1, e);
          if (this.state.pourAnim !== null) this.state.pourAnim.progress = rawT;
          this.paintScene(true);
        },
        () => {
          beaker.solute = s1;
          beaker.total = t1;
          this.state.pourAnim = null;
          this.applyFinalReadout(opts, false);
          this.paintScene(false);
          if (!hurry) this.sound('pop');
        },
      );
    }

    private resolveMixTrio(
      opts: Readonly<Record<string, unknown>>,
    ): { bA: RmBeakerItem; bB: RmBeakerItem; bTo: RmBeakerItem } | null {
      if (this.state.beakers.length === 2) {
        const [a, b] = this.state.beakers;
        this.state.beakers.push(
          parseBeakerItem(
            {
              id: 'mix',
              label: '混合杯',
              solute: 0,
              total: 0,
              capacity: Math.max(200, Math.ceil(((a.total + b.total) * 1.2) / 20) * 20),
              tone: 'amber',
              role: 'target',
            },
            2,
          ),
        );
      }
      const fromIds = util.list(opts['fromIds']).map(text).filter(Boolean);
      const bA =
        this.state.beakers.find((b) => b.id === (fromIds.at(0) ?? '')) ?? this.state.beakers.at(0);
      const bB =
        this.state.beakers.find((b) => b.id === (fromIds.at(1) ?? '')) ?? this.state.beakers.at(1);
      const bTo =
        this.state.beakers.find((b) => b.id === text(opts['toId'])) ?? this.state.beakers.at(2);
      return bA !== undefined && bB !== undefined && bTo !== undefined ? { bA, bB, bTo } : null;
    }

    private updateMixStep(
      trio: { bA: RmBeakerItem; bB: RmBeakerItem; bTo: RmBeakerItem },
      src: { sA: number; tA: number; sB: number; tB: number },
      rawT: number,
    ): void {
      if (this.state.pourAnim !== null) this.state.pourAnim.progress = rawT;
      const p1 = easeInOut(clamp01(rawT / 0.48));
      const p2 = easeInOut(clamp01((rawT - 0.5) / 0.44));
      Object.assign(trio.bA, {
        solute: lerp(src.sA, 0, p1),
        total: lerp(src.tA, 0, p1),
        drained: p1 >= 0.99,
      });
      Object.assign(trio.bB, {
        solute: lerp(src.sB, 0, p2),
        total: lerp(src.tB, 0, p2),
        drained: p2 >= 0.99,
      });
      trio.bTo.solute = lerp(0, src.sA, p1) + lerp(0, src.sB, p2);
      trio.bTo.total = lerp(0, src.tA, p1) + lerp(0, src.tB, p2);
      this.paintScene(true);
    }

    private runMixPour(opts: Readonly<Record<string, unknown>>, hurry: boolean): Promise<void> {
      const trio = this.resolveMixTrio(opts);
      if (trio === null) return Promise.resolve();
      const { bA, bB, bTo } = trio;
      const src = {
        sA: bA.total > 0 ? bA.solute : bA.initialSolute,
        tA: bA.total > 0 ? bA.total : bA.initialTotal,
        sB: bB.total > 0 ? bB.solute : bB.initialSolute,
        tB: bB.total > 0 ? bB.total : bB.initialTotal,
      };
      Object.assign(bA, { initialSolute: src.sA, initialTotal: src.tA, drained: false });
      Object.assign(bB, { initialSolute: src.sB, initialTotal: src.tB, drained: false });
      if (src.tA + src.tB > bTo.capacity * 0.96)
        bTo.capacity = Math.ceil(((src.tA + src.tB) * 1.18) / 20) * 20;

      this.state.pourAnim = { action: 'mix', fromIds: [bA.id, bB.id], toId: bTo.id, progress: 0 };
      let secondCued = false;
      this.sound('move');
      return this.driveTimeline(
        readNum(opts['duration'], 1900),
        hurry,
        (rawT) => {
          if (!hurry && !secondCued && rawT >= 0.5) {
            secondCued = true;
            this.sound('move');
          }
          this.updateMixStep(trio, src, rawT);
        },
        () => {
          Object.assign(bA, { solute: 0, total: 0, drained: true });
          Object.assign(bB, { solute: 0, total: 0, drained: true });
          Object.assign(bTo, { solute: src.sA + src.sB, total: src.tA + src.tB });
          this.state.pourAnim = null;
          this.applyFinalReadout(opts, true);
          this.paintScene(false);
          if (!hurry) this.sound('merge');
        },
      );
    }

    private cmdPour(value: unknown, hurry: boolean): Promise<void> {
      const opts = record(value);
      if (opts['beakers'] !== undefined || this.state.kind !== 'beaker') {
        this.state = parseStateInto(this.state, { ...opts, kind: 'beaker' }, false);
      }
      if (this.state.beakers.length === 0) return Promise.resolve();
      this.applyMetaPatch(opts);
      if (opts['hidePercent'] !== undefined) this.state.hidePercent = opts['hidePercent'] === true;
      if (opts['revealPercent'] === true) this.state.hidePercent = false;

      const action = text(opts['action']) || (this.state.beakers.length >= 3 ? 'mix' : 'addSolute');
      return action === 'addSolute' || action === 'addSolvent'
        ? this.runAddPour(action, opts, hurry)
        : this.runMixPour(opts, hurry);
    }

    private applyMarks(key: 'highlighted' | 'spotlighted', value: unknown): void {
      const payload =
        typeof value === 'object' && value !== null && !Array.isArray(value)
          ? (record(value)['ids'] ?? record(value)['id'])
          : value;
      const list = util.list(payload).map(text).filter(Boolean);
      this.state[key] = list;
      this.refreshPointAttrs();
      if (list.length > 0) this.sound('pop');
    }

    private clearMarks(): void {
      this.state.highlighted = [];
      this.state.spotlighted = [];
      this.refreshPointAttrs();
    }

    private lookupRect(value: unknown): TeachRect | null {
      const id = typeof value === 'string' ? value : text(record(value)['id']);
      const node = id === '' ? this.root : (this.svgMap.get(id) ?? this.chipMap.get(id));
      return TeachPaper.rect(node);
    }
  }

  LessonComponents.register('ratio-model', {
    interfaces: ['ratio', 'point', 'positions'],
    fluid: true,
    create: (holder, input, env) => new RatioModel(holder, input, env),
  });
}
