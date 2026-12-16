// Teach paper (placed nowhere by itself): the look and the parts the teach
// tools are built from, as the stage glass is for the stage controls. A
// teach tool (the choice, the fill-in, the statement, the question text,
// and the tools that come after them) names "teach-paper" in its
// manifest's needs and adds only what is its own. Its stylesheet holds the
// look (teach-paper.css, class names starting with tl-): warm paper with
// grain, ink, the accent for what is lit or confirmed and the wrong colour
// for what is wrong, every colour a theme constant. Its script sets the
// global TeachPaper (teach-paper-api.d.ts): a holder made one of the tools
// with the tool's root in it, a tool's call from its commands, the view a
// tool fits, the keyboard's focus ring, words with the score library's
// accidentals, seals and letters on a corner, a press that sinks, a
// ripple, a state drawn at once, and the nearest element to a press.
//
// The script's top level is the page's global scope, so everything it
// declares stays inside this block.
{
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
  /** Marks that draw or pop themselves in; a state drawn at once takes them off. */
  const ENTRANCES = ['tl-draw', 'tl-pop', 'tl-write'];
  const RIPPLE_MS = 600;
  const OFF_SCREEN = 'position: absolute; left: -9999px; top: 0; width: 900px; visibility: hidden';
  /** The class that shows the keyboard's focus ring on a tool. */
  const KEYBOARD = 'tl-kbd';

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

  const drawing = (into: Element, markup: string, viewBox: string): void => {
    into.innerHTML = `<svg viewBox="${viewBox}" aria-hidden="true">${markup}</svg>`;
  };

  const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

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
    if (glyphs !== null) return glyphs;
    const box = element('div');
    box.style.cssText = OFF_SCREEN;
    document.body.append(box);
    ABCJS.renderAbc(box, GLYPH_TUNE, { add_classes: true, staffwidth: 800 });
    const line = box.querySelector<SVGGraphicsElement>('.abcjs-top-line')?.getBBox();
    const moves = Object.values(ACCIDENTALS);
    const shapes = new Map<number, Glyph>();
    box.querySelectorAll('.abcjs-note').forEach((note, index) => {
      const glyph = glyphOf(note);
      const move = moves.at(index);
      if (glyph !== null && move !== undefined) shapes.set(move, glyph);
    });
    box.remove();
    glyphs = { line: line === undefined ? 0 : line.y + line.height / 2, shapes };
    return glyphs;
  };

  /** One accidental as a small drawing sized in em, so it follows the words around it. */
  const accidental = (sign: string): Node => {
    const { line, shapes } = glyphsOf();
    const glyph = shapes.get(ACCIDENTALS[sign] ?? Number.NaN);
    if (glyph === undefined) return document.createTextNode(sign);
    const svg = document.createElementNS(SVG, 'svg');
    const width = glyph.width + 1;
    svg.setAttribute('class', 'tl-acc');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('viewBox', `${glyph.x - 0.5} ${line - GLYPH_BAND} ${width} ${GLYPH_BAND * 2}`);
    svg.style.width = `${(width * GLYPH_EM).toFixed(3)}em`;
    svg.style.height = `${(GLYPH_BAND * 2 * GLYPH_EM).toFixed(3)}em`;
    svg.style.verticalAlign = `${(0.33 - GLYPH_BAND * GLYPH_EM).toFixed(3)}em`;
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', glyph.path);
    svg.append(path);
    return svg;
  };

  const write = (into: Element, said: string): void => {
    for (const piece of said.split(ACCIDENTAL)) {
      if (piece === '') continue;
      into.append(piece in ACCIDENTALS ? accidental(piece) : document.createTextNode(piece));
    }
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
    drawing,
    write,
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
