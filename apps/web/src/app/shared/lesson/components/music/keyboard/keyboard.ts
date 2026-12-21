// Keyboard: a piano keyboard in a wooden case (keyboard.css), from one key
// to another, always in one row: in a lecture the stage scales it with what
// stands above and below it, so a second row would only make it taller.
// Pitches are written as the paper writes them, with their octave ('A2',
// 'E♭3', 'F♯4', 'B𝄫2'; 'Eb3', 'F#4' too) or as MIDI numbers, so a key is
// named the way the music spells it; a range that starts or ends on a black
// key takes in the white key beside it.
//
// In a lecture a tap on a key presses it, lights it, plays it on the piano
// and tells which key it was; the arrow keys walk the keys and Enter plays
// the one reached. In a practice nothing sounds and a tap does nothing but
// the press sound every tap makes.
//
// Without a view the keys share the width the keyboard is given, as narrow
// and as short as that makes them. Within a view (fit) the keys keep a
// width a finger can hit and a row longer than the view slides sideways
// (the stage glass's slide): a drag slides it, coming to rest with an
// octave's C at its left edge where it can; it moves by itself so the keys
// pointed at are in view; an edge with more keys beyond it fades.
//
// Inputs: from, to (the lowest and highest key), names ('none', 'C' the
// default: each C with its octave, 'all'), compact, caption. Interfaces:
// point, count.
//   point.highlight [pitch | {pitch, label}]
//                             lights those keys, each with its written name
//                             (the label given, else the name the pitch is
//                             written with); the screen reader reads each
//                             key by that spelling first
//   point.clear               takes every mark away
//   count.run {from, to}      counts the semitones from one key to the
//                             other: each key on the way lights, sounds and
//                             gets its number over it; the two ends stay lit
//                             and the numbers stay; settles when the last
//                             number is up
// Events: point.tap {item: 'E♭4'}, a key tapped in a lecture, by its
// spelling.
// State: {hl, count}.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  type Timer = ReturnType<typeof setTimeout>;
  type Names = 'none' | 'C' | 'all';

  /** A pitch as its key and, when written with letters, its written name with its octave. */
  interface Pitch {
    readonly midi: number;
    readonly name: string | null;
  }

  /** A key the workflow lights: its key, its written name and the word put on it. */
  interface Named extends Pitch {
    readonly label: string;
  }

  interface Input {
    readonly from: number;
    readonly to: number;
    readonly names: Names;
    readonly compact: boolean;
    readonly caption: string;
  }

  interface KeyboardState {
    hl: unknown[];
    count: { from: unknown; to: unknown } | null;
  }

  /** The white keys, their width, and how tall a white key is, in pixels. */
  interface Layout {
    readonly whites: readonly number[];
    readonly keyW: number;
    readonly whiteH: number;
  }

  /** Where a key stands on its track: its centre, the middle of the lane over it, and its bottom. */
  interface Place {
    readonly x: number;
    readonly lane: number;
    readonly bottom: number;
  }

  const WHITE: Readonly<Record<number, string | undefined>> = {
    0: 'C',
    2: 'D',
    4: 'E',
    5: 'F',
    7: 'G',
    9: 'A',
    11: 'B',
  };
  const BLACK: Readonly<Record<number, readonly string[] | undefined>> = {
    1: ['C♯', 'D♭'],
    3: ['D♯', 'E♭'],
    6: ['F♯', 'G♭'],
    8: ['G♯', 'A♭'],
    10: ['A♯', 'B♭'],
  };
  /** Black keys sit off-centre over the gap between two white keys, as on a real piano. */
  const BLACK_SHIFT: Readonly<Record<number, number | undefined>> = {
    1: -0.07,
    3: 0.07,
    6: -0.09,
    8: 0,
    10: 0.09,
  };
  const LETTER: Readonly<Record<string, number | undefined>> = {
    C: 0,
    D: 2,
    E: 4,
    F: 5,
    G: 7,
    A: 9,
    B: 11,
  };
  const SHIFT: Readonly<Record<string, number | undefined>> = {
    '♯': 1,
    '#': 1,
    '♭': -1,
    b: -1,
    '𝄪': 2,
    x: 2,
    '##': 2,
    '𝄫': -2,
    bb: -2,
    '♮': 0,
  };
  const SIGN: Readonly<Record<string, string | undefined>> = {
    '1': '♯',
    '-1': '♭',
    '2': '𝄪',
    '-2': '𝄫',
  };
  const PITCH = /^([A-G])(𝄫|𝄪|♯|♭|♮|##|bb|#|b|x)?(-?\d+)$/u;
  /** The keys that reach the keys: how far each moves from the key in focus, 0 to play the one reached. */
  const KEYS: Readonly<Record<string, number | undefined>> = {
    ArrowRight: 1,
    ArrowLeft: -1,
    Enter: 0,
    ' ': 0,
  };
  const NAMES: readonly Names[] = ['none', 'C', 'all'];
  /** The keys from middle C up two octaves, when the input names none. */
  const FROM = 60;
  const TO = 83;
  const TAP_FADE_MS = 2000;
  const PRESS_MS = 220;
  const COUNT_MS = 560;
  const COUNT_STILL_MS = 150;
  const SETTLE_MS = 650;
  const LONGEST_WAIT_MS = 20000;
  const RIPPLE_MS = 600;
  const TAP_S = 1.1;
  const TAP_VELOCITY = 0.75;
  const COUNT_S = 0.5;
  const COUNT_VELOCITY = 0.6;
  /** The wooden case's padding on each side of the keys. */
  const CASE_PAD = 12;
  /** A white key is this many times as tall as it is wide, within the heights its size allows. */
  const KEY_ASPECT = 3.6;
  /** A count number is sized by the keys: a share of a white key's width, within these sizes in pixels. */
  const COUNT_LEAST = 14;
  const COUNT_MOST = 22;
  const COUNT_OF_KEY = 0.7;

  const util = LessonComponents.util;
  const { element, text, record } = TeachPaper;

  const pitchClass = (midi: number): number => ((midi % 12) + 12) % 12;
  const isWhite = (midi: number): boolean => WHITE[pitchClass(midi)] !== undefined;
  const octaveOf = (midi: number): number => Math.floor(midi / 12) - 1;

  /** A pitch written on the paper, or a MIDI number, as its key; one it cannot read fails, naming it. */
  const parse = (pitch: unknown): Pitch => {
    if (typeof pitch === 'number' && Number.isInteger(pitch)) return { midi: pitch, name: null };
    const written = typeof pitch === 'string' ? pitch.trim() : text(pitch);
    const found = PITCH.exec(written);
    if (found === null) throw new Error(`keyboard: 认不出的音 ${written}`);
    const letter = found.at(1) ?? 'C';
    const shift = SHIFT[found.at(2) ?? ''] ?? 0;
    const octave = Number(found.at(3));
    return {
      midi: 12 * (octave + 1) + (LETTER[letter] ?? 0) + shift,
      name: `${letter}${SIGN[String(shift)] ?? ''}${String(octave)}`,
    };
  };

  /** A key to light: a pitch, or {pitch, label}; its word is the label given, else its written name without the octave. */
  const entry = (value: unknown): Named => {
    const given = typeof value === 'object' && value !== null ? record(value) : { pitch: value };
    const pitch = parse(given['pitch']);
    const label = given['label'];
    const named = label === undefined ? (pitch.name ?? '').replace(/-?\d+$/, '') : text(label);
    return { ...pitch, label: named };
  };

  const inputOf = (value: unknown): Input => {
    const input = record(value);
    const from = parse(input['from'] ?? FROM).midi;
    const to = parse(input['to'] ?? TO).midi;
    const low = Math.min(from, to);
    const high = Math.max(from, to);
    return {
      from: isWhite(low) ? low : low - 1,
      to: isWhite(high) ? high : high + 1,
      names: NAMES.find((one) => one === input['names']) ?? 'C',
      compact: input['compact'] === true,
      caption: text(input['caption']),
    };
  };

  const blank = (): KeyboardState => ({ hl: [], count: null });

  class Keyboard extends LessonComponents.Base implements LessonComponentInstance {
    private readonly input: Input;
    private readonly lecture: boolean;
    private readonly root = element('div', 'tl-kb');
    private readonly box = element('div', 'tl-kb-case');
    private readonly frame = element('div', 'tl-kb-window');
    private readonly track = element('div', 'tl-kb-track');
    private readonly lane = element('div', 'tl-kb-lane');
    private readonly bed = element('div', 'tl-kb-keys');
    private readonly over = element('div', 'tl-kb-over');
    private readonly slide = StageGlass.slide(this.frame, this.track, 'x', false);
    private readonly keys = new Map<number, HTMLButtonElement>();
    private readonly spell = new Map<number, string>();
    private keyW = 0;
    private view: LessonSize | null = null;
    private held = new Set<number>();
    private ends = new Set<number>();
    private tapLit: number | null = null;
    private tapTimer: Timer | undefined;
    private pressed: EventTarget | null = null;
    private timers: Timer[] = [];
    private voices: LessonPianoVoice[] = [];
    private settle: (() => void) | null = null;
    private state: KeyboardState = blank();

    private readonly commands: Readonly<Record<string, TeachCommand | undefined>> = {
      'point.highlight': (value) => {
        const list = util.list<unknown>(value);
        this.clear();
        this.show(list);
        this.state = { hl: list, count: null };
      },
      'point.clear': () => {
        this.clear();
        this.state = blank();
      },
      'count.run': (value, hurry) => this.countRun(value, hurry),
    };

    readonly call = TeachPaper.commands('keyboard', this.commands);

    constructor(holder: HTMLElement, input: unknown, environment: LessonComponentEnvironment) {
      super();
      this.input = inputOf(input);
      this.lecture = environment['mode'] !== 'practice';
      this.build(holder);
      this.draw();
      this.listen();
    }

    override fit(view: LessonSize | null): null {
      const given = TeachPaper.view(view);
      if (JSON.stringify(given) === JSON.stringify(this.view)) return null;
      this.view = given;
      this.draw();
      return null;
    }

    override getState(): KeyboardState {
      return util.clone(this.state);
    }

    override setState(state: unknown): void {
      // A state is one getState gave, kept by the player; what it leaves out starts blank.
      const given: KeyboardState = { ...blank(), ...util.clone(record(state)) };
      this.clear();
      this.state = { hl: util.list<unknown>(given.hl), count: given.count };
      this.apply();
      TeachPaper.hold(this.root);
    }

    override stop(): void {
      for (const [midi, key] of this.keys) {
        key.classList.remove('tl-kb-down');
        if (!this.isHeld(midi) && midi !== this.tapLit) key.classList.remove('tl-kb-lit');
      }
      for (const timer of this.timers.splice(0)) clearTimeout(timer);
      for (const voice of this.voices.splice(0)) voice.stop();
      const settle = this.settle;
      this.settle = null;
      settle?.();
    }

    // ---------- Drawing ----------

    private build(holder: HTMLElement): void {
      this.root.classList.toggle('tl-kb-compact', this.input.compact);
      this.track.append(this.lane, element('div', 'tl-kb-felt'), this.bed, this.over);
      this.frame.append(this.track);
      this.box.append(this.frame);
      this.root.append(this.box);
      if (this.input.caption !== '') {
        this.root.append(element('p', 'tl-kb-caption', this.input.caption));
      }
      TeachPaper.mount(holder, this.root);
    }

    /** A drag slides the row in any mode; in a lecture a tap and the keys reach the keys. */
    private listen(): void {
      this.box.addEventListener('pointerdown', (event) => {
        this.pressed = this.lecture && event.button <= 0 ? event.target : null;
        if (this.pressed === null || this.sliding()) return;
        this.down(this.pressed);
        this.pressed = null;
      });
      this.box.addEventListener('pointerup', () => {
        this.up();
      });
      this.box.addEventListener('pointercancel', () => {
        this.pressed = null;
      });
      if (!this.lecture) return;
      TeachPaper.keyboard(this.root, (event) => {
        this.key(event);
      });
    }

    /** The width the keys have: the view's, or the keyboard's own, less the case's padding. */
    private room(): number {
      const own = this.root.clientWidth;
      const outer =
        this.view === null ? own || 300 : Math.min(this.view.width, own || this.view.width);
      return Math.max(120, outer - 2 * CASE_PAD);
    }

    /**
     * The white keys and their size. Without a view the keys share the width
     * however narrow, growing shorter with it; within a view they keep a
     * width a finger can hit and the row slides when it is longer.
     */
    private layout(width: number): Layout {
      const whites: number[] = [];
      for (let midi = this.input.from; midi <= this.input.to; midi++) {
        if (isWhite(midi)) whites.push(midi);
      }
      const compact = this.input.compact;
      const share = Math.min(compact ? 44 : 62, Math.floor(width / whites.length));
      const keyW = this.view === null ? share : Math.max(compact ? 22 : 40, share);
      const lowest = this.view === null ? 60 : compact ? 92 : 132;
      const tallest = compact ? 132 : 210;
      const whiteH = Math.round(Math.max(lowest, Math.min(tallest, keyW * KEY_ASPECT)));
      return { whites, keyW, whiteH };
    }

    /** Lays the keys out for the room the keyboard has and puts back what its state shows. */
    private draw(): void {
      this.stop();
      this.clearTap();
      const width = this.room();
      const layout = this.layout(width);
      const row = layout.whites.length * layout.keyW;
      this.keyW = layout.keyW;
      this.keys.clear();
      this.bed.replaceChildren();
      this.over.replaceChildren();
      this.lane.style.height = `${String(this.input.compact ? 18 : 44)}px`;
      this.bed.style.width = `${String(row)}px`;
      this.bed.style.height = `${String(layout.whiteH)}px`;
      layout.whites.forEach((white, i) => {
        this.addWhite(white, i, layout);
      });
      const sliding = this.view !== null && row > width + 1;
      this.box.classList.toggle('tl-kb-sliding', sliding);
      this.box.style.maxWidth =
        this.view === null ? '' : `${String(Math.floor(this.view.width))}px`;
      this.frame.style.width = sliding ? `${String(width)}px` : '';
      this.slide.moveTo(0, false);
      const first = this.keys.get(this.input.from);
      if (first !== undefined && this.lecture) first.tabIndex = 0;
      this.ends.clear();
      this.held.clear();
      this.apply();
    }

    /** A white key, and the black key after it when there is one. */
    private addWhite(white: number, i: number, layout: Layout): void {
      const { keyW, whiteH } = layout;
      this.addKey(white, i * keyW, keyW - 1, whiteH);
      const black = white + 1;
      if (isWhite(black) || black > this.input.to) return;
      const width = Math.round(keyW * 0.58);
      const x = (i + 1 + (BLACK_SHIFT[pitchClass(black)] ?? 0)) * keyW - width / 2;
      this.addKey(black, x, width, Math.round(whiteH * 0.62));
    }

    private addKey(midi: number, x: number, width: number, height: number): void {
      const white = isWhite(midi);
      const key = element('button', `tl-kb-key ${white ? 'tl-kb-white' : 'tl-kb-black'}`);
      key.type = 'button';
      key.tabIndex = -1;
      key.dataset['midi'] = String(midi);
      key.style.left = `${x.toFixed(1)}px`;
      key.style.width = `${String(width)}px`;
      key.style.height = `${String(height)}px`;
      if (white && this.lettered(midi)) key.append(this.letter(midi));
      this.bed.append(key);
      this.keys.set(midi, key);
      this.rename(midi);
    }

    /** Whether a white key shows its letter: every one, each C, or none. */
    private lettered(midi: number): boolean {
      const names = this.input.names;
      return names === 'all' || (names === 'C' && pitchClass(midi) === 0);
    }

    /** A white key's letter, a C's with its octave. */
    private letter(midi: number): HTMLElement {
      const letter = element('span', 'tl-kb-letter', WHITE[pitchClass(midi)] ?? '');
      if (pitchClass(midi) === 0) letter.append(element('sub', '', String(octaveOf(midi))));
      return letter;
    }

    /** Every way to write a key, the spelling the workflow chose first, each with its octave. */
    private namesOf(midi: number): string[] {
      const octave = String(octaveOf(midi));
      const plain = isWhite(midi)
        ? [WHITE[pitchClass(midi)] ?? '']
        : (BLACK[pitchClass(midi)] ?? []);
      const all = plain.map((name) => `${name}${octave}`);
      const chosen = this.spell.get(midi);
      return chosen === undefined ? all : [chosen, ...all.filter((name) => name !== chosen)];
    }

    /** What a screen reader reads for a key: each way to write it. */
    private rename(midi: number): void {
      this.keys.get(midi)?.setAttribute('aria-label', this.namesOf(midi).join(' 或 '));
    }

    /** Where a key stands on the track, which the marks over the keys move with. */
    private where(midi: number): Place | null {
      const key = this.keys.get(midi);
      if (key === undefined) return null;
      return {
        x: this.bed.offsetLeft + key.offsetLeft + key.offsetWidth / 2,
        lane: this.lane.offsetTop + this.lane.offsetHeight / 2,
        bottom: this.bed.offsetTop + key.offsetTop + key.offsetHeight,
      };
    }

    // ---------- Sliding ----------

    private sliding(): boolean {
      return this.slide.room() < 0;
    }

    /** Where a sliding row may rest, from its start: an octave's C at the left edge, or either end. */
    private stops(): number[] {
      const end = -this.slide.room();
      const starts = [...this.keys]
        .filter(([midi]) => pitchClass(midi) === 0)
        .map(([, key]) => key.offsetLeft)
        .filter((start) => start <= end);
      return [0, end, ...starts].sort((a, b) => a - b);
    }

    /** The resting place nearest a place the row was dragged to. */
    private rest(start: number): number {
      return this.stops().reduce(
        (best, one) => (Math.abs(one - start) < Math.abs(best - start) ? one : best),
        0,
      );
    }

    /** Slides the row so these keys are in view, with the C at or below the lowest of them at the left edge when they all fit after it. */
    private follow(midis: readonly number[], animated: boolean): void {
      const keys = midis.flatMap((midi) => this.keys.get(midi) ?? []);
      if (keys.length === 0 || !this.sliding()) return;
      const low = Math.min(...keys.map((key) => key.offsetLeft));
      const high = Math.max(...keys.map((key) => key.offsetLeft + key.offsetWidth));
      const room = this.frame.clientWidth;
      const fits = this.stops().filter((start) => start <= low && start + room >= high);
      const centred = high - low <= room ? (low + high) / 2 - room / 2 : low;
      this.slide.moveTo(-(fits.at(-1) ?? centred), animated);
    }

    // ---------- The child ----------

    /** A press let go: a drag comes to rest on the nearest octave; a press that never dragged is a tap. */
    private up(): void {
      const pressed = this.pressed;
      this.pressed = null;
      if (this.slide.dragged) {
        this.slide.moveTo(-this.rest(-this.slide.offset), true);
        return;
      }
      if (pressed !== null) this.down(pressed);
    }

    /** A press on the case: a key, or the wood around the keys. */
    private down(target: EventTarget): void {
      const key = target instanceof Element ? target.closest<HTMLElement>('.tl-kb-key') : null;
      if (key === null) {
        this.clearTap();
        return;
      }
      this.tap(Number(key.dataset['midi']));
    }

    /** The arrow keys walk the keys, playing each; Enter or the space bar plays the key reached; Esc lets go. */
    private key(event: KeyboardEvent): void {
      const target = event.target;
      const current =
        target instanceof HTMLElement ? target.closest<HTMLElement>('.tl-kb-key') : null;
      const step = KEYS[event.key];
      if (current === null) return;
      if (event.key === 'Escape') this.clearTap();
      if (step === undefined) return;
      event.preventDefault();
      const midi = Number(current.dataset['midi']) + step;
      const next = this.keys.get(midi);
      if (next === undefined) return;
      current.tabIndex = -1;
      next.tabIndex = 0;
      next.focus({ preventScroll: true });
      this.tap(midi);
    }

    /** A tap presses the key, lights it, plays it and tells which key it was; the light fades by itself. */
    private tap(midi: number): void {
      this.clearTap();
      this.tapLit = midi;
      this.press(midi, PRESS_MS);
      this.lit([midi]);
      this.ripple(midi);
      this.follow([midi], true);
      this.strike(midi, 0, TAP_S, TAP_VELOCITY);
      this.emit({ name: 'point.tap', item: this.namesOf(midi)[0] });
      this.tapTimer = setTimeout(() => this.clearTap(), TAP_FADE_MS);
    }

    private clearTap(): void {
      clearTimeout(this.tapTimer);
      if (this.tapLit !== null && !this.isHeld(this.tapLit)) this.unlit([this.tapLit]);
      this.tapLit = null;
    }

    /** Every note the keyboard sounds goes through here, so stop() silences the notes scheduled ahead. */
    private strike(midi: number, at: number, length: number, velocity: number): void {
      this.voices.push(Piano.play(midi, at, length, velocity));
    }

    private press(midi: number, milliseconds: number): void {
      const key = this.keys.get(midi);
      key?.classList.add('tl-kb-down');
      setTimeout(() => key?.classList.remove('tl-kb-down'), milliseconds);
    }

    private ripple(midi: number): void {
      const place = this.where(midi);
      if (place === null) return;
      const ring = element('div', 'tl-kb-ripple');
      ring.style.left = `${place.x.toFixed(1)}px`;
      ring.style.top = `${(place.bottom - (isWhite(midi) ? 40 : 26)).toFixed(1)}px`;
      this.over.append(ring);
      setTimeout(() => {
        ring.remove();
      }, RIPPLE_MS);
    }

    // ---------- Marks ----------

    private isHeld(midi: number): boolean {
      return this.held.has(midi) || this.ends.has(midi);
    }

    private lit(midis: readonly number[]): void {
      for (const midi of midis) this.keys.get(midi)?.classList.add('tl-kb-lit');
    }

    private unlit(midis: readonly number[]): void {
      for (const midi of midis) this.keys.get(midi)?.classList.remove('tl-kb-lit');
    }

    /** Lights the keys a list names, each spelt as it is written and carrying its word, and brings them into view. */
    private show(list: readonly unknown[]): void {
      const named = list.map(entry);
      for (const key of named) {
        if (key.name !== null) this.spell.set(key.midi, key.name);
        this.rename(key.midi);
      }
      const midis = named.map((key) => key.midi);
      this.held = new Set(midis);
      this.lit(midis);
      named.forEach((key, i) => {
        this.badge(key, i);
      });
      this.follow(midis, false);
    }

    /** The word on a lit key; a word longer than one letter is a pill as wide as it. */
    private badge(key: Named, i: number): void {
      const on = this.keys.get(key.midi);
      if (on === undefined || key.label === '') return;
      const wide = key.label.length > 1 ? ' tl-kb-wide' : '';
      const badge = element('span', `tl-kb-badge tl-kb-mark${wide}`, key.label);
      badge.style.animationDelay = `${String((i % 8) * 60)}ms`;
      on.append(badge);
    }

    /** Puts back what the state shows, at once. */
    private apply(): void {
      if (this.state.hl.length > 0) this.show(this.state.hl);
      const count = this.state.count;
      if (count !== null) this.counted(parse(count.from).midi, parse(count.to).midi);
    }

    /** Takes every mark away: lights, spellings, words and counts. */
    private clear(): void {
      this.stop();
      this.clearTap();
      this.held.clear();
      this.ends.clear();
      this.spell.clear();
      for (const [midi, key] of this.keys) {
        key.classList.remove('tl-kb-lit');
        this.rename(midi);
      }
      for (const mark of this.root.querySelectorAll('.tl-kb-mark')) mark.remove();
    }

    // ---------- Counting semitones ----------

    private countRun(value: unknown, hurry: boolean): Promise<void> | undefined {
      const given = record(value);
      const from = parse(given['from']).midi;
      const to = parse(given['to']).midi;
      this.stop();
      this.clearCount();
      this.state.count = { from: given['from'], to: given['to'] };
      if (hurry || from === to) {
        this.counted(from, to);
        return undefined;
      }
      return new Promise((resolve) => {
        this.settle = resolve;
        this.count(from, to);
        this.timers.push(
          setTimeout(() => {
            this.stop();
          }, LONGEST_WAIT_MS),
        );
      });
    }

    /**
     * Counts the semitones from one key to another: the first key lights and
     * sounds, then each key on the way lights, sounds and gets its number
     * over it; the two ends stay lit and the numbers stay.
     */
    private count(from: number, to: number): void {
      const direction = to >= from ? 1 : -1;
      const total = Math.abs(to - from);
      const gap = TeachPaper.still() ? COUNT_STILL_MS : COUNT_MS;
      this.ends = new Set([from]);
      this.lit([from]);
      this.follow([from], true);
      if (this.lecture) this.strike(from, 0, COUNT_S, COUNT_VELOCITY);
      for (let n = 1; n <= total; n++) {
        const midi = from + direction * n;
        this.timers.push(
          setTimeout(() => {
            this.countStep(from, midi, n);
          }, n * gap),
        );
      }
      this.timers.push(setTimeout(() => this.counted(from, to), total * gap + SETTLE_MS));
    }

    /** One key counted: the keys passed go dark, this one lights, sounds and gets its number. */
    private countStep(from: number, midi: number, n: number): void {
      const passed = [...this.keys.keys()].filter((one) => one !== midi && !this.isHeld(one));
      this.unlit(passed);
      this.lit([midi]);
      this.press(midi, 160);
      this.follow([from, midi], true);
      if (this.lecture) this.strike(midi, 0, COUNT_S, COUNT_VELOCITY);
      this.countMark(midi, n, false);
    }

    /** A count made, or drawn at once: both ends lit and every number in place; a count under way settles. */
    private counted(from: number, to: number): void {
      const direction = to >= from ? 1 : -1;
      this.ends = new Set([from, to]);
      for (const mark of this.over.querySelectorAll('.tl-kb-count')) mark.remove();
      for (let n = 1; n <= Math.abs(to - from); n++) this.countMark(from + direction * n, n, true);
      this.stop();
      this.lit([from, to]);
      this.follow([from, to], false);
    }

    /** A count number in the lane over a key, sized by the keys; a black key's stands higher, so neighbouring semitones' numbers stay apart. */
    private countMark(midi: number, n: number, still: boolean): void {
      const place = this.where(midi);
      if (place === null) return;
      const size = Math.round(
        Math.max(COUNT_LEAST, Math.min(COUNT_MOST, this.keyW * COUNT_OF_KEY)),
      );
      const mark = element('div', 'tl-kb-count tl-kb-mark', String(n));
      mark.style.fontSize = `${String(size)}px`;
      mark.style.left = `${place.x.toFixed(1)}px`;
      mark.style.top = `${(place.lane + (isWhite(midi) ? 1 : -1) * size * 0.35).toFixed(1)}px`;
      if (still) mark.style.animation = 'none';
      this.over.append(mark);
    }

    private clearCount(): void {
      for (const mark of this.over.querySelectorAll('.tl-kb-count')) mark.remove();
      this.unlit([...this.ends].filter((midi) => !this.held.has(midi)));
      this.ends.clear();
    }
  }

  LessonComponents.register('keyboard', {
    interfaces: ['point', 'count'],
    create: (host, input, environment) => new Keyboard(host, input, environment),
  });
}
