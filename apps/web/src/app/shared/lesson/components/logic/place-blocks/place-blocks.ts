// PlaceBlocks (logic/place-blocks): visual block board for number slicing,
// 60fps curved Bezier regrouping, chunk bundling and low/high bound clamping.
// Zero dependency on music/.
//
// Inputs: { mode?, title?, badge?, source?, blocks?, cutAfter?, cutLabel?,
// bound?, caption?, kept?, dismissed? }.
// Interfaces: blocks, point, positions.
//   blocks.load      initialize board (mode: 'blocks' | 'bound')
//   blocks.slice     animated cut transition revealing chunks + dashed cut line
//   blocks.group     60fps curved peel-and-fly regrouping into labeled buckets
//   blocks.bundle    60fps curved bundling of matching chunks into one block
//   blocks.bound     progressive reveal of low bound, high bound and lock verdict
//   blocks.check     mark block IDs kept (green check) or dismissed (red strike)
//   point.highlight / point.spotlight / point.clear
//   positions.rect   bounding rect of any block/bound id or board root
// Events: { name: 'blocks.tap', id }.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  type BlockTone = 'blue' | 'amber' | 'teal' | 'good' | 'wrong';
  type RichItem = string | { readonly tex?: string; readonly text?: string };

  interface SourceChip {
    tex?: string;
    text?: string;
    tone?: BlockTone;
  }

  interface SourceObject {
    label?: string;
    tex?: string;
    text?: string;
    chips?: SourceChip[];
  }

  type BlockSource = string | SourceObject | null;

  interface BlockItem {
    id: string;
    tex?: string;
    text?: string;
    tag?: string;
    op?: string;
    tone?: BlockTone;
    compact?: boolean;
    hidden?: boolean;
  }

  interface BoundSpec {
    low: RichItem;
    target: RichItem;
    high: RichItem;
    lowNote: string;
    highNote: string;
    targetNote: string;
    verdict: RichItem;
    showLow: boolean;
    showHigh: boolean;
    showVerdict: boolean;
  }

  interface PlaceBlocksState {
    mode: 'blocks' | 'bound';
    title: string;
    badge: string;
    source: BlockSource;
    blocks: BlockItem[];
    cutAfter: number[];
    cutLabel: string;
    bound: BoundSpec | null;
    caption: string;
    kept: string[];
    dismissed: string[];
    highlighted: string[];
    spotlighted: string[];
  }

  interface RenderOpts {
    readonly noAnim?: boolean;
    readonly sliceAnim?: boolean;
    readonly revealedIds?: readonly string[];
    readonly bundleInId?: string | null;
    readonly newLow?: boolean;
    readonly newHigh?: boolean;
    readonly newVerdict?: boolean;
  }

  interface GroupSpec {
    readonly id: string;
    readonly from: readonly string[];
    readonly tex?: string;
    readonly text?: string;
    readonly tag?: string;
    readonly tone?: BlockTone;
    readonly op?: string;
    readonly compact: boolean;
  }

  interface GroupFlight {
    readonly node: HTMLElement;
    readonly sx: number;
    readonly sy: number;
    readonly cx: number;
    readonly cy: number;
    readonly tx: number;
    readonly ty: number;
    readonly arcLift: number;
    readonly stagger: number;
  }

  interface GroupSourceTile {
    readonly gIdx: number;
    readonly gId: string;
    readonly tone: string;
    readonly orderIdx: number;
    readonly cloneEl: HTMLElement;
    readonly sx: number;
    readonly sy: number;
    readonly w: number;
    readonly h: number;
  }

  interface BundleSource {
    readonly el: HTMLElement;
    readonly cx: number;
    readonly cy: number;
    readonly w: number;
  }

  const MIN_K = 0.68;
  const BLOCK_TONES = new Set<string>(['blue', 'amber', 'teal', 'good', 'wrong']);
  const CJK_RE = /[\u4e00-\u9fff]/;

  const util = LessonComponents.util;
  const { element, shape, text, record } = TeachPaper;

  const smoothInOut = (t: number): number => {
    const x = Math.max(0, Math.min(1, t));
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  };
  const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
  const toPx = (n: number): string => `${n.toFixed(1)}px`;

  const toneOf = (raw: unknown): BlockTone | undefined => {
    const s = text(raw);
    return BLOCK_TONES.has(s) ? (s as BlockTone) : undefined;
  };

  const renderTex = (tex: string): Node => {
    const math = globalThis.LessonKatex;
    return math === undefined ? document.createTextNode(tex) : math.renderToNode(tex, false);
  };

  const writeContent = (target: Element, item: RichItem | undefined): void => {
    if (item === undefined) return;
    if (typeof item === 'object') {
      if (item.tex !== undefined && item.tex !== '') target.append(renderTex(item.tex));
      else if (item.text !== undefined && item.text !== '') TeachPaper.write(target, item.text);
      return;
    }
    if (item === '') return;
    if (item.includes('$') || CJK_RE.test(item)) TeachPaper.write(target, item);
    else target.append(renderTex(item));
  };

  const labelOfItem = (item: RichItem | undefined): string => {
    if (item === undefined) return '';
    if (typeof item === 'string') return item;
    return item.text ?? item.tex ?? '';
  };

  const parseRich = (raw: unknown): RichItem => {
    if (typeof raw === 'string' || typeof raw === 'number') return String(raw);
    const obj = record(raw);
    const tex = text(obj['tex']);
    if (tex !== '') return { tex };
    const txt = text(obj['text']);
    return txt !== '' ? { text: txt } : '';
  };

  const parseBlock = (raw: unknown): BlockItem => {
    const b = record(raw);
    const item: BlockItem = { id: text(b['id']) };
    const tex = text(b['tex']);
    const txt = text(b['text']);
    const tag = text(b['tag']);
    const op = text(b['op']);
    const tone = toneOf(b['tone']);
    if (tex !== '') item.tex = tex;
    if (txt !== '') item.text = txt;
    if (tag !== '') item.tag = tag;
    if (op !== '') item.op = op;
    if (tone !== undefined) item.tone = tone;
    if (b['compact'] === true) item.compact = true;
    if (b['hidden'] === true) item.hidden = true;
    return item;
  };

  const parseSource = (raw: unknown): BlockSource => {
    if (raw === undefined || raw === null || raw === '') return null;
    if (typeof raw === 'string' || typeof raw === 'number') return String(raw);
    const obj = record(raw);
    const src: SourceObject = {};
    const label = text(obj['label']);
    const tex = text(obj['tex']);
    const txt = text(obj['text']);
    if (label !== '') src.label = label;
    if (tex !== '') src.tex = tex;
    if (txt !== '') src.text = txt;
    if (Array.isArray(obj['chips'])) {
      src.chips = obj['chips'].map((rawChip) => {
        const c = record(rawChip);
        const chip: SourceChip = {};
        if (text(c['tex']) !== '') chip.tex = text(c['tex']);
        if (text(c['text']) !== '') chip.text = text(c['text']);
        const tone = toneOf(c['tone']);
        if (tone !== undefined) chip.tone = tone;
        return chip;
      });
    }
    return src;
  };

  const normCuts = (cutAfter: unknown): number[] => {
    if (cutAfter === undefined || cutAfter === null || cutAfter === false) return [];
    return util
      .list(cutAfter)
      .map(Number)
      .filter((n) => !Number.isNaN(n) && n >= 0);
  };

  const parseBound = (raw: unknown): BoundSpec => {
    const b = record(raw);
    return {
      low: parseRich(b['low']),
      target: parseRich(b['target']),
      high: parseRich(b['high']),
      lowNote: text(b['lowNote']),
      highNote: text(b['highNote']),
      targetNote: text(b['targetNote']),
      verdict: parseRich(b['verdict']),
      showLow: b['showLow'] === true,
      showHigh: b['showHigh'] === true,
      showVerdict: b['showVerdict'] === true,
    };
  };

  const buildState = (raw: unknown): PlaceBlocksState => {
    const i = record(raw);
    const hasBound = i['bound'] !== undefined && i['bound'] !== null;
    const mode = i['mode'] === 'bound' || (i['mode'] !== 'blocks' && hasBound) ? 'bound' : 'blocks';
    return {
      mode,
      title: text(i['title']),
      badge: text(i['badge']),
      source: parseSource(i['source']),
      blocks: util.list(i['blocks']).map(parseBlock),
      cutAfter: normCuts(i['cutAfter']),
      cutLabel: text(i['cutLabel']) || '切开',
      bound: hasBound ? parseBound(i['bound']) : null,
      caption: text(i['caption']),
      kept: util.list(i['kept']).map(text),
      dismissed: util.list(i['dismissed']).map(text),
      highlighted: util.list(i['highlighted']).map(text),
      spotlighted: util.list(i['spotlighted']).map(text),
    };
  };

  const parseGroupSpec = (raw: unknown): GroupSpec => {
    const g = record(raw);
    return {
      id: text(g['id']),
      from: util.list(g['from']).map(text),
      tex: text(g['tex']) || undefined,
      text: text(g['text']) || undefined,
      tag: text(g['tag']) || undefined,
      tone: toneOf(g['tone']),
      op: text(g['op']) || undefined,
      compact: g['compact'] === true,
    };
  };

  const toneStroke = (tone: string): string => {
    if (tone === 'amber') return 'var(--th-alert)';
    if (tone === 'teal') return 'var(--th-wood-a)';
    if (tone === 'good') return 'var(--th-glass-right)';
    if (tone === 'wrong') return 'var(--th-wrong)';
    return 'var(--th-accent)';
  };

  const stageScale = (stage: HTMLElement): { rect: DOMRect; sx: number; sy: number } => {
    const rect = stage.getBoundingClientRect();
    return {
      rect,
      sx: stage.offsetWidth ? rect.width / stage.offsetWidth : 1,
      sy: stage.offsetHeight ? rect.height / stage.offsetHeight : 1,
    };
  };

  const stepGroupFlight = (fl: GroupFlight, raw: number): void => {
    const local = Math.max(0, Math.min(1, (raw - fl.stagger) / (1 - fl.stagger)));
    if (local < 0.18) {
      const p = smoothInOut(local / 0.18);
      fl.node.style.left = toPx(fl.sx);
      fl.node.style.top = toPx(fl.sy + (fl.arcLift < 0 ? -8 : 8) * p);
      fl.node.style.transform = `translate(-50%, -50%) scale(${mix(1, 1.08, p).toFixed(3)})`;
      fl.node.style.opacity = '1';
      return;
    }
    const t = smoothInOut((local - 0.18) / 0.82);
    const inv = 1 - t;
    const x = inv * inv * fl.sx + 2 * inv * t * fl.cx + t * t * fl.tx;
    const y = inv * inv * fl.sy + 2 * inv * t * fl.cy + t * t * fl.ty;
    const op = local > 0.78 ? Math.max(0, 1 - (local - 0.78) / 0.22) : 1;
    fl.node.style.left = toPx(x);
    fl.node.style.top = toPx(y);
    fl.node.style.transform = `translate(-50%, -50%) scale(${mix(1.08, 0.78, t).toFixed(3)})`;
    fl.node.style.opacity = String(op);
  };

  const groupToBlock = (g: GroupSpec): BlockItem => ({
    id: g.id,
    ...(g.tex !== undefined ? { tex: g.tex } : {}),
    ...(g.text !== undefined ? { text: g.text } : {}),
    ...(g.tag !== undefined ? { tag: g.tag } : {}),
    ...(g.tone !== undefined ? { tone: g.tone } : {}),
    ...(g.op !== undefined ? { op: g.op } : {}),
    ...(g.compact ? { compact: true } : {}),
    hidden: false,
  });

  const patchBoundSpec = (b: BoundSpec, v: Readonly<Record<string, unknown>>): void => {
    const richFields = ['low', 'target', 'high', 'verdict'] as const;
    for (const key of richFields) {
      if (v[key] !== undefined) b[key] = parseRich(v[key]);
    }
    const noteFields = ['lowNote', 'highNote', 'targetNote'] as const;
    for (const key of noteFields) {
      if (v[key] !== undefined) b[key] = text(v[key]);
    }
    const flagFields = ['showLow', 'showHigh', 'showVerdict'] as const;
    for (const key of flagFields) {
      if (v[key] !== undefined) b[key] = v[key] === true;
    }
  };

  const replaceBundledBlocks = (
    blocks: readonly BlockItem[],
    ids: readonly string[],
    result: BlockItem,
  ): BlockItem[] => {
    const next: BlockItem[] = [];
    let inserted = false;
    for (const b of blocks) {
      if (!ids.includes(b.id)) {
        next.push(b);
      } else if (!inserted) {
        inserted = true;
        next.push({ ...result, hidden: false });
      }
    }
    if (!inserted) next.push({ ...result, hidden: false });
    return next;
  };

  const mergeUnique = (list: string[], additions: readonly string[]): string[] => {
    const out = [...list];
    for (const id of additions) {
      if (!out.includes(id)) out.push(id);
    }
    return out;
  };

  class PlaceBlocks extends LessonComponents.Base implements LessonComponentInstance {
    private readonly root = element('div', 'lg-pb');
    private readonly dispatch: TeachCall;
    private state: PlaceBlocksState;
    private raf = 0;
    private timers: number[] = [];
    private animResolve: (() => void) | null = null;

    constructor(host: HTMLElement, input: unknown) {
      super();
      this.state = buildState(input);
      this.dispatch = this.buildCommands();
      Sound.pressable(this.root);
      host.append(this.root);
      this.root.addEventListener('click', (ev) => this.emitTap(ev.target));
      this.root.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Enter' && ev.key !== ' ') return;
        if (this.emitTap(ev.target)) ev.preventDefault();
      });
      this.render({ noAnim: true });
    }

    override stop(): void {
      this.cancelAnim();
    }

    call(name: string, value?: unknown, context?: unknown, extra?: unknown): unknown {
      return this.dispatch(name, value, context, extra);
    }

    override fit(view: LessonSize | null): null {
      const box = TeachPaper.view(view);
      this.root.style.setProperty('--lg-pb-k', '1');
      const fullHeight = this.root.offsetHeight;
      if (box !== null && fullHeight > box.height) {
        this.root.style.setProperty(
          '--lg-pb-k',
          Math.max(MIN_K, box.height / fullHeight).toFixed(3),
        );
      }
      return null;
    }

    override getState(): PlaceBlocksState {
      return util.clone(this.state);
    }

    override setState(next: unknown): void {
      this.cancelAnim();
      if (next !== null && typeof next === 'object') {
        this.state = buildState(next);
        this.render({ noAnim: true });
      }
    }

    private buildCommands(): TeachCall {
      return TeachPaper.commands('place-blocks', {
        'blocks.load': (v) => this.loadBoard(v),
        'blocks.slice': (v, hurry) => this.runSlice(record(v), hurry),
        'blocks.group': (v, hurry) => this.runGroup(record(v), hurry),
        'blocks.bundle': (v, hurry) => this.runBundle(record(v), hurry),
        'blocks.bound': (v, hurry) => this.runBound(record(v), hurry),
        'blocks.check': (v, hurry) => this.runCheck(record(v), hurry),
        'point.highlight': (v) => this.applyPoint(util.list(v).map(text), []),
        'point.spotlight': (v) => this.applyPoint([], util.list(v).map(text)),
        'point.clear': () => this.applyPoint([], []),
        'positions.rect': (v) => this.rectOf(v),
      });
    }

    private emitTap(target: EventTarget | null): boolean {
      if (!(target instanceof Element)) return false;
      const hit = target.closest<HTMLElement>('[data-tap-id]');
      if (hit === null || !this.root.contains(hit)) return false;
      const id = hit.dataset['tapId'] ?? '';
      if (id === '') return false;
      this.emit({ name: 'blocks.tap', id });
      return true;
    }

    private schedule(fn: () => void, ms: number): void {
      const id = window.setTimeout(() => {
        this.timers = this.timers.filter((t) => t !== id);
        fn();
      }, ms);
      this.timers.push(id);
    }

    private waitSettle(ms: number): Promise<void> {
      return new Promise((resolve) => {
        this.animResolve = resolve;
        this.schedule(() => {
          if (this.animResolve !== resolve) return;
          this.animResolve = null;
          resolve();
        }, ms);
      });
    }

    private cancelAnim(): void {
      if (this.raf !== 0) cancelAnimationFrame(this.raf);
      this.raf = 0;
      for (const id of this.timers) window.clearTimeout(id);
      this.timers = [];
      this.root.querySelector('.lg-pb-fx')?.replaceChildren();
      const resolve = this.animResolve;
      this.animResolve = null;
      resolve?.();
    }

    private findById(id: string): HTMLElement | null {
      for (const node of this.root.querySelectorAll<HTMLElement>('[data-id]')) {
        if (node.dataset['id'] === id) return node;
      }
      return null;
    }

    private rectOf(v: unknown): TeachRect | null {
      const id = text(v);
      return TeachPaper.rect(id === '' ? this.root : this.findById(id));
    }

    private loadBoard(v: unknown): void {
      this.cancelAnim();
      this.state = buildState(v);
      this.render({ noAnim: true });
    }

    private applyPoint(highlighted: string[], spotlighted: string[]): void {
      this.cancelAnim();
      this.state.highlighted = highlighted;
      this.state.spotlighted = spotlighted;
      this.render({ noAnim: true });
    }

    private runCheck(v: Readonly<Record<string, unknown>>, hurry: boolean): void {
      this.cancelAnim();
      const s = this.state;
      if (v['clear'] === true) {
        s.kept = [];
        s.dismissed = [];
      }
      const keepIds = util.list(v['keep']).map(text);
      const dropIds = util.list(v['dismiss']).map(text);
      s.dismissed = mergeUnique(
        s.dismissed.filter((x) => !keepIds.includes(x)),
        dropIds,
      );
      s.kept = mergeUnique(
        s.kept.filter((x) => !dropIds.includes(x)),
        keepIds,
      );
      if (v['caption'] !== undefined) s.caption = text(v['caption']);
      if (!hurry && (keepIds.length > 0 || dropIds.length > 0)) {
        Sound.cue(dropIds.length > 0 && keepIds.length === 0 ? 'cancel' : 'pop');
      }
      this.render({ noAnim: hurry });
    }

    private render(opts: RenderOpts): void {
      const noAnim = opts.noAnim === true;
      const s = this.state;
      this.root.classList.toggle('lg-pb-has-spot', s.spotlighted.length > 0);
      const children: HTMLElement[] = [];
      if (s.title !== '' || s.badge !== '') children.push(this.buildHeader());
      if (s.source !== null && s.source !== '') children.push(this.buildSource(s.source));

      const stage = element('div', 'lg-pb-stage');
      stage.append(
        s.mode === 'bound' ? this.buildBound(noAnim, opts) : this.buildBlocks(noAnim, opts),
      );
      const fx = element('div', 'lg-pb-fx');
      fx.setAttribute('aria-hidden', 'true');
      stage.append(fx);
      children.push(stage);

      if (s.caption !== '') {
        const cap = element('div', 'lg-pb-caption');
        TeachPaper.write(cap, s.caption);
        children.push(cap);
      }
      this.root.replaceChildren(...children);
    }

    private buildHeader(): HTMLElement {
      const head = element('div', 'lg-pb-head');
      head.append(element('div', 'lg-pb-title', this.state.title));
      if (this.state.badge !== '') head.append(element('div', 'lg-pb-badge', this.state.badge));
      return head;
    }

    private buildSource(source: Exclude<BlockSource, null>): HTMLElement {
      const box = element('div', 'lg-pb-source');
      box.dataset['id'] = 'source';
      if (typeof source === 'object' && source.label !== undefined && source.label !== '') {
        box.append(element('div', 'lg-pb-source-label', source.label));
      }
      if (typeof source === 'object' && source.chips !== undefined && source.chips.length > 0) {
        const strip = element('div', 'lg-pb-source-chips');
        for (const ch of source.chips) {
          const chip = element('span', 'lg-pb-chip');
          if (ch.tone !== undefined) chip.dataset['tone'] = ch.tone;
          writeContent(chip, ch);
          strip.append(chip);
        }
        box.append(strip);
      } else {
        const val = element('div', 'lg-pb-source-val');
        writeContent(val, source);
        box.append(val);
      }
      return box;
    }

    private buildBlocks(noAnim: boolean, opts: RenderOpts): HTMLElement {
      const s = this.state;
      const visible = s.blocks.filter((b) => b.hidden !== true);
      const row = element('div', 'lg-pb-row');
      visible.forEach((b, idx) => {
        if (idx > 0 && b.op !== undefined) {
          const op = element('div', 'lg-pb-op');
          writeContent(op, b.op);
          row.append(op);
        }
        row.append(this.buildBlockCard(b, idx, noAnim, opts));
        if (s.cutAfter.includes(idx) && idx < visible.length - 1) {
          row.append(this.buildCutDivider(!noAnim && opts.sliceAnim === true));
        }
      });
      return row;
    }

    private buildBlockCard(
      b: BlockItem,
      idx: number,
      noAnim: boolean,
      opts: RenderOpts,
    ): HTMLElement {
      const card = element('div', 'lg-pb-block');
      this.decorateBlockState(card, b, idx, { noAnim, opts });
      card.dataset['id'] = b.id;
      card.dataset['tapId'] = b.id;
      if (b.tone !== undefined) card.dataset['tone'] = b.tone;
      if (b.compact === true) card.dataset['compact'] = 'true';
      card.setAttribute('role', 'button');
      card.tabIndex = 0;

      const val = element('div', 'lg-pb-val');
      writeContent(val, b);
      card.append(val);
      if (b.tag !== undefined) {
        const tag = element('div', 'lg-pb-tag');
        TeachPaper.write(tag, b.tag);
        card.append(tag);
      } else if (b.text === undefined) {
        card.setAttribute('aria-label', val.textContent.trim() || labelOfItem(b) || b.id);
      }
      return card;
    }

    private decorateBlockState(
      card: HTMLElement,
      b: BlockItem,
      idx: number,
      render: { noAnim: boolean; opts: RenderOpts },
    ): void {
      const s = this.state;
      const isKeep = s.kept.includes(b.id);
      const isDismiss = s.dismissed.includes(b.id);
      card.classList.toggle('lg-pb-keep', isKeep);
      card.classList.toggle('lg-pb-dismiss', isDismiss);
      card.classList.toggle('lg-pb-lit', s.highlighted.includes(b.id));
      card.classList.toggle('lg-pb-spot', s.spotlighted.includes(b.id));
      if (!render.noAnim) this.applyBlockAnim(card, b.id, idx, render.opts);
      this.appendStatusMark(card, isKeep, isDismiss);
    }

    private appendStatusMark(card: HTMLElement, isKeep: boolean, isDismiss: boolean): void {
      if (!isKeep && !isDismiss) return;
      const mark = element(
        'div',
        `lg-pb-mark ${isKeep ? 'lg-pb-mark-keep' : 'lg-pb-mark-dismiss'}`,
        isKeep ? '✓' : '✕',
      );
      mark.setAttribute('aria-hidden', 'true');
      card.append(mark);
    }

    private applyBlockAnim(card: HTMLElement, id: string, idx: number, opts: RenderOpts): void {
      if (opts.bundleInId === id) {
        card.classList.add('lg-pb-anim-bundle-in');
      } else if (opts.revealedIds?.includes(id) === true) {
        card.classList.add('lg-pb-anim-reveal');
      } else if (opts.sliceAnim === true && this.state.cutAfter.length > 0) {
        const firstCut = this.state.cutAfter[0] ?? 0;
        card.classList.add(idx <= firstCut ? 'lg-pb-anim-split-l' : 'lg-pb-anim-split-r');
      }
    }

    private buildCutDivider(animate: boolean): HTMLElement {
      const cut = element('div', animate ? 'lg-pb-cut lg-pb-anim-cut' : 'lg-pb-cut');
      cut.setAttribute('aria-hidden', 'true');
      if (this.state.cutLabel !== '')
        cut.append(element('div', 'lg-pb-cut-tag', this.state.cutLabel));
      cut.append(element('div', 'lg-pb-cut-line'));
      return cut;
    }

    private buildBound(noAnim: boolean, opts: RenderOpts): HTMLElement {
      const b = this.state.bound ?? parseBound({});
      const clamp = element('div', 'lg-pb-clamp');
      const row = element('div', 'lg-pb-bound-row');
      row.append(
        this.buildBoundCard({
          id: 'low',
          cls: 'lg-pb-bcard-low',
          role: '下界（估小）',
          val: b.low,
          note: b.lowNote,
          shown: b.showLow,
          anim: !noAnim && opts.newLow === true ? 'lg-pb-anim-slide-l' : '',
        }),
        this.buildIneq(b.showLow),
        this.buildBoundCard({
          id: 'target',
          cls: 'lg-pb-bcard-target',
          role: '目标',
          val: b.target,
          note: b.targetNote,
          shown: true,
          anim: '',
        }),
        this.buildIneq(b.showHigh),
        this.buildBoundCard({
          id: 'high',
          cls: 'lg-pb-bcard-high',
          role: '上界（估大）',
          val: b.high,
          note: b.highNote,
          shown: b.showHigh,
          anim: !noAnim && opts.newHigh === true ? 'lg-pb-anim-slide-r' : '',
        }),
      );
      clamp.append(row, this.buildCaliper(b));
      if (b.showVerdict && labelOfItem(b.verdict) !== '') {
        clamp.append(this.buildVerdict(b.verdict, !noAnim && opts.newVerdict === true));
      }
      return clamp;
    }

    private buildIneq(active: boolean): HTMLElement {
      const el = element('div', active ? 'lg-pb-ineq lg-pb-ineq-on' : 'lg-pb-ineq', '<');
      el.setAttribute('aria-hidden', 'true');
      return el;
    }

    private buildBoundCard(spec: {
      id: string;
      cls: string;
      role: string;
      val: RichItem;
      note: string;
      shown: boolean;
      anim: string;
    }): HTMLElement {
      const s = this.state;
      const card = element('div', `lg-pb-bcard ${spec.cls}`);
      if (!spec.shown) card.classList.add('lg-pb-bcard-hidden');
      if (s.highlighted.includes(spec.id)) card.classList.add('lg-pb-lit');
      if (s.spotlighted.includes(spec.id)) card.classList.add('lg-pb-spot');
      if (spec.anim !== '') card.classList.add(spec.anim);
      card.dataset['id'] = spec.id;
      card.dataset['tapId'] = spec.id;
      card.setAttribute('role', 'button');
      card.tabIndex = 0;
      card.append(element('div', 'lg-pb-brole', spec.role));
      const val = element('div', 'lg-pb-bval');
      if (spec.shown) writeContent(val, spec.val);
      else val.append('?');
      card.append(val);
      if (spec.shown && spec.note !== '') {
        const note = element('div', 'lg-pb-bnote');
        TeachPaper.write(note, spec.note);
        card.append(note);
      }
      return card;
    }

    private buildCaliper(b: BoundSpec): HTMLElement {
      const cal = element('div', 'lg-pb-caliper');
      if (b.showLow) cal.classList.add('lg-pb-cal-low');
      if (b.showHigh) cal.classList.add('lg-pb-cal-high');
      cal.setAttribute('aria-hidden', 'true');
      const rail = element('div', 'lg-pb-caliper-rail');
      rail.append(element('div', 'lg-pb-caliper-fill'));
      cal.append(
        rail,
        element('div', 'lg-pb-caliper-jaw lg-pb-caliper-jaw-l'),
        element('div', 'lg-pb-caliper-dot'),
        element('div', 'lg-pb-caliper-jaw lg-pb-caliper-jaw-r'),
      );
      return cal;
    }

    private buildVerdict(verdict: RichItem, animate: boolean): HTMLElement {
      const pill = element('div', 'lg-pb-verdict');
      if (this.state.highlighted.includes('verdict')) pill.classList.add('lg-pb-lit');
      if (this.state.spotlighted.includes('verdict')) pill.classList.add('lg-pb-spot');
      if (animate) pill.classList.add('lg-pb-anim-verdict');
      pill.dataset['id'] = 'verdict';
      pill.dataset['tapId'] = 'verdict';
      pill.setAttribute('role', 'button');
      pill.tabIndex = 0;
      const icon = element('div', 'lg-pb-verdict-icon', '✓');
      icon.setAttribute('aria-hidden', 'true');
      const body = element('div', 'lg-pb-verdict-text');
      writeContent(body, verdict);
      pill.append(icon, body);
      return pill;
    }

    private runSlice(v: Readonly<Record<string, unknown>>, hurry: boolean): Promise<void> {
      this.cancelAnim();
      const s = this.state;
      s.mode = 'blocks';
      const revealedIds = this.applySliceBlocks(v);
      if (v['cutAfter'] !== undefined) s.cutAfter = normCuts(v['cutAfter']);
      if (v['cutLabel'] !== undefined) s.cutLabel = text(v['cutLabel']);
      if (v['caption'] !== undefined) s.caption = text(v['caption']);
      if (!hurry) Sound.cue('split');
      this.render({ noAnim: hurry, sliceAnim: !hurry, revealedIds });
      return hurry ? Promise.resolve() : this.waitSettle(480);
    }

    private applySliceBlocks(v: Readonly<Record<string, unknown>>): string[] {
      const revealed: string[] = [];
      if (v['blocks'] !== undefined) {
        this.state.blocks = util.list(v['blocks']).map(parseBlock);
        for (const b of this.state.blocks) {
          if (b.hidden !== true) revealed.push(b.id);
        }
      }
      if (v['reveal'] === undefined) return revealed;
      const rev = util.list(v['reveal']).map(text);
      for (const b of this.state.blocks) {
        if (!rev.includes(b.id)) continue;
        if (b.hidden === true) revealed.push(b.id);
        b.hidden = false;
      }
      return revealed;
    }

    private runGroup(v: Readonly<Record<string, unknown>>, hurry: boolean): Promise<void> {
      this.cancelAnim();
      const groups = util.list(v['groups']).map(parseGroupSpec);
      if (groups.length === 0) return Promise.resolve();
      const oldStage = this.root.querySelector<HTMLElement>('.lg-pb-stage');
      const sources =
        !hurry && oldStage !== null && this.state.mode === 'blocks'
          ? this.measureGroupSources(oldStage, groups)
          : [];
      this.commitGroupState(this.deriveGroupSource(v, groups), groups.map(groupToBlock), v);
      this.render({ noAnim: true });
      const dur = typeof v['duration'] === 'number' && v['duration'] > 0 ? v['duration'] : 840;
      return this.launchGroupFlight(groups, sources, dur);
    }

    private launchGroupFlight(
      groups: readonly GroupSpec[],
      sources: readonly GroupSourceTile[],
      dur: number,
    ): Promise<void> {
      const stage = this.root.querySelector<HTMLElement>('.lg-pb-stage');
      const fx = stage?.querySelector<HTMLElement>('.lg-pb-fx') ?? null;
      if (sources.length === 0 || stage === null || fx === null) return Promise.resolve();
      return this.animateGroupFlight(stage, fx, { groups, sources, dur });
    }

    private commitGroupState(
      source: BlockSource,
      blocks: BlockItem[],
      v: Readonly<Record<string, unknown>>,
    ): void {
      const s = this.state;
      s.mode = 'blocks';
      s.source = source;
      s.blocks = blocks;
      s.cutAfter = v['cutAfter'] !== undefined ? normCuts(v['cutAfter']) : [];
      if (v['cutLabel'] !== undefined) s.cutLabel = text(v['cutLabel']);
      if (v['caption'] !== undefined) s.caption = text(v['caption']);
      s.kept = [];
      s.dismissed = [];
      s.highlighted = [];
      s.spotlighted = [];
    }

    private deriveGroupSource(
      v: Readonly<Record<string, unknown>>,
      groups: readonly GroupSpec[],
    ): BlockSource {
      if (v['source'] !== undefined) return parseSource(v['source']);
      const prevVisible = this.state.blocks.filter((b) => b.hidden !== true);
      if (v['keepSourceChips'] === false || prevVisible.length < 2) {
        return util.clone(this.state.source);
      }
      const fromTone = new Map<string, BlockTone | undefined>();
      for (const g of groups) {
        for (const fid of g.from) fromTone.set(fid, g.tone);
      }
      const cur = this.state.source;
      const label = typeof cur === 'object' && cur?.label ? cur.label : '原数';
      return {
        label,
        chips: prevVisible.map((b) => {
          const tone = fromTone.get(b.id) ?? b.tone;
          return {
            ...(b.tex !== undefined ? { tex: b.tex } : {}),
            ...(b.text !== undefined ? { text: b.text } : {}),
            ...(tone !== undefined ? { tone } : {}),
          };
        }),
      };
    }

    private measureGroupSources(
      stage: HTMLElement,
      groups: readonly GroupSpec[],
    ): GroupSourceTile[] {
      const { rect, sx, sy } = stageScale(stage);
      const sources: GroupSourceTile[] = [];
      groups.forEach((g, gIdx) => {
        g.from.forEach((fid, orderIdx) => {
          const el = this.findById(fid);
          if (el === null) return;
          const r = el.getBoundingClientRect();
          const cloneEl = el.cloneNode(true) as HTMLElement;
          cloneEl.removeAttribute('data-id');
          cloneEl.removeAttribute('data-tap-id');
          cloneEl.classList.add('lg-pb-fly');
          if (g.tone !== undefined) cloneEl.dataset['tone'] = g.tone;
          sources.push({
            gIdx,
            gId: g.id,
            tone: g.tone ?? '',
            orderIdx,
            cloneEl,
            sx: (r.left - rect.left + r.width / 2) / sx,
            sy: (r.top - rect.top + r.height / 2) / sy,
            w: r.width / sx,
            h: r.height / sy,
          });
        });
      });
      return sources;
    }

    private animateGroupFlight(
      stage: HTMLElement,
      fx: HTMLElement,
      opts: { groups: readonly GroupSpec[]; sources: readonly GroupSourceTile[]; dur: number },
    ): Promise<void> {
      const { rect, sx, sy } = stageScale(stage);
      const destEls = [...stage.querySelectorAll<HTMLElement>('.lg-pb-row > *')];
      for (const child of destEls) {
        child.style.transition = 'none';
        child.style.opacity = '0';
        child.style.transform = 'scale(0.92)';
      }
      const destById = new Map<string, { cx: number; cy: number }>();
      for (const g of opts.groups) {
        const el = this.findById(g.id);
        if (el === null) continue;
        const r = el.getBoundingClientRect();
        destById.set(g.id, {
          cx: (r.left - rect.left + r.width / 2) / sx,
          cy: (r.top - rect.top + r.height / 2) / sy,
        });
      }

      const svg = shape('svg', { class: 'lg-pb-fx-svg', 'aria-hidden': 'true' });
      svg.style.opacity = '0';
      fx.replaceChildren(svg);
      const ghosts: HTMLElement[] = [];
      const flyers: GroupFlight[] = [];
      for (const src of opts.sources) {
        const dst = destById.get(src.gId);
        if (dst === undefined) continue;
        // Separate alternating group arcs vertically so streams never collide in mid-air.
        const arcLift = src.gIdx % 2 === 0 ? -36 : 32;
        const cx = (src.sx + dst.cx) / 2;
        const cy = (src.sy + dst.cy) / 2 + arcLift;
        svg.append(
          shape('path', {
            d: `M ${src.sx.toFixed(1)} ${src.sy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${dst.cx.toFixed(1)} ${dst.cy.toFixed(1)}`,
            fill: 'none',
            stroke: toneStroke(src.tone),
            'stroke-width': '2.2',
            'stroke-dasharray': '5 4',
            opacity: '0.58',
          }),
        );
        ghosts.push(this.appendGhost(fx, src));
        flyers.push(this.appendGroupFlyer(fx, src, { cx, cy, tx: dst.cx, ty: dst.cy, arcLift }));
      }
      Sound.cue('move');
      return this.runGroupFrames(fx, svg, { ghosts, flyers, destEls, dur: opts.dur });
    }

    private appendGhost(fx: HTMLElement, src: GroupSourceTile): HTMLElement {
      const ghost = element('div', 'lg-pb-ghost');
      if (src.tone !== '') ghost.dataset['tone'] = src.tone;
      ghost.style.left = toPx(src.sx);
      ghost.style.top = toPx(src.sy);
      ghost.style.width = toPx(src.w);
      ghost.style.height = toPx(src.h);
      fx.append(ghost);
      return ghost;
    }

    private appendGroupFlyer(
      fx: HTMLElement,
      src: GroupSourceTile,
      curve: { cx: number; cy: number; tx: number; ty: number; arcLift: number },
    ): GroupFlight {
      const node = src.cloneEl;
      node.style.width = toPx(src.w);
      node.style.left = toPx(src.sx);
      node.style.top = toPx(src.sy);
      node.style.transform = 'translate(-50%, -50%) scale(1)';
      node.style.opacity = '1';
      fx.append(node);
      return {
        node,
        sx: src.sx,
        sy: src.sy,
        ...curve,
        stagger: Math.min(0.12, src.orderIdx * 0.035),
      };
    }

    private runGroupFrames(
      fx: HTMLElement,
      svg: SVGSVGElement,
      anim: {
        ghosts: readonly HTMLElement[];
        flyers: readonly GroupFlight[];
        destEls: readonly HTMLElement[];
        dur: number;
      },
    ): Promise<void> {
      const t0 = performance.now();
      return new Promise((done) => {
        this.animResolve = done;
        const tick = (ts: number): void => {
          if (this.animResolve !== done) return;
          const progress = Math.min(1, (ts - t0) / anim.dur);
          this.paintGroupFrame(svg, anim, progress);
          if (progress < 1) {
            this.raf = requestAnimationFrame(tick);
          } else {
            this.finishGroupFlight(fx, anim.destEls, done);
          }
        };
        this.raf = requestAnimationFrame(tick);
      });
    }

    private paintGroupFrame(
      svg: SVGSVGElement,
      anim: {
        ghosts: readonly HTMLElement[];
        flyers: readonly GroupFlight[];
        destEls: readonly HTMLElement[];
      },
      raw: number,
    ): void {
      const svgOp = raw < 0.16 ? raw / 0.16 : raw > 0.78 ? (1 - raw) / 0.22 : 1;
      svg.style.opacity = String(Math.max(0, Math.min(1, svgOp)));
      const ghostOp = raw > 0.65 ? Math.max(0, 1 - (raw - 0.65) / 0.35) : 1;
      for (const g of anim.ghosts) g.style.opacity = String(ghostOp);
      for (const fl of anim.flyers) stepGroupFlight(fl, raw);
      const landU = raw > 0.68 ? smoothInOut((raw - 0.68) / 0.32) : 0;
      const destSc = mix(0.92, 1, landU).toFixed(3);
      for (const child of anim.destEls) {
        child.style.opacity = String(landU);
        child.style.transform = `scale(${destSc})`;
      }
    }

    private finishGroupFlight(
      fx: HTMLElement,
      destEls: readonly HTMLElement[],
      resolve: () => void,
    ): void {
      this.raf = 0;
      fx.replaceChildren();
      for (const child of destEls) {
        child.style.transition = '';
        child.style.opacity = '';
        child.style.transform = '';
      }
      Sound.cue('merge');
      this.animResolve = null;
      resolve();
    }

    private runBundle(v: Readonly<Record<string, unknown>>, hurry: boolean): Promise<void> {
      this.cancelAnim();
      const ids = util.list(v['ids']).map(text);
      const result = v['result'] !== undefined ? parseBlock(v['result']) : null;
      const applyEnd = (animatePop: boolean): void => this.commitBundle(ids, result, v, animatePop);
      const fx = this.readyBundleFx(hurry, ids, result);
      if (fx === null) {
        applyEnd(false);
        return Promise.resolve();
      }
      const sources = this.measureBundleSources(fx.stage, ids);
      if (sources.length === 0) {
        applyEnd(true);
        return Promise.resolve();
      }
      for (const src of sources) src.el.classList.add('lg-pb-bundling');
      Sound.cue('move');
      const dur = typeof v['duration'] === 'number' && v['duration'] > 0 ? v['duration'] : 620;
      return this.animateBundleFlight(fx.layer, sources, dur, applyEnd);
    }

    private readyBundleFx(
      hurry: boolean,
      ids: readonly string[],
      result: BlockItem | null,
    ): { stage: HTMLElement; layer: HTMLElement } | null {
      if (hurry || this.state.mode !== 'blocks' || ids.length === 0 || result === null) return null;
      const stage = this.root.querySelector<HTMLElement>('.lg-pb-stage');
      const layer = stage?.querySelector<HTMLElement>('.lg-pb-fx') ?? null;
      return stage !== null && layer !== null ? { stage, layer } : null;
    }

    private measureBundleSources(stage: HTMLElement, ids: readonly string[]): BundleSource[] {
      const { rect, sx, sy } = stageScale(stage);
      const sources: BundleSource[] = [];
      for (const id of ids) {
        const el = this.findById(id);
        if (el === null) continue;
        const r = el.getBoundingClientRect();
        sources.push({
          el,
          cx: (r.left - rect.left + r.width / 2) / sx,
          cy: (r.top - rect.top + r.height / 2) / sy,
          w: r.width / sx,
        });
      }
      return sources;
    }

    private commitBundle(
      ids: readonly string[],
      result: BlockItem | null,
      v: Readonly<Record<string, unknown>>,
      animatePop: boolean,
    ): void {
      const s = this.state;
      if (result !== null) s.blocks = replaceBundledBlocks(s.blocks, ids, result);
      s.cutAfter = v['cutAfter'] !== undefined ? normCuts(v['cutAfter']) : [];
      if (v['caption'] !== undefined) s.caption = text(v['caption']);
      s.kept = s.kept.filter((id) => !ids.includes(id));
      s.dismissed = s.dismissed.filter((id) => !ids.includes(id));
      s.highlighted = [];
      s.spotlighted = [];
      this.render({ noAnim: !animatePop, bundleInId: animatePop ? (result?.id ?? null) : null });
    }

    private animateBundleFlight(
      fx: HTMLElement,
      sources: readonly BundleSource[],
      dur: number,
      applyEnd: (animatePop: boolean) => void,
    ): Promise<void> {
      const midX = sources.reduce((a, b) => a + b.cx, 0) / sources.length;
      const midY = sources.reduce((a, b) => a + b.cy, 0) / sources.length;
      return new Promise((resolve) => {
        this.animResolve = resolve;
        this.schedule(() => {
          if (this.animResolve !== resolve) return;
          const svg = shape('svg', { class: 'lg-pb-fx-svg', 'aria-hidden': 'true' });
          fx.replaceChildren(svg);
          const flyers = sources.map((src) => this.spawnBundleFlyer(fx, svg, src, { midX, midY }));
          const burst = element('div', 'lg-pb-burst');
          burst.style.left = toPx(midX);
          burst.style.top = toPx(midY);
          burst.style.opacity = '0';
          burst.style.transform = 'translate(-50%, -50%) scale(0.4)';
          fx.append(burst);
          this.stepBundleFrames({ flyers, burst, midX, midY, dur }, applyEnd, resolve);
        }, 220);
      });
    }

    private spawnBundleFlyer(
      fx: HTMLElement,
      svg: SVGSVGElement,
      src: BundleSource,
      mid: { midX: number; midY: number },
    ): { node: HTMLElement; sx: number; sy: number } {
      src.el.style.opacity = '0.12';
      svg.append(
        shape('path', {
          d: `M ${src.cx.toFixed(1)} ${src.cy.toFixed(1)} Q ${((src.cx + mid.midX) / 2).toFixed(1)} ${(Math.min(src.cy, mid.midY) - 24).toFixed(1)} ${mid.midX.toFixed(1)} ${mid.midY.toFixed(1)}`,
          fill: 'none',
          stroke: 'var(--th-accent)',
          'stroke-width': '2.5',
          'stroke-dasharray': '5 4',
          opacity: '0.78',
        }),
      );
      const node = src.el.cloneNode(true) as HTMLElement;
      node.removeAttribute('data-id');
      node.removeAttribute('data-tap-id');
      node.classList.remove('lg-pb-bundling');
      node.classList.add('lg-pb-fly');
      node.style.opacity = '1';
      node.style.width = toPx(src.w);
      node.style.left = toPx(src.cx);
      node.style.top = toPx(src.cy);
      node.style.transform = 'translate(-50%, -50%)';
      fx.append(node);
      return { node, sx: src.cx, sy: src.cy };
    }

    private stepBundleFrames(
      anim: {
        flyers: ReadonlyArray<{ node: HTMLElement; sx: number; sy: number }>;
        burst: HTMLElement;
        midX: number;
        midY: number;
        dur: number;
      },
      applyEnd: (animatePop: boolean) => void,
      resolve: () => void,
    ): void {
      const start = performance.now();
      const step = (now: number): void => {
        if (this.animResolve !== resolve) return;
        const raw = Math.min(1, (now - start) / anim.dur);
        const u = smoothInOut(raw);
        for (const fl of anim.flyers) {
          fl.node.style.left = toPx(mix(fl.sx, anim.midX, u));
          fl.node.style.top = toPx(mix(fl.sy, anim.midY, u) - Math.sin(u * Math.PI) * 18);
          fl.node.style.transform = `translate(-50%, -50%) scale(${mix(1, 0.72, u).toFixed(2)})`;
          fl.node.style.opacity = String(Math.max(0.1, 1 - Math.max(0, (u - 0.72) / 0.28)));
        }
        if (raw > 0.65) {
          const bu = (raw - 0.65) / 0.35;
          anim.burst.style.opacity = String((1 - bu) * 0.9);
          anim.burst.style.transform = `translate(-50%, -50%) scale(${mix(0.5, 2.5, bu).toFixed(2)})`;
        }
        if (raw < 1) {
          this.raf = requestAnimationFrame(step);
          return;
        }
        this.raf = 0;
        Sound.cue('merge');
        applyEnd(true);
        this.schedule(() => {
          if (this.animResolve !== resolve) return;
          this.animResolve = null;
          resolve();
        }, 340);
      };
      this.raf = requestAnimationFrame(step);
    }

    private runBound(v: Readonly<Record<string, unknown>>, hurry: boolean): Promise<void> {
      this.cancelAnim();
      const s = this.state;
      s.mode = 'bound';
      s.bound ??= parseBound({});
      const b = s.bound;
      const prev = { low: b.showLow, high: b.showHigh, verdict: b.showVerdict };
      patchBoundSpec(b, v);
      if (v['caption'] !== undefined) s.caption = text(v['caption']);

      const shown = {
        newLow: !prev.low && b.showLow,
        newHigh: !prev.high && b.showHigh,
        newVerdict: !prev.verdict && b.showVerdict,
      };
      if (!hurry) this.cueBound(shown);
      this.render({ noAnim: hurry, ...shown });
      return hurry ? Promise.resolve() : this.waitSettle(420);
    }

    private cueBound(shown: { newLow: boolean; newHigh: boolean; newVerdict: boolean }): void {
      if (shown.newVerdict) Sound.cue('pop');
      else if (shown.newLow || shown.newHigh) Sound.cue('branch');
    }
  }

  LessonComponents.register('place-blocks', {
    interfaces: ['blocks', 'point', 'positions'],
    fluid: true,
    create: (host, input) => new PlaceBlocks(host, input),
  });
}
