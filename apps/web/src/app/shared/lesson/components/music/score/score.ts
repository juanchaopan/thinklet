// Score: music in ABC notation, drawn by the score library on a printed
// sheet (score.css), as an exam paper prints it. Its notes are counted the
// way the workflow points at them: a note belongs to a bar (numbered from 1
// as the music is written) and to a voice (its ABC voice id, taken in the
// order %%score gives them, else as the V: lines come; '0' for a tune with
// one voice); a chord is every note, in every voice and on every staff,
// that starts at one moment of a bar, counted within the bar from 0. Rests
// count in the time, so the voices line up, and a key change inside a line
// holds from where it is written.
//
// In a lecture a tap on a note lights it and plays it on the piano, an
// ornament or a grace note played out as it is meant, and the arrow keys
// walk the notes; with `playable` a round button plays the music, a
// playhead walking over the system. In a practice nothing sounds and a tap
// does nothing but the press sound every tap makes; there is no button.
//
// A focus draws only some voices and bars again from that part of the ABC:
// its bars keep their numbers, a key, clef, time or length change written
// before its first bar holds, and the tempo marking stays only when it
// starts at bar 1; a few bars are drawn at the smaller size and at the
// width they need, in the middle of the paper, the paper's height easing
// from the old music's to the new. A `short` score (a bar or two looked at
// on its own) is drawn the same way without a focus. Brackets are printed
// with the music where an answer goes, under a bar or over one chord or
// several, each lighting while one of its notes is lit; `barNumbers` prints
// the number of every line's first bar but the first.
//
// The drawing scales with the width it is given (fluid). Given less room
// than its music (fit), the score shows as many whole lines as fit and the
// sheet moves one line at a time so the line in focus (the notes lit,
// counted, played or tapped) stays in the middle; an edge with more music
// beyond it fades. Nothing scrolls.
//
// Inputs: abc, playable, compact, short, caption, brackets ([{bar, label,
// above} | {bar, chord, label, above} | {from: {bar, chord}, to: {bar,
// chord}, label, above}]), barNumbers. Interfaces: point, count, play,
// positions. A value naming notes is {bar, voice, notes: [k], key} (the
// k-th notes of a bar, of one voice with `voice`; the key signatures lit
// too with `key`), {bar, chord, low} (one chord, only its lowest note with
// `low`), {text, bar, voice} (a word written in the music: anywhere, or
// among a bar's notes) or a list of them; without a bar, the bar in the
// spotlight.
//   point.focus {voices, bars: [first, last]} | null
//                                   draws only those voices and bars; null
//                                   draws all the music again
//   point.spotlight {bar} | null    lights a bar's notes, the rest dims
//   point.highlight value           lights the notes and words named
//   point.label [{bar, voice, notes, label}]
//                                   writes a word over each group's first
//                                   note, clear of words written over it
//   point.clear                     takes every mark away, keeping the focus
//   count.run {bar, voice, notes: [a, b]}
//                                   counts the lines and spaces from note a
//                                   to note b, both counted, sounding each
//   play.run {bars: [first, last]} | null
//                                   plays those bars, or all the music, in a
//                                   lecture, ornaments played out within
//                                   their notes; settles when it has played
//   play.stop                       stops playing
//   positions.rect value            where the notes named stand on the
//                                   screen, or the paper with no value
// Events: point.tap {item: {bar, voice, notes: [k]}}, a note tapped in a
// lecture.
// State: {focus, spot, hl, key, labels, steps}.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  type Timer = ReturnType<typeof setTimeout>;
  type Tune = ReturnType<typeof ABCJS.renderAbc>[number];
  type VoiceItem = import('abcjs').VoiceItem;
  type VoiceItemNote = import('abcjs').VoiceItemNote;
  type Signs = Partial<Record<string, string>>;

  /** A chord of the music: its bar and its place in the bar. */
  interface ChordPlace {
    readonly bar: number;
    readonly chord: number;
  }

  /** A bracket printed with the music: a bar, one chord of it, or the chords from one to another. */
  interface Bracket {
    readonly bar: number;
    readonly chord: number | null;
    readonly from: ChordPlace | null;
    readonly to: ChordPlace | null;
    readonly label: string;
    readonly above: boolean;
  }

  interface Input {
    readonly abc: string;
    readonly playable: boolean;
    readonly compact: boolean;
    readonly short: boolean;
    readonly caption: string;
    readonly brackets: readonly Bracket[];
    readonly barNumbers: boolean;
  }

  /** The part of the music a focus draws: some voices, some bars (first, last), or all of either. */
  interface Focus {
    readonly voices: readonly string[] | null;
    readonly bars: readonly [number, number] | null;
  }

  /** A pitch: its steps from middle C, its MIDI number and its written name with its octave. */
  interface Pitch {
    readonly step: number;
    readonly midi: number;
    readonly name: string;
  }

  /** A grace note: its pitch, and whether it is crushed in (an acciaccatura) rather than leaned on. */
  interface Grace {
    readonly midi: number;
    readonly crushed: boolean;
  }

  /**
   * A pitched note as drawn: its bar (from 0, as the music numbers it), its
   * place among its voice's notes in the bar, the library's voice number on
   * its line, its ABC voice id and its line; what the library drew of it,
   * its heads and its shapes without words; when it starts in its bar and
   * in its voice, how long it lasts (in whole notes), its pitches, ornament,
   * grace notes and the key it is in.
   */
  interface Note {
    readonly index: number;
    readonly bar: number;
    readonly place: number;
    readonly voice: string;
    readonly vid: string;
    readonly line: number;
    readonly elems: readonly SVGGraphicsElement[];
    readonly heads: readonly SVGGraphicsElement[];
    readonly shapes: readonly SVGGraphicsElement[];
    readonly at: number;
    readonly start: number;
    readonly length: number;
    readonly pitches: readonly Pitch[];
    readonly ornament: string | null;
    readonly graces: readonly Grace[];
    readonly key: Readonly<Signs>;
  }

  /** What reading the notes of a tune keeps as it goes: the notes, each voice's clock, and how many notes each voice has in each bar. */
  interface Reading {
    readonly notes: Note[];
    readonly clocks: Map<string, number>;
    readonly places: Map<string, number>;
    readonly base: number;
  }

  /** One voice being read: its id, key, the accidentals of the bar, where it is in the bar and in the music. */
  interface Run {
    readonly vid: string;
    key: Signs;
    bar: Signs;
    at: number;
    clock: number;
  }

  interface Box {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
    readonly cx: number;
    readonly cy: number;
  }

  interface Band {
    top: number;
    bottom: number;
  }

  /** The window's whole lines: each line's band, how many show, and the window's height. */
  interface Roll {
    readonly bands: readonly Band[];
    readonly lines: number;
    readonly height: number;
  }

  interface ScoreState {
    focus: Focus | null;
    spot: number | null;
    hl: unknown;
    key: boolean;
    labels: unknown[];
    steps: unknown;
  }

  /** One sound of a note played out: its MIDI number and its length in seconds. */
  type Sounding = readonly [number, number];

  /** How an ornament is played out, from its note and the notes a step above and below it in the key. */
  type Outline = (main: number, up: number, down: number) => Sounding[];

  const SVG = 'http://www.w3.org/2000/svg';
  /** The letters of the notes from C, and how many semitones each stands above C. */
  const LETTERS = 'CDEFGAB';
  const SEMITONES: readonly number[] = [0, 2, 4, 5, 7, 9, 11];
  /** Each accidental by the library's name: how many semitones it moves a note, and how it is written. */
  const ACCIDENTALS: Readonly<Record<string, readonly [number, string] | undefined>> = {
    sharp: [1, '♯'],
    flat: [-1, '♭'],
    natural: [0, '♮'],
    dblsharp: [2, '𝄪'],
    dblflat: [-2, '𝄫'],
  };
  /** The element types the score library gives a key change written inside a line. */
  const KEY_CHANGES = new Set(['key', 'keySignature']);
  /** The library's names of the ornaments a note is played out with. */
  const ORNAMENT = /trill|turn|mordent|pralltriller/;
  const BAR_LINE = /(:\|\]|\|\]|\|\||:\||\|:|\|)/;
  const CHANGE = /\[([KML]):[^\]]*\]/g;
  const VOICE_LINE = /^\[V:\s*([^\]\s]+)\s*\]\s?(.*)$/;
  /** Groups of a %%score line left empty, or with one voice, once voices are taken out. */
  const EMPTY_GROUPS: ReadonlyArray<readonly [RegExp, string]> = [
    [/\(\s*\)/g, ''],
    [/\{\s*\|?\s*\}/g, ''],
    [/\[\s*\|?\s*\]/g, ''],
    [/([{[(])\s*\|/g, '$1'],
    [/\|\s*([}\])])/g, '$1'],
    [/\|\s*\|/g, '|'],
    [/^\s*\|/, ''],
    [/\|\s*$/, ''],
  ];
  const ARROWS: Readonly<Record<string, number | undefined>> = { ArrowRight: 1, ArrowLeft: -1 };
  const TAP_REACH = 30;
  const TAP_FADE_MS = 2000;
  const STEP_MS = 620;
  const STEP_STILL_MS = 160;
  const FOCUS_MS = 550;
  const FOCUS_SETTLE_MS = 700;
  const SETTLE_MS = 700;
  const LONGEST_WAIT_MS = 20000;
  const RIPPLE_MS = 600;
  /** A bracket: how far from the staves it hangs, its end ticks, its label's distance, and the room kept above the music for brackets over it, in drawing units. */
  const BRACKET_GAP = 10;
  const BRACKET_TICK = 6;
  const BRACKET_LABEL = 17;
  const BRACKET_ROOM = 30;
  /** The two sizes music is drawn at: the larger where the paper is wide enough for a full line of bars, the smaller elsewhere. */
  const SCALE_WIDE = 1.45;
  const SCALE_NARROW = 1.15;
  const WIDE_PAPER = 700;
  /** The drawing width a few bars are laid out at: room for the clef, key and time signature, and for each bar. */
  const FOCUS_HEAD = 150;
  const FOCUS_BAR = 170;
  /** The room the play button keeps clear in the top right corner. */
  const PLAY_ROOM = 52;
  /** How far either side of a note's head a mark over it reaches, and how far above the staff a word may stand and still be in its way, in drawing units. */
  const MARK_REACH = 22;
  const MARK_CLEAR = 30;
  /** The music plays at 84 crotchets a minute: a whole note lasts this many seconds. */
  const WHOLE_S = (4 * 60) / 84;
  const PLAY_VELOCITY = 0.75;
  const STEP_VELOCITY = 0.6;
  const NOTE_S = 0.9;
  const SHAKE_S = 0.085;
  /** The shortest sound a note played out ends on. */
  const LEAST_S = 0.05;
  const PLAY = '<path d="M6 3.5v13l11-6.5z"/>';
  const PAUSE = '<path d="M5 4h4v12H5zM11 4h4v12h-4z"/>';
  const DRAWN =
    '.abcjs-staff, .abcjs-note, .abcjs-bar, .abcjs-tempo, .abcjs-dynamics, .abcjs-decoration';

  const util = LessonComponents.util;
  const { element, text, record } = TeachPaper;
  let scores = 0;

  /** A group a pattern caught, or '' when it caught none. */
  const group = (found: RegExpMatchArray, index: number): string => found.at(index) ?? '';

  // ---------- The ABC ----------

  /** The voice ids of a tune in the order its staves are drawn: as %%score lists them, else as the V: lines come. */
  const voiceIds = (abc: string): string[] => {
    const listed = /^%%score\s+(.+)$/m.exec(abc);
    if (listed !== null) return group(listed, 1).match(/[A-Za-z0-9_]+/g) ?? [];
    const ids: string[] = [];
    for (const found of abc.matchAll(/^V:\s*([^\s\]]+)/gm)) {
      const id = group(found, 1);
      if (!ids.includes(id)) ids.push(id);
    }
    return ids;
  };

  /** A %%score line with only the voices kept; a brace or bracket left with one voice, or none, goes. */
  const scoreLine = (line: string, keep: readonly string[]): string => {
    let kept = line
      .replace(/^%%score\s*/, '')
      .replace(/[A-Za-z0-9_]+/g, (id) => (keep.includes(id) ? id : ''));
    for (let round = 0; round < 6; round++) {
      for (const [pattern, by] of EMPTY_GROUPS) kept = kept.replace(pattern, by);
    }
    kept = kept.replace(/[{[(]\s*([A-Za-z0-9_]+)\s*[}\])]/g, '$1');
    return `%%score ${kept.trim()}`;
  };

  /** Which voice a line of a tune is music of: its id, '' for the music of a tune with one voice, or none for a head line. */
  const voiceOfLine = (line: string, voiced: boolean, keyed: boolean): [string, string] | null => {
    if (voiced) {
      const found = VOICE_LINE.exec(line);
      return found === null ? null : [group(found, 1), group(found, 2)];
    }
    return keyed && !line.startsWith('%') ? ['', line] : null;
  };

  /**
   * A tune's head and each voice's music, in the order the voices come.
   * Music lines are those written [V:id] …, or every line after the K: line
   * when the tune has one voice (its id '').
   */
  const split = (abc: string): { head: string[]; body: Map<string, string> } => {
    const lines = abc.split(/\r?\n/);
    const voiced = lines.some((line) => line.startsWith('[V:'));
    const head: string[] = [];
    const body = new Map<string, string>();
    let keyed = false;
    for (const line of lines) {
      const music = voiceOfLine(line, voiced, keyed);
      if (music === null) {
        keyed = keyed || line.startsWith('K:');
        head.push(line);
      } else {
        body.set(music[0], `${body.get(music[0]) ?? ''} ${music[1]}`);
      }
    }
    return { head, body };
  };

  /** A voice's music as its bars, the text of each. */
  const barsIn = (music: string): string[] => {
    const bars: string[] = [];
    let current = '';
    music.split(BAR_LINE).forEach((piece, index) => {
      if (index % 2 === 1) {
        bars.push(current);
        current = '';
      } else {
        current += piece;
      }
    });
    if (current.trim() !== '') bars.push(current);
    if (bars[0]?.trim() === '') bars.shift();
    return bars;
  };

  /** How many bars the music has: the most any voice has. */
  const barsOf = (abc: string): number =>
    Math.max(0, ...[...split(abc).body.values()].map((music) => barsIn(music).length));

  /** The key, clef, time and length changes written in some bars, the last of each kind. */
  const carried = (bars: readonly string[]): string => {
    const carry = new Map<string, string>();
    for (const bar of bars) {
      for (const found of bar.matchAll(CHANGE)) carry.set(group(found, 1), group(found, 0));
    }
    return [...carry.values()].join('');
  };

  /** The head of a tune cut to some voices: the voices left out go, and the tempo unless the music starts at bar 1. */
  const headOf = (head: readonly string[], keep: readonly string[], first: number): string[] =>
    head
      .filter((line) => {
        const voice = /^V:\s*([^\s\]]+)/.exec(line);
        if (voice !== null && !keep.includes(group(voice, 1))) return false;
        return !(first > 1 && line.startsWith('Q:'));
      })
      .map((line) => (/^%%score\s/.test(line) ? scoreLine(line, keep) : line));

  /** The part of a tune a focus draws, a change written before its first bar carried to it. */
  const slice = (abc: string, focus: Focus): string => {
    const { head, body } = split(abc);
    const chosen = focus.voices?.filter((id) => body.has(id)) ?? [];
    const keep = chosen.length > 0 ? chosen : [...body.keys()];
    const first = focus.bars?.[0] ?? 1;
    const music = keep.map((id) => {
      const bars = barsIn(body.get(id) ?? '');
      const last = Math.min(bars.length, focus.bars?.[1] ?? bars.length);
      const kept = bars.slice(first - 1, last).join(' | ');
      const written = `${carried(bars.slice(0, first - 1))}${kept} |]`;
      return id === '' ? written : `[V:${id}] ${written}`;
    });
    return [...headOf(head, keep, first), ...music].join('\n');
  };

  // ---------- The notes ----------

  /** The accidentals a key signature gives each letter; the naturals a key change prints are not part of it. */
  const keyOf = (signature: unknown): Signs => {
    const key: Signs = {};
    for (const sign of util.list<unknown>(record(signature)['accidentals'])) {
      const { note, acc } = record(sign);
      if (acc !== 'natural') key[text(note).toUpperCase()] = text(acc);
    }
    return key;
  };

  /**
   * A pitch the library gives (steps from middle C, an accidental written
   * on it) in a key; an accidental written on it holds for the rest of the
   * bar when the bar's accidentals are given.
   */
  const pitchOf = (
    step: number,
    written: string | undefined,
    key: Readonly<Signs>,
    bar: Signs | null,
  ): Pitch => {
    const degree = ((step % 7) + 7) % 7;
    const letter = LETTERS.charAt(degree);
    const slot = `${letter}${String(step)}`;
    if (bar !== null && written !== undefined) bar[slot] = written;
    const [shift, sign] = ACCIDENTALS[written ?? bar?.[slot] ?? key[letter] ?? ''] ?? [0, ''];
    const octave = Math.floor(step / 7);
    const midi = 60 + 12 * octave + (SEMITONES.at(degree) ?? 0) + shift;
    return { step, midi, name: `${letter}${sign}${String(4 + octave)}` };
  };

  /** What the library drew of a note. */
  const drawnOf = (item: unknown): SVGGraphicsElement[] =>
    util
      .list<unknown>(record(record(item)['abselem'])['elemset'])
      .filter((shape): shape is SVGGraphicsElement => shape instanceof SVGGraphicsElement);

  /** A note's grace notes, each in the key with no accidental kept for the bar. */
  const gracesOf = (item: unknown, key: Readonly<Signs>): Grace[] =>
    util.list<unknown>(record(item)['gracenotes']).map((one) => {
      const grace = record(one);
      const written = grace['accidental'];
      const crushed = grace['acciaccatura'] === true;
      const sign = typeof written === 'string' ? written : undefined;
      return { crushed, midi: pitchOf(Number(grace['pitch']) || 0, sign, key, null).midi };
    });

  /** A note's ornament by the library's name, or none. */
  const ornamentOf = (item: unknown): string | null => {
    const decorations = util.list<unknown>(record(item)['decoration']).map(text);
    return decorations.find((name) => ORNAMENT.test(name)) ?? null;
  };

  /** A number the library writes into a class name, as abcjs-mm3. */
  const classNumber = (classes: string, prefix: string): number => {
    const found = new RegExp(`\\b${prefix}(\\d+)\\b`).exec(classes);
    return found === null ? 0 : Number(group(found, 1));
  };

  /** The heads of a note, to hit and to measure, and its shapes without its words. */
  const partsOf = (elems: readonly SVGGraphicsElement[]) => {
    const heads = elems.flatMap((one) => [
      ...one.querySelectorAll<SVGGraphicsElement>('.abcjs-notehead'),
    ]);
    const shapes = elems.flatMap((one) =>
      one.tagName === 'path' ? [one] : [...one.querySelectorAll<SVGGraphicsElement>('path')],
    );
    return {
      heads: heads.length > 0 ? heads : elems,
      shapes: shapes.length > 0 ? shapes : elems,
    };
  };

  /** A pitched note of a voice being read, or none for a rest or a note the library drew nothing of. */
  const noteOf = (item: VoiceItemNote, run: Run, reading: Reading): Note | null => {
    const written = item.pitches ?? [];
    const elems = drawnOf(item);
    const classes = elems.at(0)?.getAttribute('class') ?? null;
    if (written.length === 0 || classes === null) return null;
    const bar = classNumber(classes, 'abcjs-mm') + reading.base;
    const count = `${String(bar)}|${run.vid}`;
    const place = reading.places.get(count) ?? 0;
    reading.places.set(count, place + 1);
    return {
      index: reading.notes.length,
      bar,
      place,
      voice: String(classNumber(classes, 'abcjs-v')),
      vid: run.vid,
      line: classNumber(classes, 'abcjs-l'),
      elems,
      ...partsOf(elems),
      at: Math.round(run.at * 10000),
      start: run.clock,
      length: item.duration,
      pitches: written.map((one) => pitchOf(one.pitch, one.accidental, run.key, run.bar)),
      ornament: ornamentOf(item),
      graces: gracesOf(item, run.key),
      key: run.key,
    };
  };

  /** Reads one item of a voice: a bar line, a key change or a note. */
  const readItem = (item: VoiceItem, run: Run, reading: Reading): void => {
    if (item.el_type === 'bar') {
      run.bar = {};
      run.at = 0;
      return;
    }
    if (KEY_CHANGES.has(item.el_type)) {
      run.key = keyOf(item);
      return;
    }
    if (item.el_type !== 'note') return;
    const note = noteOf(item, run, reading);
    run.at += item.duration;
    run.clock += item.duration;
    if (note !== null) reading.notes.push(note);
  };

  /** Reads a voice of one line, its clock going on from where the voice's last line left it. */
  const readVoice = (
    items: readonly VoiceItem[],
    vid: string,
    key: Signs,
    reading: Reading,
  ): void => {
    const run: Run = { vid, key, bar: {}, at: 0, clock: reading.clocks.get(vid) ?? 0 };
    for (const item of items) readItem(item, run, reading);
    reading.clocks.set(vid, run.clock);
  };

  /** The key signature a tune starts in. */
  const tuneKeyOf = (tune: Tune): Signs => {
    try {
      return keyOf(tune.getKeySignature());
    } catch {
      // A tune without a key signature leaves every letter as it is.
      return {};
    }
  };

  /** Every pitched note of a drawn tune in reading order: line by line, staff by staff, voice by voice. */
  const collect = (tune: Tune, ids: readonly string[], base: number): Note[] => {
    const tuneKey = tuneKeyOf(tune);
    const reading: Reading = { notes: [], clocks: new Map(), places: new Map(), base };
    for (const line of tune.lines) {
      let number = 0;
      for (const staff of line.staff ?? []) {
        const key = staff.key?.accidentals === undefined ? tuneKey : keyOf(staff.key);
        for (const items of staff.voices ?? []) {
          readVoice(items, ids.at(number) ?? String(number), key, reading);
          number++;
        }
      }
    }
    return reading.notes;
  };

  // ---------- Inputs and values ----------

  const placeOf = (value: unknown): ChordPlace | null => {
    const place = record(value);
    const bar = Number(place['bar']);
    const chord = Number(place['chord']);
    return bar > 0 && chord >= 0 ? { bar, chord } : null;
  };

  const bracketOf = (value: unknown): Bracket => {
    const bracket = record(value);
    const chord = bracket['chord'];
    return {
      bar: Number(bracket['bar']) || 0,
      chord: typeof chord === 'number' ? chord : null,
      from: placeOf(bracket['from']),
      to: placeOf(bracket['to']),
      label: text(bracket['label']),
      above: bracket['above'] === true,
    };
  };

  const inputOf = (value: unknown): Input => {
    const input = record(value);
    return {
      abc: text(input['abc']),
      playable: input['playable'] === true,
      compact: input['compact'] === true,
      short: input['short'] === true,
      caption: text(input['caption']),
      brackets: util.list<unknown>(input['brackets']).map(bracketOf),
      barNumbers: input['barNumbers'] === true,
    };
  };

  /** Two bar numbers, first to last; none unless the value gives them. */
  const barsOfValue = (value: unknown): readonly [number, number] | null => {
    const [first = 0, last = 0] = util.list<unknown>(value).map(Number);
    return first > 0 && last >= first ? [first, last] : null;
  };

  /** The focus a value names, or none for all the music. */
  const focusOf = (value: unknown): Focus | null => {
    const given = record(value);
    const voices = Array.isArray(given['voices']) ? given['voices'].map(text) : null;
    const bars = barsOfValue(given['bars']);
    return voices === null && bars === null ? null : { voices, bars };
  };

  const barOf = (value: unknown): number | null => {
    const bar = Number(record(value)['bar']);
    return bar > 0 ? bar : null;
  };

  const blank = (): ScoreState => ({
    focus: null,
    spot: null,
    hl: null,
    key: false,
    labels: [],
    steps: null,
  });

  const union = (boxes: readonly DOMRect[]): Box => {
    const x1 = Math.min(...boxes.map((box) => box.x));
    const y1 = Math.min(...boxes.map((box) => box.y));
    const x2 = Math.max(...boxes.map((box) => box.x + box.width));
    const y2 = Math.max(...boxes.map((box) => box.y + box.height));
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1, cx: (x1 + x2) / 2, cy: (y1 + y2) / 2 };
  };

  /** The box round some shapes, in drawing units. */
  const boxOf = (shapes: readonly SVGGraphicsElement[]): Box =>
    union(shapes.map((one) => one.getBBox()));

  /** The band a box covers, for a line whose staves cannot be found. */
  const bandOf = (box: Box): Band => ({ top: box.y, bottom: box.y + box.h });

  const shape = <K extends keyof SVGElementTagNameMap>(
    tag: K,
    className: string,
    attributes: Readonly<Record<string, string | number>>,
  ): SVGElementTagNameMap[K] => {
    const made = document.createElementNS(SVG, tag);
    made.setAttribute('class', className);
    for (const [name, value] of Object.entries(attributes)) made.setAttribute(name, String(value));
    return made;
  };

  const mordent =
    (to: 'up' | 'down'): Outline =>
    (main, up, down) => [
      [main, SHAKE_S],
      [to === 'up' ? up : down, SHAKE_S],
      [main, NOTE_S],
    ];

  /** How each ornament is played out, by the library's name for it. */
  const OUTLINES: Readonly<Record<string, Outline | undefined>> = {
    trill: (main, up) => [
      ...Array.from({ length: 12 }, (_, i): Sounding => [i % 2 === 1 ? up : main, SHAKE_S]),
      [main, 0.7],
    ],
    turn: (main, up, down) => [
      [up, 0.14],
      [main, 0.14],
      [down, 0.14],
      [main, 0.8],
    ],
    uppermordent: mordent('up'),
    pralltriller: mordent('up'),
    lowermordent: mordent('down'),
    mordent: mordent('down'),
  };

  /**
   * How a note sounds played out: an ornament or a grace note as it is
   * played, so a child hears what the sign means (a grace note leans on the
   * note for half of it, or is crushed in just before it); none for a plain
   * note.
   */
  const realise = (note: Note): Sounding[] | null => {
    const first = note.pitches.at(0) ?? { step: 0, midi: 0 };
    const outline = OUTLINES[note.ornament ?? ''];
    if (outline !== undefined) {
      const up = pitchOf(first.step + 1, undefined, note.key, null).midi;
      const down = pitchOf(first.step - 1, undefined, note.key, null).midi;
      return outline(first.midi, up, down);
    }
    const grace = note.graces.at(0);
    if (grace === undefined) return null;
    const lean: Sounding[] = [
      [grace.midi, 0.45],
      [first.midi, 0.45],
    ];
    const crush: Sounding[] = [
      [grace.midi, 0.06],
      [first.midi, NOTE_S],
    ];
    return grace.crushed ? crush : lean;
  };

  /** Sounds played out within a note's length: quicker when they take longer, the last held to the note's end. */
  const fitted = (played: readonly Sounding[], length: number): Sounding[] => {
    const total = played.reduce((sum, [, one]) => sum + one, 0);
    const scale = Math.min(1, length / total);
    const before = played.slice(0, -1).map(([midi, one]): Sounding => [midi, one * scale]);
    const used = before.reduce((sum, [, one]) => sum + one, 0);
    const last = played.at(-1);
    return last === undefined ? before : [...before, [last[0], Math.max(LEAST_S, length - used)]];
  };

  class Score extends LessonComponents.Base implements LessonComponentInstance {
    private readonly input: Input;
    private readonly lecture: boolean;
    private readonly id = `tl-sc${String(++scores)}`;
    private readonly root = element('div', 'tl-sc');
    private readonly paper = element('div', 'tl-sc-paper');
    private readonly pane = element('div', 'tl-sc-window');
    private readonly sheet = element('div', 'tl-sc-sheet');
    private readonly box = element('div', 'tl-sc-box');
    private readonly over = element('div', 'tl-sc-over');
    private readonly playhead = element('div', 'tl-sc-playhead');
    private readonly button: HTMLButtonElement | null;
    private svg: SVGSVGElement | null = null;
    private tune: Tune | null = null;
    private notes: Note[] = [];
    private abc: string;
    private base = 0;
    private focused: Focus | null = null;
    private view: LessonSize | null = null;
    private roll: Roll | null = null;
    private focusLine = 0;
    private held = new Set<number>();
    private tapLit: number | null = null;
    private tapTimer: Timer | undefined;
    private current: number | null = null;
    private playing = false;
    private timers: Timer[] = [];
    private voices: LessonPianoVoice[] = [];
    private focusTimer: Timer | undefined;
    private settle: (() => void) | null = null;
    private state: ScoreState = blank();

    private readonly commands: Readonly<Record<string, TeachCommand | undefined>> = {
      'point.focus': (value, hurry) => {
        this.state = { ...blank(), focus: focusOf(value) };
        this.clear();
        this.focus(this.state.focus, hurry);
        return hurry ? undefined : util.sleep(FOCUS_SETTLE_MS);
      },
      'point.spotlight': (value) => {
        this.spot(barOf(value));
      },
      'point.highlight': (value) => {
        this.state.hl = value ?? null;
        this.state.key = record(value)['key'] === true;
        this.light(value);
      },
      'point.label': (value) => {
        for (const one of util.list<unknown>(value)) this.labelGroup(one);
      },
      'point.clear': () => {
        this.setState({ focus: this.state.focus });
      },
      'count.run': (value, hurry) => this.countRun(value, hurry),
      'play.run': (value, hurry) => this.playRun(value, hurry),
      'play.stop': () => {
        this.stop();
      },
      'positions.rect': (value) => this.rectOf(value),
    };

    readonly call = TeachPaper.commands('score', this.commands);

    constructor(holder: HTMLElement, input: unknown, environment: LessonComponentEnvironment) {
      super();
      this.input = inputOf(input);
      this.lecture = environment['mode'] !== 'practice';
      this.abc = this.input.abc;
      this.button = this.input.playable && this.lecture ? element('button', 'tl-sc-play') : null;
      this.build(holder);
      this.render();
      this.listen();
    }

    override fit(view: LessonSize | null): null {
      this.view = TeachPaper.view(view);
      this.reroll();
      return null;
    }

    override getState(): ScoreState {
      return util.clone(this.state);
    }

    override setState(state: unknown): void {
      // A state is one getState gave, kept by the player; what it leaves out starts blank.
      const given: ScoreState = { ...blank(), ...util.clone(record(state)) };
      this.clear();
      this.focus(focusOf(given.focus), true);
      this.state = { ...blank(), focus: this.focused };
      if (given.spot !== null) this.spot(given.spot);
      if (given.hl !== null) {
        this.light(given.hl);
        this.state.hl = given.hl;
        this.state.key = given.key;
      }
      for (const one of util.list<unknown>(given.labels)) this.labelGroup(one);
      if (given.steps !== null) this.stepsOf(given.steps, true);
      TeachPaper.hold(this.root);
    }

    override stop(): void {
      for (const timer of this.timers.splice(0)) clearTimeout(timer);
      for (const voice of this.voices.splice(0)) voice.stop();
      this.playing = false;
      this.playIcon();
      this.playhead.classList.remove('tl-sc-on');
      this.unlit(this.notes.map((note) => note.index));
      const settle = this.settle;
      this.settle = null;
      settle?.();
    }

    /** The note at an index, or none for an index no note has. */
    private note(index: number | undefined): Note | undefined {
      return index === undefined || index < 0 ? undefined : this.notes.at(index);
    }

    /** Settles when the score next stops: when it has played or counted, or is stopped; at the latest after a while, when one is given. */
    private settling(longest: number | null): Promise<void> {
      return new Promise((resolve) => {
        this.settle = resolve;
        if (longest !== null) this.timers.push(setTimeout(() => this.stop(), longest));
      });
    }

    // ---------- Drawing ----------

    private build(holder: HTMLElement): void {
      this.root.classList.toggle('tl-sc-compact', this.input.compact);
      this.box.id = this.id;
      this.over.append(this.playhead);
      this.sheet.append(this.box, this.over);
      this.pane.append(this.sheet);
      this.paper.append(this.pane);
      if (this.button !== null) {
        this.button.type = 'button';
        this.playIcon();
        this.paper.append(this.button);
      }
      this.root.append(this.paper);
      if (this.input.caption !== '') {
        this.root.append(element('p', 'tl-sc-caption', this.input.caption));
      }
      TeachPaper.mount(holder, this.root);
    }

    /** The window follows the music's height; in a lecture a tap, a key and the play button reach the notes. */
    private listen(): void {
      let height = 0;
      new ResizeObserver(() => {
        if (this.sheet.offsetHeight === height) return;
        height = this.sheet.offsetHeight;
        this.reroll();
      }).observe(this.sheet);
      if (!this.lecture) return;
      this.button?.addEventListener('click', () => {
        if (this.playing) this.stop();
        else this.play(null);
      });
      this.box.addEventListener('pointerup', (event) => {
        this.press(event);
      });
      this.paper.addEventListener('pointerup', (event) => {
        const target = event.target;
        if (target === this.paper || target === this.pane || target === this.sheet) {
          this.clearTap();
        }
      });
      TeachPaper.keyboard(this.root, (event) => {
        this.key(event);
      });
    }

    private playIcon(): void {
      if (this.button === null) return;
      TeachPaper.drawing(this.button, this.playing ? PAUSE : PLAY, '0 0 20 20');
      this.button.setAttribute('aria-label', this.playing ? '停止' : '播放这段谱');
    }

    /** How many bars are drawn on their own at the smaller size: a focus on some bars, a short score's, or none. */
    private fewBars(): number {
      const bars = this.focused?.bars;
      if (bars) return bars[1] - bars[0] + 1;
      return this.input.short ? barsOf(this.abc) : 0;
    }

    /** The size music is drawn at for a width: the larger for full lines on a wide paper. */
    private scaleFor(width: number, few: number): number {
      if (this.input.compact) return 1;
      return width >= WIDE_PAPER && few === 0 ? SCALE_WIDE : SCALE_NARROW;
    }

    /**
     * Lays the music out for the width it has, then lets the drawing fill
     * that width: a full-size score is laid out narrower than the paper and
     * scaled up, so on wide screens the notes are larger and on narrow ones
     * it wraps into more lines instead of shrinking; only music still wider
     * than the paper is drawn smaller, just enough to fit. A few bars are
     * drawn at the smaller size, no wider than they need, in the middle of
     * the paper. The library makes the drawing as wide as its box and holds
     * its height with a padding measured against the width, so a narrower
     * box gets its width, and the height that width gives, after drawing.
     */
    private render(): void {
      this.box.style.width = '';
      const room = Math.max(150, this.box.clientWidth || this.root.clientWidth || 300);
      const few = this.fewBars();
      let scale = this.scaleFor(room, few);
      const need = (FOCUS_HEAD + FOCUS_BAR * few) * scale;
      const narrow = few > 0 && need < room;
      for (let attempt = 0; attempt < 4; attempt++) {
        this.draw(narrow ? need : room, scale);
        const over = this.overflow();
        if (over <= 1.01) break;
        scale /= over;
      }
      this.svg = this.box.querySelector('svg');
      this.notes = [];
      if (this.svg === null || this.tune === null) return;
      if (narrow) this.narrowTo(Math.round(need));
      this.dress(this.svg, this.tune);
    }

    /** What the score adds to the library's drawing: short names, its glow, the notes, brackets, bar numbers and its name. */
    private dress(svg: SVGSVGElement, tune: Tune): void {
      this.shortenNames(svg);
      this.addDefs(svg);
      this.notes = collect(tune, voiceIds(this.abc), this.base);
      this.drawBrackets(svg);
      this.drawBarNumbers(svg);
      if (this.lecture) {
        svg.setAttribute('tabindex', '0');
        svg.setAttribute('role', 'group');
        svg.setAttribute('aria-label', '乐谱：方向键换音符，回车听这个音');
      } else {
        svg.setAttribute('role', 'img');
        svg.setAttribute('aria-label', '乐谱');
      }
    }

    /**
     * The room over and under the music. The play button sits in the top
     * right corner, so a playable score keeps its first line below the
     * button; brackets over the music get room above it; a short score keeps
     * only a little room over and under its bars.
     */
    private paddings(scale: number, short: boolean): { top: number; bottom: number } {
      const over = this.input.brackets.some((bracket) => bracket.above) ? BRACKET_ROOM : 0;
      if (this.input.compact) return { top: 6 + over, bottom: 4 };
      const bottom = short ? 16 : 52;
      if (this.button !== null) return { top: 62 / scale + over, bottom };
      return { top: (short ? 8 : 34) + over, bottom };
    }

    /** Draws the music, its staves clear of the play button's column; a short score's bars spread over the width. */
    private draw(width: number, scale: number): void {
      const reserved = this.button === null ? 0 : PLAY_ROOM / scale;
      const layout = width / scale;
      const short = this.input.short && this.focused === null;
      const compact = this.input.compact;
      const { top, bottom } = this.paddings(scale, short);
      const format: Record<string, unknown> = {
        staffsep: compact ? 40 : 90,
        annotationfont: 'Cormorant Garamond 15 italic',
        tempofont: 'Cormorant Garamond 17 italic',
        voicefont: 'Cormorant Garamond 16 italic',
      };
      if (short) format['stretchlast'] = true;
      const perLine = layout < 450 ? 2 : 4;
      const wrap = { minSpacing: 1.6, maxSpacing: 2.7, preferredMeasuresPerLine: perLine };
      const drawn = ABCJS.renderAbc(this.box, this.abc, {
        add_classes: true,
        responsive: 'resize',
        staffwidth: layout - 8 - reserved,
        paddingtop: top,
        paddingbottom: bottom,
        paddingleft: 2,
        paddingright: 2 + reserved,
        format,
        ...(compact ? {} : { wrap }),
      });
      this.tune = drawn.at(0) ?? null;
    }

    /** How much wider the drawn music is than the drawing area (1 when it fits). */
    private overflow(): number {
      const svg = this.box.querySelector('svg');
      if (svg === null) return 1;
      const width = svg.viewBox.baseVal.width;
      let right = 0;
      for (const one of svg.querySelectorAll<SVGGraphicsElement>(DRAWN)) {
        const box = one.getBBox();
        right = Math.max(right, box.x + box.width);
      }
      return width > 0 ? right / width : 1;
    }

    /** Gives the box the width a few bars need, and the height that width gives the drawing. */
    private narrowTo(width: number): void {
      const viewBox = this.svg?.viewBox.baseVal;
      this.box.style.width = `${String(width)}px`;
      if (viewBox === undefined || viewBox.width === 0) return;
      this.box.style.paddingBottom = `${((width * viewBox.height) / viewBox.width).toFixed(1)}px`;
    }

    /**
     * Exam scores name each instrument in full on the first line and by its
     * short name (the ABC voice's snm) on later lines; the library repeats
     * the full name, so later ones are replaced.
     */
    private shortenNames(svg: SVGSVGElement): void {
      const short = new Map<string, string>();
      for (const found of this.abc.matchAll(/name="([^"]+)"[^\n]*?snm="([^"]+)"/g)) {
        short.set(group(found, 1), group(found, 2));
      }
      const seen = new Set<string>();
      for (const words of svg.querySelectorAll('text')) {
        const name = words.textContent;
        const shorter = short.get(name);
        if (shorter === undefined) continue;
        if (seen.has(name)) words.textContent = shorter;
        seen.add(name);
      }
    }

    /** The glow lit notes take, and the soft light of a spotlight, in the accent. */
    private addDefs(svg: SVGSVGElement): void {
      const defs = document.createElementNS(SVG, 'defs');
      const stop = (offset: number, opacity: number) =>
        `<stop offset="${String(offset)}%" style="stop-color: var(--tl-sc-glow); stop-opacity: ${String(opacity)}"/>`;
      defs.innerHTML =
        `<filter id="${this.id}-glow" x="-80%" y="-80%" width="260%" height="260%">` +
        '<feGaussianBlur stdDeviation="2.6" result="b"/><feMerge><feMergeNode in="b"/>' +
        '<feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
        `<radialGradient id="${this.id}-spot" cx="50%" cy="50%" r="60%">` +
        `${stop(0, 0.24)}${stop(70, 0.08)}${stop(100, 0)}</radialGradient>`;
      svg.insertBefore(defs, svg.firstChild);
    }

    /** The notes of a bracket: a whole bar, one chord, or the chords from one to another. */
    private bracketNotes(bracket: Bracket): number[] {
      const { from, to } = bracket;
      if (from !== null && to !== null) return this.chordsBetween(from, to);
      if (bracket.chord !== null) return this.chordAt(bracket.bar, bracket.chord);
      return this.notesOfBar(bracket.bar).map((note) => note.index);
    }

    /** Every note from one chord to another, both included. */
    private chordsBetween(from: ChordPlace, to: ChordPlace): number[] {
      const first = this.note(this.chordAt(from.bar, from.chord).at(0));
      const last = this.note(this.chordAt(to.bar, to.chord).at(0));
      if (first === undefined || last === undefined) return [];
      const order = (note: Note) => note.bar * 1e9 + note.at;
      return this.notes
        .filter((note) => order(note) >= order(first) && order(note) <= order(last))
        .map((note) => note.index);
    }

    /**
     * The brackets printed with the music: from the first head they hold to
     * the last, under the staves and the lowest stem with the label under
     * it, or over the top staff and the highest stem with the label over it.
     */
    private drawBrackets(svg: SVGSVGElement): void {
      for (const bracket of this.input.brackets) {
        const held = this.bracketNotes(bracket);
        const notes = held.flatMap((index) => this.note(index) ?? []);
        if (notes.length > 0) svg.append(this.bracketOf(bracket, held, notes));
      }
    }

    private bracketOf(bracket: Bracket, held: readonly number[], notes: readonly Note[]) {
      const heads = boxOf(notes.flatMap((note) => note.heads));
      const body = boxOf(notes.flatMap((note) => note.shapes));
      const system = this.systemOf(notes.at(0)?.line ?? 0, heads);
      const up = bracket.above;
      const x1 = heads.x - 3;
      const x2 = heads.x + heads.w + 3;
      const y = up
        ? Math.min(system.top, body.y) - BRACKET_GAP
        : Math.max(system.bottom, body.y + body.h) + BRACKET_GAP;
      const tip = up ? y + BRACKET_TICK : y - BRACKET_TICK;
      const bracketMark = shape('g', 'tl-sc-bracket', { 'data-notes': held.join(',') });
      const line = `M${String(x1)} ${String(tip)} V ${String(y)} H ${String(x2)} V ${String(tip)}`;
      bracketMark.append(shape('path', 'tl-sc-bracket-line', { d: line }));
      if (bracket.label !== '') {
        const at = { x: (x1 + x2) / 2, y: up ? y - 6 : y + BRACKET_LABEL };
        const label = shape('text', 'tl-sc-bracket-no', at);
        label.textContent = bracket.label;
        bracketMark.append(label);
      }
      return bracketMark;
    }

    /** The number of each line's first bar over the left end of its top staff, except bar 1. */
    private drawBarNumbers(svg: SVGSVGElement): void {
      if (!this.input.barNumbers) return;
      const first = new Map<number, number>();
      for (const note of this.notes) {
        first.set(note.line, Math.min(first.get(note.line) ?? Infinity, note.bar));
      }
      for (const [line, bar] of first) {
        const top = this.staves(line).at(0);
        if (bar === 0 || top === undefined) continue;
        const number = shape('text', 'tl-sc-barno', { x: top.x + 1, y: top.y - 9 });
        number.textContent = String(bar + 1);
        svg.append(number);
      }
    }

    // ---------- A focus ----------

    private focus(focus: Focus | null, instant: boolean): void {
      if (JSON.stringify(focus) === JSON.stringify(this.focused)) return;
      const from = this.paper.offsetHeight;
      this.stop();
      this.clearTap();
      this.held.clear();
      for (const mark of this.over.querySelectorAll('.tl-sc-label, .tl-sc-step')) mark.remove();
      this.focused = focus;
      this.abc = focus === null ? this.input.abc : slice(this.input.abc, focus);
      this.base = (focus?.bars?.[0] ?? 1) - 1;
      this.focusLine = 0;
      this.current = null;
      clearTimeout(this.focusTimer);
      this.release();
      this.render();
      this.reroll();
      if (instant || TeachPaper.still() || from === 0) return;
      this.ease(from);
    }

    /** The paper's height eases from the old music's to the new, and the new music comes up. */
    private ease(from: number): void {
      const to = this.paper.offsetHeight;
      const style = this.paper.style;
      if (Math.abs(to - from) > 2) {
        style.height = `${String(from)}px`;
        style.overflow = 'hidden';
        this.paper.getBoundingClientRect();
        style.transition = `height ${String(FOCUS_MS)}ms cubic-bezier(0.6, 0, 0.25, 1)`;
        style.height = `${String(to)}px`;
        this.focusTimer = setTimeout(() => {
          this.release();
          this.reroll();
        }, FOCUS_MS + 40);
      }
      this.sheet.classList.remove('tl-sc-refocus');
      this.sheet.getBoundingClientRect();
      this.sheet.classList.add('tl-sc-refocus');
    }

    private release(): void {
      this.paper.style.transition = '';
      this.paper.style.height = '';
      this.paper.style.overflow = '';
    }

    // ---------- Room: whole lines in a window ----------

    /** Each line's top and bottom on the sheet, in its own pixels, in the order of the lines. */
    private lines(svg: SVGSVGElement): Band[] {
      const sheet = this.sheet.getBoundingClientRect();
      const scale = sheet.height / (this.sheet.offsetHeight || 1) || 1;
      const lines = new Map<number, Band>();
      for (const one of svg.querySelectorAll('[class*="abcjs-l"]')) {
        const line = /\babcjs-l(\d+)\b/.exec(one.getAttribute('class') ?? '');
        const box = one.getBoundingClientRect();
        if (line === null || (box.width === 0 && box.height === 0)) continue;
        const number = Number(group(line, 1));
        const band = lines.get(number) ?? { top: Infinity, bottom: -Infinity };
        band.top = Math.min(band.top, (box.top - sheet.top) / scale);
        band.bottom = Math.max(band.bottom, (box.bottom - sheet.top) / scale);
        lines.set(number, band);
      }
      return [...lines.entries()].sort((a, b) => a[0] - b[0]).map((entry) => entry[1]);
    }

    /**
     * Each line's band on the sheet: from halfway to the line above to
     * halfway to the line below (the sheet's top and bottom for the first
     * and last).
     */
    private bands(svg: SVGSVGElement): Band[] {
      const list = this.lines(svg);
      const height = this.sheet.offsetHeight;
      return list.map((band, i) => {
        const before = i > 0 ? list[i - 1] : null;
        const after = i + 1 < list.length ? list[i + 1] : null;
        return {
          top: before ? (before.bottom + band.top) / 2 : 0,
          bottom: after ? (band.bottom + after.top) / 2 : height,
        };
      });
    }

    /** Sizes the window to the room given: all the music when it fits, else the most whole lines that fit wherever the window stands. */
    private reroll(): void {
      const room = this.view === null ? Infinity : this.view.height - this.chrome();
      const bands = this.svg === null ? [] : this.bands(this.svg);
      if (bands.length < 2 || this.sheet.offsetHeight <= room) {
        this.unroll();
        return;
      }
      const most = (count: number) => {
        let tallest = 0;
        for (let start = 0; start + count <= bands.length; start++) {
          const span = (bands[start + count - 1]?.bottom ?? 0) - (bands[start]?.top ?? 0);
          tallest = Math.max(tallest, span);
        }
        return tallest;
      };
      let lines = bands.length - 1;
      while (lines > 1 && most(lines) > room) lines--;
      this.roll = { bands, lines, height: Math.ceil(most(lines)) };
      this.pane.classList.add('tl-sc-rolled');
      this.pane.style.height = `${String(this.roll.height)}px`;
      this.show();
    }

    /** What the score takes besides the window: the paper's padding and the caption. */
    private chrome(): number {
      return this.root.offsetHeight - this.pane.offsetHeight;
    }

    private unroll(): void {
      this.roll = null;
      this.pane.classList.remove('tl-sc-rolled', 'tl-sc-more-up', 'tl-sc-more-down');
      this.pane.style.height = '';
      this.sheet.style.transform = '';
    }

    /** Moves the sheet so the line in focus stands in the middle of the window's lines. */
    private show(): void {
      const roll = this.roll;
      if (roll === null) return;
      const count = roll.bands.length;
      const middle = this.focusLine - Math.floor((roll.lines - 1) / 2);
      const start = Math.max(0, Math.min(count - roll.lines, middle));
      const top = roll.bands[start]?.top ?? 0;
      const length = (roll.bands[start + roll.lines - 1]?.bottom ?? top) - top;
      const y = top - (roll.height - length) / 2;
      this.sheet.style.transform = Math.abs(y) > 0.5 ? `translateY(${(-y).toFixed(1)}px)` : '';
      this.pane.classList.toggle('tl-sc-more-up', start > 0);
      this.pane.classList.toggle('tl-sc-more-down', start + roll.lines < count);
    }

    /** The line a note is on becomes the line in focus. */
    private follow(line: number): void {
      if (line === this.focusLine) return;
      this.focusLine = line;
      this.show();
    }

    // ---------- Where things are ----------

    /** The staves of a line of music, top to bottom, in drawing units. */
    private staves(line: number): DOMRect[] {
      const selector = `.abcjs-staff.abcjs-l${String(line)}`;
      const staves = this.svg?.querySelectorAll<SVGGraphicsElement>(selector) ?? [];
      return [...staves].map((staff) => staff.getBBox()).sort((a, b) => a.y - b.y);
    }

    /** The staff of a line nearest a box, in drawing units. */
    private staffAround(box: Box, line: number): Band {
      const away = (staff: DOMRect) => Math.abs(staff.y + staff.height / 2 - box.cy);
      const nearest = this.staves(line).reduce<DOMRect | null>(
        (best, staff) => (best === null || away(staff) < away(best) ? staff : best),
        null,
      );
      return nearest === null
        ? bandOf(box)
        : { top: nearest.y, bottom: nearest.y + nearest.height };
    }

    /** A line's whole system (all its staves, played together), so the playhead and brackets span every staff. */
    private systemOf(line: number, box: Box): Band {
      const staves = this.staves(line);
      if (staves.length === 0) return bandOf(box);
      return {
        top: Math.min(...staves.map((staff) => staff.y)),
        bottom: Math.max(...staves.map((staff) => staff.y + staff.height)),
      };
    }

    /** Drawing units as pixels on the sheet, for the marks laid over it, which move with it. */
    private toSheet(x: number, y: number): { x: number; y: number } {
      const matrix = this.svg?.getScreenCTM() ?? null;
      if (matrix === null) return { x: 0, y: 0 };
      const point = new DOMPoint(x, y).matrixTransform(matrix);
      const sheet = this.sheet.getBoundingClientRect();
      const scale = sheet.width / (this.sheet.offsetWidth || 1) || 1;
      return { x: (point.x - sheet.left) / scale, y: (point.y - sheet.top) / scale };
    }

    /**
     * Where a mark over a note goes: centred on its head, over the staff,
     * its own stem or flag, and any word written just over the staff where
     * the mark would stand (a tempo marking, pizz.), so neither covers the
     * other.
     */
    private above(note: Note, gap: number): { x: number; y: number } {
      const head = boxOf(note.heads);
      const body = boxOf(note.shapes);
      const staff = this.staffAround(head, note.line);
      const lowest = Math.min(staff.top, body.y) - gap - MARK_CLEAR;
      const inTheWay = [...(this.svg?.querySelectorAll('text') ?? [])]
        .map((words) => words.getBBox())
        .filter(
          (drawn) =>
            drawn.width > 0 &&
            drawn.y + drawn.height <= staff.top + 2 &&
            drawn.y + drawn.height >= lowest &&
            Math.abs(drawn.x + drawn.width / 2 - head.cx) <= MARK_REACH + drawn.width / 2,
        );
      const top = Math.min(staff.top, body.y, ...inTheWay.map((drawn) => drawn.y));
      return this.toSheet(head.cx, top - gap);
    }

    private rectOf(value: unknown): TeachRect | null {
      const named = this.indices(value).flatMap((index) => this.note(index)?.heads ?? []);
      if (named.length === 0) return TeachPaper.rect(this.paper);
      const box = union(named.map((head) => head.getBoundingClientRect()));
      return { left: box.x, top: box.y, width: box.w, height: box.h };
    }

    // ---------- The child ----------

    /** How far a point (in drawing units) is from a note's head, or none when it is out of reach or off the note's staff. */
    private distance(note: Note, x: number, y: number): number | null {
      const head = boxOf(note.heads);
      const staff = this.staffAround(head, note.line);
      const over = Math.min(staff.top, head.y) - 36;
      const under = Math.max(staff.bottom, head.y + head.h) + 36;
      const across = Math.max(0, Math.abs(x - head.cx) - head.w / 2);
      const down = Math.max(0, Math.abs(y - head.cy) - head.h / 2);
      if (y < over || y > under || across > TAP_REACH) return null;
      return across * across + down * down * 0.25;
    }

    /** The note under a press: the nearest head within reach of it, on the staff under the finger. */
    private nearest(x: number, y: number): Note | null {
      const matrix = this.svg?.getScreenCTM() ?? null;
      if (matrix === null) return null;
      const point = new DOMPoint(x, y).matrixTransform(matrix.inverse());
      let best: Note | null = null;
      let closest = Infinity;
      for (const note of this.notes) {
        const away = this.distance(note, point.x, point.y);
        if (away === null || away >= closest) continue;
        closest = away;
        best = note;
      }
      return best;
    }

    private press(event: PointerEvent): void {
      const note = this.nearest(event.clientX, event.clientY);
      if (note === null) {
        this.clearTap();
        return;
      }
      this.current = note.index;
      this.tap(note);
    }

    /** The arrow keys walk the notes and Enter or the space bar plays the one reached; Esc lets go. */
    private key(event: KeyboardEvent): void {
      if (event.target !== this.svg || this.notes.length === 0) return;
      if (event.key === 'Escape') {
        this.clearTap();
        return;
      }
      const step = ARROWS[event.key];
      if (step === undefined && event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      this.current = this.walk(step ?? 0);
      const note = this.note(this.current);
      if (note !== undefined) this.tap(note);
    }

    /** The note a step away from the current one, kept within the music; the first when none is current. */
    private walk(step: number): number {
      const next = (this.current ?? -1) + step;
      return Math.min(this.notes.length - 1, Math.max(0, next));
    }

    /** A tap lights the note, plays it and tells which note it was; the light fades by itself. */
    private tap(note: Note): void {
      this.clearTap();
      this.tapLit = note.index;
      this.lit([note.index]);
      this.follow(note.line);
      this.ripple(note);
      this.sound(note, 0, null);
      this.emit({
        name: 'point.tap',
        item: { bar: note.bar + 1, voice: note.vid, notes: [note.place] },
      });
      this.tapTimer = setTimeout(() => this.clearTap(), TAP_FADE_MS);
    }

    private clearTap(): void {
      clearTimeout(this.tapTimer);
      if (this.tapLit !== null) this.unlit([this.tapLit]);
      this.tapLit = null;
    }

    /**
     * Sounds a note from a moment on: an ornament or a grace note played
     * out, within the note's length when one is given; a plain note or chord
     * for its length, or a moment.
     */
    private sound(note: Note, at: number, length: number | null): void {
      const played = realise(note);
      if (played === null) {
        for (const pitch of note.pitches) {
          this.strike(pitch.midi, at, length ?? NOTE_S, PLAY_VELOCITY);
        }
        return;
      }
      let time = at;
      for (const [midi, one] of length === null ? played : fitted(played, length)) {
        this.strike(midi, time, one, PLAY_VELOCITY);
        time += one;
      }
    }

    /** Every note the score sounds goes through here, so stop() silences the notes scheduled ahead. */
    private strike(midi: number, at: number, length: number, velocity: number): void {
      this.voices.push(Piano.play(midi, at, length, velocity));
    }

    private ripple(note: Note): void {
      const head = boxOf(note.heads);
      const ring = shape('circle', 'tl-sc-mark tl-sc-ripple', {
        cx: head.cx,
        cy: head.cy,
        r: Math.max(8, head.w),
      });
      this.svg?.append(ring);
      setTimeout(() => {
        ring.remove();
      }, RIPPLE_MS);
    }

    // ---------- Marks ----------

    private lit(indices: readonly number[]): void {
      for (const one of indices.flatMap((index) => this.note(index)?.elems ?? [])) {
        one.classList.add('tl-sc-lit');
        one.setAttribute('filter', `url(#${this.id}-glow)`);
      }
    }

    /** Puts out the notes given, except those the workflow keeps lit. */
    private unlit(indices: readonly number[]): void {
      const out = indices.filter((index) => !this.held.has(index));
      for (const one of out.flatMap((index) => this.note(index)?.elems ?? [])) {
        one.classList.remove('tl-sc-lit');
        one.removeAttribute('filter');
      }
    }

    /** Every lit note goes dark; the key signatures and the words of the music keep their own light. */
    private unlitAll(): void {
      const lit = '.tl-sc-lit:not(.abcjs-key-signature):not(.tl-sc-lit-text)';
      for (const one of this.svg?.querySelectorAll(lit) ?? []) {
        one.classList.remove('tl-sc-lit');
        one.removeAttribute('filter');
      }
    }

    /** Notes the workflow keeps lit stay lit after a tap fades; the first brings its line into view, and a bracket holding one lights with it. */
    private highlight(indices: readonly number[]): void {
      this.held = new Set(indices);
      this.unlitAll();
      this.lit(indices);
      for (const bracket of this.svg?.querySelectorAll('.tl-sc-bracket') ?? []) {
        const notes = (bracket.getAttribute('data-notes') ?? '').split(',').filter(Boolean);
        const on = notes.some((index) => this.held.has(Number(index)));
        bracket.classList.toggle('tl-sc-lit', on);
      }
      const first = this.note(indices.at(0));
      if (first !== undefined) this.follow(first.line);
    }

    /** Lights words written in the music (a tempo marking, pizz.): each anywhere, or only among one bar's notes. */
    private markText(values: readonly unknown[]): void {
      for (const one of this.svg?.querySelectorAll('.tl-sc-lit-text') ?? []) {
        one.classList.remove('tl-sc-lit', 'tl-sc-lit-text');
        one.removeAttribute('filter');
      }
      for (const value of values) {
        const mark = record(value);
        const wanted = text(mark['text']).trim();
        const bar = barOf(mark);
        const pool =
          bar === null ? null : this.notesOfBar(bar, mark['voice']).flatMap((note) => note.elems);
        const words = [...(this.svg?.querySelectorAll('text') ?? [])].filter(
          (one) =>
            one.textContent.trim() === wanted &&
            (pool === null || pool.some((drawn) => drawn === one || drawn.contains(one))),
        );
        for (const one of words) this.markWords(one);
      }
    }

    private markWords(words: SVGTextElement): void {
      words.classList.add('tl-sc-lit', 'tl-sc-lit-text');
      words.setAttribute('filter', `url(#${this.id}-glow)`);
      const line = /\babcjs-l(\d+)\b/.exec(words.getAttribute('class') ?? '');
      if (line !== null) this.follow(Number(group(line, 1)));
    }

    /** Lights the key signatures, so the sharps and flats that change the notes can be pointed at. */
    private markKey(on: boolean): void {
      for (const one of this.svg?.querySelectorAll('.abcjs-key-signature') ?? []) {
        one.classList.toggle('tl-sc-lit', on);
        if (on) one.setAttribute('filter', `url(#${this.id}-glow)`);
        else one.removeAttribute('filter');
      }
    }

    /** A bar's notes as the music numbers the bar (from 1), in every voice or in the voice named. */
    private notesOfBar(bar: number, voice?: unknown): Note[] {
      const id = voice === undefined || voice === null ? null : text(voice);
      return this.notes.filter((note) => note.bar === bar - 1 && (id === null || note.vid === id));
    }

    /** The notes of the k-th chord of a bar (from 0): every note that starts at its moment, or with `lowest` only the lowest. */
    private chordAt(bar: number, k: number, lowest = false): number[] {
      const inBar = this.notesOfBar(bar);
      const moments = [...new Set(inBar.map((note) => note.at))].sort((a, b) => a - b);
      const chord = inBar.filter((note) => note.at === moments.at(k));
      const low = (note: Note) => Math.min(...note.pitches.map((pitch) => pitch.midi));
      const lowestNote = chord.reduce<Note | null>(
        (best, note) => (best === null || low(note) < low(best) ? note : best),
        null,
      );
      if (lowest && lowestNote !== null) return [lowestNote.index];
      return chord.map((note) => note.index);
    }

    /** The notes a value names, each group within its own bar. */
    private indices(value: unknown): number[] {
      if (Array.isArray(value)) return value.flatMap((one) => this.indices(one));
      const named = record(value);
      if (Object.keys(named).length === 0 || named['text'] !== undefined) return [];
      const bar = barOf(named) ?? this.state.spot ?? 1;
      const chord = named['chord'];
      if (typeof chord === 'number') return this.chordAt(bar, chord, named['low'] === true);
      const inBar = this.notesOfBar(bar, named['voice']);
      return util
        .list<unknown>(named['notes'])
        .flatMap((place) => inBar.at(Number(place))?.index ?? []);
    }

    /** Lights the notes and words a value names, and the key signatures when it says so. */
    private light(value: unknown): void {
      this.highlight(this.indices(value));
      this.markText(util.list<unknown>(value).filter((one) => record(one)['text'] !== undefined));
      this.markKey(record(value)['key'] === true);
    }

    /** Puts the spotlight on a bar, or takes it away, and keeps that in the state. */
    private spot(bar: number | null): void {
      this.spotlight(bar);
      this.state.spot = bar;
      this.state.hl = null;
    }

    /** Takes the spotlight's soft light and dimming away. */
    private undim(): void {
      for (const spot of this.svg?.querySelectorAll('.tl-sc-spot') ?? []) spot.remove();
      for (const dim of this.svg?.querySelectorAll('.tl-sc-dim') ?? []) {
        dim.classList.remove('tl-sc-dim');
      }
    }

    /** A bar's notes lit in a soft light, the rest dimmed; none takes it away. */
    private spotlight(bar: number | null): void {
      this.undim();
      const inBar = bar === null ? [] : this.notesOfBar(bar);
      if (inBar.length === 0) {
        this.highlight([]);
        return;
      }
      const keep = new Set(inBar.flatMap((note) => note.elems));
      for (const one of this.notes.flatMap((note) => note.elems)) {
        if (!keep.has(one)) one.classList.add('tl-sc-dim');
      }
      this.drawSpot(inBar);
      this.highlight(inBar.map((note) => note.index));
    }

    private drawSpot(notes: readonly Note[]): void {
      const body = boxOf(notes.flatMap((note) => note.shapes));
      const system = this.systemOf(notes.at(0)?.line ?? 0, body);
      const top = Math.min(body.y, system.top) - 22;
      const bottom = Math.max(body.y + body.h, system.bottom) + 22;
      const spot = shape('ellipse', 'tl-sc-mark tl-sc-spot', {
        cx: body.cx,
        cy: (top + bottom) / 2,
        rx: body.w / 2 + 40,
        ry: (bottom - top) / 2 + 10,
        fill: `url(#${this.id}-spot)`,
      });
      this.svg?.querySelector('defs')?.after(spot);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          spot.classList.add('tl-sc-on');
        });
      });
    }

    /** Writes a word over the first note a group names, and keeps it in the state. */
    private labelGroup(named: unknown): void {
      const note = this.note(this.indices(named).at(0));
      if (note === undefined) return;
      const at = this.above(note, 18);
      const label = element('div', 'tl-sc-label', text(record(named)['label']));
      label.style.left = `${at.x.toFixed(1)}px`;
      label.style.top = `${at.y.toFixed(1)}px`;
      label.style.animationDelay = `${String((note.index % 5) * 60)}ms`;
      this.over.append(label);
      this.state.labels.push(named);
    }

    // ---------- Counting lines and spaces ----------

    private countRun(value: unknown, hurry: boolean): Promise<void> | undefined {
      this.stop();
      if (!this.stepsOf(value, hurry) || hurry) return undefined;
      return this.settling(LONGEST_WAIT_MS);
    }

    /** Counts the lines and spaces between the two notes a value names; whether it names two. */
    private stepsOf(value: unknown, instant: boolean): boolean {
      const named = this.indices(value);
      const from = this.note(named.at(0));
      const to = this.note(named.at(1));
      if (from === undefined || to === undefined) return false;
      this.state.steps = value;
      this.steps(from, to, instant);
      return true;
    }

    /**
     * Counts the lines and spaces from one note to another, both counted. A
     * ghost head stands on every line and space between them, on a slope
     * from the first note to the second, and each place gets its number just
     * above it as it sounds the note of the key there. The numbers stay; the
     * last says how many lines and spaces apart the notes are. Drawn at once,
     * everything is there and nothing sounds.
     */
    private steps(from: Note, to: Note, instant: boolean): void {
      this.clearSteps();
      const low = from.pitches.at(0)?.step ?? 0;
      const high = to.pitches.at(0)?.step ?? 0;
      const total = Math.abs(high - low) + 1;
      this.held = new Set([from.index, to.index]);
      this.follow(from.line);
      if (instant) {
        for (let k = 0; k < total; k++) this.stepAt(from, to, k, total);
        return;
      }
      const gap = TeachPaper.still() ? STEP_STILL_MS : STEP_MS;
      for (let k = 0; k < total; k++) {
        const pitch = pitchOf(low + Math.sign(high - low) * k, undefined, from.key, null);
        this.timers.push(
          setTimeout(() => {
            this.stepAt(from, to, k, total);
            if (this.lecture) this.strike(pitch.midi, 0, 0.5, STEP_VELOCITY);
          }, k * gap),
        );
      }
      this.timers.push(setTimeout(() => this.stop(), (total - 1) * gap + SETTLE_MS));
    }

    /** One place counted: the two notes themselves light, a ghost head stands between; its number over it. */
    private stepAt(from: Note, to: Note, k: number, total: number): void {
      const a = boxOf(from.heads);
      const b = boxOf(to.heads);
      const t = total > 1 ? k / (total - 1) : 0;
      const x = a.cx + (b.cx - a.cx) * t;
      const y = a.cy + (b.cy - a.cy) * t;
      if (k > 0 && k < total - 1) {
        const ghost = shape('ellipse', 'tl-sc-mark tl-sc-ghost', {
          cx: x,
          cy: y,
          rx: a.w * 0.42,
          ry: a.h * 0.4,
          transform: `rotate(-18 ${String(x)} ${String(y)})`,
        });
        this.svg?.append(ghost);
      } else {
        this.lit([k === 0 ? from.index : to.index]);
      }
      const at = this.toSheet(x, y - a.h * 1.15);
      const number = element('div', 'tl-sc-step', String(k + 1));
      number.style.left = `${at.x.toFixed(1)}px`;
      number.style.top = `${at.y.toFixed(1)}px`;
      this.over.append(number);
    }

    private clearSteps(): void {
      for (const ghost of this.svg?.querySelectorAll('.tl-sc-ghost') ?? []) ghost.remove();
      for (const number of this.over.querySelectorAll('.tl-sc-step')) number.remove();
    }

    // ---------- Playing ----------

    private playRun(value: unknown, hurry: boolean): Promise<void> | undefined {
      if (hurry || this.play(barsOfValue(record(value)['bars'])) === 0) return undefined;
      return this.settling(null);
    }

    /**
     * Plays the music, or some bars of it, in time, in a lecture: every voice
     * from where its notes start, rests keeping their time, ornaments and
     * grace notes played out within their notes; each note lights as it
     * sounds and a glowing playhead walks over the system with the first
     * voice. Returns how long it plays, in seconds.
     */
    private play(bars: readonly [number, number] | null): number {
      this.stop();
      const notes = this.notes.filter(
        (note) => bars === null || (note.bar + 1 >= bars[0] && note.bar + 1 <= bars[1]),
      );
      if (!this.lecture || notes.length === 0) return 0;
      const origin = Math.min(...notes.map((note) => note.start));
      let end = 0;
      for (const note of notes) {
        const at = (note.start - origin) * WHOLE_S;
        const length = note.length * WHOLE_S;
        this.sound(note, at, length);
        this.timers.push(setTimeout(() => this.sounding(note, length), at * 1000));
        end = Math.max(end, at + length);
      }
      this.playing = true;
      this.playIcon();
      this.timers.push(setTimeout(() => this.played(), end * 1000 + 200));
      return end;
    }

    /** The music has played: its last notes ring on as the piano lets them go, and the score settles. */
    private played(): void {
      this.voices = [];
      this.stop();
    }

    /** A note as it sounds: lit for its length; the first voice's notes bring the playhead. */
    private sounding(note: Note, length: number): void {
      this.lit([note.index]);
      const out = Math.max(120, length * 1000 - 40);
      this.timers.push(setTimeout(() => this.unlit([note.index]), out));
      if (note.voice !== '0') return;
      this.follow(note.line);
      const head = boxOf(note.heads);
      const system = this.systemOf(note.line, head);
      const top = this.toSheet(head.cx, system.top - 10);
      const bottom = this.toSheet(head.cx, system.bottom + 10);
      this.playhead.style.left = `${top.x.toFixed(1)}px`;
      this.playhead.style.top = `${top.y.toFixed(1)}px`;
      this.playhead.style.height = `${(bottom.y - top.y).toFixed(1)}px`;
      this.playhead.classList.add('tl-sc-on');
    }

    /** Takes every mark away: lights, the spotlight, words and key lit, counts and labels. */
    private clear(): void {
      this.stop();
      this.clearTap();
      this.spotlight(null);
      this.held.clear();
      this.unlitAll();
      this.markKey(false);
      this.markText([]);
      this.clearSteps();
      for (const mark of this.svg?.querySelectorAll('.tl-sc-mark') ?? []) mark.remove();
      for (const mark of this.over.querySelectorAll('.tl-sc-label')) mark.remove();
    }
  }

  LessonComponents.register('score', {
    interfaces: ['point', 'count', 'play', 'positions'],
    fluid: true,
    create: (host, input, environment) => new Score(host, input, environment),
  });
}
