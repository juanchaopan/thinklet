// ShortDivision (logic/short-division): live short-division ladder for
// 2-number, 3-number (with carried-down unchanged cells and dashed downward
// arrows) and algebraic short division. Zero dependency on music/.
//
// Inputs: { title?, badge?, headers?, rows: [{ id, divisor, values,
// carried?, note? }], bottom?, progressive?, revealed?, caption?, mode? }.
// Interfaces: ladder, point, positions.
//   ladder.load     replace ladder data and reset annotations
//   ladder.step     progressively reveal next row (or specific id / 'bottom')
//   ladder.gcd      highlight left divisor column with cobalt bracket + pill
//   ladder.lcm      highlight L-shaped wrap around divisors + bottom + pill
//   ladder.coprime  mark bottom quotients with ok/warn coprime pill
//   point.highlight / point.spotlight / point.clear
//   positions.rect  bounding rect of any cell/row/pill id or root
// Events: { name: 'ladder.tap', id }.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  interface LadderRow {
    id: string;
    divisor: string;
    values: string[];
    carried: number[];
    note: string;
  }

  interface LadderGcd {
    rows: string[];
    formula: string;
  }

  interface LadderLcm {
    formula: string;
  }

  interface LadderCoprime {
    ok: boolean;
    label: string;
    ids: string[];
  }

  interface ShortDivisionState {
    title: string;
    badge: string;
    headers: string[];
    rows: LadderRow[];
    bottom: string[];
    progressive: boolean;
    revealed: string[];
    caption: string;
    gcd: LadderGcd | null;
    lcm: LadderLcm | null;
    coprime: LadderCoprime | null;
    highlighted: string[];
    spotlight: string[] | null;
  }

  interface CellBox {
    readonly l: number;
    readonly r: number;
    readonly t: number;
    readonly b: number;
    readonly cx: number;
    readonly cy: number;
  }

  interface WrapScale {
    readonly wr: DOMRect;
    readonly sx: number;
    readonly sy: number;
  }

  const FLOOR_SCALE = 0.6;
  let seq = 0;

  const util = LessonComponents.util;
  const { element, shape, text, record } = TeachPaper;

  const mathNode = (tex: string): Node => {
    const math = globalThis.LessonKatex;
    return math === undefined ? document.createTextNode(tex) : math.renderToNode(tex, false);
  };

  const writeLabel = (target: HTMLElement, value: string): void => {
    target.replaceChildren();
    if (value !== '') TeachPaper.write(target, value);
  };

  const parseRow = (raw: unknown): LadderRow => {
    const item = record(raw);
    const carried = util
      .list(item['carried'])
      .map(Number)
      .filter((n) => Number.isInteger(n) && n >= 0);
    return {
      id: text(item['id']),
      divisor: text(item['divisor']),
      values: util.list(item['values']).map(text),
      carried,
      note: text(item['note']),
    };
  };

  const defaultRevealed = (
    rows: readonly LadderRow[],
    progressive: boolean,
    explicit: unknown,
  ): string[] => {
    if (Array.isArray(explicit)) return explicit.map(text);
    if (!progressive) return [...rows.map((r) => r.id), 'bottom'];
    const first = rows.at(0);
    return first === undefined ? [] : [first.id];
  };

  const buildInitialState = (raw: unknown): ShortDivisionState => {
    const given = record(raw);
    const rows = util.list(given['rows']).map(parseRow);
    const progressive = given['progressive'] === true;
    const gcdRaw = record(given['gcd']);
    const lcmRaw = record(given['lcm']);
    const copRaw = record(given['coprime']);
    return {
      title: text(given['title']),
      badge: text(given['badge']),
      headers: util.list(given['headers']).map(text),
      rows,
      bottom: util.list(given['bottom']).map(text),
      progressive,
      revealed: defaultRevealed(rows, progressive, given['revealed']),
      caption: text(given['caption']),
      gcd:
        given['gcd'] !== undefined && given['gcd'] !== null
          ? { rows: util.list(gcdRaw['rows']).map(text), formula: text(gcdRaw['formula']) }
          : null,
      lcm:
        given['lcm'] !== undefined && given['lcm'] !== null
          ? { formula: text(lcmRaw['formula']) }
          : null,
      coprime:
        given['coprime'] !== undefined && given['coprime'] !== null
          ? {
              ok: copRaw['ok'] !== false,
              label: text(copRaw['label']) || (copRaw['ok'] !== false ? '✓ 互质' : '⚠ 还能继续除'),
              ids: util.list(copRaw['ids']).map(text),
            }
          : null,
      highlighted: util.list(given['highlighted']).map(text),
      spotlight: Array.isArray(given['spotlight']) ? given['spotlight'].map(text) : null,
    };
  };

  const byDataAttr = (root: Element, attr: string, value: string): HTMLElement | null => {
    for (const el of root.querySelectorAll<HTMLElement>(`[${attr}]`)) {
      if (el.getAttribute(attr) === value) return el;
    }
    return null;
  };

  const measureInWrap = (el: Element | null, scale: WrapScale): CellBox | null => {
    if (el === null) return null;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    return {
      l: (r.left - scale.wr.left) / scale.sx,
      r: (r.right - scale.wr.left) / scale.sx,
      t: (r.top - scale.wr.top) / scale.sy,
      b: (r.bottom - scale.wr.top) / scale.sy,
      cx: (r.left - scale.wr.left + r.width / 2) / scale.sx,
      cy: (r.top - scale.wr.top + r.height / 2) / scale.sy,
    };
  };

  const doubleStrokePath = (d: string, stroke: string, width: number): SVGPathElement[] => [
    shape('path', {
      d,
      fill: 'none',
      stroke,
      'stroke-width': width + 3.5,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: '0.22',
    }),
    shape('path', {
      d,
      fill: 'none',
      stroke,
      'stroke-width': width,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
  ];

  class ShortDivision extends LessonComponents.Base implements LessonComponentInstance {
    private readonly uid = `sd${++seq}`;
    private readonly root = element('div', 'lg-sd');
    private readonly quietMode: boolean;
    private readonly handler: TeachCall;
    private readonly resizeWatch: ResizeObserver | null = null;
    private data: ShortDivisionState;
    private room: LessonSize | null = null;
    private freshId: string | null = null;
    private frameId = 0;
    private stepTimer = 0;
    private stepDone: (() => void) | null = null;

    constructor(host: HTMLElement, input: unknown, env: LessonComponentEnvironment) {
      super();
      this.quietMode = env['mode'] === 'practice' || record(input)['mode'] === 'practice';
      this.data = buildInitialState(input);
      this.handler = TeachPaper.commands('short-division', {
        'ladder.load': (v) => this.loadLadder(v),
        'ladder.step': (v, hurry) => this.stepLadder(v, hurry),
        'ladder.gcd': (v, hurry) => this.markWrap('gcd', v, hurry),
        'ladder.lcm': (v, hurry) => this.markWrap('lcm', v, hurry),
        'ladder.coprime': (v, hurry) => this.markCoprime(v, hurry),
        'point.highlight': (v) => this.updatePoints(util.list(v).map(text), this.data.spotlight),
        'point.spotlight': (v) => {
          const list = util.list(v).map(text);
          this.updatePoints(this.data.highlighted, list.length > 0 ? list : null);
        },
        'point.clear': () => this.clearAll(),
        'positions.rect': (v) => this.findRect(v),
      });
      this.root.addEventListener('click', (ev) => this.handleTap(ev.target));
      this.root.addEventListener('keydown', (ev) => this.handleKey(ev));
      host.append(this.root);
      if (typeof ResizeObserver !== 'undefined') {
        this.resizeWatch = new ResizeObserver(() => this.scheduleOverlay());
        this.resizeWatch.observe(this.root);
      }
      this.render(false);
    }

    call(name: string, value?: unknown, context?: unknown, extra?: unknown): unknown {
      return this.handler(name, value, context, extra);
    }

    override stop(): void {
      this.haltPending();
      this.freshId = null;
      if (!this.root.isConnected) this.resizeWatch?.disconnect();
    }

    override fit(view: LessonSize | null): null {
      this.room = TeachPaper.view(view);
      this.syncScale();
      this.scheduleOverlay();
      return null;
    }

    override getState(): ShortDivisionState {
      return util.clone(this.data);
    }

    override setState(raw: unknown): void {
      this.haltPending();
      this.freshId = null;
      if (typeof raw === 'object' && raw !== null) this.data = buildInitialState(raw);
      this.render(false);
    }

    private playCue(kind: LessonSoundCueKind, hurry: boolean): void {
      if (!hurry && !this.quietMode) Sound.cue(kind);
    }

    private handleTap(targetNode: EventTarget | null): void {
      if (!(targetNode instanceof Element)) return;
      const cell = targetNode.closest<HTMLElement>('.lg-sd-div, .lg-sd-cell, .lg-sd-bot-cell');
      if (
        cell === null ||
        !this.root.contains(cell) ||
        cell.classList.contains('lg-sd-hidden') ||
        cell.closest('.lg-sd-hidden') !== null
      ) {
        return;
      }
      const id = cell.dataset['id'] ?? '';
      if (id === '') return;
      this.playCue('pop', false);
      this.emit({ name: 'ladder.tap', id });
    }

    private handleKey(ev: KeyboardEvent): void {
      if ((ev.key !== 'Enter' && ev.key !== ' ') || !(ev.target instanceof Element)) return;
      const cell = ev.target.closest<HTMLElement>('.lg-sd-div, .lg-sd-cell, .lg-sd-bot-cell');
      if (cell === null || !this.root.contains(cell)) return;
      ev.preventDefault();
      cell.click();
    }

    private haltPending(): void {
      if (this.frameId !== 0) cancelAnimationFrame(this.frameId);
      this.frameId = 0;
      if (this.stepTimer !== 0) window.clearTimeout(this.stepTimer);
      this.stepTimer = 0;
      const done = this.stepDone;
      this.stepDone = null;
      done?.();
    }

    private syncScale(): void {
      this.root.style.setProperty('--lg-sd-k', '1');
      if (this.room !== null && this.root.offsetHeight > this.room.height) {
        this.root.style.setProperty(
          '--lg-sd-k',
          Math.max(FLOOR_SCALE, this.room.height / this.root.offsetHeight).toFixed(3),
        );
      }
    }

    private isVisible(id: string): boolean {
      return !this.data.progressive || this.data.revealed.includes(id);
    }

    private colCount(): number {
      let count = Math.max(this.data.bottom.length, this.data.headers.length, 2);
      for (const row of this.data.rows) count = Math.max(count, row.values.length);
      return count;
    }

    private stepOrder(): string[] {
      const ids = this.data.rows.map((r) => r.id);
      if (this.data.bottom.length > 0) ids.push('bottom');
      return ids;
    }

    private loadLadder(v: unknown): void {
      this.haltPending();
      this.freshId = null;
      this.data = buildInitialState(v);
      this.render(false);
    }

    private stepLadder(v: unknown, hurry: boolean): Promise<void> | undefined {
      this.haltPending();
      const opts = typeof v === 'string' ? { id: v } : record(v);
      const order = this.stepOrder();
      const targetId = this.pickStepTarget(order, text(opts['id']));
      if (targetId === '') return undefined;
      this.revealUpTo(order, targetId);
      if (opts['caption'] !== undefined) this.data.caption = text(opts['caption']);
      this.freshId = targetId;
      this.render(!hurry);
      this.playCue(targetId === 'bottom' ? 'pop' : 'tick', hurry);
      if (hurry) {
        this.freshId = null;
        return undefined;
      }
      const dur =
        typeof opts['duration'] === 'number' && opts['duration'] > 0 ? opts['duration'] : 520;
      return this.waitStep(dur);
    }

    private pickStepTarget(order: readonly string[], explicit: string): string {
      if (explicit !== '') return explicit;
      return order.find((id) => !this.data.revealed.includes(id)) ?? '';
    }

    private revealUpTo(order: readonly string[], targetId: string): void {
      const idx = order.indexOf(targetId);
      for (const id of idx >= 0 ? order.slice(0, idx + 1) : [targetId]) {
        if (!this.data.revealed.includes(id)) this.data.revealed.push(id);
      }
    }

    private waitStep(dur: number): Promise<void> {
      return new Promise((resolve) => {
        this.stepDone = resolve;
        this.stepTimer = window.setTimeout(() => {
          this.stepTimer = 0;
          this.freshId = null;
          if (this.stepDone !== resolve) return;
          this.stepDone = null;
          resolve();
        }, dur);
      });
    }

    private markWrap(kind: 'gcd' | 'lcm', v: unknown, hurry: boolean): void {
      this.haltPending();
      if (v === false || v === null) {
        this.data[kind] = null;
        this.render(false);
        return;
      }
      const opts = typeof v === 'string' ? { formula: v } : record(v);
      if (kind === 'gcd') {
        const explicit = util.list(opts['rows'] ?? opts['ids']).map(text);
        const rows = explicit.length > 0 ? explicit : this.defaultGcdRows();
        this.data.gcd = { rows, formula: text(opts['formula']) };
        if (opts['keepLcm'] !== true) this.data.lcm = null;
      } else {
        this.data.revealed = this.stepOrder();
        this.data.lcm = { formula: text(opts['formula']) };
        if (opts['keepGcd'] !== true) this.data.gcd = null;
      }
      if (opts['caption'] !== undefined) this.data.caption = text(opts['caption']);
      this.freshId = null;
      this.render(false);
      this.playCue('pop', hurry);
    }

    private defaultGcdRows(): string[] {
      const visible = this.data.rows.filter((r) => this.isVisible(r.id));
      const full = visible.filter((r) => r.carried.length === 0).map((r) => r.id);
      return full.length > 0 ? full : visible.map((r) => r.id);
    }

    private markCoprime(v: unknown, hurry: boolean): void {
      this.haltPending();
      if (v === null) {
        this.data.coprime = null;
        this.render(false);
        return;
      }
      const opts =
        typeof v === 'boolean'
          ? { ok: v }
          : typeof v === 'string'
            ? { ok: true, label: v }
            : record(v);
      const ok = opts['ok'] !== false;
      this.data.coprime = {
        ok,
        label: text(opts['label']) || (ok ? '✓ 互质' : '⚠ 还能继续除'),
        ids: util.list(opts['ids']).map(text),
      };
      if (opts['caption'] !== undefined) this.data.caption = text(opts['caption']);
      this.freshId = null;
      this.render(false);
      this.playCue(ok ? 'pop' : 'tick', hurry);
    }

    private updatePoints(highlighted: string[], spotlight: string[] | null): void {
      this.haltPending();
      this.data.highlighted = highlighted;
      this.data.spotlight = spotlight;
      this.freshId = null;
      this.render(false);
    }

    private clearAll(): void {
      this.data.gcd = null;
      this.data.lcm = null;
      this.data.coprime = null;
      this.updatePoints([], null);
    }

    private findRect(v: unknown): TeachRect | null {
      const id = text(v);
      return TeachPaper.rect(id === '' ? this.root : byDataAttr(this.root, 'data-id', id));
    }

    private render(animateFresh: boolean): void {
      const s = this.data;
      this.root.style.setProperty('--lg-sd-cols', String(this.colCount()));
      const nodes: HTMLElement[] = [];
      if (s.title !== '' || s.badge !== '') nodes.push(this.buildHead());

      const stage = element('div', 'lg-sd-stage');
      const wrap = element('div', 'lg-sd-ladder-wrap');
      wrap.append(
        shape('svg', { class: 'lg-sd-overlay', 'aria-hidden': 'true' }),
        this.buildTable(animateFresh),
      );
      stage.append(wrap, this.buildPills());
      nodes.push(stage);

      if (s.caption !== '') {
        const cap = element('div', 'lg-sd-caption');
        writeLabel(cap, s.caption);
        nodes.push(cap);
      }
      this.root.replaceChildren(...nodes);
      this.syncScale();
      this.scheduleOverlay();
    }

    private buildHead(): HTMLElement {
      const head = element('div', 'lg-sd-head');
      const titleBox = element('div', 'lg-sd-title');
      if (this.data.title !== '') {
        const marker = element('i', 'lg-sd-dot');
        marker.setAttribute('aria-hidden', 'true');
        titleBox.append(marker);
        TeachPaper.write(titleBox, this.data.title);
      }
      head.append(titleBox);
      if (this.data.badge !== '') {
        const pill = element('div', 'lg-sd-badge');
        writeLabel(pill, this.data.badge);
        head.append(pill);
      }
      return head;
    }

    private buildTable(animateFresh: boolean): HTMLElement {
      const s = this.data;
      const table = element('div', 'lg-sd-table');
      table.classList.toggle('lg-sd-spot', s.spotlight !== null && s.spotlight.length > 0);
      if (s.headers.length > 0) {
        const hdrs = element('div', 'lg-sd-headers');
        for (const h of s.headers) {
          const cell = element('div', 'lg-sd-hdr-cell');
          writeLabel(cell, h);
          hdrs.append(cell);
        }
        table.append(hdrs);
      }
      s.rows.forEach((row, rIdx) => this.appendRow(table, row, rIdx, animateFresh));
      if (s.bottom.length > 0) table.append(this.buildBottomRow(animateFresh));
      return table;
    }

    private appendRow(
      table: HTMLElement,
      row: LadderRow,
      rIdx: number,
      animateFresh: boolean,
    ): void {
      const shown = this.isVisible(row.id);
      const fresh = animateFresh && this.freshId === row.id;
      const prevCarried = rIdx > 0 ? (this.data.rows.at(rIdx - 1)?.carried ?? []) : [];

      const vals = element('div', 'lg-sd-row-vals');
      vals.classList.toggle('lg-sd-hidden', !shown);
      vals.classList.toggle('lg-sd-enter', fresh);
      vals.dataset['id'] = row.id;
      row.values.forEach((val, cIdx) => {
        vals.append(this.buildValueCell(row, val, cIdx, { shown, prevCarried }));
      });
      table.append(
        this.buildDivisorCell(row, shown, fresh),
        vals,
        this.buildNoteCell(row.note, shown, fresh),
      );
    }

    private buildNoteCell(noteText: string, shown: boolean, fresh: boolean): HTMLElement {
      if (noteText === '') return element('div', 'lg-sd-note-empty');
      const note = element('div', 'lg-sd-note');
      note.classList.toggle('lg-sd-hidden', !shown);
      note.classList.toggle('lg-sd-enter', fresh);
      writeLabel(note, noteText);
      return note;
    }

    private buildDivisorCell(row: LadderRow, shown: boolean, fresh: boolean): HTMLElement {
      const s = this.data;
      const divId = `${row.id}-div`;
      const el = element('div', 'lg-sd-div');
      if (!shown) el.classList.add('lg-sd-hidden');
      if (fresh) el.classList.add('lg-sd-enter');
      this.applyFocusClasses(el, divId, row.id);
      if (s.gcd?.rows.includes(row.id) === true) el.classList.add('lg-sd-gcd');
      if (s.lcm !== null && shown) el.classList.add('lg-sd-lcm');
      el.tabIndex = shown ? 0 : -1;
      el.setAttribute('role', 'button');
      el.dataset['id'] = divId;
      el.dataset['divRow'] = row.id;
      el.append(mathNode(row.divisor));
      el.setAttribute('aria-label', el.textContent.trim() || row.divisor);
      return el;
    }

    private buildValueCell(
      row: LadderRow,
      val: string,
      cIdx: number,
      opts: { shown: boolean; prevCarried: readonly number[] },
    ): HTMLElement {
      const cid = `${row.id}-${cIdx}`;
      const cell = element('div', 'lg-sd-cell');
      if (row.carried.includes(cIdx)) cell.classList.add('lg-sd-carried');
      if (opts.prevCarried.includes(cIdx)) cell.classList.add('lg-sd-carried-land');
      this.applyFocusClasses(cell, cid, row.id);
      cell.tabIndex = opts.shown ? 0 : -1;
      cell.setAttribute('role', 'button');
      cell.dataset['id'] = cid;
      cell.append(mathNode(val));
      cell.setAttribute('aria-label', cell.textContent.trim() || val);
      return cell;
    }

    private buildBottomRow(animateFresh: boolean): HTMLElement {
      const s = this.data;
      const shown = this.isVisible('bottom');
      const fresh = animateFresh && this.freshId === 'bottom';
      const lastCarried = s.rows.at(-1)?.carried ?? [];
      const wrap = element(
        'div',
        `lg-sd-bot-vals${shown ? '' : ' lg-sd-hidden'}${fresh ? ' lg-sd-enter' : ''}`,
      );
      wrap.dataset['id'] = 'bottom';
      s.bottom.forEach((val, cIdx) => {
        const bid = `bot-${cIdx}`;
        const cell = element('div', 'lg-sd-bot-cell');
        if (lastCarried.includes(cIdx)) cell.classList.add('lg-sd-carried-land');
        if (s.lcm !== null && shown) cell.classList.add('lg-sd-lcm');
        if (s.coprime !== null && shown) this.applyCoprimeClass(cell, s.coprime, bid);
        this.applyFocusClasses(cell, bid, 'bottom');
        cell.tabIndex = shown ? 0 : -1;
        cell.setAttribute('role', 'button');
        cell.dataset['id'] = bid;
        cell.append(mathNode(val));
        cell.setAttribute('aria-label', cell.textContent.trim() || val);
        wrap.append(cell);
      });
      return wrap;
    }

    private applyCoprimeClass(cell: HTMLElement, cop: LadderCoprime, bid: string): void {
      if (cop.ok) {
        cell.classList.add('lg-sd-cop-ok');
      } else if (cop.ids.length === 0 || cop.ids.includes(bid)) {
        cell.classList.add('lg-sd-cop-warn');
      }
    }

    private applyFocusClasses(el: HTMLElement, id: string, groupId: string): void {
      const { highlighted, spotlight } = this.data;
      if (highlighted.includes(id) || highlighted.includes(groupId)) el.classList.add('lg-sd-lit');
      if (spotlight !== null && (spotlight.includes(id) || spotlight.includes(groupId))) {
        el.classList.add('lg-sd-spot-on');
      }
    }

    private buildPills(): HTMLElement {
      const s = this.data;
      const pills = element('div', 'lg-sd-pills');
      const addPill = (cls: string, id: string, content: string): void => {
        const pill = element('div', `lg-sd-pill ${cls}`);
        pill.dataset['id'] = id;
        writeLabel(pill, content);
        pills.append(pill);
      };
      if (s.gcd !== null && s.gcd.formula !== '') addPill('lg-sd-pill-gcd', 'gcd', s.gcd.formula);
      if (s.lcm !== null && s.lcm.formula !== '') addPill('lg-sd-pill-lcm', 'lcm', s.lcm.formula);
      if (s.coprime !== null) {
        addPill(s.coprime.ok ? 'lg-sd-pill-ok' : 'lg-sd-pill-warn', 'coprime', s.coprime.label);
      }
      return pills;
    }

    private scheduleOverlay(): void {
      if (this.frameId !== 0) cancelAnimationFrame(this.frameId);
      this.frameId = requestAnimationFrame(() => {
        this.frameId = 0;
        this.drawOverlay();
      });
    }

    // Draws pixel-aligned SVG carried-down dashed arrows, cobalt GCD bracket and teal LCM L-wrap.
    private drawOverlay(): void {
      const wrap = this.root.querySelector<HTMLElement>('.lg-sd-ladder-wrap');
      const svg = this.root.querySelector<SVGSVGElement>('.lg-sd-overlay');
      if (wrap === null || svg === null) return;
      const wr = wrap.getBoundingClientRect();
      if (wr.width === 0 || wr.height === 0) return;

      const scale: WrapScale = {
        wr,
        sx: wrap.offsetWidth ? wr.width / wrap.offsetWidth : 1,
        sy: wrap.offsetHeight ? wr.height / wrap.offsetHeight : 1,
      };
      const arrId = `${this.uid}-carry-arr`;
      const defs = shape('defs');
      const marker = shape('marker', {
        id: arrId,
        viewBox: '0 0 10 10',
        refX: 7,
        refY: 5,
        markerWidth: 5.5,
        markerHeight: 5.5,
        orient: 'auto',
      });
      marker.append(shape('path', { d: 'M0,1 L9,5 L0,9 z', fill: 'var(--th-alert)' }));
      defs.append(marker);

      const nodes: SVGElement[] = [defs];
      this.appendCarriedArrows(wrap, scale, arrId, nodes);
      this.appendGcdBracket(wrap, scale, nodes);
      this.appendLcmWrap(wrap, scale, nodes);
      svg.replaceChildren(...nodes);
    }

    private appendCarriedArrows(
      wrap: HTMLElement,
      scale: WrapScale,
      arrId: string,
      out: SVGElement[],
    ): void {
      this.data.rows.forEach((row, rIdx) => {
        if (!this.isVisible(row.id) || row.carried.length === 0) return;
        const nextRow = this.data.rows.at(rIdx + 1);
        if (!this.isVisible(nextRow?.id ?? 'bottom')) return;
        for (const cIdx of row.carried) {
          const fromEl = byDataAttr(wrap, 'data-id', `${row.id}-${cIdx}`);
          const toId = nextRow !== undefined ? `${nextRow.id}-${cIdx}` : `bot-${cIdx}`;
          const a = measureInWrap(fromEl, scale);
          const b = measureInWrap(byDataAttr(wrap, 'data-id', toId), scale);
          if (a === null || b === null) continue;
          const x = ((a.cx + b.cx) / 2).toFixed(1);
          out.push(
            shape('line', {
              x1: x,
              y1: (a.b + 1).toFixed(1),
              x2: x,
              y2: Math.max(a.b + 4, b.t - 3).toFixed(1),
              stroke: 'var(--th-alert)',
              'stroke-width': '2',
              'stroke-dasharray': '3.5 3',
              'marker-end': `url(#${arrId})`,
              opacity: '0.92',
            }),
          );
        }
      });
    }

    private appendGcdBracket(wrap: HTMLElement, scale: WrapScale, out: SVGElement[]): void {
      if (this.data.gcd === null || this.data.gcd.rows.length === 0) return;
      const boxes = this.data.gcd.rows
        .map((rid) =>
          this.isVisible(rid) ? measureInWrap(byDataAttr(wrap, 'data-div-row', rid), scale) : null,
        )
        .filter((b): b is CellBox => b !== null);
      if (boxes.length === 0) return;
      const bx = Math.max(4, Math.min(...boxes.map((b) => b.l)) - 10);
      const minT = Math.min(...boxes.map((b) => b.t));
      const maxB = Math.max(...boxes.map((b) => b.b));
      const d = `M ${(bx + 7).toFixed(1)} ${minT.toFixed(1)} L ${bx.toFixed(1)} ${minT.toFixed(1)} L ${bx.toFixed(1)} ${maxB.toFixed(1)} L ${(bx + 7).toFixed(1)} ${maxB.toFixed(1)}`;
      out.push(...doubleStrokePath(d, 'var(--th-accent)', 2.8));
    }

    private appendLcmWrap(wrap: HTMLElement, scale: WrapScale, out: SVGElement[]): void {
      if (this.data.lcm === null || !this.isVisible('bottom')) return;
      const divs = this.data.rows
        .map((r) =>
          this.isVisible(r.id)
            ? measureInWrap(byDataAttr(wrap, 'data-div-row', r.id), scale)
            : null,
        )
        .filter((b): b is CellBox => b !== null);
      const botWrap = measureInWrap(wrap.querySelector('.lg-sd-bot-vals'), scale);
      if (divs.length === 0 || botWrap === null) return;
      const leftX = Math.max(4, Math.min(...divs.map((b) => b.l)) - 10);
      const topY = Math.min(...divs.map((b) => b.t)) - 2;
      const botY = botWrap.b + 7;
      const rightX = botWrap.r - 4;
      const rRad = 12;
      const d =
        `M ${(leftX + 7).toFixed(1)} ${topY.toFixed(1)} L ${leftX.toFixed(1)} ${topY.toFixed(1)} ` +
        `L ${leftX.toFixed(1)} ${(botY - rRad).toFixed(1)} Q ${leftX.toFixed(1)} ${botY.toFixed(1)} ${(leftX + rRad).toFixed(1)} ${botY.toFixed(1)} ` +
        `L ${rightX.toFixed(1)} ${botY.toFixed(1)} L ${rightX.toFixed(1)} ${(botY - 6).toFixed(1)}`;
      out.push(...doubleStrokePath(d, 'var(--th-wood-a)', 3));
    }
  }

  LessonComponents.register('short-division', {
    interfaces: ['ladder', 'point', 'positions'],
    fluid: true,
    create: (host, input, env) => new ShortDivision(host, input, env),
  });
}
