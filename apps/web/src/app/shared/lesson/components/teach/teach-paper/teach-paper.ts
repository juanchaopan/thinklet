// Teach paper (placed nowhere by itself): the look and the parts the teach
// tools are built from, as the stage glass is for the stage controls. A
// teach tool (the choice, the fill-in, the statement, the question text,
// the conclusion board, the fact card, the word card, and the tools that
// come after them) names "teach-paper" in its manifest's needs and adds
// only what is its own. Its stylesheet holds the look (teach-paper.css,
// class names starting with tl-): warm paper with grain and a folded
// corner, ink, the accent for what is lit or confirmed and the wrong colour
// for what is wrong, a cover with a question box over what is hidden, every
// colour a theme constant. Its script sets the global TeachPaper
// (teach-paper-api.d.ts): a holder made one of the tools with the tool's
// root in it, a tool's call from its commands, the view a tool fits, the
// keyboard's focus ring, words with the score library's accidentals, SVG
// shapes, a tune drawn off the screen to measure, a short stave and its
// notes, the pitches a key signature and a bar's accidentals give, a cover
// over what is hidden, seals and letters on a corner, a press that sinks, a
// ripple, a state drawn at once, and the nearest element to a press.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
  type VoiceItem = import('abcjs').VoiceItem;

  /** Accidentals as text, by how far each moves its note; the glyphs are drawn in this order. */
  const ACCIDENTALS: Readonly<Record<string, number>> = {
    '♯': 1,
    '♭': -1,
    '♮': 0,
    '𝄪': 2,
    '𝄫': -2,
  };
  const ACCIDENTAL = /(♯|♭|♮|𝄪|𝄫)/u;
  /** A tune of the five accidentals on a one-line stave, from which their glyphs are taken. */
  const GLYPH_TUNE = 'X:1\nL:1/4\nK:C clef=none stafflines=1\nV:1 stem=up\n^B _B =B ^^B __B|';
  /** A glyph's size against the text around it, and the band of the stave it is cut from. */
  const GLYPH_EM = 0.034;
  const GLYPH_BAND = 14;
  const SVG = 'http://www.w3.org/2000/svg';
  const SEALS: Readonly<Record<TeachSeal, string>> = {
    right: '<path d="M3.5 8.5l3 3L12.5 5"/>',
    wrong: '<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>',
  };
  /** Marks that draw, pop or ink themselves in; a state drawn at once takes them off. */
  const ENTRANCES = ['tl-draw', 'tl-pop', 'tl-write', 'tl-inked'];
  const RIPPLE_MS = 600;
  /** How long a cover takes to slide off what it hid. */
  const COVER_MS = 480;
  /** A box off the screen for a tune drawn only to be measured; it is this much wider than the stave. */
  const OFF_SCREEN = 'position: absolute; left: -9999px; top: 0; visibility: hidden';
  const OFF_SCREEN_ROOM = 100;
  const STAFF_OFF_SCREEN =
    'position: absolute; left: -9999px; top: 0; width: 700px; visibility: hidden';
  /** The class that shows the keyboard's focus ring on a tool. */
  const KEYBOARD = 'tl-kbd';
  const LETTERS = 'CDEFGAB';
  const STEPS: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const SHIFTS: Readonly<Record<string, number>> = {
    sharp: 1,
    flat: -1,
    natural: 0,
    dblsharp: 2,
    dblflat: -2,
  };
  /** What a stave of signs leaves out: the notes and their ledger lines. */
  const NOT_SIGNS = '.abcjs-notehead, .abcjs-ledger, .abcjs-stem, .abcjs-flag';
  const STAVE_LINES = / abcjs-staff | abcjs-top-line /;
  /** The library's names of the ornaments a note can be played out with. */
  const ORNAMENT = /trill|turn|mordent|pralltriller/;

  interface Glyph {
    readonly path: string;
    readonly x: number;
    readonly width: number;
  }

  interface Glyphs {
    readonly line: number;
    readonly shapes: ReadonlyMap<number, Glyph>;
  }

  let glyphs: Glyphs | null = null;

  const util = LessonComponents.util;

  const text = (value: unknown): string =>
    typeof value === 'string' || typeof value === 'number' ? String(value) : '';

  const record = (value: unknown): Readonly<Record<string, unknown>> =>
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};

  const words = (value: unknown): Record<string, string> =>
    Object.fromEntries(Object.entries(record(value)).map(([key, said]) => [key, text(said)]));

  /** An element with its classes (a space between two) and, given, the words it says. */
  const element = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    classes = '',
    said?: string,
  ): HTMLElementTagNameMap[K] => {
    const made = document.createElement(tag);
    made.classList.add(...classes.split(' ').filter(Boolean));
    if (said !== undefined) made.append(said);
    return made;
  };

  /** An SVG element with its attributes. */
  const shape = <K extends keyof SVGElementTagNameMap>(
    tag: K,
    attributes: Readonly<Record<string, string | number>> = {},
  ): SVGElementTagNameMap[K] => {
    const made = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attributes)) made.setAttribute(name, String(value));
    return made;
  };

  const drawing = (into: Element, markup: string, viewBox: string): void => {
    into.innerHTML = `<svg viewBox="${viewBox}" aria-hidden="true">${markup}</svg>`;
  };

  const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** A tune drawn off the screen at a stave width, read while it is there, then taken away. */
  const offScreen = <T>(
    abc: string,
    width: number,
    read: (box: HTMLElement, line: number) => T,
  ): T => {
    const box = element('div');
    box.style.cssText = OFF_SCREEN;
    box.style.width = `${String(width + OFF_SCREEN_ROOM)}px`;
    document.body.append(box);
    ABCJS.renderAbc(box, abc, { add_classes: true, staffwidth: width });
    const line = box.querySelector<SVGGraphicsElement>('.abcjs-top-line')?.getBBox();
    const found = read(box, line === undefined ? 0 : line.y + line.height / 2);
    box.remove();
    return found;
  };

  /** The glyph path of one accidental the library drew: the one path of its note without a class. */
  const glyphOf = (note: Element): Glyph | null => {
    const path = [...note.querySelectorAll<SVGPathElement>('path')].find(
      (one) => !one.hasAttribute('class'),
    );
    if (path === undefined) return null;
    const box = path.getBBox();
    return { path: path.getAttribute('d') ?? '', x: box.x, width: box.width };
  };

  /**
   * The accidentals as the score library draws them, so a flat in words is
   * the same shape as a flat on a score; drawn once, off the screen.
   */
  const glyphsOf = (): Glyphs => {
    glyphs ??= offScreen(GLYPH_TUNE, 800, (box, line) => {
      const moves = Object.values(ACCIDENTALS);
      const shapes = new Map<number, Glyph>();
      box.querySelectorAll('.abcjs-note').forEach((note, index) => {
        const glyph = glyphOf(note);
        const move = moves.at(index);
        if (glyph !== null && move !== undefined) shapes.set(move, glyph);
      });
      return { line, shapes };
    });
    return glyphs;
  };

  /** One accidental as a small drawing sized in em, so it follows the words around it. */
  const accidental = (sign: string): Node => {
    const { line, shapes } = glyphsOf();
    const glyph = shapes.get(ACCIDENTALS[sign] ?? Number.NaN);
    if (glyph === undefined) return document.createTextNode(sign);
    const width = glyph.width + 1;
    const svg = shape('svg', {
      class: 'tl-acc',
      'aria-hidden': 'true',
      viewBox: `${String(glyph.x - 0.5)} ${String(line - GLYPH_BAND)} ${String(width)} ${String(GLYPH_BAND * 2)}`,
    });
    svg.style.width = `${(width * GLYPH_EM).toFixed(3)}em`;
    svg.style.height = `${(GLYPH_BAND * 2 * GLYPH_EM).toFixed(3)}em`;
    svg.style.verticalAlign = `${(0.33 - GLYPH_BAND * GLYPH_EM).toFixed(3)}em`;
    svg.append(shape('path', { d: glyph.path }));
    return svg;
  };

  const write = (into: Element, said: string): void => {
    for (const piece of said.split(ACCIDENTAL)) {
      if (piece === '') continue;
      into.append(piece in ACCIDENTALS ? accidental(piece) : document.createTextNode(piece));
    }
  };

  // ---------- Pitches ----------

  const keyOf = (tune: TeachTune): TeachSigns => {
    const key: TeachSigns = {};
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

  const midiOf = (pitch: TeachPitch, bar: TeachSigns, key: Readonly<TeachSigns>): number => {
    const letter = LETTERS.charAt(((pitch.pitch % 7) + 7) % 7);
    const slot = `${letter}${pitch.pitch}`;
    if (pitch.accidental !== undefined) bar[slot] = pitch.accidental;
    const written = pitch.accidental ?? bar[slot] ?? key[letter] ?? '';
    const octave = 60 + 12 * Math.floor(pitch.pitch / 7);
    return octave + (STEPS[letter] ?? 0) + (SHIFTS[written] ?? 0);
  };

  // ---------- A short stave ----------

  /** ABC as a whole tune: its header lines with a default length, K: last, then the music. */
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

  /** What the library drew of a note, to light while it sounds. */
  const shapesOf = (item: unknown): Element[] => {
    const drawn = record(record(item)['abselem'])['elemset'];
    return util.list(drawn).filter((one): one is Element => one instanceof Element);
  };

  /** A note's grace notes, each in the key with no accidental kept for the bar. */
  const gracesOf = (item: unknown, key: Readonly<TeachSigns>): TeachGrace[] =>
    util.list<unknown>(record(item)['gracenotes']).map((one) => {
      const grace = record(one);
      const written = grace['accidental'];
      const pitch: TeachPitch = {
        pitch: Number(grace['pitch']) || 0,
        ...(typeof written === 'string' ? { accidental: written } : {}),
      };
      return { midi: midiOf(pitch, {}, key), crushed: grace['acciaccatura'] === true };
    });

  /** A note's ornament by the library's name, or none. */
  const ornamentOf = (item: unknown): string | null =>
    util
      .list<unknown>(record(item)['decoration'])
      .map(text)
      .find((name) => ORNAMENT.test(name)) ?? null;

  /** One note of a line, its first pitch's neighbours taken in the key. */
  const noteOf = (
    item: unknown,
    pitches: readonly TeachPitch[],
    place: { at: number; length: number },
    keys: { bar: TeachSigns; key: Readonly<TeachSigns> },
  ): TeachNote => {
    const first = pitches[0]?.pitch ?? 0;
    return {
      ...place,
      shapes: shapesOf(item),
      midis: pitches.map((pitch) => midiOf(pitch, keys.bar, keys.key)),
      up: midiOf({ pitch: first + 1 }, {}, keys.key),
      down: midiOf({ pitch: first - 1 }, {}, keys.key),
      graces: gracesOf(item, keys.key),
      ornament: ornamentOf(item),
    };
  };

  /** The notes of one line of a tune, each with its onset after `from`; returns where the line ends. */
  const lineNotes = (
    items: readonly VoiceItem[],
    from: number,
    key: Readonly<TeachSigns>,
    into: TeachNote[],
  ): number => {
    let at = from;
    let bar: TeachSigns = {};
    for (const item of items) {
      if (item.el_type === 'bar') bar = {};
      if (item.el_type !== 'note') continue;
      const pitches = item.rest === undefined ? (item.pitches ?? []) : [];
      if (pitches.length > 0) {
        into.push(noteOf(item, pitches, { at, length: item.duration }, { bar, key }));
      }
      at += item.duration;
    }
    return at;
  };

  /** A tune's notes in order, with their onsets and pitches. */
  const notesOf = (tune: TeachTune | undefined): TeachNote[] => {
    if (tune === undefined) return [];
    const key = keyOf(tune);
    const notes: TeachNote[] = [];
    let at = 0;
    for (const line of tune.lines) {
      at = lineNotes(line.staff?.at(0)?.voices?.at(0) ?? [], at, key, notes);
    }
    return notes;
  };

  /** How far right anything but the bare stave lines is drawn. */
  const rightOf = (svg: SVGSVGElement): number => {
    let right = 0;
    for (const one of svg.querySelectorAll<SVGGraphicsElement>('path, text')) {
      const parent = one.parentElement?.getAttribute('class') ?? '';
      if (STAVE_LINES.test(` ${one.getAttribute('class') ?? ''} ${parent} `)) continue;
      const box = one.getBBox();
      if (box.width > 0 || box.height > 0) right = Math.max(right, box.x + box.width);
    }
    return right;
  };

  const staff = (holder: HTMLElement, abc: string, signs = false): TeachStaff | null => {
    const box = element('div');
    box.style.cssText = STAFF_OFF_SCREEN;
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
    const right = rightOf(svg);
    const top = Math.floor(all.y - 4);
    const height = Math.ceil(all.height + 8);
    for (const name of ['width', 'height', 'style']) svg.removeAttribute(name);
    svg.setAttribute('aria-hidden', 'true');
    holder.append(svg);
    box.remove();
    return { svg, right, top, height, notes: signs ? [] : notesOf(tunes.at(0)) };
  };

  // ---------- Marks ----------

  /** Starts an element's ink-in again. */
  const inkIn = (target: Element): void => {
    target.classList.remove('tl-inked');
    target.getBoundingClientRect();
    target.classList.add('tl-inked');
  };

  const cover = (on: HTMLElement, hidden: boolean, animated: boolean): void => {
    const laid = on.querySelector<HTMLElement>(':scope > .tl-cover');
    if (hidden) {
      if (laid !== null) return;
      const made = element('span', 'tl-cover');
      made.setAttribute('aria-hidden', 'true');
      made.append(element('span', 'tl-q', '?'));
      on.append(made);
      on.classList.add('tl-hidden');
      return;
    }
    if (laid === null) return;
    on.classList.remove('tl-hidden');
    if (!animated || still()) {
      laid.remove();
      return;
    }
    for (const shown of on.querySelectorAll(':scope > :not(.tl-cover)')) inkIn(shown);
    laid.classList.add('tl-off');
    setTimeout(() => {
      laid.remove();
    }, COVER_MS);
  };

  const hold = (host: HTMLElement): void => {
    host.classList.add('tl-still');
    for (const name of ENTRANCES) {
      for (const entered of host.querySelectorAll(`.${name}`)) entered.classList.remove(name);
    }
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        host.classList.remove('tl-still');
      });
    });
  };

  /** Puts a mark of a kind on an element's corner in place of the one there, popping in when animated. */
  const corner = (on: HTMLElement, kind: string, made: HTMLElement | null, animated: boolean) => {
    on.querySelector(`:scope > .${kind}`)?.remove();
    if (made === null) return;
    made.classList.add(kind);
    if (animated) made.classList.add('tl-pop');
    made.setAttribute('aria-hidden', 'true');
    on.append(made);
  };

  const seal = (on: HTMLElement, mark: TeachSeal | null, animated: boolean): void => {
    let made: HTMLElement | null = null;
    if (mark !== null) {
      made = element('span', `tl-seal-${mark}`);
      drawing(made, SEALS[mark], '0 0 16 16');
    }
    corner(on, 'tl-seal', made, animated);
  };

  const badge = (on: HTMLElement, said: string | null, animated: boolean): void => {
    corner(on, 'tl-badge', said === null ? null : element('span', '', said), animated);
  };

  const sink = (target: Element, milliseconds: number): void => {
    target.classList.add('tl-down');
    setTimeout(() => {
      target.classList.remove('tl-down');
    }, milliseconds);
  };

  const ripple = (layer: HTMLElement, x: number, y: number): void => {
    const box = layer.getBoundingClientRect();
    const ring = element('div', 'tl-ripple');
    ring.style.left = `${x - box.left}px`;
    ring.style.top = `${y - box.top}px`;
    layer.append(ring);
    setTimeout(() => {
      ring.remove();
    }, RIPPLE_MS);
  };

  const nearest = <T extends Element>(
    elements: readonly T[],
    x: number,
    y: number,
    reach: number,
  ): T | null => {
    let best: T | null = null;
    let distance = Infinity;
    for (const one of elements) {
      const box = one.getBoundingClientRect();
      if (box.width === 0 && box.height === 0) continue;
      const across = Math.max(box.left - x, 0, x - box.right);
      const down = Math.max(box.top - y, 0, y - box.bottom);
      const away = Math.hypot(across, down);
      if (away < distance) {
        distance = away;
        best = one;
      }
    }
    return distance <= reach ? best : null;
  };

  const rect = (target: Element | null | undefined): TeachRect | null => {
    if (target === null || target === undefined) return null;
    const box = target.getBoundingClientRect();
    if (box.width === 0 && box.height === 0) return null;
    return { left: box.left, top: box.top, width: box.width, height: box.height };
  };

  const ui = (host: HTMLElement): void => {
    host.classList.add('tl-ui');
    Sound.pressable(host);
  };

  const mount = (holder: HTMLElement, root: HTMLElement): void => {
    ui(holder);
    holder.append(root);
  };

  const commands =
    (tool: string, table: Readonly<Record<string, TeachCommand | undefined>>): TeachCall =>
    (name, value, context, right) => {
      const command = table[name];
      if (command === undefined) throw new Error(`${tool}: ${name}`);
      return command(value, record(context)['hurry'] === true, right);
    };

  const view = (given: LessonSize | null): LessonSize | null =>
    given !== null && given.width > 0 && given.height > 0 ? { ...given } : null;

  const keyboard = (root: HTMLElement, onKey: (event: KeyboardEvent) => void): void => {
    root.addEventListener('keydown', onKey);
    root.addEventListener('keyup', (event) => {
      if (event.key === 'Tab') root.classList.add(KEYBOARD);
    });
    root.addEventListener('pointerdown', () => {
      root.classList.remove(KEYBOARD);
    });
  };

  globalThis.TeachPaper = {
    ui,
    mount,
    commands,
    view,
    keyboard,
    element,
    shape,
    drawing,
    write,
    offScreen,
    staff,
    keyOf,
    midiOf,
    cover,
    still,
    hold,
    seal,
    badge,
    sink,
    ripple,
    nearest,
    rect,
    text,
    record,
    words,
  };
  LessonComponents.register('teach-paper', {});
}
