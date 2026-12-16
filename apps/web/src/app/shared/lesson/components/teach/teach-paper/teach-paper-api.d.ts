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
  /** Keys typed in a tool go to `onKey`; the keyboard's focus ring shows once Tab moves into it, and goes at a press. */
  readonly keyboard: (root: HTMLElement, onKey: (event: KeyboardEvent) => void) => void;
  /** An element with a class and, given, its text. */
  readonly element: <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className?: string,
    text?: string,
  ) => HTMLElementTagNameMap[K];
  /** Puts a drawing (an SVG's inner markup, from the code itself) into an element, in place of what it held. */
  readonly drawing: (into: Element, markup: string, viewBox: string) => void;
  /** Writes words into an element after what it holds, each ♯ ♭ ♮ 𝄪 𝄫 drawn as the score library draws it. */
  readonly write: (into: Element, words: string) => void;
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
