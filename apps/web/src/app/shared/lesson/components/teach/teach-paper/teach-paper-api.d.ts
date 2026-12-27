// What the teach paper gives the teach tools that need it, as the global
// its script sets (teach-paper.ts). Its parts are plain functions, so a
// tool may take them off the global and call them on their own.

/** A place on the screen, in CSS pixels. */
interface TeachRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** How the workflow judged an answer: right or wrong. */
type TeachSeal = 'right' | 'wrong';

/** One command a tool takes: its value, whether to make it at once, and the extra a command may carry (answer.check's right). */
type TeachCommand = (value: unknown, hurry: boolean, right: unknown) => unknown;

/** A tool's call: the command named, with its value, its context ({hurry}) and its extra. */
type TeachCall = (name: string, value?: unknown, context?: unknown, right?: unknown) => unknown;

/** A tune the score library parsed or drew. */
type TeachTune = ReturnType<typeof ABCJS.parseOnly>[number];

/** The accidental each letter carries, by the score library's names ('sharp', 'flat', 'natural', 'dblsharp', 'dblflat'). */
type TeachSigns = Partial<Record<string, string>>;

/** A pitch as the score library gives it: steps from middle C, and an accidental written on it. */
interface TeachPitch {
  readonly pitch: number;
  readonly accidental?: string;
}

/** A resolved pitch: steps from middle C, its MIDI number, and its printed name with octave. */
interface TeachResolvedPitch {
  readonly step: number;
  readonly midi: number;
  readonly name: string;
}

/** A grace note before a note: its pitch, and whether it is crushed in (an acciaccatura) rather than leaned on. */
interface TeachGrace {
  readonly midi: number;
  readonly crushed: boolean;
}

/** What a note needs to expand its ornament or grace note into sounded steps. */
interface TeachPlayable {
  readonly midis: readonly number[];
  readonly up: number;
  readonly down: number;
  readonly ornament: string | null;
  readonly graces: readonly TeachGrace[];
}

/** One sounded step of an expanded note: the MIDI pitches struck, onset offset in seconds, and duration in seconds. */
interface TeachSoundStep {
  readonly midis: readonly number[];
  readonly at: number;
  readonly length: number;
}

/**
 * How ornaments and grace notes are timed when expanding a note:
 * - `semiquaver`: ornaments play in regular semiquavers of `beat`, with crushed graces preceding `at`.
 * - `fit`: ornaments and graces follow a standard outline, compressed to stay within `length` when given.
 */
type TeachPlayTiming =
  | {
      readonly mode: 'semiquaver';
      readonly at: number;
      readonly length: number;
      readonly beat: number;
    }
  | {
      readonly mode: 'fit';
      readonly at: number;
      readonly length: number | null;
    };

/**
 * A note of a stave: its onset and length in whole notes, what the score
 * library drew of it, its pitches (the key signature and the bar's
 * accidentals applied), the steps above and below its first pitch in the
 * key, its grace notes, and its ornament (a trill, a turn, a mordent) by
 * the library's name, or none.
 */
interface TeachNote extends TeachPlayable {
  readonly at: number;
  readonly length: number;
  readonly shapes: readonly Element[];
}

/**
 * A short stave drawn into a holder: its drawing, how far right anything
 * but the bare stave lines reaches, its top and height in the drawing's
 * units (for the viewBox the tool sets), and its notes in order (none for
 * a stave of signs).
 */
interface TeachStaff {
  readonly svg: SVGSVGElement;
  readonly right: number;
  readonly top: number;
  readonly height: number;
  readonly notes: readonly TeachNote[];
}

/** The look and the parts the teach tools are built from. */
interface TeachPaperLook {
  /** Makes a host one of the teach tools: the look's aliases, and the press sound. */
  readonly ui: (host: HTMLElement) => void;
  /** Makes a holder the stage gives one of the teach tools and puts the tool's own root in it. */
  readonly mount: (holder: HTMLElement, root: HTMLElement) => void;
  /** A tool's call from its commands by name; a name it does not know fails, naming the tool. */
  readonly commands: (
    tool: string,
    commands: Readonly<Record<string, TeachCommand | undefined>>,
  ) => TeachCall;
  /** The view a tool is given to fit, or none when it has no room to measure. */
  readonly view: (view: LessonSize | null) => LessonSize | null;
  /** Scales a component's CSS factor property down to `min` so its height fits `view`, resetting to 1 first. */
  readonly fitScale: (
    root: HTMLElement,
    prop: string,
    view: LessonSize | null,
    min: number,
  ) => void;
  /** Runs `clean` once `root` is detached from the DOM (immediately or on the next microtask). */
  readonly onDetach: (root: Element, clean: () => void) => void;
  /** Keys typed in a tool go to `onKey`; the keyboard's focus ring shows once Tab moves into it, and goes at a press. */
  readonly keyboard: (root: HTMLElement, onKey: (event: KeyboardEvent) => void) => void;
  /** An element with a class and, given, its text. */
  readonly element: <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className?: string,
    text?: string,
  ) => HTMLElementTagNameMap[K];
  /** An SVG shape with its attributes. */
  readonly shape: <K extends keyof SVGElementTagNameMap>(
    tag: K,
    attributes?: Readonly<Record<string, string | number>>,
  ) => SVGElementTagNameMap[K];
  /** Puts a drawing (an SVG's inner markup, from the code itself) into an element, in place of what it held. */
  readonly drawing: (into: Element, markup: string, viewBox: string) => void;
  /** Writes words into an element after what it holds, rendering inline `$...$` via KaTeX when loaded and ♯ ♭ ♮ 𝄪 𝄫 via abcjs when loaded. */
  readonly write: (into: Element, words: string) => void;
  /** Renders a LaTeX expression to an inline DOM node via KaTeX, falling back to plain text when KaTeX is absent. */
  readonly mathNode: (tex: string) => Node;
  /** Writes a formula or text value (`string` or `{ tex } | { text }`) into an element via KaTeX or `write`. */
  readonly writeMath: (into: Element, content: unknown) => void;
  /**
   * Draws a whole ABC tune off the screen, a stave `width` units wide, and
   * gives what `read` takes from the drawing before it goes: `read` is
   * given the box drawn into and the height of the stave's top line in the
   * drawing's units.
   */
  readonly offScreen: <T>(
    abc: string,
    width: number,
    read: (box: HTMLElement, line: number) => T,
  ) => T;
  /**
   * Draws ABC (header lines and music, with a default note length) on a
   * short stave into a holder, measured off the screen first; with signs,
   * only its accidentals, no note heads and nothing to sound. None when the
   * library draws nothing.
   */
  readonly staff: (holder: HTMLElement, abc: string, signs?: boolean) => TeachStaff | null;
  /** The accidentals a key signature object gives each letter, omitting cancellation naturals. */
  readonly signsOf: (signature: unknown) => TeachSigns;
  /** The accidentals a tune's key signature gives each letter; none for a tune without one. */
  readonly keyOf: (tune: TeachTune) => TeachSigns;
  /**
   * Resolves a score-library pitch in a key into its step, MIDI number, and
   * printed name; when `bar` is given, any written accidental persists for
   * subsequent notes on that same diatonic step within the bar.
   */
  readonly pitchOf: (
    pitch: TeachPitch,
    key: Readonly<TeachSigns>,
    bar?: TeachSigns,
  ) => TeachResolvedPitch;
  /**
   * A pitch as a MIDI number: its own accidental, else the one written
   * earlier in the bar on that line or space, else the key signature's; an
   * accidental it carries is kept in `bar` for the notes after it.
   */
  readonly midiOf: (pitch: TeachPitch, bar: TeachSigns, key: Readonly<TeachSigns>) => number;
  /** Parses a written note name such as B♭3, Bb3, or F#2 into its MIDI number, or null when invalid. */
  readonly midiOfName: (name: string) => number | null;
  /** Reads a voice item's grace notes in `key` without mutating any bar accidentals. */
  readonly gracesOf: (item: unknown, key: Readonly<TeachSigns>) => TeachGrace[];
  /** Reads a voice item's recognised ornament decoration name, or null when absent. */
  readonly ornamentOf: (item: unknown) => string | null;
  /** Expands a note with its ornament or grace notes into timed sounded steps under the chosen timing mode. */
  readonly playSteps: (note: TeachPlayable, timing: TeachPlayTiming) => TeachSoundStep[];
  /** Lays a cover with a dashed question box over what an element shows, or lifts it off, what was under it inking in when animated. */
  readonly cover: (on: HTMLElement, hidden: boolean, animated: boolean) => void;
  /** Whether the system asks for reduced motion. */
  readonly still: () => boolean;
  /** Draws a state at once: nothing glides or draws itself until two frames later, and what came in drawing itself stays as it is. */
  readonly hold: (host: HTMLElement) => void;
  /** The seal on an element's corner: a tick in the accent, a cross in the wrong colour, or none; it pops in when animated. */
  readonly seal: (on: HTMLElement, seal: TeachSeal | null, animated: boolean) => void;
  /** A letter or word on an element's corner, or none; it pops in when animated. */
  readonly badge: (on: HTMLElement, text: string | null, animated: boolean) => void;
  /** Sinks an element for a moment, as a press does. */
  readonly sink: (target: Element, milliseconds: number) => void;
  /** A ring that spreads from a point on the screen, drawn in a layer laid over a tool. */
  readonly ripple: (layer: HTMLElement, x: number, y: number) => void;
  /** The element nearest a point on the screen, if it is within reach of it; elements not shown are passed over. */
  readonly nearest: <T extends Element>(
    elements: readonly T[],
    x: number,
    y: number,
    reach: number,
  ) => T | null;
  /** Where an element stands on the screen, or null when it is not shown. */
  readonly rect: (target: Element | null | undefined) => TeachRect | null;
  /** A text or a number an input gives, as words; anything else as none. */
  readonly text: (value: unknown) => string;
  /** A plain object an input or a state gives, or an empty one. */
  readonly record: (value: unknown) => Readonly<Record<string, unknown>>;
  /** Words an input gives by key ({key: words}), each as text. */
  readonly words: (value: unknown) => Record<string, string>;
}

/** The teach paper, once its script has run. */
declare var TeachPaper: TeachPaperLook;
