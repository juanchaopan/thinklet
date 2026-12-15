// The contract between the lesson engine and the lesson components. The
// components are plain scripts the registry puts on the page (each source
// file compiled by tsconfig.components.json to one .js file), so they reach
// the registry through the global `LessonComponents` rather than an import,
// and these declarations are global: the app, its tests and the components
// all type-check against them.

/** How far a download is: a fraction from 0 to 1, or null when unknown, and what it is. */
type LessonProgress = (fraction: number | null, text: string) => void;

/** A width and a height in a component's own pixels. */
interface LessonSize {
  width: number;
  height: number;
}

/** An event a component sends: the interface event's name and what it carries. */
interface LessonComponentEvent {
  readonly name: string;
  readonly [detail: string]: unknown;
}

/** What the stage offers a component it creates. */
type LessonComponentEnvironment = Readonly<Record<string, unknown>>;

/** A component drawn on the stage. */
interface LessonComponentInstance {
  /** Runs an interface command, such as `point.spotlight`; one that takes time returns a promise. */
  call(name: string, value?: unknown, context?: unknown, extra?: unknown): unknown;
  /** Listens to the component's interface events. */
  on(listener: (event: LessonComponentEvent) => void): void;
  /** What it shows now. */
  getState(): unknown;
  /** Sets it straight to a state getState gave. */
  setState(state: unknown): void;
  /** Stops its sounds and anything moving. */
  stop(): void;
  /**
   * Tells it the most room it may take, in its own pixels, or null when
   * its room is the size it is given; it lays itself out to stay inside.
   */
  fit(view: LessonSize | null): LessonSize | null;
}

/** The ground a drawn component's class stands on: events and a state that does nothing. */
interface LessonComponentBase extends Omit<LessonComponentInstance, 'call'> {
  /** Sends an event to every listener. */
  emit(event: LessonComponentEvent): void;
}

/** What a component registers under its name. */
interface LessonComponentDefinition {
  /** The interfaces it implements; its manifest's `implements` names the same. */
  readonly interfaces?: readonly string[];
  /** Whether it follows its width by itself rather than being drawn again when the width changes. */
  readonly fluid?: boolean;
  /** Draws it into a host; only components drawn on the stage have it. */
  readonly create?: (
    host: HTMLElement,
    input: unknown,
    environment: LessonComponentEnvironment,
  ) => LessonComponentInstance;
  /** Downloads what it needs whatever it is given (samples, every face of a font). */
  readonly preload?: (progress: LessonProgress) => Promise<void>;
  /** Downloads what one input names (an item's recordings), kept for when it is created with it. */
  readonly prepare?: (input: unknown, progress: LessonProgress) => Promise<void>;
}

/** Small helpers the components share. */
interface LessonComponentUtilities {
  /** Resolves after a number of milliseconds. */
  sleep(milliseconds: number): Promise<void>;
  /** A deep copy of a plain value. */
  clone<T>(value: T): T;
  /** A value as a list: nothing as an empty one, one value as a list of it. */
  list<T>(value: T | readonly T[] | null | undefined): T[];
  /**
   * Loads every face of a font family the page's stylesheets declare,
   * telling progress as each one is done; a face that does not load leaves
   * its text in the fallback face and holds nothing up.
   */
  loadFontFamily(family: string, progress: LessonProgress): Promise<void>;
}

/** The component registry the engine loads components through. */
interface LessonComponentRegistry {
  /** The class a drawn component extends. */
  readonly Base: new () => LessonComponentBase;
  readonly util: LessonComponentUtilities;
  /** Registers a component under its name; its script calls this when it runs. */
  register(name: string, definition: LessonComponentDefinition): void;
  /** A registered component, or null. */
  get(name: string): LessonComponentDefinition | null;
  /** The names of the registered components. */
  names(): string[];
  /** The components a loaded component needs. */
  needsOf(name: string): readonly string[];
  /** The category a loaded component stands in, or null. */
  categoryOf(name: string): string | null;
  /**
   * Loads components and every component they need, each after what it
   * needs and each file once, from the published components folder `base`
   * (the site's own by default); resolves with them in loading order.
   */
  load(names: readonly string[], base?: string): Promise<string[]>;
  /** Runs the preload of loaded components and of all they need, adding up their progress. */
  preload(names: readonly string[], progress?: LessonProgress): Promise<void>;
}

/** The page's component registry, set by the engine before any component loads. */
declare var LessonComponents: LessonComponentRegistry;
