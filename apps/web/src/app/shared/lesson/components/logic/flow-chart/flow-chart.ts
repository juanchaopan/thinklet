// FlowChart (logic/flow-chart): dynamic flowchart execution & backtracking
// workbench with 60fps SVG path data-ball traversal, loop iteration trace
// strip, and reverse-path deduction with inverse-operation badges and
// candidate validity stamping. Zero dependency on music/.
//
// Interfaces: flow, point, positions.
//   flow.load / flow.set   load flowchart graph and optional initial state
//   flow.run               animate a glowing data ball forward along edges
//   flow.backtrack         animate reverse pulses backward from output to inputs
//   flow.clearTrace        clear trace strip, backtrack cards, overlays & focus
//   point.highlight / point.spotlight / point.clear
//   positions.rect         bounding rect of any node, edge, strip, card or root
// Events: { name: 'flow.tap', id }.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  type FlowNodeKind = 'start' | 'op' | 'cond' | 'end';
  type FlowBranch = '' | 'yes' | 'no' | 'loop';
  type FlowBend = '' | 'top' | 'bottom' | 'left' | 'right';
  type FlowVerdict = '' | 'yes' | 'no';
  type FlowMode = '' | 'run' | 'rev';
  type FlowContent = string | { readonly tex: string } | { readonly text: string };

  interface FlowNode {
    readonly id: string;
    readonly kind: FlowNodeKind;
    readonly col: number;
    readonly row: number;
    readonly label: FlowContent;
    readonly sub: FlowContent;
    readonly inverse: string;
    readonly tone: string;
  }

  interface FlowEdge {
    readonly id: string;
    readonly from: string;
    readonly to: string;
    readonly label: FlowContent;
    readonly branch: FlowBranch;
    readonly bend: FlowBend;
    readonly tone: string;
  }

  interface FlowTraceItem {
    readonly id: string;
    readonly roundLabel: string;
    readonly text: FlowContent;
    readonly verdict: FlowVerdict;
  }

  interface FlowBacktrackCard {
    readonly id: string;
    readonly label: string;
    readonly result: FlowContent;
    readonly valid: boolean;
    readonly checkNote: string;
    readonly chain: string;
  }

  interface FlowBall {
    readonly nodeId: string;
    readonly value: FlowContent;
    readonly mode: 'run' | 'rev';
  }

  interface FlowState {
    title: string;
    badge: string;
    mode: FlowMode;
    nodes: FlowNode[];
    edges: FlowEdge[];
    trace: FlowTraceItem[];
    backtrack: FlowBacktrackCard[];
    litNodes: string[];
    revNodes: string[];
    validNodes: string[];
    edgeStates: Record<string, string>;
    verdicts: Record<string, 'yes' | 'no'>;
    inverses: Record<string, string>;
    ball: FlowBall | null;
    caption: string;
    highlighted: string[];
    spotlighted: string[];
  }

  interface FlowRunStep {
    readonly edgeId: string;
    readonly toNode: string;
    readonly value: FlowContent | undefined;
    readonly verdict: FlowVerdict;
    readonly roundLabel: string;
    readonly traceText: FlowContent;
  }

  interface FlowBacktrackStep {
    readonly edgeId: string;
    readonly fromNode: string;
    readonly inverseLabel: string;
    readonly value: FlowContent | undefined;
  }

  interface FlowBacktrackPath {
    readonly id: string;
    readonly explicitId: string;
    readonly label: string;
    readonly valid: boolean;
    readonly checkNote: string;
    readonly result: FlowContent;
    readonly chain: string;
    readonly edges: FlowBacktrackStep[];
  }

  interface Point2D {
    readonly x: number;
    readonly y: number;
  }

  interface StageBounds {
    readonly minL: number;
    readonly maxR: number;
    readonly minT: number;
    readonly maxB: number;
  }

  interface BendSlots {
    top: number;
    bottom: number;
    left: number;
    right: number;
  }

  interface EdgeGeom {
    readonly d: string;
    readonly lx: number;
    readonly ly: number;
  }

  interface RouteContext {
    readonly boxes: ReadonlyMap<string, LessonAnimBox>;
    readonly nodes: readonly FlowNode[];
    readonly bounds: StageBounds;
    readonly slots: BendSlots;
    readonly k: number;
  }

  interface EdgeVisual {
    readonly cls: string;
    readonly marker: string;
  }

  const MIN_FLOW_K = 0.64;
  const DEFAULT_STEP_MS = 460;
  const DEFAULT_REV_STEP_MS = 320;
  const SAFE_MATH_ASCII = /^[0-9a-zA-Z+\-*/=<>().^_{}\\| ,!?]+$/;
  const MATH_SIGNAL = /[\\^_=<>+\-*/]/;

  const util = LessonComponents.util;
  const { element, shape, text, record, write, writeMath } = TeachPaper;
  const { easeInOut, px, stageScale, measureIn, arrowDefs } = AnimKit;

  let instanceSeq = 0;

  /** Renders text or KaTeX math safely without feeding unsupported Unicode symbols to KaTeX. */
  const renderFlowLabel = (into: Element, raw: FlowContent | undefined): void => {
    if (raw === undefined || raw === '') return;
    if (typeof raw === 'object') {
      writeMath(into, raw);
      return;
    }
    if (raw.includes('$')) {
      write(into, raw);
      return;
    }
    if (SAFE_MATH_ASCII.test(raw) && MATH_SIGNAL.test(raw)) {
      writeMath(into, raw);
      return;
    }
    write(into, raw);
  };

  /** Extracts plain display text from a FlowContent value for trace chain formatting. */
  const contentText = (content: FlowContent | undefined): string => {
    if (content === undefined) return '';
    if (typeof content === 'string') return content;
    return 'tex' in content ? content.tex : content.text;
  };

  const readFlowContent = (raw: unknown): FlowContent => {
    if (typeof raw !== 'object' || raw === null) return text(raw);
    const entry = record(raw);
    if (text(entry['tex']) !== '') return { tex: text(entry['tex']) };
    return text(entry['text']) !== '' ? { text: text(entry['text']) } : '';
  };

  const finiteOr = (raw: unknown, fallback: number): number => {
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
  };

  const asVerdict = (raw: unknown): FlowVerdict => {
    const s = text(raw);
    return s === 'yes' || s === 'no' ? s : '';
  };

  const parseNode = (raw: unknown): FlowNode => {
    const obj = record(raw);
    const kindRaw = text(obj['kind']);
    const kind: FlowNodeKind =
      kindRaw === 'start' || kindRaw === 'op' || kindRaw === 'cond' || kindRaw === 'end'
        ? kindRaw
        : 'op';
    return {
      id: text(obj['id']),
      kind,
      col: finiteOr(obj['col'], 0),
      row: finiteOr(obj['row'], 0),
      label: readFlowContent(obj['label']),
      sub: readFlowContent(obj['sub']),
      inverse: text(obj['inverse']),
      tone: text(obj['tone']),
    };
  };

  const parseEdge = (raw: unknown): FlowEdge => {
    const obj = record(raw);
    const branchRaw = text(obj['branch']);
    const branch: FlowBranch =
      branchRaw === 'yes' || branchRaw === 'no' || branchRaw === 'loop' ? branchRaw : '';
    const bendRaw = text(obj['bend']);
    const bend: FlowBend =
      bendRaw === 'top' || bendRaw === 'bottom' || bendRaw === 'left' || bendRaw === 'right'
        ? bendRaw
        : '';
    return {
      id: text(obj['id']),
      from: text(obj['from']),
      to: text(obj['to']),
      label: readFlowContent(obj['label']),
      branch,
      bend,
      tone: text(obj['tone']),
    };
  };

  const parseTrace = (raw: unknown): FlowTraceItem => {
    const obj = record(raw);
    return {
      id: text(obj['id']),
      roundLabel: text(obj['roundLabel']),
      text: readFlowContent(obj['text']),
      verdict: asVerdict(obj['verdict']),
    };
  };

  const parseBacktrackCard = (raw: unknown): FlowBacktrackCard => {
    const obj = record(raw);
    return {
      id: text(obj['id']),
      label: text(obj['label']),
      result: readFlowContent(obj['result']),
      valid: obj['valid'] === true,
      checkNote: text(obj['checkNote']),
      chain: text(obj['chain']),
    };
  };

  const parseStringMap = (raw: unknown, nonEmpty = false): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(record(raw))) {
      const s = text(v);
      if (!nonEmpty || s !== '') out[k] = s;
    }
    return out;
  };

  const parseVerdictMap = (raw: unknown): Record<string, 'yes' | 'no'> => {
    const out: Record<string, 'yes' | 'no'> = {};
    for (const [k, v] of Object.entries(record(raw))) {
      const s = asVerdict(v);
      if (s !== '') out[k] = s;
    }
    return out;
  };

  const parseBall = (raw: unknown): FlowBall | null => {
    if (raw === null || typeof raw !== 'object') return null;
    const obj = record(raw);
    return {
      nodeId: text(obj['nodeId']),
      value: readFlowContent(obj['value']),
      mode: text(obj['mode']) === 'rev' ? 'rev' : 'run',
    };
  };

  const initFlowState = (raw: unknown): FlowState => {
    const src = record(raw);
    const modeRaw = text(src['mode']);
    const mode: FlowMode = modeRaw === 'run' || modeRaw === 'rev' ? modeRaw : '';
    return {
      title: text(src['title']),
      badge: text(src['badge']),
      mode,
      nodes: util.list(src['nodes']).map(parseNode),
      edges: util.list(src['edges']).map(parseEdge),
      trace: util.list(src['trace'] ?? src['traces']).map(parseTrace),
      backtrack: util.list(src['backtrack']).map(parseBacktrackCard),
      litNodes: util.list(src['litNodes']).map(text).filter(Boolean),
      revNodes: util.list(src['revNodes']).map(text).filter(Boolean),
      validNodes: util.list(src['validNodes']).map(text).filter(Boolean),
      edgeStates: parseStringMap(src['edgeStates']),
      verdicts: parseVerdictMap(src['verdicts']),
      inverses: parseStringMap(src['inverses'], true),
      ball: parseBall(src['ball']),
      caption: text(src['caption']),
      highlighted: util.list(src['highlighted']).map(text).filter(Boolean),
      spotlighted: util.list(src['spotlighted']).map(text).filter(Boolean),
    };
  };

  const pushUnique = (arr: string[], id: string): void => {
    if (id !== '' && !arr.includes(id)) arr.push(id);
  };

  const fmt = (n: number): string => n.toFixed(1);

  /** Formats one rounded corner segment inside an orthogonal polyline path. */
  const cornerSegment = (prev: Point2D, curr: Point2D, next: Point2D, radius: number): string => {
    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const len1 = Math.hypot(dx1, dy1);
    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    const len2 = Math.hypot(dx2, dy2);
    const r = Math.min(radius, len1 * 0.45, len2 * 0.45);
    if (r < 1) return ` L ${fmt(curr.x)} ${fmt(curr.y)}`;
    const ax = curr.x - (dx1 / len1) * r;
    const ay = curr.y - (dy1 / len1) * r;
    const bx = curr.x + (dx2 / len2) * r;
    const by = curr.y + (dy2 / len2) * r;
    return ` L ${fmt(ax)} ${fmt(ay)} Q ${fmt(curr.x)} ${fmt(curr.y)} ${fmt(bx)} ${fmt(by)}`;
  };

  /** Builds a rounded-corner orthogonal polyline SVG path from an array of points. */
  const roundedOrthoPath = (pts: readonly Point2D[], radius: number): string => {
    if (pts.length < 2) return '';
    let d = `M ${fmt(pts[0].x)} ${fmt(pts[0].y)}`;
    for (let i = 1; i < pts.length - 1; i += 1) {
      d += cornerSegment(pts[i - 1], pts[i], pts[i + 1], radius);
    }
    const end = pts[pts.length - 1];
    return `${d} L ${fmt(end.x)} ${fmt(end.y)}`;
  };

  /** Routes a horizontal perimeter loop channel along the top or bottom of the grid. */
  const routeHorizChannel = (
    bend: 'top' | 'bottom',
    a: LessonAnimBox,
    b: LessonAnimBox,
    ctx: RouteContext,
  ): EdgeGeom => {
    const isBottom = bend === 'bottom';
    const slot = ctx.slots[bend];
    ctx.slots[bend] += 1;
    const offset = Math.max(20, 26 * ctx.k) + slot * Math.max(16, 20 * ctx.k);
    const chY = isBottom ? ctx.bounds.maxB + offset : ctx.bounds.minT - offset;
    const pts: Point2D[] = [
      { x: a.cx, y: isBottom ? a.b + 2 : a.t - 2 },
      { x: a.cx, y: chY },
      { x: b.cx, y: chY },
      { x: b.cx, y: isBottom ? b.b + 5 : b.t - 5 },
    ];
    return { d: roundedOrthoPath(pts, Math.max(7, 11 * ctx.k)), lx: (a.cx + b.cx) / 2, ly: chY };
  };

  /** Routes a vertical perimeter loop channel along the left or right of the grid. */
  const routeVertChannel = (
    bend: 'left' | 'right',
    a: LessonAnimBox,
    b: LessonAnimBox,
    ctx: RouteContext,
  ): EdgeGeom => {
    const isRight = bend === 'right';
    const slot = ctx.slots[bend];
    ctx.slots[bend] += 1;
    const offset = Math.max(18, 24 * ctx.k) + slot * Math.max(14, 18 * ctx.k);
    const chX = isRight ? ctx.bounds.maxR + offset : ctx.bounds.minL - offset;
    const pts: Point2D[] = [
      { x: isRight ? a.r + 2 : a.l - 2, y: a.cy },
      { x: chX, y: a.cy },
      { x: chX, y: b.cy },
      { x: isRight ? b.r + 5 : b.l - 5, y: b.cy },
    ];
    return { d: roundedOrthoPath(pts, Math.max(7, 11 * ctx.k)), lx: chX, ly: (a.cy + b.cy) / 2 };
  };

  /** Routes a diamond branch elbow, end-capsule convergence, or smooth S-curve. */
  const routeCrossRowEdge = (
    ends: { fromNode: FlowNode; toNode: FlowNode },
    a: LessonAnimBox,
    b: LessonAnimBox,
    k: number,
  ): EdgeGeom => {
    const cornerR = Math.max(7, 11 * k);
    const goingRight = b.cx >= a.cx;
    if (ends.fromNode.kind === 'cond') {
      const sy = b.cy < a.cy ? a.t - 2 : a.b + 2;
      const ex = goingRight ? b.l - 5 : b.r + 5;
      const pts: Point2D[] = [
        { x: a.cx, y: sy },
        { x: a.cx, y: b.cy },
        { x: ex, y: b.cy },
      ];
      return { d: roundedOrthoPath(pts, cornerR), lx: a.cx + (ex - a.cx) * 0.44, ly: b.cy };
    }
    if (ends.toNode.kind === 'end') {
      const fromAbove = a.cy < b.cy;
      const sx = goingRight ? a.r + 2 : a.l - 2;
      const ey = fromAbove ? b.t - 5 : b.b + 5;
      const pts: Point2D[] = [
        { x: sx, y: a.cy },
        { x: b.cx, y: a.cy },
        { x: b.cx, y: ey },
      ];
      const lyOffset = fromAbove ? -Math.max(11, 13 * k) : Math.max(11, 13 * k);
      return { d: roundedOrthoPath(pts, cornerR), lx: (sx + b.cx) / 2, ly: a.cy + lyOffset };
    }
    const sx = goingRight ? a.r + 2 : a.l - 2;
    const ex = goingRight ? b.l - 5 : b.r + 5;
    const midX = (sx + ex) / 2;
    return {
      d: `M ${fmt(sx)} ${fmt(a.cy)} C ${fmt(midX)} ${fmt(a.cy)}, ${fmt(midX)} ${fmt(b.cy)}, ${fmt(ex)} ${fmt(b.cy)}`,
      lx: midX,
      ly: (a.cy + b.cy) / 2,
    };
  };

  /** Determines whether a same-row edge is blocked by an intermediate node. */
  const hasBlockingNode = (
    fromNode: FlowNode,
    toNode: FlowNode,
    nodes: readonly FlowNode[],
  ): boolean => {
    const minC = Math.min(fromNode.col, toNode.col);
    const maxC = Math.max(fromNode.col, toNode.col);
    return nodes.some(
      (n) =>
        n.id !== fromNode.id &&
        n.id !== toNode.id &&
        n.row === fromNode.row &&
        n.col > minC &&
        n.col < maxC,
    );
  };

  const resolveAutoBend = (
    edge: FlowEdge,
    ends: { fromNode: FlowNode; toNode: FlowNode; sameRow: boolean; backward: boolean },
    nodes: readonly FlowNode[],
  ): FlowBend => {
    if (edge.bend !== '') return edge.bend;
    if (edge.branch === 'loop') return 'bottom';
    if (!ends.sameRow) return '';
    return ends.backward || hasBlockingNode(ends.fromNode, ends.toNode, nodes) ? 'bottom' : '';
  };

  const routeStraightEdge = (a: LessonAnimBox, b: LessonAnimBox, k: number): EdgeGeom | null => {
    if (Math.abs(a.cy - b.cy) < 16 && b.cx > a.cx) {
      const x1 = a.r + 2;
      const x2 = Math.max(x1 + 4, b.l - 5);
      const y = (a.cy + b.cy) / 2;
      return {
        d: `M ${fmt(x1)} ${fmt(y)} L ${fmt(x2)} ${fmt(y)}`,
        lx: (x1 + x2) / 2,
        ly: y - Math.max(11, 13 * k),
      };
    }
    if (Math.abs(a.cx - b.cx) < 16) {
      const down = b.cy > a.cy;
      const x = (a.cx + b.cx) / 2;
      const y1 = down ? a.b + 2 : a.t - 2;
      const y2 = down ? b.t - 5 : b.b + 5;
      return {
        d: `M ${fmt(x)} ${fmt(y1)} L ${fmt(x)} ${fmt(y2)}`,
        lx: x + Math.max(16, 20 * k),
        ly: (y1 + y2) / 2,
      };
    }
    return null;
  };

  /** Computes SVG path d and clean label anchor for one flowchart edge. */
  const routeEdge = (
    edge: FlowEdge,
    fromNode: FlowNode,
    toNode: FlowNode,
    ctx: RouteContext,
  ): EdgeGeom | null => {
    const a = ctx.boxes.get(edge.from);
    const b = ctx.boxes.get(edge.to);
    if (!a || !b) return null;

    const bend = resolveAutoBend(
      edge,
      { fromNode, toNode, sameRow: Math.abs(a.cy - b.cy) < 16, backward: b.cx < a.cx },
      ctx.nodes,
    );
    if (bend === 'top' || bend === 'bottom') return routeHorizChannel(bend, a, b, ctx);
    if (bend === 'left' || bend === 'right') return routeVertChannel(bend, a, b, ctx);
    return routeStraightEdge(a, b, ctx.k) ?? routeCrossRowEdge({ fromNode, toNode }, a, b, ctx.k);
  };

  const EDGE_STATE_MAP: Partial<Record<string, readonly [string, string]>> = {
    lit: ['lg-fc-edge-lit', 'lit'],
    yes: ['lg-fc-edge-yes', 'yes'],
    no: ['lg-fc-edge-no', 'no'],
    rev: ['lg-fc-edge-rev', 'rev'],
    'rev-valid': ['lg-fc-edge-rev-valid', 'rev-valid'],
    'rev-invalid': ['lg-fc-edge-rev-invalid', 'rev-invalid'],
  };

  /** Maps edge branch, execution state, and focus flags to CSS classes and arrowhead tone. */
  const resolveEdgeVisual = (edge: FlowEdge, state: FlowState): EdgeVisual => {
    const st = state.edgeStates[edge.id] ?? '';
    const isSpot = state.spotlighted.includes(edge.id);
    const isHi = state.highlighted.includes(edge.id);
    let cls = 'lg-fc-edge';
    let marker = 'default';
    if (edge.branch === 'loop') {
      cls += ' lg-fc-edge-loop';
      marker = 'loop';
    }
    const mapped = EDGE_STATE_MAP[st === '' && isHi ? 'lit' : st];
    if (mapped !== undefined) {
      cls += ` ${mapped[0]}`;
      marker = mapped[1];
    }
    if (isSpot) {
      cls += ' lg-fc-edge-spot';
      marker = 'lit';
    }
    return { cls, marker };
  };

  const resolvePillClass = (edge: FlowEdge, st: string): string => {
    let cls = 'lg-fc-edge-pill';
    if (edge.branch !== '') cls += ` lg-fc-edge-pill-${edge.branch}`;
    if (st === 'lit' || st === 'yes' || st === 'no') cls += ' lg-fc-edge-pill-lit';
    else if (st === 'rev-valid') cls += ' lg-fc-edge-pill-rev-valid';
    else if (st === 'rev-invalid') cls += ' lg-fc-edge-pill-rev-invalid';
    return cls;
  };

  const forwardEdgeState = (edge: FlowEdge | undefined): string => {
    if (edge?.branch === 'yes') return 'yes';
    if (edge?.branch === 'no' || edge?.branch === 'loop') return 'no';
    return 'lit';
  };

  const parseRunStep = (raw: unknown): FlowRunStep => {
    const o = record(raw);
    return {
      edgeId: text(o['edgeId']),
      toNode: text(o['toNode']),
      value: o['value'] !== undefined ? readFlowContent(o['value']) : undefined,
      verdict: asVerdict(o['verdict']),
      roundLabel: text(o['roundLabel']),
      traceText: o['traceText'] !== undefined ? readFlowContent(o['traceText']) : '',
    };
  };

  const parseBacktrackPath = (raw: unknown, idx: number, baseIndex: number): FlowBacktrackPath => {
    const o = record(raw);
    const explicitId = text(o['id']);
    return {
      id: explicitId || `bt-${baseIndex + idx + 1}`,
      explicitId,
      label: text(o['label']),
      valid: o['valid'] === true,
      checkNote: text(o['checkNote']),
      result: readFlowContent(o['result']),
      chain: text(o['chain']),
      edges: util.list(o['edges']).map((eraw) => {
        const eo = record(eraw);
        return {
          edgeId: text(eo['edgeId']),
          fromNode: text(eo['fromNode']),
          inverseLabel: text(eo['inverseLabel']),
          value: eo['value'] !== undefined ? readFlowContent(eo['value']) : undefined,
        };
      }),
    };
  };

  const buildBacktrackChain = (p: FlowBacktrackPath, targetValue: FlowContent): string => {
    if (p.chain !== '') return p.chain;
    const vals = [contentText(targetValue)];
    for (const e of p.edges) {
      const next = contentText(e.value);
      if (next !== '' && next !== vals.at(-1)) vals.push(next);
    }
    return vals.join(' → ');
  };

  /** Spreads same-row inverse badges apart horizontally so adjacent op nodes never collide. */
  const decollideInverseBadges = (
    entries: Array<{ el: HTMLElement; cx: number; top: number; w: number }>,
    stageW: number,
  ): void => {
    if (entries.length <= 1) return;
    entries.sort((a, b) => a.cx - b.cx);
    for (let i = 1; i < entries.length; i += 1) {
      const prev = entries[i - 1];
      const curr = entries[i];
      if (Math.abs(prev.top - curr.top) >= 16) continue;
      const need = prev.w / 2 + curr.w / 2 + 4 - (curr.cx - prev.cx);
      if (need <= 0) continue;
      const shift = need / 2;
      prev.cx = Math.max(prev.w / 2 + 2, prev.cx - shift);
      curr.cx = Math.min(stageW - curr.w / 2 - 2, curr.cx + shift);
      prev.el.style.left = px(prev.cx);
      curr.el.style.left = px(curr.cx);
    }
  };

  class FlowChart extends LessonComponents.Base {
    private readonly uid: number;
    private readonly envQuiet: boolean;
    private inputQuiet: boolean;
    private readonly root: HTMLDivElement;
    private state: FlowState;
    private view: LessonSize | null = null;
    private resizeObserver: ResizeObserver | null = null;
    private drawRaf = 0;
    private rafId = 0;
    private timers: number[] = [];
    private pendingResolvers: Array<() => void> = [];
    private activeTrails: SVGPathElement[] = [];
    private activeBallEl: HTMLDivElement | null = null;
    private animToken = 0;

    private stageEl: HTMLDivElement | null = null;
    private svgEl: SVGSVGElement | null = null;
    private labelsEl: HTMLDivElement | null = null;
    private overlayEl: HTMLDivElement | null = null;
    private readonly nodeEls = new Map<string, HTMLButtonElement>();
    private readonly edgePaths = new Map<string, SVGPathElement>();
    private nodeBoxes = new Map<string, LessonAnimBox>();

    readonly call: TeachCall;

    constructor(host: HTMLElement, input: unknown, env: LessonComponentEnvironment) {
      super();
      this.uid = ++instanceSeq;
      this.envQuiet = record(env)['mode'] === 'practice';
      this.inputQuiet = record(input)['mode'] === 'practice';
      this.root = element('div', 'lg-fc');
      this.state = initFlowState(input);
      this.call = this.createCommands();

      TeachPaper.mount(host, this.root);
      this.root.addEventListener('click', (ev) => this.handleClick(ev));
      if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => {
          if (this.root.isConnected) this.scheduleDraw();
          else ro.disconnect();
        });
        ro.observe(this.root);
        this.resizeObserver = ro;
      }
      void document.fonts.ready.then(() => {
        if (this.root.isConnected) this.scheduleDraw();
      });
      this.render();
    }

    override fit(view: LessonSize | null): LessonSize | null {
      this.view = TeachPaper.view(view);
      TeachPaper.fitScale(this.root, '--lg-fc-k', this.view, MIN_FLOW_K);
      this.drawGeometry();
      return null;
    }

    override stop(): void {
      this.cancelAnim();
      TeachPaper.onDetach(this.root, () => this.resizeObserver?.disconnect());
    }

    override getState(): FlowState {
      return util.clone(this.state);
    }

    override setState(next: unknown): void {
      this.cancelAnim();
      if (next !== null && typeof next === 'object') {
        this.inputQuiet = record(next)['mode'] === 'practice';
        this.state = initFlowState(next);
        this.render();
      }
    }

    private cue(kind: LessonSoundCueKind, hurry: boolean): void {
      if (!hurry && !this.envQuiet && !this.inputQuiet) Sound.cue(kind);
    }

    private createCommands(): TeachCall {
      const idsOf = (v: unknown): string[] => util.list(v).map(text).filter(Boolean);
      const handlers: Record<string, TeachCommand> = {
        'flow.load': (v) => this.setState(v ?? {}),
        'flow.set': (v) => this.setState(v ?? {}),
        'flow.run': (v, hurry) => this.runFlow(record(v), hurry),
        'flow.backtrack': (v, hurry) => this.runBacktrack(record(v), hurry),
        'flow.clearTrace': (v) => this.clearTrace(record(v)),
        'point.highlight': (v) => this.setFocus(idsOf(v), []),
        'point.spotlight': (v) => this.setFocus([], idsOf(v)),
        'point.clear': () => this.setFocus([], []),
        'positions.rect': (v) => this.rectFor(v),
      };
      return TeachPaper.commands('flow-chart', handlers);
    }

    private handleClick(ev: MouseEvent): void {
      if (!(ev.target instanceof Element)) return;
      const node = ev.target.closest('[data-node-id]');
      const id = node?.getAttribute('data-node-id') ?? '';
      if (id !== '') {
        this.cue('tick', false);
        this.emit({ name: 'flow.tap', id });
      }
    }

    private resetOverlaysAfterCancel(): void {
      const stage = this.stageEl;
      if (stage !== null && stage.offsetWidth > 0 && stage.offsetHeight > 0) {
        this.renderStaticOverlays(stage.offsetWidth, stage.offsetHeight);
        return;
      }
      this.overlayEl?.replaceChildren();
    }

    private cancelAnim(): void {
      this.animToken += 1;
      if (this.rafId !== 0) cancelAnimationFrame(this.rafId);
      if (this.drawRaf !== 0) cancelAnimationFrame(this.drawRaf);
      this.rafId = 0;
      this.drawRaf = 0;
      for (const timer of this.timers) clearTimeout(timer);
      this.timers = [];
      for (const trail of this.activeTrails) trail.remove();
      this.activeTrails = [];
      this.activeBallEl?.remove();
      this.activeBallEl = null;
      const pending = this.pendingResolvers;
      this.pendingResolvers = [];
      for (const done of pending) done();
      this.resetOverlaysAfterCancel();
    }

    private waitMs(ms: number, token: number): Promise<void> {
      return new Promise((resolve) => {
        if (token !== this.animToken || ms <= 0) {
          resolve();
          return;
        }
        const finish = (): void => {
          this.pendingResolvers = this.pendingResolvers.filter((fn) => fn !== finish);
          resolve();
        };
        this.pendingResolvers.push(finish);
        const id = window.setTimeout(() => {
          this.timers = this.timers.filter((t) => t !== id);
          finish();
        }, ms);
        this.timers.push(id);
      });
    }

    private scheduleDraw(): void {
      if (this.drawRaf !== 0) cancelAnimationFrame(this.drawRaf);
      this.drawRaf = requestAnimationFrame(() => {
        this.drawRaf = 0;
        if (this.root.isConnected) this.drawGeometry();
      });
    }

    private setFocus(highlighted: string[], spotlighted: string[]): void {
      this.state.highlighted = highlighted;
      this.state.spotlighted = spotlighted;
      this.applyDynamicClasses();
      this.drawGeometry();
    }

    private clearTrace(opts: Readonly<Record<string, unknown>>): void {
      this.cancelAnim();
      const s = this.state;
      s.mode = '';
      s.trace = [];
      s.backtrack = [];
      s.litNodes = [];
      s.revNodes = [];
      s.validNodes = [];
      s.edgeStates = {};
      s.verdicts = {};
      s.inverses = {};
      s.ball = null;
      if (opts['keepCaption'] !== true) s.caption = '';
      if (opts['keepFocus'] !== true) {
        s.highlighted = [];
        s.spotlighted = [];
      }
      this.render();
    }

    private rectFor(target: unknown): TeachRect | null {
      const id = text(
        typeof target === 'object' && target !== null ? record(target)['id'] : target,
      );
      if (id === '' || id === 'root') return TeachPaper.rect(this.root);
      const node = this.nodeEls.get(id);
      if (node !== undefined) return TeachPaper.rect(node);
      const edge = this.edgePaths.get(id);
      if (edge !== undefined) return TeachPaper.rect(edge);
      return TeachPaper.rect(this.root.querySelector(`[data-id="${CSS.escape(id)}"]`));
    }

    private markerId(tone: string): string {
      return `fc-arr-${this.uid}-${tone}`;
    }

    private currentK(): number {
      const val = parseFloat(getComputedStyle(this.root).getPropertyValue('--lg-fc-k'));
      return Number.isFinite(val) && val > 0 ? val : 1;
    }

    /** Full DOM rebuild of header, stage, trace strip, backtrack strip, and caption. */
    private render(): void {
      const s = this.state;
      this.root.classList.toggle('lg-fc-has-spot', s.spotlighted.length > 0);
      this.nodeEls.clear();
      this.edgePaths.clear();
      this.nodeBoxes.clear();

      const children: HTMLElement[] = [];
      if (s.title !== '' || s.badge !== '') children.push(this.buildHeader());
      children.push(this.buildStage());
      if (s.trace.length > 0) children.push(this.buildTraceStrip());
      if (s.backtrack.length > 0) children.push(this.buildBacktrackStrip());
      if (s.caption !== '') {
        const cap = element('div', 'lg-fc-caption');
        renderFlowLabel(cap, s.caption);
        children.push(cap);
      }

      this.root.replaceChildren(...children);
      if (this.view !== null) TeachPaper.fitScale(this.root, '--lg-fc-k', this.view, MIN_FLOW_K);
      this.drawGeometry();
    }

    private buildHeader(): HTMLDivElement {
      const s = this.state;
      const head = element('div', 'lg-fc-head');
      const title = element('div', 'lg-fc-title');
      renderFlowLabel(title, s.title);
      head.append(title);

      const badges = element('div', 'lg-fc-badges');
      if (s.mode === 'run') {
        badges.append(element('div', 'lg-fc-mode-pill lg-fc-mode-run', '正向流转'));
      } else if (s.mode === 'rev') {
        badges.append(element('div', 'lg-fc-mode-pill lg-fc-mode-rev', '逆向倒推'));
      }
      if (s.badge !== '') badges.append(element('div', 'lg-fc-badge', s.badge));
      head.append(badges);
      return head;
    }

    private isLoopBackEdge(e: FlowEdge, nodeById: ReadonlyMap<string, FlowNode>): boolean {
      if (e.branch === 'loop') return true;
      const from = nodeById.get(e.from);
      const to = nodeById.get(e.to);
      if (from === undefined || to === undefined) return false;
      return from.row === to.row && to.col < from.col;
    }

    private applyStagePadding(stage: HTMLDivElement): void {
      const s = this.state;
      const nodeById = new Map(s.nodes.map((n) => [n.id, n]));
      const pads = { top: false, bottom: false, left: false, right: false };
      for (const e of s.edges) {
        if (e.bend !== '') pads[e.bend] = true;
        else if (this.isLoopBackEdge(e, nodeById)) pads.bottom = true;
      }
      stage.classList.toggle('lg-fc-pad-top', pads.top);
      stage.classList.toggle('lg-fc-pad-bottom', pads.bottom);
      stage.classList.toggle('lg-fc-pad-left', pads.left);
      stage.classList.toggle('lg-fc-pad-right', pads.right);
      stage.classList.toggle('lg-fc-pad-inv', !pads.top && Object.keys(s.inverses).length > 0);
    }

    private buildStage(): HTMLDivElement {
      const s = this.state;
      const stage = element('div', 'lg-fc-stage');
      this.stageEl = stage;
      this.applyStagePadding(stage);

      const svg = shape('svg', { class: 'lg-fc-svg', 'aria-hidden': 'true' });
      this.svgEl = svg;

      const grid = element('div', 'lg-fc-grid');
      const cols = s.nodes.reduce((m, n) => Math.max(m, n.col + 1), 1);
      const rows = s.nodes.reduce((m, n) => Math.max(m, n.row + 1), 1);
      grid.style.setProperty('--fc-cols', String(cols));
      grid.style.setProperty('--fc-rows', String(rows));

      for (const n of s.nodes) {
        const el = this.buildNodeEl(n);
        el.style.gridColumn = String(n.col + 1);
        el.style.gridRow = String(n.row + 1);
        this.nodeEls.set(n.id, el);
        grid.append(el);
      }

      const labels = element('div', 'lg-fc-edge-labels');
      this.labelsEl = labels;
      const overlay = element('div', 'lg-fc-overlay');
      this.overlayEl = overlay;

      stage.append(svg, grid, labels, overlay);
      return stage;
    }

    private buildNodeEl(n: FlowNode): HTMLButtonElement {
      const btn = element('button', `lg-fc-node lg-fc-node-${n.kind}`);
      btn.type = 'button';
      btn.dataset['id'] = n.id;
      btn.dataset['nodeId'] = n.id;
      if (n.tone !== '') btn.dataset['tone'] = n.tone;

      if (n.kind === 'cond') {
        const dSvg = shape('svg', {
          class: 'lg-fc-diamond-svg',
          viewBox: '0 0 120 76',
          preserveAspectRatio: 'none',
          'aria-hidden': 'true',
        });
        dSvg.append(
          shape('polygon', { class: 'lg-fc-diamond-poly', points: '60,2 118,38 60,74 2,38' }),
        );
        btn.append(dSvg);
      }

      const lbl = element('span', 'lg-fc-node-label');
      renderFlowLabel(lbl, n.label);
      btn.append(lbl);

      if (n.sub !== '') {
        const sub = element('span', 'lg-fc-node-sub');
        renderFlowLabel(sub, n.sub);
        btn.append(sub);
      }

      this.syncNodeClasses(btn, n.id);
      btn.setAttribute('aria-label', lbl.textContent.trim() || n.id);
      return btn;
    }

    private syncNodeClasses(el: HTMLButtonElement | undefined, id: string): void {
      if (!el) return;
      const s = this.state;
      const verdict = s.verdicts[id];
      el.classList.toggle('lg-fc-lit', s.litNodes.includes(id) || s.highlighted.includes(id));
      el.classList.toggle('lg-fc-rev', s.revNodes.includes(id));
      el.classList.toggle('lg-fc-valid-hit', s.validNodes.includes(id));
      el.classList.toggle('lg-fc-spot', s.spotlighted.includes(id));
      el.classList.toggle('lg-fc-cond-yes', verdict === 'yes');
      el.classList.toggle('lg-fc-cond-no', verdict === 'no');
    }

    private applyDynamicClasses(): void {
      const s = this.state;
      this.root.classList.toggle('lg-fc-has-spot', s.spotlighted.length > 0);
      for (const [id, el] of this.nodeEls) this.syncNodeClasses(el, id);
      this.root
        .querySelector('.lg-fc-trace')
        ?.classList.toggle('lg-fc-lit', s.highlighted.includes('trace'));
      this.root
        .querySelector('.lg-fc-backtrack')
        ?.classList.toggle('lg-fc-lit', s.highlighted.includes('backtrack'));
    }

    private buildTraceStrip(): HTMLDivElement {
      const s = this.state;
      const strip = element('div', 'lg-fc-trace');
      strip.dataset['id'] = 'trace';
      if (s.highlighted.includes('trace')) strip.classList.add('lg-fc-lit');
      strip.append(element('span', 'lg-fc-trace-head', '推演记录'));

      for (const item of s.trace) {
        const suffix = item.verdict !== '' ? ` lg-fc-trace-chip-${item.verdict}` : '';
        const chip = element('div', `lg-fc-trace-chip${suffix}`);
        if (item.roundLabel !== '') {
          chip.append(element('span', 'lg-fc-trace-round', `${item.roundLabel}:`));
        }
        const body = element('span');
        renderFlowLabel(body, item.text);
        chip.append(body);
        if (item.verdict === 'yes') {
          chip.append(element('span', 'lg-fc-trace-tag lg-fc-trace-tag-yes', '✓ 是'));
        } else if (item.verdict === 'no') {
          chip.append(element('span', 'lg-fc-trace-tag lg-fc-trace-tag-no', '↺ 否'));
        }
        strip.append(chip);
      }
      return strip;
    }

    private buildBacktrackCard(item: FlowBacktrackCard): HTMLDivElement {
      const card = element(
        'div',
        `lg-fc-bt-card ${item.valid ? 'lg-fc-bt-card-valid' : 'lg-fc-bt-card-invalid'}`,
      );
      if (item.id !== '') card.dataset['id'] = item.id;

      const top = element('div', 'lg-fc-bt-top');
      top.append(element('span', 'lg-fc-bt-label', item.label || '反推路径'));
      top.append(
        element(
          'span',
          `lg-fc-bt-stamp ${item.valid ? 'lg-fc-bt-stamp-valid' : 'lg-fc-bt-stamp-invalid'}`,
          item.valid ? '✓ 符合条件' : '✕ 不合条件，舍去',
        ),
      );
      card.append(top);

      const body = element('div', 'lg-fc-bt-body');
      if (item.chain !== '') {
        const chain = element('span', 'lg-fc-bt-chain');
        renderFlowLabel(chain, item.chain);
        body.append(chain);
      }
      if (item.result !== '') {
        const res = element('span', 'lg-fc-bt-result');
        renderFlowLabel(res, item.result);
        body.append(res);
      }
      card.append(body);

      if (item.checkNote !== '') {
        const note = element('div', 'lg-fc-bt-note');
        renderFlowLabel(note, item.checkNote);
        card.append(note);
      }
      return card;
    }

    private buildBacktrackStrip(): HTMLDivElement {
      const s = this.state;
      const wrap = element('div', 'lg-fc-backtrack');
      wrap.dataset['id'] = 'backtrack';
      if (s.highlighted.includes('backtrack')) wrap.classList.add('lg-fc-lit');
      for (const item of s.backtrack) wrap.append(this.buildBacktrackCard(item));
      return wrap;
    }

    private measureNodes(stage: HTMLDivElement): StageBounds {
      const scale = stageScale(stage);
      const boxes = new Map<string, LessonAnimBox>();
      let minL = Infinity;
      let maxR = -Infinity;
      let minT = Infinity;
      let maxB = -Infinity;

      for (const [id, el] of this.nodeEls) {
        const m = measureIn(el, scale);
        boxes.set(id, m);
        minL = Math.min(minL, m.l);
        maxR = Math.max(maxR, m.r);
        minT = Math.min(minT, m.t);
        maxB = Math.max(maxB, m.b);
      }
      this.nodeBoxes = boxes;
      return { minL, maxR, minT, maxB };
    }

    private buildArrowDefs(): SVGDefsElement {
      return arrowDefs(
        [
          [this.markerId('default'), 'var(--th-edge)'],
          [this.markerId('loop'), 'var(--th-staff)'],
          [this.markerId('lit'), 'var(--th-accent)'],
          [this.markerId('yes'), 'var(--th-glass-right)'],
          [this.markerId('no'), 'var(--th-alert)'],
          [this.markerId('rev'), 'var(--th-wood-a)'],
          [this.markerId('rev-valid'), 'var(--th-glass-right)'],
          [this.markerId('rev-invalid'), 'var(--th-wrong)'],
        ],
        { width: 6.5, height: 6.5, refX: 7.5, refY: 5 },
      );
    }

    private reattachActiveTrails(svg: SVGSVGElement): void {
      for (const trail of this.activeTrails) {
        const edgeId = trail.getAttribute('data-trail-edge') ?? '';
        const fresh = this.edgePaths.get(edgeId);
        if (fresh !== undefined) {
          trail.setAttribute('d', fresh.getAttribute('d') ?? '');
          const len = fresh.getTotalLength();
          if (len > 0) trail.style.strokeDasharray = `${len.toFixed(1)} ${len.toFixed(1)}`;
        }
        svg.append(trail);
      }
    }

    /** Measures nodes in stage space and redraws SVG edges, pills, and static overlays. */
    private drawGeometry(): void {
      const stage = this.stageEl;
      const svg = this.svgEl;
      const labelsEl = this.labelsEl;
      if (!stage || !svg || !labelsEl) return;

      const w = stage.offsetWidth;
      const h = stage.offsetHeight;
      if (w <= 0 || h <= 0) return;

      const bounds = this.measureNodes(stage);
      svg.setAttribute('viewBox', `0 0 ${fmt(w)} ${fmt(h)}`);
      svg.replaceChildren(this.buildArrowDefs());
      labelsEl.replaceChildren();
      this.edgePaths.clear();

      const s = this.state;
      const nodeById = new Map(s.nodes.map((n) => [n.id, n]));
      const ctx: RouteContext = {
        boxes: this.nodeBoxes,
        nodes: s.nodes,
        bounds,
        slots: { top: 0, bottom: 0, left: 0, right: 0 },
        k: this.currentK(),
      };

      for (const edge of s.edges) {
        this.drawEdge(edge, nodeById, ctx, { svg, labelsEl, w, h });
      }
      this.reattachActiveTrails(svg);
      this.renderStaticOverlays(w, h);
    }

    private drawEdge(
      edge: FlowEdge,
      nodeById: ReadonlyMap<string, FlowNode>,
      ctx: RouteContext,
      canvas: { svg: SVGSVGElement; labelsEl: HTMLDivElement; w: number; h: number },
    ): void {
      const fromNode = nodeById.get(edge.from);
      const toNode = nodeById.get(edge.to);
      if (!fromNode || !toNode) return;
      const geom = routeEdge(edge, fromNode, toNode, ctx);
      if (geom === null) return;

      const visual = resolveEdgeVisual(edge, this.state);
      const path = shape('path', {
        d: geom.d,
        class: visual.cls,
        'marker-end': `url(#${this.markerId(visual.marker)})`,
        'data-edge-id': edge.id,
      });
      canvas.svg.append(path);
      this.edgePaths.set(edge.id, path);

      if (edge.label === '') return;
      const st = this.state.edgeStates[edge.id] ?? '';
      const pill = element('div', resolvePillClass(edge, st));
      renderFlowLabel(pill, edge.label);
      pill.style.left = px(Math.max(18, Math.min(canvas.w - 18, geom.lx)));
      pill.style.top = px(Math.max(10, Math.min(canvas.h - 10, geom.ly)));
      canvas.labelsEl.append(pill);
    }

    private appendOverlayBall(
      overlay: HTMLDivElement,
      stageW: number,
      stageH: number,
      k: number,
    ): void {
      if (this.activeBallEl !== null) {
        overlay.append(this.activeBallEl);
        return;
      }
      const resting = this.state.ball;
      if (resting === null || resting.nodeId === '') return;
      const box = this.nodeBoxes.get(resting.nodeId);
      if (!box) return;
      const ball = this.createBallEl(resting.value, resting.mode);
      ball.style.left = px(Math.max(18, Math.min(stageW - 18, box.cx)));
      ball.style.top = px(Math.max(12, Math.min(stageH - 12, box.t - Math.max(5, 7 * k))));
      overlay.append(ball);
    }

    /** Renders settled verdicts, inverse-op badges, and resting ball inside overlayEl. */
    private renderStaticOverlays(stageW: number, stageH: number): void {
      const overlay = this.overlayEl;
      if (!overlay) return;
      overlay.replaceChildren();

      const s = this.state;
      const k = this.currentK();

      for (const [nodeId, v] of Object.entries(s.verdicts)) {
        const box = this.nodeBoxes.get(nodeId);
        if (!box) continue;
        const badge = element(
          'div',
          `lg-fc-verdict lg-fc-verdict-${v}`,
          v === 'yes' ? '✓ 是' : '✕ 否',
        );
        badge.style.left = px(Math.max(22, Math.min(stageW - 22, box.cx)));
        badge.style.top = px(Math.max(11, box.t - 1));
        overlay.append(badge);
      }

      const invEntries: Array<{ el: HTMLElement; cx: number; top: number; w: number }> = [];
      for (const [nodeId, invText] of Object.entries(s.inverses)) {
        const box = this.nodeBoxes.get(nodeId);
        if (!box) continue;
        const inv = element('div', 'lg-fc-inv-badge');
        renderFlowLabel(inv, invText);
        const cx = Math.max(26, Math.min(stageW - 26, box.cx));
        const top = Math.max(19, box.t - Math.max(4, 6 * k));
        inv.style.left = px(cx);
        inv.style.top = px(top);
        overlay.append(inv);
        invEntries.push({ el: inv, cx, top, w: inv.offsetWidth });
      }
      decollideInverseBadges(invEntries, stageW);
      this.appendOverlayBall(overlay, stageW, stageH, k);
    }

    private createBallEl(value: FlowContent, mode: 'run' | 'rev'): HTMLDivElement {
      const ball = element('div', mode === 'rev' ? 'lg-fc-ball lg-fc-ball-rev' : 'lg-fc-ball');
      renderFlowLabel(ball, value);
      return ball;
    }

    private setBallValue(ball: HTMLDivElement, value: FlowContent, animate: boolean): void {
      ball.replaceChildren();
      renderFlowLabel(ball, value);
      if (animate) {
        ball.classList.remove('lg-fc-ball-morph');
        ball.getBoundingClientRect();
        ball.classList.add('lg-fc-ball-morph');
      }
    }

    private pulseNode(nodeId: string): void {
      const el = this.nodeEls.get(nodeId);
      if (!el) return;
      el.classList.remove('lg-fc-pulse');
      el.getBoundingClientRect();
      el.classList.add('lg-fc-pulse');
    }

    private placeBallOnNode(ball: HTMLDivElement, nodeId: string): void {
      const box = this.nodeBoxes.get(nodeId);
      if (box) {
        ball.style.left = px(box.cx);
        ball.style.top = px(box.cy);
      }
    }

    private spawnEdgeTrail(
      svg: SVGSVGElement,
      edgeId: string,
      path: SVGPathElement,
      opts: { reverse: boolean; total: number },
    ): SVGPathElement {
      const trail = shape('path', {
        d: path.getAttribute('d') ?? '',
        'data-trail-edge': edgeId,
        class: opts.reverse ? 'lg-fc-edge-trail lg-fc-edge-trail-rev' : 'lg-fc-edge-trail',
      });
      trail.style.strokeDasharray = `${opts.total.toFixed(1)} ${opts.total.toFixed(1)}`;
      trail.style.strokeDashoffset = opts.total.toFixed(1);
      svg.append(trail);
      this.activeTrails.push(trail);
      return trail;
    }

    /** Animates a ball smoothly along an SVGPathElement at 60fps, forward or backward. */
    private animateAlongEdge(
      edgeId: string,
      ball: HTMLDivElement,
      opts: { reverse: boolean; durationMs: number; token: number },
    ): Promise<void> {
      return new Promise((resolve) => {
        const path = this.edgePaths.get(edgeId);
        const svg = this.svgEl;
        const total = path?.getTotalLength() ?? 0;
        if (!path || !svg || opts.durationMs <= 0 || total <= 0) {
          resolve();
          return;
        }
        const trail = this.spawnEdgeTrail(svg, edgeId, path, { reverse: opts.reverse, total });
        const finish = (): void => {
          trail.remove();
          this.activeTrails = this.activeTrails.filter((t) => t !== trail);
          this.pendingResolvers = this.pendingResolvers.filter((fn) => fn !== finish);
          this.rafId = 0;
          resolve();
        };
        this.pendingResolvers.push(finish);

        const startTs = performance.now();
        const tick = (now: number): void => {
          if (opts.token !== this.animToken || !this.root.isConnected) {
            finish();
            return;
          }
          const rawP = Math.min(1, (now - startTs) / opts.durationMs);
          const p = easeInOut(rawP);
          const curPath = this.edgePaths.get(edgeId) ?? path;
          const curLen = curPath.getTotalLength();
          const dist = opts.reverse ? curLen * (1 - p) : curLen * p;
          const pt = curPath.getPointAtLength(Math.max(0, Math.min(curLen, dist)));
          ball.style.left = px(pt.x);
          ball.style.top = px(pt.y);
          trail.style.strokeDashoffset = (
            opts.reverse ? -curLen * (1 - p) : curLen * (1 - p)
          ).toFixed(1);
          if (rawP < 1) this.rafId = requestAnimationFrame(tick);
          else finish();
        };
        this.rafId = requestAnimationFrame(tick);
      });
    }

    private syncStrip(selector: string, hasItems: boolean, build: () => HTMLDivElement): void {
      const existing = this.root.querySelector(selector);
      if (!hasItems) {
        existing?.remove();
        return;
      }
      const next = build();
      if (existing !== null) {
        existing.replaceWith(next);
      } else {
        const beforeEl =
          selector === '.lg-fc-trace'
            ? (this.root.querySelector('.lg-fc-backtrack') ??
              this.root.querySelector('.lg-fc-caption'))
            : this.root.querySelector('.lg-fc-caption');
        if (beforeEl !== null) beforeEl.before(next);
        else this.root.append(next);
      }
      if (this.view !== null) TeachPaper.fitScale(this.root, '--lg-fc-k', this.view, MIN_FLOW_K);
    }

    private findStartNodeId(steps: readonly FlowRunStep[]): string {
      const s = this.state;
      const startNode =
        s.nodes.find((n) => n.kind === 'start') ??
        (steps[0]
          ? s.nodes.find((n) => n.id === s.edges.find((e) => e.id === steps[0]?.edgeId)?.from)
          : s.nodes[0]);
      return startNode?.id ?? '';
    }

    private appendTraceEntry(
      roundLabel: string,
      traceText: FlowContent,
      verdict: FlowVerdict,
    ): void {
      this.state.trace.push({
        id: `t-${this.state.trace.length + 1}`,
        roundLabel,
        text: traceText,
        verdict,
      });
    }

    private applyRunStepTrace(
      st: FlowRunStep,
      lapStartVal: FlowContent,
      curVal: FlowContent,
      live: boolean,
    ): boolean {
      if (st.roundLabel === '' && st.traceText === '') return false;
      const entryText =
        st.traceText !== '' ? st.traceText : `${contentText(lapStartVal)} → ${contentText(curVal)}`;
      this.appendTraceEntry(st.roundLabel, entryText, st.verdict);
      if (live) {
        this.syncStrip('.lg-fc-trace', true, () => this.buildTraceStrip());
        this.drawGeometry();
      }
      return true;
    }

    private appendTopRoundTrace(
      topRoundLabel: string,
      startValue: FlowContent,
      curVal: FlowContent,
      steps: readonly FlowRunStep[],
    ): void {
      if (topRoundLabel === '') return;
      const lastVerdict = [...steps].reverse().find((x) => x.verdict !== '')?.verdict ?? '';
      this.appendTraceEntry(
        topRoundLabel,
        `${contentText(startValue)} → ${contentText(curVal)}`,
        lastVerdict,
      );
    }

    private settleRunHurry(
      startId: string,
      startValue: FlowContent,
      steps: readonly FlowRunStep[],
      topRoundLabel: string,
    ): void {
      const s = this.state;
      const edgeById = new Map(s.edges.map((e) => [e.id, e]));
      let curVal = startValue;
      let lastNodeId = startId;
      let lapStartVal = startValue;
      let stepTraced = false;

      for (const st of steps) {
        if (st.value !== undefined) curVal = st.value;
        if (st.toNode !== '') {
          pushUnique(s.litNodes, st.toNode);
          lastNodeId = st.toNode;
          if (st.verdict !== '') s.verdicts[st.toNode] = st.verdict;
        }
        if (st.edgeId !== '') s.edgeStates[st.edgeId] = forwardEdgeState(edgeById.get(st.edgeId));
        if (this.applyRunStepTrace(st, lapStartVal, curVal, false)) {
          stepTraced = true;
          lapStartVal = curVal;
        }
      }
      if (!stepTraced) this.appendTopRoundTrace(topRoundLabel, startValue, curVal, steps);
      s.ball = lastNodeId !== '' ? { nodeId: lastNodeId, value: curVal, mode: 'run' } : null;
      this.render();
    }

    private landRunBall(
      st: FlowRunStep,
      ball: HTMLDivElement,
      targetNode: FlowNode | undefined,
      curVal: FlowContent,
    ): FlowContent {
      const s = this.state;
      if (st.toNode !== '') {
        pushUnique(s.litNodes, st.toNode);
        this.syncNodeClasses(this.nodeEls.get(st.toNode), st.toNode);
        this.pulseNode(st.toNode);
        this.placeBallOnNode(ball, st.toNode);
      }
      let nextVal = curVal;
      if (st.value !== undefined) {
        const changed = contentText(st.value) !== contentText(curVal);
        nextVal = st.value;
        this.setBallValue(ball, nextVal, changed);
      }
      if (targetNode?.kind === 'cond') {
        this.cue('branch', false);
        if (st.verdict !== '') {
          s.verdicts[st.toNode] = st.verdict;
          this.syncNodeClasses(this.nodeEls.get(st.toNode), st.toNode);
        }
      } else {
        this.cue(targetNode?.kind === 'end' ? 'cancel' : 'move', false);
      }
      return nextVal;
    }

    private async animateRunStep(
      st: FlowRunStep,
      ball: HTMLDivElement,
      run: {
        stepMs: number;
        token: number;
        curVal: FlowContent;
        lapStartVal: FlowContent;
        stepTraced: boolean;
        nodeById: ReadonlyMap<string, FlowNode>;
        edgeById: ReadonlyMap<string, FlowEdge>;
      },
    ): Promise<void> {
      if (st.edgeId !== '') {
        await this.animateAlongEdge(st.edgeId, ball, {
          reverse: false,
          durationMs: run.stepMs,
          token: run.token,
        });
        if (run.token !== this.animToken) return;
        this.state.edgeStates[st.edgeId] = forwardEdgeState(run.edgeById.get(st.edgeId));
      }

      const targetNode = run.nodeById.get(st.toNode);
      run.curVal = this.landRunBall(st, ball, targetNode, run.curVal);
      this.drawGeometry();

      if (this.applyRunStepTrace(st, run.lapStartVal, run.curVal, true)) {
        run.stepTraced = true;
        run.lapStartVal = run.curVal;
      }
      await this.waitMs(targetNode?.kind === 'cond' ? 280 : 190, run.token);
    }

    private resetForRun(
      payload: Readonly<Record<string, unknown>>,
      steps: readonly FlowRunStep[],
    ): string {
      const s = this.state;
      s.mode = 'run';
      s.backtrack = [];
      s.revNodes = [];
      s.validNodes = [];
      s.inverses = {};
      s.litNodes = [];
      s.edgeStates = {};
      s.verdicts = {};
      s.ball = null;
      if (payload['clearTrace'] === true) s.trace = [];
      if (payload['caption'] !== undefined) s.caption = text(payload['caption']);
      const startId = this.findStartNodeId(steps);
      if (startId !== '') pushUnique(s.litNodes, startId);
      return startId;
    }

    private async animateRunSequence(
      startId: string,
      startValue: FlowContent,
      steps: readonly FlowRunStep[],
      meta: { token: number; stepMs: number; topRoundLabel: string },
    ): Promise<void> {
      if (!this.overlayEl) return;
      const ball = this.createBallEl(startValue, 'run');
      this.activeBallEl = ball;
      this.placeBallOnNode(ball, startId);
      this.overlayEl.append(ball);
      this.pulseNode(startId);
      this.cue('pop', false);
      await this.waitMs(180, meta.token);
      if (meta.token !== this.animToken) return;

      const run = {
        stepMs: meta.stepMs,
        token: meta.token,
        curVal: startValue,
        lapStartVal: startValue,
        stepTraced: false,
        nodeById: new Map(this.state.nodes.map((n) => [n.id, n])),
        edgeById: new Map(this.state.edges.map((e) => [e.id, e])),
      };

      let lastNodeId = startId;
      for (const st of steps) {
        if (meta.token !== this.animToken) return;
        await this.animateRunStep(st, ball, run);
        if (st.toNode !== '') lastNodeId = st.toNode;
      }
      if (meta.token !== this.animToken) return;

      if (!run.stepTraced && meta.topRoundLabel !== '') {
        this.appendTopRoundTrace(meta.topRoundLabel, startValue, run.curVal, steps);
        this.syncStrip('.lg-fc-trace', true, () => this.buildTraceStrip());
      }
      this.activeBallEl = null;
      this.state.ball =
        lastNodeId !== '' ? { nodeId: lastNodeId, value: run.curVal, mode: 'run' } : null;
      this.drawGeometry();
    }

    /** Command: flow.run({ startValue, steps, roundLabel?, clearTrace?, duration?, caption? }) */
    private async runFlow(
      payload: Readonly<Record<string, unknown>>,
      hurry: boolean,
    ): Promise<void> {
      this.cancelAnim();
      const token = this.animToken;
      const startValue = readFlowContent(payload['startValue']);
      const steps = util.list(payload['steps']).map(parseRunStep);
      const topRoundLabel = text(payload['roundLabel']);
      const totalDur = finiteOr(payload['duration'], 0);
      const startId = this.resetForRun(payload, steps);

      if (hurry) {
        this.settleRunHurry(startId, startValue, steps, topRoundLabel);
        return;
      }

      this.render();
      if (token !== this.animToken || !this.root.isConnected) return;

      const stepMs =
        totalDur > 0 && steps.length > 0
          ? Math.max(220, Math.round(totalDur / steps.length))
          : DEFAULT_STEP_MS;
      await this.animateRunSequence(startId, startValue, steps, { token, stepMs, topRoundLabel });
    }

    private applyFinalBacktrackEdges(
      completedPaths: readonly FlowBacktrackPath[],
      priorValid: ReadonlySet<string>,
      priorInvalid: ReadonlySet<string>,
    ): void {
      const validSet = new Set(priorValid);
      const invalidSet = new Set(priorInvalid);
      for (const cp of completedPaths) {
        for (const step of cp.edges) {
          if (step.edgeId === '') continue;
          if (cp.valid) validSet.add(step.edgeId);
          else invalidSet.add(step.edgeId);
        }
      }
      for (const id of invalidSet) {
        if (!validSet.has(id)) this.state.edgeStates[id] = 'rev-invalid';
      }
      for (const id of validSet) this.state.edgeStates[id] = 'rev-valid';
    }

    private recordBacktrackNode(
      step: FlowBacktrackStep,
      nodeById: ReadonlyMap<string, FlowNode>,
    ): FlowNode | undefined {
      if (step.fromNode === '') return undefined;
      pushUnique(this.state.revNodes, step.fromNode);
      const fn = nodeById.get(step.fromNode);
      const inv = step.inverseLabel || (fn?.inverse ?? '');
      if (inv !== '') this.state.inverses[step.fromNode] = inv;
      return fn;
    }

    private pushBacktrackResultCard(p: FlowBacktrackPath, targetValue: FlowContent): void {
      const lastFrom = p.edges.at(-1)?.fromNode ?? '';
      if (p.valid && lastFrom !== '') pushUnique(this.state.validNodes, lastFrom);
      this.state.backtrack.push({
        id: p.id,
        label: p.label,
        result: p.result,
        valid: p.valid,
        checkNote: p.checkNote,
        chain: buildBacktrackChain(p, targetValue),
      });
    }

    private settleBacktrackHurry(
      paths: readonly FlowBacktrackPath[],
      targetValue: FlowContent,
      prior: { valid: ReadonlySet<string>; invalid: ReadonlySet<string> },
    ): void {
      const nodeById = new Map(this.state.nodes.map((n) => [n.id, n]));
      for (const p of paths) {
        for (const step of p.edges) this.recordBacktrackNode(step, nodeById);
        this.pushBacktrackResultCard(p, targetValue);
      }
      this.applyFinalBacktrackEdges(paths, prior.valid, prior.invalid);
      this.state.ball = null;
      this.render();
    }

    private async animateBacktrackStep(
      step: FlowBacktrackStep,
      ball: HTMLDivElement,
      state: {
        stepMs: number;
        token: number;
        curVal: FlowContent;
        nodeById: ReadonlyMap<string, FlowNode>;
      },
    ): Promise<void> {
      if (step.edgeId !== '') {
        await this.animateAlongEdge(step.edgeId, ball, {
          reverse: true,
          durationMs: state.stepMs,
          token: state.token,
        });
        if (state.token !== this.animToken) return;
        this.state.edgeStates[step.edgeId] = 'rev';
      }
      const fn = this.recordBacktrackNode(step, state.nodeById);
      if (step.fromNode !== '') {
        this.syncNodeClasses(this.nodeEls.get(step.fromNode), step.fromNode);
        this.pulseNode(step.fromNode);
        this.placeBallOnNode(ball, step.fromNode);
        this.cue(fn?.kind === 'op' ? 'split' : 'tick', false);
      }
      if (step.value !== undefined) {
        const changed = contentText(step.value) !== contentText(state.curVal);
        state.curVal = step.value;
        this.setBallValue(ball, state.curVal, changed);
      }
      this.drawGeometry();
      await this.waitMs(110, state.token);
    }

    private async animateBacktrackPath(
      p: FlowBacktrackPath,
      endId: string,
      targetValue: FlowContent,
      ctx: { stepMs: number; token: number; nodeById: ReadonlyMap<string, FlowNode> },
    ): Promise<void> {
      const overlay = this.overlayEl;
      if (!overlay) return;
      const ball = this.createBallEl(targetValue, 'rev');
      this.activeBallEl = ball;
      this.placeBallOnNode(ball, endId);
      overlay.append(ball);
      this.pulseNode(endId);
      this.cue('pop', false);
      await this.waitMs(140, ctx.token);
      if (ctx.token !== this.animToken) return;

      const stepState = { ...ctx, curVal: targetValue };
      for (const step of p.edges) {
        if (ctx.token !== this.animToken) return;
        await this.animateBacktrackStep(step, ball, stepState);
      }
      if (this.activeBallEl === ball) this.activeBallEl = null;
      ball.remove();
    }

    private collectPriorEdgeSets(append: boolean): { valid: Set<string>; invalid: Set<string> } {
      const valid = new Set<string>();
      const invalid = new Set<string>();
      if (!append) return { valid, invalid };
      for (const [eid, est] of Object.entries(this.state.edgeStates)) {
        if (est === 'rev-valid') valid.add(eid);
        else if (est === 'rev-invalid') invalid.add(eid);
      }
      return { valid, invalid };
    }

    private prepareBacktrack(payload: Readonly<Record<string, unknown>>): {
      paths: FlowBacktrackPath[];
      prior: { valid: Set<string>; invalid: Set<string> };
      endId: string;
    } {
      const s = this.state;
      const append = payload['append'] === true;
      const existingIds = new Set(append ? s.backtrack.map((c) => c.id).filter(Boolean) : []);
      const rawPaths = util
        .list(payload['paths'])
        .map((r, i) => parseBacktrackPath(r, i, append ? s.backtrack.length : 0));
      const paths = append
        ? rawPaths.filter((p) => p.explicitId === '' || !existingIds.has(p.explicitId))
        : rawPaths;

      s.mode = 'rev';
      s.litNodes = [];
      s.verdicts = {};
      s.trace = [];
      s.ball = null;
      if (!append) {
        s.revNodes = [];
        s.validNodes = [];
        s.edgeStates = {};
        s.inverses = {};
        s.backtrack = [];
      }
      if (payload['caption'] !== undefined) s.caption = text(payload['caption']);

      const prior = this.collectPriorEdgeSets(append);
      const endId = (s.nodes.find((n) => n.kind === 'end') ?? s.nodes.at(-1))?.id ?? '';
      if (endId !== '') pushUnique(s.revNodes, endId);
      return { paths, prior, endId };
    }

    private reserveInversePadding(
      paths: readonly FlowBacktrackPath[],
      nodeById: ReadonlyMap<string, FlowNode>,
    ): void {
      const hasAnyInv =
        Object.keys(this.state.inverses).length > 0 ||
        paths.some((p) =>
          p.edges.some(
            (e) => e.inverseLabel !== '' || (nodeById.get(e.fromNode)?.inverse ?? '') !== '',
          ),
        );
      if (hasAnyInv && this.stageEl && !this.stageEl.classList.contains('lg-fc-pad-top')) {
        this.stageEl.classList.add('lg-fc-pad-inv');
        this.drawGeometry();
      }
    }

    private stampCompletedBacktrackPath(
      p: FlowBacktrackPath,
      completed: readonly FlowBacktrackPath[],
      prior: { valid: ReadonlySet<string>; invalid: ReadonlySet<string> },
      targetValue: FlowContent,
    ): void {
      this.applyFinalBacktrackEdges(completed, prior.valid, prior.invalid);
      this.pushBacktrackResultCard(p, targetValue);
      const lastFrom = p.edges.at(-1)?.fromNode ?? '';
      if (p.valid && lastFrom !== '') {
        this.syncNodeClasses(this.nodeEls.get(lastFrom), lastFrom);
        this.cue('cancel', false);
      } else {
        this.cue('split', false);
      }
      this.syncStrip('.lg-fc-backtrack', true, () => this.buildBacktrackStrip());
      this.drawGeometry();
    }

    /** Command: flow.backtrack({ targetValue, paths, append?, duration?, caption? }) */
    private async runBacktrack(
      payload: Readonly<Record<string, unknown>>,
      hurry: boolean,
    ): Promise<void> {
      this.cancelAnim();
      const token = this.animToken;
      const targetValue = readFlowContent(payload['targetValue']);
      const totalDur = finiteOr(payload['duration'], 0);
      const { paths, prior, endId } = this.prepareBacktrack(payload);

      if (hurry) {
        this.settleBacktrackHurry(paths, targetValue, prior);
        return;
      }

      const nodeById = new Map(this.state.nodes.map((n) => [n.id, n]));
      this.render();
      this.reserveInversePadding(paths, nodeById);
      if (token !== this.animToken || !this.root.isConnected) return;

      const totalSteps = paths.reduce((acc, p) => acc + p.edges.length, 0);
      const stepMs =
        totalDur > 0 && totalSteps > 0
          ? Math.max(200, Math.round(totalDur / totalSteps))
          : DEFAULT_REV_STEP_MS;

      const completed: FlowBacktrackPath[] = [];
      for (const p of paths) {
        if (token !== this.animToken) return;
        await this.animateBacktrackPath(p, endId, targetValue, { stepMs, token, nodeById });
        if (token !== this.animToken) return;
        completed.push(p);
        this.stampCompletedBacktrackPath(p, completed, prior, targetValue);
        await this.waitMs(260, token);
      }
      if (token !== this.animToken) return;
      this.state.ball = null;
      this.drawGeometry();
    }
  }

  LessonComponents.register('flow-chart', {
    interfaces: ['flow', 'point', 'positions'],
    fluid: true,
    create: (holder, input, env) => new FlowChart(holder, input, env),
  });
}
