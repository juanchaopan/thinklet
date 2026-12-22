// The contract between the lesson engine and the lesson components. The
// components are plain scripts the registry puts on the page (each source
// file compiled by tsconfig.components.json to one .js file), so they reach
// what they stand on through globals rather than imports, and these
// declarations are global: the app, its tests and the components all
// type-check against them.
//
// What a component's script touches when it loads and runs is the runtime:
// the global `LessonComponents` it registers with, the class it draws on
// and a few helpers. The runtime is itself a classic script, the `runtime`
// component (components/base/runtime), the one place that sets the global;
// the engine's registry stands on it and adds the loading and the checks.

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

/**
 * The ground a drawn component's class stands on: events, and a state, a
 * stop and a fit that do nothing until the component says otherwise.
 */
interface LessonComponentBase {
  /** Listens to the component's interface events. */
  on(listener: (event: LessonComponentEvent) => void): void;
  /** Sends an event to every listener. */
  emit(event: LessonComponentEvent): void;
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

/** A component drawn on the stage. */
interface LessonComponentInstance extends Omit<LessonComponentBase, 'emit'> {
  /** Runs an interface command, such as `point.spotlight`; one that takes time returns a promise. */
  call(name: string, value?: unknown, context?: unknown, extra?: unknown): unknown;
}

/** A single step call targeting a component, with resolved argument value and source path. */
interface LessonStepCall {
  readonly call: string;
  readonly value: unknown;
  readonly ref: string | null;
}

/** Generic plan of calls targeting a component (or any control) within one expanded scene. */
interface LessonScenePlan {
  readonly index: number;
  readonly calls: readonly LessonStepCall[];
}

/** Generic playback context supplied to a component's tiered preparation hooks. */
interface LessonPrepareContext {
  readonly mode: 'lecture' | 'practice';
  readonly role: 'child' | 'parent';
  readonly startScene: number;
  readonly scenes: readonly LessonScenePlan[];
  readonly signal: AbortSignal;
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
  /** Legacy opening hook: downloads what it needs whatever it is given (e.g. every face of a font). */
  readonly preload?: (progress: LessonProgress) => Promise<void>;
  /** Legacy opening hook: downloads what one input names, kept for when it is created with it. */
  readonly prepare?: (input: unknown, progress: LessonProgress) => Promise<void>;
  /** Blocking opening hook: prepares only what the starting scene needs. */
  readonly prepareInitial?: (
    input: unknown,
    progress: LessonProgress,
    context: LessonPrepareContext,
  ) => Promise<void>;
  /** Non-blocking background hook started after the stage opens, following `context.scenes` order. */
  readonly prepareBackground?: (
    input: unknown,
    progress: LessonProgress,
    context: LessonPrepareContext,
  ) => Promise<void>;
  /** On-demand hook called before a scene runs so its required resources are ready. */
  readonly prepareScene?: (
    input: unknown,
    scene: LessonScenePlan,
    progress: LessonProgress,
    context: LessonPrepareContext,
  ) => Promise<void>;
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

/** What a component's script stands on: where it registers, the class it draws on, the shared helpers. */
interface LessonRuntime {
  /** The class a drawn component extends. */
  readonly Base: new () => LessonComponentBase;
  readonly util: LessonComponentUtilities;
  /** Registers a component under its name; its script calls this when it runs. */
  register(name: string, definition: LessonComponentDefinition): void;
  /** A registered component, or null. */
  get(name: string): LessonComponentDefinition | null;
  /** The names of the registered components. */
  names(): string[];
}

/** The component registry the engine loads components through: the runtime, with loading. */
interface LessonComponentRegistry extends LessonRuntime {
  /** The components a loaded component needs. */
  needsOf(name: string): readonly string[];
  /**
   * Expands `names` with every transitive dependency named in `needs`, in
   * dependency order (each component after what it needs), each name once.
   */
  expandNames(names: readonly string[]): string[];
  /** The category a loaded component stands in, or null. */
  categoryOf(name: string): string | null;
  /**
   * Starts fetching the build-generated `manifests.json` index under `base`
   * (the site's published components folder by default) so a subsequent `load`
   * reuses the same request.
   */
  warmIndex(base?: string): Promise<void>;
  /**
   * Loads components and every component they need, each after what it
   * needs and each file once, from the published components folder `base`
   * (the site's own by default); resolves with them in loading order.
   */
  load(names: readonly string[], base?: string): Promise<string[]>;
  /** Runs the preload of loaded components and of all they need, adding up their progress. */
  preload(names: readonly string[], progress?: LessonProgress): Promise<void>;
}

/**
 * Pre-unlocked audio resources created synchronously inside an entry click
 * gesture before `sound` and `narration` load, then claimed and reused by
 * those components on cold start.
 */
interface LessonPlaybackBoot {
  /** Shared audio context created and resumed inside the gesture, or null once claimed. */
  context: AudioContext | null;
  /** Looping silent `<audio>` element started inside the gesture, or null once claimed. */
  media: HTMLAudioElement | null;
  /** Pre-warmed spare `<audio>` elements for `narration` to adopt on cold start. */
  spares: HTMLAudioElement[];
}

/** The page's runtime, set by the runtime component's script before any other component runs. */
declare var LessonComponents: LessonRuntime;

/** Makes a runtime of its own, apart from the page's: a registry kept apart, as a test bench keeps one. */
declare var LessonRuntime: new () => LessonRuntime;

/** Pre-unlocked audio handoff slot populated on entry click before `sound` and `narration` load. */
declare var LessonPlaybackBoot: LessonPlaybackBoot | undefined;
