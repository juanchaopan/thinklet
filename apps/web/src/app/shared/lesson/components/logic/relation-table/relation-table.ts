// RelationTable (logic/relation-table): dynamic quantity relation matrix with
// KaTeX headers & cells, 60fps time/transfer shift sweeps, zero-overlap SVG
// relation arcs/brackets, and an optional linked piecewise work-rate progress
// track. Zero dependency on music/.
//
// Interfaces: table, point, positions.
//   table.load / table.set  load or replace table, links, and progress bar
//   table.reveal            unveil hidden rows, columns, or cells ('rowId:colId')
//   table.shift             60fps sweep wave + flying delta pills across columns
//   table.link              draw zero-overlap SVG relation arcs/brackets
//   table.progress          60fps fill of piecewise bar segment(s) + summary brace
//   table.clear             clear link arcs & highlights (or { reset: true })
//   point.highlight / point.spotlight / point.clear
//   positions.rect          bounding rect of row, col, cell, segment, link, bar, summary, root
// Events: { name: 'table.tap', id, kind }.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  type TableTone = '' | 'blue' | 'teal' | 'amber' | 'green' | 'wrong';
  type TableContent = string | { readonly tex: string } | { readonly text: string };
  type LinkRoute = 'right' | 'inner-bottom' | 'top' | 'bottom';

  interface TableCell {
    readonly tex?: string;
    readonly text?: string;
    readonly note?: string;
    readonly tone?: Exclude<TableTone, ''>;
    hidden?: boolean;
  }

  interface TableColumn {
    readonly id: string;
    readonly label: TableContent;
    readonly tone?: Exclude<TableTone, ''>;
    hidden: boolean;
  }

  interface TableRow {
    readonly id: string;
    readonly label: TableContent;
    readonly tone?: Exclude<TableTone, ''>;
    readonly barSegmentId?: string;
    hidden: boolean;
    readonly cells: Partial<Record<string, TableCell>>;
  }

  interface TableLink {
    readonly id: string;
    readonly from: string;
    readonly to: string;
    readonly label: TableContent;
    readonly kind: string;
    readonly tone: Exclude<TableTone, ''>;
  }

  interface TableBarSegment {
    readonly id: string;
    readonly rowId?: string;
    readonly label: TableContent;
    readonly formula?: TableContent;
    readonly ratio: number;
    readonly tone: Exclude<TableTone, ''>;
    readonly filled: boolean;
  }

  interface TableBar {
    readonly title: string;
    readonly totalLabel: TableContent;
    readonly segments: TableBarSegment[];
    readonly summary: TableContent | null;
  }

  interface TableState {
    title: string;
    badge: string;
    cornerLabel: string;
    caption: string;
    columns: TableColumn[];
    rows: TableRow[];
    links: TableLink[];
    bar: TableBar | null;
    filledSegments: string[];
    summary: TableContent | null;
    highlighted: string[];
    spotlight: boolean;
  }

  interface SegmentHandles {
    readonly btn: HTMLButtonElement;
    readonly fill: HTMLSpanElement;
    readonly spark: HTMLSpanElement;
    readonly labelEl: HTMLSpanElement;
    readonly seg: TableBarSegment;
  }

  interface DrawnLink {
    readonly mainPath: SVGPathElement;
    readonly stemPath: SVGPathElement | null;
    readonly dotEls: SVGCircleElement[];
    readonly pillEl: HTMLDivElement | null;
    readonly isDashed: boolean;
    len: number;
  }

  interface LanePill {
    readonly el: HTMLDivElement;
    fixed: number;
    center: number;
    readonly span: number;
  }

  interface ShiftFlight {
    readonly dstEl: HTMLButtonElement;
    readonly pillEl: HTMLDivElement | null;
    readonly path: SVGPathElement;
    readonly len: number;
    readonly sx: number;
    readonly sy: number;
    readonly cx: number;
    readonly cy: number;
    readonly tx: number;
    readonly ty: number;
    landed: boolean;
  }

  const MIN_RT_K = 0.68;
  const TONE_SET = new Set(['blue', 'teal', 'amber', 'green', 'wrong']);
  const BRACE_D =
    'M 2 2 C 2 8, 8 9, 20 9 L 44 9 C 48 9, 50 11, 50 14 ' +
    'C 50 11, 52 9, 56 9 L 80 9 C 92 9, 98 8, 98 2';
  let seqId = 0;

  const util = LessonComponents.util;
  const { element, shape, text, record, writeMath, write } = TeachPaper;
  const { clamp01, easeOut, easeInOut, lerp, quad, px, stageScale, measureIn, arrowDefs } = AnimKit;

  const toneOf = (value: unknown, fallback: TableTone = ''): TableTone => {
    const t = text(value);
    return TONE_SET.has(t) ? (t as Exclude<TableTone, ''>) : fallback;
  };

  const toneVar = (tone: Exclude<TableTone, ''>): string => {
    if (tone === 'teal') return 'var(--th-wood-a)';
    if (tone === 'amber') return 'var(--th-alert)';
    if (tone === 'green') return 'var(--th-glass-right)';
    if (tone === 'wrong') return 'var(--th-wrong)';
    return 'var(--th-accent)';
  };

  const renderTableLabel = (target: Element, content: unknown): void => {
    if (content === undefined || content === null || content === '') return;
    if (typeof content === 'object') {
      writeMath(target, content);
      return;
    }
    const s = text(content);
    if (s === '') return;
    if (s.includes('$')) write(target, s);
    else writeMath(target, s);
  };

  const readTableContent = (raw: unknown, fallback = ''): TableContent => {
    if (typeof raw === 'object' && raw !== null) {
      const obj = record(raw);
      const tex = text(obj['tex']);
      if (tex !== '') return { tex };
      const plain = text(obj['text']);
      if (plain !== '') return { text: plain };
      return fallback;
    }
    return text(raw) || fallback;
  };

  const parseCellKey = (key: string): { rowId: string; colId: string } | null => {
    const idx = key.indexOf(':');
    if (idx <= 0 || idx >= key.length - 1) return null;
    return { rowId: key.slice(0, idx), colId: key.slice(idx + 1) };
  };

  const cellKey = (rowId: string, colId: string): string => `${rowId}:${colId}`;

  const parseCell = (raw: unknown): TableCell => {
    if (raw === undefined || raw === null) return { text: '' };
    if (typeof raw === 'string' || typeof raw === 'number') return { text: String(raw) };
    const obj = record(raw);
    const tex = text(obj['tex']);
    const txt = text(obj['text']);
    const note = text(obj['note']);
    const tone = toneOf(obj['tone']);
    return {
      ...(tex !== '' ? { tex } : {}),
      ...(txt !== '' ? { text: txt } : {}),
      ...(note !== '' ? { note } : {}),
      ...(tone !== '' ? { tone } : {}),
      ...(obj['hidden'] === true ? { hidden: true } : {}),
    };
  };

  const parseColumn = (raw: unknown, idx: number): TableColumn => {
    const obj = record(raw);
    const id = text(obj['id']) || `c${idx}`;
    const tone = toneOf(obj['tone']);
    return {
      id,
      label: readTableContent(obj['label'], id),
      ...(tone !== '' ? { tone } : {}),
      hidden: obj['hidden'] === true,
    };
  };

  const parseRow = (raw: unknown, idx: number): TableRow => {
    const obj = record(raw);
    const id = text(obj['id']) || `r${idx}`;
    const tone = toneOf(obj['tone']);
    const barSegmentId = text(obj['barSegmentId']);
    const cells: Record<string, TableCell> = {};
    for (const [colId, val] of Object.entries(record(obj['cells']))) {
      cells[colId] = parseCell(val);
    }
    return {
      id,
      label: readTableContent(obj['label'], id),
      ...(tone !== '' ? { tone } : {}),
      ...(barSegmentId !== '' ? { barSegmentId } : {}),
      hidden: obj['hidden'] === true,
      cells,
    };
  };

  const parseLink = (raw: unknown, idx: number): TableLink | null => {
    const obj = record(raw);
    const from = text(obj['from']);
    const to = text(obj['to']);
    if (from === '' || to === '') return null;
    const id = text(obj['id']) || `link-${idx}`;
    const kind = text(obj['kind']) || 'equal';
    const fallbackTone: Exclude<TableTone, ''> = kind === 'diff' ? 'amber' : 'blue';
    const tone = toneOf(obj['tone'], fallbackTone) || fallbackTone;
    return { id, from, to, label: readTableContent(obj['label']), kind, tone };
  };

  const parseBarSegment = (entry: unknown, idx: number): TableBarSegment => {
    const s = record(entry);
    const id = text(s['id']) || `seg-${idx}`;
    const rowId = text(s['rowId']);
    const ratioNum = Number(s['ratio']);
    const ratio = Number.isFinite(ratioNum) && ratioNum > 0 ? ratioNum : 0.25;
    const fallbackTone: Exclude<TableTone, ''> = idx % 2 === 0 ? 'blue' : 'teal';
    const tone = toneOf(s['tone'], fallbackTone) || fallbackTone;
    const formula = readTableContent(s['formula']);
    return {
      id,
      ...(rowId !== '' ? { rowId } : {}),
      label: readTableContent(s['label'], id),
      ...(formula !== '' ? { formula } : {}),
      ratio,
      tone,
      filled: s['filled'] === true,
    };
  };

  const parseBar = (raw: unknown): TableBar | null => {
    if (raw === undefined || raw === null) return null;
    const obj = record(raw);
    const rawSegs = util.list(obj['segments']);
    if (rawSegs.length === 0) return null;
    const summaryRaw = readTableContent(obj['summary']);
    return {
      title: text(obj['title']),
      totalLabel: readTableContent(obj['totalLabel']),
      segments: rawSegs.map(parseBarSegment),
      summary: summaryRaw !== '' ? summaryRaw : null,
    };
  };

  const applyVisibilityAndCells = (
    src: Readonly<Record<string, unknown>>,
    columns: TableColumn[],
    rows: TableRow[],
  ): void => {
    if (Array.isArray(src['visibleColumns'])) {
      const visCols = new Set(src['visibleColumns'].map(text));
      for (const col of columns) col.hidden = !visCols.has(col.id);
    }
    if (Array.isArray(src['visibleRows'])) {
      const visRows = new Set(src['visibleRows'].map(text));
      for (const row of rows) row.hidden = !visRows.has(row.id);
    }
    const rowById = new Map(rows.map((r) => [r.id, r]));
    for (const [key, val] of Object.entries(record(src['cells']))) {
      const parsed = parseCellKey(key);
      const row = parsed ? rowById.get(parsed.rowId) : undefined;
      if (parsed && row) row.cells[parsed.colId] = parseCell(val);
    }
  };

  const parseState = (rawInput: unknown): TableState => {
    const src = record(rawInput);
    const columns = util.list(src['columns']).map(parseColumn);
    const rows = util.list(src['rows']).map(parseRow);
    applyVisibilityAndCells(src, columns, rows);
    const links = util
      .list(src['links'])
      .map(parseLink)
      .filter((item): item is TableLink => item !== null);
    const bar = parseBar(src['bar']);
    const topSummary = readTableContent(src['summary']);
    const summary = topSummary !== '' ? topSummary : (bar?.summary ?? null);
    const barFilled = bar ? bar.segments.filter((s) => s.filled).map((s) => s.id) : [];
    const extraFilled = util.list(src['filledSegments']).map(text).filter(Boolean);
    return {
      title: text(src['title']),
      badge: text(src['badge']),
      cornerLabel: text(src['cornerLabel']) || text(src['corner']),
      caption: text(src['caption']),
      columns,
      rows,
      links,
      bar,
      filledSegments: [...new Set([...barFilled, ...extraFilled])],
      summary,
      highlighted: util.list(src['highlighted']).map(text).filter(Boolean),
      spotlight: src['spotlight'] === true,
    };
  };

  /** Spreads lane pills along one axis (x for top/bottom, y for right) without overlap. */
  const decollideLane = (items: LanePill[], minPos: number, maxPos: number, gap = 6): void => {
    if (items.length <= 1) return;
    items.sort((a, b) => a.center - b.center);
    for (let i = 1; i < items.length; i += 1) {
      const prev = items[i - 1];
      const curr = items[i];
      const needed = prev.center + prev.span / 2 + gap + curr.span / 2;
      if (curr.center < needed) curr.center = needed;
    }
    const last = items[items.length - 1];
    const overflow = Math.max(0, last.center + last.span / 2 - maxPos);
    for (const item of items) {
      const shifted = item.center - overflow;
      item.center = Math.max(minPos + item.span / 2, Math.min(maxPos - item.span / 2, shifted));
    }
  };

  const applyLanePositions = (items: LanePill[], axis: 'horizontal' | 'vertical'): void => {
    for (const item of items) {
      if (axis === 'vertical') {
        item.el.style.left = px(item.fixed);
        item.el.style.top = px(item.center);
        item.el.style.transform = 'translate(0, -50%)';
      } else {
        item.el.style.left = px(item.center);
        item.el.style.top = px(item.fixed);
        item.el.style.transform = 'translate(-50%, -50%)';
      }
    }
  };

  /** Builds geometry for a right-gutter relation arc between two rows of the last column. */
  const buildRightLinkGeom = (
    link: TableLink,
    fb: LessonAnimBox,
    tb: LessonAnimBox,
    geom: { stageW: number; rightTrack: number; pillEl: HTMLDivElement | null },
  ): { pathD: string; dots: Array<[number, number]>; pill: LanePill | null } => {
    const [topB, botB] = fb.cy <= tb.cy ? [fb, tb] : [tb, fb];
    const gutterLeft = Math.max(topB.r + 2, botB.r + 2);
    const avail = Math.max(24, geom.stageW - gutterLeft);
    const bow = Math.min(20, Math.max(12, avail * 0.16)) + geom.rightTrack * 8;
    const ctrlX = gutterLeft + bow;
    let pathD: string;
    let dots: Array<[number, number]>;
    if (link.kind === 'ratio') {
      const sx = tb.r + 2;
      const ex = fb.r + 2;
      pathD = `M ${sx.toFixed(1)} ${tb.cy.toFixed(1)} C ${ctrlX.toFixed(1)} ${tb.cy.toFixed(1)}, ${ctrlX.toFixed(1)} ${fb.cy.toFixed(1)}, ${ex.toFixed(1)} ${fb.cy.toFixed(1)}`;
      dots = [[sx, tb.cy]];
    } else {
      const xTop = topB.r + 2;
      const xBot = botB.r + 2;
      pathD = `M ${xTop.toFixed(1)} ${topB.cy.toFixed(1)} C ${ctrlX.toFixed(1)} ${topB.cy.toFixed(1)}, ${ctrlX.toFixed(1)} ${botB.cy.toFixed(1)}, ${xBot.toFixed(1)} ${botB.cy.toFixed(1)}`;
      dots = [
        [xTop, topB.cy],
        [xBot, botB.cy],
      ];
    }
    const pill =
      geom.pillEl === null
        ? null
        : {
            el: geom.pillEl,
            fixed: Math.min(
              gutterLeft + bow * 0.75 + 5,
              Math.max(gutterLeft + 4, geom.stageW - geom.pillEl.offsetWidth - 2),
            ),
            center: (topB.cy + botB.cy) / 2,
            span: geom.pillEl.offsetHeight,
          };
    return { pathD, dots, pill };
  };

  /** Builds geometry for an inner-column vertical rail dropping down to the bottom lane. */
  const buildInnerRailGeom = (
    fb: LessonAnimBox,
    tb: LessonAnimBox,
    gridBottom: number,
    meta: { stageW: number; pillEl: HTMLDivElement | null },
  ): { pathD: string; stemD: string; dots: Array<[number, number]>; pill: LanePill | null } => {
    const [topB, botB] = fb.cy <= tb.cy ? [fb, tb] : [tb, fb];
    const xTop = topB.r + 1;
    const xBot = botB.r + 1;
    const railX = Math.max(xTop, xBot) + 5.5;
    const r = 4;
    const pathD =
      `M ${xTop.toFixed(1)} ${topB.cy.toFixed(1)} ` +
      `L ${(railX - r).toFixed(1)} ${topB.cy.toFixed(1)} ` +
      `Q ${railX.toFixed(1)} ${topB.cy.toFixed(1)} ${railX.toFixed(1)} ${(topB.cy + r).toFixed(1)} ` +
      `L ${railX.toFixed(1)} ${(botB.cy - r).toFixed(1)} ` +
      `Q ${railX.toFixed(1)} ${botB.cy.toFixed(1)} ${(railX - r).toFixed(1)} ${botB.cy.toFixed(1)} ` +
      `L ${xBot.toFixed(1)} ${botB.cy.toFixed(1)}`;
    const pillY = gridBottom + 17;
    const pillH = meta.pillEl ? meta.pillEl.offsetHeight : 0;
    const pillW = meta.pillEl ? meta.pillEl.offsetWidth : 0;
    const stemD = `M ${railX.toFixed(1)} ${(botB.cy - 2).toFixed(1)} L ${railX.toFixed(1)} ${(pillY - pillH / 2 + 1).toFixed(1)}`;
    const pill =
      meta.pillEl === null
        ? null
        : {
            el: meta.pillEl,
            fixed: pillY,
            center: Math.max(pillW / 2 + 2, Math.min(meta.stageW - pillW / 2 - 2, railX)),
            span: pillW,
          };
    return {
      pathD,
      stemD,
      dots: [
        [xTop, topB.cy],
        [xBot, botB.cy],
      ],
      pill,
    };
  };

  /** Builds geometry for a top or bottom horizontal quadratic relation arc. */
  const buildHorizontalLinkGeom = (
    route: 'top' | 'bottom',
    fb: LessonAnimBox,
    tb: LessonAnimBox,
    meta: { gridBottom: number; pillEl: HTMLDivElement | null },
  ): { pathD: string; dots: Array<[number, number]>; pill: LanePill | null } => {
    const [leftB, rightB] = fb.cx <= tb.cx ? [fb, tb] : [tb, fb];
    const x1 = leftB.cx;
    const x2 = rightB.cx;
    const y1 = route === 'top' ? leftB.t - 2 : leftB.b + 2;
    const y2 = route === 'top' ? rightB.t - 2 : rightB.b + 2;
    const ctrlY = route === 'top' ? Math.max(4, Math.min(y1, y2) - 24) : meta.gridBottom + 24;
    const pathD = `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${((x1 + x2) / 2).toFixed(1)} ${ctrlY.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    const pillH = meta.pillEl ? meta.pillEl.offsetHeight : 0;
    const pillY = route === 'top' ? Math.max(pillH / 2 + 2, ctrlY + 6) : meta.gridBottom + 17;
    const pill =
      meta.pillEl === null
        ? null
        : { el: meta.pillEl, fixed: pillY, center: (x1 + x2) / 2, span: meta.pillEl.offsetWidth };
    return {
      pathD,
      dots: [
        [x1, y1],
        [x2, y2],
      ],
      pill,
    };
  };

  const resolveShiftBadge = (badgeRaw: unknown, rowId: string): unknown => {
    if (badgeRaw === undefined || badgeRaw === null) return '';
    if (typeof badgeRaw === 'string' || typeof badgeRaw === 'number') return String(badgeRaw);
    const obj = record(badgeRaw);
    if (typeof obj['tex'] === 'string' || typeof obj['text'] === 'string') return obj;
    return Object.hasOwn(obj, rowId) ? obj[rowId] : '';
  };

  class RelationTable extends LessonComponents.Base {
    private readonly uid: string;
    private readonly envQuiet: boolean;
    private inputQuiet: boolean;
    private readonly initialInput: unknown;
    private state: TableState;
    private limits: LessonSize | null = null;
    private activeRaf = 0;
    private activeCleanup: (() => void) | null = null;
    private activeResolve: (() => void) | null = null;
    private resizeObserver: ResizeObserver | null = null;
    private layoutRaf = 0;

    private readonly root: HTMLDivElement;
    private readonly headEl: HTMLDivElement;
    private readonly titleEl: HTMLDivElement;
    private readonly badgeEl: HTMLSpanElement;
    private readonly matrixStage: HTMLDivElement;
    private readonly tableShell: HTMLDivElement;
    private readonly gridEl: HTMLDivElement;
    private readonly linksSvg: SVGSVGElement;
    private readonly linksPills: HTMLDivElement;
    private readonly fxEl: HTMLDivElement;
    private readonly fxSvg: SVGSVGElement;
    private readonly barWrap: HTMLDivElement;
    private readonly captionEl: HTMLDivElement;
    private summaryEl: HTMLDivElement | null = null;

    private readonly colEls = new Map<string, HTMLButtonElement>();
    private readonly rowHeadEls = new Map<string, HTMLButtonElement>();
    private readonly cellEls = new Map<string, HTMLButtonElement>();
    private readonly segEls = new Map<string, SegmentHandles>();
    private readonly linkPillEls = new Map<string, HTMLDivElement>();

    readonly call: TeachCall;

    constructor(holder: HTMLElement, input: unknown, env: LessonComponentEnvironment) {
      super();
      this.uid = `lgrt-${++seqId}`;
      this.envQuiet = record(env)['mode'] === 'practice';
      this.inputQuiet = record(input)['mode'] === 'practice';
      this.initialInput = util.clone(input ?? {});
      this.state = parseState(input);

      this.root = element('div', 'lg-rt');
      this.headEl = element('div', 'lg-rt-head');
      this.titleEl = element('div', 'lg-rt-title');
      this.badgeEl = element('span', 'lg-rt-badge');
      this.headEl.append(this.titleEl, this.badgeEl);

      const boardEl = element('div', 'lg-rt-board');
      this.matrixStage = element('div', 'lg-rt-matrix-stage');
      this.tableShell = element('div', 'lg-rt-table-shell');
      this.gridEl = element('div', 'lg-rt-grid');
      this.tableShell.append(this.gridEl);

      this.linksSvg = shape('svg', { class: 'lg-rt-links-svg', 'aria-hidden': 'true' });
      this.linksPills = element('div', 'lg-rt-links-pills');
      this.fxEl = element('div', 'lg-rt-fx');
      this.fxSvg = shape('svg', { class: 'lg-rt-fx-svg', 'aria-hidden': 'true' });
      this.fxEl.append(this.fxSvg);

      this.matrixStage.append(this.tableShell, this.linksSvg, this.linksPills, this.fxEl);
      boardEl.append(this.matrixStage);

      this.barWrap = element('div', 'lg-rt-bar-wrap');
      this.captionEl = element('div', 'lg-rt-caption');
      this.root.append(this.headEl, boardEl, this.barWrap, this.captionEl);
      TeachPaper.mount(holder, this.root);

      this.call = this.createCommands();
      this.render();
      this.installResizeObserver();
      this.scheduleLayoutLinks();
    }

    private cue(kind: LessonSoundCueKind): void {
      if (!this.envQuiet && !this.inputQuiet) Sound.cue(kind);
    }

    private createCommands(): TeachCall {
      return TeachPaper.commands('relation-table', {
        'table.load': (value) => this.cmdLoad(value),
        'table.set': (value) => this.cmdLoad(value),
        'table.reveal': (value, hurry) => this.cmdReveal(value, hurry),
        'table.shift': (value, hurry) => this.cmdShift(value, hurry),
        'table.link': (value, hurry) => this.cmdLink(value, hurry),
        'table.progress': (value, hurry) => this.cmdProgress(value, hurry),
        'table.clear': (value) => this.cmdClear(value),
        'point.highlight': (value) => this.cmdPoint(value, false),
        'point.spotlight': (value) => this.cmdPoint(value, true),
        'point.clear': () => this.cmdPointClear(),
        'positions.rect': (value) => this.cmdRect(value),
      });
    }

    private installResizeObserver(): void {
      if (typeof ResizeObserver === 'undefined') return;
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.root.isConnected) {
          this.resizeObserver?.disconnect();
          return;
        }
        this.scheduleLayoutLinks();
      });
      this.resizeObserver.observe(this.matrixStage);
    }

    private scheduleLayoutLinks(): void {
      if (this.layoutRaf !== 0) cancelAnimationFrame(this.layoutRaf);
      this.layoutRaf = requestAnimationFrame(() => {
        this.layoutRaf = 0;
        if (this.root.isConnected) this.layoutLinks();
      });
    }

    override fit(view: LessonSize | null): LessonSize | null {
      this.limits = TeachPaper.view(view);
      this.applyFit();
      this.scheduleLayoutLinks();
      return null;
    }

    private applyFit(): void {
      TeachPaper.fitScale(this.root, '--lg-rt-k', this.limits, MIN_RT_K);
      if (this.limits !== null && this.root.offsetHeight > this.limits.height) {
        const current = Number(this.root.style.getPropertyValue('--lg-rt-k')) || 1;
        const refined = Math.max(MIN_RT_K, current * (this.limits.height / this.root.offsetHeight));
        this.root.style.setProperty('--lg-rt-k', refined.toFixed(3));
      }
    }

    override stop(): void {
      if (this.layoutRaf !== 0) {
        cancelAnimationFrame(this.layoutRaf);
        this.layoutRaf = 0;
      }
      if (this.activeRaf !== 0) {
        cancelAnimationFrame(this.activeRaf);
        this.activeRaf = 0;
      }
      if (this.activeCleanup !== null) {
        const cleanup = this.activeCleanup;
        this.activeCleanup = null;
        cleanup();
      }
      if (this.activeResolve !== null) {
        const resolve = this.activeResolve;
        this.activeResolve = null;
        resolve();
      }
      this.clearFxLayer();
      this.root.classList.remove('lg-rt-animating');
      TeachPaper.onDetach(this.root, () => this.resizeObserver?.disconnect());
    }

    override getState(): TableState {
      return util.clone(this.state);
    }

    override setState(next: unknown): void {
      this.stop();
      this.inputQuiet = record(next)['mode'] === 'practice';
      this.state = parseState(next);
      TeachPaper.hold(this.root);
      this.render();
      this.applyFit();
      this.layoutLinks();
    }

    private clearFxLayer(): void {
      this.fxSvg.replaceChildren();
      for (const child of [...this.fxEl.children]) {
        if (child !== this.fxSvg) child.remove();
      }
    }

    private runAnimation(
      durationMs: number,
      onFrame: (raw: number) => void,
      onFinish: () => void,
    ): Promise<void> {
      this.stop();
      if (durationMs <= 0) {
        onFrame(1);
        onFinish();
        return Promise.resolve();
      }
      return new Promise((resolve) => {
        this.activeResolve = resolve;
        this.activeCleanup = onFinish;
        const started = performance.now();
        const tick = (now: number): void => {
          const raw = clamp01((now - started) / durationMs);
          onFrame(raw);
          if (raw < 1) {
            this.activeRaf = requestAnimationFrame(tick);
            return;
          }
          this.activeRaf = 0;
          const cleanup = this.activeCleanup;
          const done = this.activeResolve;
          this.activeCleanup = null;
          this.activeResolve = null;
          cleanup?.();
          done?.();
        };
        this.activeRaf = requestAnimationFrame(tick);
      });
    }

    private visibleColumns(): TableColumn[] {
      return this.state.columns.filter((c) => !c.hidden);
    }

    private visibleRows(): TableRow[] {
      return this.state.rows.filter((r) => !r.hidden);
    }

    private emitTap(id: string, kind: 'column' | 'row' | 'cell' | 'segment'): void {
      this.cue('tick');
      this.emit({ name: 'table.tap', id, kind });
    }

    private renderHeaderAndCaption(): void {
      const hasHead = this.state.title !== '' || this.state.badge !== '';
      this.headEl.hidden = !hasHead;
      this.titleEl.hidden = this.state.title === '';
      this.titleEl.replaceChildren();
      if (this.state.title !== '') renderTableLabel(this.titleEl, this.state.title);
      this.badgeEl.hidden = this.state.badge === '';
      this.badgeEl.replaceChildren();
      if (this.state.badge !== '') renderTableLabel(this.badgeEl, this.state.badge);

      const hasCaption = this.state.caption !== '';
      this.captionEl.hidden = !hasCaption;
      this.captionEl.replaceChildren();
      if (hasCaption) renderTableLabel(this.captionEl, this.state.caption);
    }

    private cellAriaLabel(btn: HTMLButtonElement, cellData: TableCell, key: string): string {
      return btn.textContent.trim() || cellData.text || cellData.tex || key;
    }

    private buildCellButton(row: TableRow, col: TableColumn): HTMLButtonElement {
      const cellData = row.cells[col.id] ?? { text: '' };
      const key = cellKey(row.id, col.id);
      const tone = cellData.tone ?? row.tone ?? col.tone ?? '';
      const classes = ['lg-rt-cell'];
      if (tone !== '') classes.push(`lg-rt-tone-${tone}`);
      if (cellData.hidden) classes.push('lg-rt-cell-hidden');
      const cellBtn = element('button', classes.join(' '));
      cellBtn.type = 'button';
      cellBtn.dataset['cellKey'] = key;
      cellBtn.dataset['rowId'] = row.id;
      cellBtn.dataset['colId'] = col.id;

      if (cellData.hidden) {
        cellBtn.append(element('span', 'lg-rt-cell-placeholder', '?'));
      } else {
        const main = element('span', 'lg-rt-cell-main');
        renderTableLabel(main, cellData);
        cellBtn.append(main);
        if (cellData.note) {
          const noteEl = element('span', 'lg-rt-cell-note');
          renderTableLabel(noteEl, cellData.note);
          cellBtn.append(noteEl);
        }
      }
      cellBtn.setAttribute('aria-label', this.cellAriaLabel(cellBtn, cellData, key));
      cellBtn.addEventListener('click', () => this.emitTap(key, 'cell'));
      return cellBtn;
    }

    private renderGrid(): void {
      const cols = this.visibleColumns();
      const rows = this.visibleRows();
      const rowHeadTrack = cols.length >= 3 ? 'minmax(68px, 0.8fr)' : 'minmax(62px, 0.72fr)';
      this.gridEl.style.gridTemplateColumns = `${rowHeadTrack} repeat(${Math.max(1, cols.length)}, minmax(0, 1fr))`;
      this.gridEl.replaceChildren();

      const corner = element('div', 'lg-rt-corner');
      renderTableLabel(corner, this.state.cornerLabel || '项目');
      this.gridEl.append(corner);

      for (const col of cols) {
        const th = element(
          'button',
          col.tone ? `lg-rt-col-head lg-rt-tone-${col.tone}` : 'lg-rt-col-head',
        );
        th.type = 'button';
        th.dataset['colId'] = col.id;
        renderTableLabel(th, col.label);
        th.setAttribute('aria-label', th.textContent.trim() || col.id);
        th.addEventListener('click', () => this.emitTap(col.id, 'column'));
        this.colEls.set(col.id, th);
        this.gridEl.append(th);
      }

      for (const row of rows) {
        const rh = element(
          'button',
          row.tone ? `lg-rt-row-head lg-rt-tone-${row.tone}` : 'lg-rt-row-head',
        );
        rh.type = 'button';
        rh.dataset['rowId'] = row.id;
        const inner = element('span', 'lg-rt-row-head-inner');
        inner.append(element('span', 'lg-rt-row-dot'));
        const labelSpan = element('span');
        renderTableLabel(labelSpan, row.label);
        inner.append(labelSpan);
        rh.append(inner);
        rh.setAttribute('aria-label', rh.textContent.trim() || row.id);
        rh.addEventListener('click', () => this.emitTap(row.id, 'row'));
        this.rowHeadEls.set(row.id, rh);
        this.gridEl.append(rh);

        for (const col of cols) {
          const btn = this.buildCellButton(row, col);
          this.cellEls.set(cellKey(row.id, col.id), btn);
          this.gridEl.append(btn);
        }
      }
    }

    private render(): void {
      this.colEls.clear();
      this.rowHeadEls.clear();
      this.cellEls.clear();
      this.segEls.clear();
      this.linkPillEls.clear();

      this.renderHeaderAndCaption();
      this.renderGrid();
      this.updateLinkLaneClasses();
      this.renderBar();
      this.applyPointState();
    }

    private findCellCoords(
      key: string,
      cols: readonly TableColumn[],
      rows: readonly TableRow[],
    ): { rowIdx: number; colIdx: number } | null {
      const parsed = parseCellKey(key);
      if (parsed === null) return null;
      const colIdx = cols.findIndex((c) => c.id === parsed.colId);
      const rowIdx = rows.findIndex((r) => r.id === parsed.rowId);
      return colIdx < 0 || rowIdx < 0 ? null : { rowIdx, colIdx };
    }

    private classifyLinkRoute(link: TableLink): LinkRoute | null {
      const cols = this.visibleColumns();
      const rows = this.visibleRows();
      const from = this.findCellCoords(link.from, cols, rows);
      const to = this.findCellCoords(link.to, cols, rows);
      if (from === null || to === null) return null;
      if (from.colIdx === to.colIdx && from.rowIdx !== to.rowIdx) {
        return from.colIdx === cols.length - 1 ? 'right' : 'inner-bottom';
      }
      if (from.rowIdx === to.rowIdx && from.colIdx !== to.colIdx) {
        return from.rowIdx === 0 ? 'top' : 'bottom';
      }
      return 'bottom';
    }

    private updateLinkLaneClasses(): void {
      let hasRight = false;
      let hasTop = false;
      let hasBottom = false;
      let hasInnerRail = false;
      for (const link of this.state.links) {
        const route = this.classifyLinkRoute(link);
        if (route === 'right') hasRight = true;
        else if (route === 'top') hasTop = true;
        else if (route === 'inner-bottom') {
          hasBottom = true;
          hasInnerRail = true;
        } else if (route === 'bottom') {
          hasBottom = true;
        }
      }
      this.tableShell.classList.toggle('lg-rt-has-right', hasRight);
      this.tableShell.classList.toggle('lg-rt-has-top', hasTop);
      this.tableShell.classList.toggle('lg-rt-has-bottom', hasBottom);
      this.tableShell.classList.toggle('lg-rt-has-inner-rail', hasInnerRail);
    }

    private buildBarSegment(
      seg: TableBarSegment,
      denom: number,
      filledSet: ReadonlySet<string>,
    ): HTMLButtonElement {
      const pct = (seg.ratio / denom) * 100;
      const isFilled = filledSet.has(seg.id);
      const btn = element(
        'button',
        `lg-rt-seg lg-rt-tone-${seg.tone}${isFilled ? ' lg-rt-seg-filled' : ''}`,
      );
      btn.type = 'button';
      btn.dataset['segId'] = seg.id;
      btn.style.width = `${pct.toFixed(4)}%`;

      const fill = element('span', 'lg-rt-seg-fill');
      fill.style.width = isFilled ? '100%' : '0%';
      const spark = element('span', 'lg-rt-seg-spark');
      fill.append(spark);

      const labelEl = element('span', 'lg-rt-seg-text');
      if (seg.label !== '' && seg.formula !== undefined && seg.formula !== '') {
        renderTableLabel(labelEl, seg.label);
        labelEl.append(document.createTextNode('：'));
        renderTableLabel(labelEl, seg.formula);
      } else {
        renderTableLabel(labelEl, seg.formula ?? seg.label);
      }

      btn.append(fill, labelEl);
      btn.setAttribute('aria-label', labelEl.textContent.trim() || seg.id);
      btn.addEventListener('click', () => this.emitTap(seg.id, 'segment'));
      this.segEls.set(seg.id, { btn, fill, spark, labelEl, seg });
      return btn;
    }

    private renderBar(): void {
      const bar = this.state.bar;
      this.barWrap.replaceChildren();
      this.summaryEl = null;
      if (bar === null || bar.segments.length === 0) {
        this.barWrap.hidden = true;
        return;
      }
      this.barWrap.hidden = false;

      if (bar.title !== '' || bar.totalLabel !== '') {
        const head = element('div', 'lg-rt-bar-head');
        if (bar.title !== '') {
          const title = element('span', 'lg-rt-bar-title');
          renderTableLabel(title, bar.title);
          head.append(title);
        }
        if (bar.totalLabel !== '') {
          const total = element('span', 'lg-rt-bar-total');
          renderTableLabel(total, bar.totalLabel);
          head.append(total);
        }
        this.barWrap.append(head);
      }

      const track = element('div', 'lg-rt-track');
      const denom = Math.max(
        1,
        bar.segments.reduce((acc, s) => acc + s.ratio, 0),
      );
      const filledSet = new Set(this.state.filledSegments);
      for (const seg of bar.segments) track.append(this.buildBarSegment(seg, denom, filledSet));
      this.barWrap.append(track);

      if (this.state.summary !== null && this.state.summary !== '') {
        const sumWrap = element('div', 'lg-rt-summary');
        const brace = shape('svg', {
          class: 'lg-rt-brace-svg',
          viewBox: '0 0 100 16',
          preserveAspectRatio: 'none',
          'aria-hidden': 'true',
        });
        brace.append(shape('path', { class: 'lg-rt-brace-path', d: BRACE_D }));
        const pill = element('div', 'lg-rt-summary-pill');
        renderTableLabel(pill, this.state.summary);
        sumWrap.append(brace, pill);
        this.summaryEl = sumWrap;
        this.barWrap.append(sumWrap);
      }
    }

    private appendLinkSvgGroup(
      meta: { link: TableLink; stroke: string; arrowId: string },
      geom: { pathD: string; stemD: string; dots: Array<[number, number]> },
      pillEl: HTMLDivElement | null,
    ): DrawnLink {
      const { link, stroke, arrowId } = meta;
      const group = shape('g', { 'data-link-id': link.id });
      const mainAttrs: Record<string, string> = {
        d: geom.pathD,
        fill: 'none',
        stroke,
        'stroke-width': '2.4',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      };
      if (link.kind === 'diff') mainAttrs['stroke-dasharray'] = '5 3.5';
      if (link.kind === 'ratio') mainAttrs['marker-end'] = `url(#${arrowId})`;
      const mainPath = shape('path', mainAttrs);
      group.append(mainPath);

      let stemPath: SVGPathElement | null = null;
      if (geom.stemD !== '') {
        stemPath = shape('path', {
          d: geom.stemD,
          fill: 'none',
          stroke,
          'stroke-width': '2',
          'stroke-dasharray': '3 3',
          'stroke-linecap': 'round',
          opacity: '0.85',
        });
        group.append(stemPath);
      }

      const dotEls = geom.dots.map(([dx, dy]) => {
        const dot = shape('circle', {
          cx: dx.toFixed(1),
          cy: dy.toFixed(1),
          r: '3.2',
          fill: stroke,
          stroke: 'var(--th-sheet-a)',
          'stroke-width': '1.4',
        });
        group.append(dot);
        return dot;
      });

      this.linksSvg.append(group);
      return { mainPath, stemPath, dotEls, pillEl, isDashed: link.kind === 'diff', len: 120 };
    }

    private computeLinkGeometry(
      route: LinkRoute,
      link: TableLink,
      boxes: {
        fb: LessonAnimBox;
        tb: LessonAnimBox;
        gridBottom: number;
        pillEl: HTMLDivElement | null;
      },
      lanes: {
        stageW: number;
        rightTrack: { value: number };
        rightPills: LanePill[];
        topPills: LanePill[];
        bottomPills: LanePill[];
      },
    ): { pathD: string; stemD: string; dots: Array<[number, number]> } {
      if (route === 'right') {
        const built = buildRightLinkGeom(link, boxes.fb, boxes.tb, {
          stageW: lanes.stageW,
          rightTrack: lanes.rightTrack.value,
          pillEl: boxes.pillEl,
        });
        lanes.rightTrack.value += 1;
        if (built.pill) lanes.rightPills.push(built.pill);
        return { pathD: built.pathD, stemD: '', dots: built.dots };
      }
      if (route === 'inner-bottom') {
        const built = buildInnerRailGeom(boxes.fb, boxes.tb, boxes.gridBottom, {
          stageW: lanes.stageW,
          pillEl: boxes.pillEl,
        });
        if (built.pill) lanes.bottomPills.push(built.pill);
        return { pathD: built.pathD, stemD: built.stemD, dots: built.dots };
      }
      const built = buildHorizontalLinkGeom(route, boxes.fb, boxes.tb, {
        gridBottom: boxes.gridBottom,
        pillEl: boxes.pillEl,
      });
      if (built.pill) (route === 'top' ? lanes.topPills : lanes.bottomPills).push(built.pill);
      return { pathD: built.pathD, stemD: '', dots: built.dots };
    }

    private drawSingleLink(
      link: TableLink,
      scale: LessonAnimScale,
      gridBottom: number,
      lanes: {
        stageW: number;
        rightTrack: { value: number };
        rightPills: LanePill[];
        topPills: LanePill[];
        bottomPills: LanePill[];
        markers: LessonAnimArrowEntry[];
      },
    ): DrawnLink | null {
      const route = this.classifyLinkRoute(link);
      const fromEl = this.cellEls.get(link.from);
      const toEl = this.cellEls.get(link.to);
      if (route === null || !fromEl || !toEl) return null;

      const stroke = toneVar(link.tone);
      for (const el of [fromEl, toEl]) {
        el.classList.add('lg-rt-linked');
        el.style.setProperty('--lg-rt-link-color', stroke);
      }

      const arrowId = `${this.uid}-arr-${link.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
      if (link.kind === 'ratio') lanes.markers.push([arrowId, stroke]);

      let pillEl: HTMLDivElement | null = null;
      if (link.label !== '') {
        pillEl = element('div', `lg-rt-link-pill lg-rt-pill-${link.tone}`);
        pillEl.dataset['linkId'] = link.id;
        renderTableLabel(pillEl, link.label);
        this.linksPills.append(pillEl);
        this.linkPillEls.set(link.id, pillEl);
      }

      const geom = this.computeLinkGeometry(
        route,
        link,
        { fb: measureIn(fromEl, scale), tb: measureIn(toEl, scale), gridBottom, pillEl },
        lanes,
      );
      return this.appendLinkSvgGroup({ link, stroke, arrowId }, geom, pillEl);
    }

    private prepareAnimatedLinks(items: DrawnLink[]): void {
      for (const item of items) {
        item.len = Math.max(1, item.mainPath.getTotalLength());
        item.mainPath.style.strokeDasharray = item.len.toFixed(1);
        item.mainPath.style.strokeDashoffset = item.len.toFixed(1);
        if (item.stemPath !== null) item.stemPath.style.opacity = '0';
        for (const dot of item.dotEls) dot.style.opacity = '0';
        if (item.pillEl !== null) {
          item.pillEl.style.opacity = '0';
          item.pillEl.dataset['baseTransform'] = item.pillEl.style.transform;
          item.pillEl.style.transform = `${item.pillEl.style.transform} scale(0.75)`;
        }
      }
    }

    private layoutLinks(animatePaths = false): DrawnLink[] {
      this.linksSvg.replaceChildren();
      this.linksPills.replaceChildren();
      this.linkPillEls.clear();
      for (const el of this.cellEls.values()) {
        el.classList.remove('lg-rt-linked');
        el.style.removeProperty('--lg-rt-link-color');
      }
      if (this.state.links.length === 0) return [];

      const scale = stageScale(this.matrixStage);
      const stageW = this.matrixStage.offsetWidth;
      const stageH = this.matrixStage.offsetHeight;
      if (stageW <= 0 || stageH <= 0) return [];

      this.linksSvg.setAttribute('viewBox', `0 0 ${stageW.toFixed(1)} ${stageH.toFixed(1)}`);
      const gridBox = measureIn(this.gridEl, scale);
      const lanes = {
        stageW,
        rightTrack: { value: 0 },
        rightPills: [] as LanePill[],
        topPills: [] as LanePill[],
        bottomPills: [] as LanePill[],
        markers: [] as LessonAnimArrowEntry[],
      };

      const drawnItems: DrawnLink[] = [];
      for (const link of this.state.links) {
        const drawn = this.drawSingleLink(link, scale, gridBox.b, lanes);
        if (drawn !== null) drawnItems.push(drawn);
      }

      if (lanes.markers.length > 0) {
        this.linksSvg.prepend(arrowDefs(lanes.markers, { width: 6, height: 6, refX: 6 }));
      }
      decollideLane(lanes.rightPills, 4, stageH - 4, 6);
      applyLanePositions(lanes.rightPills, 'vertical');
      decollideLane(lanes.topPills, 2, stageW - 2, 6);
      applyLanePositions(lanes.topPills, 'horizontal');
      decollideLane(lanes.bottomPills, 2, stageW - 2, 6);
      applyLanePositions(lanes.bottomPills, 'horizontal');

      this.applyPointState();
      if (animatePaths) this.prepareAnimatedLinks(drawnItems);
      return drawnItems;
    }

    private cmdLoad(value: unknown): void {
      this.stop();
      this.inputQuiet = record(value)['mode'] === 'practice';
      this.state = parseState(value);
      this.render();
      this.applyFit();
      this.layoutLinks();
    }

    private pushColumnRevealTargets(colIds: ReadonlySet<string>, out: HTMLButtonElement[]): void {
      for (const cid of colIds) {
        const h = this.colEls.get(cid);
        if (h) out.push(h);
        for (const row of this.visibleRows()) {
          const c = this.cellEls.get(cellKey(row.id, cid));
          if (c) out.push(c);
        }
      }
    }

    private pushRowRevealTargets(rowIds: ReadonlySet<string>, out: HTMLButtonElement[]): void {
      for (const rid of rowIds) {
        const rh = this.rowHeadEls.get(rid);
        if (rh) out.push(rh);
        for (const col of this.visibleColumns()) {
          const c = this.cellEls.get(cellKey(rid, col.id));
          if (c) out.push(c);
        }
      }
    }

    private unhideRevealTargets(
      rowIds: ReadonlySet<string>,
      colIds: ReadonlySet<string>,
      cellKeys: ReadonlySet<string>,
    ): void {
      for (const col of this.state.columns) {
        if (colIds.has(col.id)) col.hidden = false;
      }
      for (const row of this.state.rows) {
        if (rowIds.has(row.id)) row.hidden = false;
        for (const [colId, cell] of Object.entries(row.cells)) {
          if (cell && cellKeys.has(cellKey(row.id, colId))) delete cell.hidden;
        }
      }
    }

    private cmdReveal(value: unknown, hurry: boolean): Promise<void> {
      const spec = record(value);
      const rowIds = new Set(util.list(spec['rows']).map(text).filter(Boolean));
      const colIds = new Set(
        [...util.list(spec['cols']), ...util.list(spec['columns'])].map(text).filter(Boolean),
      );
      const cellKeys = new Set(util.list(spec['cells']).map(text).filter(Boolean));
      const dur = hurry ? 0 : Math.max(120, Number(spec['duration']) || 460);

      this.unhideRevealTargets(rowIds, colIds, cellKeys);
      this.render();
      this.applyFit();
      this.layoutLinks();

      const targets: HTMLButtonElement[] = [];
      this.pushColumnRevealTargets(colIds, targets);
      this.pushRowRevealTargets(rowIds, targets);
      for (const k of cellKeys) {
        const c = this.cellEls.get(k);
        if (c) targets.push(c);
      }
      const unique = [...new Set(targets)];
      if (unique.length === 0 || dur <= 0) return Promise.resolve();

      this.cue('pop');
      this.root.classList.add('lg-rt-animating');
      for (const el of unique) {
        el.style.opacity = '0';
        el.style.transform = 'scale(0.86) translateY(6px)';
      }

      return this.runAnimation(
        dur,
        (raw) => {
          const u = easeOut(raw);
          for (const el of unique) {
            el.style.opacity = String(u);
            el.style.transform = `scale(${lerp(0.86, 1, u).toFixed(3)}) translateY(${lerp(6, 0, u).toFixed(1)}px)`;
          }
        },
        () => {
          this.root.classList.remove('lg-rt-animating');
          for (const el of unique) {
            el.style.opacity = '';
            el.style.transform = '';
          }
          this.layoutLinks();
        },
      );
    }

    private createShiftPath(
      sb: LessonAnimBox,
      db: LessonAnimBox,
      cx: number,
      cy: number,
    ): { path: SVGPathElement; len: number } {
      const path = shape('path', {
        d: `M ${sb.cx.toFixed(1)} ${sb.cy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${db.cx.toFixed(1)} ${db.cy.toFixed(1)}`,
        fill: 'none',
        stroke: 'var(--th-accent)',
        'stroke-width': '2.4',
        'stroke-linecap': 'round',
        'marker-end': `url(#${this.uid}-shift-arr)`,
        opacity: '0.9',
      });
      const len = Math.max(1, path.getTotalLength());
      path.style.strokeDasharray = len.toFixed(1);
      path.style.strokeDashoffset = len.toFixed(1);
      this.fxSvg.append(path);
      return { path, len };
    }

    private createShiftFlight(
      rowId: string,
      cols: { fromColId: string; toColId: string },
      badgeRaw: unknown,
      scale: LessonAnimScale,
    ): ShiftFlight | null {
      const srcEl = this.cellEls.get(cellKey(rowId, cols.fromColId));
      const dstEl = this.cellEls.get(cellKey(rowId, cols.toColId));
      if (!srcEl || !dstEl) return null;
      const sb = measureIn(srcEl, scale);
      const db = measureIn(dstEl, scale);
      const cx = (sb.cx + db.cx) / 2;
      const cy =
        Math.min(sb.cy, db.cy) - Math.min(28, Math.max(16, Math.abs(db.cx - sb.cx) * 0.18));

      const pillContent = resolveShiftBadge(badgeRaw, rowId);
      let pillEl: HTMLDivElement | null = null;
      if (pillContent !== '') {
        pillEl = element('div', 'lg-rt-fly-pill');
        renderTableLabel(pillEl, pillContent);
        pillEl.style.left = px(sb.cx);
        pillEl.style.top = px(sb.cy);
        pillEl.style.opacity = '0';
        this.fxEl.append(pillEl);
      }

      const { path, len } = this.createShiftPath(sb, db, cx, cy);
      dstEl.style.opacity = '0';
      dstEl.style.transform = 'scale(0.84)';
      return {
        dstEl,
        pillEl,
        path,
        len,
        sx: sb.cx,
        sy: sb.cy,
        cx,
        cy,
        tx: db.cx,
        ty: db.cy,
        landed: false,
      };
    }

    private stepShiftFlight(
      f: ShiftFlight,
      idx: number,
      timing: { raw: number; stagger: number; count: number },
    ): void {
      const local = clamp01(
        (timing.raw - idx * timing.stagger) / (1 - timing.stagger * (timing.count - 1)),
      );
      const arcU = easeInOut(clamp01(local / 0.68));
      f.path.style.strokeDashoffset = (f.len * (1 - arcU)).toFixed(1);
      const fadeOut = local > 0.72 ? 1 - clamp01((local - 0.72) / 0.24) : 1;
      f.path.style.opacity = (0.88 * fadeOut).toFixed(3);

      if (f.pillEl !== null) {
        const flyU = easeInOut(clamp01((local - 0.05) / 0.62));
        f.pillEl.style.left = px(quad(f.sx, f.cx, f.tx, flyU));
        f.pillEl.style.top = px(quad(f.sy, f.cy, f.ty, flyU));
        const alpha = Math.min(easeOut(clamp01(local / 0.14)), 1 - clamp01((local - 0.68) / 0.2));
        f.pillEl.style.opacity = String(alpha);
        f.pillEl.style.transform = `translate(-50%, -50%) scale(${lerp(0.92, 1.05, Math.sin(flyU * Math.PI)).toFixed(3)})`;
      }

      const landU = easeOut(clamp01((local - 0.58) / 0.34));
      f.dstEl.style.opacity = String(landU);
      f.dstEl.style.transform = `scale(${lerp(0.84, 1, landU).toFixed(3)})`;
      if (local >= 0.64 && !f.landed) {
        f.landed = true;
        f.dstEl.classList.add('lg-rt-pulse');
        if (idx === 0) this.cue('pop');
      }
    }

    private applyShiftUpdates(
      shiftRowIds: readonly string[],
      toColId: string,
      updates: Readonly<Record<string, unknown>>,
    ): void {
      for (const row of this.state.rows) {
        if (!shiftRowIds.includes(row.id)) continue;
        if (Object.hasOwn(updates, row.id)) {
          row.cells[toColId] = parseCell(updates[row.id]);
        } else {
          const cell = row.cells[toColId];
          if (cell) delete cell.hidden;
        }
      }
    }

    private animateShiftFlights(
      flights: readonly ShiftFlight[],
      toHead: HTMLButtonElement | null,
      dur: number,
    ): Promise<void> {
      if (toHead !== null) {
        toHead.style.opacity = '0';
        toHead.style.transform = 'translateY(-4px)';
      }
      this.root.classList.add('lg-rt-animating');
      this.cue('move');
      const stagger = flights.length > 1 ? 0.14 / (flights.length - 1) : 0;

      return this.runAnimation(
        dur,
        (raw) => {
          if (toHead !== null) {
            const hu = easeOut(raw / 0.25);
            toHead.style.opacity = String(hu);
            toHead.style.transform = `translateY(${lerp(-4, 0, hu).toFixed(1)}px)`;
          }
          flights.forEach((f, idx) =>
            this.stepShiftFlight(f, idx, { raw, stagger, count: flights.length }),
          );
        },
        () => {
          this.root.classList.remove('lg-rt-animating');
          if (toHead !== null) {
            toHead.style.opacity = '';
            toHead.style.transform = '';
          }
          for (const f of flights) {
            f.dstEl.style.opacity = '';
            f.dstEl.style.transform = '';
            f.dstEl.classList.remove('lg-rt-pulse');
          }
          this.clearFxLayer();
          this.layoutLinks();
        },
      );
    }

    private resolveShiftRowIds(
      spec: Readonly<Record<string, unknown>>,
      updates: Readonly<Record<string, unknown>>,
    ): string[] {
      const explicitRows = util.list(spec['rows']).map(text).filter(Boolean);
      if (explicitRows.length > 0) return explicitRows;
      const updateKeys = Object.keys(updates);
      return updateKeys.length > 0 ? updateKeys : this.visibleRows().map((r) => r.id);
    }

    private cmdShift(value: unknown, hurry: boolean): Promise<void> {
      const spec = record(value);
      const fromColId = text(spec['fromCol']);
      const toColId = text(spec['toCol']);
      const fromCol = this.state.columns.find((c) => c.id === fromColId);
      const toCol = this.state.columns.find((c) => c.id === toColId);
      if (!fromCol || !toCol) return Promise.resolve();

      fromCol.hidden = false;
      toCol.hidden = false;

      const updates = record(spec['updates']);
      const shiftRowIds = this.resolveShiftRowIds(spec, updates);
      this.applyShiftUpdates(shiftRowIds, toColId, updates);
      this.render();
      this.applyFit();
      this.layoutLinks();

      const dur = hurry ? 0 : Math.max(260, Number(spec['duration']) || 960);
      const stageW = this.matrixStage.offsetWidth;
      const stageH = this.matrixStage.offsetHeight;
      if (dur <= 0 || stageW <= 0 || stageH <= 0) return Promise.resolve();

      const scale = stageScale(this.matrixStage);
      const flights = shiftRowIds
        .map((rowId) =>
          this.createShiftFlight(
            rowId,
            { fromColId, toColId },
            spec['badges'] ?? spec['badge'],
            scale,
          ),
        )
        .filter((f): f is ShiftFlight => f !== null);
      if (flights.length === 0) return Promise.resolve();

      this.fxSvg.setAttribute('viewBox', `0 0 ${stageW.toFixed(1)} ${stageH.toFixed(1)}`);
      this.fxSvg.prepend(
        arrowDefs([[`${this.uid}-shift-arr`, 'var(--th-accent)']], {
          width: 6,
          height: 6,
          refX: 7,
        }),
      );
      return this.animateShiftFlights(flights, this.colEls.get(toColId) ?? null, dur);
    }

    private cmdLink(value: unknown, hurry: boolean): Promise<void> {
      const spec = record(value);
      const rawLinks = Array.isArray(value) ? value : util.list(spec['links']);
      const parsed = rawLinks.map(parseLink).filter((item): item is TableLink => item !== null);
      this.state.links = spec['append'] === true ? [...this.state.links, ...parsed] : parsed;
      this.updateLinkLaneClasses();
      this.applyFit();

      const dur = hurry ? 0 : Math.max(180, Number(spec['duration']) || 680);
      if (this.state.links.length === 0 || dur <= 0) {
        this.layoutLinks(false);
        return Promise.resolve();
      }

      const items = this.layoutLinks(true);
      if (items.length === 0) return Promise.resolve();

      this.cue('merge');
      return this.runAnimation(
        dur,
        (raw) => {
          const lineU = easeInOut(clamp01(raw / 0.66));
          const pillU = easeOut(clamp01((raw - 0.36) / 0.52));
          for (const item of items) {
            item.mainPath.style.strokeDashoffset = (item.len * (1 - lineU)).toFixed(1);
            if (item.stemPath !== null) {
              item.stemPath.style.opacity = (0.85 * easeOut(clamp01((raw - 0.25) / 0.4))).toFixed(
                3,
              );
            }
            const dotOp = String(easeOut(clamp01(raw / 0.25)));
            for (const dot of item.dotEls) dot.style.opacity = dotOp;
            if (item.pillEl !== null) {
              item.pillEl.style.opacity = String(pillU);
              const base = item.pillEl.dataset['baseTransform'] ?? '';
              item.pillEl.style.transform = `${base} scale(${lerp(0.75, 1, pillU).toFixed(3)})`;
            }
          }
        },
        () => {
          for (const item of items) {
            item.mainPath.style.strokeDashoffset = '';
            item.mainPath.style.strokeDasharray = item.isDashed ? '5 3.5' : '';
            if (item.stemPath !== null) item.stemPath.style.opacity = '';
            for (const dot of item.dotEls) dot.style.opacity = '';
            if (item.pillEl !== null) {
              item.pillEl.style.opacity = '';
              item.pillEl.style.transform = item.pillEl.dataset['baseTransform'] ?? '';
            }
          }
        },
      );
    }

    private highlightMatchingRows(bar: TableBar, validIds: readonly string[]): void {
      const matchingRowIds: string[] = [];
      for (const segId of validIds) {
        const seg = bar.segments.find((s) => s.id === segId);
        for (const row of this.state.rows) {
          if (row.id === segId || row.barSegmentId === segId || seg?.rowId === row.id) {
            matchingRowIds.push(row.id);
          }
        }
      }
      if (matchingRowIds.length > 0) {
        this.state.highlighted = [...new Set([...matchingRowIds, ...validIds])];
        this.state.spotlight = false;
      }
    }

    private animateProgressTargets(
      targets: readonly SegmentHandles[],
      sumEl: HTMLDivElement | null,
      dur: number,
    ): Promise<void> {
      for (const entry of targets) {
        entry.fill.style.width = '0%';
        entry.spark.style.opacity = '1';
        entry.labelEl.style.opacity = '0';
      }
      if (sumEl !== null) {
        sumEl.style.opacity = '0';
        sumEl.style.transform = 'translateY(6px) scale(0.92)';
      }
      this.root.classList.add('lg-rt-animating');
      this.cue('move');
      let summaryChimed = false;

      return this.runAnimation(
        dur,
        (raw) => {
          const u = easeInOut(clamp01(raw / (sumEl !== null ? 0.72 : 1)));
          for (const entry of targets) {
            entry.fill.style.width = `${(u * 100).toFixed(2)}%`;
            entry.spark.style.opacity = u > 0.04 && u < 0.96 ? '1' : '0';
            entry.labelEl.style.opacity = String(easeOut(clamp01((u - 0.35) / 0.5)));
          }
          if (sumEl !== null) {
            const su = easeOut(clamp01((raw - 0.64) / 0.34));
            sumEl.style.opacity = String(su);
            sumEl.style.transform = `translateY(${lerp(6, 0, su).toFixed(1)}px) scale(${lerp(0.92, 1, su).toFixed(3)})`;
            if (raw >= 0.68 && !summaryChimed) {
              summaryChimed = true;
              this.cue('pop');
            }
          }
        },
        () => {
          this.root.classList.remove('lg-rt-animating');
          for (const entry of targets) {
            entry.fill.style.width = '100%';
            entry.spark.style.opacity = '0';
            entry.labelEl.style.opacity = '';
          }
          if (sumEl !== null) {
            sumEl.style.opacity = '';
            sumEl.style.transform = '';
          }
        },
      );
    }

    private recordFilledSegments(validIds: readonly string[]): string[] {
      const prevFilled = new Set(this.state.filledSegments);
      const newlyFilled = validIds.filter((id) => !prevFilled.has(id));
      for (const id of validIds) prevFilled.add(id);
      this.state.filledSegments = [...prevFilled];
      return newlyFilled.length > 0 ? newlyFilled : [...validIds];
    }

    private parseProgressSegmentIds(
      spec: Readonly<Record<string, unknown>>,
      bar: TableBar,
    ): string[] {
      const segIds = util
        .list(spec['segmentIds'] ?? spec['segments'] ?? spec['id'])
        .map(text)
        .filter(Boolean);
      return segIds.filter((id) => bar.segments.some((s) => s.id === id));
    }

    private cmdProgress(value: unknown, hurry: boolean): Promise<void> {
      const bar = this.state.bar;
      if (bar === null) return Promise.resolve();
      const spec = record(value);
      const validIds = this.parseProgressSegmentIds(spec, bar);
      const newSummary = readTableContent(spec['summary']);
      if (validIds.length === 0 && newSummary === '') return Promise.resolve();

      const animateIds = this.recordFilledSegments(validIds);
      if (newSummary !== '') this.state.summary = newSummary;

      this.highlightMatchingRows(bar, validIds);
      this.renderBar();
      this.applyPointState();
      this.applyFit();
      this.scheduleLayoutLinks();

      const dur = hurry ? 0 : Math.max(220, Number(spec['duration']) || 820);
      if (dur <= 0) return Promise.resolve();

      const targets = animateIds
        .map((id) => this.segEls.get(id))
        .filter((entry): entry is SegmentHandles => entry !== undefined);
      return this.animateProgressTargets(targets, newSummary !== '' ? this.summaryEl : null, dur);
    }

    private cmdClear(value: unknown): void {
      this.stop();
      if (record(value)['reset'] === true) {
        this.state = parseState(this.initialInput);
        this.render();
        this.applyFit();
        this.layoutLinks();
        return;
      }
      this.state.links = [];
      this.state.highlighted = [];
      this.state.spotlight = false;
      this.updateLinkLaneClasses();
      this.layoutLinks();
      this.applyPointState();
      this.applyFit();
    }

    private cmdPoint(value: unknown, spotlight: boolean): void {
      const ids =
        typeof value === 'object' && value !== null && !Array.isArray(value)
          ? util
              .list(record(value)['ids'] ?? record(value)['id'])
              .map(text)
              .filter(Boolean)
          : util.list(value).map(text).filter(Boolean);
      this.state.highlighted = ids;
      this.state.spotlight = spotlight && ids.length > 0;
      this.applyPointState();
    }

    private cmdPointClear(): void {
      this.state.highlighted = [];
      this.state.spotlight = false;
      this.applyPointState();
    }

    private setFocusClasses(el: Element, hiClass: string, on: boolean, spot: boolean): void {
      el.classList.toggle(hiClass, on);
      el.classList.toggle('lg-rt-dim', spot && !on);
    }

    private isCellHighlighted(key: string, hi: ReadonlySet<string>): boolean {
      if (hi.has(key)) return true;
      const p = parseCellKey(key);
      return p !== null && (hi.has(p.rowId) || hi.has(p.colId));
    }

    private applyPointState(): void {
      const hi = new Set(this.state.highlighted);
      const spot = this.state.spotlight && hi.size > 0;
      for (const [colId, el] of this.colEls) {
        this.setFocusClasses(el, 'lg-rt-hi', hi.has(colId), spot);
      }
      for (const [rowId, el] of this.rowHeadEls) {
        this.setFocusClasses(el, 'lg-rt-hi', hi.has(rowId), spot);
      }
      for (const [key, el] of this.cellEls) {
        this.setFocusClasses(el, 'lg-rt-hi', this.isCellHighlighted(key, hi), spot);
      }
      for (const [segId, entry] of this.segEls) {
        const on = hi.has(segId) || hi.has(`bar:${segId}`) || hi.has('bar');
        this.setFocusClasses(entry.btn, 'lg-rt-seg-hi', on, spot);
      }
      for (const [linkId, pill] of this.linkPillEls) {
        this.setFocusClasses(pill, 'lg-rt-pill-hi', hi.has(linkId), spot);
      }
    }

    private findNamedTarget(id: string): Element | null {
      const key = id.startsWith('bar:') ? id.slice(4) : id;
      return (
        this.cellEls.get(id) ??
        this.rowHeadEls.get(id) ??
        this.colEls.get(id) ??
        this.segEls.get(key)?.btn ??
        this.linkPillEls.get(id) ??
        null
      );
    }

    private findTarget(id: string): Element | null {
      if (id === '' || id === 'root') return this.root;
      if (id === 'bar') return this.barWrap.hidden ? null : this.barWrap;
      if (id === 'summary') return this.summaryEl;
      return this.findNamedTarget(id);
    }

    private cmdRect(value: unknown): TeachRect | null {
      const id = text(typeof value === 'object' && value !== null ? record(value)['id'] : value);
      return TeachPaper.rect(this.findTarget(id));
    }
  }

  LessonComponents.register('relation-table', {
    interfaces: ['table', 'point', 'positions'],
    fluid: true,
    create: (holder, input, env) => new RelationTable(holder, input, env),
  });
}
