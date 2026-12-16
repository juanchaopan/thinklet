// Choice: answers by ticking, as on an exam paper. Either a set of options,
// each a paper tile with a tick box (one or several may be picked), or a
// row of boxes under a score, each ticked or crossed. The child's marks are
// drawn in ink; what the workflow lights or confirms is in the accent, what
// is wrong in the wrong colour with a dashed edge and a cross, an option
// ruled out has a rule through it. It does not know the answer: the
// workflow tells it what is right or wrong. The look comes from the teach
// paper; every colour is a theme constant.
//
// Options stand in a grid of up to MAX_ROW in a row, as many as fit at the
// tiles' own widths in the component's pixels (so the stage's scaling does
// not change the count), else two, else one; options with staves may stand
// two in a row with their staves drawn shorter (down to STAFF_LEAST of
// their length). Given a view (fit) the grid is too tall for, the options
// stand in one row inside a window as wide as the choice: the option in
// question (spotlit, else lit, else picked, else the first) stands in the
// middle, the ones beside it fade toward the window's edges, and the row
// slides to another option when the workflow points at it, when the child
// drags it, or when the keyboard moves to it. A row of boxes spreads
// evenly under the score and is not changed by a view.
//
// An option's part is words ({text}), a term in italic ({term}) or a short
// stave ({abc}); with `signs` only the accidentals of the stave's notes are
// drawn, each at its note's line or space, with no note heads and no
// ledger lines, and nothing sounds: a key signature written sign by sign,
// so a wrongly placed one shows as an exam paper shows it. In a lecture an
// option with notes sounds them on the piano when the child ticks it; in a
// practice nothing sounds, so the sound gives nothing away.
//
// A box turns tick, then cross, then empty, one tap each, so a cross is
// reached through a tick: in a lecture, which judges each answer as it
// comes, a box's mark is given only once it has stood for SETTLE_MS
// without another tap; in a practice, which judges only what is handed in,
// every mark is given at once. Once a box is judged, the right mark may be
// shown under it (answer.reveal), drawn like the child's but in the accent.
//
// Inputs: shape ('list' | 'marks'), tag, prompt (parts), options
// ([{id, parts, name}]), pick, boxes, labels ({key: words} on options or
// boxes from the start, as a paper prints what each box answers for),
// tempo. Interfaces: answer, point, strike, positions.
//   answer.clear {item, value}   clears that box, or every tick
//   answer.check {item, value}, right   marks the answer right or wrong
//   answer.demo {item, value}    ticks for the child
//   answer.lock on               nothing can be ticked while locked
//   answer.reveal {item, value}  an option confirmed without a tick, or the
//                                right mark under a box
//   point.spotlight / highlight / label / clear, strike [keys]
//   positions.rect key           an option's or a box's place on screen
// Events: answer.given {item, value}, answer.taken {item, value}; an
// option's item is null and its value its id, a box's item is its index.
// State: {selected, values, struck, checks, highlight, spotlight, labels,
// shown, locked}.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  type Mark = 'tick' | 'cross';
  type Timer = ReturnType<typeof setTimeout>;
  type Tune = ReturnType<typeof ABCJS.renderAbc>[number];
  type VoiceItem = import('abcjs').VoiceItem;
  type Signs = Partial<Record<string, string>>;

  interface Part {
    readonly words: string;
    readonly term: boolean;
    readonly abc: string | null;
    readonly signs: boolean;
  }

  interface Option {
    readonly id: string;
    readonly parts: readonly Part[];
    readonly name: string;
  }

  interface Input {
    readonly list: boolean;
    readonly tag: string;
    readonly prompt: readonly Part[];
    readonly options: readonly Option[];
    readonly pick: number;
    readonly boxes: number;
    readonly labels: Readonly<Record<string, string>>;
    readonly tempo: number;
  }

  /** A note of a stave: its onset and length in whole notes, what is drawn of it, and its pitches. */
  interface Note {
    readonly at: number;
    readonly length: number;
    readonly shapes: readonly Element[];
    readonly midis: readonly number[];
  }

  interface Staff {
    readonly svg: SVGSVGElement;
    readonly width: number;
    readonly top: number;
    readonly height: number;
    readonly notes: readonly Note[];
  }

  interface ChoiceState {
    selected: string[];
    values: Array<Mark | null>;
    struck: string[];
    checks: Partial<Record<string, boolean>>;
    highlight: string[];
    spotlight: string[];
    labels: Partial<Record<string, string>>;
    shown: Partial<Record<string, Mark>>;
    locked: boolean;
  }

  /** What is drawn on an option or a box, so only what changed is drawn again. */
  interface Look {
    readonly ink: Mark | null;
    readonly seal: TeachSeal | null;
    readonly badge: string | null;
    readonly shown: Mark | null;
  }

  /** A press on the row of options, and whether it turned into a drag. */
  interface Press {
    readonly x: number;
    readonly y: number;
    readonly id: number;
    readonly base: number;
    readonly scale: number;
    moved: boolean;
  }

  const SVG = 'http://www.w3.org/2000/svg';
  const GAP = 12;
  const MAX_ROW = 4;
  /** A press between two options goes to the nearer one; further than this from every one it is a press on the blank. */
  const REACH_PX = 8;
  const MARK_REACH_PX = 30;
  /** In one row an option takes at most this share of the window, so the ones beside it show; and at least this many pixels. */
  const ROW_SHARE = 0.72;
  const ROW_MIN_PX = 120;
  /** A press that moves this far sideways drags the row instead of pressing. */
  const DRAG_PX = 6;
  const STAFF_SCALE = 0.8;
  const STAFF_LEAST = 0.7;
  const SETTLE_MS = 900;
  const STRIKE_MS = 600;
  const DEMO_MS = 500;
  const SINK_MS = 180;
  const ERASE_MS = 200;
  const TEMPO = 96;
  const LETTERS = 'CDEFGAB';
  const STEPS: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const SHIFTS: Readonly<Record<string, number>> = {
    sharp: 1,
    flat: -1,
    natural: 0,
    dblsharp: 2,
    dblflat: -2,
  };
  /** The child's marks, drawn like a pen stroke inside a 36-unit box. */
  const INK: Readonly<Record<Mark, readonly string[]>> = {
    tick: ['M7.5 19.5C10 21.2 12.3 23.8 14.2 27C18.2 18.6 23 12.2 30 6.2'],
    cross: ['M9.5 9.2C15 14.8 20.6 20.8 26.8 27', 'M27 9C21 14.8 15.2 20.8 9.2 27.2'],
  };
  const MARK_WORDS: Readonly<Record<Mark, string>> = { tick: '打勾', cross: '打叉' };
  /** What a stave of signs leaves out: the notes and their ledger lines. */
  const NOT_SIGNS = '.abcjs-notehead, .abcjs-ledger, .abcjs-stem, .abcjs-flag';
  const STAVE_LINES = / abcjs-staff | abcjs-top-line /;
  const OFF_SCREEN = 'position: absolute; left: -9999px; top: 0; width: 700px; visibility: hidden';

  const util = LessonComponents.util;
  const { element, text, record, words: wordsOf } = TeachPaper;

  const isMark = (value: unknown): value is Mark => value === 'tick' || value === 'cross';

  const partOf = (value: unknown): Part => {
    const part = record(value);
    const abc = part['abc'];
    return {
      words: text(part['term'] ?? part['text']),
      term: part['term'] !== undefined,
      abc: typeof abc === 'string' ? abc : null,
      signs: part['signs'] === true,
    };
  };

  const optionOf = (value: unknown): Option => {
    const option = record(value);
    return {
      id: text(option['id']),
      parts: util.list(option['parts']).map(partOf),
      name: text(option['name']),
    };
  };

  const whole = (value: unknown, least: number, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.max(least, Math.floor(value))
      : fallback;

  const inputOf = (value: unknown): Input => {
    const input = record(value);
    return {
      list: input['shape'] !== 'marks',
      tag: text(input['tag']),
      prompt: util.list(input['prompt']).map(partOf),
      options: util.list(input['options']).map(optionOf),
      pick: whole(input['pick'], 1, 1),
      boxes: whole(input['boxes'], 0, 0),
      labels: wordsOf(input['labels']),
      tempo: whole(input['tempo'], 1, TEMPO),
    };
  };

  /** Parts in words, a stave as a note sign: for screen readers. */
  const said = (parts: readonly Part[], joiner: string): string =>
    parts.map((part) => (part.abc === null ? part.words : '♪')).join(joiner);

  /** A part's ABC as a whole tune: its header lines with a default length, K: last, then the music. */
  const tuneOf = (abc: string): string => {
    const head: string[] = [];
    const body: string[] = [];
    let key = 'K:C';
    for (const line of abc.split('\n')) {
      if (line.startsWith('K:')) key = line;
      else if (/^[A-Za-z]:/.test(line)) head.push(line);
      else body.push(line);
    }
    if (!head.some((line) => line.startsWith('L:'))) head.push('L:1/4');
    return ['X:1', ...head, key, ...body].join('\n');
  };

  /** The accidentals a tune's key signature gives each letter. */
  const keyOf = (tune: Tune): Signs => {
    const key: Signs = {};
    try {
      for (const sign of util.list<unknown>(tune.getKeySignature().accidentals)) {
        const { note, acc } = record(sign);
        key[text(note).toUpperCase()] = text(acc);
      }
    } catch {
      // A tune without a key signature leaves every letter as it is.
    }
    return key;
  };

  /** A pitch as a MIDI number, the bar's accidentals and the key signature applied; an accidental is kept for the bar. */
  const midiOf = (
    pitch: { pitch: number; accidental?: string },
    bar: Signs,
    key: Readonly<Signs>,
  ): number => {
    const letter = LETTERS.charAt(((pitch.pitch % 7) + 7) % 7);
    const slot = `${letter}${pitch.pitch}`;
    if (pitch.accidental !== undefined) bar[slot] = pitch.accidental;
    const accidental = pitch.accidental ?? bar[slot] ?? key[letter] ?? '';
    const octave = 60 + 12 * Math.floor(pitch.pitch / 7);
    return octave + (STEPS[letter] ?? 0) + (SHIFTS[accidental] ?? 0);
  };

  /** What the library drew of a note, to light while it sounds. */
  const shapesOf = (item: unknown): Element[] => {
    const drawn = record(record(item)['abselem'])['elemset'];
    return util.list(drawn).filter((shape): shape is Element => shape instanceof Element);
  };

  /** The notes of one line of a tune, each with its onset after `from`; returns where the line ends. */
  const lineNotes = (
    items: readonly VoiceItem[],
    from: number,
    key: Readonly<Signs>,
    into: Note[],
  ): number => {
    let at = from;
    let bar: Signs = {};
    for (const item of items) {
      if (item.el_type === 'bar') bar = {};
      if (item.el_type !== 'note') continue;
      const pitches = item.rest === undefined ? (item.pitches ?? []) : [];
      if (pitches.length > 0) {
        const midis = pitches.map((pitch) => midiOf(pitch, bar, key));
        into.push({ at, length: item.duration, shapes: shapesOf(item), midis });
      }
      at += item.duration;
    }
    return at;
  };

  /** A tune's notes in order, with their onsets and pitches. */
  const notesOf = (tune: Tune | undefined): Note[] => {
    if (tune === undefined) return [];
    const key = keyOf(tune);
    const notes: Note[] = [];
    let at = 0;
    for (const line of tune.lines) {
      at = lineNotes(line.staff?.at(0)?.voices?.at(0) ?? [], at, key, notes);
    }
    return notes;
  };

  /** How far right anything but the bare stave lines is drawn. */
  const rightOf = (svg: SVGSVGElement): number => {
    let right = 0;
    for (const shape of svg.querySelectorAll<SVGGraphicsElement>('path, text')) {
      const parent = shape.parentElement?.getAttribute('class') ?? '';
      if (STAVE_LINES.test(` ${shape.getAttribute('class') ?? ''} ${parent} `)) continue;
      const box = shape.getBBox();
      if (box.width > 0 || box.height > 0) right = Math.max(right, box.x + box.width);
    }
    return right;
  };

  /**
   * Draws a part's ABC on a short stave cropped to what is drawn on it
   * (clef, key signature, notes; not the bare stave lines), off the screen
   * where it can be measured, then into the holder.
   */
  const drawStaff = (holder: HTMLElement, abc: string, signs: boolean): Staff | null => {
    const box = element('div');
    box.style.cssText = OFF_SCREEN;
    document.body.append(box);
    const tunes = ABCJS.renderAbc(box, tuneOf(abc), {
      add_classes: true,
      staffwidth: 560,
      paddingleft: 0,
      paddingright: 0,
      paddingtop: 0,
      paddingbottom: 0,
    });
    const svg = box.querySelector('svg');
    if (svg === null) {
      box.remove();
      return null;
    }
    if (signs) for (const note of svg.querySelectorAll(NOT_SIGNS)) note.remove();
    const all = svg.getBBox();
    const width = Math.ceil(rightOf(svg) + 14);
    const top = Math.floor(all.y - 4);
    const height = Math.ceil(all.height + 8);
    for (const name of ['width', 'height', 'style']) svg.removeAttribute(name);
    svg.setAttribute('aria-hidden', 'true');
    holder.append(svg);
    box.remove();
    return { svg, width, top, height, notes: signs ? [] : notesOf(tunes.at(0)) };
  };

  /** A tick or a cross as a pen draws it, stroke by stroke when it moves. */
  const inkOf = (mark: Mark, moving: boolean): SVGSVGElement => {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 36 36');
    for (const stroke of INK[mark]) {
      const path = document.createElementNS(SVG, 'path');
      if (moving) path.setAttribute('class', 'tl-draw');
      path.setAttribute('pathLength', '1');
      path.setAttribute('d', stroke);
      svg.append(path);
    }
    return svg;
  };

  class Choice extends LessonComponents.Base implements LessonComponentInstance {
    private readonly input: Input;
    private readonly lecture: boolean;
    private state: ChoiceState;
    /** The choice's own box inside the host the stage gives it. */
    private readonly host = element('div', 'tl-ch');
    private readonly frame = element('div', 'tl-ch-window');
    private readonly grid = element('div', 'tl-ch-opts');
    private readonly strip = element('div', 'tl-ch-strip');
    private readonly layer = element('div', 'tl-layer');
    private readonly staves = new Map<string, Staff[]>();
    private readonly looks = new Map<string, Look>();
    private readonly settling = new Map<number, Timer>();
    private targets: HTMLElement[] = [];
    private timers: Timer[] = [];
    private voices: LessonPianoVoice[] = [];
    private view: LessonSize | null = null;
    private row = false;
    private at: number | null = null;
    private shift = 0;
    private press: Press | null = null;
    private cols = 1;
    private natural = 0;

    private readonly commands: Readonly<Record<string, TeachCommand | undefined>> = {
      'point.spotlight': (value) => {
        this.state.spotlight = this.keys(value);
        this.at = null;
        this.paint(true);
      },
      'point.highlight': (value) => {
        this.state.highlight = this.keys(value);
        this.at = null;
        this.paint(true);
      },
      'point.label': (value) => {
        this.state.labels = this.labelsOf(value);
        this.paint(true);
      },
      'point.clear': () => {
        this.state.spotlight = [];
        this.state.highlight = [];
        this.paint(true);
      },
      strike: (value, hurry) => this.strike(value, hurry),
      'answer.focus': () => undefined,
      'answer.check': (value, _hurry, right) => {
        this.check(value, right);
      },
      'answer.reveal': (value) => {
        this.reveal(value);
      },
      'answer.lock': (value) => {
        this.state.locked = value !== false;
        this.paint(true);
      },
      'answer.clear': (value) => {
        this.clear(value);
      },
      'answer.demo': (value, hurry) => this.demo(value, hurry),
      'positions.rect': (value) => this.rectOf(value),
    };

    readonly call = TeachPaper.commands('choice', this.commands);

    constructor(holder: HTMLElement, input: unknown, environment: LessonComponentEnvironment) {
      super();
      this.input = inputOf(input);
      this.lecture = environment['mode'] !== 'practice';
      this.state = this.blank();
      this.host.classList.add(this.input.list ? 'tl-ch-is-list' : 'tl-ch-is-marks');
      TeachPaper.mount(holder, this.host);
      this.listen();
      this.build();
    }

    override fit(view: LessonSize | null): null {
      this.view = TeachPaper.view(view);
      this.relayout();
      return null;
    }

    override getState(): ChoiceState {
      return util.clone(this.state);
    }

    override setState(state: unknown): void {
      this.stop();
      // A state is one getState gave, kept by the player; what it leaves out starts blank.
      this.state = { ...this.blank(), ...util.clone(record(state)) };
      this.redraw();
    }

    override stop(): void {
      for (const timer of this.settling.values()) clearTimeout(timer);
      this.settling.clear();
      for (const timer of this.timers) clearTimeout(timer);
      this.timers = [];
      for (const voice of this.voices) voice.stop();
      this.voices = [];
      for (const lit of this.host.querySelectorAll('.tl-ch-sounding')) {
        lit.classList.remove('tl-ch-sounding');
      }
    }

    private blank(): ChoiceState {
      return {
        selected: [],
        values: Array.from({ length: this.input.boxes }, () => null),
        struck: [],
        checks: {},
        highlight: [],
        spotlight: [],
        labels: { ...this.input.labels },
        shown: {},
        locked: false,
      };
    }

    /** The keys of the options or boxes a value names, leaving out any it does not know. */
    private keys(value: unknown): string[] {
      const known = new Set(this.targets.map((target) => target.dataset['key']));
      return util
        .list(value)
        .map(text)
        .filter((key) => known.has(key));
    }

    private labelsOf(value: unknown): Record<string, string> {
      const known = new Set(this.keys(Object.keys(record(value))));
      return Object.fromEntries(Object.entries(wordsOf(value)).filter(([key]) => known.has(key)));
    }

    /** The key an answer point names: a box by its item, an option by its value. */
    private keyOf(point: unknown): string {
      const { item, value } = record(point);
      return text(item ?? value);
    }

    private strike(value: unknown, hurry: boolean): Promise<void> | undefined {
      const struck = this.keys(value);
      this.state.struck = [...new Set([...this.state.struck, ...struck])];
      this.state.selected = this.state.selected.filter((key) => !struck.includes(key));
      this.paint(true);
      return hurry ? undefined : util.sleep(STRIKE_MS);
    }

    private check(point: unknown, right: unknown): void {
      const key = this.keyOf(point);
      if (typeof right === 'boolean') this.state.checks[key] = right;
      else Reflect.deleteProperty(this.state.checks, key);
      this.paint(true);
    }

    private reveal(point: unknown): void {
      const { item, value } = record(point);
      if (this.input.list) this.state.checks[text(value)] = true;
      else if (isMark(value)) this.state.shown[text(item)] = value;
      this.paint(true);
    }

    /** Clears a box for another try, the boxes already answered keeping their marks; or every tick. */
    private clear(point: unknown): void {
      const { item, value } = record(point);
      if (item !== null && item !== undefined) {
        const key = text(item);
        this.state.values[Number(key)] = null;
        Reflect.deleteProperty(this.state.checks, key);
        Reflect.deleteProperty(this.state.shown, key);
      } else {
        if (value !== undefined) Reflect.deleteProperty(this.state.checks, text(value));
        this.state.selected = [];
        this.state.values = this.state.values.map(() => null);
      }
      this.redraw();
    }

    private demo(point: unknown, hurry: boolean): Promise<void> | undefined {
      const { item, value } = record(point);
      if (item === null || item === undefined) {
        this.state.selected = this.keys(value).filter((key) => !this.state.struck.includes(key));
      } else {
        this.state.values[Number(text(item))] = isMark(value) ? value : null;
      }
      this.paint(true);
      return hurry ? undefined : util.sleep(DEMO_MS);
    }

    private rectOf(item: unknown): TeachRect | null {
      const key = text(item);
      const target = this.targets.find((one) => one.dataset['key'] === key);
      return TeachPaper.rect(target) ?? TeachPaper.rect(this.host);
    }

    // ---------- Drawing ----------

    private build(): void {
      TeachPaper.hold(this.host);
      if (this.input.prompt.length > 0) this.host.append(this.stem());
      const ask = said(this.input.prompt, '');
      if (this.input.list) this.buildList(ask);
      else this.buildMarks(ask);
      this.targets.forEach((target, index) => {
        target.tabIndex = index === 0 ? 0 : -1;
      });
      this.host.append(this.layer);
      this.paint(false);
      this.relayout();
    }

    private stem(): HTMLElement {
      const stem = element('div', 'tl-ch-stem');
      if (this.input.tag !== '') stem.append(element('span', 'tl-ch-tag', this.input.tag));
      const ask = element('span', 'tl-ch-ask');
      for (const part of this.input.prompt) {
        const words = part.term ? element('span', 'tl-ch-term') : ask;
        TeachPaper.write(words, part.words);
        if (words !== ask) ask.append(words);
      }
      stem.append(ask);
      return stem;
    }

    private buildList(ask: string): void {
      this.grid.setAttribute('role', this.input.pick > 1 ? 'group' : 'radiogroup');
      if (ask !== '') this.grid.setAttribute('aria-label', ask);
      this.targets = this.input.options.map((option) => this.tile(option));
      this.grid.append(...this.targets);
      this.frame.append(this.grid);
      this.host.append(this.frame);
      this.evenStaves();
      this.layout();
    }

    private buildMarks(ask: string): void {
      this.strip.setAttribute('role', 'group');
      if (ask !== '') this.strip.setAttribute('aria-label', ask);
      this.targets = Array.from({ length: this.input.boxes }, (_, index) => {
        const mark = element('div', 'tl-ch-mark');
        mark.dataset['key'] = String(index);
        mark.setAttribute('role', 'button');
        mark.append(this.box());
        return mark;
      });
      this.strip.append(...this.targets);
      this.host.append(this.strip);
      this.placeMarks();
    }

    private box(): HTMLElement {
      const box = element('span', 'tl-ch-box');
      box.setAttribute('aria-hidden', 'true');
      return box;
    }

    /** One option as a paper tile: its tick box, then its parts. */
    private tile(option: Option): HTMLElement {
      const tile = element('div', 'tl-ch-opt tl-grain');
      tile.dataset['key'] = option.id;
      tile.setAttribute('role', this.input.pick > 1 ? 'checkbox' : 'radio');
      const body = element('div', 'tl-ch-body');
      const staves: Staff[] = [];
      for (const part of option.parts) {
        if (part.abc === null) {
          const words = element('span', part.term ? 'tl-ch-term' : 'tl-ch-text');
          TeachPaper.write(words, part.words);
          body.append(words);
          continue;
        }
        const holder = element('span', part.signs ? 'tl-ch-staff tl-ch-signs' : 'tl-ch-staff');
        body.append(holder);
        const staff = drawStaff(holder, part.abc, part.signs);
        if (staff !== null) staves.push(staff);
      }
      const strike = element('span', 'tl-ch-strike');
      strike.setAttribute('aria-hidden', 'true');
      body.append(strike);
      tile.append(this.box(), body);
      this.staves.set(option.id, staves);
      return tile;
    }

    /** Staves in one choice are drawn at one scale and one length, so the options compare side by side; they stand up, stave on top. */
    private evenStaves(): void {
      const all = [...this.staves.values()].flat();
      this.host.classList.toggle('tl-ch-tall', all.length > 0);
      const width = Math.max(0, ...all.map((staff) => staff.width));
      for (const staff of all) {
        staff.svg.setAttribute('viewBox', `0 ${staff.top} ${width} ${staff.height}`);
        staff.svg.style.width = `${(width * STAFF_SCALE).toFixed(1)}px`;
      }
    }

    /** The widest option at its own width, and at its staves' least width, in the component's own pixels. */
    private measure(): { natural: number; least: number } {
      let natural = 0;
      let least = 0;
      for (const tile of this.targets) {
        const probe = tile.cloneNode(true) as HTMLElement;
        probe.classList.add('tl-ch-probe');
        this.grid.append(probe);
        const width = probe.offsetWidth + 1;
        const staves = Math.max(
          0,
          ...[...probe.querySelectorAll<HTMLElement>('.tl-ch-staff')].map((one) => one.offsetWidth),
        );
        natural = Math.max(natural, width);
        least = Math.max(least, Math.ceil(width - staves * (1 - STAFF_LEAST)));
        probe.remove();
      }
      return { natural, least };
    }

    /** How many options go in a row; every tile is then as tall as the tallest. */
    private layout(): void {
      const count = this.targets.length;
      const room = this.grid.clientWidth;
      const { natural, least } = this.measure();
      this.natural = natural;
      const tries = [...new Set(count <= MAX_ROW ? [count, 2] : [2])].filter(
        (cols) => cols > 1 && cols <= count,
      );
      const fitting = (width: number) =>
        tries.find((cols) => cols * width + (cols - 1) * GAP <= room);
      this.cols = fitting(natural) ?? (least < natural ? fitting(least) : undefined) ?? 1;
      this.grid.style.setProperty('--cols', String(this.cols));
      this.evenHeights();
    }

    private evenHeights(): void {
      for (const tile of this.targets) tile.style.minHeight = '';
      const tallest = Math.max(0, ...this.targets.map((tile) => tile.offsetHeight));
      for (const tile of this.targets) tile.style.minHeight = `${tallest}px`;
    }

    /** The boxes under a score, spread evenly along it. */
    private placeMarks(): void {
      const width = this.strip.clientWidth;
      const count = this.targets.length;
      this.targets.forEach((mark, index) => {
        const middle = (width * (index + 0.5)) / count;
        mark.style.left = `${Math.max(22, Math.min(width - 22, middle)).toFixed(1)}px`;
      });
    }

    /** The grid when it fits the view (or there is no view), else one sliding row. */
    private relayout(): void {
      if (!this.input.list) return;
      this.setRow(false);
      if (this.view === null || this.host.offsetHeight <= this.view.height + 1) return;
      this.setRow(true);
    }

    private setRow(on: boolean): void {
      if (on === this.row) return;
      this.row = on;
      this.host.classList.toggle('tl-ch-row', on);
      if (on) {
        const share = Math.floor(this.frame.clientWidth * ROW_SHARE);
        const width = Math.max(ROW_MIN_PX, Math.min(this.natural, share));
        this.grid.style.setProperty('--tw', `${width}px`);
        this.cols = this.targets.length;
        this.evenHeights();
      } else {
        this.grid.style.removeProperty('--tw');
        this.layout();
      }
      this.centre();
    }

    /** Which option stands in the middle of the row: the one the child brought there, else the one in question. */
    private centreIndex(): number {
      if (this.at !== null && this.at < this.targets.length) return this.at;
      const keys = this.targets.map((target) => target.dataset['key']);
      const wanted = [...this.state.spotlight, ...this.state.highlight, ...this.state.selected];
      const found = wanted.map((key) => keys.indexOf(key)).find((index) => index >= 0);
      return found ?? 0;
    }

    /** Slides the row so the option in question stands in the middle of the window. */
    private centre(): void {
      if (!this.input.list) return;
      const tile = this.row ? this.targets.at(this.centreIndex()) : undefined;
      this.shift =
        tile === undefined
          ? 0
          : this.frame.clientWidth / 2 - (tile.offsetLeft + tile.offsetWidth / 2);
      this.grid.style.transform = this.shift === 0 ? '' : `translateX(${this.shift.toFixed(1)}px)`;
    }

    /** Draws the state at once, nothing moving. */
    private redraw(): void {
      TeachPaper.hold(this.host);
      this.paint(false);
    }

    /** Draws the state; ink already on the paper stays, only a mark that changed is drawn (or fades) now, and only when animated. */
    private paint(animated: boolean): void {
      const moving = animated && !TeachPaper.still();
      this.host.classList.toggle('tl-ch-locked', this.state.locked);
      for (const target of this.targets) this.paintTarget(target, moving);
      this.centre();
    }

    private lookOf(key: string): Look {
      const ticked = this.state.selected.includes(key) ? 'tick' : null;
      const check = this.state.checks[key];
      return {
        ink: this.input.list ? ticked : (this.state.values.at(Number(key)) ?? null),
        seal: check === undefined ? null : check ? 'right' : 'wrong',
        badge: this.state.labels[key] ?? null,
        shown: this.input.list ? null : (this.state.shown[key] ?? null),
      };
    }

    private paintTarget(target: HTMLElement, moving: boolean): void {
      const key = target.dataset['key'] ?? '';
      const look = this.lookOf(key);
      const was = this.looks.get(key);
      if (was?.ink !== look.ink) this.ink(target, look.ink, moving);
      if (was?.seal !== look.seal) TeachPaper.seal(target, look.seal, moving);
      if (was?.badge !== look.badge) TeachPaper.badge(target, look.badge, moving);
      if (was?.shown !== look.shown) this.answerMark(target, look.shown, moving);
      this.looks.set(key, look);
      this.mark(target, key, look);
    }

    /** The classes and the words an option or a box shows for its look. */
    private mark(target: HTMLElement, key: string, look: Look): void {
      const struck = this.state.struck.includes(key);
      const spotlight = this.state.spotlight;
      target.classList.toggle('tl-ch-on', look.ink !== null);
      target.classList.toggle('tl-ch-out', struck);
      target.classList.toggle('tl-ch-right', look.seal === 'right');
      target.classList.toggle('tl-ch-wrong', look.seal === 'wrong');
      target.classList.toggle('tl-lit', this.state.highlight.includes(key));
      target.classList.toggle('tl-dim', spotlight.length > 0 && !spotlight.includes(key));
      target.setAttribute('aria-disabled', String(this.state.locked || struck));
      target.setAttribute('aria-label', this.words(key, look, struck));
      if (this.input.list) target.setAttribute('aria-checked', String(look.ink !== null));
    }

    /** What an option or a box says to a screen reader. */
    private words(key: string, look: Look, struck: boolean): string {
      const badge = look.badge === null ? '' : `${look.badge}：`;
      const seal = look.seal === null ? '' : look.seal === 'right' ? '，对' : '，错';
      if (this.input.list) {
        const option = this.input.options.find((one) => one.id === key);
        const name = option === undefined ? key : option.name || said(option.parts, ' ');
        return `${badge}${name}${struck ? '，已排除' : ''}${seal}`;
      }
      const ink = look.ink === null ? '空' : MARK_WORDS[look.ink];
      const shown = look.shown === null ? '' : `，答案是${MARK_WORDS[look.shown]}`;
      return `${badge}第 ${Number(key) + 1} 个框：${ink}${seal}${shown}`;
    }

    /** The child's tick or cross in a box; a mark taken away fades. */
    private ink(target: HTMLElement, mark: Mark | null, moving: boolean): void {
      const box = target.querySelector('.tl-ch-box');
      if (box === null) return;
      for (const old of box.querySelectorAll('svg')) {
        if (!moving) {
          old.remove();
          continue;
        }
        old.classList.add('tl-ch-erase');
        setTimeout(() => {
          old.remove();
        }, ERASE_MS);
      }
      if (mark !== null) box.append(inkOf(mark, moving));
    }

    /** The right mark under a box, in the accent. */
    private answerMark(target: HTMLElement, mark: Mark | null, moving: boolean): void {
      target.querySelector(':scope > .tl-ch-shown')?.remove();
      if (mark === null) return;
      const shown = element('span', 'tl-ch-shown');
      shown.setAttribute('aria-hidden', 'true');
      shown.append(inkOf(mark, moving));
      target.append(shown);
    }

    // ---------- The child ----------

    private listen(): void {
      const host = this.host;
      host.addEventListener('pointerdown', (event) => {
        this.down(event);
      });
      host.addEventListener('pointermove', (event) => {
        this.drag(event);
      });
      host.addEventListener('pointerup', (event) => {
        this.up(event);
      });
      host.addEventListener('pointercancel', () => {
        this.cancel();
      });
      TeachPaper.keyboard(host, (event) => {
        this.key(event);
      });
    }

    /** A press: in one row it waits to see whether the finger drags the row or presses; otherwise it is a press at once. */
    private down(event: PointerEvent): void {
      if (!this.row || event.button > 0) {
        this.hit(event);
        return;
      }
      const box = this.host.getBoundingClientRect();
      this.press = {
        x: event.clientX,
        y: event.clientY,
        id: event.pointerId,
        base: this.shift,
        scale: box.width / (this.host.offsetWidth || 1) || 1,
        moved: false,
      };
    }

    private drag(event: PointerEvent): void {
      const press = this.press;
      if (press === null) return;
      const across = event.clientX - press.x;
      if (!press.moved) {
        const down = event.clientY - press.y;
        if (Math.abs(across) < DRAG_PX || Math.abs(across) < Math.abs(down)) return;
        press.moved = true;
        this.grid.classList.add('tl-ch-drag');
        try {
          this.host.setPointerCapture(press.id);
        } catch {
          // The pointer is already gone; the drag goes on while its moves reach the choice.
        }
      }
      event.preventDefault();
      this.shift = press.base + across / press.scale;
      this.grid.style.transform = `translateX(${this.shift.toFixed(1)}px)`;
    }

    /** A drag ends with the option nearest the middle brought there; a press that did not move presses. */
    private up(event: PointerEvent): void {
      const press = this.press;
      this.press = null;
      if (press === null) return;
      if (!press.moved) {
        this.hit(event);
        return;
      }
      this.grid.classList.remove('tl-ch-drag');
      const middle = this.frame.clientWidth / 2;
      const away = this.targets.map((tile) =>
        Math.abs(tile.offsetLeft + tile.offsetWidth / 2 + this.shift - middle),
      );
      this.at = away.indexOf(Math.min(...away));
      this.centre();
    }

    private cancel(): void {
      if (this.press === null) return;
      this.press = null;
      this.grid.classList.remove('tl-ch-drag');
      this.centre();
    }

    /** A press on the option or the box under it or nearest it, within reach; in one row only what the window shows. */
    private hit(event: PointerEvent): void {
      const target = this.input.list
        ? this.tileAt(event.clientX, event.clientY)
        : this.markAt(event.clientX, event.clientY);
      if (target === null) return;
      if (event.cancelable) event.preventDefault();
      if (this.row) this.at = this.targets.indexOf(target);
      this.tap(target, event);
    }

    private tileAt(x: number, y: number): HTMLElement | null {
      if (this.row) {
        const window = this.frame.getBoundingClientRect();
        if (x < window.left || x > window.right) return null;
      }
      return TeachPaper.nearest(this.targets, x, y, REACH_PX);
    }

    /** The box nearest a press along the row, a press a little above or below the row included. */
    private markAt(x: number, y: number): HTMLElement | null {
      const strip = this.strip.getBoundingClientRect();
      if (y < strip.top - 6 || y > strip.bottom + 6) return null;
      const away = this.targets.map((mark) => {
        const box = mark.getBoundingClientRect();
        return Math.abs(x - (box.left + box.width / 2));
      });
      const nearest = Math.min(...away);
      return nearest <= MARK_REACH_PX ? (this.targets.at(away.indexOf(nearest)) ?? null) : null;
    }

    private key(event: KeyboardEvent): void {
      const current =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>('.tl-ch-opt, .tl-ch-mark')
          : null;
      if (current === null) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        this.tap(current, null);
        return;
      }
      const index = this.targets.indexOf(current);
      const step = this.stepOf(event.key);
      const next = this.targets.at(Math.max(0, Math.min(this.targets.length - 1, index + step)));
      if (step === 0 || next === undefined || next === current) return;
      event.preventDefault();
      current.tabIndex = -1;
      next.tabIndex = 0;
      next.focus({ preventScroll: true });
      if (!this.row) return;
      this.at = this.targets.indexOf(next);
      this.centre();
    }

    private stepOf(key: string): number {
      const down = this.input.list ? this.cols : 1;
      const steps: Readonly<Record<string, number>> = {
        ArrowRight: 1,
        ArrowLeft: -1,
        ArrowDown: down,
        ArrowUp: -down,
      };
      return steps[key] ?? 0;
    }

    /** A press on an option ticks it or takes its tick away; on a box it steps through tick, cross and empty. Locked, nothing changes. */
    private tap(target: HTMLElement, event: PointerEvent | null): void {
      if (this.state.locked) return;
      TeachPaper.sink(target, SINK_MS);
      if (event !== null) TeachPaper.ripple(this.layer, event.clientX, event.clientY);
      const key = target.dataset['key'] ?? '';
      if (this.input.list) this.pick(key);
      else this.turn(Number(key));
    }

    /** One pick: the tick moves here; several: the oldest gives way once the limit is reached. A ruled-out option takes no tick. */
    private pick(key: string): void {
      if (this.state.struck.includes(key)) return;
      const on = !this.state.selected.includes(key);
      const kept = this.state.selected.filter((one) => one !== key);
      this.state.selected = on ? [...kept, key].slice(-this.input.pick) : kept;
      this.paint(true);
      if (on) this.sound(key);
      this.emit({ name: on ? 'answer.given' : 'answer.taken', item: null, value: key });
    }

    private turn(index: number): void {
      const now = this.state.values.at(index) ?? null;
      const value: Mark | null = now === null ? 'tick' : now === 'tick' ? 'cross' : null;
      this.state.values[index] = value;
      this.paint(true);
      this.settle(index, value);
    }

    /** Gives a box's mark as the answer: at once in a practice, once it has stood still in a lecture; an emptied box takes it back at once. */
    private settle(index: number, value: Mark | null): void {
      clearTimeout(this.settling.get(index));
      this.settling.delete(index);
      if (value === null) {
        this.emit({ name: 'answer.taken', item: index, value: null });
        return;
      }
      if (!this.lecture) {
        this.emit({ name: 'answer.given', item: index, value });
        return;
      }
      const timer = setTimeout(() => {
        this.settling.delete(index);
        this.emit({ name: 'answer.given', item: index, value });
      }, SETTLE_MS);
      this.settling.set(index, timer);
    }

    /** Sounds an option's staves in order at the choice's tempo, lighting each note as it plays; in a lecture only. */
    private sound(key: string): void {
      const staves = this.staves.get(key) ?? [];
      if (!this.lecture || !staves.some((staff) => staff.notes.length > 0)) return;
      this.stop();
      const beat = 60 / this.input.tempo;
      let start = 0;
      for (const staff of staves) {
        let end = 0;
        for (const note of staff.notes) {
          const at = start + note.at * 4 * beat;
          const length = Math.max(0.08, note.length * 4 * beat);
          this.sing(note, at, length);
          end = Math.max(end, note.at * 4 * beat + length);
        }
        start += end + 0.35;
      }
    }

    private sing(note: Note, at: number, length: number): void {
      for (const midi of note.midis) this.voices.push(Piano.play(midi, at, length, 0.6));
      const light = (on: boolean) => {
        for (const shape of note.shapes) shape.classList.toggle('tl-ch-sounding', on);
      };
      this.timers.push(
        setTimeout(() => {
          light(true);
        }, at * 1000),
        setTimeout(
          () => {
            light(false);
          },
          (at + length) * 1000 - 20,
        ),
      );
    }
  }

  LessonComponents.register('choice', {
    interfaces: ['answer', 'point', 'strike', 'positions'],
    create: (host, input, environment) => new Choice(host, input, environment),
  });
}
