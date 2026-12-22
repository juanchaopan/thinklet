// Orchestra map: a top-down stage plan with rows of seats laid along shallow
// elliptical arcs around a wooden podium, front row first. Each row carries a
// name at its left end and one or more groups of seats (separated by a gap,
// with optional group headings above their midpoints). Seats start empty as
// dashed outlines until `seat.take` flies or drops them in and lights their
// row. `seat.order` draws an arrow along a row from one seat to another with
// end labels. All rows, groups, seats and labels come from inputs.
//
// Width is fluid: every coordinate is a percentage of the plan and every size
// scales with container query units (--tl-or-u). `fit(view)` narrows the plan
// down to MIN_WIDTH_PX when height is tight. On narrow screens (< READ px)
// the camera glides in onto active seats and their row names once flights
// land, and steps back to the full plan when nothing is active.
//
// Inputs: rows [{id, name?, groups: [{name?, seats: [{id, name?}]}]}],
// words {from?, to?, podium?}.
// Interfaces: point, seat, positions.
//   point.highlight [id]          lights those seats
//   point.spotlight [id] | null   spotlights those seats and their rows
//   point.label {id: text}        pins words on those seats
//   point.clear                   clears highlights, spotlight and pins
//   seat.take id | [id]           seats names, flying from ctx.from or dropping in
//   seat.order {from, to} | null  draws or removes an arrow along a row
//   seat.clear                    empties all seats and clears all marks
//   positions.rect id             a seat's bounding rect on screen
// Events: point.tap {item: id} (lectures only).
// State: {taken, lit, spot, labels, order}.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  type Timer = ReturnType<typeof setTimeout>;
  type Point2D = readonly [number, number];
  type LiftFn = (
    element: HTMLElement,
    origin: HTMLElement,
  ) => { align?: () => void; drop: () => void } | undefined;
  type OrchestraCommand = (
    value: unknown,
    ctx: Readonly<Record<string, unknown>>,
    hurry: boolean,
  ) => unknown;

  interface SeatLayout {
    readonly id: string;
    readonly name: string;
    readonly row: string;
    readonly x: number;
    readonly y: number;
    readonly s: number;
  }

  interface GroupLayout {
    readonly name: string;
    readonly x: number;
    readonly y: number;
  }

  interface RowLayout {
    readonly id: string;
    readonly name: string;
    readonly pts: readonly Point2D[];
    readonly lens: readonly number[];
    readonly total: number;
    readonly from: number;
    readonly to: number;
    readonly label: { readonly x: number; readonly y: number; readonly s: number };
    readonly groups: readonly GroupLayout[];
    readonly seats: readonly SeatLayout[];
  }

  interface OrderSpec {
    readonly from: string;
    readonly to: string;
  }

  interface OrchestraWords {
    readonly from: string;
    readonly to: string;
    readonly podium: string;
  }

  interface OrchestraState {
    taken: string[];
    lit: string[];
    spot: string[];
    labels: Record<string, string>;
    order: OrderSpec | null;
  }

  interface ActiveFlight {
    readonly anim: Animation;
    readonly drop: () => void;
  }

  interface BoxBounds {
    l: number;
    t: number;
    r: number;
    b: number;
  }

  interface BoxPad {
    readonly hw: number;
    readonly up: number;
    readonly down: number;
  }

  const W = 1000;
  const INNER = 300;
  const OUTER = 590;
  const FLAT = 0.5;
  const EDGE = 452;
  const MAX_TURN = 72;
  const TOP = 62;
  const PODIUM = 54;
  const FOOT = 14;
  const LABEL_SLOTS = 1.35;
  const GAP_SLOTS = 0.55;
  const SAMPLES = 240;
  const READ = 620;
  const MAX_ZOOM = 2.6;
  const MIN_ZOOM = 1.08;
  const FRAME_PAD = 34;
  const SEAT_FONT = 19;
  const ROW_FONT = 17;
  const FLY_MS = 760;
  const DROP_MS = 520;
  const STAGGER_MS = 160;
  const ARROW_MS = 820;
  const LABEL_MS = 400;
  const BLEED = 4;
  const MIN_WIDTH_PX = 240;
  const WORDS: OrchestraWords = { from: 'high', to: 'low', podium: 'conductor' };

  const util = LessonComponents.util;
  const { element, shape, text, record } = TeachPaper;

  const along = (
    pts: readonly Point2D[],
    lens: readonly number[],
    d: number,
  ): { x: number; y: number; s: number } => {
    let i = 1;
    while (i < lens.length - 1 && lens[i] < d) i++;
    const prevLen = lens[i - 1];
    const curLen = lens[i];
    const f = (d - prevLen) / (curLen - prevLen || 1);
    const p0 = pts[i - 1];
    const p1 = pts[i];
    return {
      x: p0[0] + (p1[0] - p0[0]) * f,
      y: p0[1] + (p1[1] - p0[1]) * f,
      s: d,
    };
  };

  const arcPath = (row: RowLayout, a: number, b: number): string => {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const out: Array<{ x: number; y: number }> = [along(row.pts, row.lens, lo)];
    for (let i = 0; i < row.lens.length; i++) {
      const len = row.lens[i];
      if (len > lo && len < hi) {
        const pt = row.pts[i];
        out.push({ x: pt[0], y: pt[1] });
      }
    }
    out.push(along(row.pts, row.lens, hi));
    if (a > b) out.reverse();
    return out
      .map((p, index) => `${index > 0 ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
  };

  const arrowHeadPath = (row: RowLayout, end: number, dir: 1 | -1): string => {
    const tip = along(row.pts, row.lens, end);
    const back = along(row.pts, row.lens, end - dir * 16);
    const ang = Math.atan2(tip.y - back.y, tip.x - back.x);
    const pt = (dx: number, dy: number) =>
      `${(tip.x + dx * Math.cos(ang) - dy * Math.sin(ang)).toFixed(1)} ${(tip.y + dx * Math.sin(ang) + dy * Math.cos(ang)).toFixed(1)}`;
    return `M${pt(-17, -10)} L${pt(0, 0)} L${pt(-17, 10)}`;
  };

  const rectFrom = (value: unknown): TeachRect | null => {
    const obj = record(value);
    const left = Number(obj['left']);
    const top = Number(obj['top']);
    const width = Number(obj['width']);
    const height = Number(obj['height']);
    const ok =
      Number.isFinite(left) &&
      Number.isFinite(top) &&
      Number.isFinite(width) &&
      Number.isFinite(height);
    return ok ? { left, top, width, height } : null;
  };

  const extendBox = (box: BoxBounds, x: number, y: number, pad: BoxPad): void => {
    box.l = Math.min(box.l, x - pad.hw);
    box.r = Math.max(box.r, x + pad.hw);
    box.t = Math.min(box.t, y - pad.up);
    box.b = Math.max(box.b, y + pad.down);
  };

  const seatButtonFrom = (target: EventTarget | null): HTMLButtonElement | null =>
    target instanceof Element ? target.closest<HTMLButtonElement>('.tl-or-seat') : null;

  const sampleArc = (
    cx: number,
    cy: number,
    rx: number,
    turn: number,
  ): { pts: Point2D[]; lens: number[]; total: number } => {
    const ry = rx * FLAT;
    const pts: Point2D[] = [];
    const lens: number[] = [0];
    for (let s = 0; s <= SAMPLES; s++) {
      const angle = -turn + (2 * turn * s) / SAMPLES;
      const px = cx + rx * Math.sin(angle);
      const py = cy - ry * Math.cos(angle);
      pts.push([px, py]);
      if (s > 0) {
        const prev = pts[s - 1];
        lens.push(lens[s - 1] + Math.hypot(px - prev[0], py - prev[1]));
      }
    }
    return { pts, lens, total: lens[lens.length - 1] || 1 };
  };

  const countRowSlots = (rawGroups: readonly unknown[]): number => {
    let slots = LABEL_SLOTS;
    rawGroups.forEach((rawGroup, gIndex) => {
      const groupSeats = util.list<unknown>(record(rawGroup)['seats']);
      slots += groupSeats.length + (gIndex > 0 ? GAP_SLOTS : 0);
    });
    return slots;
  };

  const placeRowGroups = (
    rowId: string,
    rawGroups: readonly unknown[],
    at: (slot: number) => { x: number; y: number; s: number },
    seats: Map<string, SeatLayout>,
  ): { groups: GroupLayout[]; rowSeats: SeatLayout[] } => {
    const groups: GroupLayout[] = [];
    const rowSeats: SeatLayout[] = [];
    let cursor = LABEL_SLOTS;
    rawGroups.forEach((rawGroup, gIndex) => {
      if (gIndex > 0) cursor += GAP_SLOTS;
      const group = record(rawGroup);
      const groupSeats = util.list<unknown>(group['seats']);
      for (const rawSeat of groupSeats) {
        const seatObj = record(rawSeat);
        const seatId = text(seatObj['id']);
        const place = at(cursor + 0.5);
        const seat: SeatLayout = {
          id: seatId,
          name: text(seatObj['name']) || seatId,
          row: rowId,
          x: place.x,
          y: place.y,
          s: place.s,
        };
        seats.set(seatId, seat);
        rowSeats.push(seat);
        cursor += 1;
      }
      const groupName = text(group['name']);
      if (groupSeats.length > 0 && groupName !== '') {
        const mid = at(cursor - groupSeats.length / 2);
        groups.push({ name: groupName, x: mid.x, y: mid.y });
      }
    });
    return { groups, rowSeats };
  };

  const buildRowLayout = (
    rawRow: unknown,
    index: number,
    count: number,
    origin: { cx: number; cy: number; seats: Map<string, SeatLayout> },
  ): RowLayout => {
    const row = record(rawRow);
    const id = text(row['id']);
    const rx = count > 1 ? INNER + ((OUTER - INNER) * index) / (count - 1) : (INNER + OUTER) / 2;
    const turn = Math.min((MAX_TURN * Math.PI) / 180, Math.asin(Math.min(1, EDGE / rx)));
    const { pts, lens, total } = sampleArc(origin.cx, origin.cy, rx, turn);
    const rawGroups = util.list<unknown>(row['groups']);
    const slots = countRowSlots(rawGroups);
    const at = (slot: number) => along(pts, lens, (slot / slots) * total);
    const { groups, rowSeats } = placeRowGroups(id, rawGroups, at, origin.seats);
    return {
      id,
      name: text(row['name']),
      pts,
      lens,
      total,
      from: at(LABEL_SLOTS).s,
      to: total,
      label: at(LABEL_SLOTS / 2),
      groups,
      seats: rowSeats,
    };
  };

  const computeLayout = (
    rawRows: readonly unknown[],
  ): { cx: number; cy: number; H: number; rows: RowLayout[]; seats: Map<string, SeatLayout> } => {
    const cx = W / 2;
    const cy = TOP + OUTER * FLAT;
    const H = Math.round(cy + FOOT);
    const seats = new Map<string, SeatLayout>();
    const origin = { cx, cy, seats };
    const rows = rawRows.map((rawRow, index) =>
      buildRowLayout(rawRow, index, rawRows.length, origin),
    );
    return { cx, cy, H, rows, seats };
  };

  class Orchestra extends LessonComponents.Base implements LessonComponentInstance {
    private readonly lecture: boolean;
    private readonly lift: LiftFn | null;
    private readonly words: OrchestraWords;
    private readonly cx: number;
    private readonly cy: number;
    private readonly H: number;
    private readonly rows: readonly RowLayout[];
    private readonly seats: ReadonlyMap<string, SeatLayout>;
    private readonly root = element('div', 'tl-or tl-sheet tl-grain');
    private readonly plot = element('div', 'tl-or-plot');
    private readonly viewEl = element('div', 'tl-or-view');
    private readonly arrowEl: SVGSVGElement;
    private readonly arrowLine: SVGPathElement = shape('path', { class: 'tl-or-arrow-line' });
    private readonly arrowHead: SVGPathElement = shape('path', { class: 'tl-or-arrow-head' });
    private readonly seatEls = new Map<string, HTMLButtonElement>();
    private readonly rowMarkedEls: Element[] = [];
    private taken: string[] = [];
    private lit: string[] = [];
    private spot: string[] = [];
    private labels: Record<string, string> = {};
    private arrow: OrderSpec | null = null;
    private timers: Timer[] = [];
    private flights: ActiveFlight[] = [];
    private settle: (() => void) | null = null;
    private busy = false;
    private k = 1;

    private readonly commands: Readonly<Record<string, OrchestraCommand | undefined>> = {
      'point.highlight': (value) => {
        this.lit = this.known(value);
        this.paint(false);
      },
      'point.spotlight': (value) => {
        this.spot = value === null || value === undefined ? [] : this.known(value);
        this.paint(false);
      },
      'point.label': (value, _ctx, hurry) => {
        this.labels = this.filterLabels({ ...this.labels, ...TeachPaper.words(value) });
        this.paint(false);
        return hurry ? undefined : util.sleep(LABEL_MS);
      },
      'point.clear': () => {
        this.lit = [];
        this.spot = [];
        this.labels = {};
        this.paint(false);
      },
      'seat.take': (value, ctx, hurry) => this.take(value, ctx['from'], hurry),
      'seat.order': (value, _ctx, hurry) => this.order(value === undefined ? null : value, hurry),
      'seat.clear': (_value, _ctx, hurry) => {
        this.empty(hurry);
      },
      'positions.rect': (value) => TeachPaper.rect(this.seatEls.get(text(value))),
    };

    constructor(holder: HTMLElement, input: unknown, environment: LessonComponentEnvironment) {
      super();
      this.lecture = environment['mode'] !== 'practice';
      const rawLift = environment['lift'];
      this.lift = typeof rawLift === 'function' ? (rawLift as LiftFn) : null;
      const obj = record(input);
      this.words = { ...WORDS, ...TeachPaper.words(obj['words']) };
      const computed = computeLayout(util.list<unknown>(obj['rows']));
      this.cx = computed.cx;
      this.cy = computed.cy;
      this.H = computed.H;
      this.rows = computed.rows;
      this.seats = computed.seats;
      this.arrowEl = shape('svg', {
        class: 'tl-or-arrow',
        viewBox: `0 0 ${String(W)} ${String(this.H)}`,
        'aria-hidden': 'true',
      });
      this.arrowEl.append(this.arrowLine, this.arrowHead);
      this.build(holder);
    }

    call(name: string, value?: unknown, context?: unknown): unknown {
      const command = this.commands[name];
      if (command === undefined) throw new Error(`orchestra: ${name}`);
      const ctx = record(context);
      return command(value, ctx, ctx['hurry'] === true);
    }

    override fit(view: LessonSize | null): null {
      const given = TeachPaper.view(view);
      let maxWidth = '';
      if (given !== null) {
        const chrome = this.root.offsetHeight - this.plot.offsetHeight;
        const room = given.height - chrome;
        const most = (room / this.H) * W;
        if (most < this.root.clientWidth) {
          maxWidth = `${String(Math.max(MIN_WIDTH_PX, Math.floor(most)))}px`;
        }
      }
      this.root.style.maxWidth = maxWidth;
      if (!this.busy) {
        this.root.classList.add('tl-still');
        this.frame();
        this.root.getBoundingClientRect();
        this.root.classList.remove('tl-still');
      }
      return null;
    }

    override getState(): OrchestraState {
      return util.clone({
        taken: [...this.taken],
        lit: [...this.lit],
        spot: [...this.spot],
        labels: { ...this.labels },
        order: this.arrow === null ? null : { ...this.arrow },
      });
    }

    override setState(state: unknown): void {
      const given = record(util.clone(state));
      this.stop();
      this.taken = this.known(given['taken']);
      this.lit = this.known(given['lit']);
      this.spot = this.known(given['spot']);
      this.labels = this.filterLabels(TeachPaper.words(given['labels']));
      const rawOrder = record(given['order']);
      const from = text(rawOrder['from']);
      const to = text(rawOrder['to']);
      this.arrow = this.seats.has(from) && this.seats.has(to) ? { from, to } : null;
      this.paint(true);
      TeachPaper.hold(this.root);
    }

    override stop(): void {
      for (const timer of this.timers.splice(0)) clearTimeout(timer);
      for (const flight of this.flights.splice(0)) {
        flight.anim.cancel();
        flight.drop();
      }
      this.busy = false;
      this.finish();
    }

    private finish(): void {
      const done = this.settle;
      this.settle = null;
      done?.();
    }

    // ---------- Building ----------

    private px(x: number): string {
      return `${((x / W) * 100).toFixed(3)}%`;
    }

    private py(y: number): string {
      return `${((y / this.H) * 100).toFixed(3)}%`;
    }

    private buildFloorSvg(podiumY: number): SVGSVGElement {
      const floor = shape('svg', {
        class: 'tl-or-floor',
        viewBox: `0 0 ${String(W)} ${String(this.H)}`,
        'aria-hidden': 'true',
      });
      for (const row of this.rows) {
        const band = shape('path', {
          class: 'tl-or-band',
          'data-row': row.id,
          d: arcPath(row, 0, row.total),
        });
        floor.append(band);
        this.rowMarkedEls.push(band);
      }
      for (const row of this.rows) {
        floor.append(shape('path', { class: 'tl-or-rule', d: arcPath(row, row.from, row.to) }));
      }
      floor.append(
        shape('ellipse', { class: 'tl-or-podium', cx: this.cx, cy: podiumY, rx: 34, ry: 17 }),
      );
      return floor;
    }

    private buildRowDom(row: RowLayout, firstSeat: { value: boolean }): void {
      const rowName = element('span', 'tl-or-row-name', row.name);
      rowName.dataset['row'] = row.id;
      rowName.style.left = this.px(row.label.x);
      rowName.style.top = this.py(row.label.y);
      this.viewEl.append(rowName);
      this.rowMarkedEls.push(rowName);

      for (const group of row.groups) {
        const groupName = element('span', 'tl-or-group-name', group.name);
        groupName.dataset['row'] = row.id;
        groupName.style.left = this.px(group.x);
        groupName.style.top = this.py(group.y);
        this.viewEl.append(groupName);
        this.rowMarkedEls.push(groupName);
      }

      for (const seat of row.seats) {
        const button = element('button', 'tl-or-seat');
        button.type = 'button';
        button.tabIndex = this.lecture && firstSeat.value ? 0 : -1;
        firstSeat.value = false;
        button.dataset['id'] = seat.id;
        button.style.left = this.px(seat.x);
        button.style.top = this.py(seat.y);
        button.setAttribute('aria-label', seat.name);
        button.append(
          element('span', 'tl-or-seat-name', seat.name),
          element('span', 'tl-or-end'),
          element('span', 'tl-or-pin'),
        );
        this.viewEl.append(button);
        this.seatEls.set(seat.id, button);
      }
    }

    private build(holder: HTMLElement): void {
      const podiumY = this.cy - PODIUM;
      this.viewEl.append(this.buildFloorSvg(podiumY), this.arrowEl);
      const firstSeat = { value: true };
      for (const row of this.rows) this.buildRowDom(row, firstSeat);
      const podiumName = element('span', 'tl-or-podium-name', this.words.podium);
      podiumName.style.left = '50%';
      podiumName.style.top = this.py(podiumY + 34);
      this.viewEl.append(podiumName);

      this.plot.style.aspectRatio = `${String(W)} / ${String(this.H)}`;
      this.plot.append(this.viewEl);
      this.root.append(this.plot);
      TeachPaper.mount(holder, this.root);
      this.listen();
      this.paint(true);
    }

    private listen(): void {
      if (!this.lecture) return;
      this.root.addEventListener('click', (event) => {
        const button = seatButtonFrom(event.target);
        const id = button?.dataset['id'];
        if (id !== undefined && this.root.contains(button)) {
          this.emit({ name: 'point.tap', item: id });
        }
      });
      TeachPaper.keyboard(this.root, (event) => {
        this.onKey(event);
      });
    }

    private onKey(event: KeyboardEvent): void {
      const current = seatButtonFrom(event.target);
      const id = current?.dataset['id'];
      if (current === null || id === undefined) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        this.emit({ name: 'point.tap', item: id });
        return;
      }
      const nextId = this.neighbour(id, event.key);
      const next = nextId === null ? undefined : this.seatEls.get(nextId);
      if (next === undefined) return;
      event.preventDefault();
      current.tabIndex = -1;
      next.tabIndex = 0;
      next.focus({ preventScroll: true });
    }

    private sideNeighbour(row: RowLayout, id: string, delta: 1 | -1): string | null {
      const seatIndex = row.seats.findIndex((one) => one.id === id);
      const nextIndex = seatIndex + delta;
      if (nextIndex < 0 || nextIndex >= row.seats.length) return null;
      return row.seats[nextIndex].id;
    }

    private verticalNeighbour(rowIndex: number, x: number, delta: 1 | -1): string | null {
      const targetIndex = rowIndex + delta;
      if (targetIndex < 0 || targetIndex >= this.rows.length) return null;
      const targetRow = this.rows[targetIndex];
      if (targetRow.seats.length === 0) return null;
      let best = targetRow.seats[0];
      let bestDist = Math.abs(best.x - x);
      for (const candidate of targetRow.seats) {
        const d = Math.abs(candidate.x - x);
        if (d < bestDist) {
          bestDist = d;
          best = candidate;
        }
      }
      return best.id;
    }

    private neighbour(id: string, key: string): string | null {
      const seat = this.seats.get(id);
      if (seat === undefined) return null;
      const rowIndex = this.rows.findIndex((row) => row.id === seat.row);
      if (rowIndex < 0) return null;
      if (key === 'ArrowRight') return this.sideNeighbour(this.rows[rowIndex], id, 1);
      if (key === 'ArrowLeft') return this.sideNeighbour(this.rows[rowIndex], id, -1);
      if (key === 'ArrowUp') return this.verticalNeighbour(rowIndex, seat.x, 1);
      if (key === 'ArrowDown') return this.verticalNeighbour(rowIndex, seat.x, -1);
      return null;
    }

    // ---------- Painting, camera & arrows ----------

    private known(value: unknown): string[] {
      return util
        .list<unknown>(value)
        .map(text)
        .filter((id) => this.seats.has(id));
    }

    private filterLabels(map: Readonly<Record<string, string>>): Record<string, string> {
      const out: Record<string, string> = {};
      for (const [id, word] of Object.entries(map)) {
        if (this.seats.has(id)) out[id] = word;
      }
      return out;
    }

    private rowsFor(ids: readonly string[]): Set<string> {
      const rows = new Set<string>();
      for (const id of ids) {
        const seat = this.seats.get(id);
        if (seat !== undefined) rows.add(seat.row);
      }
      return rows;
    }

    private paintSeats(ends: Readonly<Partial<Record<string, string>>>): void {
      const dimmed = this.spot.length > 0;
      for (const [id, button] of this.seatEls) {
        button.classList.toggle('tl-or-taken', this.taken.includes(id));
        button.classList.toggle('tl-or-lit', this.lit.includes(id));
        button.classList.toggle('tl-or-dim', dimmed && !this.spot.includes(id));
        const pinWord = this.labels[id] ?? '';
        const pin = button.querySelector('.tl-or-pin');
        if (pin !== null) pin.textContent = pinWord;
        button.classList.toggle('tl-or-pinned', pinWord !== '');
        const endWord = ends[id] ?? '';
        const end = button.querySelector('.tl-or-end');
        if (end !== null) end.textContent = endWord;
        button.classList.toggle('tl-or-ended', endWord !== '');
      }
    }

    private paintRows(rowsTaken: ReadonlySet<string>, spotRows: ReadonlySet<string>): void {
      const dimmed = this.spot.length > 0;
      for (const el of this.rowMarkedEls) {
        const rowId = el.getAttribute('data-row') ?? '';
        el.classList.toggle('tl-or-named', rowsTaken.has(rowId));
        el.classList.toggle('tl-or-dim', dimmed && !spotRows.has(rowId));
      }
    }

    private paint(instant: boolean): void {
      if (instant) this.root.classList.add('tl-still');
      const ends: Partial<Record<string, string>> =
        this.arrow === null
          ? {}
          : { [this.arrow.from]: this.words.from, [this.arrow.to]: this.words.to };
      this.paintSeats(ends);
      this.paintRows(this.rowsFor(this.taken), this.rowsFor(this.spot));
      this.drawArrow();
      if (!this.busy) this.frame();
      if (instant) {
        this.root.getBoundingClientRect();
        this.root.classList.remove('tl-still');
      }
    }

    private activeSeatIds(): string[] {
      const base = this.lit.length > 0 ? this.lit : this.taken.length > 0 ? this.taken : this.spot;
      const ids = this.arrow === null ? [...base] : [...base, this.arrow.from, this.arrow.to];
      return ids.filter((id) => this.seats.has(id));
    }

    private isSeatMarked(id: string): boolean {
      if ((this.labels[id] ?? '') !== '') return true;
      return this.arrow !== null && (id === this.arrow.from || id === this.arrow.to);
    }

    private subject(): BoxBounds | null {
      const valid = this.activeSeatIds();
      if (valid.length === 0) return null;
      const box: BoxBounds = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity };
      const rows = new Set<string>();
      for (const id of valid) {
        const seat = this.seats.get(id);
        if (seat === undefined) continue;
        const hw = (seat.name.length * SEAT_FONT + 26) / 2;
        extendBox(box, seat.x, seat.y, { hw, up: this.isSeatMarked(id) ? 58 : 22, down: 22 });
        rows.add(seat.row);
      }
      for (const row of this.rows) {
        if (rows.has(row.id)) {
          extendBox(box, row.label.x, row.label.y, {
            hw: (row.name.length * ROW_FONT) / 2 + 4,
            up: 12,
            down: 12,
          });
        }
      }
      return box;
    }

    private frame(): void {
      const box = this.subject();
      const width = this.root.getBoundingClientRect().width;
      let k = 1;
      if (box !== null && width > 0) {
        const bw = box.r - box.l + 2 * FRAME_PAD;
        const bh = box.b - box.t + 2 * FRAME_PAD;
        k = Math.min(READ / width, MAX_ZOOM, W / bw, this.H / bh);
        if (k < MIN_ZOOM) k = 1;
      }
      let left = 0;
      let top = 0;
      if (k > 1 && box !== null) {
        const vw = W / k;
        const vh = this.H / k;
        left = Math.max(0, Math.min(W - vw, (box.l + box.r) / 2 - vw / 2));
        top = Math.max(0, Math.min(this.H - vh, (box.t + box.b) / 2 - vh / 2));
      }
      this.k = k;
      this.viewEl.style.transform =
        k > 1
          ? `translate(${(((-left * k) / W) * 100).toFixed(3)}%, ${(((-top * k) / this.H) * 100).toFixed(3)}%) scale(${k.toFixed(4)})`
          : '';
      this.root.classList.toggle('tl-or-close', k > 1);
    }

    private arrowPair(): { row: RowLayout; a: SeatLayout; b: SeatLayout } | null {
      if (this.arrow === null) return null;
      const a = this.seats.get(this.arrow.from);
      const b = this.seats.get(this.arrow.to);
      if (a === undefined || b === undefined) return null;
      if (a.row !== b.row) return null;
      const row = this.rows.find((one) => one.id === a.row);
      return row === undefined ? null : { row, a, b };
    }

    private drawArrow(): void {
      const pair = this.arrowPair();
      if (pair === null) {
        this.arrowEl.classList.remove('tl-or-shown');
        return;
      }
      const { row, a, b } = pair;
      const dir: 1 | -1 = b.s >= a.s ? 1 : -1;
      const start = a.s - dir * 30;
      const end = Math.max(row.from, Math.min(row.to, b.s + dir * 44));
      this.arrowLine.setAttribute('d', arcPath(row, start, end));
      this.arrowHead.setAttribute('d', arrowHeadPath(row, end, dir));
      const x0 = (along(row.pts, row.lens, start).x / W) * 100;
      const hidden =
        dir > 0
          ? `inset(-${String(BLEED)}% ${(100 - x0 + BLEED).toFixed(2)}% -${String(BLEED)}% -${String(BLEED)}%)`
          : `inset(-${String(BLEED)}% -${String(BLEED)}% -${String(BLEED)}% ${(x0 + BLEED).toFixed(2)}%)`;
      this.arrowEl.style.setProperty('--tl-or-hidden', hidden);
      this.arrowEl.classList.add('tl-or-shown');
    }

    // ---------- Seat commands & animations ----------

    private after(ms: number, task: () => void): void {
      const timer = setTimeout(() => {
        const idx = this.timers.indexOf(timer);
        if (idx >= 0) this.timers.splice(idx, 1);
        task();
      }, ms);
      this.timers.push(timer);
    }

    private settleAfter(ms: number): Promise<void> {
      return new Promise((done) => {
        this.settle = done;
        this.after(ms, () => {
          this.finish();
        });
      });
    }

    private sourceFor(froms: readonly TeachRect[], index: number): TeachRect | null {
      if (index >= 0 && index < froms.length) return froms[index];
      return froms.length === 1 ? froms[0] : null;
    }

    private take(value: unknown, rawFroms: unknown, hurry: boolean): Promise<void> | undefined {
      const list = this.known(value);
      const froms = util
        .list<unknown>(rawFroms)
        .map(rectFrom)
        .filter((r): r is TeachRect => r !== null);
      const fresh = list.filter((id) => !this.taken.includes(id));
      if (hurry || TeachPaper.still() || fresh.length === 0) {
        for (const id of fresh) this.taken.push(id);
        this.paint(true);
        return undefined;
      }

      this.busy = true;
      let last = 0;
      fresh.forEach((id, index) => {
        const from = this.sourceFor(froms, list.indexOf(id));
        const at = index * STAGGER_MS;
        const ms = from !== null ? FLY_MS : DROP_MS;
        this.after(at, () => {
          if (from !== null) this.fly(id, from);
          else this.drop(id);
        });
        this.after(at + ms, () => {
          this.land(id);
        });
        last = Math.max(last, at + ms);
      });

      this.after(last + 120, () => {
        this.busy = false;
        this.frame();
      });
      return this.settleAfter(last + 260);
    }

    private land(id: string): void {
      if (!this.taken.includes(id)) this.taken.push(id);
      this.paint(false);
      const button = this.seatEls.get(id);
      if (button === undefined) return;
      button.classList.remove('tl-or-landing');
      button.getBoundingClientRect();
      button.classList.add('tl-or-landing');
    }

    private fly(id: string, from: TeachRect): void {
      const seat = this.seatEls.get(id);
      if (seat === undefined) return;
      const zoom = this.k;
      const rr = this.root.getBoundingClientRect();
      const scale = rr.width / (this.root.offsetWidth || 1) || 1;
      const sr = seat.getBoundingClientRect();

      const air = element('div', 'tl-or-air tl-ui');
      air.setAttribute('aria-hidden', 'true');
      const flyer = seat.cloneNode(true) as HTMLElement;
      flyer.className = 'tl-or-seat tl-or-taken tl-or-flyer';
      flyer.removeAttribute('data-id');
      flyer.removeAttribute('style');
      air.append(flyer);

      const lifted = this.lift?.(air, this.root);
      if (lifted === undefined) this.root.append(air);

      const fw = flyer.offsetWidth;
      const fh = flyer.offsetHeight;
      const sx = (from.left + from.width / 2 - rr.left) / scale;
      const sy = (from.top + from.height / 2 - rr.top) / scale;
      const ex = (sr.left + sr.width / 2 - rr.left) / scale;
      const ey = (sr.top + sr.height / 2 - rr.top) / scale;
      const bow = Math.min(90, Math.hypot(ex - sx, ey - sy) * 0.22);
      const mx = (sx + ex) / 2;
      const my = (sy + ey) / 2 - bow;
      const at = (x: number, y: number, s: number) =>
        `translate(${(x - fw / 2).toFixed(1)}px,${(y - fh / 2).toFixed(1)}px) scale(${String(s)})`;

      const anim = flyer.animate(
        [
          { transform: at(sx, sy, 1.18 * zoom), opacity: 0 },
          { transform: at(sx, sy - 8, 1.22 * zoom), opacity: 1, offset: 0.14 },
          { transform: at(mx, my, 1.12 * zoom), opacity: 1, offset: 0.55 },
          { transform: at(ex, ey, zoom), opacity: 1 },
        ],
        { duration: FLY_MS, easing: 'cubic-bezier(.45, 0, .3, 1)', fill: 'forwards' },
      );
      const drop = () => {
        if (lifted !== undefined) lifted.drop();
        else air.remove();
      };
      const active: ActiveFlight = { anim, drop };
      this.flights.push(active);
      anim.onfinish = () => {
        active.drop();
        this.flights = this.flights.filter((one) => one !== active);
      };
    }

    private drop(id: string): void {
      const button = this.seatEls.get(id);
      if (button === undefined) return;
      button.classList.remove('tl-or-dropping');
      button.getBoundingClientRect();
      button.classList.add('tl-or-dropping');
    }

    private order(value: unknown, hurry: boolean): Promise<void> | undefined {
      const obj = record(value);
      const from = text(obj['from']);
      const to = text(obj['to']);
      this.arrow = this.seats.has(from) && this.seats.has(to) ? { from, to } : null;
      const quick = hurry || TeachPaper.still();
      if (this.arrow !== null && !quick) {
        this.root.classList.add('tl-still');
        this.arrowEl.classList.remove('tl-or-shown');
        this.root.getBoundingClientRect();
        this.root.classList.remove('tl-still');
      }
      this.paint(quick);
      return this.arrow !== null && !quick ? this.settleAfter(ARROW_MS) : undefined;
    }

    private empty(hurry: boolean): void {
      this.stop();
      this.taken = [];
      this.lit = [];
      this.spot = [];
      this.labels = {};
      this.arrow = null;
      this.paint(hurry || TeachPaper.still());
    }
  }

  LessonComponents.register('orchestra', {
    interfaces: ['point', 'seat', 'positions'],
    fluid: true,
    create: (host, input, environment) => new Orchestra(host, input, environment),
  });
}
