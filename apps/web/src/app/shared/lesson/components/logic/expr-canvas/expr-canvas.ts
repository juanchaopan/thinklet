// ExprCanvas (logic/expr-canvas): live single-row KaTeX expression, equation
// and inequality transformation canvas with 60fps physical animations and
// pixel-exact handoff at the final frame. Zero dependency on music/.
//
// Inputs: { title?, badge?, tokens: [{ id, tex, role?, tone? }], history?,
// caption?, mode? }.
// Interfaces: transform, point, positions.
//   transform.load / transform.set   replace tokens, history, header, caption
//   transform.split                  expand one token into multiple tokens
//   transform.pack                   pull common-factor tokens into factored form
//   transform.move                   parabolic arc flight + 3D sign flip
//   transform.merge                  magnetic draw-together of like terms
//   transform.cancel                 collision burst + floating 0 pop
//   transform.distribute             factor clones fly into target terms
//   transform.divide                 coefficient slides beneath numerator (+ flipRel)
//   point.highlight / point.spotlight / point.clear
//   positions.rect                   bounding rect for token id or root
// Events: { name: 'expr.tap', id }.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  type TokenRole = 'rel' | 'eq' | 'op';
  type TokenTone = 'blue' | 'amber' | 'teal' | 'wrong';

  interface ExprToken {
    id: string;
    tex: string;
    role?: TokenRole;
    tone?: TokenTone;
  }

  interface ExprCanvasState {
    title: string;
    badge: string;
    tokens: ExprToken[];
    history: string[];
    caption: string;
    highlighted: string[];
    spotlight: string[] | null;
  }

  interface Point {
    readonly x: number;
    readonly y: number;
  }

  interface SlotBox extends Point {
    readonly id: string;
    readonly w: number;
    readonly h: number;
    readonly tex: string;
    readonly tone: string;
    readonly role: string;
  }

  type SlotMap = ReadonlyMap<string, SlotBox>;

  interface StageSnapshot {
    readonly stage: HTMLElement;
    readonly w: number;
    readonly h: number;
    readonly map: SlotMap;
  }

  interface AnimPrep {
    readonly measured: StageSnapshot;
    readonly nextTokens: ExprToken[];
    readonly toMap: SlotMap;
    readonly fx: HTMLElement;
    readonly svg: SVGSVGElement;
  }

  interface GlideItem {
    readonly el: HTMLElement;
    readonly src: SlotBox;
    readonly dx: number;
    readonly dy: number;
    readonly morphNode: HTMLElement | null;
  }

  interface ArcFlyer {
    readonly node: HTMLElement;
    readonly dst: Point;
    readonly cx: number;
    readonly cy: number;
  }

  interface MoveFlyer {
    readonly node: HTMLElement;
    readonly badgeEl: HTMLElement | null;
    readonly orig: SlotBox;
    readonly dest: SlotBox;
    readonly cx: number;
    readonly cy: number;
    readonly flip: boolean;
    readonly toTex: string;
    flipped: boolean;
  }

  interface RelFlipState {
    readonly el: HTMLElement;
    readonly badge: HTMLElement;
    readonly src: SlotBox;
    readonly dst: SlotBox;
    readonly toTex: string;
    readonly toTone: string;
    swapped: boolean;
  }

  interface MorphPair {
    readonly el: HTMLElement;
    readonly src: SlotBox;
    readonly dx: number;
    readonly dy: number;
    readonly node: HTMLElement;
  }

  interface PullMover {
    readonly el: HTMLElement;
    readonly dx: number;
    readonly dy: number;
  }

  const MIN_K = 0.62;
  const REL_RE = /^(=|>|<|\\ge|\\geq|\\le|\\leq|\\neq|≥|≤|≠)$/;
  const ROLES = new Set<string>(['rel', 'eq', 'op']);
  const TONES = new Set<string>(['blue', 'amber', 'teal', 'wrong']);
  let uidSeq = 0;

  const util = LessonComponents.util;
  const { element, shape, text, record } = TeachPaper;

  const clamp01 = (t: number): number => Math.max(0, Math.min(1, t));
  const easeOut = (t: number): number => 1 - Math.pow(1 - clamp01(t), 3);
  const easeInOut = (t: number): number => {
    const x = clamp01(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  };
  const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
  const quad = (p0: number, p1: number, p2: number, t: number): number => {
    const u = 1 - t;
    return u * u * p0 + 2 * u * t * p1 + t * t * p2;
  };
  const px = (value: number): string => `${value.toFixed(1)}px`;

  const texNode = (tex: string): Node => {
    const math = globalThis.LessonKatex;
    return math === undefined ? document.createTextNode(tex) : math.renderToNode(tex, false);
  };

  const setTex = (target: HTMLElement, tex: string): void => {
    target.replaceChildren(texNode(tex));
    if (target.getAttribute('role') === 'button') {
      target.setAttribute('aria-label', target.textContent.trim() || tex);
    }
  };

  const writeRich = (target: HTMLElement, value: string): void => {
    target.replaceChildren();
    if (value !== '') TeachPaper.write(target, value);
  };

  const inferRole = (tok: ExprToken): string => {
    if (tok.role !== undefined) return tok.role;
    return REL_RE.test(tok.tex.trim()) ? 'rel' : '';
  };

  const parseToken = (raw: unknown): ExprToken => {
    const item = record(raw);
    const roleRaw = text(item['role']);
    const toneRaw = text(item['tone']);
    const tok: ExprToken = { id: text(item['id']), tex: text(item['tex']) };
    if (ROLES.has(roleRaw)) tok.role = roleRaw as TokenRole;
    if (TONES.has(toneRaw)) tok.tone = toneRaw as TokenTone;
    return tok;
  };

  const parseTokens = (raw: unknown): ExprToken[] => util.list(raw).map(parseToken);

  const positiveNumber = (value: unknown, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;

  const arcPath = (start: Point, ctrl: Point, end: Point, stroke: string): SVGPathElement =>
    shape('path', {
      d: `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} Q ${ctrl.x.toFixed(1)} ${ctrl.y.toFixed(1)} ${end.x.toFixed(1)} ${end.y.toFixed(1)}`,
      fill: 'none',
      stroke,
      'stroke-width': '2.4',
      'stroke-dasharray': '5 4',
      opacity: '0.85',
    });

  const arrowMarker = (id: string, fill: string): SVGMarkerElement => {
    const marker = shape('marker', {
      id,
      viewBox: '0 0 10 10',
      refX: 8,
      refY: 5,
      markerWidth: 6,
      markerHeight: 6,
      orient: 'auto',
    });
    marker.append(shape('path', { d: 'M0,1 L9,5 L0,9 z', fill }));
    return marker;
  };

  const strokeForTone = (tone: string): string => {
    if (tone === 'amber') return 'var(--th-alert)';
    if (tone === 'teal') return 'var(--th-wood-a)';
    return 'var(--th-accent)';
  };

  const readTokenBoxes = (
    container: Element,
    stage: HTMLElement,
    selector: string,
  ): Map<string, SlotBox> => {
    const sr = stage.getBoundingClientRect();
    const scaleX = stage.offsetWidth ? sr.width / stage.offsetWidth : 1;
    const scaleY = stage.offsetHeight ? sr.height / stage.offsetHeight : 1;
    const map = new Map<string, SlotBox>();
    for (const el of container.querySelectorAll<HTMLElement>(selector)) {
      const id = el.dataset['id'] ?? '';
      if (id === '') continue;
      const r = el.getBoundingClientRect();
      map.set(id, {
        id,
        x: (r.left - sr.left + r.width / 2) / scaleX,
        y: (r.top - sr.top + r.height / 2) / scaleY,
        w: r.width / scaleX,
        h: r.height / scaleY,
        tex: el.dataset['tex'] ?? '',
        tone: el.dataset['tone'] ?? '',
        role: el.dataset['role'] ?? '',
      });
    }
    return map;
  };

  const makeFlyerNode = (dst: SlotBox): HTMLElement => {
    const node = element('div', 'lg-ec-tok lg-ec-fly');
    if (dst.role !== '') node.dataset['role'] = dst.role;
    if (dst.tone !== '') node.dataset['tone'] = dst.tone;
    setTex(node, dst.tex);
    node.style.left = px(dst.x);
    node.style.top = px(dst.y);
    node.style.opacity = '0';
    node.style.transform = 'translate(-50%, -50%) scale(0.84)';
    return node;
  };

  const positionCenter = (el: HTMLElement, pt: Point): void => {
    el.style.left = px(pt.x);
    el.style.top = px(pt.y);
  };

  const findRowToken = (stage: Element, id: string): HTMLElement | null => {
    if (id === '') return null;
    for (const el of stage.querySelectorAll<HTMLElement>('.lg-ec-row > .lg-ec-tok')) {
      if (el.dataset['id'] === id) return el;
    }
    return null;
  };

  const newTargetSlots = (
    nextTokens: readonly ExprToken[],
    fromMap: SlotMap,
    toMap: SlotMap,
  ): SlotBox[] =>
    nextTokens
      .map((t) => (fromMap.has(t.id) ? undefined : toMap.get(t.id)))
      .filter((p): p is SlotBox => p !== undefined);

  const revealArrivals = (
    nodes: readonly HTMLElement[],
    raw: number,
    windowSpec: { start: number; span: number; fromScale: number },
  ): void => {
    const au = easeOut(clamp01((raw - windowSpec.start) / windowSpec.span));
    const scale = lerp(windowSpec.fromScale, 1, au).toFixed(3);
    for (const node of nodes) {
      node.style.opacity = String(au);
      node.style.transform = `translate(-50%, -50%) scale(${scale})`;
    }
  };

  const applyGlides = (glides: readonly GlideItem[], u: number): void => {
    const fadeOut = clamp01(1 - clamp01((u - 0.45) / 0.45));
    const fadeIn = easeOut(clamp01((u - 0.42) / 0.5));
    for (const g of glides) {
      g.el.style.transform = `translate(${px(g.dx * u)},${px(g.dy * u)})`;
      if (g.morphNode !== null) {
        g.el.style.opacity = String(fadeOut);
        g.morphNode.style.left = px(g.src.x + g.dx * u);
        g.morphNode.style.top = px(g.src.y + g.dy * u);
        g.morphNode.style.opacity = String(fadeIn);
      }
    }
  };

  const resolveRelId = (flipRaw: unknown, tokens: readonly ExprToken[]): string => {
    if (typeof flipRaw === 'string') return flipRaw;
    const explicit = text(record(flipRaw)['id']);
    if (explicit !== '') return explicit;
    const found = tokens.find((t) => {
      const role = inferRole(t);
      return role === 'rel' || role === 'eq';
    });
    return found?.id ?? '';
  };

  const placeQuad = (
    node: HTMLElement,
    curve: { from: Point; ctrl: Point; to: Point },
    u: number,
  ): void => {
    node.style.left = px(quad(curve.from.x, curve.ctrl.x, curve.to.x, u));
    node.style.top = px(quad(curve.from.y, curve.ctrl.y, curve.to.y, u));
  };

  const buildRelFlip = (
    prep: AnimPrep,
    flipRaw: unknown,
    tokens: readonly ExprToken[],
    skip: Set<string>,
  ): RelFlipState | null => {
    if (!flipRaw) return null;
    const relId = resolveRelId(flipRaw, tokens);
    const relEl = findRowToken(prep.measured.stage, relId);
    const relSrc = prep.measured.map.get(relId);
    if (relEl === null || relSrc === undefined) return null;
    skip.add(relId);
    const relDst = prep.toMap.get(relId) ?? relSrc;
    const spec = record(flipRaw);
    const badge = element('div', 'lg-ec-fly-badge');
    writeRich(badge, text(spec['badge']) || '除负数变号');
    badge.style.left = px(relSrc.x);
    badge.style.top = px(relSrc.y - 30);
    badge.style.opacity = '0';
    prep.fx.append(badge);
    return {
      el: relEl,
      badge,
      src: relSrc,
      dst: relDst,
      toTex: text(spec['toTex']) || relDst.tex,
      toTone: relDst.tone || 'amber',
      swapped: false,
    };
  };

  class ExprCanvas extends LessonComponents.Base implements LessonComponentInstance {
    private readonly uid = `ec${++uidSeq}`;
    private readonly root = element('div', 'lg-ec');
    private readonly practiceMode: boolean;
    private readonly dispatch: TeachCall;
    private state: ExprCanvasState;
    private view: LessonSize | null = null;
    private raf = 0;
    private settleTimer = 0;
    private animResolve: (() => void) | null = null;

    constructor(host: HTMLElement, input: unknown, env: LessonComponentEnvironment) {
      super();
      const given = record(input);
      this.practiceMode = env['mode'] === 'practice' || given['mode'] === 'practice';
      this.state = {
        title: text(given['title']),
        badge: text(given['badge']),
        tokens: parseTokens(given['tokens']),
        history: util.list(given['history']).map(text),
        caption: text(given['caption']),
        highlighted: [],
        spotlight: null,
      };
      this.dispatch = this.buildCommands();
      this.root.addEventListener('click', (ev) => this.onClick(ev));
      this.root.addEventListener('keydown', (ev) => this.onKeyDown(ev));
      host.append(this.root);
      this.render();
    }

    call(name: string, value?: unknown, context?: unknown, extra?: unknown): unknown {
      return this.dispatch(name, value, context, extra);
    }

    override stop(): void {
      this.cancelAnim();
      this.render();
    }

    override fit(view: LessonSize | null): null {
      this.view = TeachPaper.view(view);
      this.applyFit();
      return null;
    }

    override getState(): ExprCanvasState {
      return util.clone(this.state);
    }

    override setState(raw: unknown): void {
      this.cancelAnim();
      const s = record(raw);
      if (Object.keys(s).length > 0) {
        this.state = {
          title: text(s['title']),
          badge: text(s['badge']),
          tokens: parseTokens(s['tokens']),
          history: util.list(s['history']).map(text),
          caption: text(s['caption']),
          highlighted: util.list(s['highlighted']).map(text),
          spotlight: Array.isArray(s['spotlight']) ? s['spotlight'].map(text) : null,
        };
      }
      this.render();
    }

    private buildCommands(): TeachCall {
      return TeachPaper.commands('expr-canvas', {
        'transform.load': (v) => this.loadTransform(v),
        'transform.set': (v) => this.loadTransform(v),
        'transform.split': (v, hurry) => this.animateSplit(record(v), hurry),
        'transform.pack': (v, hurry) => this.animatePack(record(v), hurry),
        'transform.move': (v, hurry) => this.animateMove(record(v), hurry),
        'transform.merge': (v, hurry) => this.animateMerge(record(v), hurry),
        'transform.cancel': (v, hurry) => this.animateCancel(record(v), hurry),
        'transform.distribute': (v, hurry) => this.animateDistribute(record(v), hurry),
        'transform.divide': (v, hurry) => this.animateDivide(record(v), hurry),
        'point.highlight': (v) => this.setHighlight(v),
        'point.spotlight': (v) => this.setSpotlight(v),
        'point.clear': () => this.clearPoint(),
        'positions.rect': (v) => this.rectOf(v),
      });
    }

    private cue(kind: LessonSoundCueKind, hurry: boolean): void {
      if (!hurry && !this.practiceMode) Sound.cue(kind);
    }

    private onClick(ev: MouseEvent): void {
      if (!(ev.target instanceof Element)) return;
      const tok = ev.target.closest<HTMLElement>('.lg-ec-tok');
      if (tok === null || !this.root.contains(tok) || tok.classList.contains('lg-ec-ghost')) return;
      const id = tok.dataset['id'] ?? '';
      if (id === '') return;
      this.cue('pop', false);
      this.emit({ name: 'expr.tap', id });
    }

    private onKeyDown(ev: KeyboardEvent): void {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      if (!(ev.target instanceof Element)) return;
      const tok = ev.target.closest<HTMLElement>('.lg-ec-tok');
      if (tok === null || !this.root.contains(tok)) return;
      ev.preventDefault();
      tok.click();
    }

    private cancelAnim(): void {
      if (this.raf !== 0) cancelAnimationFrame(this.raf);
      this.raf = 0;
      if (this.settleTimer !== 0) window.clearTimeout(this.settleTimer);
      this.settleTimer = 0;
      this.root.querySelector('.lg-ec-stage')?.classList.remove('lg-ec-animating');
      const resolve = this.animResolve;
      this.animResolve = null;
      resolve?.();
    }

    private applyFit(): void {
      this.root.style.setProperty('--lg-ec-k', '1');
      if (this.view !== null && this.root.offsetHeight > this.view.height) {
        this.root.style.setProperty(
          '--lg-ec-k',
          Math.max(MIN_K, this.view.height / this.root.offsetHeight).toFixed(3),
        );
      }
    }

    private loadTransform(raw: unknown): void {
      this.cancelAnim();
      const v = record(raw);
      if (v['title'] !== undefined) this.state.title = text(v['title']);
      if (v['badge'] !== undefined) this.state.badge = text(v['badge']);
      if (v['tokens'] !== undefined) this.state.tokens = parseTokens(v['tokens']);
      if (v['history'] !== undefined) this.state.history = util.list(v['history']).map(text);
      if (v['caption'] !== undefined) this.state.caption = text(v['caption']);
      this.state.highlighted =
        v['highlighted'] !== undefined ? util.list(v['highlighted']).map(text) : [];
      this.state.spotlight =
        v['spotlight'] !== undefined ? util.list(v['spotlight']).map(text) : null;
      this.render();
    }

    private setHighlight(v: unknown): void {
      this.cancelAnim();
      this.state.highlighted = util.list(v).map(text);
      this.render();
    }

    private setSpotlight(v: unknown): void {
      this.cancelAnim();
      const list = util.list(v).map(text);
      this.state.spotlight = list.length > 0 ? list : null;
      this.render();
    }

    private clearPoint(): void {
      this.cancelAnim();
      this.state.highlighted = [];
      this.state.spotlight = null;
      this.render();
    }

    private rectOf(v: unknown): TeachRect | null {
      const id = text(v);
      if (id === '') return TeachPaper.rect(this.root);
      const found = [...this.root.querySelectorAll<HTMLElement>('[data-id]')].find(
        (el) => el.dataset['id'] === id,
      );
      return TeachPaper.rect(found);
    }

    private render(): void {
      const s = this.state;
      const children: HTMLElement[] = [];
      if (s.title !== '' || s.badge !== '') children.push(this.buildHeader());
      const history = element('div', 'lg-ec-history');
      s.history.forEach((h, i) => history.append(this.buildHistoryChip(h, i + 1, false)));
      children.push(history);

      const stage = element('div', 'lg-ec-stage');
      const row = element('div', 'lg-ec-row');
      this.fillRow(row, s.tokens);
      const fx = element('div', 'lg-ec-fx');
      fx.append(shape('svg', { class: 'lg-ec-svg', 'aria-hidden': 'true' }));
      stage.append(row, fx);
      children.push(stage);

      if (s.caption !== '') {
        const cap = element('div', 'lg-ec-caption');
        writeRich(cap, s.caption);
        children.push(cap);
      }
      this.root.replaceChildren(...children);
      this.applyFit();
    }

    private buildHeader(): HTMLElement {
      const head = element('div', 'lg-ec-head');
      const title = element('div', 'lg-ec-title');
      if (this.state.title !== '') {
        const dot = element('i', 'lg-ec-dot');
        dot.setAttribute('aria-hidden', 'true');
        title.append(dot);
        TeachPaper.write(title, this.state.title);
      }
      head.append(title);
      if (this.state.badge !== '') {
        const badge = element('div', 'lg-ec-badge');
        writeRich(badge, this.state.badge);
        head.append(badge);
      }
      return head;
    }

    private buildHistoryChip(tex: string, step: number, fresh: boolean): HTMLElement {
      const chip = element('div', fresh ? 'lg-ec-hchip lg-ec-hchip-new' : 'lg-ec-hchip');
      chip.append(element('i', 'lg-ec-hstep', `#${step}`), texNode(tex));
      return chip;
    }

    private fillRow(row: HTMLElement, tokens: readonly ExprToken[]): void {
      const spot = this.state.spotlight;
      row.classList.toggle('lg-ec-spot', spot !== null && spot.length > 0);
      row.replaceChildren(...tokens.map((tok) => this.buildTokenEl(tok)));
    }

    private buildTokenEl(tok: ExprToken): HTMLElement {
      const el = element('div', 'lg-ec-tok');
      if (this.state.highlighted.includes(tok.id)) el.classList.add('lg-ec-lit');
      if (this.state.spotlight?.includes(tok.id) === true) el.classList.add('lg-ec-spot-on');
      el.tabIndex = 0;
      el.setAttribute('role', 'button');
      el.dataset['id'] = tok.id;
      el.dataset['tex'] = tok.tex;
      const role = inferRole(tok);
      if (role !== '') el.dataset['role'] = role;
      if (tok.tone !== undefined) el.dataset['tone'] = tok.tone;
      setTex(el, tok.tex);
      return el;
    }

    private pushHistoryLive(historyTex: string): void {
      if (historyTex === '') return;
      this.state.history.push(historyTex);
      const box = this.root.querySelector('.lg-ec-history');
      box?.append(this.buildHistoryChip(historyTex, this.state.history.length, true));
    }

    private updateCaptionLive(caption: unknown): void {
      if (caption === undefined) return;
      const said = text(caption);
      this.state.caption = said;
      const existing = this.root.querySelector<HTMLElement>('.lg-ec-caption');
      if (existing !== null) {
        writeRich(existing, said);
      } else if (said !== '') {
        const cap = element('div', 'lg-ec-caption');
        writeRich(cap, said);
        this.root.append(cap);
      }
    }

    private commitTokensInPlace(nextTokens: readonly ExprToken[], caption: unknown): void {
      this.state.tokens = util.clone([...nextTokens]);
      if (caption !== undefined) this.updateCaptionLive(caption);
      const stage = this.root.querySelector<HTMLElement>('.lg-ec-stage');
      if (stage === null) {
        this.render();
        return;
      }
      const row = stage.querySelector<HTMLElement>('.lg-ec-row');
      const fx = stage.querySelector<HTMLElement>('.lg-ec-fx');
      if (row !== null) this.fillRow(row, this.state.tokens);
      if (fx !== null)
        fx.replaceChildren(shape('svg', { class: 'lg-ec-svg', 'aria-hidden': 'true' }));
      stage.classList.remove('lg-ec-animating');
      this.applyFit();
    }

    private measureStage(): StageSnapshot | null {
      const stage = this.root.querySelector<HTMLElement>('.lg-ec-stage');
      if (stage === null) return null;
      return {
        stage,
        w: stage.offsetWidth,
        h: stage.offsetHeight,
        map: readTokenBoxes(stage, stage, '.lg-ec-row > .lg-ec-tok'),
      };
    }

    // Mirrors .lg-ec-stage flex centering and computed padding for 0px target coordinate accuracy.
    private measureTarget(stage: HTMLElement, nextTokens: readonly ExprToken[]): SlotMap {
      const cs = getComputedStyle(stage);
      const wrap = element('div');
      wrap.style.cssText =
        'position:absolute;inset:0;box-sizing:border-box;display:flex;align-items:center;' +
        'justify-content:center;visibility:hidden;pointer-events:none;z-index:-1;' +
        `padding:${cs.paddingTop} ${cs.paddingRight} ${cs.paddingBottom} ${cs.paddingLeft};`;
      const probe = element('div', 'lg-ec-row');
      this.fillRow(probe, nextTokens);
      wrap.append(probe);
      stage.append(wrap);
      const map = readTokenBoxes(probe, stage, '.lg-ec-tok');
      wrap.remove();
      return map;
    }

    private collectGlides(prep: AnimPrep, skip: ReadonlySet<string>): GlideItem[] {
      const glides: GlideItem[] = [];
      for (const el of prep.measured.stage.querySelectorAll<HTMLElement>(
        '.lg-ec-row > .lg-ec-tok',
      )) {
        const id = el.dataset['id'] ?? '';
        const src = prep.measured.map.get(id);
        const dst = prep.toMap.get(id);
        if (skip.has(id) || src === undefined || dst === undefined) continue;
        const changed = src.tex !== dst.tex || src.tone !== dst.tone || src.role !== dst.role;
        let morphNode: HTMLElement | null = null;
        if (changed) {
          morphNode = makeFlyerNode(dst);
          positionCenter(morphNode, src);
          morphNode.style.transform = 'translate(-50%, -50%)';
          prep.fx.append(morphNode);
        }
        glides.push({ el, src, dx: dst.x - src.x, dy: dst.y - src.y, morphNode });
      }
      return glides;
    }

    private applyImmediate(
      v: Readonly<Record<string, unknown>>,
      nextTokens: ExprToken[] | null,
    ): void {
      const hist = text(v['historyTex']);
      if (hist !== '') this.state.history.push(hist);
      if (nextTokens !== null) this.state.tokens = nextTokens;
      if (v['caption'] !== undefined) this.state.caption = text(v['caption']);
      this.render();
    }

    private beginAnim(v: Readonly<Record<string, unknown>>, hurry: boolean): AnimPrep | null {
      this.cancelAnim();
      const nextTokens = v['nextTokens'] !== undefined ? parseTokens(v['nextTokens']) : null;
      const measured = this.measureStage();
      if (hurry || measured === null || nextTokens === null) {
        this.applyImmediate(v, nextTokens);
        return null;
      }
      const toMap = this.measureTarget(measured.stage, nextTokens);
      measured.stage.classList.add('lg-ec-animating');
      const fx = measured.stage.querySelector<HTMLElement>('.lg-ec-fx');
      const svg = fx?.querySelector<SVGSVGElement>('.lg-ec-svg') ?? null;
      if (fx === null || svg === null) {
        this.commitTokensInPlace(nextTokens, v['caption']);
        return null;
      }
      return { measured, nextTokens, toMap, fx, svg };
    }

    private finishFallback(prep: AnimPrep, v: Readonly<Record<string, unknown>>): Promise<void> {
      this.pushHistoryLive(text(v['historyTex']));
      this.commitTokensInPlace(prep.nextTokens, v['caption']);
      return Promise.resolve();
    }

    private startTransition(
      v: Readonly<Record<string, unknown>>,
      cueKind: LessonSoundCueKind,
    ): void {
      this.pushHistoryLive(text(v['historyTex']));
      this.updateCaptionLive(v['caption']);
      this.cue(cueKind, false);
    }

    private runFrames(
      timing: { dur: number; pause: number },
      onFrame: (raw: number, elapsed: number) => void,
      onCommit: () => void,
    ): Promise<void> {
      const start = performance.now();
      return new Promise((resolve) => {
        this.animResolve = resolve;
        const step = (now: number): void => {
          if (this.animResolve !== resolve) return;
          const elapsed = now - start;
          const raw = clamp01(elapsed / timing.dur);
          onFrame(raw, elapsed);
          if (raw < 1) {
            this.raf = requestAnimationFrame(step);
            return;
          }
          this.raf = 0;
          onCommit();
          this.settleTimer = window.setTimeout(() => {
            this.settleTimer = 0;
            if (this.animResolve !== resolve) return;
            this.animResolve = null;
            resolve();
          }, timing.pause);
        };
        this.raf = requestAnimationFrame(step);
      });
    }

    private appendArrivals(prep: AnimPrep, exclude?: ReadonlySet<string>): HTMLElement[] {
      const nodes: HTMLElement[] = [];
      for (const dst of newTargetSlots(prep.nextTokens, prep.measured.map, prep.toMap)) {
        if (exclude?.has(dst.id) === true) continue;
        const node = makeFlyerNode(dst);
        prep.fx.append(node);
        nodes.push(node);
      }
      return nodes;
    }

    private collectRemoved(prep: AnimPrep, skip: Set<string>): HTMLElement[] {
      const removed: HTMLElement[] = [];
      for (const el of prep.measured.stage.querySelectorAll<HTMLElement>(
        '.lg-ec-row > .lg-ec-tok',
      )) {
        const id = el.dataset['id'] ?? '';
        if (skip.has(id) || prep.toMap.has(id)) continue;
        skip.add(id);
        removed.push(el);
      }
      return removed;
    }

    // Expands one token along curved arcs into multiple pieces (e.g. 100a -> 99a + a).
    private animateSplit(v: Readonly<Record<string, unknown>>, hurry: boolean): Promise<void> {
      const prep = this.beginAnim(v, hurry);
      if (prep === null) return Promise.resolve();
      const srcId = text(v['id']);
      const src = prep.measured.map.get(srcId);
      if (src === undefined) return this.finishFallback(prep, v);

      findRowToken(prep.measured.stage, srcId)?.classList.add('lg-ec-ghost');
      const halo = element('div', 'lg-ec-halo');
      positionCenter(halo, src);
      prep.fx.append(halo);

      const flyers = this.buildSplitFlyers(prep, srcId, src, util.list(v['toIds']).map(text));
      const glides = this.collectGlides(prep, new Set([srcId]));
      this.startTransition(v, 'split');
      const dur = positiveNumber(v['duration'], 1350);
      return this.runFrames(
        { dur, pause: 260 },
        (raw, elapsed) => {
          const u = easeInOut(raw);
          const hu = easeOut(clamp01(elapsed / Math.min(dur, 650)));
          halo.style.opacity = String(Math.max(0, 1 - hu));
          halo.style.transform = `translate(-50%, -50%) scale(${lerp(0.6, 2.5, hu).toFixed(2)})`;
          prep.svg.style.opacity = String(1 - clamp01((raw - 0.72) / 0.24));
          for (const fl of flyers) {
            fl.node.style.left = px(quad(src.x, fl.cx, fl.dst.x, u));
            fl.node.style.top = px(quad(src.y, fl.cy, fl.dst.y, u));
            fl.node.style.opacity = String(Math.min(1, u * 2.2));
            fl.node.style.transform = `translate(-50%, -50%) scale(${lerp(0.62, 1, easeOut(u)).toFixed(3)})`;
          }
          applyGlides(glides, u);
        },
        () => this.commitTokensInPlace(prep.nextTokens, v['caption']),
      );
    }

    private buildSplitFlyers(
      prep: AnimPrep,
      srcId: string,
      src: SlotBox,
      explicit: readonly string[],
    ): ArcFlyer[] {
      const targetIds =
        explicit.length > 0
          ? explicit
          : prep.nextTokens
              .map((t) => t.id)
              .filter((id) => !prep.measured.map.has(id) || id === srcId);
      const flyers: ArcFlyer[] = [];
      targetIds.forEach((tid, idx) => {
        const dst = prep.toMap.get(tid);
        if (dst === undefined) return;
        const ctrl = {
          x: (src.x + dst.x) / 2,
          y: Math.max(14, Math.min(src.y, dst.y) - 28 - (idx % 2) * 18),
        };
        prep.svg.append(arcPath(src, ctrl, dst, 'var(--th-accent)'));
        const node = makeFlyerNode(dst);
        prep.fx.append(node);
        flyers.push({ node, dst, cx: ctrl.x, cy: ctrl.y });
      });
      return flyers;
    }

    // Pulls common-factor tokens together and blossoms the factored token in place.
    private animatePack(v: Readonly<Record<string, unknown>>, hurry: boolean): Promise<void> {
      const prep = this.beginAnim(v, hurry);
      if (prep === null) return Promise.resolve();
      const ids = util.list(v['ids']).map(text);
      const pts = ids
        .map((id) => prep.measured.map.get(id))
        .filter((p): p is SlotBox => p !== undefined);
      if (pts.length === 0) return this.finishFallback(prep, v);

      const targetPt = this.packTarget(prep, text(v['toId']), pts);
      const skip = new Set<string>();
      const flyers = this.buildPackFlyers(prep, {
        ids,
        targetPt,
        tone: text(v['tone']) || 'teal',
        skip,
      });
      const fadeOuts = this.collectRemoved(prep, skip);
      const halo = element('div', 'lg-ec-halo');
      positionCenter(halo, targetPt);
      halo.style.opacity = '0';
      prep.fx.append(halo);
      const arrivals = this.appendArrivals(prep);
      const glides = this.collectGlides(prep, skip);
      this.startTransition(v, 'move');

      let mergedCue = false;
      return this.runFrames(
        { dur: positiveNumber(v['duration'], 1450), pause: 260 },
        (raw) => {
          this.stepPackFlyers(flyers, targetPt, raw);
          for (const el of fadeOuts) el.style.opacity = String(1 - clamp01(raw / 0.45));
          prep.svg.style.opacity = String(1 - clamp01((raw - 0.56) / 0.28));
          applyGlides(glides, easeInOut(raw));
          if (raw > 0.52) {
            if (!mergedCue) {
              mergedCue = true;
              this.cue('merge', false);
            }
            const hu = easeOut(clamp01((raw - 0.52) / 0.42));
            halo.style.opacity = String(Math.sin(hu * Math.PI));
            halo.style.transform = `translate(-50%, -50%) scale(${lerp(0.5, 2.3, hu).toFixed(2)})`;
            revealArrivals(arrivals, raw, { start: 0.54, span: 0.4, fromScale: 0.76 });
          }
        },
        () => this.commitTokensInPlace(prep.nextTokens, v['caption']),
      );
    }

    private stepPackFlyers(flyers: readonly ArcFlyer[], targetPt: Point, raw: number): void {
      const flyU = easeInOut(clamp01(raw / 0.68));
      const scale = lerp(1, 0.72, flyU).toFixed(3);
      const op = String(1 - clamp01((raw - 0.48) / 0.24));
      for (const fl of flyers) {
        fl.node.style.left = px(quad(fl.dst.x, fl.cx, targetPt.x, flyU));
        fl.node.style.top = px(quad(fl.dst.y, fl.cy, targetPt.y, flyU));
        fl.node.style.transform = `translate(-50%, -50%) scale(${scale})`;
        fl.node.style.opacity = op;
      }
    }

    private packTarget(prep: AnimPrep, toId: string, pts: readonly SlotBox[]): Point {
      const explicit = prep.toMap.get(toId);
      if (explicit !== undefined) return explicit;
      const firstNew = newTargetSlots(prep.nextTokens, prep.measured.map, prep.toMap).at(0);
      if (firstNew !== undefined) return firstNew;
      return {
        x: pts.reduce((a, b) => a + b.x, 0) / pts.length,
        y: pts.reduce((a, b) => a + b.y, 0) / pts.length,
      };
    }

    private buildPackFlyers(
      prep: AnimPrep,
      opts: { ids: readonly string[]; targetPt: Point; tone: string; skip: Set<string> },
    ): ArcFlyer[] {
      const flyers: ArcFlyer[] = [];
      opts.ids.forEach((id, idx) => {
        const orig = prep.measured.map.get(id);
        if (orig === undefined) return;
        opts.skip.add(id);
        findRowToken(prep.measured.stage, id)?.classList.add('lg-ec-ghost');
        const ctrl = {
          x: (orig.x + opts.targetPt.x) / 2,
          y: Math.max(14, Math.min(orig.y, opts.targetPt.y) - 36 - idx * 10),
        };
        prep.svg.append(arcPath(orig, ctrl, opts.targetPt, 'var(--th-wood-a)'));
        const node = element('div', 'lg-ec-tok lg-ec-fly');
        node.dataset['tone'] = opts.tone;
        setTex(node, orig.tex);
        prep.fx.append(node);
        flyers.push({ node, dst: orig, cx: ctrl.x, cy: ctrl.y });
      });
      return flyers;
    }

    // Parabolic arc flight + 3D sign flip across the relation token.
    private animateMove(v: Readonly<Record<string, unknown>>, hurry: boolean): Promise<void> {
      const prep = this.beginAnim(v, hurry);
      if (prep === null) return Promise.resolve();
      const skip = new Set<string>();
      const flyers = this.buildMoveFlyers(prep, util.list(v['fly']), skip);
      const glides = this.collectGlides(prep, skip);
      this.startTransition(v, 'move');

      return this.runFrames(
        { dur: positiveNumber(v['duration'], 1650), pause: 240 },
        (raw) => {
          const u = easeInOut(clamp01(raw / 0.86));
          prep.svg.style.opacity = String(1 - clamp01((raw - 0.74) / 0.24));
          for (const fl of flyers) this.stepMoveFlyer(fl, raw, u);
          applyGlides(glides, u);
        },
        () => this.commitTokensInPlace(prep.nextTokens, v['caption']),
      );
    }

    private buildMoveFlyers(
      prep: AnimPrep,
      flySpecs: readonly unknown[],
      skip: Set<string>,
    ): MoveFlyer[] {
      const markers = {
        amber: `${this.uid}-arr-a`,
        blue: `${this.uid}-arr-b`,
        teal: `${this.uid}-arr-t`,
      };
      const defs = shape('defs');
      defs.append(
        arrowMarker(markers.amber, 'var(--th-alert)'),
        arrowMarker(markers.blue, 'var(--th-accent)'),
        arrowMarker(markers.teal, 'var(--th-wood-a)'),
      );
      prep.svg.append(defs);

      const flyers: MoveFlyer[] = [];
      flySpecs.forEach((rawSpec, idx) => {
        const fl = this.createMoveFlyer(prep, record(rawSpec), { idx, markers, skip });
        if (fl !== null) flyers.push(fl);
      });
      return flyers;
    }

    private createMoveFlyer(
      prep: AnimPrep,
      f: Readonly<Record<string, unknown>>,
      opts: {
        idx: number;
        markers: { amber: string; blue: string; teal: string };
        skip: Set<string>;
      },
    ): MoveFlyer | null {
      const id = text(f['id']);
      opts.skip.add(id);
      const orig = prep.measured.map.get(id);
      const dest = prep.toMap.get(text(f['toId']) || id);
      if (orig === undefined || dest === undefined) return null;
      findRowToken(prep.measured.stage, id)?.classList.add('lg-ec-ghost');
      const tone = text(f['tone']);
      const up = f['arc'] !== undefined ? f['arc'] === 'up' : opts.idx % 2 === 0;
      const ctrl = this.appendMoveArc(prep, orig, dest, { up, tone, markers: opts.markers });

      const node = this.spawnFlyToken(prep.fx, dest, tone, orig.tex);
      const badgeText = text(f['badge']);
      return {
        node,
        badgeEl: badgeText !== '' ? this.makeFlyBadge(prep.fx, badgeText) : null,
        orig,
        dest,
        cx: ctrl.x,
        cy: ctrl.y,
        flip: f['flip'] !== false,
        toTex: f['toTex'] !== undefined ? text(f['toTex']) : dest.tex,
        flipped: false,
      };
    }

    private spawnFlyToken(fx: HTMLElement, dest: SlotBox, tone: string, tex: string): HTMLElement {
      const node = element('div', 'lg-ec-tok lg-ec-fly');
      if (dest.role !== '') node.dataset['role'] = dest.role;
      node.dataset['tone'] = dest.tone || tone || 'amber';
      setTex(node, tex);
      fx.append(node);
      return node;
    }

    private appendMoveArc(
      prep: AnimPrep,
      orig: SlotBox,
      dest: SlotBox,
      opts: { up: boolean; tone: string; markers: { amber: string; blue: string; teal: string } },
    ): Point {
      const ctrl = {
        x: (orig.x + dest.x) / 2,
        y: opts.up
          ? Math.max(16, Math.min(orig.y, dest.y) - 62)
          : Math.min(prep.measured.h - 16, Math.max(orig.y, dest.y) + 62),
      };
      const path = arcPath(orig, ctrl, dest, strokeForTone(opts.tone));
      const markerId =
        opts.tone === 'amber'
          ? opts.markers.amber
          : opts.tone === 'teal'
            ? opts.markers.teal
            : opts.markers.blue;
      path.setAttribute('marker-end', `url(#${markerId})`);
      prep.svg.append(path);
      return ctrl;
    }

    private makeFlyBadge(fx: HTMLElement, badgeText: string): HTMLElement {
      const el = element('div', 'lg-ec-fly-badge');
      writeRich(el, badgeText);
      el.style.opacity = '0';
      fx.append(el);
      return el;
    }

    private stepMoveFlyer(fl: MoveFlyer, raw: number, u: number): void {
      const x = quad(fl.orig.x, fl.cx, fl.dest.x, u);
      const y = quad(fl.orig.y, fl.cy, fl.dest.y, u);
      const sx = fl.flip ? Math.max(0.1, Math.abs(Math.cos(u * Math.PI))) : 1;
      const sc = 1 + 0.1 * Math.sin(u * Math.PI);
      if (u >= 0.5 && !fl.flipped) {
        fl.flipped = true;
        setTex(fl.node, fl.toTex);
      }
      fl.node.style.left = px(x);
      fl.node.style.top = px(y);
      fl.node.style.transform = `translate(-50%, -50%) scale(${(sx * sc).toFixed(3)},${sc.toFixed(3)})`;
      if (fl.badgeEl !== null) {
        const bIn = easeOut(clamp01((raw - 0.4) / 0.14));
        const bOut = 1 - clamp01((raw - 0.76) / 0.22);
        fl.badgeEl.style.left = px(x);
        fl.badgeEl.style.top = px(y - 30 - (1 - bOut) * 8);
        fl.badgeEl.style.opacity = String(Math.min(bIn, bOut));
      }
    }

    // Magnetic draw-together of like terms + smooth emergence of merged tokens.
    private animateMerge(v: Readonly<Record<string, unknown>>, hurry: boolean): Promise<void> {
      const prep = this.beginAnim(v, hurry);
      if (prep === null) return Promise.resolve();
      const skip = new Set<string>();
      const movers = this.buildMergeMovers(prep, util.list(v['groups']), skip);
      const arrivals = this.appendArrivals(prep);
      const glides = this.collectGlides(prep, skip);
      this.startTransition(v, 'merge');

      return this.runFrames(
        { dur: positiveNumber(v['duration'], 1400), pause: 240 },
        (raw) => {
          const pullU = easeInOut(clamp01(raw / 0.68));
          const op = String(1 - clamp01((raw - 0.42) / 0.26));
          for (const m of movers) {
            m.el.style.transform = `translate(${px(m.dx * pullU)},${px(m.dy * pullU)}) scale(${lerp(1, 0.72, pullU).toFixed(3)})`;
            m.el.style.opacity = op;
          }
          applyGlides(glides, easeInOut(raw));
          revealArrivals(arrivals, raw, { start: 0.48, span: 0.46, fromScale: 0.72 });
        },
        () => this.commitTokensInPlace(prep.nextTokens, v['caption']),
      );
    }

    private buildMergeMovers(
      prep: AnimPrep,
      groups: readonly unknown[],
      skip: Set<string>,
    ): PullMover[] {
      const newTargets = newTargetSlots(prep.nextTokens, prep.measured.map, prep.toMap);
      const movers: PullMover[] = [];
      groups.forEach((rawGroup, gIdx) => {
        const g = record(rawGroup);
        const ids = util.list(g['ids']).map(text);
        const pts = ids
          .map((id) => prep.measured.map.get(id))
          .filter((p): p is SlotBox => p !== undefined);
        if (pts.length === 0) return;
        const dst = prep.toMap.get(text(g['toId'])) ?? newTargets.at(gIdx);
        const center = {
          x: dst?.x ?? pts.reduce((a, b) => a + b.x, 0) / pts.length,
          y: dst?.y ?? pts.reduce((a, b) => a + b.y, 0) / pts.length,
        };
        this.pushMovers(prep, ids, center, { tone: text(g['tone']) || 'blue', skip, out: movers });
      });
      return movers;
    }

    private pushMovers(
      prep: AnimPrep,
      ids: readonly string[],
      center: Point,
      opts: { tone: string; skip: Set<string>; out: PullMover[] },
    ): void {
      for (const id of ids) {
        opts.skip.add(id);
        const el = findRowToken(prep.measured.stage, id);
        const pt = prep.measured.map.get(id);
        if (el !== null && pt !== undefined) {
          el.dataset['tone'] = opts.tone;
          opts.out.push({ el, dx: center.x - pt.x, dy: center.y - pt.y });
        }
      }
    }

    // Opposite terms collide with burst ring + floating zero pop + seamless closing glide.
    private animateCancel(v: Readonly<Record<string, unknown>>, hurry: boolean): Promise<void> {
      const prep = this.beginAnim(v, hurry);
      if (prep === null) return Promise.resolve();
      const skip = new Set<string>();
      const movers: PullMover[] = [];
      const bursts = this.buildCancelPairs(prep, util.list(v['pairs']), text(v['badge']) || '0', {
        skip,
        movers,
      });
      const glides = this.collectGlides(prep, skip);
      this.startTransition(v, 'cancel');

      return this.runFrames(
        { dur: positiveNumber(v['duration'], 1500), pause: 240 },
        (raw) => {
          const hitU = easeInOut(clamp01(raw / 0.56));
          for (const m of movers) {
            m.el.style.transform = `translate(${px(m.dx * hitU)},${px(m.dy * hitU)}) scale(${lerp(1, 0.52, hitU).toFixed(3)})`;
            m.el.style.opacity = String(1 - clamp01((raw - 0.4) / 0.2));
          }
          applyGlides(glides, easeInOut(clamp01((raw - 0.28) / 0.72)));
          if (raw > 0.4) this.stepCancelBursts(bursts, raw);
        },
        () => this.commitTokensInPlace(prep.nextTokens, v['caption']),
      );
    }

    private buildCancelPairs(
      prep: AnimPrep,
      pairs: readonly unknown[],
      badge: string,
      out: { skip: Set<string>; movers: PullMover[] },
    ): Array<{ ring: HTMLElement; pop: HTMLElement; my: number }> {
      const bursts: Array<{ ring: HTMLElement; pop: HTMLElement; my: number }> = [];
      for (const rawPair of pairs) {
        const [idA = '', idB = ''] = util.list(rawPair).map(text);
        const a = prep.measured.map.get(idA);
        const b = prep.measured.map.get(idB);
        if (a === undefined || b === undefined) continue;
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        this.pushMovers(prep, [idA, idB], mid, { tone: 'wrong', skip: out.skip, out: out.movers });
        const ring = element('div', 'lg-ec-burst');
        positionCenter(ring, mid);
        ring.style.opacity = '0';
        const pop = element('div', 'lg-ec-zero-pop');
        writeRich(pop, badge);
        positionCenter(pop, mid);
        pop.style.opacity = '0';
        prep.fx.append(ring, pop);
        bursts.push({ ring, pop, my: mid.y });
      }
      return bursts;
    }

    private stepCancelBursts(
      bursts: ReadonlyArray<{ ring: HTMLElement; pop: HTMLElement; my: number }>,
      raw: number,
    ): void {
      const bu = easeOut(clamp01((raw - 0.4) / 0.56));
      for (const b of bursts) {
        b.ring.style.opacity = String(Math.max(0, 1 - bu));
        b.ring.style.transform = `translate(-50%, -50%) scale(${lerp(0.45, 3, bu).toFixed(2)})`;
        b.pop.style.opacity = String(Math.sin(bu * Math.PI));
        b.pop.style.top = px(b.my - 30 * bu);
      }
    }

    // Factor clones fly along arcs into each target term while targets morph into expanded products.
    private animateDistribute(v: Readonly<Record<string, unknown>>, hurry: boolean): Promise<void> {
      const prep = this.beginAnim(v, hurry);
      if (prep === null) return Promise.resolve();
      const src = prep.measured.map.get(text(v['factorId']));
      if (src === undefined) return this.finishFallback(prep, v);

      const targetIds = util.list(v['targets']).map(text);
      const flyers = this.buildDistributeFlyers(prep, src, targetIds);
      const skip = new Set<string>();
      const usedNew = new Set<string>();
      const morphPairs = this.buildDistributeMorphs(prep, targetIds, skip, usedNew);
      const fadeOuts = this.collectRemoved(prep, skip);
      const arrivals = this.appendArrivals(prep, usedNew);
      const glides = this.collectGlides(prep, skip);
      const duration = positiveNumber(v['duration'], 1550);
      this.startTransition(v, 'move');

      return this.runFrames(
        { dur: duration, pause: 240 },
        (raw) => {
          const flyU = easeInOut(clamp01(raw / 0.56));
          const glideU = easeInOut(clamp01((raw - 0.34) / 0.64));
          for (const fl of flyers) {
            placeQuad(fl.node, { from: src, ctrl: { x: fl.cx, y: fl.cy }, to: fl.dst }, flyU);
            fl.node.style.transform = `translate(-50%, -50%) scale(${lerp(0.92, 0.72, flyU).toFixed(2)})`;
            fl.node.style.opacity = String(
              Math.min(1, raw * 6) * (1 - clamp01((raw - 0.46) / 0.16)),
            );
          }
          prep.svg.style.opacity = String(1 - clamp01((raw - 0.48) / 0.22));
          const oldFade = 1 - clamp01((raw - 0.36) / 0.24);
          for (const el of fadeOuts) {
            el.style.opacity = String(oldFade);
            el.style.transform = `scale(${lerp(1, 0.72, 1 - oldFade).toFixed(3)})`;
          }
          this.stepMorphPairs(morphPairs, raw, glideU);
          applyGlides(glides, glideU);
          revealArrivals(arrivals, raw, { start: 0.52, span: 0.44, fromScale: 0.8 });
        },
        () => this.commitTokensInPlace(prep.nextTokens, v['caption']),
      );
    }

    private buildDistributeFlyers(
      prep: AnimPrep,
      src: SlotBox,
      targetIds: readonly string[],
    ): ArcFlyer[] {
      const flyers: ArcFlyer[] = [];
      targetIds.forEach((tid, i) => {
        const dst = prep.measured.map.get(tid);
        if (dst === undefined) return;
        const ctrl = { x: (src.x + dst.x) / 2, y: Math.max(14, src.y - 44 - i * 22) };
        prep.svg.append(arcPath(src, ctrl, dst, 'var(--th-accent)'));
        const node = element('div', 'lg-ec-tok lg-ec-fly');
        node.dataset['tone'] = i % 2 === 0 ? 'blue' : 'amber';
        setTex(node, src.tex);
        prep.fx.append(node);
        flyers.push({ node, dst, cx: ctrl.x, cy: ctrl.y });
      });
      return flyers;
    }

    private buildDistributeMorphs(
      prep: AnimPrep,
      targetIds: readonly string[],
      skip: Set<string>,
      usedNew: Set<string>,
    ): MorphPair[] {
      const newTargets = newTargetSlots(prep.nextTokens, prep.measured.map, prep.toMap);
      const pairs: MorphPair[] = [];
      targetIds.forEach((tid, idx) => {
        const el = findRowToken(prep.measured.stage, tid);
        const srcTok = prep.measured.map.get(tid);
        const dstTok = newTargets.at(idx);
        if (el === null || srcTok === undefined || dstTok === undefined || prep.toMap.has(tid)) {
          return;
        }
        skip.add(tid);
        usedNew.add(dstTok.id);
        const node = makeFlyerNode(dstTok);
        positionCenter(node, srcTok);
        node.style.transform = 'translate(-50%, -50%)';
        prep.fx.append(node);
        pairs.push({ el, src: srcTok, dx: dstTok.x - srcTok.x, dy: dstTok.y - srcTok.y, node });
      });
      return pairs;
    }

    private stepMorphPairs(pairs: readonly MorphPair[], raw: number, glideU: number): void {
      const morphOut = 1 - clamp01((raw - 0.46) / 0.24);
      const morphIn = easeOut(clamp01((raw - 0.46) / 0.32));
      for (const mp of pairs) {
        mp.el.style.transform = `translate(${px(mp.dx * glideU)},${px(mp.dy * glideU)})`;
        mp.el.style.opacity = String(morphOut);
        mp.node.style.left = px(mp.src.x + mp.dx * glideU);
        mp.node.style.top = px(mp.src.y + mp.dy * glideU);
        mp.node.style.opacity = String(morphIn);
        mp.node.style.transform = `translate(-50%, -50%) scale(${lerp(0.92, 1, morphIn).toFixed(3)})`;
      }
    }

    // Coefficient slides beneath numerator into fraction (+ optional inequality sign flip).
    private animateDivide(v: Readonly<Record<string, unknown>>, hurry: boolean): Promise<void> {
      const prep = this.beginAnim(v, hurry);
      if (prep === null) return Promise.resolve();
      const coeffId = text(v['coeffId']);
      const numId = text(v['numId']);
      const src = prep.measured.map.get(coeffId);
      const num = prep.measured.map.get(numId);
      if (src === undefined || num === undefined) return this.finishFallback(prep, v);

      findRowToken(prep.measured.stage, coeffId)?.classList.add('lg-ec-ghost');
      const liveNum = findRowToken(prep.measured.stage, numId);
      const arrivals = this.appendArrivals(prep);
      const fracDst = newTargetSlots(prep.nextTokens, prep.measured.map, prep.toMap).at(0) ?? num;
      const dst = { x: fracDst.x, y: fracDst.y + 24 };
      const ctrl = {
        x: (src.x + dst.x) / 2,
        y: Math.min(prep.measured.h - 14, Math.max(src.y, num.y) + 56),
      };
      prep.svg.append(arcPath(src, ctrl, dst, 'var(--th-wood-a)'));

      const flyer = element('div', 'lg-ec-tok lg-ec-fly');
      flyer.dataset['tone'] =
        v['flipRel'] !== undefined && v['flipRel'] !== false ? 'amber' : 'teal';
      setTex(flyer, src.tex);
      prep.fx.append(flyer);

      const skip = new Set([coeffId, numId]);
      const relFlip = buildRelFlip(prep, v['flipRel'], this.state.tokens, skip);
      const glides = this.collectGlides(prep, skip);
      this.startTransition(v, 'move');

      return this.runFrames(
        { dur: positiveNumber(v['duration'], 1550), pause: 240 },
        (raw) => {
          const slideU = easeInOut(clamp01(raw / 0.64));
          const glideU = easeInOut(clamp01(raw / 0.88));
          placeQuad(flyer, { from: src, ctrl, to: dst }, slideU);
          flyer.style.transform = `translate(-50%, -50%) scale(${lerp(1, 0.8, slideU).toFixed(2)})`;
          flyer.style.opacity = String(1 - clamp01((raw - 0.54) / 0.24));
          prep.svg.style.opacity = String(1 - clamp01((raw - 0.56) / 0.24));
          if (liveNum !== null) {
            liveNum.style.transform = `translate(${px((fracDst.x - num.x) * slideU)},${px((fracDst.y - num.y) * slideU)})`;
            liveNum.style.opacity = String(1 - clamp01((raw - 0.5) / 0.24));
          }
          applyGlides(glides, glideU);
          if (relFlip !== null) this.stepRelFlip(relFlip, raw, glideU);
          revealArrivals(arrivals, raw, { start: 0.54, span: 0.42, fromScale: 0.84 });
        },
        () => this.commitTokensInPlace(prep.nextTokens, v['caption']),
      );
    }

    private stepRelFlip(rel: RelFlipState, raw: number, glideU: number): void {
      const rdx = (rel.dst.x - rel.src.x) * glideU;
      const rdy = (rel.dst.y - rel.src.y) * glideU;
      if (raw <= 0.28) {
        rel.el.style.transform = `translate(${px(rdx)},${px(rdy)})`;
        return;
      }
      const fu = clamp01((raw - 0.28) / 0.44);
      const sx = Math.max(0.08, Math.abs(Math.cos(fu * Math.PI)));
      const sc = 1 + 0.14 * Math.sin(fu * Math.PI);
      rel.el.style.transform = `translate(${px(rdx)},${px(rdy)}) scale(${(sx * sc).toFixed(3)},${sc.toFixed(3)})`;
      const bIn = easeOut(clamp01((raw - 0.3) / 0.14));
      const bOut = 1 - clamp01((raw - 0.76) / 0.22);
      rel.badge.style.left = px(rel.src.x + rdx);
      rel.badge.style.top = px(rel.src.y + rdy - 30 - (1 - bOut) * 6);
      rel.badge.style.opacity = String(Math.min(bIn, bOut));
      if (fu >= 0.5 && !rel.swapped) {
        rel.swapped = true;
        if (rel.toTone !== '') rel.el.dataset['tone'] = rel.toTone;
        if (rel.toTex !== '') setTex(rel.el, rel.toTex);
        this.cue('pop', false);
      }
    }
  }

  LessonComponents.register('expr-canvas', {
    interfaces: ['transform', 'point', 'positions'],
    fluid: true,
    create: (host, input, env) => new ExprCanvas(host, input, env),
  });
}
