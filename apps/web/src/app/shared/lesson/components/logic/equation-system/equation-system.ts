// EquationSystem (logic/equation-system): stacked equation system board with
// crisp left SVG brace, 60fps flow animations for derived rows, slot-to-slot
// alignment, bracket substitution flights and stamped solution verdicts.
// Zero dependency on music/.
//
// Inputs: { title?, badge?, brace?, equations: [...], substitution?, verdict?,
// caption? }.
// Interfaces: system, point, positions.
//   system.load        replace system state
//   system.derive      reveal or append derived equation(s) with curved flow
//   system.align       highlight matching slots across systems with connectors
//   system.substitute  reveal bracket-substitution cards with 4-beat flight
//   system.verdict     stamp final solution pill with converging curves
//   system.clear       reset back to initial input
//   point.highlight / point.spotlight / point.clear
//   positions.rect     bounding rect of any equation/sub/verdict id or root
// Events: { name: 'system.tap', id }.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  type EqTone = 'blue' | 'amber' | 'teal' | 'wrong';

  interface EqPart {
    tex?: string;
    text?: string;
    slot?: string;
    group?: string;
  }

  interface EqRow {
    id: string;
    tag?: string;
    tex?: string;
    text?: string;
    parts?: EqPart[];
    tone?: EqTone;
    opBadge?: string;
    note?: string;
    hidden?: boolean;
    derived?: boolean;
    inBrace?: boolean;
  }

  interface SubPair {
    id?: string;
    from: string;
    to: string;
    value?: string | number;
    result?: string;
    note?: string;
    group?: string;
    hidden?: boolean;
  }

  interface SubPanel {
    title?: string;
    pairs: SubPair[];
  }

  interface VerdictSpec {
    text?: string;
    tex?: string;
  }

  interface EquationSystemState {
    title: string;
    badge: string;
    brace: boolean;
    equations: EqRow[];
    revealedEq: string[];
    substitution: SubPanel | null;
    revealedSub: string[];
    verdict: VerdictSpec | null;
    caption: string;
    highlighted: string[];
    spotlight: boolean;
    sources: string[];
    kept: string[];
    activeGroups: string[];
  }

  interface RootBox {
    readonly l: number;
    readonly r: number;
    readonly t: number;
    readonly b: number;
    readonly cx: number;
    readonly cy: number;
  }

  interface DeriveFlyer {
    readonly node: HTMLElement;
    readonly sx: number;
    readonly sy: number;
    readonly cx: number;
    readonly cy: number;
    readonly dx: number;
    readonly dy: number;
  }

  interface AlignLink {
    readonly from: string;
    readonly to: string;
    readonly group?: string;
    readonly label?: string;
  }

  interface AlignFlight {
    readonly ghost: HTMLElement;
    readonly pill: HTMLElement | null;
    readonly fb: RootBox;
    readonly tb: RootBox;
    readonly cx: number;
    readonly cy: number;
  }

  interface SubTargets {
    readonly fromEl: HTMLElement | null;
    readonly bridgeEl: HTMLElement | null;
    readonly toEl: HTMLElement | null;
    readonly resEl: HTMLElement | null;
    readonly noteEl: HTMLElement | null;
  }

  const MIN_ES_K = 0.7;
  const TONE_SET = new Set<string>(['blue', 'amber', 'teal', 'wrong']);
  const IDENT_RE = /^[a-zA-Z0-9_]+$/;
  const BRACE_PATH =
    'M 21 3 C 11 3, 12 10, 12 22 L 12 39 C 12 46, 9 50, 3 50 ' +
    'C 9 50, 12 54, 12 61 L 12 78 C 12 90, 11 97, 21 97';
  let seqId = 0;

  const util = LessonComponents.util;
  const { element, shape, text, record } = TeachPaper;

  const unit = (t: number): number => Math.max(0, Math.min(1, t));
  const outCubic = (t: number): number => 1 - Math.pow(1 - unit(t), 3);
  const inOutCubic = (t: number): number => {
    const x = unit(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  };
  const blend = (a: number, b: number, t: number): number => a + (b - a) * t;
  const bezier = (p0: number, p1: number, p2: number, t: number): number => {
    const u = 1 - t;
    return u * u * p0 + 2 * u * t * p1 + t * t * p2;
  };
  const pxStr = (v: number): string => `${v.toFixed(1)}px`;

  const makeTex = (tex: string): Node => {
    const math = globalThis.LessonKatex;
    return math === undefined ? document.createTextNode(tex) : math.renderToNode(tex, false);
  };

  const writeFormula = (target: Element, raw: string): void => {
    if (raw === '') return;
    if (raw.includes('$')) TeachPaper.write(target, raw);
    else target.append(makeTex(raw));
  };

  const writeSubLeft = (target: Element, pair: SubPair): void => {
    const v = pair.value !== undefined ? String(pair.value) : '';
    if (v === '') writeFormula(target, pair.from);
    else if (v.includes('=')) writeFormula(target, v);
    else if (pair.from.includes('=')) writeFormula(target, pair.from);
    else target.append(makeTex(`${pair.from} = ${v}`));
  };

  const writeSubRight = (target: Element, pair: SubPair): void => {
    const v = pair.value !== undefined ? String(pair.value) : '';
    if (v === '' || pair.to.includes('=') || v.includes('=')) {
      writeFormula(target, pair.to);
      return;
    }
    const wrapped = IDENT_RE.test(pair.to.trim()) ? pair.to : `(${pair.to})`;
    target.append(makeTex(`${wrapped} = ${v}`));
  };

  const pairIdOf = (pair: SubPair, idx: number): string =>
    pair.id !== undefined && pair.id !== '' ? pair.id : `sub-${idx}`;

  const parsePart = (raw: unknown): EqPart => {
    const p = record(raw);
    const tex = text(p['tex']);
    const txt = text(p['text']);
    const slot = text(p['slot']);
    const group = text(p['group']);
    return {
      ...(tex !== '' ? { tex } : {}),
      ...(txt !== '' ? { text: txt } : {}),
      ...(slot !== '' ? { slot } : {}),
      ...(group !== '' ? { group } : {}),
    };
  };

  const assignTextField = (
    target: EqRow,
    src: Readonly<Record<string, unknown>>,
    key: 'tag' | 'tex' | 'text' | 'opBadge' | 'note',
  ): void => {
    const val = text(src[key]);
    if (val !== '') target[key] = val;
  };

  const parseEqRow = (raw: unknown): EqRow => {
    const e = record(raw);
    const tone = text(e['tone']);
    const row: EqRow = { id: text(e['id']) };
    for (const key of ['tag', 'tex', 'text', 'opBadge', 'note'] as const) {
      assignTextField(row, e, key);
    }
    if (Array.isArray(e['parts'])) row.parts = e['parts'].map(parsePart);
    if (TONE_SET.has(tone)) row.tone = tone as EqTone;
    if (e['hidden'] === true) row.hidden = true;
    if (e['derived'] === true) row.derived = true;
    if (e['inBrace'] === true) row.inBrace = true;
    return row;
  };

  const parseSubPair = (raw: unknown): SubPair => {
    const p = record(raw);
    const val = p['value'];
    const pair: SubPair = { from: text(p['from']), to: text(p['to']) };
    if (text(p['id']) !== '') pair.id = text(p['id']);
    if (typeof val === 'string' || typeof val === 'number') pair.value = val;
    if (text(p['result']) !== '') pair.result = text(p['result']);
    if (text(p['note']) !== '') pair.note = text(p['note']);
    if (text(p['group']) !== '') pair.group = text(p['group']);
    if (p['hidden'] === true) pair.hidden = true;
    return pair;
  };

  const parseSubstitution = (raw: unknown): SubPanel | null => {
    const obj = record(raw);
    if (!Array.isArray(obj['pairs'])) return null;
    const title = text(obj['title']);
    return {
      ...(title !== '' ? { title } : {}),
      pairs: obj['pairs'].map(parseSubPair),
    };
  };

  const parseVerdict = (raw: unknown): VerdictSpec | null => {
    if (raw === null || raw === undefined || raw === '') return null;
    if (typeof raw === 'string' || typeof raw === 'number') return { text: String(raw) };
    const v = record(raw);
    const txt = text(v['text']);
    const tex = text(v['tex']);
    if (txt === '' && tex === '') return null;
    return { ...(txt !== '' ? { text: txt } : {}), ...(tex !== '' ? { tex } : {}) };
  };

  const buildSystemState = (raw: unknown): EquationSystemState => {
    const v = record(raw);
    const equations = util.list(v['equations']).map(parseEqRow);
    const revealedEq = Array.isArray(v['revealedEq'])
      ? v['revealedEq'].map(text)
      : equations.filter((e) => e.hidden !== true).map((e) => e.id);
    const substitution = parseSubstitution(v['substitution']);
    const revealedSub = Array.isArray(v['revealedSub'])
      ? v['revealedSub'].map(text)
      : (substitution?.pairs ?? []).flatMap((p, idx) =>
          p.hidden === true ? [] : [pairIdOf(p, idx)],
        );
    return {
      title: text(v['title']),
      badge: text(v['badge']),
      brace: v['brace'] !== false,
      equations,
      revealedEq,
      substitution,
      revealedSub,
      verdict: parseVerdict(v['verdict']),
      caption: text(v['caption']),
      highlighted: util.list(v['highlighted']).map(text),
      spotlight: v['spotlight'] === true,
      sources: util.list(v['sources']).map(text),
      kept: util.list(v['kept']).map(text),
      activeGroups: util.list(v['activeGroups']).map(text),
    };
  };

  const pushUnique = (list: string[], incoming: readonly string[]): void => {
    for (const item of incoming) {
      if (item !== '' && !list.includes(item)) list.push(item);
    }
  };

  const durationMs = (raw: unknown, fallback: number): number =>
    typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : fallback;

  const makeArrowDefs = (entries: ReadonlyArray<readonly [string, string]>): SVGDefsElement => {
    const defs = shape('defs');
    for (const [id, fill] of entries) {
      const marker = shape('marker', {
        id,
        viewBox: '0 0 10 10',
        refX: '7',
        refY: '5',
        markerWidth: '6',
        markerHeight: '6',
        orient: 'auto',
      });
      marker.append(shape('path', { d: 'M0,1 L9,5 L0,9 z', fill }));
      defs.append(marker);
    }
    return defs;
  };

  const buildBraceSvg = (): SVGSVGElement => {
    const svg = shape('svg', {
      class: 'lg-es-brace-svg',
      viewBox: '0 0 24 100',
      preserveAspectRatio: 'none',
      'aria-hidden': 'true',
    });
    svg.append(shape('path', { class: 'lg-es-brace-path', d: BRACE_PATH }));
    return svg;
  };

  const resetAnimatedStyles = (root: HTMLElement): void => {
    const sel =
      '.lg-es-row, .lg-es-sub-card, .lg-es-verdict, ' +
      '.lg-es-sub-from, .lg-es-sub-bridge, .lg-es-sub-to, .lg-es-sub-res, .lg-es-sub-note';
    for (const el of root.querySelectorAll<HTMLElement>(sel)) {
      el.style.opacity = '';
      el.style.transform = '';
    }
  };

  const parseAlignLinks = (raw: unknown): AlignLink[] =>
    util.list(raw).map((item) => {
      const o = record(item);
      const grp = text(o['group']);
      const lbl = text(o['label']);
      return {
        from: text(o['from']),
        to: text(o['to']),
        ...(grp !== '' ? { group: grp } : {}),
        ...(lbl !== '' ? { label: lbl } : {}),
      };
    });

  const fadeEnvelope = (raw: number, inEnd: number, outStart: number, outSpan: number): number =>
    Math.min(outCubic(unit(raw / inEnd)), 1 - unit((raw - outStart) / outSpan));

  class EquationSystem extends LessonComponents.Base implements LessonComponentInstance {
    readonly call: TeachCall;
    private readonly uid = `es${++seqId}`;
    private readonly root = element('div', 'lg-es');
    private readonly onDocKey: (ev: KeyboardEvent) => void;
    private initial: unknown;
    private state: EquationSystemState;
    private raf = 0;
    private pendingResolve: (() => void) | null = null;

    constructor(host: HTMLElement, input: unknown) {
      super();
      this.initial = util.clone(input ?? {});
      this.state = buildSystemState(input);
      this.call = this.buildCommands();
      Sound.pressable(this.root);
      host.append(this.root);
      this.root.addEventListener('click', (ev) => this.handleTap(ev.target));
      this.onDocKey = (ev) => this.handleDocKey(ev);
      document.addEventListener('keydown', this.onDocKey);
      this.render(false);
    }

    override stop(): void {
      this.cancelAnim();
      resetAnimatedStyles(this.root);
      if (!this.root.isConnected) document.removeEventListener('keydown', this.onDocKey);
    }

    override fit(view: LessonSize | null): null {
      const box = TeachPaper.view(view);
      this.root.style.setProperty('--lg-esk', '1');
      const h = this.root.offsetHeight;
      if (box !== null && h > box.height) {
        const k = Math.max(MIN_ES_K, box.height / h);
        this.root.style.setProperty('--lg-esk', k.toFixed(3));
      }
      return null;
    }

    override getState(): EquationSystemState {
      return util.clone(this.state);
    }

    override setState(next: unknown): void {
      this.stop();
      if (next !== null && typeof next === 'object') {
        this.state = buildSystemState(next);
      }
      this.render(true);
    }

    private buildCommands(): TeachCall {
      return TeachPaper.commands('equation-system', {
        'system.load': (v, hurry) => this.loadSystem(v, hurry),
        'system.derive': (v, hurry) => this.deriveEq(record(v), hurry),
        'system.align': (v, hurry) => this.alignSlots(record(v), hurry),
        'system.substitute': (v, hurry) => this.runSubstitute(record(v), hurry),
        'system.verdict': (v, hurry) => this.runVerdict(v, hurry),
        'system.clear': () => this.resetSystem(),
        'point.highlight': (v) => this.applyPoint(util.list(v).map(text), false),
        'point.spotlight': (v) => {
          const ids = util.list(v).map(text);
          this.applyPoint(ids, ids.length > 0);
        },
        'point.clear': () => this.clearPoint(),
        'positions.rect': (v) => this.rectFor(v),
      });
    }

    private handleDocKey(ev: KeyboardEvent): void {
      if (!this.root.isConnected) {
        document.removeEventListener('keydown', this.onDocKey);
        return;
      }
      if (ev.key === 'Escape' && this.root.contains(document.activeElement)) {
        if (this.state.highlighted.length > 0 || this.state.spotlight) {
          this.state.highlighted = [];
          this.state.spotlight = false;
          this.render(false);
        }
      }
    }

    private handleTap(target: EventTarget | null): void {
      if (!(target instanceof Element)) return;
      const btn = target.closest<HTMLElement>('[data-tap]');
      if (btn === null || !this.root.contains(btn)) return;
      const id = btn.dataset['tap'] ?? '';
      if (id !== '') this.emit({ name: 'system.tap', id });
    }

    private cancelAnim(): void {
      if (this.raf !== 0) cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.root.classList.remove('lg-es-animating');
      this.clearFxLayer();
      const resolve = this.pendingResolve;
      this.pendingResolve = null;
      resolve?.();
    }

    private clearFxLayer(): void {
      const fx = this.root.querySelector<HTMLElement>('.lg-es-fx');
      if (fx !== null) {
        fx.replaceChildren(shape('svg', { class: 'lg-es-fx-svg', 'aria-hidden': 'true' }));
      }
    }

    private findById(id: string): HTMLElement | null {
      for (const el of this.root.querySelectorAll<HTMLElement>('[data-id]')) {
        if (el.dataset['id'] === id) return el;
      }
      return null;
    }

    private findSlot(slotId: string): HTMLElement | null {
      if (slotId === '') return null;
      for (const el of this.root.querySelectorAll<HTMLElement>('[data-slot]')) {
        if (el.dataset['slot'] === slotId) return el;
      }
      return null;
    }

    private boxInRoot(el: HTMLElement | null): RootBox | null {
      if (el === null) return null;
      const rr = this.root.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      if (rr.width === 0 || r.width === 0) return null;
      const sx = this.root.offsetWidth ? rr.width / this.root.offsetWidth : 1;
      const sy = this.root.offsetHeight ? rr.height / this.root.offsetHeight : 1;
      return {
        l: (r.left - rr.left) / sx,
        r: (r.right - rr.left) / sx,
        t: (r.top - rr.top) / sy,
        b: (r.bottom - rr.top) / sy,
        cx: (r.left - rr.left + r.width / 2) / sx,
        cy: (r.top - rr.top + r.height / 2) / sy,
      };
    }

    private rectFor(v: unknown): TeachRect | null {
      const key = text(v);
      return TeachPaper.rect(key === '' ? this.root : this.findById(key));
    }

    private loadSystem(v: unknown, hurry: boolean): void {
      this.stop();
      this.initial = util.clone(v ?? {});
      this.state = buildSystemState(v);
      this.render(hurry);
    }

    private resetSystem(): void {
      this.stop();
      this.state = buildSystemState(this.initial);
      this.render(true);
    }

    private applyPoint(ids: string[], spotlight: boolean): void {
      this.stop();
      this.state.highlighted = ids;
      this.state.spotlight = spotlight;
      this.render(false);
    }

    private clearPoint(): void {
      this.stop();
      this.state.highlighted = [];
      this.state.spotlight = false;
      this.state.sources = [];
      this.render(false);
    }

    private deriveEq(v: Readonly<Record<string, unknown>>, hurry: boolean): Promise<void> {
      this.stop();
      const { newly, opLabel } = this.collectDerived(v);
      if (v['fromIds'] !== undefined) this.state.sources = util.list(v['fromIds']).map(text);
      if (v['caption'] !== undefined) this.state.caption = text(v['caption']);
      if (!hurry) Sound.cue('move');
      this.render(hurry);
      if (hurry) return Promise.resolve();
      return this.animateDerive(
        newly,
        this.state.sources,
        opLabel,
        durationMs(v['duration'], 1850),
      );
    }

    private collectDerived(v: Readonly<Record<string, unknown>>): {
      newly: string[];
      opLabel: string;
    } {
      const newly: string[] = [];
      let opLabel = text(v['opLabel']);
      const singleId = text(v['id']);
      if (singleId !== '') {
        pushUnique(this.state.revealedEq, [singleId]);
        newly.push(singleId);
        const match = this.state.equations.find((e) => e.id === singleId);
        opLabel = opLabel || match?.opBadge || '';
      }
      for (const id of util.list(v['ids']).map(text)) {
        pushUnique(this.state.revealedEq, [id]);
        newly.push(id);
      }
      if (v['eq'] !== undefined) {
        const added = this.upsertDerivedRow(parseEqRow(v['eq']));
        newly.push(added.id);
        opLabel = opLabel || added.opBadge || '';
      }
      return { newly, opLabel };
    }

    private upsertDerivedRow(row: EqRow): EqRow {
      const next: EqRow = {
        ...row,
        ...(row.inBrace === undefined && row.derived === undefined ? { derived: true } : {}),
      };
      delete next.hidden;
      const idx = this.state.equations.findIndex((e) => e.id === next.id);
      if (idx >= 0) this.state.equations[idx] = next;
      else this.state.equations.push(next);
      pushUnique(this.state.revealedEq, [next.id]);
      return next;
    }

    private applyFlowMeta(v: Readonly<Record<string, unknown>>, hurry: boolean): void {
      pushUnique(this.state.activeGroups, util.list(v['groups']).map(text));
      if (v['fromIds'] !== undefined) this.state.sources = util.list(v['fromIds']).map(text);
      if (v['caption'] !== undefined) this.state.caption = text(v['caption']);
      if (!hurry) Sound.cue('branch');
      this.render(hurry);
    }

    private alignSlots(v: Readonly<Record<string, unknown>>, hurry: boolean): Promise<void> {
      this.stop();
      const links = parseAlignLinks(v['links']);
      for (const lk of links) {
        if (lk.group !== undefined) pushUnique(this.state.activeGroups, [lk.group]);
      }
      this.applyFlowMeta(v, hurry);
      return hurry ? Promise.resolve() : this.animateAlign(links, durationMs(v['duration'], 1950));
    }

    private runSubstitute(v: Readonly<Record<string, unknown>>, hurry: boolean): Promise<void> {
      this.stop();
      const newlySub = this.applySubstituteState(v);
      this.applyFlowMeta(v, hurry);
      return hurry
        ? Promise.resolve()
        : this.animateSubstitute(
            newlySub,
            this.state.sources,
            text(v['fromSlot']),
            durationMs(v['duration'], 2000),
          );
    }

    private applySubstituteState(v: Readonly<Record<string, unknown>>): string[] {
      const title = text(v['title']);
      if (this.state.substitution === null) {
        this.state.substitution = { title: title || '整体括号替换对应', pairs: [] };
      } else if (title !== '') {
        this.state.substitution.title = title;
      }
      const newly: string[] = [];
      if (Array.isArray(v['pairs'])) {
        this.state.substitution.pairs = v['pairs'].map(parseSubPair);
        if (v['reveal'] === undefined) {
          this.state.substitution.pairs.forEach((p, idx) => {
            if (p.hidden !== true) {
              const k = pairIdOf(p, idx);
              pushUnique(this.state.revealedSub, [k]);
              newly.push(k);
            }
          });
        }
      }
      this.revealSubPairs(v['reveal'], Array.isArray(v['pairs']), newly);
      return newly;
    }

    private revealSubPairs(reveal: unknown, hadPairs: boolean, newly: string[]): void {
      const pairs = this.state.substitution?.pairs ?? [];
      if (reveal === 'all' || (reveal === undefined && !hadPairs)) {
        pairs.forEach((p, idx) => {
          const k = pairIdOf(p, idx);
          if (!this.state.revealedSub.includes(k)) newly.push(k);
          pushUnique(this.state.revealedSub, [k]);
        });
        return;
      }
      if (reveal === undefined) return;
      for (const item of util.list(reveal)) {
        const target =
          typeof item === 'number'
            ? pairIdOf(pairs[item] ?? { from: '', to: '' }, item)
            : text(item);
        pairs.forEach((p, idx) => {
          const k = pairIdOf(p, idx);
          if (k === target || String(idx) === target) {
            pushUnique(this.state.revealedSub, [k]);
            newly.push(k);
          }
        });
      }
    }

    private runVerdict(v: unknown, hurry: boolean): Promise<void> | undefined {
      this.stop();
      if (v === null) {
        this.state.verdict = null;
        this.state.kept = [];
        this.render(hurry);
        return undefined;
      }
      const obj = typeof v === 'string' ? { text: v } : record(v);
      this.state.verdict = parseVerdict(obj);
      this.state.sources = [];
      if (obj['keepIds'] !== undefined) this.state.kept = util.list(obj['keepIds']).map(text);
      if (obj['caption'] !== undefined) this.state.caption = text(obj['caption']);
      if (!hurry) Sound.cue('pop');
      this.render(hurry);
      if (hurry) return Promise.resolve();
      return this.animateVerdict(this.state.kept, durationMs(obj['duration'], 1050));
    }

    private render(instant: boolean): void {
      const s = this.state;
      this.root.classList.toggle('lg-es-still', instant);
      const nodes: HTMLElement[] = [];
      if (s.title !== '' || s.badge !== '') nodes.push(this.buildHead());
      nodes.push(this.buildBoard());
      const sub = this.buildSubPanel();
      if (sub !== null) nodes.push(sub);
      if (s.verdict !== null) nodes.push(this.buildVerdictEl(s.verdict));
      if (s.caption !== '') {
        const cap = element('div', 'lg-es-caption');
        TeachPaper.write(cap, s.caption);
        nodes.push(cap);
      }
      const fx = element('div', 'lg-es-fx');
      fx.append(shape('svg', { class: 'lg-es-fx-svg', 'aria-hidden': 'true' }));
      nodes.push(fx);
      this.root.replaceChildren(...nodes);
      if (instant) {
        this.root.getBoundingClientRect();
        this.root.classList.remove('lg-es-still');
      }
    }

    private buildHead(): HTMLElement {
      const head = element('div', 'lg-es-head');
      const title = element('div', 'lg-es-title');
      if (this.state.title !== '') {
        title.append('◆ ');
        TeachPaper.write(title, this.state.title);
      }
      head.append(title);
      if (this.state.badge !== '') {
        const badge = element('div', 'lg-es-badge');
        TeachPaper.write(badge, this.state.badge);
        head.append(badge);
      }
      return head;
    }

    private partitionEquations(): { primary: EqRow[]; derived: EqRow[] } {
      const s = this.state;
      const primary: EqRow[] = [];
      const derived: EqRow[] = [];
      for (const eq of s.equations) {
        if (eq.hidden === true && !s.revealedEq.includes(eq.id)) continue;
        const asDerived =
          eq.inBrace === true ? false : eq.derived === true || eq.opBadge !== undefined;
        (asDerived ? derived : primary).push(eq);
      }
      return { primary, derived };
    }

    private buildBoard(): HTMLElement {
      const { primary, derived } = this.partitionEquations();
      const board = element('div', 'lg-es-board');
      board.dataset['id'] = 'board';
      if (primary.length > 0) board.append(this.buildPrimarySection(primary));
      if (derived.length > 0) {
        const wrap = element('div', 'lg-es-derived');
        for (const eq of derived) wrap.append(this.buildRow(eq, true));
        board.append(wrap);
      }
      return board;
    }

    private buildPrimarySection(primary: readonly EqRow[]): HTMLElement {
      const stack = element('div', 'lg-es-stack');
      for (const eq of primary) stack.append(this.buildRow(eq, false));
      if (!this.state.brace || primary.length < 2) return stack;
      const braced = element('div', 'lg-es-braced');
      const braceWrap = element('div', 'lg-es-brace');
      braceWrap.append(buildBraceSvg());
      braced.append(braceWrap, stack);
      return braced;
    }

    private buildRow(eq: EqRow, isDerived: boolean): HTMLButtonElement {
      const s = this.state;
      const isLit = s.highlighted.includes(eq.id);
      const btn = element('button', 'lg-es-row');
      btn.type = 'button';
      btn.dataset['id'] = eq.id;
      btn.dataset['tap'] = eq.id;
      if (eq.tone !== undefined) btn.dataset['tone'] = eq.tone;
      btn.classList.toggle('lg-es-is-derived', isDerived);
      btn.classList.toggle('lg-es-has-slots', eq.parts !== undefined && s.activeGroups.length > 0);
      btn.classList.toggle('lg-es-lit', isLit);
      btn.classList.toggle('lg-es-source', s.sources.includes(eq.id));
      btn.classList.toggle('lg-es-kept', s.kept.includes(eq.id));
      btn.classList.toggle('lg-es-dim', s.spotlight && s.highlighted.length > 0 && !isLit);

      this.populateRowContent(btn, eq);
      btn.setAttribute('aria-label', btn.textContent.trim() || eq.id);
      return btn;
    }

    private populateRowContent(btn: HTMLElement, eq: EqRow): void {
      if (eq.opBadge !== undefined) {
        const op = element('span', 'lg-es-op');
        TeachPaper.write(op, eq.opBadge);
        btn.append(op);
      }
      if (eq.tag !== undefined) {
        const tag = element('span', 'lg-es-tag');
        TeachPaper.write(tag, eq.tag);
        btn.append(tag);
      }
      const formula = element('span', 'lg-es-formula');
      this.writeRowFormula(formula, eq);
      btn.append(formula);
      if (eq.note !== undefined) {
        const note = element('span', 'lg-es-note');
        TeachPaper.write(note, eq.note);
        btn.append(note);
      }
    }

    private writeRowFormula(target: HTMLElement, eq: EqRow): void {
      if (eq.parts !== undefined && eq.parts.length > 0) {
        const wrap = element('span', 'lg-es-parts');
        for (const pt of eq.parts) {
          const span = this.buildEqPart(pt);
          wrap.append(span);
        }
        target.append(wrap);
        return;
      }
      if (eq.tex !== undefined) target.append(makeTex(eq.tex));
      else if (eq.text !== undefined) TeachPaper.write(target, eq.text);
    }

    private buildEqPart(pt: EqPart): HTMLElement {
      if (pt.slot !== undefined) {
        const grp = pt.group ?? 'a';
        const on =
          this.state.activeGroups.includes(grp) || this.state.activeGroups.includes(pt.slot);
        const slot = element('span', on ? 'lg-es-slot lg-es-slot-on' : 'lg-es-slot');
        slot.dataset['slot'] = pt.slot;
        slot.dataset['group'] = grp;
        if (pt.tex !== undefined) slot.append(makeTex(pt.tex));
        else if (pt.text !== undefined) TeachPaper.write(slot, pt.text);
        return slot;
      }
      const skel = element('span', 'lg-es-part lg-es-part-skel');
      if (pt.tex !== undefined) skel.append(makeTex(pt.tex));
      else if (pt.text !== undefined) TeachPaper.write(skel, pt.text);
      return skel;
    }

    private buildSubPanel(): HTMLElement | null {
      const sub = this.state.substitution;
      if (sub === null || sub.pairs.length === 0) return null;
      const visible = sub.pairs
        .map((pair, idx) => ({ pair, key: pairIdOf(pair, idx) }))
        .filter(({ pair, key }) => pair.hidden !== true || this.state.revealedSub.includes(key));
      if (visible.length === 0) return null;

      const panel = element('div', 'lg-es-sub');
      panel.dataset['id'] = 'substitution';
      const head = element('div', 'lg-es-sub-head');
      TeachPaper.write(head, sub.title ?? '整体括号替换对应');
      const grid = element('div', 'lg-es-sub-grid');
      for (const entry of visible) grid.append(this.buildSubCard(entry.pair, entry.key));
      panel.append(head, grid);
      return panel;
    }

    private buildSubCard(p: SubPair, key: string): HTMLButtonElement {
      const s = this.state;
      const isLit = s.highlighted.includes(key);
      const card = element('button', 'lg-es-sub-card');
      card.type = 'button';
      card.dataset['id'] = key;
      card.dataset['tap'] = key;
      if (p.group !== undefined) card.dataset['group'] = p.group;
      card.classList.toggle('lg-es-lit', isLit);
      card.classList.toggle('lg-es-dim', s.spotlight && s.highlighted.length > 0 && !isLit);

      const from = element('span', 'lg-es-sub-from');
      writeSubLeft(from, p);
      const bridge = element('span', 'lg-es-sub-bridge', '→');
      bridge.setAttribute('aria-hidden', 'true');
      const to = element('span', 'lg-es-sub-to');
      writeSubRight(to, p);
      card.append(from, bridge, to);
      if (p.result !== undefined) {
        const res = element('span', 'lg-es-sub-res');
        writeFormula(res, p.result);
        card.append(res);
      }
      if (p.note !== undefined) {
        const note = element('span', 'lg-es-sub-note');
        TeachPaper.write(note, p.note);
        card.append(note);
      }
      card.setAttribute('aria-label', card.textContent.trim() || key);
      return card;
    }

    private buildVerdictEl(verdict: VerdictSpec): HTMLElement {
      const box = element('div', 'lg-es-verdict');
      box.dataset['id'] = 'verdict';
      const body = element('span', 'lg-es-verdict-body');
      if (verdict.tex !== undefined) body.append(makeTex(verdict.tex));
      else if (verdict.text !== undefined) TeachPaper.write(body, verdict.text);
      box.append(element('span', 'lg-es-verdict-seal', '✓ 解得'), body);
      return box;
    }

    private runAnimation(
      dur: number,
      onFrame: (raw: number) => void,
      onDone: () => void,
    ): Promise<void> {
      const start = performance.now();
      return new Promise((resolve) => {
        this.pendingResolve = resolve;
        const step = (now: number): void => {
          if (this.pendingResolve !== resolve) return;
          const raw = unit((now - start) / dur);
          onFrame(raw);
          if (raw < 1) {
            this.raf = requestAnimationFrame(step);
            return;
          }
          this.raf = 0;
          onDone();
          this.pendingResolve = null;
          resolve();
        };
        this.raf = requestAnimationFrame(step);
      });
    }

    private animateDerive(
      newlyIds: readonly string[],
      fromIds: readonly string[],
      opLabel: string,
      dur: number,
    ): Promise<void> {
      const fx = this.root.querySelector<HTMLElement>('.lg-es-fx');
      const svg = fx?.querySelector<SVGSVGElement>('.lg-es-fx-svg') ?? null;
      const targets = newlyIds
        .map((id) => this.findById(id))
        .filter((el): el is HTMLElement => el !== null);
      const dstBox = this.boxInRoot(targets[0] ?? null);
      if (fx === null || svg === null || dstBox === null) return Promise.resolve();

      this.root.classList.add('lg-es-animating');
      for (const el of targets) {
        el.style.opacity = '0';
        el.style.transform = 'scale(0.95)';
      }
      const { flyers, opEl, halo } = this.setupDeriveFx(fx, svg, fromIds, { dstBox, opLabel });
      let sparked = false;

      return this.runAnimation(
        dur,
        (raw) => {
          svg.style.opacity = String(fadeEnvelope(raw, 0.24, 0.74, 0.24));
          this.stepDeriveFrame(raw, { flyers, opEl, halo, targets }, () => {
            if (!sparked) {
              sparked = true;
              Sound.cue('pop');
            }
          });
        },
        () => {
          this.root.classList.remove('lg-es-animating');
          for (const el of targets) {
            el.style.opacity = '';
            el.style.transform = '';
          }
          this.clearFxLayer();
        },
      );
    }

    private setupDeriveFx(
      fx: HTMLElement,
      svg: SVGSVGElement,
      fromIds: readonly string[],
      spec: { dstBox: RootBox; opLabel: string },
    ): { flyers: DeriveFlyer[]; opEl: HTMLElement | null; halo: HTMLElement } {
      const arrId = `${this.uid}-arr`;
      const svgNodes: SVGElement[] = [makeArrowDefs([[arrId, 'var(--th-accent)']])];
      const srcEntries = this.resolveSourceEntries(fromIds);
      const flyers = srcEntries.map(({ el, box }, idx) => {
        const bow = srcEntries.length > 1 ? (idx === 0 ? -115 : 115) : 56;
        const cx = (box.cx + spec.dstBox.cx) / 2 + bow;
        const cy = (box.cy + spec.dstBox.cy) / 2;
        svgNodes.push(this.makeFlowArc(box, { cx, cy }, spec.dstBox, arrId));
        const rib = this.cloneRowRibbon(el, idx % 2 === 1, box.cx, box.cy);
        fx.append(rib);
        return {
          node: rib,
          sx: box.cx,
          sy: box.cy,
          cx,
          cy,
          dx: spec.dstBox.cx,
          dy: spec.dstBox.cy,
        };
      });
      svg.replaceChildren(...svgNodes);
      svg.style.opacity = '0';

      const opEl = this.maybeOpFlyer(fx, spec.opLabel, srcEntries.length > 0, spec.dstBox);
      const halo = element('div', 'lg-es-fly-halo');
      halo.style.left = pxStr(spec.dstBox.cx);
      halo.style.top = pxStr(spec.dstBox.cy);
      halo.style.opacity = '0';
      fx.append(halo);
      return { flyers, opEl, halo };
    }

    private resolveSourceEntries(
      fromIds: readonly string[],
    ): Array<{ el: HTMLElement; box: RootBox }> {
      return fromIds
        .map((id) => {
          const el = this.findById(id);
          const box = this.boxInRoot(el);
          return el !== null && box !== null ? { el, box } : null;
        })
        .filter((e): e is { el: HTMLElement; box: RootBox } => e !== null);
    }

    private makeFlowArc(
      box: RootBox,
      ctrl: { cx: number; cy: number },
      dstBox: RootBox,
      arrId: string,
    ): SVGPathElement {
      return shape('path', {
        class: 'lg-es-flow-path',
        d: `M ${box.cx.toFixed(1)} ${box.cy.toFixed(1)} Q ${ctrl.cx.toFixed(1)} ${ctrl.cy.toFixed(1)} ${dstBox.cx.toFixed(1)} ${(dstBox.t + 6).toFixed(1)}`,
        fill: 'none',
        stroke: 'var(--th-accent)',
        'stroke-width': '2.5',
        'stroke-dasharray': '6 5',
        'marker-end': `url(#${arrId})`,
        opacity: '0.88',
      });
    }

    private cloneRowRibbon(el: HTMLElement, amber: boolean, x: number, y: number): HTMLElement {
      const rib = element('div', amber ? 'lg-es-fly-ribbon lg-es-fly-amber' : 'lg-es-fly-ribbon');
      const tag = el.querySelector('.lg-es-tag');
      const form = el.querySelector('.lg-es-formula');
      if (tag !== null) rib.append(tag.cloneNode(true));
      if (form !== null) rib.append(form.cloneNode(true));
      rib.style.left = pxStr(x);
      rib.style.top = pxStr(y);
      rib.style.opacity = '0';
      rib.style.transform = 'translate(-50%, -50%) scale(0.92)';
      return rib;
    }

    private maybeOpFlyer(
      fx: HTMLElement,
      label: string,
      hasSrc: boolean,
      dstBox: RootBox,
    ): HTMLElement | null {
      if (label === '' || !hasSrc) return null;
      const opEl = element('div', 'lg-es-fly-op');
      TeachPaper.write(opEl, label);
      opEl.style.left = pxStr(dstBox.l + 44);
      opEl.style.top = pxStr(dstBox.t - 4);
      opEl.style.opacity = '0';
      opEl.style.transform = 'translate(-50%, -50%) scale(0.7)';
      fx.append(opEl);
      return opEl;
    }

    private stepDeriveFrame(
      raw: number,
      parts: {
        flyers: readonly DeriveFlyer[];
        opEl: HTMLElement | null;
        halo: HTMLElement;
        targets: readonly HTMLElement[];
      },
      onSpark: () => void,
    ): void {
      if (parts.opEl !== null) {
        const opIn = outCubic(unit((raw - 0.08) / 0.18));
        parts.opEl.style.opacity = String(Math.min(opIn, 1 - unit((raw - 0.7) / 0.24)));
        parts.opEl.style.transform = `translate(-50%, -50%) scale(${blend(0.75, 1.04, opIn).toFixed(3)})`;
      }
      const flyU = inOutCubic(unit((raw - 0.2) / 0.5));
      const fOp =
        Math.min(outCubic(unit((raw - 0.16) / 0.14)), 1 - unit((raw - 0.58) / 0.18)) * 0.92;
      for (const fl of parts.flyers) {
        fl.node.style.left = pxStr(bezier(fl.sx, fl.cx, fl.dx, flyU));
        fl.node.style.top = pxStr(bezier(fl.sy, fl.cy, fl.dy, flyU));
        fl.node.style.opacity = String(fOp);
        fl.node.style.transform = `translate(-50%, -50%) scale(${blend(0.92, 0.74, flyU).toFixed(3)})`;
      }
      if (raw > 0.56) {
        onSpark();
        const hu = outCubic(unit((raw - 0.56) / 0.36));
        parts.halo.style.opacity = String(Math.sin(hu * Math.PI) * 0.85);
        parts.halo.style.transform = `translate(-50%, -50%) scale(${blend(0.5, 2.4, hu).toFixed(2)})`;
      }
      const rowU = outCubic(unit((raw - 0.6) / 0.36));
      for (const el of parts.targets) {
        el.style.opacity = String(rowU);
        el.style.transform = `scale(${blend(0.95, 1, rowU).toFixed(3)})`;
      }
    }

    private animateAlign(links: readonly AlignLink[], dur: number): Promise<void> {
      const fx = this.root.querySelector<HTMLElement>('.lg-es-fx');
      const svg = fx?.querySelector<SVGSVGElement>('.lg-es-fx-svg') ?? null;
      if (fx === null || svg === null || links.length === 0) return Promise.resolve();

      const items = this.setupAlignFx(fx, svg, links);
      if (items.length === 0) return Promise.resolve();

      return this.runAnimation(
        dur,
        (raw) => {
          svg.style.opacity = String(fadeEnvelope(raw, 0.22, 0.8, 0.18));
          this.stepAlignFrame(raw, items);
        },
        () => this.clearFxLayer(),
      );
    }

    private setupAlignFx(
      fx: HTMLElement,
      svg: SVGSVGElement,
      links: readonly AlignLink[],
    ): AlignFlight[] {
      const arrA = `${this.uid}-ala`;
      const arrB = `${this.uid}-alb`;
      const svgNodes: SVGElement[] = [
        makeArrowDefs([
          [arrA, 'var(--th-accent)'],
          [arrB, 'var(--th-alert)'],
        ]),
      ];
      const items: AlignFlight[] = [];
      links.forEach((lk, idx) => {
        const built = this.buildAlignItem(fx, lk, idx, { arrA, arrB });
        if (built === null) return;
        svgNodes.push(built.path);
        items.push(built.flight);
      });
      svg.replaceChildren(...svgNodes);
      svg.style.opacity = '0';
      return items;
    }

    private buildAlignItem(
      fx: HTMLElement,
      lk: AlignLink,
      idx: number,
      markers: { arrA: string; arrB: string },
    ): { path: SVGPathElement; flight: AlignFlight } | null {
      const fromEl = this.findSlot(lk.from);
      const fb = this.boxInRoot(fromEl);
      const tb = this.boxInRoot(this.findSlot(lk.to));
      if (fromEl === null || fb === null || tb === null) return null;
      const isB = (lk.group ?? (idx % 2 === 0 ? 'a' : 'b')) === 'b';
      const cx = (fb.cx + tb.cx) / 2 + (isB ? 32 : -32);
      const cy = (fb.b + tb.t) / 2;
      const path = shape('path', {
        d: `M ${fb.cx.toFixed(1)} ${(fb.b + 2).toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${tb.cx.toFixed(1)} ${(tb.t - 2).toFixed(1)}`,
        fill: 'none',
        stroke: isB ? 'var(--th-alert)' : 'var(--th-accent)',
        'stroke-width': '2.6',
        'stroke-dasharray': '6 4',
        'marker-end': `url(#${isB ? markers.arrB : markers.arrA})`,
        opacity: '0.92',
      });
      const ghost = this.cloneSlotGhost(fromEl, isB, fb);
      fx.append(ghost);
      const pill = this.maybeAlignPill(fx, lk.label, isB, { cx, cy });
      return { path, flight: { ghost, pill, fb, tb, cx, cy } };
    }

    private cloneSlotGhost(fromEl: HTMLElement, isB: boolean, fb: RootBox): HTMLElement {
      const ghost = element('div', isB ? 'lg-es-fly-ribbon lg-es-fly-amber' : 'lg-es-fly-ribbon');
      for (const child of fromEl.childNodes) ghost.append(child.cloneNode(true));
      ghost.style.left = pxStr(fb.cx);
      ghost.style.top = pxStr(fb.cy);
      ghost.style.opacity = '0';
      return ghost;
    }

    private maybeAlignPill(
      fx: HTMLElement,
      label: string | undefined,
      isB: boolean,
      pos: { cx: number; cy: number },
    ): HTMLElement | null {
      if (label === undefined) return null;
      const pill = element('div', isB ? 'lg-es-align-pill lg-es-align-b' : 'lg-es-align-pill');
      TeachPaper.write(pill, label);
      pill.style.left = pxStr(pos.cx);
      pill.style.top = pxStr(pos.cy);
      pill.style.opacity = '0';
      pill.style.transform = 'translate(-50%, -50%) scale(0.8)';
      fx.append(pill);
      return pill;
    }

    private stepAlignFrame(raw: number, items: readonly AlignFlight[]): void {
      const flyU = inOutCubic(unit((raw - 0.18) / 0.5));
      const gOp =
        Math.min(outCubic(unit((raw - 0.14) / 0.14)), 1 - unit((raw - 0.68) / 0.16)) * 0.92;
      const bIn = outCubic(unit((raw - 0.22) / 0.16));
      const bOp = Math.min(bIn, 1 - unit((raw - 0.78) / 0.2));
      for (const it of items) {
        it.ghost.style.left = pxStr(bezier(it.fb.cx, it.cx, it.tb.cx, flyU));
        it.ghost.style.top = pxStr(bezier(it.fb.cy, it.cy, it.tb.cy, flyU));
        it.ghost.style.opacity = String(gOp);
        it.ghost.style.transform = `translate(-50%, -50%) scale(${blend(1.06, 0.92, flyU).toFixed(3)})`;
        if (it.pill !== null) {
          it.pill.style.opacity = String(bOp);
          it.pill.style.transform = `translate(-50%, -50%) scale(${blend(0.84, 1, bIn).toFixed(3)})`;
        }
      }
    }

    private animateSubstitute(
      newlyKeys: readonly string[],
      fromIds: readonly string[],
      fromSlot: string,
      dur: number,
    ): Promise<void> {
      const fx = this.root.querySelector<HTMLElement>('.lg-es-fx');
      const svg = fx?.querySelector<SVGSVGElement>('.lg-es-fx-svg') ?? null;
      const cards = newlyKeys
        .map((k) => this.findById(k))
        .filter((el): el is HTMLElement => el !== null);
      const card = cards.at(0) ?? null;
      const cardBox = this.boxInRoot(card);
      if (fx === null || svg === null || card === null || cardBox === null) {
        return Promise.resolve();
      }

      const parts = this.readSubTargets(card);
      const geom = this.computeSubGeom(parts.fromEl, cardBox, fromSlot, fromIds);
      this.concealSubParts(cards, parts);
      const flyer = this.setupSubFx(fx, svg, card, geom);
      let beatCue = false;

      return this.runAnimation(
        dur,
        (raw) => {
          svg.style.opacity = String(fadeEnvelope(raw, 0.22, 0.56, 0.22));
          for (const c of cards) c.style.opacity = String(outCubic(unit(raw / 0.18)));
          this.stepSubFlyer(raw, flyer, geom);
          this.stepSubBeats(raw, parts, () => {
            if (!beatCue) {
              beatCue = true;
              Sound.cue('pop');
            }
          });
        },
        () => {
          this.root.classList.remove('lg-es-animating');
          resetAnimatedStyles(this.root);
          this.clearFxLayer();
        },
      );
    }

    private computeSubGeom(
      fromEl: HTMLElement | null,
      cardBox: RootBox,
      fromSlot: string,
      fromIds: readonly string[],
    ) {
      const toBox = this.boxInRoot(fromEl) ?? cardBox;
      const srcBox = this.resolveSubSource(fromSlot, fromIds);
      const startX = srcBox?.cx ?? toBox.cx;
      const startY = srcBox?.cy ?? Math.max(20, toBox.t - 60);
      return {
        fromEl,
        startX,
        startY,
        ctrlX: (startX + toBox.cx) / 2 - 42,
        ctrlY: (startY + toBox.cy) / 2,
        toBox,
      };
    }

    private readSubTargets(card: HTMLElement): SubTargets {
      return {
        fromEl: card.querySelector<HTMLElement>('.lg-es-sub-from'),
        bridgeEl: card.querySelector<HTMLElement>('.lg-es-sub-bridge'),
        toEl: card.querySelector<HTMLElement>('.lg-es-sub-to'),
        resEl: card.querySelector<HTMLElement>('.lg-es-sub-res'),
        noteEl: card.querySelector<HTMLElement>('.lg-es-sub-note'),
      };
    }

    private resolveSubSource(fromSlot: string, fromIds: readonly string[]): RootBox | null {
      const slotEl = this.findSlot(fromSlot);
      if (slotEl !== null) return this.boxInRoot(slotEl);
      const firstId = fromIds.at(0);
      if (firstId !== undefined) return this.boxInRoot(this.findById(firstId));
      return this.boxInRoot(this.findById('ref'));
    }

    private concealSubParts(cards: readonly HTMLElement[], parts: SubTargets): void {
      this.root.classList.add('lg-es-animating');
      for (const c of cards) c.style.opacity = '0';
      const nodes = [parts.fromEl, parts.bridgeEl, parts.toEl, parts.resEl, parts.noteEl];
      for (const part of nodes) {
        if (part !== null) {
          part.style.opacity = '0';
          part.style.transform = 'scale(0.86)';
        }
      }
    }

    private setupSubFx(
      fx: HTMLElement,
      svg: SVGSVGElement,
      card: HTMLElement,
      geom: {
        fromEl: HTMLElement | null;
        startX: number;
        startY: number;
        ctrlX: number;
        ctrlY: number;
        toBox: RootBox;
      },
    ): HTMLElement | null {
      const grp = card.dataset['group'] ?? 'b';
      const stroke = grp === 'a' ? 'var(--th-accent)' : 'var(--th-alert)';
      const arrId = `${this.uid}-sub-arr`;
      svg.replaceChildren(
        makeArrowDefs([[arrId, stroke]]),
        shape('path', {
          d: `M ${geom.startX.toFixed(1)} ${geom.startY.toFixed(1)} Q ${geom.ctrlX.toFixed(1)} ${geom.ctrlY.toFixed(1)} ${geom.toBox.cx.toFixed(1)} ${geom.toBox.t.toFixed(1)}`,
          fill: 'none',
          stroke,
          'stroke-width': '2.5',
          'stroke-dasharray': '6 4',
          'marker-end': `url(#${arrId})`,
          opacity: '0.9',
        }),
      );
      svg.style.opacity = '0';
      if (geom.fromEl === null) return null;
      const flyer = element(
        'div',
        grp === 'b' ? 'lg-es-fly-ribbon lg-es-fly-amber' : 'lg-es-fly-ribbon',
      );
      for (const child of geom.fromEl.childNodes) flyer.append(child.cloneNode(true));
      flyer.style.left = pxStr(geom.startX);
      flyer.style.top = pxStr(geom.startY);
      flyer.style.opacity = '0';
      fx.append(flyer);
      return flyer;
    }

    private stepSubFlyer(
      raw: number,
      flyer: HTMLElement | null,
      geom: { startX: number; startY: number; ctrlX: number; ctrlY: number; toBox: RootBox },
    ): void {
      if (flyer === null) return;
      const flyU = inOutCubic(unit((raw - 0.1) / 0.36));
      flyer.style.left = pxStr(bezier(geom.startX, geom.ctrlX, geom.toBox.cx, flyU));
      flyer.style.top = pxStr(bezier(geom.startY, geom.ctrlY, geom.toBox.cy, flyU));
      flyer.style.opacity = String(
        Math.min(outCubic(unit((raw - 0.08) / 0.12)), 1 - unit((raw - 0.44) / 0.1)),
      );
      flyer.style.transform = `translate(-50%, -50%) scale(${blend(1.06, 1, flyU).toFixed(3)})`;
    }

    private stepSubBeats(raw: number, parts: SubTargets, onBeat: () => void): void {
      const revealPart = (
        el: HTMLElement | null,
        start: number,
        span: number,
        fromScale: number,
      ) => {
        if (el === null) return;
        const u = outCubic(unit((raw - start) / span));
        el.style.opacity = String(u);
        el.style.transform =
          fromScale === 1 ? 'none' : `scale(${blend(fromScale, 1, u).toFixed(3)})`;
      };
      revealPart(parts.fromEl, 0.42, 0.14, 0.92);
      revealPart(parts.bridgeEl, 0.5, 0.14, 0.7);
      if (raw > 0.58) onBeat();
      revealPart(parts.toEl, 0.58, 0.18, 0.84);
      revealPart(parts.resEl, 0.76, 0.2, 0.84);
      revealPart(parts.noteEl, 0.72, 0.22, 1);
    }

    private animateVerdict(keepIds: readonly string[], dur: number): Promise<void> {
      const fx = this.root.querySelector<HTMLElement>('.lg-es-fx');
      const svg = fx?.querySelector<SVGSVGElement>('.lg-es-fx-svg') ?? null;
      const vEl = this.findById('verdict');
      const vBox = this.boxInRoot(vEl);
      if (fx === null || svg === null || vEl === null || vBox === null) return Promise.resolve();

      this.root.classList.add('lg-es-animating');
      vEl.style.opacity = '0';
      vEl.style.transform = 'scale(0.86)';

      const paths = keepIds
        .map((id) => this.boxInRoot(this.findById(id)))
        .filter((b): b is RootBox => b !== null)
        .map((sb, idx) => {
          const cx = (sb.cx + vBox.cx) / 2 + (idx % 2 === 0 ? -36 : 36);
          const cy = (sb.b + vBox.t) / 2;
          return shape('path', {
            d: `M ${sb.cx.toFixed(1)} ${sb.b.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${vBox.cx.toFixed(1)} ${vBox.t.toFixed(1)}`,
            fill: 'none',
            stroke: 'var(--th-glass-right)',
            'stroke-width': '2.5',
            'stroke-dasharray': '5 4',
            opacity: '0.85',
          });
        });
      svg.replaceChildren(...paths);
      svg.style.opacity = '0';

      return this.runAnimation(
        dur,
        (raw) => {
          svg.style.opacity = String(fadeEnvelope(raw, 0.3, 0.64, 0.32));
          const vU = outCubic(unit((raw - 0.34) / 0.56));
          vEl.style.opacity = String(vU);
          vEl.style.transform = `scale(${blend(0.86, 1, vU).toFixed(3)})`;
        },
        () => {
          this.root.classList.remove('lg-es-animating');
          vEl.style.opacity = '';
          vEl.style.transform = '';
          this.clearFxLayer();
        },
      );
    }
  }

  LessonComponents.register('equation-system', {
    interfaces: ['system', 'point', 'positions'],
    fluid: true,
    create: (host, input) => new EquationSystem(host, input),
  });
}
