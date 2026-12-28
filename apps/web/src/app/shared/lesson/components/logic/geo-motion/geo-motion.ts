// GeoMotion (logic/geo-motion): dynamic geometry and motion board supporting
// four unified interactive modes:
//   - angle   : rays/segments/lines, 60fps angle sweep, multi-possibility ghost rays & sectors
//   - splice  : geometric tiles assembling at 60fps + animated equal-edge dimension braces
//   - compare : length-conserving accordion hinge-folding ribbon compare + total gap bracket
//   - track   : straight road/river (with current) or stadium oval loop + trails & freeze-frames
// Zero dependency on music/.
//
// Interfaces: scene, point, positions.
//   scene.load / scene.set / scene.sweep / scene.assemble / scene.brace /
//   scene.foldCompare / scene.run
//   point.highlight / point.spotlight / point.clear
//   positions.rect
// Events: { name: 'scene.tap', id }.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  type GmTone = 'blue' | 'amber' | 'teal' | 'good' | 'wrong' | 'ink';
  type GmKind = 'angle' | 'splice' | 'compare' | 'track';
  type GmRayStyle = 'ray' | 'segment' | 'line';
  type GmBraceSide = 'top' | 'bottom' | 'left' | 'right';

  interface GmPalette {
    readonly stroke: string;
    readonly fill: string;
    readonly glow: string;
    readonly ink: string;
  }

  interface GmVertex {
    readonly x: number;
    readonly y: number;
    readonly label: string;
  }

  interface GmRay {
    readonly id: string;
    deg: number;
    readonly label: string;
    readonly style: GmRayStyle;
    readonly tone: GmTone;
    readonly length: number;
    readonly dashed: boolean;
    readonly fixed: boolean;
  }

  interface GmArc {
    readonly id: string;
    readonly fromDeg: number;
    readonly toDeg: number;
    readonly radius: number;
    readonly label: unknown;
    readonly tone: GmTone;
    readonly rightAngle: boolean;
    readonly fill: boolean;
    readonly ticks: number;
  }

  interface GmGhost {
    readonly id: string;
    readonly deg: number;
    readonly label: string;
    readonly tone: GmTone;
    readonly arcFromDeg: number | null;
    readonly arcLabel: unknown;
    revealed: boolean;
    progress: number;
    justPopped?: boolean;
    revealStartT?: number | null;
  }

  interface GmSweepArc {
    readonly fromDeg: number;
    readonly toDeg: number;
    readonly radius: number;
    readonly tone: GmTone;
    readonly arcLabel: unknown;
    readonly rightAngleAt: boolean;
  }

  interface GmPiece {
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
    readonly startX: number | null;
    readonly startY: number | null;
    readonly label: unknown;
    readonly subLabel: string;
    readonly tone: GmTone;
  }

  interface GmBrace {
    readonly id: string;
    readonly side: GmBraceSide;
    readonly from: unknown;
    readonly to: unknown;
    readonly offset: number;
    readonly label: unknown;
    readonly tone: GmTone;
    readonly equalGroup: string;
  }

  interface GmCompareCase {
    readonly id: string;
    readonly label: string;
    readonly folds: number;
    readonly unitExpr: unknown;
    readonly diff: number;
    readonly diffLabel: unknown;
    readonly tone: GmTone;
  }

  interface GmCurrent {
    readonly dir: 1 | -1;
    readonly label: string;
  }

  interface GmMarker {
    readonly pos: number;
    readonly label: string;
  }

  interface GmMover {
    readonly id: string;
    readonly label: string;
    readonly startPos: number;
    readonly speed: number;
    readonly startAt: number;
    readonly turnAt: unknown;
    readonly lane: number;
    readonly tone: GmTone;
  }

  interface GmFreeze {
    readonly id: string;
    readonly t: number;
    readonly label: unknown;
    readonly tag: string;
    readonly pos: number | null;
    readonly tone: GmTone;
    stamped: boolean;
    justStamped?: boolean;
  }

  interface GmState {
    kind: GmKind;
    title: string;
    badge: string;
    readout: unknown;
    readoutTone: GmTone;
    caption: unknown;
    vertex: GmVertex;
    radius: number;
    rays: GmRay[];
    arcs: GmArc[];
    ghosts: GmGhost[];
    sweepArc: GmSweepArc | null;
    pieces: GmPiece[];
    assembled: boolean;
    assembleProgress: number;
    justSnapped: boolean;
    braces: GmBrace[];
    braceProgress: number;
    refLen: number;
    refLabel: unknown;
    unit: string;
    cases: GmCompareCase[];
    folded: boolean;
    foldProgress: number;
    activeCase: string | null;
    showBracket: boolean;
    gapBracket: Readonly<Record<string, unknown>> | null;
    shape: 'line' | 'loop';
    trackLength: number;
    trackUnit: string;
    timeUnit: string;
    startLabel: string;
    endLabel: string;
    current: GmCurrent | null;
    markers: GmMarker[];
    movers: GmMover[];
    freezes: GmFreeze[];
    tStart: number;
    tEnd: number;
    tCur: number;
    trailStart: number;
    liveDist: boolean;
    highlighted: string[];
    spotlighted: string[];
  }

  interface ChipOpts {
    readonly id?: string;
    readonly x: number;
    readonly y: number;
    readonly content: unknown;
    readonly tone?: GmTone;
    readonly variant?: 'pill' | 'tag' | 'plain';
    readonly ghost?: boolean;
    readonly pop?: boolean;
  }

  interface SpliceLayout {
    readonly minX: number;
    readonly minY: number;
    readonly maxX: number;
    readonly maxY: number;
    readonly scale: number;
    readonly ox: number;
    readonly oy: number;
  }

  interface LoopPose {
    readonly x: number;
    readonly y: number;
    readonly nx: number;
    readonly ny: number;
    readonly angleDeg: number;
  }

  interface RenderCtx {
    readonly ghostLayer: SVGGElement;
    readonly mainLayer: SVGGElement;
    readonly fgLayer: SVGGElement;
    readonly state: GmState;
    readonly currentOffset: number;
    readonly arrowId: (tone: GmTone) => string;
    readonly addChip: (opts: ChipOpts) => HTMLElement;
    readonly registerTarget: (
      id: string,
      svgGroup: Element | null,
      chipEl: HTMLElement | null,
    ) => void;
  }

  const VW = 640;
  const VH = 290;
  const MIN_K = 0.65;
  const DEG2RAD = Math.PI / 180;
  const LOOP_CX = 320;
  const LOOP_CY = 152;
  const LOOP_S = 220;
  const LOOP_R = 72;

  const util = LessonComponents.util;
  const { element, shape, text, record, writeMath } = TeachPaper;
  const { clamp01, easeOut, easeInOut, lerp, arrowDefs } = AnimKit;

  let instanceCounter = 0;

  const buildTone = (stroke: string, base: string, fillPct: number, ink: string): GmPalette => ({
    stroke,
    fill: `color-mix(in srgb, ${base} ${fillPct}%, var(--th-sheet-a))`,
    glow: `color-mix(in srgb, ${base} 26%, transparent)`,
    ink,
  });

  const TONE: Readonly<Record<GmTone, GmPalette>> = {
    blue: buildTone('var(--th-accent)', 'var(--th-accent)', 18, 'var(--th-accent-ink)'),
    amber: buildTone('var(--th-alert)', 'var(--th-alert)', 22, 'var(--th-ink-strong)'),
    teal: buildTone('var(--th-wood-a)', 'var(--th-wood-a)', 18, 'var(--th-wood-b)'),
    good: buildTone('var(--th-glass-right)', 'var(--th-glass-right)', 18, 'var(--th-glass-right)'),
    wrong: buildTone('var(--th-wrong)', 'var(--th-wrong)', 15, 'var(--th-wrong)'),
    ink: buildTone('var(--th-ink-strong)', 'var(--th-staff)', 13, 'var(--th-ink-strong)'),
  };

  const isTone = (s: string): s is GmTone => Object.hasOwn(TONE, s);
  const toneOf = (raw: unknown, fallback: GmTone = 'blue'): GmTone => {
    const s = text(raw);
    return isTone(s) ? s : fallback;
  };
  const numOf = (raw: unknown, fallback = 0): number => {
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
  };
  const fmt = (n: number, decimals = 1): string => String(Number(n.toFixed(decimals)));
  const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
  const f1 = (v: number): string => v.toFixed(1);

  /** Converts a `richOrTexSchema` value into an inline string suitable for `writeMath`. */
  const richToInline = (value: unknown): string => {
    if (typeof value === 'object' && value !== null) {
      const obj = record(value);
      const tex = text(obj['tex']);
      if (tex !== '') return `$${tex}$`;
      return text(obj['text']);
    }
    return text(value);
  };

  /** Stable cache key for comparing `richOrTexSchema` chrome values across animation frames. */
  const richKey = (value: unknown): string => {
    if (value === undefined || value === null || value === '') return '';
    if (typeof value === 'object') {
      const obj = record(value);
      const tex = text(obj['tex']);
      if (tex !== '') return `tex:${tex}`;
      return `text:${text(obj['text'])}`;
    }
    return `str:${text(value)}`;
  };

  const isKind = (s: string): s is GmKind =>
    s === 'angle' || s === 'splice' || s === 'compare' || s === 'track';
  const isRayStyle = (s: string): s is GmRayStyle => s === 'ray' || s === 'segment' || s === 'line';
  const isBraceSide = (s: string): s is GmBraceSide =>
    s === 'top' || s === 'bottom' || s === 'left' || s === 'right';

  const polar = (
    cx: number,
    cy: number,
    r: number,
    deg: number,
  ): { readonly x: number; readonly y: number } => ({
    x: cx + r * Math.cos(deg * DEG2RAD),
    y: cy - r * Math.sin(deg * DEG2RAD),
  });

  const arcPath = (
    center: { readonly x: number; readonly y: number; readonly r: number },
    a1: number,
    a2: number,
    closedSector: boolean,
  ): string => {
    const diff = a2 - a1;
    const absDiff = Math.abs(diff);
    if (absDiff < 0.25) return '';
    const clampedDiff = absDiff >= 359.8 ? (diff > 0 ? 359.8 : -359.8) : diff;
    const p1 = polar(center.x, center.y, center.r, a1);
    const p2 = polar(center.x, center.y, center.r, a1 + clampedDiff);
    const largeArc = Math.abs(clampedDiff) > 180 ? 1 : 0;
    const sweepFlag = clampedDiff > 0 ? 0 : 1;
    const arc = `A ${f1(center.r)} ${f1(center.r)} 0 ${largeArc} ${sweepFlag} ${f1(p2.x)} ${f1(p2.y)}`;
    if (closedSector) return `M ${f1(center.x)} ${f1(center.y)} L ${f1(p1.x)} ${f1(p1.y)} ${arc} Z`;
    return `M ${f1(p1.x)} ${f1(p1.y)} ${arc}`;
  };

  const rightAnglePath = (cx: number, cy: number, a1: number, a2: number): string => {
    const size = 16;
    const u1x = Math.cos(a1 * DEG2RAD);
    const u1y = -Math.sin(a1 * DEG2RAD);
    const u2x = Math.cos(a2 * DEG2RAD);
    const u2y = -Math.sin(a2 * DEG2RAD);
    const p1x = cx + size * u1x;
    const p1y = cy + size * u1y;
    return `M ${f1(p1x)} ${f1(p1y)} L ${f1(p1x + size * u2x)} ${f1(p1y + size * u2y)} L ${f1(cx + size * u2x)} ${f1(cy + size * u2y)}`;
  };

  const curlyBracePath = (
    p1: { readonly x: number; readonly y: number },
    p2: { readonly x: number; readonly y: number },
    normal: { readonly nx: number; readonly ny: number },
    depth = 13,
  ): string => {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy);
    if (len < 6) return '';
    const mx = (p1.x + p2.x) / 2;
    const my = (p1.y + p2.y) / 2;
    const d = Math.min(depth, len * 0.22);
    const h = d * 0.52;
    const { nx, ny } = normal;
    return [
      `M ${f1(p1.x)} ${f1(p1.y)}`,
      `Q ${f1(p1.x + nx * h)} ${f1(p1.y + ny * h)} ${f1(p1.x + dx * 0.14 + nx * h)} ${f1(p1.y + dy * 0.14 + ny * h)}`,
      `L ${f1(mx - dx * 0.08 + nx * h)} ${f1(my - dy * 0.08 + ny * h)}`,
      `Q ${f1(mx + nx * h)} ${f1(my + ny * h)} ${f1(mx + nx * d)} ${f1(my + ny * d)}`,
      `Q ${f1(mx + nx * h)} ${f1(my + ny * h)} ${f1(mx + dx * 0.08 + nx * h)} ${f1(my + dy * 0.08 + ny * h)}`,
      `L ${f1(p2.x - dx * 0.14 + nx * h)} ${f1(p2.y - dy * 0.14 + ny * h)}`,
      `Q ${f1(p2.x + nx * h)} ${f1(p2.y + ny * h)} ${f1(p2.x)} ${f1(p2.y)}`,
    ].join(' ');
  };

  const semiArcPose = (cx: number, r: number, th: number): LoopPose => ({
    x: cx + r * Math.cos(th),
    y: LOOP_CY + r * Math.sin(th),
    nx: Math.cos(th),
    ny: Math.sin(th),
    angleDeg: (th + Math.PI / 2) / DEG2RAD,
  });

  const loopPoint = (frac: number, laneOffset = 0): LoopPose => {
    const r = LOOP_R + laneOffset;
    const halfS = LOOP_S / 2;
    const arcLen = Math.PI * r;
    const perim = LOOP_S * 2 + arcLen * 2;
    let d = (((frac % 1) + 1) % 1) * perim;
    if (d <= halfS) return { x: LOOP_CX + d, y: LOOP_CY - r, nx: 0, ny: -1, angleDeg: 0 };
    d -= halfS;
    if (d <= arcLen) return semiArcPose(LOOP_CX + halfS, r, -Math.PI / 2 + d / r);
    d -= arcLen;
    if (d <= LOOP_S) return { x: LOOP_CX + halfS - d, y: LOOP_CY + r, nx: 0, ny: 1, angleDeg: 180 };
    d -= LOOP_S;
    if (d <= arcLen) return semiArcPose(LOOP_CX - halfS, r, Math.PI / 2 + d / r);
    d -= arcLen;
    return { x: LOOP_CX - halfS + d, y: LOOP_CY - r, nx: 0, ny: -1, angleDeg: 0 };
  };

  const loopPath = (laneOffset = 0): string => {
    const r = LOOP_R + laneOffset;
    const halfS = LOOP_S / 2;
    const xL = f1(LOOP_CX - halfS);
    const xR = f1(LOOP_CX + halfS);
    const yT = f1(LOOP_CY - r);
    const yB = f1(LOOP_CY + r);
    const rf = f1(r);
    return `M ${xL} ${yT} L ${xR} ${yT} A ${rf} ${rf} 0 0 1 ${xR} ${yB} L ${xL} ${yB} A ${rf} ${rf} 0 0 1 ${xL} ${yT} Z`;
  };

  const parseTurnSegments = (
    turnAt: unknown,
    baseSpeed: number,
  ): Array<{ readonly t: number; readonly speed: number }> => {
    if (Array.isArray(turnAt)) {
      return turnAt
        .map((item) => {
          const rec = record(item);
          return {
            t: numOf(rec['t'], Infinity),
            speed: numOf(rec['speed'] ?? rec['newSpeed'], -baseSpeed),
          };
        })
        .sort((a, b) => a.t - b.t);
    }
    if (typeof turnAt === 'number' && Number.isFinite(turnAt)) {
      return [{ t: turnAt, speed: -baseSpeed }];
    }
    if (turnAt !== null && typeof turnAt === 'object') {
      const rec = record(turnAt);
      const tVal = Number(rec['t']);
      if (Number.isFinite(tVal)) {
        return [{ t: tVal, speed: numOf(rec['speed'] ?? rec['newSpeed'], -baseSpeed) }];
      }
    }
    return [];
  };

  const evalMover = (
    mover: GmMover,
    t: number,
    shapeKind: 'line' | 'loop',
    trackLen: number,
  ): { readonly pos: number; readonly speed: number } => {
    if (t <= mover.startAt) {
      const pos =
        shapeKind === 'loop' ? ((mover.startPos % trackLen) + trackLen) % trackLen : mover.startPos;
      return { pos, speed: mover.speed };
    }
    let curT = mover.startAt;
    let curSpeed = mover.speed;
    let rawPos = mover.startPos;
    for (const seg of parseTurnSegments(mover.turnAt, mover.speed)) {
      if (seg.t <= curT) {
        curSpeed = seg.speed;
        continue;
      }
      if (t <= seg.t) break;
      rawPos += (seg.t - curT) * curSpeed;
      curT = seg.t;
      curSpeed = seg.speed;
    }
    rawPos += (t - curT) * curSpeed;
    const pos =
      shapeKind === 'loop'
        ? ((rawPos % trackLen) + trackLen) % trackLen
        : clamp(rawPos, 0, trackLen);
    return { pos, speed: curSpeed };
  };

  const trackDistance = (
    p1: number,
    p2: number,
    shapeKind: 'line' | 'loop',
    trackLen: number,
  ): number => {
    const d = Math.abs(p1 - p2);
    return shapeKind === 'loop' ? Math.min(d, Math.abs(trackLen - d)) : d;
  };

  /* ---------------- State Builders ---------------- */

  const defaultState = (): GmState => ({
    kind: 'angle',
    title: '',
    badge: '',
    readout: '',
    readoutTone: 'blue',
    caption: '',
    vertex: { x: 250, y: 218, label: 'O' },
    radius: 158,
    rays: [],
    arcs: [],
    ghosts: [],
    sweepArc: null,
    pieces: [],
    assembled: true,
    assembleProgress: 1,
    justSnapped: false,
    braces: [],
    braceProgress: 1,
    refLen: 10,
    refLabel: '标准长度',
    unit: '米',
    cases: [],
    folded: false,
    foldProgress: 0,
    activeCase: null,
    showBracket: false,
    gapBracket: null,
    shape: 'line',
    trackLength: 400,
    trackUnit: 'm',
    timeUnit: 's',
    startLabel: 'A',
    endLabel: 'B',
    current: null,
    markers: [],
    movers: [],
    freezes: [],
    tStart: 0,
    tEnd: 10,
    tCur: 0,
    trailStart: 0,
    liveDist: true,
    highlighted: [],
    spotlighted: [],
  });

  const parseBraces = (raw: unknown): GmBrace[] =>
    util.list(raw).map((item, idx) => {
      const b = record(item);
      const side = text(b['side']);
      return {
        id: text(b['id']) || `brace-${idx}`,
        side: isBraceSide(side) ? side : 'top',
        from: b['from'] !== undefined ? b['from'] : 'min',
        to: b['to'] !== undefined ? b['to'] : 'max',
        offset: numOf(b['offset'], 14),
        label: b['label'] ?? '',
        tone: toneOf(b['tone'], 'blue'),
        equalGroup: text(b['equalGroup']),
      };
    });

  const parseMoversList = (raw: unknown): GmMover[] =>
    util.list(raw).map((item, idx) => {
      const m = record(item);
      return {
        id: text(m['id']) || `mover-${idx}`,
        label: text(m['label']) || (idx === 0 ? '甲' : '乙'),
        startPos: numOf(m['startPos'], 0),
        speed: numOf(m['speed'], 10),
        startAt: numOf(m['startAt'], 0),
        turnAt: m['turnAt'] ?? null,
        lane: m['lane'] !== undefined ? numOf(m['lane'], idx) : idx,
        tone: toneOf(m['tone'], idx === 0 ? 'blue' : idx === 1 ? 'amber' : 'teal'),
      };
    });

  const parseAngleFields = (next: GmState, spec: Readonly<Record<string, unknown>>): void => {
    const v = record(spec['vertex']);
    next.vertex = { x: numOf(v['x'], 250), y: numOf(v['y'], 218), label: text(v['label']) || 'O' };
    next.radius = numOf(spec['radius'], 156);
    next.rays = util.list(spec['rays']).map((item, idx) => {
      const r = record(item);
      const st = text(r['style']);
      return {
        id: text(r['id']) || `ray-${idx}`,
        deg: numOf(r['deg'], 0),
        label: text(r['label']),
        style: isRayStyle(st) ? st : 'ray',
        tone: toneOf(r['tone'], idx === 0 ? 'ink' : 'blue'),
        length: r['length'] !== undefined ? numOf(r['length'], next.radius) : next.radius,
        dashed: r['dashed'] === true,
        fixed: r['fixed'] === true,
      };
    });
    next.arcs = util.list(spec['arcs']).map((item, idx) => {
      const a = record(item);
      return {
        id: text(a['id']) || `arc-${idx}`,
        fromDeg: numOf(a['fromDeg'], 0),
        toDeg: numOf(a['toDeg'], 45),
        radius: numOf(a['radius'], 48 + idx * 14),
        label: a['label'] ?? '',
        tone: toneOf(a['tone'], 'blue'),
        rightAngle: a['rightAngle'] === true,
        fill: a['fill'] !== false,
        ticks: numOf(a['ticks'], 0),
      };
    });
    next.ghosts = util.list(spec['ghosts']).map((item, idx) => {
      const g = record(item);
      const revealed = g['revealed'] !== false;
      return {
        id: text(g['id']) || `ghost-${idx}`,
        deg: numOf(g['deg'], 30),
        label: text(g['label']),
        tone: toneOf(g['tone'], 'teal'),
        arcFromDeg:
          g['arcFromDeg'] !== undefined && g['arcFromDeg'] !== null
            ? numOf(g['arcFromDeg'], 0)
            : null,
        arcLabel: g['arcLabel'] ?? '',
        revealed,
        progress: revealed ? 1 : 0,
      };
    });
  };

  const parseSpliceFields = (next: GmState, spec: Readonly<Record<string, unknown>>): void => {
    next.pieces = util.list(spec['pieces']).map((item, idx) => {
      const p = record(item);
      return {
        id: text(p['id']) || `piece-${idx}`,
        x: numOf(p['x'], 0),
        y: numOf(p['y'], 0),
        w: Math.max(0.2, numOf(p['w'], 1)),
        h: Math.max(0.2, numOf(p['h'], 1)),
        startX: p['startX'] !== undefined && p['startX'] !== null ? numOf(p['startX'], 0) : null,
        startY: p['startY'] !== undefined && p['startY'] !== null ? numOf(p['startY'], 0) : null,
        label: p['label'] ?? '',
        subLabel: text(p['subLabel']),
        tone: toneOf(p['tone'], idx % 2 === 0 ? 'blue' : 'teal'),
      };
    });
    next.assembled = spec['assembled'] !== false;
    next.assembleProgress = next.assembled ? 1 : 0;
    next.braces = parseBraces(spec['braces']);
    next.braceProgress = next.braces.length > 0 ? 1 : 0;
  };

  const parseCompareFields = (next: GmState, spec: Readonly<Record<string, unknown>>): void => {
    next.refLen = Math.max(0.5, numOf(spec['refLen'], 10));
    next.refLabel = spec['refLabel'] ?? '参考长度';
    next.unit = text(spec['unit']) || '米';
    next.cases = util.list(spec['cases']).map((item, idx) => {
      const c = record(item);
      return {
        id: text(c['id']) || `case-${idx}`,
        label: text(c['label']) || `方案 ${idx + 1}`,
        folds: Math.max(1, Math.round(numOf(c['folds'], idx + 2))),
        unitExpr: c['unitExpr'] ?? '',
        diff: numOf(c['diff'], 0),
        diffLabel: c['diffLabel'] ?? '',
        tone: toneOf(c['tone'], idx === 0 ? 'blue' : 'teal'),
      };
    });
    next.folded = spec['folded'] === true;
    next.foldProgress = next.folded ? 1 : 0;
    next.showBracket = spec['showBracket'] === true;
    next.gapBracket =
      spec['gapBracket'] !== undefined && spec['gapBracket'] !== null
        ? record(spec['gapBracket'])
        : null;
  };

  const parseTrackFreezes = (raw: unknown, tCur: number, hasTCur: boolean): GmFreeze[] =>
    util.list(raw).map((item, idx) => {
      const f = record(item);
      const ft = numOf(f['t'], 0);
      return {
        id: text(f['id']) || `freeze-${idx}`,
        t: ft,
        label: f['label'] ?? '',
        tag: text(f['tag']),
        pos: f['pos'] !== undefined && f['pos'] !== null ? numOf(f['pos'], 0) : null,
        tone: toneOf(f['tone'], 'good'),
        stamped: f['stamped'] === true || (hasTCur && tCur >= ft),
      };
    });

  const parseTrackCurrent = (raw: unknown): GmCurrent | null => {
    if (raw === null || typeof raw !== 'object') return null;
    const c = record(raw);
    return { dir: numOf(c['dir'], 1) < 0 ? -1 : 1, label: text(c['label']) || '水流方向' };
  };

  const parseTrackFields = (next: GmState, spec: Readonly<Record<string, unknown>>): void => {
    const isLoop = text(spec['shape']) === 'loop';
    next.shape = isLoop ? 'loop' : 'line';
    next.trackLength = Math.max(1, numOf(spec['length'] ?? spec['trackLength'], 400));
    next.trackUnit = text(spec['unit'] ?? spec['trackUnit']) || 'm';
    next.timeUnit = text(spec['timeUnit']) || 's';
    next.startLabel = text(spec['startLabel']) || (isLoop ? '起点 S' : 'A');
    next.endLabel = text(spec['endLabel']) || 'B';
    next.current = parseTrackCurrent(spec['current']);
    next.markers = util.list(spec['markers']).map((item) => {
      const m = record(item);
      return { pos: numOf(m['pos'], 0), label: text(m['label']) };
    });
    next.movers = parseMoversList(spec['movers']);
    next.tStart = numOf(spec['tStart'], 0);
    next.tEnd = numOf(spec['tEnd'], 10);
    next.tCur = numOf(spec['tCur'], next.tStart);
    next.trailStart = next.tStart;
    next.liveDist = spec['liveDist'] !== false;
    next.freezes = parseTrackFreezes(spec['freezes'], next.tCur, spec['tCur'] !== undefined);
  };

  const parseSceneInto = (state: GmState, raw: unknown): GmState => {
    const spec = record(raw);
    const rawKind = text(spec['kind']);
    const kind: GmKind = isKind(rawKind) ? rawKind : state.kind;
    const next = defaultState();
    next.kind = kind;
    next.title = text(spec['title']);
    next.badge = text(spec['badge']);
    next.readout = spec['readout'] ?? '';
    next.readoutTone = toneOf(spec['readoutTone'], 'blue');
    next.caption = spec['caption'] ?? '';
    next.highlighted = util.list(spec['highlighted']).map(text).filter(Boolean);
    next.spotlighted = util.list(spec['spotlighted']).map(text).filter(Boolean);

    if (kind === 'angle') parseAngleFields(next, spec);
    else if (kind === 'splice') parseSpliceFields(next, spec);
    else if (kind === 'compare') parseCompareFields(next, spec);
    else parseTrackFields(next, spec);
    return next;
  };

  /* ---------------- Mode A: Angle Renderer ---------------- */

  const appendArcTicks = (g: SVGGElement, arc: GmArc, v: GmVertex, stroke: string): void => {
    if (arc.ticks <= 0) return;
    const midDeg = (arc.fromDeg + arc.toDeg) / 2;
    for (const off of arc.ticks === 1 ? [0] : [-4, 4]) {
      const pA = polar(v.x, v.y, arc.radius - 5, midDeg + off);
      const pB = polar(v.x, v.y, arc.radius + 5, midDeg + off);
      g.append(
        shape('line', {
          x1: f1(pA.x),
          y1: f1(pA.y),
          x2: f1(pB.x),
          y2: f1(pB.y),
          stroke,
          'stroke-width': '2',
          'stroke-linecap': 'round',
        }),
      );
    }
  };

  const renderAngleArc = (ctx: RenderCtx, arc: GmArc, v: GmVertex): void => {
    const pal = TONE[arc.tone];
    const g = shape('g');
    const isRight = arc.rightAngle || Math.abs(Math.abs(arc.toDeg - arc.fromDeg) - 90) < 0.8;
    const center = { x: v.x, y: v.y, r: arc.radius };
    if (arc.fill) {
      const dSec = arcPath(center, arc.fromDeg, arc.toDeg, true);
      if (dSec !== '')
        g.append(shape('path', { class: 'lg-gm-sector', d: dSec, fill: pal.stroke }));
    }
    const dCurve = isRight
      ? rightAnglePath(v.x, v.y, arc.fromDeg, arc.toDeg)
      : arcPath(center, arc.fromDeg, arc.toDeg, false);
    if (dCurve !== '') {
      g.append(
        shape('path', {
          class: isRight ? 'lg-gm-right-angle' : 'lg-gm-arc',
          d: dCurve,
          stroke: pal.stroke,
        }),
      );
    }
    appendArcTicks(g, arc, v, pal.stroke);
    ctx.ghostLayer.append(g);
    ctx.registerTarget(arc.id, g, null);
    if (arc.label !== '') {
      const lp = polar(v.x, v.y, arc.radius + 20, (arc.fromDeg + arc.toDeg) / 2);
      ctx.addChip({
        id: arc.id,
        x: lp.x,
        y: lp.y,
        content: arc.label,
        tone: arc.tone,
        variant: 'pill',
      });
    }
  };

  const renderGhostSector = (
    ctx: RenderCtx,
    g: SVGGElement,
    gh: GmGhost,
    opts: { readonly idx: number; readonly drawDeg: number; readonly gp: number },
  ): void => {
    if (gh.arcFromDeg === null) return;
    const v = ctx.state.vertex;
    const pal = TONE[gh.tone];
    const rGh = 94 + opts.idx * 10;
    const center = { x: v.x, y: v.y, r: rGh };
    const dSec = arcPath(center, gh.arcFromDeg, opts.drawDeg, true);
    if (dSec !== '')
      g.append(
        shape('path', { class: 'lg-gm-sector', 'data-ghost': 'true', d: dSec, fill: pal.stroke }),
      );
    const dArc = arcPath(center, gh.arcFromDeg, opts.drawDeg, false);
    if (dArc !== '')
      g.append(
        shape('path', { class: 'lg-gm-arc', 'data-ghost': 'true', d: dArc, stroke: pal.stroke }),
      );
    if (gh.arcLabel !== '' && opts.gp >= 0.45) {
      const ap = polar(v.x, v.y, rGh + 11, (gh.arcFromDeg + opts.drawDeg) / 2);
      ctx.addChip({
        x: ap.x,
        y: ap.y,
        content: gh.arcLabel,
        tone: gh.tone,
        variant: 'pill',
        ghost: true,
      });
    }
  };

  const renderAngleGhost = (ctx: RenderCtx, gh: GmGhost, idx: number): void => {
    if (!gh.revealed) return;
    const { vertex: v, radius } = ctx.state;
    const pal = TONE[gh.tone];
    const g = shape('g');
    const gp = easeOut(clamp01(gh.progress));
    const drawDeg = gh.arcFromDeg !== null && gp < 0.999 ? lerp(gh.arcFromDeg, gh.deg, gp) : gh.deg;
    const rayScale = gh.arcFromDeg === null && gp < 0.999 ? lerp(0.18, 0.94, gp) : 0.94;
    const tip = polar(v.x, v.y, radius * rayScale, drawDeg);

    renderGhostSector(ctx, g, gh, { idx, drawDeg, gp });
    g.append(
      shape('line', {
        class: 'lg-gm-ray-line',
        'data-ghost': 'true',
        x1: f1(v.x),
        y1: f1(v.y),
        x2: f1(tip.x),
        y2: f1(tip.y),
        stroke: pal.stroke,
        'marker-end': `url(#${ctx.arrowId(gh.tone)})`,
      }),
    );
    ctx.ghostLayer.append(g);
    let chip: HTMLElement | null = null;
    if (gh.label !== '' && gp >= 0.45) {
      const lp = polar(v.x, v.y, radius * 0.96 + 22, drawDeg);
      const cosA = Math.cos(drawDeg * DEG2RAD);
      const xNudge = Math.abs(cosA) > 0.15 ? Math.sign(cosA) * 26 : 0;
      chip = ctx.addChip({
        id: gh.id,
        x: lp.x + xNudge,
        y: lp.y,
        content: gh.label,
        tone: gh.tone,
        variant: 'tag',
        ghost: true,
        pop: gh.justPopped === true,
      });
    }
    ctx.registerTarget(gh.id, g, chip);
  };

  const renderAngleRay = (ctx: RenderCtx, ray: GmRay): void => {
    const { vertex: v } = ctx.state;
    const pal = TONE[ray.tone];
    const g = shape('g');
    const tip = polar(v.x, v.y, ray.length, ray.deg);
    const start = ray.style === 'line' ? polar(v.x, v.y, ray.length * 0.72, ray.deg + 180) : v;
    const attrs: Record<string, string | number> = {
      class: 'lg-gm-ray-line',
      x1: f1(start.x),
      y1: f1(start.y),
      x2: f1(tip.x),
      y2: f1(tip.y),
      stroke: pal.stroke,
    };
    if (ray.dashed) attrs['stroke-dasharray'] = '7 5';
    if (ray.style !== 'segment') attrs['marker-end'] = `url(#${ctx.arrowId(ray.tone)})`;
    g.append(shape('line', attrs));
    if (ray.style === 'segment') {
      g.append(shape('circle', { cx: f1(tip.x), cy: f1(tip.y), r: '4.5', fill: pal.stroke }));
    }
    ctx.mainLayer.append(g);
    let chip: HTMLElement | null = null;
    if (ray.label !== '') {
      const lp = polar(v.x, v.y, ray.length + 22, ray.deg);
      chip = ctx.addChip({
        id: ray.id,
        x: lp.x,
        y: lp.y,
        content: ray.label,
        tone: ray.tone === 'ink' ? undefined : ray.tone,
        variant: 'tag',
      });
    }
    ctx.registerTarget(ray.id, g, chip);
  };

  const renderSweepArcOverlay = (ctx: RenderCtx, sweepArc: GmSweepArc, v: GmVertex): void => {
    const pal = TONE[sweepArc.tone];
    const span = Math.abs(sweepArc.toDeg - sweepArc.fromDeg);
    const center = { x: v.x, y: v.y, r: sweepArc.radius };
    const g = shape('g');
    const dSec = arcPath(center, sweepArc.fromDeg, sweepArc.toDeg, true);
    if (dSec !== '') g.append(shape('path', { class: 'lg-gm-sector', d: dSec, fill: pal.stroke }));
    if (Math.abs(span - 90) < 1 && sweepArc.rightAngleAt) {
      g.append(
        shape('path', {
          class: 'lg-gm-right-angle',
          d: rightAnglePath(v.x, v.y, sweepArc.fromDeg, sweepArc.toDeg),
          stroke: pal.stroke,
        }),
      );
    } else {
      const dArc = arcPath(center, sweepArc.fromDeg, sweepArc.toDeg, false);
      if (dArc !== '') g.append(shape('path', { class: 'lg-gm-arc', d: dArc, stroke: pal.stroke }));
    }
    ctx.ghostLayer.append(g);
    if (sweepArc.arcLabel !== '' && sweepArc.arcLabel !== null && span > 4) {
      const lp = polar(v.x, v.y, sweepArc.radius + 18, (sweepArc.fromDeg + sweepArc.toDeg) / 2);
      const lbl =
        typeof sweepArc.arcLabel === 'string'
          ? sweepArc.arcLabel.replace('{deg}', fmt(span, 0))
          : sweepArc.arcLabel;
      ctx.addChip({ x: lp.x, y: lp.y, content: lbl, tone: sweepArc.tone, variant: 'pill' });
    }
  };

  const renderAngleScene = (ctx: RenderCtx): void => {
    const { vertex: v, radius, rays, arcs, ghosts, sweepArc } = ctx.state;
    ctx.ghostLayer.append(
      shape('path', {
        class: 'lg-gm-axis-line',
        fill: 'none',
        d: arcPath({ x: v.x, y: v.y, r: Math.min(radius * 0.78, 128) }, 0, 180, false),
        opacity: '0.42',
      }),
    );
    for (const arc of arcs) renderAngleArc(ctx, arc, v);
    if (sweepArc !== null) renderSweepArcOverlay(ctx, sweepArc, v);
    ghosts.forEach((gh, idx) => renderAngleGhost(ctx, gh, idx));
    for (const ray of rays) renderAngleRay(ctx, ray);

    const vg = shape('g');
    vg.append(shape('circle', { class: 'lg-gm-vertex-dot', cx: v.x, cy: v.y, r: '5.5' }));
    const vText = shape('text', {
      class: 'lg-gm-svg-label',
      x: f1(v.x - 6),
      y: f1(v.y + 22),
      'text-anchor': 'middle',
    });
    vText.textContent = v.label;
    vg.append(vText);
    ctx.fgLayer.append(vg);
  };

  /* ---------------- Mode B: Splice Renderer ---------------- */

  const computeSpliceLayout = (pieces: readonly GmPiece[]): SpliceLayout => {
    if (pieces.length === 0)
      return { minX: 0, minY: 0, maxX: 1, maxY: 1, scale: 60, ox: 260, oy: 110 };
    const minX = Math.min(...pieces.map((p) => p.x));
    const minY = Math.min(...pieces.map((p) => p.y));
    const maxX = Math.max(...pieces.map((p) => p.x + p.w));
    const maxY = Math.max(...pieces.map((p) => p.y + p.h));
    const spanW = Math.max(0.5, maxX - minX);
    const spanH = Math.max(0.5, maxY - minY);
    const scale = Math.min(360 / spanW, 156 / spanH);
    return {
      minX,
      minY,
      maxX,
      maxY,
      scale,
      ox: (VW - spanW * scale) / 2,
      oy: (VH - spanH * scale) / 2,
    };
  };

  const boundVal = (raw: unknown, sentinel: string, fallback: number): number =>
    raw === sentinel ? fallback : numOf(raw, fallback);

  const braceSpanGeom = (
    b: GmBrace,
    layout: SpliceLayout,
  ): {
    readonly p1: { readonly x: number; readonly y: number };
    readonly p2: { readonly x: number; readonly y: number };
    readonly normal: { readonly nx: number; readonly ny: number };
    readonly labelDist: number;
  } => {
    const mapX = (lx: number): number => layout.ox + (lx - layout.minX) * layout.scale;
    const mapY = (ly: number): number => layout.oy + (ly - layout.minY) * layout.scale;
    const gap = 8 + Math.max(0, b.offset - 14);
    if (b.side === 'top' || b.side === 'bottom') {
      const dir = b.side === 'top' ? -1 : 1;
      const y = (b.side === 'top' ? mapY(layout.minY) : mapY(layout.maxY)) + dir * gap;
      return {
        p1: { x: mapX(boundVal(b.from, 'min', layout.minX)), y },
        p2: { x: mapX(boundVal(b.to, 'max', layout.maxX)), y },
        normal: { nx: 0, ny: dir },
        labelDist: 27,
      };
    }
    const dir = b.side === 'left' ? -1 : 1;
    const x = (b.side === 'left' ? mapX(layout.minX) : mapX(layout.maxX)) + dir * gap;
    return {
      p1: { x, y: mapY(boundVal(b.from, 'min', layout.minY)) },
      p2: { x, y: mapY(boundVal(b.to, 'max', layout.maxY)) },
      normal: { nx: dir, ny: 0 },
      labelDist: 38,
    };
  };

  const renderSpliceBrace = (
    ctx: RenderCtx,
    b: GmBrace,
    layout: SpliceLayout,
    isEqual: boolean,
  ): void => {
    const bp = easeOut(ctx.state.braceProgress);
    const pal = TONE[b.tone];
    const { p1, p2, normal, labelDist } = braceSpanGeom(b, layout);
    const mx = (p1.x + p2.x) / 2;
    const my = (p1.y + p2.y) / 2;
    const g = shape('g');
    const d = curlyBracePath(
      { x: lerp(mx, p1.x, bp), y: lerp(my, p1.y, bp) },
      { x: lerp(mx, p2.x, bp), y: lerp(my, p2.y, bp) },
      normal,
    );
    if (d !== '') {
      g.append(
        shape('path', {
          class: isEqual ? 'lg-gm-brace-path lg-gm-brace-equal' : 'lg-gm-brace-path',
          d,
          stroke: pal.stroke,
        }),
      );
    }
    ctx.fgLayer.append(g);
    let chip: HTMLElement | null = null;
    if (b.label !== '' && bp > 0.45) {
      chip = ctx.addChip({
        id: b.id,
        x: mx + normal.nx * labelDist,
        y: my + normal.ny * labelDist,
        content: b.label,
        tone: b.tone,
        variant: 'pill',
        pop: bp < 0.99,
      });
    }
    ctx.registerTarget(b.id, g, chip);
  };

  const pieceDrawRect = (
    p: GmPiece,
    idx: number,
    layout: SpliceLayout,
    anim: { readonly total: number; readonly progress: number },
  ): {
    readonly drawX: number;
    readonly drawY: number;
    readonly wPx: number;
    readonly hPx: number;
  } => {
    const dxCenter = p.x + p.w / 2 - (layout.minX + layout.maxX) / 2;
    const dyCenter = p.y + p.h / 2 - (layout.minY + layout.maxY) / 2;
    const sign = idx % 2 === 0 ? -1 : 1;
    const sx = p.startX ?? p.x + dxCenter * 0.55 + (dxCenter === 0 ? sign * 0.4 : 0);
    const sy = p.startY ?? p.y + dyCenter * 0.55 + (dyCenter === 0 ? sign * 0.35 : 0);
    const stagger = anim.total > 1 ? (idx / (anim.total - 1)) * 0.22 : 0;
    const localT = easeOut(clamp01((anim.progress - stagger) / Math.max(0.2, 1 - stagger)));
    const wPx = p.w * layout.scale;
    const hPx = p.h * layout.scale;
    return {
      drawX: clamp(
        layout.ox + (lerp(sx, p.x, localT) - layout.minX) * layout.scale,
        16,
        VW - 16 - wPx,
      ),
      drawY: clamp(
        layout.oy + (lerp(sy, p.y, localT) - layout.minY) * layout.scale,
        16,
        VH - 16 - hPx,
      ),
      wPx,
      hPx,
    };
  };

  const renderSplicePiece = (
    ctx: RenderCtx,
    p: GmPiece,
    idx: number,
    layout: SpliceLayout,
  ): void => {
    const { pieces, assembleProgress, justSnapped } = ctx.state;
    const pal = TONE[p.tone];
    const r = pieceDrawRect(p, idx, layout, { total: pieces.length, progress: assembleProgress });
    const g = shape('g');
    const cls = justSnapped ? 'lg-gm-piece-rect lg-gm-piece-seam' : 'lg-gm-piece-rect';
    g.append(
      shape('rect', {
        class: cls,
        x: f1(r.drawX),
        y: f1(r.drawY),
        width: f1(r.wPx),
        height: f1(r.hPx),
        fill: pal.fill,
        stroke: pal.stroke,
      }),
    );
    if (Math.abs(p.w - p.h) < 0.01 && r.wPx > 28) {
      const corner = `M ${f1(r.drawX + 6)} ${f1(r.drawY + 13)} L ${f1(r.drawX + 13)} ${f1(r.drawY + 13)} L ${f1(r.drawX + 13)} ${f1(r.drawY + 6)}`;
      g.append(
        shape('path', {
          d: corner,
          fill: 'none',
          stroke: pal.stroke,
          'stroke-width': '1.3',
          opacity: '0.5',
        }),
      );
    }
    ctx.mainLayer.append(g);
    const chip =
      p.label !== ''
        ? ctx.addChip({
            id: p.id,
            x: r.drawX + r.wPx / 2,
            y: r.drawY + r.hPx / 2,
            content: p.label,
            tone: p.tone,
            variant: 'plain',
          })
        : null;
    ctx.registerTarget(p.id, g, chip);
  };

  const equalGroupCounts = (braces: readonly GmBrace[]): Map<string, number> => {
    const counts = new Map<string, number>();
    for (const b of braces) {
      if (b.equalGroup !== '') counts.set(b.equalGroup, (counts.get(b.equalGroup) ?? 0) + 1);
    }
    return counts;
  };

  const renderSpliceScene = (ctx: RenderCtx): void => {
    const { pieces, assembleProgress, braces, braceProgress } = ctx.state;
    const layout = computeSpliceLayout(pieces);
    if (assembleProgress < 0.99 && pieces.length > 0) {
      ctx.ghostLayer.append(
        shape('rect', {
          x: f1(layout.ox),
          y: f1(layout.oy),
          width: f1((layout.maxX - layout.minX) * layout.scale),
          height: f1((layout.maxY - layout.minY) * layout.scale),
          fill: 'none',
          stroke: 'color-mix(in srgb, var(--th-staff) 34%, transparent)',
          'stroke-width': '1.6',
          'stroke-dasharray': '6 4',
          rx: '6',
        }),
      );
    }
    pieces.forEach((p, i) => renderSplicePiece(ctx, p, i, layout));
    if (braces.length === 0 || braceProgress <= 0.01) return;
    const counts = equalGroupCounts(braces);
    for (const b of braces) {
      renderSpliceBrace(ctx, b, layout, (counts.get(b.equalGroup) ?? 0) >= 2);
    }
  };

  /* ---------------- Mode C: Compare Renderer ---------------- */

  const buildAccordionRibbon = (spec: {
    readonly x0: number;
    readonly y0: number;
    readonly segPx: number;
    readonly folds: number;
    readonly strandGap: number;
    readonly theta: number;
  }): {
    readonly pts: ReadonlyArray<{ readonly x: number; readonly y: number }>;
    readonly creases: ReadonlyArray<{ readonly x: number; readonly y: number }>;
  } => {
    const pts: Array<{ readonly x: number; readonly y: number }> = [];
    const creases: Array<{ readonly x: number; readonly y: number }> = [];
    let cx = spec.x0 + 2;
    let cy = spec.y0;
    pts.push({ x: cx, y: cy });
    for (let s = 0; s < spec.folds; s += 1) {
      if (s % 2 === 0) {
        cx += spec.segPx;
        pts.push({ x: cx, y: cy });
      } else {
        cy += spec.strandGap;
        pts.push({ x: cx, y: cy });
        cx += spec.segPx * Math.cos(spec.theta);
        cy += spec.segPx * Math.sin(spec.theta) * 0.24;
        pts.push({ x: cx, y: cy });
      }
      if (s < spec.folds - 1) {
        creases.push({ x: cx, y: cy });
        if (s % 2 === 1) {
          cy += spec.strandGap;
          pts.push({ x: cx, y: cy });
        }
      }
    }
    return { pts, creases };
  };

  const diffChipNudge = (isSurplus: boolean, w: number): number => {
    if (isSurplus) return w < 50 ? 24 : 0;
    return w < 44 ? 18 : 0;
  };

  const renderCompareDiffBox = (
    ctx: RenderCtx,
    g: SVGGElement,
    c: GmCompareCase,
    box: {
      readonly xRef: number;
      readonly xFoldedEnd: number;
      readonly boxTop: number;
      readonly boxH: number;
      readonly revealAlpha: number;
    },
  ): void => {
    if (box.revealAlpha <= 0.02 || c.diff === 0) return;
    const isSurplus = c.diff > 0;
    const x = isSurplus ? box.xRef : box.xFoldedEnd;
    const w = Math.max(4, Math.abs(box.xFoldedEnd - box.xRef));
    const rectAttrs: Record<string, string | number> = {
      class: isSurplus ? 'lg-gm-overhang-glow' : 'lg-gm-deficit-box',
      x: f1(x),
      y: f1(box.boxTop),
      width: f1(w),
      height: f1(box.boxH),
      opacity: box.revealAlpha.toFixed(2),
    };
    if (isSurplus) {
      rectAttrs['fill'] = TONE.amber.fill;
      rectAttrs['stroke'] = TONE.amber.stroke;
    }
    g.append(shape('rect', rectAttrs));
    const fallback = `${isSurplus ? '余' : '差'} ${fmt(Math.abs(c.diff))} ${ctx.state.unit}`;
    ctx.addChip({
      x: x + w / 2 + diffChipNudge(isSurplus, w),
      y: box.boxTop - 10,
      content: c.diffLabel !== '' ? c.diffLabel : fallback,
      tone: isSurplus ? 'amber' : 'wrong',
      variant: 'pill',
      pop: box.revealAlpha < 0.99,
    });
  };

  const appendAccordionPath = (
    g: SVGGElement,
    pts: ReadonlyArray<{ readonly x: number; readonly y: number }>,
    creases: ReadonlyArray<{ readonly x: number; readonly y: number }>,
    stroke: string,
  ): void => {
    const d = pts.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${f1(pt.x)} ${f1(pt.y)}`).join(' ');
    g.append(shape('path', { class: 'lg-gm-rope-strand', d, stroke }));
    for (const cp of creases) {
      g.append(
        shape('circle', {
          cx: f1(cp.x),
          cy: f1(cp.y),
          r: '4.2',
          fill: 'var(--th-sheet-a)',
          stroke,
          'stroke-width': '2.3',
        }),
      );
    }
  };

  const renderCompareRow = (
    ctx: RenderCtx,
    c: GmCompareCase,
    geom: {
      readonly x0: number;
      readonly xRef: number;
      readonly pxPerUnit: number;
      readonly rowCenterY: number;
      readonly rowSpan: number;
      readonly caseP: number;
    },
  ): number => {
    const { x0, xRef, pxPerUnit, rowCenterY, rowSpan, caseP } = geom;
    const pal = TONE[c.tone];
    const folds = Math.max(1, c.folds);
    const segPx = Math.max(0.5, ctx.state.refLen + c.diff) * pxPerUnit;
    const xFoldedEnd = x0 + segPx;
    const g = shape('g');
    const unitInline = richToInline(c.unitExpr);
    const labelChip = ctx.addChip({
      id: c.id,
      x: 64,
      y: rowCenterY,
      content: unitInline !== '' ? `${c.label} · ${unitInline}` : c.label,
      tone: c.tone,
      variant: 'tag',
    });
    const strandGap = Math.min(11, (rowSpan - 26) / folds) * caseP;
    const stackH = (folds - 1) * strandGap;
    const y0 = rowCenterY - stackH / 2;
    const { pts, creases } = buildAccordionRibbon({
      x0,
      y0,
      segPx,
      folds,
      strandGap,
      theta: Math.PI * caseP,
    });

    renderCompareDiffBox(ctx, g, c, {
      xRef,
      xFoldedEnd,
      boxTop: y0 - 9,
      boxH: stackH + 18,
      revealAlpha: clamp01((caseP - 0.65) / 0.35),
    });
    appendAccordionPath(g, pts, creases, pal.stroke);
    ctx.mainLayer.append(g);
    ctx.registerTarget(c.id, g, labelChip);
    return xFoldedEnd;
  };

  const renderCompareGapBracket = (ctx: RenderCtx, endXs: readonly number[], p: number): void => {
    const { cases, unit, showBracket, gapBracket } = ctx.state;
    const br = showBracket ? clamp01((p - 0.65) / 0.35) : 0;
    if (br <= 0.05 || endXs.length < 2) return;
    const minEnd = Math.min(...endXs);
    const maxEnd = Math.max(...endXs);
    if (maxEnd - minEnd <= 6) return;
    const midX = (minEnd + maxEnd) / 2;
    const bTone = toneOf(gapBracket?.['tone'], 'good');
    const bg = shape('g');
    bg.append(
      shape('path', {
        class: 'lg-gm-brace-path lg-gm-brace-equal',
        d: curlyBracePath(
          { x: lerp(midX, minEnd, br), y: 238 },
          { x: lerp(midX, maxEnd, br), y: 238 },
          { nx: 0, ny: 1 },
        ),
        stroke: TONE[bTone].stroke,
      }),
    );
    ctx.fgLayer.append(bg);
    const autoGap = Math.abs(cases[0].diff - cases[1].diff);
    const sign = cases[0].diff * cases[1].diff < 0 ? '+' : '-';
    const bLabel =
      gapBracket?.['label'] ??
      `总差 = ${fmt(Math.abs(cases[0].diff))} ${sign} ${fmt(Math.abs(cases[1].diff))} = ${fmt(autoGap)} ${unit}`;
    ctx.registerTarget(
      'gap-bracket',
      bg,
      ctx.addChip({
        id: 'gap-bracket',
        x: midX,
        y: 264,
        content: bLabel,
        tone: bTone,
        variant: 'pill',
        pop: br < 0.99,
      }),
    );
  };

  const renderFullLenGuide = (ctx: RenderCtx, xFull: number, p: number): void => {
    const fade = clamp01(1 - p / 0.85);
    ctx.ghostLayer.append(
      shape('line', {
        x1: f1(xFull),
        y1: 58,
        x2: f1(xFull),
        y2: 222,
        stroke: 'color-mix(in srgb, var(--th-staff) 42%, transparent)',
        'stroke-width': '1.5',
        'stroke-dasharray': '5 4',
        opacity: fade.toFixed(2),
      }),
    );
    if (fade > 0.2)
      ctx.addChip({ x: xFull - 2, y: 44, content: '原长 $x$', tone: 'ink', variant: 'pill' });
  };

  const renderCompareGuides = (
    ctx: RenderCtx,
    geom: {
      readonly x0: number;
      readonly xRef: number;
      readonly pxPerUnit: number;
      readonly firstTotal: number | null;
      readonly p: number;
    },
  ): void => {
    const { x0, xRef, pxPerUnit, firstTotal, p } = geom;
    const refG = shape('g');
    refG.append(
      shape('rect', {
        class: 'lg-gm-ref-beam',
        x: f1(x0),
        y: 22,
        width: f1(ctx.state.refLen * pxPerUnit),
        height: 26,
        rx: '6',
      }),
      shape('line', {
        x1: f1(x0),
        y1: 18,
        x2: f1(x0),
        y2: 242,
        stroke: 'var(--th-ink-strong)',
        'stroke-width': '2.2',
      }),
      shape('line', { class: 'lg-gm-ref-guide', x1: f1(xRef), y1: 48, x2: f1(xRef), y2: 242 }),
    );
    ctx.ghostLayer.append(refG);
    const chip = ctx.addChip({
      id: 'ref',
      x: (x0 + xRef) / 2,
      y: 35,
      content: ctx.state.refLabel,
      variant: 'plain',
    });
    ctx.registerTarget('ref', refG, chip);
    if (p < 0.85 && firstTotal !== null) renderFullLenGuide(ctx, x0 + firstTotal * pxPerUnit, p);
  };

  const renderCompareScene = (ctx: RenderCtx): void => {
    const { refLen, cases, foldProgress, activeCase } = ctx.state;
    const p = easeInOut(foldProgress);
    const x0 = 132;
    const totalLens = cases.map((c) => Math.max(0.5, refLen + c.diff) * Math.max(1, c.folds));
    const pxPerUnit = 468 / Math.max(1, Math.max(refLen * 1.4, ...totalLens) * 1.02);
    const xRef = x0 + refLen * pxPerUnit;
    renderCompareGuides(ctx, { x0, xRef, pxPerUnit, firstTotal: totalLens[0] ?? null, p });

    const rowSpan = 146 / Math.max(1, cases.length);
    const endXs = cases.map((c, idx) =>
      renderCompareRow(ctx, c, {
        x0,
        xRef,
        pxPerUnit,
        rowCenterY: 74 + rowSpan * (idx + 0.5),
        rowSpan,
        caseP: activeCase === null || activeCase === c.id ? p : foldProgress > 0 ? 1 : 0,
      }),
    );
    renderCompareGapBracket(ctx, endXs, p);
  };

  /* ---------------- Mode D: Track Renderer ---------------- */

  const renderLoopTrackBed = (ctx: RenderCtx): void => {
    const { trackLength, trackUnit, startLabel } = ctx.state;
    ctx.ghostLayer.append(
      shape('path', { class: 'lg-gm-track-bed', d: loopPath(0) }),
      shape('path', { class: 'lg-gm-track-center', d: loopPath(0) }),
    );
    const sPt = loopPoint(0, 0);
    ctx.mainLayer.append(
      shape('line', {
        x1: sPt.x,
        y1: sPt.y - 12,
        x2: sPt.x,
        y2: sPt.y + 12,
        stroke: 'var(--th-ink-strong)',
        'stroke-width': '2.6',
      }),
      shape('path', {
        d: `M ${sPt.x} ${sPt.y - 12} L ${sPt.x + 14} ${sPt.y - 7} L ${sPt.x} ${sPt.y - 2} Z`,
        fill: 'var(--th-wrong)',
      }),
    );
    ctx.addChip({ x: sPt.x, y: sPt.y - 30, content: startLabel, variant: 'tag' });
    ctx.addChip({
      x: LOOP_CX,
      y: LOOP_CY,
      content: `周长 $${fmt(trackLength, 0)}\\text{ ${trackUnit}}$`,
      variant: 'plain',
    });
  };

  const renderRiverCurrent = (ctx: RenderCtx, current: GmCurrent, xA: number, xB: number): void => {
    const yLine = 152;
    ctx.ghostLayer.append(
      shape('rect', {
        class: 'lg-gm-river-bed',
        x: xA - 10,
        y: yLine - 28,
        width: xB - xA + 20,
        height: 56,
        rx: '28',
      }),
    );
    const phase = (((ctx.currentOffset * current.dir) % 64) + 64) % 64;
    for (let x = xA + 16 + phase - 64; x < xB - 12; x += 64) {
      if (x < xA + 10) continue;
      const s = current.dir * 6;
      ctx.ghostLayer.append(
        shape('path', {
          class: 'lg-gm-river-chevron',
          d: `M ${f1(x - s)} ${yLine - 7} L ${f1(x + s)} ${yLine} L ${f1(x - s)} ${yLine + 7}`,
        }),
      );
    }
    ctx.addChip({
      x: 320,
      y: yLine + 44,
      content: `${current.label} ${current.dir > 0 ? '→' : '←'}`,
      tone: 'teal',
      variant: 'pill',
    });
  };

  const renderLineMarkers = (ctx: RenderCtx, xA: number, xB: number, yLine: number): void => {
    const { trackLength, markers } = ctx.state;
    for (const m of markers) {
      const mx = xA + (clamp(m.pos, 0, trackLength) / trackLength) * (xB - xA);
      ctx.ghostLayer.append(
        shape('line', {
          x1: f1(mx),
          y1: yLine - 11,
          x2: f1(mx),
          y2: yLine + 11,
          stroke: 'var(--th-staff)',
          'stroke-width': '1.6',
        }),
      );
      if (m.label === '') continue;
      const lbl = shape('text', {
        class: 'lg-gm-svg-sublabel',
        x: f1(mx),
        y: yLine + 24,
        'text-anchor': 'middle',
      });
      lbl.textContent = m.label;
      ctx.ghostLayer.append(lbl);
    }
  };

  const renderTrackBed = (ctx: RenderCtx, xA: number, xB: number, yLine: number): void => {
    const { shape: shapeKind, startLabel, endLabel, current } = ctx.state;
    if (shapeKind === 'loop') {
      renderLoopTrackBed(ctx);
      return;
    }
    if (current !== null) renderRiverCurrent(ctx, current, xA, xB);
    ctx.ghostLayer.append(
      shape('line', { class: 'lg-gm-track-bed', x1: xA, y1: yLine, x2: xB, y2: yLine }),
      shape('line', { class: 'lg-gm-track-center', x1: xA, y1: yLine, x2: xB, y2: yLine }),
    );
    for (const [epX, epLabel] of [
      [xA, startLabel],
      [xB, endLabel],
    ] as const) {
      ctx.mainLayer.append(
        shape('circle', {
          cx: epX,
          cy: yLine,
          r: '5.5',
          fill: 'var(--th-sheet-a)',
          stroke: 'var(--th-ink-strong)',
          'stroke-width': '2.4',
        }),
      );
      ctx.addChip({ x: epX, y: yLine + 28, content: epLabel, variant: 'tag' });
    }
    renderLineMarkers(ctx, xA, xB, yLine);
  };

  const appendMoverShape = (
    g: SVGGElement,
    pose: { readonly mx: number; readonly my: number; readonly heading: number },
    labelText: string,
    stroke: string,
  ): void => {
    const rad = pose.heading * DEG2RAD;
    if (labelText.length > 1) {
      const w = Math.max(26, labelText.length * 14 + 10);
      const rxHalf = w / 2;
      const cosR = Math.cos(rad);
      const sinR = Math.sin(rad);
      const edgeR = Math.hypot(cosR * rxHalf, sinR * 11);
      const bcx = pose.mx + cosR * (edgeR - 1.5);
      const bcy = pose.my + sinR * (edgeR - 1.5);
      const px = -sinR * 4.8;
      const py = cosR * 4.8;
      g.append(
        shape('rect', {
          class: 'lg-gm-mover-body',
          x: f1(pose.mx - rxHalf),
          y: f1(pose.my - 11),
          width: f1(w),
          height: '22',
          rx: '11',
          fill: stroke,
        }),
        shape('polygon', {
          points: `${f1(pose.mx + cosR * (edgeR + 4.5))},${f1(pose.my + sinR * (edgeR + 4.5))} ${f1(bcx + px)},${f1(bcy + py)} ${f1(bcx - px)},${f1(bcy - py)}`,
          fill: stroke,
        }),
      );
      return;
    }
    g.append(
      shape('circle', {
        class: 'lg-gm-mover-body',
        cx: f1(pose.mx),
        cy: f1(pose.my),
        r: '12',
        fill: stroke,
      }),
      shape('polygon', {
        points: `${f1(pose.mx + Math.cos(rad) * 15)},${f1(pose.my + Math.sin(rad) * 15)} ${f1(pose.mx + Math.cos(rad + 2.3) * 9)},${f1(pose.my + Math.sin(rad + 2.3) * 9)} ${f1(pose.mx + Math.cos(rad - 2.3) * 9)},${f1(pose.my + Math.sin(rad - 2.3) * 9)}`,
        fill: stroke,
      }),
    );
  };

  const appendMoverTrail = (
    ctx: RenderCtx,
    mover: GmMover,
    laneOff: number,
    lineToX: (pos: number) => number,
  ): void => {
    const { shape: shapeKind, trackLength, tCur, trailStart } = ctx.state;
    const t0 = Math.max(trailStart, mover.startAt);
    if (tCur <= t0) return;
    const steps = shapeKind === 'loop' ? 56 : 36;
    const pts: string[] = [];
    for (let s = 0; s <= steps; s += 1) {
      const ev = evalMover(mover, lerp(t0, tCur, s / steps), shapeKind, trackLength);
      if (shapeKind === 'line') pts.push(`${f1(lineToX(ev.pos))},${f1(152 + laneOff)}`);
      else {
        const lp = loopPoint(ev.pos / trackLength, laneOff);
        pts.push(`${f1(lp.x)},${f1(lp.y)}`);
      }
    }
    ctx.ghostLayer.append(
      shape('polyline', {
        class: 'lg-gm-trail',
        points: pts.join(' '),
        stroke: TONE[mover.tone].stroke,
      }),
    );
  };

  const renderTrackMover = (
    ctx: RenderCtx,
    mover: GmMover,
    laneOff: number,
    lineToX: (pos: number) => number,
  ): void => {
    const { shape: shapeKind, trackLength, tCur } = ctx.state;
    const pal = TONE[mover.tone];
    const cur = evalMover(mover, tCur, shapeKind, trackLength);
    appendMoverTrail(ctx, mover, laneOff, lineToX);

    // Offset multi-lane loop mover capsules slightly beyond the track trail so
    // two meeting capsules stay clearly legible without overlapping each other.
    const bodyOff =
      shapeKind === 'loop' && laneOff !== 0
        ? Math.sign(laneOff) * (Math.abs(laneOff) + 9)
        : laneOff;
    const lp = shapeKind === 'loop' ? loopPoint(cur.pos / trackLength, bodyOff) : null;
    const pose =
      lp !== null
        ? { mx: lp.x, my: lp.y, heading: cur.speed >= 0 ? lp.angleDeg : lp.angleDeg + 180 }
        : { mx: lineToX(cur.pos), my: 152 + laneOff, heading: cur.speed >= 0 ? 0 : 180 };
    const labelText = mover.label.trim().slice(0, 4);
    const g = shape('g');
    appendMoverShape(g, pose, labelText, pal.stroke);
    const lbl = shape('text', {
      x: f1(pose.mx),
      y: f1(pose.my + 4),
      'text-anchor': 'middle',
      fill: 'var(--th-light)',
      'font-size': '11',
      'font-weight': '800',
    });
    lbl.textContent = labelText;
    g.append(lbl);
    ctx.fgLayer.append(g);
    ctx.registerTarget(mover.id, g, null);
  };

  interface FreezePlacement {
    readonly anchorX: number;
    readonly anchorY: number;
    readonly chipX: number;
    readonly chipY: number;
  }

  interface FreezeAnchorOpts {
    readonly refPos: number;
    readonly idx: number;
    readonly lineToX: (pos: number) => number;
    readonly laneOff: (m: GmMover) => number;
  }

  const lineFreezeAnchor = (
    ctx: RenderCtx,
    fg: SVGGElement,
    f: GmFreeze,
    opts: FreezeAnchorOpts,
  ): FreezePlacement => {
    const { trackLength, movers } = ctx.state;
    const anchorX = opts.lineToX(opts.refPos);
    for (const mv of movers) {
      const ev = evalMover(mv, f.t, 'line', trackLength);
      fg.append(
        shape('circle', {
          class: 'lg-gm-freeze-ring',
          cx: f1(opts.lineToX(ev.pos)),
          cy: f1(152 + opts.laneOff(mv)),
          r: '11',
          stroke: TONE[mv.tone].stroke,
        }),
      );
    }
    const tier = Math.floor(opts.idx / 2);
    return {
      anchorX,
      anchorY: 152,
      chipX: clamp(anchorX, 78, VW - 78),
      chipY: opts.idx % 2 === 0 ? 46 + tier * 28 : 244 - tier * 28,
    };
  };

  const loopFreezeAnchor = (
    ctx: RenderCtx,
    fg: SVGGElement,
    f: GmFreeze,
    opts: FreezeAnchorOpts,
  ): FreezePlacement => {
    const { trackLength, movers } = ctx.state;
    const pt = loopPoint(opts.refPos / trackLength, 0);
    for (const mv of movers) {
      const gp = loopPoint(
        evalMover(mv, f.t, 'loop', trackLength).pos / trackLength,
        opts.laneOff(mv),
      );
      fg.append(
        shape('circle', {
          class: 'lg-gm-freeze-ring',
          cx: f1(gp.x),
          cy: f1(gp.y),
          r: '10',
          stroke: TONE[mv.tone].stroke,
        }),
      );
    }
    let chipX = clamp(pt.x + pt.nx * 52, 88, VW - 88);
    let chipY = clamp(pt.y + pt.ny * 52, 30, VH - 28);
    if (Math.abs(chipX - LOOP_CX) < 70 && chipY < 70)
      chipX = pt.x >= LOOP_CX ? LOOP_CX + 115 : LOOP_CX - 115;
    if (opts.idx > 0) chipY = clamp(chipY + (opts.idx % 2 === 1 ? 14 : -14), 28, VH - 26);
    return { anchorX: pt.x, anchorY: pt.y, chipX, chipY };
  };

  const freezeAnchorPos = (
    ctx: RenderCtx,
    fg: SVGGElement,
    f: GmFreeze,
    opts: Omit<FreezeAnchorOpts, 'refPos'>,
  ): FreezePlacement => {
    const { shape: shapeKind, trackLength, movers } = ctx.state;
    const fallback = shapeKind === 'line' ? trackLength / 2 : 0;
    const refPos =
      f.pos ??
      (movers.length > 0 ? evalMover(movers[0], f.t, shapeKind, trackLength).pos : fallback);
    const full: FreezeAnchorOpts = { refPos, ...opts };
    return shapeKind === 'line'
      ? lineFreezeAnchor(ctx, fg, f, full)
      : loopFreezeAnchor(ctx, fg, f, full);
  };

  const renderTrackFreeze = (
    ctx: RenderCtx,
    f: GmFreeze,
    idx: number,
    helpers: {
      readonly lineToX: (pos: number) => number;
      readonly laneOff: (m: GmMover) => number;
    },
  ): void => {
    const pal = TONE[f.tone];
    const fg = shape('g');
    const { anchorX, anchorY, chipX, chipY } = freezeAnchorPos(ctx, fg, f, { idx, ...helpers });
    fg.append(
      shape('line', {
        class: 'lg-gm-freeze-stem',
        x1: f1(anchorX),
        y1: f1(anchorY),
        x2: f1(chipX),
        y2: f1(chipY),
        stroke: pal.stroke,
      }),
      shape('circle', { cx: f1(anchorX), cy: f1(anchorY), r: '4', fill: pal.stroke }),
    );
    ctx.mainLayer.append(fg);
    const content =
      f.label !== '' ? f.label : `${f.tag || '定格'} · t=${fmt(f.t)}${ctx.state.timeUnit}`;
    ctx.registerTarget(
      f.id,
      fg,
      ctx.addChip({
        id: f.id,
        x: chipX,
        y: chipY,
        content,
        tone: f.tone,
        variant: 'pill',
        ghost: true,
        pop: f.justStamped === true,
      }),
    );
  };

  const renderTrackScene = (ctx: RenderCtx): void => {
    const { shape: shapeKind, trackLength, movers, freezes } = ctx.state;
    const xA = 64;
    const xB = 576;
    const lineToX = (pos: number): number =>
      xA + (clamp(pos, 0, trackLength) / trackLength) * (xB - xA);
    const totalLanes = Math.max(1, movers.length);
    const laneOff = (m: GmMover): number =>
      totalLanes === 1 ? 0 : (m.lane - (totalLanes - 1) / 2) * (shapeKind === 'loop' ? 14 : 16);

    renderTrackBed(ctx, xA, xB, 152);
    for (const mover of movers) renderTrackMover(ctx, mover, laneOff(mover), lineToX);
    freezes
      .filter((f) => f.stamped)
      .forEach((f, idx) => renderTrackFreeze(ctx, f, idx, { lineToX, laneOff }));
  };

  /* ---------------- Component Class ---------------- */

  class GeoMotion extends LessonComponents.Base implements LessonComponentInstance {
    readonly call: TeachCall;
    private readonly uid: number;
    private readonly practiceMode: boolean;
    private readonly root: HTMLElement;
    private readonly headEl: HTMLElement;
    private readonly headLeftEl: HTMLElement;
    private readonly titleEl: HTMLElement;
    private readonly badgeEl: HTMLElement;
    private readonly readoutEl: HTMLElement;
    private readonly svgEl: SVGSVGElement;
    private readonly chipsEl: HTMLElement;
    private readonly captionEl: HTMLElement;
    private readonly bgLayer: SVGGElement;
    private readonly ghostLayer: SVGGElement;
    private readonly mainLayer: SVGGElement;
    private readonly fgLayer: SVGGElement;
    private readonly idElements = new Map<string, Element>();
    private readonly chipElements = new Map<string, HTMLElement>();
    private state: GmState;
    private viewLimits: LessonSize | null = null;
    private rafId: number | null = null;
    private animResolve: (() => void) | null = null;
    private animToken = 0;
    private currentOffset = 0;
    private lastTitle: string | null = null;
    private lastBadge: string | null = null;
    private lastReadoutKey: string | null = null;
    private lastCaptionKey: string | null = null;

    constructor(holder: HTMLElement, input: unknown, env: LessonComponentEnvironment) {
      super();
      this.uid = ++instanceCounter;
      this.practiceMode = record(env)['mode'] === 'practice';
      this.state = parseSceneInto(defaultState(), input);

      this.root = element('section', 'lg-gm');
      this.root.setAttribute('aria-label', '动态几何与运动画板');
      this.headEl = element('header', 'lg-gm-head');
      this.headLeftEl = element('div', 'lg-gm-head-left');
      this.titleEl = element('span', 'lg-gm-title');
      this.badgeEl = element('span', 'lg-gm-badge');
      this.readoutEl = element('div', 'lg-gm-readout');
      this.headLeftEl.append(this.titleEl, this.badgeEl);
      this.headEl.append(this.headLeftEl, this.readoutEl);

      const stageEl = element('div', 'lg-gm-stage');
      const canvasEl = element('div', 'lg-gm-canvas');
      this.svgEl = shape('svg', {
        class: 'lg-gm-svg',
        viewBox: `0 0 ${VW} ${VH}`,
        preserveAspectRatio: 'xMidYMid meet',
        role: 'img',
        'aria-label': '几何与运动图形',
      });
      this.chipsEl = element('div', 'lg-gm-chips');
      canvasEl.append(this.svgEl, this.chipsEl);
      stageEl.append(canvasEl);
      this.captionEl = element('div', 'lg-gm-caption');
      this.root.append(this.headEl, stageEl, this.captionEl);

      const defsEl = arrowDefs(
        (Object.entries(TONE) as Array<[GmTone, GmPalette]>).map(
          ([k, v]) => [this.arrowId(k), v.stroke] as const,
        ),
        { width: 6, height: 6, refX: 7.5, refY: 5 },
      );
      this.bgLayer = shape('g', { class: 'lg-gm-layer-bg' });
      this.ghostLayer = shape('g', { class: 'lg-gm-layer-ghost' });
      this.mainLayer = shape('g', { class: 'lg-gm-layer-main' });
      this.fgLayer = shape('g', { class: 'lg-gm-layer-fg' });
      this.svgEl.append(defsEl, this.bgLayer, this.ghostLayer, this.mainLayer, this.fgLayer);
      this.drawGrid();

      TeachPaper.mount(holder, this.root);
      this.call = this.buildCommands();
      this.render();
    }

    private buildCommands(): TeachCall {
      return TeachPaper.commands('geo-motion', {
        'scene.load': (v) => this.cmdLoad(v),
        'scene.set': (v) => this.cmdLoad(v),
        'scene.sweep': (v, hurry) => this.cmdSweep(v, hurry),
        'scene.assemble': (v, hurry) => this.cmdAssemble(v, hurry),
        'scene.brace': (v, hurry) => this.cmdBrace(v, hurry),
        'scene.foldCompare': (v, hurry) => this.cmdFoldCompare(v, hurry),
        'scene.run': (v, hurry) => this.cmdRun(v, hurry),
        'point.highlight': (v) => this.cmdHighlight(v),
        'point.spotlight': (v) => this.cmdSpotlight(v),
        'point.clear': () => this.cmdClearPoint(),
        'positions.rect': (v) => this.cmdRect(v),
      });
    }

    private arrowId(toneKey: GmTone): string {
      return `lg-gm-${this.uid}-arr-${toneKey}`;
    }

    private drawGrid(): void {
      this.bgLayer.replaceChildren();
      for (let x = 32; x < VW; x += 32) {
        this.bgLayer.append(
          shape('line', { class: 'lg-gm-grid-line', x1: x, y1: 0, x2: x, y2: VH }),
        );
      }
      for (let y = 32; y < VH; y += 32) {
        this.bgLayer.append(
          shape('line', { class: 'lg-gm-grid-line', x1: 0, y1: y, x2: VW, y2: y }),
        );
      }
    }

    override stop(): void {
      this.animToken += 1;
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (this.animResolve !== null) {
        const done = this.animResolve;
        this.animResolve = null;
        done();
      }
    }

    private animate(
      durationMs: number,
      hurry: boolean,
      onFrame: (rawT: number) => void,
      onDone?: () => void,
    ): Promise<void> {
      this.stop();
      if (hurry || durationMs <= 0) {
        onFrame(1);
        onDone?.();
        return Promise.resolve();
      }
      const token = this.animToken;
      return new Promise((resolve) => {
        this.animResolve = resolve;
        const start = performance.now();
        const step = (now: number): void => {
          if (token !== this.animToken || !this.root.isConnected) {
            this.rafId = null;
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
          if (this.animResolve === resolve) this.animResolve = null;
          onDone?.();
          resolve();
        };
        this.rafId = requestAnimationFrame(step);
      });
    }

    override fit(view: LessonSize | null): LessonSize | null {
      this.viewLimits = TeachPaper.view(view);
      TeachPaper.fitScale(this.root, '--lg-gm-k', this.viewLimits, MIN_K);
      return null;
    }

    override getState(): GmState {
      return util.clone(this.state);
    }

    override setState(snapshot: unknown): void {
      this.stop();
      this.state = {
        ...defaultState(),
        ...(util.clone(record(snapshot)) as unknown as Partial<GmState>),
      };
      this.render();
    }

    private cue(name: LessonSoundCueKind): void {
      if (!this.practiceMode) Sound.cue(name);
    }

    private registerTarget(id: string, svgGroup: Element | null, chipEl: HTMLElement | null): void {
      if (id === '') return;
      if (svgGroup !== null) {
        const boundSvg = this.idElements.get(id) === svgGroup;
        svgGroup.classList.add('lg-gm-item');
        svgGroup.setAttribute('data-id', id);
        if (!boundSvg) svgGroup.addEventListener('click', () => this.onTap(id));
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

    private onTap(id: string): void {
      this.cue('tick');
      this.emit({ name: 'scene.tap', id });
    }

    private addChip(opts: ChipOpts): HTMLElement {
      const chip = element('div', 'lg-gm-chip');
      chip.style.left = `${clamp((opts.x / VW) * 100, 6, 94).toFixed(2)}%`;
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

    private syncChrome(): void {
      const hasTitle = this.state.title !== '';
      const hasBadge = this.state.badge !== '';
      const hasLeft = hasTitle || hasBadge;
      const hasReadout = this.readoutEl.childNodes.length > 0;
      const show = (el: HTMLElement, visible: boolean): void => {
        el.style.display = visible ? '' : 'none';
      };
      show(this.titleEl, hasTitle);
      show(this.badgeEl, hasBadge);
      show(this.headLeftEl, hasLeft);
      show(this.headEl, hasLeft || hasReadout);
      this.headEl.dataset['onlyReadout'] = !hasLeft && hasReadout ? 'true' : 'false';
      show(this.captionEl, this.captionEl.childNodes.length > 0);
    }

    private writeRichEl(el: HTMLElement, content: unknown): void {
      el.replaceChildren();
      if (content !== undefined && content !== null && content !== '') writeMath(el, content);
    }

    private updateChrome(): boolean {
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

    private syncChromeVisibility(): boolean {
      const prevHead = this.headEl.style.display !== 'none';
      const prevCap = this.captionEl.style.display !== 'none';
      if (!this.updateChrome()) return false;
      this.syncChrome();
      return (
        (this.headEl.style.display !== 'none') !== prevHead ||
        (this.captionEl.style.display !== 'none') !== prevCap
      );
    }

    private applyPointAnnotations(): void {
      const hiSet = new Set(this.state.highlighted);
      const spSet = new Set(this.state.spotlighted);
      const hasSpotlight = spSet.size > 0;
      const applyEl = (el: Element, id: string): void => {
        if (hiSet.has(id)) el.setAttribute('data-highlighted', 'true');
        else el.removeAttribute('data-highlighted');
        if (spSet.has(id)) el.setAttribute('data-spotlight', 'true');
        else el.removeAttribute('data-spotlight');
        if (hasSpotlight && !spSet.has(id)) el.setAttribute('data-dimmed', 'true');
        else el.removeAttribute('data-dimmed');
      };
      for (const [id, el] of this.idElements) applyEl(el, id);
      for (const [id, el] of this.chipElements) applyEl(el, id);
    }

    private render(animating = false): void {
      const chromeResized = this.syncChromeVisibility();

      this.ghostLayer.replaceChildren();
      this.mainLayer.replaceChildren();
      this.fgLayer.replaceChildren();
      this.chipsEl.replaceChildren();
      this.idElements.clear();
      this.chipElements.clear();

      const ctx: RenderCtx = {
        ghostLayer: this.ghostLayer,
        mainLayer: this.mainLayer,
        fgLayer: this.fgLayer,
        state: this.state,
        currentOffset: this.currentOffset,
        arrowId: (tone) => this.arrowId(tone),
        addChip: (opts) => this.addChip(opts),
        registerTarget: (id, svgG, chip) => this.registerTarget(id, svgG, chip),
      };

      if (this.state.kind === 'angle') renderAngleScene(ctx);
      else if (this.state.kind === 'splice') renderSpliceScene(ctx);
      else if (this.state.kind === 'compare') renderCompareScene(ctx);
      else renderTrackScene(ctx);

      this.applyPointAnnotations();
      if (this.viewLimits !== null && (!animating || chromeResized)) {
        TeachPaper.fitScale(this.root, '--lg-gm-k', this.viewLimits, MIN_K);
      }
    }

    /* ---------------- Command Handlers ---------------- */

    private applyMetaPatch(opts: Readonly<Record<string, unknown>>): void {
      if (opts['title'] !== undefined) this.state.title = text(opts['title']);
      if (opts['badge'] !== undefined) this.state.badge = text(opts['badge']);
      if (opts['caption'] !== undefined) this.state.caption = opts['caption'];
    }

    private cmdLoad(value: unknown): void {
      this.stop();
      this.state = parseSceneInto(this.state, value);
      this.render();
      this.cue('pop');
    }

    private mergeSweepGhosts(
      opts: Readonly<Record<string, unknown>>,
      prevGhosts: readonly GmGhost[],
      keepGhosts: boolean,
      baseDeg: number,
    ): GmGhost[] {
      if (opts['ghosts'] === undefined) {
        if (keepGhosts) this.state.ghosts = [...prevGhosts];
        return [];
      }
      const seen = new Set(prevGhosts.map((g) => g.id));
      const parsed: GmGhost[] = util.list(opts['ghosts']).map((item, idx) => {
        const g = record(item);
        const colorIdx = prevGhosts.length + idx;
        return {
          id: text(g['id']) || `ghost-${colorIdx}`,
          deg: numOf(g['deg'], 30),
          label: text(g['label']),
          tone: toneOf(g['tone'], colorIdx % 2 === 0 ? 'teal' : 'amber'),
          arcFromDeg:
            g['arcFromDeg'] !== undefined && g['arcFromDeg'] !== null
              ? numOf(g['arcFromDeg'], baseDeg)
              : baseDeg,
          arcLabel: g['arcLabel'] ?? '',
          revealed: false,
          progress: 0,
          justPopped: false,
          revealStartT: null,
        };
      });
      if (!keepGhosts) {
        this.state.ghosts = parsed;
        return parsed;
      }
      const added = parsed.filter((g) => !seen.has(g.id));
      this.state.ghosts = [...prevGhosts, ...added];
      return added;
    }

    private advanceStaticGhost(
      gh: GmGhost,
      idx: number,
      count: number,
      frame: { readonly rawT: number; readonly hurry: boolean },
    ): void {
      const start = 0.04 + (idx / count) * 0.45;
      const dur = Math.max(0.32, (0.9 - start) / Math.max(1, count - idx));
      if (!gh.revealed && (frame.rawT >= start || frame.rawT >= 0.99)) {
        gh.revealed = true;
        gh.revealStartT = frame.rawT;
        gh.justPopped = !frame.hurry;
        if (!frame.hurry) this.cue('tick');
      } else {
        gh.justPopped = false;
      }
      if (gh.revealed) gh.progress = frame.hurry ? 1 : clamp01((frame.rawT - start) / dur);
    }

    private advanceMovingGhost(
      gh: GmGhost,
      idx: number,
      frame: {
        readonly rawT: number;
        readonly minSweep: number;
        readonly maxSweep: number;
        readonly hurry: boolean;
      },
    ): void {
      if (!gh.revealed) {
        const passed = gh.deg >= frame.minSweep - 1 && gh.deg <= frame.maxSweep + 1;
        if (passed || frame.rawT >= 0.48 + idx * 0.2 || frame.rawT >= 0.99) {
          gh.revealed = true;
          gh.revealStartT = frame.rawT;
          gh.justPopped = !frame.hurry;
          if (!frame.hurry) this.cue('tick');
        }
      } else {
        gh.justPopped = false;
      }
      if (gh.revealed)
        gh.progress = frame.hurry
          ? 1
          : clamp01((frame.rawT - (gh.revealStartT ?? frame.rawT)) / 0.24);
    }

    private updateSweepGhosts(
      newGhosts: readonly GmGhost[],
      frame: {
        readonly rawT: number;
        readonly fromDeg: number;
        readonly curDeg: number;
        readonly isStatic: boolean;
        readonly hurry: boolean;
      },
    ): void {
      const count = Math.max(1, newGhosts.length);
      const minSweep = Math.min(frame.fromDeg, frame.curDeg);
      const maxSweep = Math.max(frame.fromDeg, frame.curDeg);
      newGhosts.forEach((gh, idx) => {
        if (frame.isStatic) this.advanceStaticGhost(gh, idx, count, frame);
        else
          this.advanceMovingGhost(gh, idx, {
            rawT: frame.rawT,
            minSweep,
            maxSweep,
            hurry: frame.hurry,
          });
      });
    }

    private applySceneHeader(opts: Readonly<Record<string, unknown>>, toneFallback: GmTone): void {
      this.applyMetaPatch(opts);
      if (opts['readout'] !== undefined) this.state.readout = opts['readout'];
      if (opts['readoutTone'] !== undefined) {
        this.state.readoutTone = toneOf(opts['readoutTone'], toneFallback);
      }
    }

    private cloneSettledGhosts(): GmGhost[] {
      return this.state.ghosts.map((g) => ({
        ...g,
        revealed: true,
        progress: 1,
        justPopped: false,
        revealStartT: null,
      }));
    }

    private prepareSweepState(opts: Readonly<Record<string, unknown>>): {
      readonly ray: GmRay | undefined;
      readonly prevGhosts: GmGhost[];
      readonly prevArc: GmSweepArc | null;
      readonly keepGhosts: boolean;
    } {
      const keepGhosts = opts['keepGhosts'] === true && this.state.kind === 'angle';
      const prevGhosts = keepGhosts ? this.cloneSettledGhosts() : [];
      const prevArc = keepGhosts ? this.state.sweepArc : null;
      const reload = this.state.kind !== 'angle' || (opts['rays'] ?? opts['vertex']) !== undefined;
      if (reload) this.state = parseSceneInto(this.state, { ...opts, kind: 'angle' });
      this.applyMetaPatch(opts);
      const rayId = text(opts['rayId']);
      const ray =
        (rayId !== '' ? this.state.rays.find((r) => r.id === rayId) : undefined) ??
        this.state.rays.at(-1);
      return { ray, prevGhosts, prevArc, keepGhosts };
    }

    private finalizeSweep(opts: Readonly<Record<string, unknown>>, hurry: boolean): void {
      for (const gh of this.state.ghosts) {
        gh.revealed = true;
        gh.progress = 1;
        gh.justPopped = false;
        gh.revealStartT = null;
      }
      if (opts['finalReadout'] !== undefined) this.state.readout = opts['finalReadout'];
      this.render();
      if (!hurry) this.cue('pop');
    }

    private defaultSweepTone(ray: GmRay, prevArc: GmSweepArc | null): GmTone {
      if (prevArc !== null) return prevArc.tone;
      return ray.tone === 'ink' ? 'blue' : ray.tone;
    }

    private resolveSweepConfig(
      opts: Readonly<Record<string, unknown>>,
      ray: GmRay,
      prevArc: GmSweepArc | null,
    ): {
      readonly fromDeg: number;
      readonly toDeg: number;
      readonly baseDeg: number;
      readonly arcTone: GmTone;
      readonly arcRadius: number;
      readonly arcLabelTpl: unknown;
      readonly liveTpl: string;
    } {
      const fromDeg = numOf(opts['fromDeg'], ray.deg);
      const toDeg = opts['toDeg'] !== undefined ? numOf(opts['toDeg'], fromDeg) : fromDeg + 90;
      const liveTpl =
        typeof opts['liveReadout'] === 'string' ? opts['liveReadout'] : '当前夹角 $= {deg}^\\circ$';
      return {
        fromDeg,
        toDeg,
        baseDeg: numOf(opts['baseDeg'], this.state.rays[0]?.deg ?? 0),
        arcTone: toneOf(opts['tone'], this.defaultSweepTone(ray, prevArc)),
        arcRadius: numOf(opts['arcRadius'], prevArc?.radius ?? 54),
        arcLabelTpl: opts['arcLabel'] ?? prevArc?.arcLabel,
        liveTpl,
      };
    }

    private cmdSweep(value: unknown, hurry: boolean): Promise<void> {
      const opts = record(value);
      const { ray, prevGhosts, prevArc, keepGhosts } = this.prepareSweepState(opts);
      if (ray === undefined) return Promise.resolve();
      const cfg = this.resolveSweepConfig(opts, ray, prevArc);
      const newGhosts = this.mergeSweepGhosts(opts, prevGhosts, keepGhosts, cfg.baseDeg);
      const isStatic = Math.abs(cfg.toDeg - cfg.fromDeg) < 0.5;
      let hitRightAngle = isStatic;

      this.cue('move');
      return this.animate(
        numOf(opts['duration'], 1300),
        hurry,
        (rawT) => {
          const curDeg = lerp(cfg.fromDeg, cfg.toDeg, easeInOut(rawT));
          ray.deg = curDeg;
          const span = Math.abs(curDeg - cfg.baseDeg);
          this.state.sweepArc = {
            fromDeg: cfg.baseDeg,
            toDeg: curDeg,
            radius: cfg.arcRadius,
            tone: cfg.arcTone,
            arcLabel: cfg.arcLabelTpl ?? `${fmt(span, 0)}°`,
            rightAngleAt: opts['rightAngleAt'] !== false,
          };
          this.state.readout = cfg.liveTpl.replace('{deg}', fmt(span, 0));
          this.state.readoutTone = Math.abs(span - 90) < 1 ? 'good' : cfg.arcTone;
          if (!hitRightAngle && Math.abs(span - 90) < 1.2 && rawT > 0.05) {
            hitRightAngle = true;
            if (!hurry) this.cue('tick');
          }
          this.updateSweepGhosts(newGhosts, {
            rawT,
            fromDeg: cfg.fromDeg,
            curDeg,
            isStatic,
            hurry,
          });
          this.render(true);
        },
        () => this.finalizeSweep(opts, hurry),
      );
    }

    private cmdAssemble(value: unknown, hurry: boolean): Promise<void> {
      const opts = record(value);
      if (this.state.kind !== 'splice' || opts['pieces'] !== undefined) {
        this.state = parseSceneInto(this.state, { ...opts, kind: 'splice', assembled: false });
      }
      this.applySceneHeader(opts, 'blue');
      this.state.assembled = false;
      this.state.justSnapped = false;
      this.state.assembleProgress = 0;
      this.render();
      this.cue('move');
      return this.animate(
        numOf(opts['duration'], 950),
        hurry,
        (rawT) => {
          this.state.assembleProgress = rawT;
          this.render(true);
        },
        () => {
          this.state.assembled = true;
          this.state.assembleProgress = 1;
          this.state.justSnapped = !hurry;
          this.render();
          this.state.justSnapped = false;
          if (!hurry) this.cue('merge');
        },
      );
    }

    private cmdBrace(value: unknown, hurry: boolean): Promise<void> {
      const opts = record(value);
      if (this.state.kind !== 'splice' && opts['pieces'] !== undefined) {
        this.state = parseSceneInto(this.state, { ...opts, kind: 'splice', assembled: true });
      }
      this.applySceneHeader(opts, 'good');
      if (opts['braces'] !== undefined) this.state.braces = parseBraces(opts['braces']);
      this.state.braceProgress = 0;
      this.cue('branch');
      return this.animate(
        numOf(opts['duration'], 680),
        hurry,
        (rawT) => {
          this.state.braceProgress = rawT;
          this.render(true);
        },
        () => {
          this.state.braceProgress = 1;
          this.render();
          if (!hurry) this.cue('pop');
        },
      );
    }

    private cmdFoldCompare(value: unknown, hurry: boolean): Promise<void> {
      const opts = record(value);
      if (
        this.state.kind !== 'compare' ||
        opts['cases'] !== undefined ||
        opts['refLen'] !== undefined
      ) {
        this.state = parseSceneInto(this.state, { ...opts, kind: 'compare', folded: false });
      }
      this.applySceneHeader(opts, 'good');
      if (opts['gapBracket'] !== undefined && opts['gapBracket'] !== null) {
        this.state.gapBracket = record(opts['gapBracket']);
      }
      this.state.activeCase = text(opts['activeCase']) || null;
      this.state.showBracket = opts['showBracket'] !== false;
      this.cue('move');
      return this.animate(
        numOf(opts['duration'], 1200),
        hurry,
        (rawT) => {
          this.state.foldProgress = rawT;
          this.render(true);
        },
        () => {
          this.state.folded = true;
          this.state.foldProgress = 1;
          this.render();
          if (!hurry) this.cue('merge');
        },
      );
    }

    private mergeRunFreezes(
      opts: Readonly<Record<string, unknown>>,
      prevStamped: readonly GmFreeze[],
      keepFreezes: boolean,
    ): void {
      if (opts['freezes'] !== undefined) {
        const seen = new Set(prevStamped.map((f) => f.id));
        const incoming: GmFreeze[] = util.list(opts['freezes']).map((item, idx) => {
          const f = record(item);
          const colorIdx = prevStamped.length + idx;
          return {
            id: text(f['id']) || `freeze-${colorIdx}`,
            t: numOf(f['t'], 0),
            label: f['label'] ?? '',
            tag: text(f['tag']),
            pos: f['pos'] !== undefined && f['pos'] !== null ? numOf(f['pos'], 0) : null,
            tone: toneOf(f['tone'], colorIdx % 2 === 0 ? 'good' : 'amber'),
            stamped: false,
            justStamped: false,
          };
        });
        this.state.freezes = keepFreezes
          ? [...prevStamped, ...incoming.filter((f) => !seen.has(f.id))]
          : incoming;
      } else if (keepFreezes) {
        this.state.freezes = [...prevStamped];
      } else {
        for (const f of this.state.freezes) {
          f.stamped = false;
          f.justStamped = false;
        }
      }
    }

    private updateRunReadout(opts: Readonly<Record<string, unknown>>, tCur: number): void {
      if (opts['hideClock'] === true) {
        this.state.readout = opts['readout'] ?? '';
        this.state.readoutTone = toneOf(opts['readoutTone'], 'blue');
        return;
      }
      if (this.state.liveDist && this.state.movers.length >= 2) {
        const p0 = evalMover(
          this.state.movers[0],
          tCur,
          this.state.shape,
          this.state.trackLength,
        ).pos;
        const p1 = evalMover(
          this.state.movers[1],
          tCur,
          this.state.shape,
          this.state.trackLength,
        ).pos;
        const dist = trackDistance(p0, p1, this.state.shape, this.state.trackLength);
        this.state.readout = `$t = ${fmt(tCur, 1)}\\text{ ${this.state.timeUnit}}$ · 相距 $${fmt(dist, 0)}\\text{ ${this.state.trackUnit}}$`;
        this.state.readoutTone = dist < this.state.trackLength * 0.025 ? 'good' : 'blue';
        return;
      }
      this.state.readout = `$t = ${fmt(tCur, 1)}\\text{ ${this.state.timeUnit}}$`;
      this.state.readoutTone = 'blue';
    }

    private shouldReloadTrack(opts: Readonly<Record<string, unknown>>): boolean {
      if (this.state.kind !== 'track') return true;
      return (opts['shape'] ?? opts['length'] ?? opts['trackLength']) !== undefined;
    }

    private prepareRunState(opts: Readonly<Record<string, unknown>>): void {
      const keepFreezes = opts['keepFreezes'] === true && this.state.kind === 'track';
      const prevStamped = keepFreezes
        ? this.state.freezes
            .filter((f) => f.stamped)
            .map((f) => ({ ...f, stamped: true, justStamped: false }))
        : [];
      const prevTrailStart = keepFreezes ? this.state.trailStart : null;
      if (this.shouldReloadTrack(opts))
        this.state = parseSceneInto(this.state, { ...opts, kind: 'track' });
      this.applyMetaPatch(opts);
      if (opts['movers'] !== undefined) this.state.movers = parseMoversList(opts['movers']);
      this.mergeRunFreezes(opts, prevStamped, keepFreezes);
      if (opts['tStart'] !== undefined) this.state.tStart = numOf(opts['tStart'], 0);
      if (opts['tEnd'] !== undefined) this.state.tEnd = numOf(opts['tEnd'], 10);
      if (opts['liveDist'] !== undefined) this.state.liveDist = opts['liveDist'] !== false;
      this.state.trailStart =
        prevTrailStart !== null ? Math.min(prevTrailStart, this.state.tStart) : this.state.tStart;
    }

    private cmdRun(value: unknown, hurry: boolean): Promise<void> {
      const opts = record(value);
      this.prepareRunState(opts);
      const { tStart, tEnd } = this.state;
      this.cue('move');
      return this.animate(
        numOf(opts['duration'], 2400),
        hurry,
        (rawT) => {
          const tCur = lerp(tStart, tEnd, rawT);
          this.state.tCur = tCur;
          this.currentOffset = rawT * 192;
          for (const f of this.state.freezes) {
            if (!f.stamped && tCur >= f.t - 1e-6) {
              f.stamped = true;
              f.justStamped = !hurry;
              if (!hurry) this.cue('tick');
            } else {
              f.justStamped = false;
            }
          }
          this.updateRunReadout(opts, tCur);
          this.render(true);
        },
        () => {
          this.state.tCur = tEnd;
          for (const f of this.state.freezes) {
            if (tEnd >= f.t - 1e-6) f.stamped = true;
            f.justStamped = false;
          }
          if (opts['finalReadout'] !== undefined) this.state.readout = opts['finalReadout'];
          this.render();
          if (!hurry) this.cue('pop');
        },
      );
    }

    private extractIds(value: unknown): string[] {
      if (Array.isArray(value)) return value.map(text).filter(Boolean);
      if (typeof value === 'string') return value !== '' ? [value] : [];
      const rec = record(value);
      return util
        .list(rec['ids'] ?? rec['id'])
        .map(text)
        .filter(Boolean);
    }

    private cmdHighlight(value: unknown): void {
      const ids = this.extractIds(value);
      this.state.highlighted = ids;
      this.applyPointAnnotations();
      if (ids.length > 0) this.cue('pop');
    }

    private cmdSpotlight(value: unknown): void {
      const ids = this.extractIds(value);
      this.state.spotlighted = ids;
      this.applyPointAnnotations();
      if (ids.length > 0) this.cue('pop');
    }

    private cmdClearPoint(): void {
      this.state.highlighted = [];
      this.state.spotlighted = [];
      this.applyPointAnnotations();
    }

    private cmdRect(value: unknown): TeachRect | null {
      const id = typeof value === 'string' ? value : text(record(value)['id']);
      if (id === '') return TeachPaper.rect(this.root);
      const target = this.idElements.get(id) ?? this.chipElements.get(id) ?? null;
      return TeachPaper.rect(target);
    }
  }

  LessonComponents.register('geo-motion', {
    interfaces: ['scene', 'point', 'positions'],
    fluid: true,
    create: (holder, input, env) => new GeoMotion(holder, input, env),
  });
}
