// Fact card: one card of a deck, as a reference card on the teach paper.
// A category tag, a name in italic, and rows of fields; a row's value is
// words, a short stave (drawn by the teach paper; tapped, it sounds with
// its ornaments played out), or a range drawn on a small keyboard from A0
// to C8 on one fixed scale, so ranges on different cards line up note for
// note. The card is warm card stock with grain and a folded corner; what
// the workflow lights is in the accent, what does not hold is in the wrong
// colour, struck through and crossed. Every colour is a theme constant.
//
// The workflow points at rows by field ('head' is the name): it lights or
// spotlights them, puts a letter before a field's name, covers a value (or
// the name) with a slip and a dashed question box and lifts it off again,
// pins a claim beside a row (ticked when it holds, struck through and
// crossed when not), and lays a part's range over a range row: the notes
// the instrument cannot reach are hatched in the wrong colour and a line
// under the strip says, in the card's words, whether the part fits.
//
// In a lecture a tap on a row lights it for a moment, sounds it (a stave
// or the two ends of a range, on the piano) and shows its note in a
// bubble; a tap on the name lights the name. In a practice nothing sounds
// and a tap does nothing, so the card gives nothing away. With `playable`
// a round button in the corner plays every row that sounds, top to bottom.
//
// Given a view (fit), the card keeps to its width; when its rows are
// taller than the room under the name, the name stays and the rows slide
// under it (the stage glass's slide), keeping what is pointed at in view;
// a drag slides them, and an edge with more rows beyond it fades.
//
// Inputs: entries ({id: {head, tag, rows: [{field, label, text, abc,
// range: [low, high], note}]}}), entry (the card shown; the first without
// it), fields (the rows shown; all without it), tempo, playable, compact,
// caption, words (the verdict line's words: part, sep, fits, low, high,
// both). Interfaces: point, mask, claim.
//   point.highlight / spotlight [fields], point.label {field: letter},
//   point.clear
//   mask.hide / mask.reveal [fields]
//   claim.check {field, text, holds}   a claim beside a row
//   claim.check {field, low, high}     a part's range over a range row
//   claim.clear                        takes every claim away
// Events: point.tap {item}, the field of a row tapped in a lecture.
// State: {held, spot, labels, masked, claims, spans}.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  type Timer = ReturnType<typeof setTimeout>;

  interface Row {
    readonly field: string;
    readonly label: string;
    readonly text: string | null;
    readonly abc: string | null;
    readonly range: readonly [string, string] | null;
    readonly note: string | null;
  }

  interface Words {
    readonly part: string;
    readonly sep: string;
    readonly fits: string;
    readonly low: string;
    readonly high: string;
    readonly both: string;
  }

  interface Input {
    readonly head: string;
    readonly tag: string;
    readonly rows: readonly Row[];
    readonly tempo: number;
    readonly playable: boolean;
    readonly compact: boolean;
    readonly caption: string;
    readonly words: Words;
  }

  interface Claim {
    readonly text: string;
    readonly holds: boolean;
  }

  interface Span {
    readonly low: string;
    readonly high: string;
  }

  interface CardState {
    held: string[];
    spot: string[];
    labels: Record<string, string>;
    masked: string[];
    claims: Record<string, Claim>;
    spans: Record<string, Span>;
  }

  /**
   * A row as drawn: the row, its value, the cell its claims and verdicts go
   * in, and, for a range, the hidden line that describes it (a range's
   * names are drawn apart on the strip, so the row is named by its field
   * and described by the range in words).
   */
  interface Drawn {
    readonly row: HTMLElement;
    readonly value: HTMLElement;
    readonly cell: HTMLElement;
    readonly said: HTMLElement | null;
  }

  interface Strip {
    readonly svg: SVGSVGElement;
    readonly band: SVGGElement;
    readonly hatch: string;
    readonly low: number;
    readonly high: number;
    readonly wrap: HTMLElement;
    readonly names: readonly HTMLElement[];
  }

  /** One sound of a row: the notes struck, when and for how long in seconds, and what to light. */
  interface Step {
    readonly midis: readonly number[];
    readonly at: number;
    readonly length: number;
    readonly shapes: readonly Element[];
  }

  type StepOf = (midis: readonly number[], start: number, span: number) => Step;

  const SVG = 'http://www.w3.org/2000/svg';
  /** The keyboard of a range strip: A0 to C8, a white key this many strip units wide. */
  const LOW = 21;
  const HIGH = 108;
  const KEY_W = 10;
  const BLACK = new Set([1, 3, 6, 8, 10]);
  /** The lanes of a range strip, in strip units from the top: the range's bar, a part's band, the keys. */
  const LANE = { bar: 3, barH: 7, band: 14, bandH: 11, keys: 30, height: 74, blackH: 27 };
  const STEPS: Readonly<Record<string, number | undefined>> = {
    C: 0,
    D: 2,
    E: 4,
    F: 5,
    G: 7,
    A: 9,
    B: 11,
  };
  const NAME = /^([A-Ga-g])(#|b|♯|♭)?(-?\d)$/;
  const TAP_MS = 2000;
  const BUBBLE_OUT_MS = 600;
  const LABEL_MS = 400;
  const REVEAL_MS = 500;
  const CLAIM_MS = 900;
  const SINK_MS = 200;
  const ROW_LEAST = 46;
  /** A tap this far outside a row still goes to it; further, it is a tap on the blank. */
  const REACH_PX = 6;
  const NAME_GAP = 8;
  const TEMPO = 96;
  const STAFF_SCALE = 0.92;
  const STAFF_COMPACT = 0.8;
  const STAFF_END = 10;
  /** The two ends of a range, each sounded for this long, one after the other. */
  const END_S = 0.8;
  const END_GAP_S = 0.9;
  const BREATH_S = 0.5;
  const WORDS: Words = {
    part: '这一段',
    sep: '：',
    fits: '够得着',
    low: '太低',
    high: '太高',
    both: '太低也太高',
  };
  const TICK = '<path d="M3 8.5l3.2 3.2L13 4.5"/>';
  const CROSS = '<path d="M4 4l8 8M12 4l-8 8"/>';
  const PLAY = '<path d="M6 3.5v13l11-6.5z"/>';
  const PAUSE = '<path d="M5 4h4v12H5zM11 4h4v12h-4z"/>';
  const ARROWS: Readonly<Record<string, number | undefined>> = { ArrowDown: 1, ArrowUp: -1 };

  const util = LessonComponents.util;
  const { element, text, record } = TeachPaper;
  let cards = 0;

  /** A note's name, as B♭3, Bb3 or F#2, as its MIDI number; none for anything else. */
  const midiOf = (name: string): number | null => {
    const found = NAME.exec(name.trim());
    if (found === null) return null;
    const [, letter = '', sign = '', octave = ''] = found;
    const shift = sign === '#' || sign === '♯' ? 1 : sign === 'b' || sign === '♭' ? -1 : 0;
    return 12 * (Number(octave) + 1) + (STEPS[letter.toUpperCase()] ?? 0) + shift;
  };

  /** A note's name as the card writes it, with ♯ and ♭. */
  const pretty = (name: string): string =>
    name.replace(/^([A-Ga-g])#/, '$1♯').replace(/^([A-Ga-g])b(?=-?\d)/, '$1♭');

  const isBlack = (midi: number): boolean => BLACK.has(midi % 12);

  /** Where a key starts and ends on the strip, in strip units. */
  const keyLeft = (midi: number): number => {
    let whites = 0;
    for (let key = LOW; key < midi; key++) if (!isBlack(key)) whites++;
    return whites * KEY_W - (isBlack(midi) ? 3.2 : 0);
  };
  const keyRight = (midi: number): number => keyLeft(midi) + (isBlack(midi) ? 6.4 : KEY_W);
  const STRIP_W = keyRight(HIGH);

  const shape = <K extends keyof SVGElementTagNameMap>(
    tag: K,
    attributes: Readonly<Record<string, string | number>>,
  ): SVGElementTagNameMap[K] => {
    const made = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attributes)) made.setAttribute(name, String(value));
    return made;
  };

  const rangeOf = (value: unknown): readonly [string, string] | null => {
    const ends = util.list(value).map(text);
    const low = ends.at(0) ?? '';
    const high = ends.at(1) ?? '';
    return midiOf(low) === null || midiOf(high) === null ? null : [low, high];
  };

  const textOrNone = (value: unknown): string | null => {
    const said = text(value);
    return said === '' ? null : said;
  };

  const rowOf = (value: unknown): Row => {
    const row = record(value);
    const field = text(row['field']);
    return {
      field,
      label: text(row['label']) || field,
      text: textOrNone(row['text']),
      abc: textOrNone(row['abc']),
      range: rangeOf(row['range']),
      note: textOrNone(row['note']),
    };
  };

  /** The card the inputs show, with the rows they show. */
  const inputOf = (value: unknown): Input => {
    const input = record(value);
    const entries = record(input['entries']);
    const id = text(input['entry']) || (Object.keys(entries).at(0) ?? '');
    const entry = record(entries[id]);
    const fields = input['fields'];
    const shown = Array.isArray(fields) ? new Set(fields.map(text)) : null;
    const tempo = input['tempo'];
    return {
      head: text(entry['head']),
      tag: text(entry['tag']),
      rows: util
        .list(entry['rows'])
        .map(rowOf)
        .filter((row) => shown === null || shown.has(row.field)),
      tempo: typeof tempo === 'number' && tempo > 0 ? tempo : TEMPO,
      playable: input['playable'] === true,
      compact: input['compact'] === true,
      caption: text(input['caption']),
      words: { ...WORDS, ...TeachPaper.words(input['words']) },
    };
  };

  /** How a row says its value to a screen reader. */
  const valueWords = (row: Row): string => {
    if (row.text !== null) return row.text;
    if (row.range !== null) return `${pretty(row.range[0])} 到 ${pretty(row.range[1])}`;
    return '一段谱';
  };

  /** A grace note leans on its note for half of it, or is crushed in just before it. */
  const graceSteps = (note: TeachNote, at: number, length: number, step: StepOf): Step[] => {
    const grace = note.graces.at(0);
    if (grace === undefined) return [step(note.midis, at, length)];
    if (grace.crushed) {
      return [step([grace.midi], Math.max(0, at - 0.06), 0.06), step(note.midis, at, length)];
    }
    return [step([grace.midi], at, length / 2), step(note.midis, at + length / 2, length / 2)];
  };

  /**
   * How a note sounds, written out the way the ornament cards write it: a
   * trill shakes with the note above, a turn goes above, on, below, on, a
   * mordent flicks to its neighbour, a grace note leans on or is crushed
   * into the note; each in a semiquaver of the beat at most.
   */
  const stepsOf = (note: TeachNote, beat: number): Step[] => {
    const at = note.at * 4 * beat;
    const length = note.length * 4 * beat;
    const unit = Math.min(beat / 4, length / 4);
    const main = note.midis;
    const first = main.at(0) ?? 0;
    const step: StepOf = (midis, start, span) => ({
      midis,
      at: start,
      length: Math.max(0.06, span),
      shapes: note.shapes,
    });
    const ornament = note.ornament ?? '';
    if (ornament === 'trill') {
      const half = unit / 2;
      const shakes = Math.max(0, Math.floor((length - unit) / half));
      const steps = Array.from({ length: shakes }, (_, i) =>
        step([i % 2 === 1 ? note.up : first], at + i * half, half),
      );
      return [...steps, step(main, at + shakes * half, length - shakes * half)];
    }
    if (ornament === 'turn') {
      const quarter = length / 4;
      return [note.up, first, note.down]
        .map((midi, i) => step([midi], at + i * quarter, quarter))
        .concat(step(main, at + 3 * quarter, quarter));
    }
    if (/mordent|pralltriller/.test(ornament)) {
      const other = /upper|prall/.test(ornament) ? note.up : note.down;
      return [
        step([first], at, unit),
        step([other], at + unit, unit),
        step(main, at + 2 * unit, length - 2 * unit),
      ];
    }
    return graceSteps(note, at, length, step);
  };

  class FactCard extends LessonComponents.Base implements LessonComponentInstance {
    private readonly input: Input;
    private readonly lecture: boolean;
    private state: CardState = FactCard.blank();
    private readonly id = `tl-fc${String(++cards)}`;
    private readonly root = element('div', 'tl-fc');
    private readonly card = element('div', 'tl-fc-card tl-sheet tl-grain tl-fold');
    private readonly head = element('div', 'tl-fc-head');
    private readonly word = element('span', 'tl-fc-word');
    private readonly frame = element('div', 'tl-fc-window');
    private readonly list = element('div', 'tl-fc-rows');
    private readonly over = element('div', 'tl-fc-over');
    private readonly play = element('button', 'tl-fc-play');
    private readonly rows = new Map<string, Drawn>();
    private readonly staves = new Map<string, TeachStaff>();
    private readonly strips = new Map<string, Strip>();
    private readonly slide: StageSlide;
    private view: LessonSize | null = null;
    private tapped: string | null = null;
    private sounding: string | null = null;
    private pointed: string | null = null;
    private playing = false;
    private timers: Timer[] = [];
    private tapTimers: Timer[] = [];
    private voices: LessonPianoVoice[] = [];

    private readonly commands: Readonly<Record<string, TeachCommand | undefined>> = {
      'point.highlight': (value) => {
        this.state.held = this.known(value);
        this.apply(true);
      },
      'point.spotlight': (value) => {
        this.state.spot = this.known(value);
        this.apply(true);
      },
      'point.label': (value, hurry) => {
        const known = new Set(this.known(Object.keys(record(value))));
        const labels = Object.entries(TeachPaper.words(value)).filter(([key]) => known.has(key));
        this.state.labels = Object.fromEntries(labels);
        this.apply(true);
        return hurry ? undefined : util.sleep(LABEL_MS);
      },
      'point.clear': () => {
        this.state.held = [];
        this.state.spot = [];
        this.state.labels = {};
        this.apply(true);
      },
      'mask.hide': (value) => {
        this.state.masked = [...new Set([...this.state.masked, ...this.known(value)])];
        this.applyMasks(false);
      },
      'mask.reveal': (value, hurry) => {
        const shown = new Set(this.known(value));
        this.state.masked = this.state.masked.filter((field) => !shown.has(field));
        this.applyMasks(!hurry);
        return hurry ? undefined : util.sleep(REVEAL_MS);
      },
      'claim.check': (value, hurry) => {
        if (!this.claim(record(value))) return undefined;
        this.apply(true);
        return hurry ? undefined : util.sleep(CLAIM_MS);
      },
      'claim.clear': () => {
        this.state.claims = {};
        this.state.spans = {};
        this.apply(true);
      },
    };

    readonly call = TeachPaper.commands('fact-card', this.commands);

    constructor(holder: HTMLElement, input: unknown, environment: LessonComponentEnvironment) {
      super();
      this.input = inputOf(input);
      this.lecture = environment['mode'] !== 'practice';
      this.slide = StageGlass.slide(this.frame, this.list, 'y', false);
      this.build(holder);
      this.listen();
    }

    private static blank(): CardState {
      return { held: [], spot: [], labels: {}, masked: [], claims: {}, spans: {} };
    }

    override fit(view: LessonSize | null): null {
      this.view = TeachPaper.view(view);
      this.card.style.maxWidth =
        this.view === null ? '' : `${String(Math.floor(this.view.width))}px`;
      this.reslide();
      this.placeNames();
      return null;
    }

    override getState(): CardState {
      return util.clone(this.state);
    }

    override setState(state: unknown): void {
      this.stop();
      this.clearTap();
      // A state is one getState gave, kept by the player; what it leaves out starts blank.
      this.state = { ...FactCard.blank(), ...util.clone(record(state)) };
      TeachPaper.hold(this.root);
      this.applyMasks(false);
      this.apply(false);
    }

    override stop(): void {
      for (const timer of this.timers) clearTimeout(timer);
      this.timers = [];
      for (const voice of this.voices) voice.stop();
      this.voices = [];
      for (const lit of this.card.querySelectorAll('.tl-fc-sounding')) {
        lit.classList.remove('tl-fc-sounding');
      }
      this.sounding = null;
      this.playing = false;
      this.playIcon();
      this.apply(false);
    }

    /** The fields of a list the card shows, the name included. */
    private known(value: unknown): string[] {
      return util
        .list<unknown>(value)
        .map(text)
        .filter((field) => field === 'head' || this.rows.has(field));
    }

    /** Pins a claim or lays a span from a claim.check; whether it named a row it fits. */
    private claim(value: Readonly<Record<string, unknown>>): boolean {
      const field = text(value['field']);
      if (!this.rows.has(field)) return false;
      const low = text(value['low']);
      const high = text(value['high']);
      if (low === '' && high === '') {
        this.state.claims[field] = { text: text(value['text']), holds: value['holds'] === true };
      } else if (this.strips.has(field) && midiOf(low) !== null && midiOf(high) !== null) {
        this.state.spans[field] = { low, high };
      } else {
        return false;
      }
      this.pointed = field;
      return true;
    }

    // ---------- Drawing ----------

    private build(holder: HTMLElement): void {
      this.root.classList.toggle('tl-fc-compact', this.input.compact);
      this.head.tabIndex = -1;
      this.head.append(element('span', 'tl-fc-tag', this.input.tag));
      TeachPaper.write(this.word, this.input.head);
      this.head.append(this.word);
      this.card.append(this.head);
      this.input.rows.forEach((row, index) => {
        this.list.append(this.row(row, index));
      });
      this.frame.append(this.list);
      this.card.append(this.frame, this.over);
      this.buildPlay();
      this.root.append(this.card);
      if (this.input.caption !== '') {
        this.root.append(element('p', 'tl-fc-caption', this.input.caption));
      }
      TeachPaper.mount(holder, this.root);
      this.applyMasks(false);
      this.apply(false);
      this.placeNames();
      requestAnimationFrame(() => {
        this.placeNames();
      });
    }

    private row(row: Row, index: number): HTMLElement {
      const made = element('div', row.range === null ? 'tl-fc-row' : 'tl-fc-row tl-fc-wide');
      made.dataset['field'] = row.field;
      made.tabIndex = index === 0 ? 0 : -1;
      made.setAttribute('role', 'button');
      const label = element('span', 'tl-fc-label');
      label.append(element('span', 'tl-fc-ltext', row.label));
      const cell = element('div', 'tl-fc-cell');
      const value = element('div', 'tl-fc-val');
      if (row.text !== null) {
        const words = element('span', 'tl-fc-text');
        TeachPaper.write(words, row.text);
        value.append(words);
      }
      if (row.abc !== null) this.drawStaff(row.field, row.abc, value);
      if (row.range !== null) this.drawRange(row.field, row.range, value);
      cell.append(value);
      made.append(label, cell);
      const said = row.range === null ? null : this.describe(made, index);
      this.rows.set(row.field, { row: made, value, cell, said });
      return made;
    }

    /** The hidden line a row is described by. */
    private describe(row: HTMLElement, index: number): HTMLElement {
      const said = element('span');
      said.hidden = true;
      said.id = `${this.id}-said-${String(index)}`;
      row.setAttribute('aria-describedby', said.id);
      row.append(said);
      return said;
    }

    /** A row's ABC on a short stave cropped to what is drawn, at one scale on every card. */
    private drawStaff(field: string, abc: string, value: HTMLElement): void {
      const holder = element('div', 'tl-fc-staff');
      value.append(holder);
      const staff = TeachPaper.staff(holder, abc);
      if (staff === null) return;
      const width = Math.ceil(staff.right + STAFF_END);
      const scale = this.input.compact ? STAFF_COMPACT : STAFF_SCALE;
      staff.svg.setAttribute(
        'viewBox',
        `0 ${String(staff.top)} ${String(width)} ${String(staff.height)}`,
      );
      staff.svg.style.width = `${(width * scale).toFixed(1)}px`;
      this.staves.set(field, staff);
    }

    /**
     * The range strip: the range lit on the keyboard, its lowest and highest
     * notes named above, every C marked below. The names and marks are for
     * the eye; the row's description says the range to a screen reader.
     */
    private drawRange(field: string, range: readonly [string, string], value: HTMLElement): void {
      const low = midiOf(range[0]) ?? LOW;
      const high = midiOf(range[1]) ?? HIGH;
      const hatch = `${this.id}-${String(this.strips.size)}-hatch`;
      const wrap = element('div', 'tl-fc-range');
      const svg = shape('svg', { viewBox: `0 0 ${String(STRIP_W)} ${String(LANE.height)}` });
      svg.setAttribute('aria-hidden', 'true');
      svg.append(this.hatchOf(hatch));
      const bar = { x: keyLeft(low), y: LANE.bar, width: keyRight(high) - keyLeft(low) };
      for (const glow of ['tl-fc-bar tl-fc-glow', 'tl-fc-bar']) {
        svg.append(shape('rect', { class: glow, ...bar, height: LANE.barH, rx: 3.5 }));
      }
      const band = shape('g', { class: 'tl-fc-bands' });
      svg.append(band, ...this.keys(low, high));
      wrap.append(svg);
      const names = range.map((name, i) => {
        const named = element('span', 'tl-fc-name');
        named.setAttribute('aria-hidden', 'true');
        TeachPaper.write(named, pretty(name));
        const midi = i === 0 ? low : high;
        named.dataset['x'] = String((keyLeft(midi) + keyRight(midi)) / 2 / STRIP_W);
        return named;
      });
      wrap.append(...names, ...this.ticks());
      value.append(wrap);
      this.strips.set(field, { svg, band, hatch, low, high, wrap, names });
    }

    /** The hatching laid over the notes a part needs that the instrument cannot reach. */
    private hatchOf(id: string): SVGDefsElement {
      const defs = shape('defs', {});
      const pattern = shape('pattern', {
        id,
        width: 5,
        height: 5,
        patternUnits: 'userSpaceOnUse',
        patternTransform: 'rotate(45)',
      });
      pattern.append(
        shape('rect', { class: 'tl-fc-hatch', width: 5, height: 5 }),
        shape('line', { class: 'tl-fc-hatch-line', x1: 0, y1: 0, x2: 0, y2: 5 }),
      );
      defs.append(pattern);
      return defs;
    }

    /** The keys from A0 to C8, the black ones over the white, those in the range lit. */
    private keys(low: number, high: number): SVGRectElement[] {
      const whites: SVGRectElement[] = [];
      const blacks: SVGRectElement[] = [];
      for (let midi = LOW; midi <= HIGH; midi++) {
        const inside = midi >= low && midi <= high ? ' tl-fc-in' : '';
        const black = isBlack(midi);
        const key = shape('rect', {
          class: `${black ? 'tl-fc-bk' : 'tl-fc-wk'}${inside}`,
          x: keyLeft(midi),
          y: LANE.keys,
          width: black ? 6.4 : KEY_W,
          height: black ? LANE.blackH : LANE.height - LANE.keys,
          rx: black ? 1 : 1.2,
        });
        key.dataset['midi'] = String(midi);
        (black ? blacks : whites).push(key);
      }
      return [...whites, ...blacks];
    }

    /** Every C marked under the strip; the stylesheet draws its name, a mark for the eye only. */
    private ticks(): HTMLElement[] {
      const ticks: HTMLElement[] = [];
      for (let midi = 24; midi <= HIGH; midi += 12) {
        const tick = element('span', 'tl-fc-tick');
        tick.dataset['c'] = `C${String(midi / 12 - 1)}`;
        tick.setAttribute('aria-hidden', 'true');
        tick.style.left = `${(((keyLeft(midi) + KEY_W / 2) / STRIP_W) * 100).toFixed(2)}%`;
        ticks.push(tick);
      }
      return ticks;
    }

    /** The two names of a range sit over their keys, pushed apart where they would touch and kept inside the strip. */
    private placeNames(): void {
      for (const strip of this.strips.values()) {
        const full = strip.wrap.clientWidth;
        const places = strip.names.map((name) => {
          const width = name.offsetWidth;
          const middle = Number(name.dataset['x']) * full;
          return { name, width, x: Math.max(0, Math.min(full - width, middle - width / 2)) };
        });
        const a = places.at(0);
        const b = places.at(1);
        if (full === 0 || a === undefined || b === undefined) continue;
        if (a.x + a.width + NAME_GAP > b.x) {
          const middle = (a.x + a.width + b.x) / 2;
          a.x = Math.max(0, middle - NAME_GAP / 2 - a.width);
          b.x = Math.min(full - b.width, a.x + a.width + NAME_GAP);
        }
        for (const place of [a, b]) place.name.style.left = `${place.x.toFixed(1)}px`;
      }
    }

    private buildPlay(): void {
      const sounds = this.input.rows.some((row) => this.sounds(row));
      const playable = this.input.playable && this.lecture && sounds;
      this.card.classList.toggle('tl-fc-has-play', playable);
      if (!playable) return;
      this.play.type = 'button';
      this.play.addEventListener('click', (event) => {
        event.stopPropagation();
        if (this.playing) this.stop();
        else this.playAll();
      });
      this.playIcon();
      this.card.append(this.play);
    }

    private playIcon(): void {
      TeachPaper.drawing(this.play, this.playing ? PAUSE : PLAY, '0 0 20 20');
      this.play.setAttribute('aria-label', this.playing ? '停止' : '播放');
    }

    // ---------- Sliding rows ----------

    /** Within a view, the rows slide under the name when they are taller than the room left for them. */
    private reslide(): void {
      const room = this.roomForRows();
      const sliding = room !== null && this.list.offsetHeight > room + 1;
      this.card.classList.toggle('tl-fc-sliding', sliding);
      this.frame.style.height = sliding ? `${String(Math.max(ROW_LEAST, room))}px` : '';
      this.slide.moveTo(sliding ? this.slide.offset : 0, false);
      this.follow(false);
    }

    /** The height the rows may take under the name in the view; none without a view. */
    private roomForRows(): number | null {
      if (this.view === null) return null;
      const card = getComputedStyle(this.card);
      const padding = Number.parseFloat(card.paddingTop) + Number.parseFloat(card.paddingBottom);
      const margin = Number.parseFloat(getComputedStyle(this.head).marginBottom);
      const caption = this.root.querySelector<HTMLElement>('.tl-fc-caption');
      const below = caption === null ? 0 : caption.offsetHeight + 10;
      return Math.floor(this.view.height - padding - this.head.offsetHeight - margin - below);
    }

    /** What is pointed at: the row a tap lit, the one sounding, the lit rows, the spotlight, or the row a claim last marked. */
    private focusFields(): string[] {
      const one = this.tapped ?? this.sounding;
      let fields: string[] = [];
      if (one !== null) fields = [one];
      else if (this.state.held.length > 0) fields = this.state.held;
      else if (this.state.spot.length > 0) fields = this.state.spot;
      else if (this.pointed !== null) fields = [this.pointed];
      return fields.filter((field) => this.rows.has(field));
    }

    /** Slides the rows so what is pointed at is in view: centred when it fits, from its top when not. */
    private follow(animated: boolean): void {
      const shown = this.focusFields().flatMap((field) => this.rows.get(field)?.row ?? []);
      if (shown.length === 0 || this.slide.room() >= 0) return;
      const top = Math.min(...shown.map((row) => row.offsetTop));
      const bottom = Math.max(...shown.map((row) => row.offsetTop + row.offsetHeight));
      const room = this.frame.clientHeight;
      const start = bottom - top <= room ? (top + bottom) / 2 - room / 2 : top;
      this.slide.moveTo(-start, animated);
    }

    // ---------- Marks ----------

    /** Covers or uncovers the name and each value as the state says; what is under a lifted cover inks in when animated. */
    private applyMasks(animated: boolean): void {
      const masked = new Set(this.state.masked);
      TeachPaper.cover(this.word, masked.has('head'), animated);
      this.head.setAttribute('aria-label', masked.has('head') ? '名称还遮着' : this.input.head);
      for (const row of this.input.rows) {
        const drawn = this.rows.get(row.field);
        if (drawn === undefined) continue;
        TeachPaper.cover(drawn.value, masked.has(row.field), animated);
        const said = masked.has(row.field) ? '还遮着' : valueWords(row);
        if (drawn.said === null) drawn.row.setAttribute('aria-label', `${row.label}：${said}`);
        else drawn.said.textContent = said;
      }
    }

    /**
     * Draws the marks the state holds on the card: lit rows (the held ones,
     * the one a tap lit, the one sounding), the spotlight, letters, claims
     * and spans. Marks already drawn stay, so each comes in only once;
     * sliding rows bring what is pointed at into view.
     */
    private apply(animated: boolean): void {
      const lit = new Set([...this.state.held, this.tapped, this.sounding]);
      const spot = this.state.spot;
      this.head.classList.toggle('tl-lit', lit.has('head'));
      this.head.classList.toggle('tl-dim', spot.length > 0 && !spot.includes('head'));
      for (const [field, drawn] of this.rows) {
        drawn.row.classList.toggle('tl-lit', lit.has(field));
        drawn.row.classList.toggle('tl-dim', spot.length > 0 && !spot.includes(field));
        this.badge(drawn.row, this.state.labels[field] ?? null, animated);
        this.pin(drawn.cell, this.state.claims[field] ?? null, animated);
        this.drawSpan(field, drawn.cell, this.state.spans[field] ?? null);
      }
      this.follow(animated && !TeachPaper.still());
    }

    /** A letter before a field's name, so nothing is covered. */
    private badge(row: HTMLElement, letter: string | null, animated: boolean): void {
      const label = row.querySelector('.tl-fc-label');
      const old = label?.querySelector('.tl-fc-badge') ?? null;
      if (label === null || (old?.textContent ?? null) === letter) return;
      old?.remove();
      if (letter === null) return;
      const made = element('span', 'tl-badge tl-fc-badge', letter);
      if (animated) made.classList.add('tl-pop');
      made.setAttribute('aria-hidden', 'true');
      label.prepend(made);
    }

    /** A claim beside a row, drawn again only when it changed. */
    private pin(cell: HTMLElement, claim: Claim | null, animated: boolean): void {
      const old = cell.querySelector<HTMLElement>('.tl-fc-claim');
      const sign = claim === null ? null : `${claim.text}|${String(claim.holds)}`;
      if ((old?.dataset['sign'] ?? null) === sign) return;
      old?.remove();
      if (claim !== null) cell.append(this.claimOf(claim, animated));
    }

    /** A claim: ticked in the accent when it holds, struck through and crossed in the wrong colour when not. */
    private claimOf(claim: Claim, animated: boolean): HTMLElement {
      const made = element('span', `tl-fc-claim ${claim.holds ? 'tl-fc-holds' : 'tl-fc-fails'}`);
      if (animated) made.classList.add('tl-pop');
      made.dataset['sign'] = `${claim.text}|${String(claim.holds)}`;
      const words = element(claim.holds ? 'span' : 's');
      TeachPaper.write(words, claim.text);
      const mark = element('span', 'tl-fc-mark');
      TeachPaper.drawing(mark, claim.holds ? TICK : CROSS, '0 0 16 16');
      made.append(words, mark);
      made.setAttribute('aria-label', `说法“${claim.text}”${claim.holds ? '对' : '不对'}`);
      return made;
    }

    /** A part's range over a range strip: a dashed band, what lies beyond the instrument hatched, and a verdict under the strip. */
    private drawSpan(field: string, cell: HTMLElement, span: Span | null): void {
      const strip = this.strips.get(field);
      if (strip === undefined) return;
      const old = cell.querySelector<HTMLElement>('.tl-fc-verdict');
      const sign = span === null ? null : `${span.low}|${span.high}`;
      if ((old?.dataset['sign'] ?? null) === sign) return;
      old?.remove();
      strip.band.replaceChildren();
      if (span === null) return;
      const low = midiOf(span.low) ?? strip.low;
      const high = midiOf(span.high) ?? strip.high;
      strip.band.append(...this.band(strip, low, high));
      cell.append(this.verdict(span, low < strip.low, high > strip.high));
    }

    private band(strip: Strip, low: number, high: number): SVGRectElement[] {
      const x1 = keyLeft(low);
      const x2 = keyRight(high);
      const lane = { y: LANE.band, height: LANE.bandH, rx: 2.5 };
      const fill = `url(#${strip.hatch})`;
      const shapes = [shape('rect', { class: 'tl-fc-part', x: x1, width: x2 - x1, ...lane })];
      if (low < strip.low) {
        const end = Math.min(x2, keyLeft(strip.low));
        shapes.push(
          shape('rect', { class: 'tl-fc-beyond', x: x1, width: end - x1, fill, ...lane }),
        );
      }
      if (high > strip.high) {
        const from = Math.max(x1, keyRight(strip.high));
        shapes.push(
          shape('rect', { class: 'tl-fc-beyond', x: from, width: x2 - from, fill, ...lane }),
        );
      }
      return shapes;
    }

    /** The line under a strip: "<part> <low>–<high><sep><verdict>" in the card's words. */
    private verdict(span: Span, below: boolean, above: boolean): HTMLElement {
      const fits = !below && !above;
      const words = this.input.words;
      let verdict = words.fits;
      if (below && above) verdict = words.both;
      else if (below) verdict = words.low;
      else if (above) verdict = words.high;
      const line = element('span', `tl-fc-verdict ${fits ? 'tl-fc-holds' : 'tl-fc-fails'}`);
      line.dataset['sign'] = `${span.low}|${span.high}`;
      const mark = element('span', 'tl-fc-mark');
      TeachPaper.drawing(mark, fits ? TICK : CROSS, '0 0 16 16');
      const said = element('span');
      const part = `${pretty(span.low)}–${pretty(span.high)}`;
      TeachPaper.write(said, `${words.part} ${part}${words.sep}${verdict}`);
      line.append(mark, said);
      return line;
    }

    // ---------- The child ----------

    private listen(): void {
      this.card.addEventListener('click', (event) => {
        this.click(event);
      });
      TeachPaper.keyboard(this.root, (event) => {
        this.key(event);
      });
    }

    /** What a press at a point lands on: the name, the row nearest it (inside the window), or the blank. */
    private targetAt(x: number, y: number): string | null {
      if (y <= this.head.getBoundingClientRect().bottom + 2) return 'head';
      const frame = this.frame.getBoundingClientRect();
      if (y < frame.top || y > frame.bottom) return null;
      const rows = [...this.rows.values()].map((drawn) => drawn.row);
      return TeachPaper.nearest(rows, x, y, REACH_PX)?.dataset['field'] ?? null;
    }

    private click(event: MouseEvent): void {
      if (!this.lecture) return;
      const target = this.targetAt(event.clientX, event.clientY);
      if (target === 'head') this.lightHead();
      else if (target !== null) this.tap(target, event);
    }

    private key(event: KeyboardEvent): void {
      const current =
        event.target instanceof Element ? event.target.closest<HTMLElement>('.tl-fc-row') : null;
      if (current === null) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (this.lecture) this.tap(current.dataset['field'] ?? '', null);
        return;
      }
      const step = ARROWS[event.key];
      if (step === undefined) return;
      event.preventDefault();
      this.move(current, step);
    }

    /** The keyboard moves to the row above or below, the rows sliding to keep it in view. */
    private move(current: HTMLElement, step: number): void {
      const rows = [...this.rows.values()].map((drawn) => drawn.row);
      const index = rows.indexOf(current);
      const next = rows.at(Math.max(0, Math.min(rows.length - 1, index + step)));
      if (next === undefined || next === current) return;
      current.tabIndex = -1;
      next.tabIndex = 0;
      next.focus({ preventScroll: true });
      this.pointed = next.dataset['field'] ?? null;
      this.follow(true);
    }

    /** A tap on the name lights it for a moment. */
    private lightHead(): void {
      this.clearTap();
      this.tapped = 'head';
      this.apply(true);
      this.tapTimers.push(
        setTimeout(() => {
          this.tapped = null;
          this.apply(true);
        }, TAP_MS),
      );
    }

    /** A tap on a row lights it for a moment, sounds it and shows its note; a covered row only lights. */
    private tap(field: string, event: MouseEvent | null): void {
      const row = this.input.rows.find((one) => one.field === field);
      const drawn = this.rows.get(field);
      if (row === undefined || drawn === undefined) return;
      this.clearTap();
      this.tapped = field;
      TeachPaper.sink(drawn.row, SINK_MS);
      if (event !== null) TeachPaper.ripple(this.over, event.clientX, event.clientY);
      this.apply(true);
      if (!this.state.masked.includes(field)) this.tell(row, drawn);
      this.emit({ name: 'point.tap', item: field });
      this.tapTimers.push(
        setTimeout(() => {
          this.tapped = null;
          for (const bubble of this.over.querySelectorAll('.tl-fc-bubble')) {
            bubble.classList.add('tl-fc-out');
          }
          this.apply(true);
        }, TAP_MS),
      );
    }

    /** A tapped row sounds and shows its note. */
    private tell(row: Row, drawn: Drawn): void {
      if (this.sounds(row)) {
        this.stop();
        this.sound(row, 0);
      }
      if (row.note !== null) this.bubble(drawn, row.note);
    }

    private clearTap(): void {
      for (const timer of this.tapTimers) clearTimeout(timer);
      this.tapTimers = [];
      this.tapped = null;
      for (const bubble of this.over.querySelectorAll('.tl-fc-bubble')) bubble.remove();
    }

    /** A note in a dark bubble under a row (over it with no room below), pointing at the row's value and kept inside the card. */
    private bubble(drawn: Drawn, note: string): void {
      const bubble = element('div', 'tl-fc-bubble');
      TeachPaper.write(bubble, note);
      this.over.append(bubble);
      const { row, value } = drawn;
      const top = this.frame.offsetTop + row.offsetTop + this.slide.offset;
      const bottom = top + row.offsetHeight;
      const width = bubble.offsetWidth;
      const height = bubble.offsetHeight;
      const point = this.frame.offsetLeft + row.offsetLeft + value.offsetLeft;
      const middle = point + Math.min(value.offsetWidth, 160) / 2;
      const below = bottom + height + 10 <= this.card.clientHeight;
      bubble.classList.add(below ? 'tl-fc-below' : 'tl-fc-above');
      const left = Math.max(10, Math.min(this.card.clientWidth - 10 - width, middle - width / 2));
      const tip = Math.max(12, Math.min(width - 12, middle - left));
      bubble.style.left = `${left.toFixed(1)}px`;
      bubble.style.top = `${(below ? bottom + 4 : top - height - 4).toFixed(1)}px`;
      bubble.style.setProperty('--tl-fc-at', `${tip.toFixed(1)}px`);
      this.tapTimers.push(
        setTimeout(() => {
          bubble.remove();
        }, TAP_MS + BUBBLE_OUT_MS),
      );
    }

    // ---------- Sound ----------

    /** Whether a row sounds: a range, or a stave with notes; in a lecture only. */
    private sounds(row: Row): boolean {
      if (!this.lecture) return false;
      return row.range !== null || (this.staves.get(row.field)?.notes.length ?? 0) > 0;
    }

    /** Sounds a row from a delay in seconds, lighting what sounds; how long it lasts. */
    private sound(row: Row, delay: number): number {
      const strip = this.strips.get(row.field);
      if (strip !== undefined) {
        [strip.low, strip.high].forEach((midi, i) => {
          const key = strip.svg.querySelector(`[data-midi="${String(midi)}"]`);
          this.strike({
            midis: [midi],
            at: delay + i * END_GAP_S,
            length: END_S,
            shapes: key === null ? [] : [key],
          });
        });
        return END_GAP_S + END_S;
      }
      const beat = 60 / this.input.tempo;
      let end = 0;
      for (const note of this.staves.get(row.field)?.notes ?? []) {
        for (const step of stepsOf(note, beat)) this.strike({ ...step, at: delay + step.at });
        end = Math.max(end, (note.at + note.length) * 4 * beat);
      }
      return end + 0.3;
    }

    /** Plays one step on the piano and lights its shapes while it sounds. */
    private strike(step: Step): void {
      for (const midi of step.midis) this.voices.push(Piano.play(midi, step.at, step.length, 0.6));
      const light = (on: boolean) => {
        for (const lit of step.shapes) lit.classList.toggle('tl-fc-sounding', on);
      };
      this.timers.push(
        setTimeout(() => {
          light(true);
        }, step.at * 1000),
        setTimeout(
          () => {
            light(false);
          },
          (step.at + step.length) * 1000 - 20,
        ),
      );
    }

    /** Sounds every row that sounds and is not covered, top to bottom, with a breath between, lighting each as it plays. */
    private playAll(): void {
      this.stop();
      let at = 0;
      for (const row of this.input.rows) {
        if (!this.sounds(row) || this.state.masked.includes(row.field)) continue;
        const start = at;
        this.timers.push(
          setTimeout(() => {
            this.sounding = row.field;
            this.apply(true);
          }, start * 1000),
        );
        at += this.sound(row, start) + BREATH_S;
      }
      this.timers.push(
        setTimeout(() => {
          this.stop();
        }, at * 1000),
      );
      this.playing = true;
      this.playIcon();
    }
  }

  LessonComponents.register('fact-card', {
    interfaces: ['point', 'mask', 'claim'],
    create: (host, input, environment) => new FactCard(host, input, environment),
  });
}
