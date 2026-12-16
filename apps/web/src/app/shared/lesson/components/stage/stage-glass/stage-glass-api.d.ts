// What the stage glass gives the stage controls that need it, as the
// global its script sets (stage-glass.ts).

/** The icons the look draws. */
type StageIconName = 'close' | 'prev' | 'next' | 'replay' | 'list' | 'down';

/** A round icon button component: its interface, icon, words for screen readers, and whether it starts shown. */
interface StageButtonOptions {
  readonly face: string;
  readonly icon: StageIconName;
  readonly label: string;
  readonly shown?: boolean;
}

/** A layer over the whole screen: a shade and a panel in the middle. */
interface StageLayer {
  readonly root: HTMLElement;
  readonly shade: HTMLElement;
  readonly panel: HTMLElement;
  /** Whether it is open. */
  readonly open: boolean;
  /** Opens it with the shade fading in and the panel rising a little, or closes it the same way back; at once when not animated or under reduced motion. */
  show(on: boolean, animated: boolean): void;
  /** Takes it away at once. */
  hide(): void;
}

/** A row or a list that slides inside its frame along one axis when it is longer than the frame. */
interface StageSlide {
  /** How far it has moved: 0 or less. */
  readonly offset: number;
  /** Whether a press is under way, and whether it turned into a drag that swallows its click. */
  readonly pressing: boolean;
  readonly dragged: boolean;
  /** How far it may move: 0 when it fits, else the frame's length less the row's. */
  room(): number;
  /** Moves it to an offset held between its ends, fading each end with more beyond it. */
  moveTo(offset: number, animated: boolean): void;
  /** Where an element inside the row starts along the axis, from the row's start. */
  startOf(element: HTMLElement): number;
}

/** The look and the parts the stage controls are built from. */
interface StageGlassLook {
  /** Makes a host one of the stage controls: the look's aliases and font, and the press sound. */
  ui(host: HTMLElement): void;
  /** An element with a class and, given, its text. */
  element<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className?: string,
    text?: string,
  ): HTMLElementTagNameMap[K];
  /** A text or a number an input gives, as words; anything else as none. */
  text(value: unknown): string;
  /** Puts an icon into an element in place of what it held. */
  icon(into: Element, name: StageIconName): void;
  /** Puts a drawing (an SVG's inner markup, from the code itself) into an element. */
  drawing(into: Element, markup: string, viewBox?: string): void;
  /** A label as words; one that reads like a tag, such as (a), set in the serif italic. */
  label(text: string): Node;
  /** Whether the system asks for reduced motion. */
  still(): boolean;
  /** Shows or hides an element so the eye sees it come and go. */
  show(element: HTMLElement, on: boolean, animated: boolean): void;
  /** Listens to the page, in the capture phase, until the host leaves it. */
  listen<K extends keyof WindowEventMap>(
    host: HTMLElement,
    target: Document | Window,
    type: K,
    handler: (event: WindowEventMap[K]) => void,
  ): void;
  /** Makes a layer over the whole screen inside an element; a touch on the shade or Esc calls dismiss. */
  layer(inside: HTMLElement, label: string, dismiss: () => void): StageLayer;
  /** Makes a frame's row slide along an axis with a finger, a mouse drag and, for a list, the wheel. */
  slide(frame: HTMLElement, row: HTMLElement, axis: 'x' | 'y', wheel: boolean): StageSlide;
  /** Registers a round icon button component under a name. */
  button(name: string, options: StageButtonOptions): void;
}

/** The stage glass, once its script has run. */
declare var StageGlass: StageGlassLook;
