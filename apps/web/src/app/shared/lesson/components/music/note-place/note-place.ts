// Note place: answers by writing a note on a short stave, as on an exam
// paper. A finger on the stave puts the note on the line or space at that
// height in the nearest answer column, dragging moves it a line or a space
// at a time, and the keys under the paper write an accidental in front of
// it or rub it out. The stave, its clef, key and given notes are drawn by
// the score library; the notes written, their ledger lines and accidentals
// are drawn here with the library's own glyphs, so they look the same.
//
// It does not know the answer: it gives what is written as the note it
// sounds once the key signature is applied ('E5', 'C♯3'), so an accidental
// the key already gives counts the same written or not, and the workflow
// tells it what to mark right or wrong. In a lecture a note is given once it
// has stood for SETTLE_MS without another touch (a tap, a drag, a key); in a
// practice, which judges only what is handed in, at once, and a note rubbed
// out is taken back. In a lecture its notes sound on the piano; in a
// practice nothing sounds.
//
// Within a view (fit) the stave keeps steps a finger can hit and its columns
// their room rather than shrinking; a stave wider than the view slides
// sideways (the stage glass's slide), coming to rest with a column in the
// middle, and brings the column in play to the middle by itself.
//
// Inputs: clef (treble, bass, alto, tenor), key (as ABC writes it: 'Eb',
// 'F#m'), columns ([{given: 'D#3', id?}] for a printed note, [{id,
// under?}] for an answer), tag, name, range ([lowest, highest] a note may
// be written at), accidentals (the keys offered). Interfaces: answer,
// point, count, positions.
//   answer.focus item            makes that column the one the keys act on
//   answer.check {item}, right   marks the note written right or wrong
//   answer.demo {item, value}    writes a note for the child, as the paper
//                                writes it ('C3' where the key gives C♯)
//   answer.reveal {item, value}  shows the right note ('C♯3') beside the
//                                child's in the accent, with the accidental
//                                the paper would write
//   answer.clear {item}          rubs a column out, its marks with it
//   answer.lock on               nothing can be written; the keys fold away
//   point.highlight [ids]        lights those columns, given notes too
//   point.label {id: words}      a disc with words over each of those
//   point.clear                  takes the lights and words away
//   count.run {id, to, from}     counts the lines and spaces from the given
//                                note (or `from`) to `to` in a column, a
//                                note climbing step by step; settles once
//                                the last step is up
//   positions.rect item          where a column stands on the screen
// An item of null is the first answer column.
// Events: answer.given {item, value}, answer.taken {item, value: null}.
// State: {notes, checks, reveal, labels, highlight, count, focus, locked}.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  type Timer = ReturnType<typeof setTimeout>;
  type Acc = 'dblflat' | 'flat' | 'natural' | 'sharp' | 'dblsharp';
  type Words = Partial<Record<string, string>>;

  /** A note written: its line or space (0 is the bottom line) and its accidental, if one is written. */
  interface Value {
    readonly pos: number;
    readonly acc: Acc | null;
  }

  interface Pitch {
    readonly letter: string;
    readonly acc: Acc | null;
    readonly octave: number;
  }

  interface Column {
    readonly id: string;
    readonly given: Pitch | null;
    readonly under: string;
  }

  interface Input {
    readonly clef: string;
    readonly key: string;
    readonly columns: readonly Column[];
    readonly tag: string;
    readonly name: string;
    readonly range: readonly [Pitch | null, Pitch | null];
    readonly accidentals: readonly Acc[];
  }

  /** One note drawn here: its head and accidental moved as a whole, and its ledger lines beside it. */
  interface Shape {
    readonly g: SVGGElement;
    readonly body: SVGGElement;
    readonly accG: SVGGElement;
    readonly acc: SVGPathElement;
    readonly ledgers: SVGGElement;
    kind: Acc | null | undefined;
    shown: boolean;
  }

  interface Drawn {
    readonly g: SVGGElement;
    readonly note: Shape;
    readonly rev: SVGGElement;
    readonly revNote: Shape;
  }

  interface CountSpec {
    readonly id: string;
    readonly to: unknown;
    readonly from: unknown;
  }

  interface Count {
    readonly id: string;
    readonly from: number;
    readonly to: number;
    n: number;
    walking: boolean;
  }

  interface Drag {
    readonly id: string;
    pos: number;
    readonly pointer: number;
  }

  interface Glyph {
    readonly d: string;
    readonly dx: number;
    readonly dy: number;
  }

  interface Glyphs {
    readonly head: Glyph;
    readonly acc: ReadonlyMap<Acc, Glyph>;
  }

  interface PlaceState {
    notes: Record<string, string>;
    checks: Record<string, boolean>;
    reveal: Record<string, string>;
    labels: Words;
    highlight: string[];
    count: CountSpec | null;
    focus: string | null;
    locked: boolean;
  }

  const LETTERS = 'CDEFGAB';
  const STEPS = [0, 2, 4, 5, 7, 9, 11];
  const ACCS: readonly Acc[] = ['dblflat', 'flat', 'natural', 'sharp', 'dblsharp'];
  const ALTER: Readonly<Record<Acc, number>> = {
    dblflat: -2,
    flat: -1,
    natural: 0,
    sharp: 1,
    dblsharp: 2,
  };
  /** The same by any name, for what the score library calls a key's accidentals. */
  const ALTER_OF: Readonly<Partial<Record<string, number>>> = ALTER;
  /** How a pitch may write its accidental, ASCII or as printed. */
  const ACC_OF: Readonly<Partial<Record<string, Acc>>> = {
    bb: 'dblflat',
    '𝄫': 'dblflat',
    b: 'flat',
    '♭': 'flat',
    n: 'natural',
    '♮': 'natural',
    '#': 'sharp',
    '♯': 'sharp',
    '##': 'dblsharp',
    x: 'dblsharp',
    '𝄪': 'dblsharp',
  };
  const TOKEN: Readonly<Record<Acc, string>> = {
    dblflat: 'bb',
    flat: 'b',
    natural: 'n',
    sharp: '#',
    dblsharp: 'x',
  };
  /** Each accidental as printed: a sounding name's sign, and the sign on its key. */
  const PRINTED: Readonly<Record<Acc, string>> = {
    dblflat: '𝄫',
    flat: '♭',
    natural: '♮',
    sharp: '♯',
    dblsharp: '𝄪',
  };
  const ABC_ACC: Readonly<Record<Acc, string>> = {
    dblflat: '__',
    flat: '_',
    natural: '=',
    sharp: '^',
    dblsharp: '^^',
  };
  const NAMES: Readonly<Record<Acc, string>> = {
    dblflat: '重降号',
    flat: '降号',
    natural: '还原号',
    sharp: '升号',
    dblsharp: '重升号',
  };
  /** Each clef's bottom line as a step from C0, and its name. */
  const CLEFS: Readonly<Partial<Record<string, readonly [number, string]>>> = {
    treble: [4 * 7 + 2, '高音谱号'],
    bass: [2 * 7 + 4, '低音谱号'],
    alto: [3 * 7 + 3, '中音谱号'],
    tenor: [3 * 7 + 1, '次中音谱号'],
  };
  /** A typed character's accidental, and the double one it gives typed again. */
  const TYPED: Readonly<Partial<Record<string, readonly [Acc, Acc | null]>>> = {
    '#': ['sharp', 'dblsharp'],
    s: ['sharp', 'dblsharp'],
    b: ['flat', 'dblflat'],
    f: ['flat', 'dblflat'],
    n: ['natural', null],
    x: ['dblsharp', null],
  };
  const NUDGE: Readonly<Partial<Record<string, number>>> = { ArrowUp: 1, ArrowDown: -1 };
  const WALK: Readonly<Partial<Record<string, number>>> = { ArrowRight: 1, ArrowLeft: -1 };
  const PAD_STEP: Readonly<Partial<Record<string, number>>> = {
    ArrowRight: 1,
    ArrowDown: 1,
    ArrowLeft: -1,
    ArrowUp: -1,
  };
  const PITCH = /^([A-Ga-g])(𝄫|𝄪|♯|♭|♮|bb|##|#|b|n|x)?(-?\d)$/u;
  const GLYPH_TUNE = 'X:1\nL:1\nK:C clef=none stafflines=1\n__B _B =B ^B ^^B B|';
  const GLYPH_WIDTH = 800;
  const ERASE = 'erase';
  const ICON_ERASE =
    '<path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7z"/><path d="M12 9.5l5 5M17 9.5l-5 5"/>';
  /** Without a range, a note may go three ledger lines below or above the stave, and the space beyond. */
  const LOW_POS = -7;
  const HIGH_POS = 15;
  /** Pixels per drawing unit the stave aims for (a step of about ten pixels), and the least it shrinks to. */
  const PX_PER_UNIT = 2.5;
  const MIN_PX_PER_UNIT = 1.5;
  /** Two columns stand at least this far apart, room for a double flat beside another head. */
  const MIN_GAP_UNITS = 34;
  const MARGIN_UNITS = 7;
  const LEDGER_HALF = 9.5;
  /** Half a column's width, in drawing units, where it stands on the screen. */
  const COLUMN_HALF = 16;
  /** A seal stands right over its note: half a head above its centre. */
  const HEAD_RISE = 4;
  /** A disc with words stands this many steps over its note, and never lower than just over the stave. */
  const BADGE_STEPS = 8;
  const BADGE_MIN_POS = 11;
  const KEY_REACH_PX = 8;
  const SETTLE_MS = 900;
  const DEMO_MS = 700;
  const COUNT_GAP_MS = 450;
  const COUNT_SETTLE_MS = 500;
  const MOVE_MS = 520;
  const PRESS_MS = 140;
  const FLASH_MS = 600;
  const RIPPLE_MS = 600;
  const PLACE_S = 0.9;
  const STEP_S = 0.45;
  const ACC_S = 0.6;
  const VELOCITY = 0.8;
  const EASE = 'cubic-bezier(.6, 0, .25, 1)';

  const util = LessonComponents.util;
  const { element, text, record, shape: svg } = TeachPaper;

  let glyphs: Glyphs | null = null;

  const fixed = (n: number): string => n.toFixed(2);

  /** A pitch as the paper writes it, with its octave: 'Eb4', 'F#3', 'C5', 'E♭5'; none when unreadable. */
  const pitchOf = (value: unknown): Pitch | null => {
    const found = PITCH.exec(text(value).trim());
    if (found === null) return null;
    const [, letter = 'C', sign = '', octave = '4'] = found;
    return { letter: letter.toUpperCase(), acc: ACC_OF[sign] ?? null, octave: Number(octave) };
  };

  /** One drawn note's accidental: its paths without a class, as one path placed against the head's centre. */
  const accGlyph = (note: Element, dx: number, dy: number): Glyph => {
    const paths = [...note.querySelectorAll('path')].filter((one) => !one.hasAttribute('class'));
    return { d: paths.map((one) => one.getAttribute('d') ?? '').join(' '), dx, dy };
  };

  /** The library's whole-note head and its accidentals, each placed so the head's centre is at (0, 0). */
  const glyphsOf = (): Glyphs => {
    glyphs ??= TeachPaper.offScreen(GLYPH_TUNE, GLYPH_WIDTH, (box, line) => {
      const acc = new Map<Acc, Glyph>();
      let head: Glyph = { d: '', dx: 0, dy: -line };
      box.querySelectorAll('.abcjs-note').forEach((note, i) => {
        const drawn = note.querySelector<SVGPathElement>('.abcjs-notehead');
        if (drawn === null) return;
        const hb = drawn.getBBox();
        const dx = -(hb.x + hb.width / 2);
        const kind = ACCS.at(i);
        if (kind === undefined) head = { d: drawn.getAttribute('d') ?? '', dx, dy: -line };
        else acc.set(kind, accGlyph(note, dx, -line));
      });
      return { head, acc };
    });
    return glyphs;
  };

  /** A key's accidentals as how far each letter is raised or lowered. */
  const altersOf = (key: TeachSigns): Partial<Record<string, number>> =>
    Object.fromEntries(
      Object.entries(key).map(([letter, acc]) => [letter, ALTER_OF[acc ?? ''] ?? 0]),
    );

  const columnsOf = (value: unknown): Column[] =>
    util.list<unknown>(value).map((one, i) => {
      const column = record(one);
      const given = pitchOf(column['given']);
      const id = text(column['id']);
      const fallback = given === null ? String(i) : `given${String(i)}`;
      return { id: id === '' ? fallback : id, given, under: text(column['under']) };
    });

  const inputOf = (value: unknown): Input => {
    const input = record(value);
    const clef = text(input['clef']);
    const range = util.list<unknown>(input['range']);
    const offered = util.list<unknown>(input['accidentals']);
    return {
      clef: CLEFS[clef] === undefined ? 'treble' : clef,
      key: text(input['key']) || 'C',
      columns: columnsOf(input['columns']),
      tag: text(input['tag']),
      name: text(input['name']),
      range: [pitchOf(range.at(0)), pitchOf(range.at(1))],
      accidentals: offered.length === 0 ? ACCS : ACCS.filter((acc) => offered.includes(acc)),
    };
  };

  const countSpecOf = (value: unknown): CountSpec | null => {
    const given = record(value);
    const id = text(given['id']);
    return id === '' ? null : { id, to: given['to'], from: given['from'] ?? null };
  };

  class NotePlace extends LessonComponents.Base implements LessonComponentInstance {
    private readonly input: Input;
    private readonly lecture: boolean;
    private readonly answers: string[];
    private readonly base: number;
    private readonly lo: number;
    private readonly hi: number;
    private readonly root = element('div', 'tl-np');
    private readonly paper = element('div', 'tl-np-paper tl-grain');
    private readonly box = element('div', 'tl-np-box');
    private readonly row = element('div', 'tl-np-row');
    /** Keeps room above and below the stave; the score library draws into the score inside it. */
    private readonly drawing = element('div', 'tl-np-drawing');
    private readonly score = element('div', 'tl-np-score');
    private readonly under = element('div', 'tl-np-under');
    private readonly overlay = element('div', 'tl-np-overlay');
    private readonly padWrap = element('div', 'tl-np-padwrap');
    private readonly pad = element('div', 'tl-tray tl-np-pad');
    private readonly layer = element('div', 'tl-layer');
    private readonly slide = StageGlass.slide(this.box, this.row, 'x', false);
    private readonly keys = new Map<string, HTMLButtonElement>();
    private readonly values = new Map<string, Value>();
    private readonly verdict = new Map<string, boolean>();
    private readonly revealed = new Map<string, Value>();
    private labels: Words = {};
    private held: string[] = [];
    private locked = false;
    private cur: string | null;
    private counted: Count | null = null;
    private countSpec: CountSpec | null = null;
    private drag: Drag | null = null;
    private settling: Timer | undefined;
    private timers: Timer[] = [];
    private voices: LessonPianoVoice[] = [];
    private view: LessonSize | null = null;
    private viewKey = '';
    private padShown: boolean | null = null;
    private sliding = false;
    private keyAlter: Partial<Record<string, number>> = {};
    private svgEl: SVGSVGElement | null = null;
    private band: SVGRectElement | null = null;
    private marks: SVGGElement | null = null;
    private readonly colEls = new Map<string, Drawn>();
    private readonly cx = new Map<string, number>();
    private readonly revealX = new Map<string, number>();
    private readonly givenEl = new Map<string, Element>();
    private bottomY = 0;
    private step = 1;
    private lineH = 1;

    private readonly commands: Readonly<Record<string, TeachCommand | undefined>> = {
      'answer.focus': (value) => {
        const id = this.idOf(value);
        if (id !== null) this.cur = id;
        this.apply(true);
      },
      'answer.check': (value, _hurry, right) => {
        const id = this.idOf(record(value)['item']);
        if (id !== null) this.verdict.set(id, right === true);
        this.apply(true);
      },
      'answer.reveal': (value) => {
        this.reveal(record(value));
      },
      'answer.clear': (value) => {
        this.clearAnswer(record(value)['item']);
      },
      'answer.demo': (value, hurry) => this.demo(record(value), hurry),
      'answer.lock': (value) => {
        this.locked = value !== false;
        this.drag = null;
        this.stop();
        this.apply(true);
      },
      'point.highlight': (value) => {
        this.held = this.known(value);
        this.apply(true);
      },
      'point.label': (value) => {
        this.labels = this.answerWords(value);
        this.apply(true);
      },
      'point.clear': () => {
        this.held = [];
        this.labels = {};
        this.apply(true);
      },
      'count.run': (value, hurry) => this.countRun(value, hurry),
      'positions.rect': (value) => this.rectOf(value),
    };

    readonly call = TeachPaper.commands('note-place', this.commands);

    constructor(holder: HTMLElement, input: unknown, environment: LessonComponentEnvironment) {
      super();
      this.input = inputOf(input);
      this.lecture = environment['mode'] !== 'practice';
      this.answers = this.input.columns.filter((one) => one.given === null).map((one) => one.id);
      this.base = (CLEFS[this.input.clef] ?? [0])[0];
      const [low, high] = this.input.range;
      this.lo = low === null ? LOW_POS : this.posOf(low);
      this.hi = high === null ? HIGH_POS : this.posOf(high);
      this.cur = this.answers.at(0) ?? null;
      this.assemble(holder);
      this.listen();
      this.build();
    }

    override fit(view: LessonSize | null): null {
      const given = TeachPaper.view(view);
      const key =
        given === null
          ? ''
          : `${String(Math.round(given.width))}x${String(Math.round(given.height))}`;
      if (key === this.viewKey) return null;
      this.viewKey = key;
      this.view = given;
      this.build();
      return null;
    }

    override getState(): PlaceState {
      const written = (map: ReadonlyMap<string, Value>) =>
        Object.fromEntries([...map].map(([id, value]) => [id, this.written(value)]));
      return {
        notes: written(this.values),
        checks: Object.fromEntries(this.verdict),
        reveal: written(this.revealed),
        labels: { ...this.labels },
        highlight: [...this.held],
        count: this.countSpec === null ? null : { ...this.countSpec },
        focus: this.cur,
        locked: this.locked,
      };
    }

    override setState(state: unknown): void {
      // A state is one getState gave, kept by the player; what it leaves out starts blank.
      const given = record(util.clone(state));
      this.stop();
      this.drag = null;
      this.fill(this.values, given['notes']);
      this.fill(this.revealed, given['reveal']);
      this.verdict.clear();
      for (const [id, right] of Object.entries(record(given['checks']))) {
        if (this.answers.includes(id) && typeof right === 'boolean') this.verdict.set(id, right);
      }
      this.labels = this.answerWords(given['labels']);
      this.held = this.known(given['highlight']);
      this.locked = given['locked'] === true;
      this.cur = this.idOf(given['focus']);
      this.countSpec = countSpecOf(given['count']);
      this.counted = this.countSpec === null ? null : this.countOf(this.countSpec);
      if (this.counted !== null) this.counted.n = this.stepsOf(this.counted);
      TeachPaper.hold(this.root);
      this.apply(false);
      this.drawCount(false);
    }

    override stop(): void {
      this.unsettle();
      for (const timer of this.timers.splice(0)) clearTimeout(timer);
      for (const voice of this.voices.splice(0)) voice.stop();
      if (this.counted?.walking === true) {
        this.counted.walking = false;
        this.drawCount(false);
      }
    }

    // ---------- Pitches ----------

    private posOf(pitch: Pitch): number {
      return pitch.octave * 7 + LETTERS.indexOf(pitch.letter) - this.base;
    }

    private at(pos: number): { letter: string; octave: number } {
      const d = this.base + pos;
      const octave = Math.floor(d / 7);
      return { letter: LETTERS.charAt(d - octave * 7), octave };
    }

    private clamp(pos: number): number {
      return Math.max(this.lo, Math.min(this.hi, pos));
    }

    /** How a note written at a place with an accidental sounds once the key is applied: its name and its key on the piano. */
    private sounding(value: Value): { name: string; midi: number } {
      const { letter, octave } = this.at(value.pos);
      const alter = value.acc === null ? (this.keyAlter[letter] ?? 0) : ALTER[value.acc];
      const sign = alter === 0 ? '' : PRINTED[ACCS.at(alter + 2) ?? 'natural'];
      return {
        name: `${letter}${sign}${String(octave)}`,
        midi: 12 * (octave + 1) + (STEPS.at(LETTERS.indexOf(letter)) ?? 0) + alter,
      };
    }

    /** A note as the paper writes it: 'C#3', 'C3', or 'Cn3' for a natural. */
    private written(value: Value): string {
      const { letter, octave } = this.at(value.pos);
      return `${letter}${value.acc === null ? '' : TOKEN[value.acc]}${String(octave)}`;
    }

    /** A pitch from a command, as written; one outside the range is left out. */
    private toValue(written: unknown): Value | null {
      const pitch = pitchOf(written);
      if (pitch === null) return null;
      const pos = this.posOf(pitch);
      return pos < this.lo || pos > this.hi ? null : { pos, acc: pitch.acc };
    }

    /** A sounding name ('C♯3') as the paper writes it on this stave: no accidental where the key gives it, one where the key would change it. */
    private spell(name: unknown): Value | null {
      const pitch = pitchOf(name);
      if (pitch === null) return null;
      const alter = pitch.acc === null ? 0 : ALTER[pitch.acc];
      const key = this.keyAlter[pitch.letter] ?? 0;
      const acc = alter === key ? null : (ACCS.at(alter + 2) ?? null);
      const pos = this.posOf(pitch);
      return pos < this.lo || pos > this.hi ? null : { pos, acc };
    }

    /** The column an item names: null the first answer column, else an answer column by id. */
    private idOf(item: unknown): string | null {
      if (item === null || item === undefined) return this.answers.at(0) ?? null;
      const id = text(item);
      return this.answers.includes(id) ? id : null;
    }

    /** Single-column staves emit null; multi-column staves emit each column's id so every point matches. */
    private itemOf(id: string): string | null {
      return this.answers.length === 1 ? null : id;
    }

    /** The columns a list names that the stave has, given notes included. */
    private known(value: unknown): string[] {
      return util
        .list<unknown>(value)
        .map(text)
        .filter((id) => this.cx.has(id));
    }

    /** Words over answer columns only. */
    private answerWords(value: unknown): Words {
      return Object.fromEntries(
        Object.entries(TeachPaper.words(value)).filter(([id]) => this.answers.includes(id)),
      );
    }

    /** Where counting starts in a column: the given note nearest before it, or the middle line. */
    private startPos(id: string): number {
      const at = this.input.columns.findIndex((one) => one.id === id);
      const before = this.input.columns.slice(0, Math.max(0, at)).reverse();
      const given = before.find((one) => one.given !== null)?.given ?? null;
      return this.clamp(given === null ? 4 : this.posOf(given));
    }

    private fill(into: Map<string, Value>, from: unknown): void {
      into.clear();
      for (const [id, written] of Object.entries(record(from))) {
        const value = this.answers.includes(id) ? this.toValue(written) : null;
        if (value !== null) into.set(id, value);
      }
    }

    // ---------- Building ----------

    private assemble(holder: HTMLElement): void {
      if (this.input.tag !== '') this.paper.append(element('div', 'tl-np-tag', this.input.tag));
      this.box.tabIndex = this.answers.length > 0 ? 0 : -1;
      this.box.setAttribute('role', 'group');
      this.drawing.append(this.score);
      this.row.append(this.drawing);
      if (this.input.columns.some((one) => one.under !== '')) this.row.append(this.under);
      this.row.append(this.overlay);
      this.box.append(this.row);
      this.paper.append(this.box);
      this.root.append(this.paper);
      if (this.input.name !== '') {
        const name = element('div', 'tl-np-name');
        TeachPaper.write(name, this.input.name);
        this.root.append(name);
      }
      this.pad.setAttribute('role', 'group');
      this.pad.setAttribute('aria-label', '升降号');
      this.input.accidentals.forEach((acc, i) => {
        TeachPaper.write(this.addKey(`acc:${acc}`, NAMES[acc], i === 0), PRINTED[acc]);
      });
      const erase = this.addKey(ERASE, '擦掉这个音', this.input.accidentals.length === 0);
      erase.classList.add('tl-ebony');
      TeachPaper.drawing(erase, ICON_ERASE, '0 0 24 24');
      this.padWrap.append(this.pad);
      this.root.append(this.padWrap, this.layer);
      TeachPaper.mount(holder, this.root);
    }

    private addKey(id: string, label: string, first: boolean): HTMLButtonElement {
      const key = element('button', 'tl-key tl-np-key');
      key.type = 'button';
      key.dataset['key'] = id;
      key.tabIndex = first ? 0 : -1;
      key.setAttribute('aria-label', label);
      if (id !== ERASE) key.setAttribute('aria-pressed', 'false');
      this.pad.append(key);
      this.keys.set(id, key);
      return key;
    }

    /** Draws the stave again for the width it has; what is written and every mark come back at once. */
    private build(): void {
      this.stop();
      this.drag = null;
      this.root.style.maxWidth =
        this.view === null ? '' : `${String(Math.floor(this.view.width))}px`;
      TeachPaper.hold(this.root);
      this.overlay.replaceChildren();
      this.render();
      this.box.classList.toggle('tl-np-sliding', this.sliding);
      this.placeUnder();
      this.padShown = null;
      this.slide.moveTo(0, false);
      this.apply(false);
      this.drawCount(false);
    }

    /** The score library's notation: the given notes as written, two placeholders on the middle line for each answer column and the place beside it where the right note shows. */
    private abc(): string {
      const middle = this.at(4);
      const note = (letter: string, octave: number, acc: Acc | null): string => {
        const high = octave >= 5 ? letter.toLowerCase() + "'".repeat(Math.max(0, octave - 5)) : '';
        const written = high === '' ? letter + ','.repeat(Math.max(0, 4 - octave)) : high;
        return (acc === null ? '' : ABC_ACC[acc]) + written;
      };
      const tokens = this.input.columns.flatMap((one) =>
        one.given === null
          ? [note(middle.letter, middle.octave, null), note(middle.letter, middle.octave, null)]
          : [note(one.given.letter, one.given.octave, one.given.acc)],
      );
      return `X:1\nL:1\n%%stretchlast 1\nK:${this.input.key} clef=${this.input.clef}\n${tokens.join(' ')} |]`;
    }

    /**
     * Draws the stave for its width, aiming for steps about ten pixels apart;
     * within a view it is drawn wider when its columns need it, and slides
     * when wider than the view.
     */
    private render(): void {
      const width = Math.max(160, this.box.clientWidth || 300);
      this.row.style.width = '';
      const most = this.view === null ? width / MIN_PX_PER_UNIT : Infinity;
      const units = this.drawAt(width / PX_PER_UNIT, most);
      const need = Math.ceil(units * PX_PER_UNIT);
      this.sliding = this.view !== null && need > width + 1;
      this.row.style.width = this.sliding ? `${String(need)}px` : '';
      this.measure();
    }

    /**
     * Draws the tune for a width in drawing units; when columns would stand
     * closer than a head and an accidental it draws again wider (so smaller
     * in the same room), up to the most. Returns the width drawn at.
     */
    private drawAt(start: number, most: number): number {
      let units = start;
      for (let attempt = 0; attempt < 6; attempt++) {
        const tune = ABCJS.renderAbc(this.score, this.abc(), {
          add_classes: true,
          responsive: 'resize',
          staffwidth: units,
          paddingtop: 0,
          paddingbottom: 0,
          paddingleft: 0,
          paddingright: 0,
        }).at(0);
        this.keyAlter = tune === undefined ? {} : altersOf(TeachPaper.keyOf(tune));
        const xs = this.centres();
        const gap = Math.min(Infinity, ...xs.slice(1).map((x, i) => x - (xs.at(i) ?? 0)));
        if (gap >= MIN_GAP_UNITS || units >= most) return units;
        units = Math.min(most, units + (MIN_GAP_UNITS - gap) * xs.length);
      }
      return units;
    }

    private centres(): number[] {
      const heads = this.score.querySelectorAll<SVGGraphicsElement>('.abcjs-note .abcjs-notehead');
      return [...heads].map((head) => {
        const box = head.getBBox();
        return box.x + box.width / 2;
      });
    }

    /** Reads the stave's lines and columns off the drawing, keeps room above and below it for every note, and lays the answer layers over it. */
    private measure(): void {
      const drawn = this.score.querySelector('svg');
      this.svgEl = drawn;
      if (drawn === null) return;
      drawn.removeAttribute('tabindex');
      drawn.setAttribute('aria-hidden', 'true');
      const lines = [...drawn.querySelectorAll<SVGGraphicsElement>('.abcjs-staff path')];
      const top = lines.at(0)?.getBBox();
      const bottom = lines.at(-1)?.getBBox();
      if (top === undefined || bottom === undefined) return;
      const topY = top.y + top.height / 2;
      this.bottomY = bottom.y + bottom.height / 2;
      this.step = (this.bottomY - topY) / 8;
      this.lineH = top.height;
      this.columns(drawn);
      const viewBox = drawn.viewBox.baseVal;
      const unit = this.score.clientWidth / (viewBox.width || 1);
      const above = viewBox.y - (this.yOf(this.hi) - MARGIN_UNITS);
      const below = this.yOf(this.lo) + MARGIN_UNITS - (viewBox.y + viewBox.height);
      this.drawing.style.paddingTop = `${fixed(Math.max(0, above * unit))}px`;
      this.drawing.style.paddingBottom = `${fixed(Math.max(0, below * unit))}px`;
      this.layers(drawn);
    }

    /** Each column's centre; the placeholders go once measured. */
    private columns(drawn: SVGSVGElement): void {
      const notes = [...drawn.querySelectorAll<SVGGElement>('.abcjs-note')];
      const centre = (g: Element | undefined): number => {
        const box = g?.querySelector<SVGGraphicsElement>('.abcjs-notehead')?.getBBox();
        return box === undefined ? 0 : box.x + box.width / 2;
      };
      this.cx.clear();
      this.revealX.clear();
      this.givenEl.clear();
      let k = 0;
      for (const column of this.input.columns) {
        const here = notes.at(k);
        this.cx.set(column.id, centre(here));
        if (column.given !== null) {
          if (here !== undefined) this.givenEl.set(column.id, here);
          k += 1;
          continue;
        }
        const beside = notes.at(k + 1);
        this.revealX.set(column.id, centre(beside));
        here?.remove();
        beside?.remove();
        k += 2;
      }
    }

    /** Where the stave's lines run free of the clef, key and final bar line. */
    private open(drawn: SVGSVGElement): readonly [number, number] {
      let start = 0;
      let end = Infinity;
      for (const one of drawn.querySelectorAll<SVGGraphicsElement>('.abcjs-staff-extra')) {
        const box = one.getBBox();
        start = Math.max(start, box.x + box.width);
      }
      for (const one of drawn.querySelectorAll<SVGGraphicsElement>('.abcjs-bar')) {
        end = Math.min(end, one.getBBox().x);
      }
      return [start, Number.isFinite(end) ? end : start + 100];
    }

    /** The band under the finger (under the stave lines), each answer column and its revealed note, and the marks over everything. */
    private layers(drawn: SVGSVGElement): void {
      const [start, end] = this.open(drawn);
      this.band = svg('rect', {
        class: 'tl-np-band',
        x: start + 2,
        y: 0,
        width: Math.max(10, end - start - 4),
        height: this.step * 1.1,
        rx: 1.5,
      });
      drawn.insertBefore(this.band, drawn.firstChild);
      this.marks = svg('g', { class: 'tl-np-marks' });
      this.colEls.clear();
      for (const id of this.answers) {
        const g = svg('g', { class: 'tl-np-col tl-np-empty', 'data-id': id });
        const note = this.shapeOf();
        g.append(note.ledgers, note.g);
        const rev = svg('g', { class: 'tl-np-reveal', 'data-id': id });
        const revNote = this.shapeOf();
        rev.append(revNote.ledgers, revNote.g);
        drawn.append(g, rev);
        this.colEls.set(id, { g, note, rev, revNote });
      }
      drawn.append(this.marks);
    }

    /** One note drawn with the library's glyphs: a head on (0, 0) and an accidental in front of it, moved as a whole. */
    private shapeOf(): Shape {
      const { head } = glyphsOf();
      const g = svg('g', { class: 'tl-np-note' });
      const body = svg('g', { class: 'tl-np-body' });
      const accG = svg('g', { class: 'tl-np-acc' });
      const acc = svg('path', { d: '' });
      const ledgers = svg('g', { class: 'tl-np-ledgers' });
      accG.append(acc);
      const headPath = svg('path', {
        class: 'tl-np-head',
        d: head.d,
        transform: `translate(${fixed(head.dx)} ${fixed(head.dy)})`,
      });
      body.append(accG, headPath);
      g.append(body);
      return { g, body, accG, acc, ledgers, kind: undefined, shown: false };
    }

    private placeUnder(): void {
      this.under.replaceChildren();
      for (const column of this.input.columns) {
        if (column.under === '') continue;
        const words = element('span');
        TeachPaper.write(words, column.under);
        words.style.left = `${fixed(this.inRow(this.cx.get(column.id) ?? 0, 0).x)}px`;
        this.under.append(words);
      }
    }

    // ---------- Places ----------

    private yOf(pos: number): number {
      return this.bottomY - pos * this.step;
    }

    /** The drawing's own matrix to the screen, once it is laid out. */
    private matrix(): DOMMatrix | null {
      return this.svgEl?.getScreenCTM() ?? null;
    }

    /** A point of the drawing on the screen. */
    private screen(x: number, y: number): DOMPoint {
      return new DOMPoint(x, y).matrixTransform(this.matrix() ?? undefined);
    }

    /** A point on the screen in the drawing's own units. */
    private local(clientX: number, clientY: number): DOMPoint {
      return new DOMPoint(clientX, clientY).matrixTransform(this.matrix()?.inverse());
    }

    /** The scale the stage draws the component at: screen pixels to its own. */
    private scale(): number {
      return this.root.getBoundingClientRect().width / (this.root.offsetWidth || 1) || 1;
    }

    /** A point of the drawing as pixels inside the row, which slides with the stave. */
    private inRow(x: number, y: number): { x: number; y: number } {
      const point = this.screen(x, y);
      const row = this.row.getBoundingClientRect();
      const k = this.scale();
      return { x: (point.x - row.left) / k, y: (point.y - row.top) / k };
    }

    /** The line or space at a height of the drawing. */
    private stepAt(y: number): number {
      return this.clamp(Math.round((this.bottomY - y) / this.step));
    }

    /** The answer column nearest a point across the drawing. */
    private colAt(x: number): string | null {
      let best: string | null = null;
      let distance = Infinity;
      for (const id of this.answers) {
        const away = Math.abs((this.cx.get(id) ?? 0) - x);
        if (away < distance) {
          distance = away;
          best = id;
        }
      }
      return best;
    }

    /** Slides a sliding stave so a column is in the middle. */
    private showCol(id: string | null, animated: boolean): void {
      const x = id === null ? undefined : this.cx.get(id);
      if (!this.sliding || x === undefined) return;
      this.slide.moveTo(this.box.clientWidth / 2 - this.inRow(x, 0).x, animated);
    }

    /** Where a dragged stave comes to rest: with the nearest column in the middle. */
    private rest(): void {
      const half = this.box.clientWidth / 2;
      const now = this.slide.offset;
      let best = now;
      for (const column of this.input.columns) {
        const offset = half - this.inRow(this.cx.get(column.id) ?? 0, 0).x;
        if (best === now || Math.abs(offset - now) < Math.abs(best - now)) best = offset;
      }
      this.slide.moveTo(best, true);
    }

    private rectOf(item: unknown): TeachRect | null {
      const id = item === null || item === undefined ? this.answers.at(0) : text(item);
      const x = id === undefined ? undefined : this.cx.get(id);
      if (x === undefined || this.matrix() === null) return TeachPaper.rect(this.paper);
      const from = this.screen(x - COLUMN_HALF, this.yOf(Math.min(this.hi, 12)));
      const to = this.screen(x + COLUMN_HALF, this.yOf(Math.max(this.lo, -4)));
      return { left: from.x, top: from.y, width: to.x - from.x, height: to.y - from.y };
    }

    // ---------- Drawing the state ----------

    /** Puts a note shape at a place with an accidental; it glides there, a new accidental pops in. */
    private shape(shape: Shape, x: number, value: Value, animated: boolean): void {
      shape.g.style.transform = `translate(${fixed(x)}px, ${fixed(this.yOf(value.pos))}px)`;
      if (shape.kind === value.acc) return;
      shape.kind = value.acc;
      const glyph = value.acc === null ? undefined : glyphsOf().acc.get(value.acc);
      shape.acc.setAttribute('d', glyph?.d ?? '');
      const moved = glyph === undefined ? '' : `translate(${fixed(glyph.dx)} ${fixed(glyph.dy)})`;
      shape.acc.setAttribute('transform', moved);
      shape.accG.classList.remove('tl-pop');
      if (glyph === undefined || !animated) return;
      shape.accG.getBBox();
      shape.accG.classList.add('tl-pop');
    }

    /** A note shape that appears now: put in place without gliding, then popping up. */
    private land(shape: Shape, x: number, value: Value): void {
      shape.g.style.transition = 'none';
      this.shape(shape, x, value, false);
      shape.g.getBoundingClientRect();
      shape.g.style.transition = '';
      shape.body.classList.remove('tl-pop');
      shape.body.getBBox();
      shape.body.classList.add('tl-pop');
    }

    /** Puts a note and its ledger lines at a value, or takes them away; a note that was not there lands. */
    private put(shape: Shape, x: number, value: Value | null, move: boolean): void {
      if (value !== null && !shape.shown && move) this.land(shape, x, value);
      else if (value !== null) this.shape(shape, x, value, move);
      this.ledgers(shape.ledgers, value?.pos ?? null, x, move);
      shape.shown = value !== null;
    }

    /** The ledger lines a note at a place needs; ones that stay are kept, new ones pop in. */
    private ledgers(g: SVGGElement, pos: number | null, x: number, animated: boolean): void {
      const want: number[] = [];
      for (let p = 10; pos !== null && p <= pos; p += 2) want.push(p);
      for (let p = -2; pos !== null && p >= pos; p -= 2) want.push(p);
      const have = new Set<number>();
      for (const line of [...g.children]) {
        const at = Number(line.getAttribute('data-pos'));
        if (want.includes(at) && Number(line.getAttribute('data-x')) === x) have.add(at);
        else line.remove();
      }
      for (const at of want.filter((one) => !have.has(one))) {
        const line = svg('rect', {
          class: `tl-np-ledger${animated ? ' tl-pop' : ''}`,
          x: x - LEDGER_HALF,
          y: this.yOf(at) - this.lineH / 2,
          width: LEDGER_HALF * 2,
          height: this.lineH,
          'data-pos': at,
          'data-x': x,
        });
        g.append(line);
      }
    }

    /** Draws everything the state holds; a sliding stave brings the column the keys act on to the middle. */
    private apply(animated: boolean): void {
      const move = animated && !TeachPaper.still();
      this.root.classList.toggle('tl-np-locked', this.locked);
      this.showCol(this.cur, move);
      for (const [id, drawn] of this.colEls) this.applyColumn(id, drawn, move);
      for (const [id, note] of this.givenEl) {
        note.classList.toggle('tl-np-lit', this.held.includes(id));
      }
      const drag = this.drag;
      this.band?.classList.toggle('tl-np-on', drag !== null);
      if (drag !== null) this.band?.setAttribute('y', fixed(this.yOf(drag.pos) - this.step * 0.55));
      for (const id of this.answers) {
        this.sealOver(id, move);
        this.badgeOver(id, move);
      }
      this.caret();
      this.applyKeys();
      this.showPad(!this.locked, move);
    }

    /** What a column shows: its note, or where the finger is taking it. */
    private shownAt(id: string): Value | null {
      const value = this.values.get(id) ?? null;
      const drag = this.drag;
      if (drag?.id !== id) return value;
      return { pos: drag.pos, acc: value?.acc ?? null };
    }

    private applyColumn(id: string, drawn: Drawn, move: boolean): void {
      const shown = this.shownAt(id);
      const verdict = shown === null ? undefined : this.verdict.get(id);
      const classes = drawn.g.classList;
      classes.toggle('tl-np-empty', shown === null);
      classes.toggle('tl-np-dragging', this.drag?.id === id);
      classes.toggle('tl-np-right', verdict === true);
      classes.toggle('tl-np-wrong', verdict === false);
      classes.toggle('tl-np-lit', this.held.includes(id));
      this.put(drawn.note, this.cx.get(id) ?? 0, shown, move);
      const right = this.revealed.get(id) ?? null;
      drawn.rev.style.display = right === null ? 'none' : '';
      this.put(drawn.revNote, this.revealX.get(id) ?? 0, right, move);
    }

    /** A point in the overlay that a seal or a disc hangs from, made once per column. */
    private anchor(kind: string, id: string): HTMLElement {
      const found = this.overlay.querySelector<HTMLElement>(`.${kind}[data-id="${id}"]`);
      if (found !== null) return found;
      const made = element('span', `tl-np-anchor ${kind}`);
      made.dataset['id'] = id;
      made.setAttribute('aria-hidden', 'true');
      this.overlay.append(made);
      return made;
    }

    private hang(anchor: HTMLElement, id: string, y: number): void {
      const at = this.inRow(this.cx.get(id) ?? 0, y);
      anchor.style.left = `${fixed(at.x)}px`;
      anchor.style.top = `${fixed(at.y)}px`;
    }

    /** A seal right over a note judged, made again only when the verdict changes. */
    private sealOver(id: string, move: boolean): void {
      const anchor = this.anchor('tl-np-seal', id);
      const value = this.values.get(id);
      const verdict = value === undefined ? undefined : this.verdict.get(id);
      const seal = verdict === undefined ? null : verdict ? 'right' : 'wrong';
      if (anchor.dataset['seal'] !== String(seal)) TeachPaper.seal(anchor, seal, move);
      anchor.dataset['seal'] = String(seal);
      this.hang(anchor, id, this.yOf(value?.pos ?? 0) - HEAD_RISE);
    }

    /** A disc with words high over its column, made again only when the words change. */
    private badgeOver(id: string, move: boolean): void {
      const anchor = this.anchor('tl-np-badge', id);
      const words = this.labels[id] ?? null;
      if (anchor.dataset['words'] !== String(words)) TeachPaper.badge(anchor, words, move);
      anchor.dataset['words'] = String(words);
      const pos = (this.values.get(id)?.pos ?? 0) + BADGE_STEPS;
      this.hang(anchor, id, this.yOf(Math.max(BADGE_MIN_POS, pos)));
    }

    /** A caret under the column in play, when there are several. */
    private caret(): void {
      const shown = this.answers.length > 1 && !this.locked && this.cur !== null;
      let caret = this.overlay.querySelector<HTMLElement>('.tl-np-caret');
      if (!shown) {
        caret?.remove();
        return;
      }
      if (caret === null) {
        caret = element('span', 'tl-np-caret');
        caret.setAttribute('aria-hidden', 'true');
        this.overlay.append(caret);
      }
      const at = this.inRow(this.cx.get(this.cur ?? '') ?? 0, this.yOf(this.lo) + 5);
      caret.style.left = `${fixed(at.x)}px`;
      caret.style.top = `${fixed(at.y)}px`;
    }

    /** The key of the accidental the note in play carries stays pressed in; the stave says what is written. */
    private applyKeys(): void {
      const value = this.cur === null ? undefined : this.values.get(this.cur);
      const pressed = value?.acc === undefined || value.acc === null ? '' : `acc:${value.acc}`;
      for (const [id, key] of this.keys) {
        if (id === ERASE) continue;
        key.classList.toggle('tl-np-on', id === pressed);
        key.setAttribute('aria-pressed', String(id === pressed));
      }
      const clef = CLEFS[this.input.clef]?.[1] ?? '';
      const now = value === undefined ? '还没有写音' : `写的是 ${this.sounding(value).name}`;
      this.box.setAttribute(
        'aria-label',
        `${clef}的谱，${now}。上下方向键挪音，左右方向键换一格，按 #、b、n、x 写升降号，退格键擦掉`,
      );
    }

    /** The tray of keys folds away once locked and opens again when unlocked. */
    private showPad(show: boolean, move: boolean): void {
      if (this.padShown === show) return;
      const first = this.padShown === null;
      this.padShown = show;
      const wrap = this.padWrap;
      for (const one of wrap.getAnimations()) one.cancel();
      wrap.setAttribute('aria-hidden', String(!show));
      wrap.inert = !show;
      wrap.style.height = show ? '' : '0px';
      wrap.style.visibility = show ? '' : 'hidden';
      if (move && !first) this.foldPad(show);
    }

    /** The tray's height glides and its keys fade. */
    private foldPad(show: boolean): void {
      const wrap = this.padWrap;
      wrap.style.height = '';
      wrap.style.visibility = '';
      const full = wrap.offsetHeight;
      wrap.style.height = show ? '' : '0px';
      const fold = wrap.animate(
        [
          { height: `${String(show ? 0 : full)}px`, opacity: show ? 0 : 1 },
          { height: `${String(show ? full : 0)}px`, opacity: show ? 1 : 0 },
        ],
        { duration: MOVE_MS, easing: EASE },
      );
      fold.onfinish = () => {
        if (this.padShown === false) wrap.style.visibility = 'hidden';
      };
    }

    // ---------- Counting ----------

    private countOf(spec: CountSpec): Count | null {
      const id = this.idOf(spec.id);
      const end = this.toValue(spec.to);
      if (id === null || end === null) return null;
      const from = spec.from === null ? null : this.toValue(spec.from);
      const start = from === null ? this.startPos(id) : from.pos;
      return { id, from: start, to: end.pos, n: 0, walking: false };
    }

    private stepsOf(count: Count): number {
      return Math.abs(count.to - count.from) + 1;
    }

    private countRun(value: unknown, hurry: boolean): Promise<void> | undefined {
      this.stop();
      const spec = countSpecOf(value);
      const count = spec === null ? null : this.countOf(spec);
      this.countSpec = count === null ? null : spec;
      this.counted = count;
      if (count === null) {
        this.drawCount(false);
        return undefined;
      }
      const steps = this.stepsOf(count);
      this.showCol(count.id, !hurry);
      if (hurry || TeachPaper.still()) {
        count.n = steps;
        this.drawCount(false);
        return hurry ? undefined : util.sleep(COUNT_SETTLE_MS);
      }
      for (let i = 1; i <= steps; i++) {
        const next = () => {
          this.countStep(count, i);
        };
        this.timers.push(setTimeout(next, COUNT_GAP_MS * (i - 1)));
      }
      return util.sleep(steps * COUNT_GAP_MS + COUNT_SETTLE_MS);
    }

    /** One step counted: a dot on it, its number beside it, the climbing note on it, its pitch sounding. */
    private countStep(count: Count, i: number): void {
      const direction = count.to >= count.from ? 1 : -1;
      count.n = i;
      count.walking = true;
      this.drawCount(true);
      this.sound(this.sounding({ pos: count.from + direction * (i - 1), acc: null }).midi, STEP_S);
      if (i < this.stepsOf(count)) return;
      this.timers.push(
        setTimeout(() => {
          count.walking = false;
          this.drawCount(false);
        }, COUNT_GAP_MS),
      );
    }

    /** The count in state: a dot on every step passed, the number beside the last, and while counting a note climbing from step to step. */
    private drawCount(move: boolean): void {
      this.marks?.querySelector('.tl-np-count')?.remove();
      const count = this.counted;
      const x = count === null ? undefined : this.cx.get(count.id);
      if (count === null || x === undefined || count.n === 0 || this.marks === null) return;
      this.marks.append(this.countMarks(count, x, move));
    }

    private countMarks(count: Count, x: number, move: boolean): SVGGElement {
      const g = svg('g', { class: 'tl-np-count' });
      const direction = count.to >= count.from ? 1 : -1;
      const last = count.from + direction * (count.n - 1);
      for (let i = 0; i < count.n; i++) {
        const pop = move && i === count.n - 1 ? ' tl-pop' : '';
        const cy = this.yOf(count.from + direction * i);
        g.append(svg('circle', { class: `tl-np-dot${pop}`, cx: x + 13, cy, r: 1.5 }));
      }
      const number = svg('text', {
        class: `tl-np-num${move ? ' tl-pop' : ''}`,
        x: x + 17,
        y: this.yOf(last) + 2.8,
      });
      number.textContent = String(count.n);
      g.append(number);
      const from = move && count.n > 1 ? last - direction : last;
      if (count.walking) g.prepend(this.ghost(x, from, last));
      return g;
    }

    /** The note climbing the steps: put on the step before, then gliding to the one counted. */
    private ghost(x: number, from: number, to: number): SVGGElement {
      const ghost = this.shapeOf();
      ghost.g.classList.add('tl-np-ghost');
      ghost.g.style.transition = 'none';
      this.shape(ghost, x, { pos: from, acc: null }, false);
      if (from !== to) {
        requestAnimationFrame(() => {
          ghost.g.style.transition = '';
          this.shape(ghost, x, { pos: to, acc: null }, false);
        });
      }
      return ghost.g;
    }

    private stopCount(): void {
      if (this.counted?.walking !== true) return;
      for (const timer of this.timers.splice(0)) clearTimeout(timer);
      this.counted.walking = false;
      this.drawCount(false);
    }

    // ---------- Commands on answers ----------

    private reveal(value: Readonly<Record<string, unknown>>): void {
      const id = this.idOf(value['item']);
      if (id === null) return;
      const right = this.spell(value['value']);
      if (right === null) this.revealed.delete(id);
      else this.revealed.set(id, right);
      this.apply(true);
    }

    private clearAnswer(item: unknown): void {
      const id = this.idOf(item);
      if (id === null) return;
      this.unsettle();
      this.values.delete(id);
      this.verdict.delete(id);
      this.revealed.delete(id);
      this.apply(true);
    }

    /** Writes a note for the child, as the paper writes it; it lands and sounds. */
    private demo(
      value: Readonly<Record<string, unknown>>,
      hurry: boolean,
    ): Promise<void> | undefined {
      const id = this.idOf(value['item']);
      const written = this.toValue(value['value']);
      if (id === null || written === null) return undefined;
      this.unsettle();
      const first = !this.values.has(id);
      this.values.set(id, written);
      this.cur = id;
      this.apply(!hurry);
      if (hurry) return undefined;
      if (first) this.splash(id);
      this.sound(this.sounding(written).midi, PLACE_S);
      return util.sleep(DEMO_MS);
    }

    // ---------- The child ----------

    private listen(): void {
      this.box.addEventListener('pointerdown', (event) => {
        this.down(event);
      });
      this.box.addEventListener('pointermove', (event) => {
        this.move(event);
      });
      this.box.addEventListener('pointerup', () => {
        this.up(false);
      });
      this.box.addEventListener('pointercancel', () => {
        this.up(true);
      });
      this.padWrap.addEventListener('pointerdown', (event) => {
        const keys = [...this.keys.values()];
        const key = TeachPaper.nearest(keys, event.clientX, event.clientY, KEY_REACH_PX);
        if (key === null) return;
        event.preventDefault();
        TeachPaper.ripple(this.layer, event.clientX, event.clientY);
        this.pressKey(key.dataset['key'] ?? '');
      });
      TeachPaper.keyboard(this.root, (event) => {
        this.key(event);
      });
    }

    /** A press on the stave puts the note in the nearest column at the finger's height; locked, the stave only slides. */
    private down(event: PointerEvent): void {
      if (event.button > 0 || this.locked) return;
      const point = this.local(event.clientX, event.clientY);
      const id = this.colAt(point.x);
      if (id === null) return;
      event.preventDefault();
      this.box.focus({ preventScroll: true });
      this.stopCount();
      this.cur = id;
      this.drag = { id, pos: this.stepAt(point.y), pointer: event.pointerId };
      this.apply(true);
    }

    /** Moving the finger moves the note a line or space at a time; a press that slides the stave puts no note down. */
    private move(event: PointerEvent): void {
      const drag = this.drag;
      if (drag?.pointer !== event.pointerId) return;
      if (this.slide.dragged) {
        this.drag = null;
        this.apply(true);
        return;
      }
      const pos = this.stepAt(this.local(event.clientX, event.clientY).y);
      if (pos === drag.pos) return;
      drag.pos = pos;
      this.apply(true);
    }

    /** The note lands where the finger lets go, keeping the accidental it had; a cancelled press puts nothing down; a slide comes to rest. */
    private up(cancelled: boolean): void {
      if (this.slide.dragged) this.rest();
      const drag = this.drag;
      this.drag = null;
      if (drag === null) return;
      if (cancelled) {
        this.apply(true);
        return;
      }
      const old = this.values.get(drag.id);
      this.values.set(drag.id, { pos: drag.pos, acc: old?.acc ?? null });
      this.apply(true);
      if (old === undefined) this.splash(drag.id);
      this.changed(drag.id, PLACE_S);
    }

    /** A note written or changed by the child: it sounds, and is given at once in a practice, once it stands still in a lecture. */
    private changed(id: string, length: number): void {
      const value = this.values.get(id);
      if (value === undefined) return;
      this.sound(this.sounding(value).midi, length);
      this.unsettle();
      if (!this.lecture) {
        this.give(id);
        return;
      }
      this.settling = setTimeout(() => {
        this.settling = undefined;
        this.give(id);
      }, SETTLE_MS);
    }

    private give(id: string): void {
      const value = this.values.get(id);
      if (value === undefined) return;
      this.emit({ name: 'answer.given', item: this.itemOf(id), value: this.sounding(value).name });
    }

    private unsettle(): void {
      clearTimeout(this.settling);
      this.settling = undefined;
    }

    private key(event: KeyboardEvent): void {
      const target = event.target;
      if (target instanceof HTMLButtonElement && target.classList.contains('tl-np-key')) {
        this.padKey(event, target);
        return;
      }
      const plain = !event.ctrlKey && !event.metaKey && !event.altKey;
      if (target !== this.box || !plain || this.locked || this.cur === null) return;
      if (this.staveKey(event.key, this.cur)) event.preventDefault();
    }

    /** Keys on the stave: up and down move the note, left and right change column, backspace rubs out, #, s, b, f, n, x write accidentals. */
    private staveKey(key: string, id: string): boolean {
      const nudge = NUDGE[key];
      const walk = WALK[key];
      if (nudge !== undefined) this.nudge(id, nudge);
      else if (walk !== undefined) this.walk(id, walk);
      else if (key === 'Backspace' || key === 'Delete') this.pressKey(ERASE);
      else {
        const acc = this.typed(key, id);
        if (acc === null) return false;
        this.pressKey(`acc:${acc}`);
      }
      return true;
    }

    private nudge(id: string, by: number): void {
      const value = this.values.get(id);
      const pos = value === undefined ? this.startPos(id) : this.clamp(value.pos + by);
      if (pos === value?.pos) return;
      this.stopCount();
      this.values.set(id, { pos, acc: value?.acc ?? null });
      this.apply(true);
      if (value === undefined) this.splash(id);
      this.changed(id, STEP_S);
    }

    private walk(id: string, by: number): void {
      const at = this.answers.indexOf(id) + by;
      this.cur = this.answers.at(Math.max(0, Math.min(this.answers.length - 1, at))) ?? id;
      this.apply(true);
    }

    /** The accidental a typed character writes; typed again on a sharp or a flat, the double one; only those the keys offer. */
    private typed(key: string, id: string): Acc | null {
      const [single, double] = TYPED[key.toLowerCase()] ?? [null, null];
      if (single === null) return null;
      const now = this.values.get(id)?.acc ?? null;
      const offered = this.input.accidentals;
      const again = double !== null && (now === single || now === double);
      const want = again && offered.includes(double) ? double : single;
      return offered.includes(want) ? want : null;
    }

    /** Keys in the tray: Enter or the space bar presses one, the arrows walk them. */
    private padKey(event: KeyboardEvent, key: HTMLButtonElement): void {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        this.pressKey(key.dataset['key'] ?? '');
        return;
      }
      const all = [...this.keys.values()];
      const step = PAD_STEP[event.key];
      const at = all.indexOf(key) + (step ?? 0);
      const next = all.at(Math.max(0, Math.min(all.length - 1, at)));
      if (step === undefined || next === undefined || next === key) return;
      event.preventDefault();
      key.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    }

    /**
     * A key pressed by the child: an accidental key writes that accidental
     * in front of the note, or takes it away when the note has it already;
     * the ebony key rubs the note out; with no note there is nothing to act
     * on and the column flashes. Locked, nothing changes.
     */
    private pressKey(name: string): void {
      if (this.locked) return;
      const key = this.keys.get(name);
      if (key !== undefined) TeachPaper.sink(key, PRESS_MS);
      const id = this.cur;
      if (id === null) return;
      this.stopCount();
      const value = this.values.get(id);
      if (value === undefined) {
        this.reject(id);
        return;
      }
      if (name === ERASE) {
        this.erase(id);
        return;
      }
      const acc = ACCS.find((one) => name === `acc:${one}`) ?? null;
      this.values.set(id, { pos: value.pos, acc: value.acc === acc ? null : acc });
      this.apply(true);
      this.changed(id, ACC_S);
    }

    private erase(id: string): void {
      this.values.delete(id);
      this.verdict.delete(id);
      this.unsettle();
      this.apply(true);
      if (!this.lecture) this.emit({ name: 'answer.taken', item: this.itemOf(id), value: null });
    }

    // ---------- Marks of presses, and sound ----------

    /** Nothing to act on: a dashed frame in the wrong colour flashes round the column. */
    private reject(id: string): void {
      const x = this.cx.get(id) ?? 0;
      const y1 = this.yOf(Math.min(this.hi, 12)) - 4;
      const y2 = this.yOf(Math.max(this.lo, -4)) + 4;
      const flash = svg('rect', {
        class: 'tl-np-flash',
        x: x - 15,
        y: y1,
        width: 30,
        height: y2 - y1,
        rx: 4,
      });
      this.marks?.append(flash);
      setTimeout(() => {
        flash.remove();
      }, FLASH_MS);
    }

    /** A ring spreading from a note that has just landed. */
    private splash(id: string): void {
      const value = this.values.get(id);
      if (TeachPaper.still() || value === undefined) return;
      const ring = svg('circle', {
        class: 'tl-np-ripple',
        cx: this.cx.get(id) ?? 0,
        cy: this.yOf(value.pos),
        r: 7,
      });
      this.marks?.append(ring);
      setTimeout(() => {
        ring.remove();
      }, RIPPLE_MS);
    }

    /** A note on the piano, in a lecture only. */
    private sound(midi: number, length: number): void {
      if (this.lecture) this.voices.push(Piano.play(midi, 0, length, VELOCITY));
    }
  }

  LessonComponents.register('note-place', {
    interfaces: ['answer', 'point', 'count', 'positions'],
    create: (host, input, environment) => new NotePlace(host, input, environment),
  });
}
