// CaseTree (logic/case-tree): live branching decision and candidate-verification
// tree with responsive SVG connectors (wide fan-out and narrow left-rail trunk).
// Zero dependency on music/.
//
// Inputs: { title?, badge?, root, branches: [{ id, cond, body?, note?, hidden?,
// keepLabel?, dropLabel?, roots?: [{ id, label, hidden? }] }], kept?, dismissed?,
// branchLabels?, keptRoots?, dismissedRoots?, summary?, caption? }.
// Interfaces: branch, point, positions.
//   branch.load      load root, branches, candidate roots, summary, caption
//   branch.open      smoothly reveal branch ID(s) and draw SVG curves
//   branch.keep      stamp branch ID(s) valid
//   branch.dismiss   stamp branch ID(s) invalid / contradiction
//   branch.test      reveal, keep or dismiss candidate root chips
//   branch.summary   reveal final summary pill below the tree
//   point.highlight / point.spotlight / point.clear
//   positions.rect   bounding rect of any branch/chip/root/summary id or root
// Events: { name: 'branch.tap', id }.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  type TreeContent = string | { readonly tex?: string; readonly text?: string };

  interface CandidateChip {
    id: string;
    label: TreeContent;
    hidden?: boolean;
  }

  interface TreeBranch {
    id: string;
    cond: TreeContent;
    body?: TreeContent;
    note?: string;
    hidden?: boolean;
    keepLabel?: string;
    dropLabel?: string;
    roots?: CandidateChip[];
  }

  interface CaseTreeState {
    title: string;
    badge: string;
    root: TreeContent;
    branches: TreeBranch[];
    opened: string[];
    kept: string[];
    dismissed: string[];
    branchLabels: Partial<Record<string, string>>;
    revealedRoots: string[];
    keptRoots: string[];
    dismissedRoots: string[];
    summary: string;
    caption: string;
    highlighted: string[];
    spotlighted: string[];
  }

  interface CardMeasure {
    readonly id: string;
    readonly left: number;
    readonly top: number;
    readonly height: number;
    readonly cx: number;
  }

  interface TreeRenderOpts {
    readonly noAnim?: boolean;
    readonly newOpen?: readonly string[];
    readonly newStamps?: readonly string[];
    readonly newChips?: readonly string[];
    readonly newSummary?: boolean;
  }

  interface TreeAnimIds {
    readonly open: readonly string[];
    readonly stamps: readonly string[];
    readonly chips: readonly string[];
  }

  const resolveAnimIds = (opts: TreeRenderOpts): TreeAnimIds =>
    opts.noAnim === true
      ? { open: [], stamps: [], chips: [] }
      : {
          open: opts.newOpen ?? [],
          stamps: opts.newStamps ?? [],
          chips: opts.newChips ?? [],
        };

  const MIN_TREE_K = 0.68;

  const util = LessonComponents.util;
  const { element, shape, text, record, words, writeMath } = TeachPaper;

  const readTreeContent = (raw: unknown): TreeContent => {
    if (typeof raw === 'object' && raw !== null) {
      const obj = record(raw);
      const tex = text(obj['tex']);
      return tex !== '' ? { tex } : text(obj['text']) !== '' ? { text: text(obj['text']) } : '';
    }
    return text(raw);
  };

  const parseCandidateChip = (raw: unknown): CandidateChip => {
    const obj = record(raw);
    return {
      id: text(obj['id']),
      label: readTreeContent(obj['label']),
      ...(obj['hidden'] === true ? { hidden: true } : {}),
    };
  };

  const parseBranch = (raw: unknown): TreeBranch => {
    const obj = record(raw);
    const bodyRaw = obj['body'];
    const note = text(obj['note']);
    const keepLabel = text(obj['keepLabel']);
    const dropLabel = text(obj['dropLabel']);
    const roots = Array.isArray(obj['roots']) ? obj['roots'].map(parseCandidateChip) : undefined;
    return {
      id: text(obj['id']),
      cond: readTreeContent(obj['cond']),
      ...(bodyRaw !== undefined && bodyRaw !== '' ? { body: readTreeContent(bodyRaw) } : {}),
      ...(note !== '' ? { note } : {}),
      ...(obj['hidden'] === true ? { hidden: true } : {}),
      ...(keepLabel !== '' ? { keepLabel } : {}),
      ...(dropLabel !== '' ? { dropLabel } : {}),
      ...(roots !== undefined ? { roots } : {}),
    };
  };

  const defaultOpenedAndRoots = (
    branches: readonly TreeBranch[],
    explicitOpened: unknown,
    explicitRevealed: unknown,
  ): { opened: string[]; revealedRoots: string[] } => {
    const opened: string[] = Array.isArray(explicitOpened)
      ? explicitOpened.map(text)
      : branches.filter((b) => b.hidden !== true).map((b) => b.id);
    const revealedRoots: string[] = Array.isArray(explicitRevealed)
      ? explicitRevealed.map(text)
      : branches.flatMap((b) => (b.roots ?? []).filter((r) => r.hidden !== true).map((r) => r.id));
    return { opened, revealedRoots };
  };

  const initTreeState = (raw: unknown): CaseTreeState => {
    const i = record(raw);
    const branches = util.list(i['branches']).map(parseBranch);
    const { opened, revealedRoots } = defaultOpenedAndRoots(
      branches,
      i['opened'],
      i['revealedRoots'],
    );
    return {
      title: text(i['title']),
      badge: text(i['badge']),
      root: readTreeContent(i['root']),
      branches,
      opened,
      kept: util.list(i['kept']).map(text),
      dismissed: util.list(i['dismissed']).map(text),
      branchLabels: words(i['branchLabels']),
      revealedRoots,
      keptRoots: util.list(i['keptRoots']).map(text),
      dismissedRoots: util.list(i['dismissedRoots']).map(text),
      summary: text(i['summary']),
      caption: text(i['caption']),
      highlighted: util.list(i['highlighted']).map(text),
      spotlighted: util.list(i['spotlighted']).map(text),
    };
  };

  const appendDistinct = (target: string[], incoming: readonly string[]): void => {
    for (const id of incoming) {
      if (id !== '' && !target.includes(id)) target.push(id);
    }
  };

  const excludeIds = (source: readonly string[], blocked: readonly string[]): string[] =>
    source.filter((x) => !blocked.includes(x));

  const normalizeBranchPayload = (v: unknown): Readonly<Record<string, unknown>> =>
    v !== null && typeof v === 'object' && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : { ids: v };

  const isStackedLayout = (boxes: readonly CardMeasure[], canvasWidth: number): boolean => {
    const first = boxes.at(0);
    const second = boxes.at(1);
    if (first === undefined) return false;
    const verticalPair =
      second !== undefined &&
      Math.abs(second.left - first.left) < 12 &&
      second.top > first.top + 10;
    return verticalPair || (canvasWidth <= 460 && first.left >= 16);
  };

  const connectorGeometry = (
    box: CardMeasure,
    anchor: { rootCx: number; rootBottom: number; railX: number; turnY: number; stacked: boolean },
  ): { d: string; endX: number; endY: number } => {
    const { rootCx, rootBottom } = anchor;
    if (anchor.stacked) {
      const cy = box.top + Math.min(26, box.height * 0.45);
      const r = 7;
      const { railX, turnY } = anchor;
      const d =
        `M ${rootCx.toFixed(1)} ${rootBottom.toFixed(1)} ` +
        `L ${rootCx.toFixed(1)} ${turnY.toFixed(1)} ` +
        `Q ${rootCx.toFixed(1)} ${(turnY + r).toFixed(1)} ${(rootCx - r).toFixed(1)} ${(turnY + r).toFixed(1)} ` +
        `L ${(railX + r).toFixed(1)} ${(turnY + r).toFixed(1)} ` +
        `Q ${railX.toFixed(1)} ${(turnY + r).toFixed(1)} ${railX.toFixed(1)} ${(turnY + r * 2).toFixed(1)} ` +
        `L ${railX.toFixed(1)} ${Math.max(turnY + r * 2, cy - r).toFixed(1)} ` +
        `Q ${railX.toFixed(1)} ${cy.toFixed(1)} ${(railX + r).toFixed(1)} ${cy.toFixed(1)} ` +
        `L ${box.left.toFixed(1)} ${cy.toFixed(1)}`;
      return { d, endX: box.left, endY: cy };
    }
    const midY = rootBottom + (box.top - rootBottom) * 0.54;
    const d =
      `M ${rootCx.toFixed(1)} ${rootBottom.toFixed(1)} ` +
      `C ${rootCx.toFixed(1)} ${midY.toFixed(1)}, ${box.cx.toFixed(1)} ${midY.toFixed(1)}, ${box.cx.toFixed(1)} ${box.top.toFixed(1)}`;
    return { d, endX: box.cx, endY: box.top };
  };

  const makeDot = (cx: number, cy: number, cls: string): SVGCircleElement =>
    shape('circle', { cx: cx.toFixed(1), cy: cy.toFixed(1), r: '3.5', class: cls });

  class CaseTree extends LessonComponents.Base implements LessonComponentInstance {
    readonly call: TeachCall;
    private readonly root = element('div', 'lg-ct');
    private readonly quiet: boolean;
    private readonly resizeObserver: ResizeObserver | null = null;
    private state: CaseTreeState;
    private view: LessonSize | null = null;
    private drawRaf = 0;
    private timers: number[] = [];
    private animResolve: (() => void) | null = null;

    constructor(host: HTMLElement, input: unknown, env: LessonComponentEnvironment) {
      super();
      this.quiet = env['mode'] === 'practice';
      this.state = initTreeState(input);
      this.call = this.createCommands();
      Sound.pressable(this.root);
      host.append(this.root);
      this.root.addEventListener('click', (ev) => this.handleClick(ev));
      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => {
          if (!this.root.isConnected) {
            this.resizeObserver?.disconnect();
            return;
          }
          this.scheduleDraw();
        });
        this.resizeObserver.observe(this.root);
      }
      void document.fonts.ready.then(() => {
        if (this.root.isConnected) this.scheduleDraw();
      });
      this.render({ noAnim: true });
    }

    override fit(view: LessonSize | null): null {
      this.view = TeachPaper.view(view);
      TeachPaper.fitScale(this.root, '--lg-ct-k', this.view, MIN_TREE_K);
      this.drawConnectors();
      return null;
    }

    override stop(): void {
      this.cancelAnim();
      TeachPaper.onDetach(this.root, () => this.resizeObserver?.disconnect());
    }

    override getState(): CaseTreeState {
      return util.clone(this.state);
    }

    override setState(next: unknown): void {
      this.cancelAnim();
      if (next !== null && typeof next === 'object') {
        this.state = initTreeState(next);
        this.render({ noAnim: true });
      }
    }

    private cue(kind: LessonSoundCueKind, hurry: boolean): void {
      if (!hurry && !this.quiet) Sound.cue(kind);
    }

    private createCommands(): TeachCall {
      return TeachPaper.commands('case-tree', {
        'branch.load': (v) => this.setState(v ?? {}),
        'branch.open': (v, hurry) => this.openBranches(normalizeBranchPayload(v), hurry),
        'branch.keep': (v, hurry) => this.stampBranches(normalizeBranchPayload(v), 'keep', hurry),
        'branch.dismiss': (v, hurry) =>
          this.stampBranches(normalizeBranchPayload(v), 'dismiss', hurry),
        'branch.test': (v, hurry) => this.testCandidates(record(v), hurry),
        'branch.summary': (v, hurry) => this.showSummary(v, hurry),
        'point.highlight': (v) => this.setFocus(util.list(v).map(text), []),
        'point.spotlight': (v) => this.setFocus([], util.list(v).map(text)),
        'point.clear': () => this.setFocus([], []),
        'positions.rect': (v) => this.rectFor(v),
      });
    }

    private handleClick(ev: MouseEvent): void {
      if (!(ev.target instanceof Element)) return;
      const chip = ev.target.closest<HTMLElement>('[data-chip-id]');
      if (chip !== null && this.root.contains(chip)) {
        ev.stopPropagation();
        const chipId = chip.dataset['chipId'] ?? '';
        if (chipId !== '') this.emit({ name: 'branch.tap', id: chipId });
        return;
      }
      const card = ev.target.closest<HTMLElement>('[data-branch-id]');
      if (card !== null && this.root.contains(card)) {
        const branchId = card.dataset['branchId'] ?? '';
        if (branchId !== '') this.emit({ name: 'branch.tap', id: branchId });
      }
    }

    private after(ms: number, fn: () => void): void {
      const handle = window.setTimeout(() => {
        this.timers.splice(this.timers.indexOf(handle), 1);
        fn();
      }, ms);
      this.timers.push(handle);
    }

    private cancelAnim(): void {
      if (this.drawRaf !== 0) cancelAnimationFrame(this.drawRaf);
      this.drawRaf = 0;
      for (const handle of this.timers.splice(0)) window.clearTimeout(handle);
      const done = this.animResolve;
      this.animResolve = null;
      done?.();
    }

    private settle(hurry: boolean, ms: number): Promise<void> {
      if (hurry) return Promise.resolve();
      return new Promise((done) => {
        this.animResolve = done;
        this.after(ms, () => {
          if (this.animResolve === done) {
            this.animResolve = null;
            done();
          }
        });
      });
    }

    private rectFor(v: unknown): TeachRect | null {
      const key = text(v);
      if (key === '') return TeachPaper.rect(this.root);
      const found = [...this.root.querySelectorAll<HTMLElement>('[data-id]')].find(
        (node) => node.dataset['id'] === key,
      );
      return TeachPaper.rect(found);
    }

    private setFocus(highlighted: string[], spotlighted: string[]): void {
      this.cancelAnim();
      Object.assign(this.state, { highlighted, spotlighted });
      this.render({ noAnim: true });
    }

    private prepareBranches(v: Readonly<Record<string, unknown>>): {
      ids: string[];
      newly: string[];
    } {
      this.cancelAnim();
      const ids = util.list(v['ids']).map(text);
      const newly = ids.filter((id) => !this.state.opened.includes(id));
      appendDistinct(this.state.opened, ids);
      if (v['caption'] !== undefined) this.state.caption = text(v['caption']);
      return { ids, newly };
    }

    private openBranches(v: Readonly<Record<string, unknown>>, hurry: boolean): Promise<void> {
      const { newly } = this.prepareBranches(v);
      this.cue('branch', hurry);
      this.render({ noAnim: hurry, newOpen: newly });
      return this.settle(hurry, 480);
    }

    private stampBranches(
      v: Readonly<Record<string, unknown>>,
      kind: 'keep' | 'dismiss',
      hurry: boolean,
    ): Promise<void> {
      const { ids, newly } = this.prepareBranches(v);
      const newStamps = ids.filter((id) =>
        kind === 'keep' ? !this.state.kept.includes(id) : !this.state.dismissed.includes(id),
      );
      if (kind === 'keep') {
        appendDistinct(this.state.kept, ids);
        this.state.dismissed = excludeIds(this.state.dismissed, ids);
      } else {
        appendDistinct(this.state.dismissed, ids);
        this.state.kept = excludeIds(this.state.kept, ids);
      }
      if (v['label'] !== undefined) {
        const custom = text(v['label']);
        for (const id of ids) this.state.branchLabels[id] = custom;
      }
      this.cue(kind === 'keep' ? 'pop' : 'cancel', hurry);
      this.render({ noAnim: hurry, newOpen: newly, newStamps });
      return this.settle(hurry, 420);
    }

    private testCandidates(v: Readonly<Record<string, unknown>>, hurry: boolean): Promise<void> {
      this.cancelAnim();
      const revealIds = util.list(v['reveal']).map(text);
      const keepIds = util.list(v['keep']).map(text);
      const dropIds = util.list(v['dismiss']).map(text);
      const touched = [...revealIds, ...keepIds, ...dropIds];
      const newChips = touched.filter((id) => !this.state.revealedRoots.includes(id));
      const newOpen = this.ensureParentsOpen(touched);
      appendDistinct(this.state.revealedRoots, touched);
      appendDistinct(this.state.keptRoots, keepIds);
      this.state.dismissedRoots = excludeIds(this.state.dismissedRoots, keepIds);
      appendDistinct(this.state.dismissedRoots, dropIds);
      this.state.keptRoots = excludeIds(this.state.keptRoots, dropIds);
      if (v['caption'] !== undefined) this.state.caption = text(v['caption']);
      this.cue(dropIds.length > 0 && keepIds.length === 0 ? 'cancel' : 'pop', hurry);
      this.render({ noAnim: hurry, newOpen, newChips });
      return this.settle(hurry, 400);
    }

    private ensureParentsOpen(chipIds: readonly string[]): string[] {
      const opened: string[] = [];
      for (const cid of chipIds) {
        const parent = this.state.branches.find((b) => (b.roots ?? []).some((r) => r.id === cid));
        if (parent !== undefined && !this.state.opened.includes(parent.id)) {
          this.state.opened.push(parent.id);
          opened.push(parent.id);
        }
      }
      return opened;
    }

    private showSummary(v: unknown, hurry: boolean): Promise<void> {
      this.cancelAnim();
      const sm =
        v !== null && typeof v === 'object' ? (v as Record<string, unknown>) : { text: text(v) };
      const wasEmpty = this.state.summary === '';
      if (sm['text'] !== undefined) this.state.summary = text(sm['text']);
      if (sm['caption'] !== undefined) this.state.caption = text(sm['caption']);
      this.cue('pop', hurry);
      this.render({ noAnim: hurry, newSummary: wasEmpty && this.state.summary !== '' });
      return this.settle(hurry, 400);
    }

    private scheduleDraw(animateIds?: readonly string[]): void {
      if (this.drawRaf !== 0) cancelAnimationFrame(this.drawRaf);
      this.drawRaf = requestAnimationFrame(() => {
        this.drawRaf = 0;
        this.drawConnectors(animateIds);
      });
    }

    private measureCards(
      canvas: HTMLElement,
      cRect: DOMRect,
      sx: number,
      sy: number,
    ): CardMeasure[] {
      return [...canvas.querySelectorAll<HTMLElement>('.lg-ct-card')].map((el) => {
        const r = el.getBoundingClientRect();
        return {
          id: el.dataset['id'] ?? '',
          left: (r.left - cRect.left) / sx,
          top: (r.top - cRect.top) / sy,
          height: r.height / sy,
          cx: (r.left - cRect.left + r.width / 2) / sx,
        };
      });
    }

    // Draws SVG curves from the root node to every open branch, compensating for CSS zoom scale.
    private drawConnectors(animateIds?: readonly string[]): void {
      const canvas = this.root.querySelector<HTMLElement>('.lg-ct-canvas');
      const svg = this.root.querySelector<SVGSVGElement>('.lg-ct-svg');
      const rootEl = this.root.querySelector<HTMLElement>('.lg-ct-root');
      if (canvas === null || svg === null || rootEl === null) return;

      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      svg.setAttribute('viewBox', `0 0 ${Math.max(1, cw)} ${Math.max(1, ch)}`);
      svg.replaceChildren();
      if (cw === 0 || ch === 0) return;

      const cRect = canvas.getBoundingClientRect();
      const sx = canvas.offsetWidth ? cRect.width / canvas.offsetWidth : 1;
      const sy = canvas.offsetHeight ? cRect.height / canvas.offsetHeight : 1;
      const boxes = this.measureCards(canvas, cRect, sx, sy);
      const firstBox = boxes.at(0);
      if (firstBox === undefined) return;

      const anchor = this.computeAnchor(rootEl, firstBox, { cRect, sx, sy, cw, boxes });
      const drawn = this.appendEdges(svg, boxes, anchor, new Set(animateIds ?? []));
      this.animateEdges(drawn);
    }

    private computeAnchor(
      rootEl: HTMLElement,
      firstBox: CardMeasure,
      geom: {
        cRect: DOMRect;
        sx: number;
        sy: number;
        cw: number;
        boxes: readonly CardMeasure[];
      },
    ) {
      const rRect = rootEl.getBoundingClientRect();
      const rootCx = (rRect.left - geom.cRect.left + rRect.width / 2) / geom.sx;
      const rootBottom = (rRect.bottom - geom.cRect.top) / geom.sy;
      const stacked = isStackedLayout(geom.boxes, geom.cw);
      return {
        rootCx,
        rootBottom,
        stacked,
        railX: stacked ? Math.max(8, firstBox.left - 13) : 0,
        turnY: stacked
          ? rootBottom + Math.max(6, Math.min(14, (firstBox.top - rootBottom) * 0.45))
          : 0,
      };
    }

    private appendEdges(
      svg: SVGSVGElement,
      boxes: readonly CardMeasure[],
      anchor: {
        rootCx: number;
        rootBottom: number;
        railX: number;
        turnY: number;
        stacked: boolean;
      },
      animIds: ReadonlySet<string>,
    ): Array<{ el: SVGPathElement; isDrop: boolean }> {
      const s = this.state;
      const animated: Array<{ el: SVGPathElement; isDrop: boolean }> = [];
      svg.append(makeDot(anchor.rootCx, anchor.rootBottom, 'lg-ct-dot'));
      for (const box of boxes) {
        const isKeep = s.kept.includes(box.id);
        const isDrop = s.dismissed.includes(box.id);
        const isLit = s.highlighted.includes(box.id) || s.spotlighted.includes(box.id);
        const { d, endX, endY } = connectorGeometry(box, anchor);
        const edgeCls = isKeep
          ? 'lg-ct-edge lg-ct-edge-keep'
          : isDrop
            ? 'lg-ct-edge lg-ct-edge-drop'
            : isLit
              ? 'lg-ct-edge lg-ct-edge-lit'
              : 'lg-ct-edge';
        const dotCls = isKeep ? 'lg-ct-dot-keep' : isDrop ? 'lg-ct-dot-drop' : 'lg-ct-dot';
        const path = shape('path', { d, class: edgeCls });
        svg.append(path, makeDot(endX, endY, dotCls));
        if (animIds.has(box.id)) animated.push({ el: path, isDrop });
      }
      return animated;
    }

    private animateEdges(items: ReadonlyArray<{ el: SVGPathElement; isDrop: boolean }>): void {
      if (items.length === 0) return;
      for (const { el } of items) {
        const len = el.getTotalLength();
        if (len <= 0) continue;
        el.style.strokeDasharray = len.toFixed(1);
        el.style.strokeDashoffset = len.toFixed(1);
        el.getBoundingClientRect();
        el.style.transition = 'stroke-dashoffset 0.42s cubic-bezier(0.22, 1, 0.36, 1)';
        el.style.strokeDashoffset = '0';
      }
      this.after(450, () => {
        for (const { el, isDrop } of items) {
          el.style.transition = '';
          el.style.strokeDashoffset = '';
          if (!isDrop) el.style.strokeDasharray = '';
        }
      });
    }

    private render(opts: TreeRenderOpts): void {
      const anim = resolveAnimIds(opts);
      const s = this.state;
      this.root.classList.toggle('lg-ct-has-spot', s.spotlighted.length > 0);

      const children: HTMLElement[] = [];
      if (s.title !== '' || s.badge !== '') children.push(this.buildHeader());
      children.push(this.buildCanvas(anim));
      if (s.summary !== '') {
        children.push(this.buildSummary(opts.noAnim !== true && opts.newSummary === true));
      }
      this.appendCaption(children);
      this.root.replaceChildren(...children);
      if (this.view !== null) TeachPaper.fitScale(this.root, '--lg-ct-k', this.view, MIN_TREE_K);
      this.drawConnectors(anim.open);
    }

    private appendCaption(into: HTMLElement[]): void {
      if (this.state.caption === '') return;
      const cap = element('div', 'lg-ct-caption');
      TeachPaper.write(cap, this.state.caption);
      into.push(cap);
    }

    private buildHeader(): HTMLElement {
      const head = element('div', 'lg-ct-head');
      head.append(element('div', 'lg-ct-title', this.state.title));
      if (this.state.badge !== '') head.append(element('div', 'lg-ct-badge', this.state.badge));
      return head;
    }

    private buildCanvas(anim: TreeAnimIds): HTMLElement {
      const s = this.state;
      const canvas = element('div', 'lg-ct-canvas');
      const rootNode = element('div', 'lg-ct-root');
      rootNode.dataset['id'] = 'root';
      if (s.highlighted.includes('root')) rootNode.classList.add('lg-ct-lit');
      if (s.spotlighted.includes('root')) rootNode.classList.add('lg-ct-spot');
      writeMath(rootNode, s.root);

      const lanes = element('div', 'lg-ct-lanes');
      for (const b of s.branches) {
        if (s.opened.includes(b.id)) lanes.append(this.buildBranchCard(b, anim));
      }
      canvas.append(shape('svg', { class: 'lg-ct-svg', 'aria-hidden': 'true' }), rootNode, lanes);
      return canvas;
    }

    private buildBranchCard(b: TreeBranch, anim: TreeAnimIds): HTMLElement {
      const s = this.state;
      const visibleRoots = (b.roots ?? []).filter((r) => s.revealedRoots.includes(r.id));
      const card = element('div', 'lg-ct-card');
      card.dataset['id'] = b.id;
      card.dataset['branchId'] = b.id;
      card.classList.toggle('lg-ct-keep', s.kept.includes(b.id));
      card.classList.toggle('lg-ct-drop', s.dismissed.includes(b.id));
      card.classList.toggle('lg-ct-lit', s.highlighted.includes(b.id));
      card.classList.toggle('lg-ct-spot', s.spotlighted.includes(b.id));
      card.classList.toggle(
        'lg-ct-has-spot-child',
        visibleRoots.some((r) => s.spotlighted.includes(r.id)),
      );
      if (anim.open.includes(b.id)) card.classList.add('lg-ct-anim-open');

      card.append(this.buildBranchHit(b, anim.stamps.includes(b.id)));
      if (visibleRoots.length > 0) {
        const roots = element('div', 'lg-ct-roots');
        for (const r of visibleRoots) roots.append(this.buildRootChip(r, anim.chips));
        card.append(roots);
      }
      return card;
    }

    private buildBranchHit(b: TreeBranch, animateStamp: boolean): HTMLButtonElement {
      const s = this.state;
      const hit = element('button', 'lg-ct-card-hit');
      hit.type = 'button';
      const top = element('div', 'lg-ct-card-top');
      const cond = element('div', 'lg-ct-cond');
      writeMath(cond, b.cond);
      top.append(cond);
      const stamp = this.buildStamp(b, animateStamp);
      if (stamp !== null) top.append(stamp);
      hit.append(top);
      if (b.body !== undefined && b.body !== '') {
        const body = element('div', 'lg-ct-body');
        writeMath(body, b.body);
        hit.append(body);
      }
      if (b.note !== undefined && b.note !== '') {
        const note = element('div', 'lg-ct-note');
        TeachPaper.write(note, b.note);
        hit.append(note);
      }
      hit.setAttribute('aria-label', hit.textContent.trim() || s.branchLabels[b.id] || b.id);
      return hit;
    }

    private buildStamp(b: TreeBranch, animate: boolean): HTMLElement | null {
      const s = this.state;
      const custom = s.branchLabels[b.id];
      const animCls = animate ? ' lg-ct-anim-stamp' : '';
      if (s.kept.includes(b.id)) {
        return element(
          'div',
          `lg-ct-stamp lg-ct-stamp-keep${animCls}`,
          `✓ ${custom || b.keepLabel || '成立'}`,
        );
      }
      if (s.dismissed.includes(b.id)) {
        return element(
          'div',
          `lg-ct-stamp lg-ct-stamp-drop${animCls}`,
          `✕ ${custom || b.dropLabel || '矛盾'}`,
        );
      }
      return null;
    }

    private buildRootChip(r: CandidateChip, newChips: readonly string[]): HTMLButtonElement {
      const s = this.state;
      const chip = element('button', 'lg-ct-rchip');
      chip.type = 'button';
      chip.dataset['id'] = r.id;
      chip.dataset['chipId'] = r.id;
      const kept = s.keptRoots.includes(r.id);
      const drop = s.dismissedRoots.includes(r.id);
      chip.classList.toggle('lg-ct-rchip-keep', kept);
      chip.classList.toggle('lg-ct-rchip-drop', drop);
      chip.classList.toggle('lg-ct-lit', s.highlighted.includes(r.id));
      chip.classList.toggle('lg-ct-spot', s.spotlighted.includes(r.id));
      if (newChips.includes(r.id)) chip.classList.add('lg-ct-anim-chip');
      if (kept || drop) {
        const mark = element('span', 'lg-ct-rmark', kept ? '✓' : '✕');
        mark.setAttribute('aria-hidden', 'true');
        chip.append(mark);
      }
      const label = element('span', 'lg-ct-rlabel');
      writeMath(label, r.label);
      chip.append(label);
      chip.setAttribute('aria-label', label.textContent.trim() || r.id);
      return chip;
    }

    private buildSummary(animate: boolean): HTMLElement {
      const box = element('div', animate ? 'lg-ct-summary lg-ct-anim-summary' : 'lg-ct-summary');
      box.dataset['id'] = 'summary';
      box.classList.toggle('lg-ct-lit', this.state.highlighted.includes('summary'));
      box.classList.toggle('lg-ct-spot', this.state.spotlighted.includes('summary'));
      const dot = element('div', 'lg-ct-summary-dot', '∴');
      dot.setAttribute('aria-hidden', 'true');
      const body = element('div', 'lg-ct-summary-text');
      TeachPaper.write(body, this.state.summary);
      box.append(dot, body);
      return box;
    }
  }

  LessonComponents.register('case-tree', {
    interfaces: ['branch', 'point', 'positions'],
    fluid: true,
    create: (host, input, env) => new CaseTree(host, input, env),
  });
}
