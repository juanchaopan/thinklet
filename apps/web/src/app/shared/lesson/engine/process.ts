import type {
  AwaitStep,
  DoStep,
  EnterStep,
  ExitStep,
  ItemFile,
  Motion,
  MotionTarget,
  Step,
  WorkflowFile,
} from '@thinklet/contracts';
import {
  expandSequence,
  holds,
  isRecord,
  isReference,
  itemScope,
  own,
  resolve,
  resolveInputs,
  valueOf,
  type Binding,
  type BookUnitContext,
  type ExpandedScene,
  type ItemKind,
  type Scope,
} from '@thinklet/engine';
import { StageLayout, type Placement, type StageLayoutOptions } from './layout';
import {
  componentOf,
  contextOf,
  itemComponents,
  lessonProblems,
  type LessonRole,
  type ProcessOptions,
} from './lesson-check';
import { runSharing, SceneWaitOverlay, type PreparationTask } from './loading';
import { MOVE_MS, stillMotion, type Rect } from './motion';
import { lessonComponents } from './registry';
import { applyTheme } from './theme';

// The course of an item: what a lecture and a practice share. The item is
// checked before anything starts (lesson-check.ts); the workflow's
// sequence is expanded into scenes by the rules of packages/engine; each
// placeholder gets the component the item or the workflow names, with the
// inputs it takes from the parameters; each scene is laid out
// (StageLayout) and its steps run: `do`, `together`, `await`, `exit` and
// `enter`. What each control shows as a scene begins is kept, so the
// stage can be set straight back to it.
//
// The page talks to it in data and events only: it gives the item, its
// workflow and theme as the backend sent them, the book's units with the
// page's progress, and who is in front of the stage; it hears what the
// child did (ProcessEvent). Nothing here knows a workflow, a scene, a
// parameter or a component: components are reached through the registry's
// contract (create, prepare, call, on, getState, setState, stop, fit) and
// the interfaces the course itself speaks through. A lecture (lecture.ts)
// and a practice (practice.ts) each go through the scenes their own way.

export type { LessonRole, ProcessOptions } from './lesson-check';

/** What the course tells the page. */
export type ProcessEvent =
  /** The child closed the item. */
  | { type: 'leave' }
  /** The child picked another item of the book. */
  | { type: 'pick'; item: string }
  /** The child watched a lecture to its end: once for each opening. */
  | { type: 'watched' }
  /** The child handed in a part of a practice: its answers by point id, none for a point not answered. */
  | { type: 'submit'; part: string; answers: Record<string, unknown> }
  /** The child asked to send again what the network has not taken yet. */
  | { type: 'retry' }
  /** Something on stage went wrong. */
  | { type: 'problem'; text: string };

/** Hears what the course tells the page. */
export type ProcessListener = (event: ProcessEvent) => void;

/** A component drawn on a placeholder, with what it was drawn from. */
export interface Drawn {
  readonly instance: LessonComponentInstance;
  readonly component: string;
  readonly interfaces: readonly string[];
  readonly input: unknown;
}

/** Where the course stands: the scene on stage, and whether its steps run, are done, or its leave steps run. */
export interface Cursor {
  index: number;
  phase: 'run' | 'end' | 'leave';
}

/** What a run that was stopped is rejected with: another scene took the stage. */
export class Interrupted extends Error {
  constructor() {
    super('这一幕被打断了');
    this.name = 'Interrupted';
  }
}

/** One run through a scene's steps; it stops when the course moves on. In a hurry it skips speech and motion. */
export class Run {
  private stopped = false;
  private stop: (error: Error) => void = () => undefined;
  private readonly halted: Promise<never>;
  private readonly controller = new AbortController();

  constructor(readonly hurry: boolean) {
    this.halted = new Promise<never>((_, reject) => {
      this.stop = reject;
    });
    this.halted.catch(() => undefined);
  }

  /** Whether the run was stopped. */
  get aborted(): boolean {
    return this.stopped;
  }

  /** Signal that aborts as soon as this run is interrupted. */
  get signal(): AbortSignal {
    return this.controller.signal;
  }

  abort(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.controller.abort();
    this.stop(new Interrupted());
  }

  /** Waits for what a step started, unless the run is stopped first. */
  guard(value: unknown): Promise<unknown> {
    if (this.stopped) return Promise.reject(new Interrupted());
    return Promise.race([Promise.resolve(value), this.halted]);
  }
}

/** The prefix of the commands that speak through the narrator. */
const NARRATE = 'narrate.';
/** How long a control that exits takes, before the next step. */
const EXIT_MS = 400;

export function sleep(milliseconds: number): Promise<void> {
  return new Promise((done) => setTimeout(done, milliseconds));
}

/** A value as a list: nothing as none, one value as a list of it. */
export function listOf(value: unknown): unknown[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

/** A value as text the way answer points are compared: plain values as they read, anything else as JSON. */
export function textOf(value: unknown): string {
  if (value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

function fieldsOf(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

/** The value a `do` step hands its command, with its path; null when it names a value that is not there. */
function givenOf(step: DoStep['do'], scope: Scope): Binding | null {
  if (!Object.hasOwn(step, 'with')) return { value: undefined, path: null };
  if (!isReference(step.with)) return { value: step.with, path: null };
  const bound = resolve(step.with, scope);
  return bound.value === undefined ? null : bound;
}

function isRect(value: unknown): value is Rect {
  return (
    isRecord(value) &&
    ['left', 'top', 'width', 'height'].every((key) => typeof value[key] === 'number')
  );
}

/** Whether a component participates in the tiered preparation contract rather than legacy preload/prepare. */
function isTiered(definition: LessonComponentDefinition): boolean {
  return (
    definition.prepareInitial !== undefined ||
    definition.prepareBackground !== undefined ||
    definition.prepareScene !== undefined
  );
}

/** A component participating in tiered preparation, with its resolved input and matching placeholders. */
interface TieredParticipant {
  readonly component: string;
  readonly definition: LessonComponentDefinition;
  readonly input: unknown;
  /** Placeholders bound to this entry, or null for transitive `needs` components (sees all controls). */
  readonly controls: readonly string[] | null;
}

/** The course of an item on a stage; a lecture and a practice each go through the scenes their own way. */
export abstract class LessonProcess {
  /** What keeps the item off the stage; it starts only when there is nothing. */
  readonly problems: readonly string[];
  readonly role: LessonRole;
  /** The labels of the segments in order: a practice's parts, a lecture's sections. */
  readonly parts: readonly string[];
  protected readonly workflow: WorkflowFile;
  protected readonly item: ItemFile;
  protected readonly registry: LessonComponentRegistry;
  protected readonly scenes: readonly ExpandedScene[];
  protected readonly drawn = new Map<string, Drawn>();
  /** Controls an `exit` step took off the stage in this scene. */
  protected readonly left = new Set<string>();
  /** What each control showed as a scene began, by the scene's place. */
  protected readonly snaps = new Map<number, Record<string, unknown>>();
  protected cursor: Cursor | null = null;
  protected destroyed = false;
  private run: Run | null = null;
  private layout: StageLayout | null = null;
  private sceneWait: SceneWaitOverlay | null = null;
  private backgroundAbort: AbortController | null = null;
  private book: readonly BookUnitContext[];
  private readonly keys = new Map<string, string>();
  private readonly origins = new Map<string, number>();
  private readonly listeners = new Set<ProcessListener>();

  protected constructor(
    private readonly options: ProcessOptions,
    readonly kind: ItemKind,
  ) {
    this.role = options.role === 'parent' ? 'parent' : 'child';
    this.workflow = options.workflow;
    this.item = options.item;
    this.registry = options.registry ?? lessonComponents;
    this.book = options.book ?? [];
    this.problems = lessonProblems(options, kind);
    const expansion = expandSequence(this.workflow, this.scope());
    this.scenes = expansion.scenes;
    this.parts = expansion.segments.map((segment) => segment.label);
  }

  /** Listens to what the course tells the page; returns how to stop listening. */
  on(listener: ProcessListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Runs the blocking opening preparation for this item: `prepareInitial` for
   * tiered components (both controls and transitive `needs` components) and
   * legacy `preload` / `prepare` for components that do not implement tiered hooks.
   */
  async prepareInitial(
    progress: LessonProgress = () => undefined,
    signal?: AbortSignal,
  ): Promise<void> {
    if (this.problems.length > 0) return;
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const effectiveSignal = signal ?? new AbortController().signal;
    const startScene = this.startSceneIndex();
    const tasks: PreparationTask[] = [];
    for (const participant of this.tieredParticipants(
      startScene,
      (definition) => definition.prepareInitial !== undefined,
    )) {
      const hook = participant.definition.prepareInitial;
      if (!hook) continue;
      const context = this.prepareContext(startScene, participant.controls, effectiveSignal);
      tasks.push((report) => hook(participant.input, report, context));
    }
    tasks.push(...this.legacyInitialTasks());
    if (tasks.length === 0) {
      progress(1, '');
      return;
    }
    await runSharing(tasks, progress);
  }

  /** Backward-compatible alias for `prepareInitial`. */
  prepare(progress: LessonProgress = () => undefined, signal?: AbortSignal): Promise<void> {
    return this.prepareInitial(progress, signal);
  }

  /**
   * Starts non-blocking background preparation for all participating components
   * (controls and transitive `needs`) that implement `prepareBackground`.
   * Background rejections are swallowed so active playback is never interrupted.
   */
  startBackground(): void {
    if (this.destroyed || this.problems.length > 0 || this.backgroundAbort !== null) return;
    const controller = new AbortController();
    this.backgroundAbort = controller;
    const startScene = this.startSceneIndex();
    for (const participant of this.tieredParticipants(
      startScene,
      (definition) => definition.prepareBackground !== undefined,
    )) {
      const hook = participant.definition.prepareBackground;
      if (!hook) continue;
      const context = this.prepareContext(startScene, participant.controls, controller.signal);
      try {
        void Promise.resolve(hook(participant.input, () => undefined, context)).catch(
          () => undefined,
        );
      } catch {
        // Background prefetch errors must never interrupt the active stage.
      }
    }
  }

  /** Aborts any in-flight background preparation for this process. */
  cancelBackground(): void {
    this.backgroundAbort?.abort();
    this.backgroundAbort = null;
  }

  /** Lays the stage out in the item's theme, begins the course, and kicks off background preparation. */
  start(stage: HTMLElement): void {
    if (this.problems.length > 0) throw new Error(`这道题打不开：${this.problems.join('；')}`);
    if (this.layout) return;
    applyTheme(stage, this.options.theme);
    this.layout = new StageLayout(stage, this.layoutOptions());
    for (const name of Object.keys(this.workflow.controls)) this.layout.addSlot(name);
    this.sceneWait = new SceneWaitOverlay(this.kind, this.layout.frame);
    this.begin();
    this.startBackground();
  }

  /** The book again with the page's progress now: each control that shows it is drawn again, showing what it showed. */
  setBook(book: readonly BookUnitContext[]): void {
    this.book = book;
    if (this.problems.length > 0) return;
    const binding = own(this.scope(), 'book');
    if (binding === undefined) return;
    for (const scene of this.scenes) scene.scope = { ...scene.scope, book: binding };
    this.redrawChanged();
  }

  /** Stops everything, aborts background and scene-wait work, and takes the stage away. */
  destroy(): void {
    this.destroyed = true;
    this.cancelBackground();
    this.run?.abort();
    this.sceneWait?.destroy();
    this.sceneWait = null;
    for (const drawn of this.drawn.values()) drawn.instance.stop();
    this.drawn.clear();
    this.layout?.destroy();
    this.layout?.frame.remove();
    this.listeners.clear();
  }

  /** Index of the scene this course opens on; subclasses override when starting mid-sequence. */
  protected startSceneIndex(): number {
    return 0;
  }

  /**
   * Waits for every active control (and its transitive `needs`) in `index` that
   * implements `prepareScene`. Fast-paths immediately when none implement it;
   * shows the mid-scene wait pill if waiting exceeds COVER_AFTER_MS and retries
   * on click if loading fails. Throws `Interrupted` if `run` aborts.
   */
  protected async ensureScene(index: number, run: Run): Promise<void> {
    if (run.aborted || this.destroyed) throw new Interrupted();
    const scene = this.sceneAt(index);
    if (scene === undefined) return;
    const participants = this.sceneParticipants(scene);
    if (participants.length === 0) return;
    const work = async (signal: AbortSignal): Promise<void> => {
      const tasks: PreparationTask[] = [];
      for (const participant of participants) {
        const hook = participant.definition.prepareScene;
        if (!hook) continue;
        const context = this.prepareContext(scene.index, participant.controls, signal);
        const plan = context.scenes.at(0);
        if (plan === undefined) continue;
        tasks.push((report) => hook(participant.input, plan, report, context));
      }
      await runSharing(tasks, () => undefined);
    };
    if (this.sceneWait) {
      const ready = await this.sceneWait.waitFor(work, run.signal);
      if (!ready) throw new Interrupted();
      await run.guard(undefined);
      return;
    }
    await run.guard(work(run.signal));
  }

  /** Begins the course once the stage is laid out. */
  protected abstract begin(): void;
  /** Sets the navigation controls by where the child is. */
  protected abstract updateNav(): void;
  protected abstract back(): void;
  protected abstract forward(): void;
  /** Goes to a segment the child picked. */
  protected abstract jumpTo(segment: number): void;
  /** The child's turn in an `await` step. */
  protected abstract answerTurn(
    turn: AwaitStep['await'],
    scene: ExpandedScene,
    run: Run,
  ): Promise<unknown>;
  /** An event the shared navigation does not handle. */
  protected abstract other(name: string, event: LessonComponentEvent): void;
  /** Whether a control belongs to the course rather than to a scene: its state is not kept per scene and it is not stopped. */
  protected abstract keeps(drawn: Drawn): boolean;

  protected emit(event: ProcessEvent): void {
    if (this.destroyed) return;
    for (const listener of this.listeners) listener(event);
  }

  /** The scene at a place of the sequence, if there is one. */
  protected sceneAt(index: number): ExpandedScene | undefined {
    return index >= 0 ? this.scenes.at(index) : undefined;
  }

  protected stageLayout(): StageLayout {
    if (!this.layout) throw new Error('舞台还没有排好');
    return this.layout;
  }

  /** A new run, the one before it stopped. */
  protected newRun(hurry: boolean): Run {
    this.run?.abort();
    this.run = new Run(hurry);
    return this.run;
  }

  /** Tells the page what went wrong, unless the run was only stopped. */
  protected failed(error: unknown): void {
    if (error instanceof Interrupted || this.destroyed) return;
    this.emit({ type: 'problem', text: error instanceof Error ? error.message : String(error) });
  }

  /** A placeholder named by a value: itself, or what a reference names; null when it names none. */
  protected nameOf(value: unknown, scope: Scope): string | null {
    const named = valueOf(value, scope);
    return typeof named === 'string' && named !== '' ? named : null;
  }

  /** The first control on stage that implements an interface. */
  protected control(face: string): Drawn | null {
    for (const drawn of this.drawn.values()) if (drawn.interfaces.includes(face)) return drawn;
    return null;
  }

  /** Runs a narrator command, settled at once when there is no narrator. */
  protected narrate(command: string, value?: unknown): Promise<unknown> {
    const narrator = this.control('narrate');
    return Promise.resolve(narrator?.instance.call(`${NARRATE}${command}`, value));
  }

  /** The first scene of a segment, or -1. */
  protected firstOf(segment: number): number {
    return this.scenes.findIndex((scene) => scene.segment === segment);
  }

  /** The first scene to use a value, by its path. */
  protected originOf(path: string): number | undefined {
    return this.origins.get(path);
  }

  /** Draws a placeholder's component on a fresh host, or takes it away for none. */
  protected mount(name: string, component: string | null, input: unknown): void {
    const layout = this.stageLayout();
    this.drawn.get(name)?.instance.stop();
    this.drawn.delete(name);
    const host = layout.mountHost(name);
    const definition = component === null ? null : this.registry.get(component);
    if (component === null || !definition?.create) return;
    const instance = definition.create(host, structuredClone(input), this.environment(name));
    const drawn = { instance, component, interfaces: definition.interfaces ?? [], input };
    this.drawn.set(name, drawn);
    instance.on((event) => {
      this.heard(name, event);
    });
    layout.markDrawn(name);
    this.dressed(name, drawn);
  }

  /** A control just drawn: a title is marked as a preview for a parent. */
  protected dressed(_name: string, drawn: Drawn): void {
    if (this.role === 'parent' && drawn.interfaces.includes('title')) {
      drawn.instance.call('title.set', { preview: true });
    }
  }

  /** Has a placeholder drawn afresh the next time a scene comes. */
  protected forgetDrawing(name: string): void {
    this.keys.delete(name);
  }

  /** Puts a scene on stage: its components, its placement, the state its controls start in; the scene before it lets go as it says. */
  protected compose(scene: ExpandedScene, animated: boolean, previous: ExpandedScene | null): void {
    this.mountFor(scene);
    this.left.clear();
    const exit = previous ? this.motions(previous.scene.exit, previous.scope) : {};
    const enter = this.motions(scene.scene.enter, scene.scope);
    this.stageLayout().arrange(scene.scene.layout, this.placeOf(scene), {
      animate: animated,
      exit,
      enter,
    });
    this.setStates(scene);
  }

  /** What every control a scene owns shows now. */
  protected snapshot(): Record<string, unknown> {
    const states: Record<string, unknown> = {};
    for (const [name, drawn] of this.drawn) {
      if (!this.keeps(drawn)) states[name] = drawn.instance.getState();
    }
    return states;
  }

  /** Sets controls straight back to what a snapshot kept. */
  protected putBack(states: Readonly<Record<string, unknown>>): void {
    for (const [name, state] of Object.entries(states)) {
      this.drawn.get(name)?.instance.setState(state);
    }
  }

  /** Stops what a scene set going; the course's own controls stay as they are. */
  protected stopScene(): void {
    for (const drawn of this.drawn.values()) if (!this.keeps(drawn)) drawn.instance.stop();
  }

  /** Runs steps one after another; before each, waits while the child has paused the narrator. */
  protected async runSteps(
    steps: readonly Step[] | undefined,
    scene: ExpandedScene,
    run: Run,
  ): Promise<void> {
    for (const step of steps ?? []) {
      if (!holds(step.when, scene.scope)) continue;
      await run.guard(run.hurry ? undefined : this.narrate('wait'));
      await this.runStep(step, scene, run);
    }
  }

  private async runStep(step: Step, scene: ExpandedScene, run: Run): Promise<unknown> {
    if ('together' in step) {
      const now = step.together.filter((one) => holds(one.when, scene.scope));
      return Promise.all(now.map((one) => this.runStep(one, scene, run)));
    }
    if ('await' in step) return this.answerTurn(step.await, scene, run);
    if ('exit' in step) return this.exitStep(step, scene, run);
    if ('enter' in step) {
      this.enterStep(step, scene, run);
      return undefined;
    }
    return this.doStep(step.do, scene, run);
  }

  /** A control leaves the stage, at once in a hurry. */
  private exitStep(step: ExitStep, scene: ExpandedScene, run: Run): Promise<unknown> {
    const name = this.nameOf(step.exit, scene.scope);
    if (name === null || !this.drawn.has(name) || this.left.has(name)) return Promise.resolve();
    const motion: Motion =
      run.hurry || stillMotion()
        ? { kind: 'cut' }
        : this.motion(step.motion ?? { kind: 'fade' }, scene.scope);
    this.left.add(name);
    this.stageLayout().leave(name, motion);
    return run.guard(sleep(motion.kind === 'cut' ? 0 : EXIT_MS));
  }

  /** A control that left comes back on stage. */
  private enterStep(step: EnterStep, scene: ExpandedScene, run: Run): void {
    const name = this.nameOf(step.enter, scene.scope);
    if (name === null || !this.left.delete(name)) return;
    const motion = this.motion(step.motion ?? { kind: 'rise' }, scene.scope);
    this.stageLayout().arrange(scene.scene.layout, this.placeOf(scene), {
      animate: !run.hurry,
      enter: { [name]: motion },
    });
  }

  /**
   * One interface command. A call to a placeholder with nothing on stage,
   * or whose value names nothing, is not made. The value's path goes along
   * (ctx.ref), and the first scene to use it is remembered, so go.origin
   * goes back to where it came up. Where the step says it is reached from,
   * that place on screen goes along too (ctx.from), except in a hurry.
   */
  private doStep(step: DoStep['do'], scene: ExpandedScene, run: Run): Promise<unknown> {
    const name = this.nameOf(step.control, scene.scope);
    const drawn = name === null ? undefined : this.drawn.get(name);
    const given = givenOf(step, scene.scope);
    if (name === null || drawn === undefined || given === null) return Promise.resolve();
    this.remember(given.path, scene.index);
    if (step.call.startsWith(NARRATE)) return this.speak(drawn, step, given, run);
    const from = run.hurry ? null : this.placesOf(step.from, scene.scope);
    this.stageLayout().focus(name);
    const done = drawn.instance.call(step.call, given.value, {
      hurry: run.hurry,
      ref: given.path,
      from,
    });
    return step.wait === true ? run.guard(done) : Promise.resolve();
  }

  /** The first scene to use a value, kept by the value's path. */
  private remember(path: string | null, index: number): void {
    if (path !== null && !this.origins.has(path)) this.origins.set(path, index);
  }

  /** A narrator command, skipped in a hurry; a line about a value goes by its path, the name its recording has. */
  private speak(drawn: Drawn, step: DoStep['do'], given: Binding, run: Run): Promise<unknown> {
    if (run.hurry) return Promise.resolve();
    const said = drawn.instance.call(step.call, given.path ?? given.value, {
      hurry: false,
      ref: given.path,
    });
    return step.wait === true ? run.guard(said) : Promise.resolve();
  }

  /**
   * Where a step's call is reached from: a control or a region by name, or
   * items inside a control, one place for each when the item is a list;
   * null when the step says none or nothing there shows.
   */
  private placesOf(from: MotionTarget | undefined, scope: Scope): Rect | Array<Rect | null> | null {
    if (from === undefined) return null;
    const layout = this.stageLayout();
    if (typeof from === 'string') {
      const name = this.nameOf(from, scope);
      return name === null ? null : layout.rectOf(name);
    }
    const control = this.nameOf(from.control, scope);
    const item = valueOf(from.item, scope);
    if (control === null || item === undefined) return null;
    if (!Array.isArray(item)) return layout.rectOf({ control, item });
    const rects = item.map((one: unknown) => layout.rectOf({ control, item: one }));
    return rects.some((rect) => rect !== null) ? rects : null;
  }

  /** A motion with its targets resolved: an item inside a control is known by its value's path. */
  private motion(motion: Motion, scope: Scope): Motion {
    const resolved: Motion = { ...motion };
    if (motion.to !== undefined) resolved.to = this.target(motion.to, scope);
    if (motion.from !== undefined) resolved.from = this.target(motion.from, scope);
    return resolved;
  }

  private target(target: MotionTarget, scope: Scope): MotionTarget {
    if (typeof target === 'string') return this.nameOf(target, scope) ?? target;
    const item = resolve(target.item, scope);
    return {
      control: this.nameOf(target.control, scope) ?? target.control,
      item: item.path ?? item.value,
    };
  }

  private motions(
    written: Readonly<Record<string, Motion>> | undefined,
    scope: Scope,
  ): Record<string, Motion> {
    return Object.fromEntries(
      Object.entries(written ?? {}).map(([name, motion]) => [name, this.motion(motion, scope)]),
    );
  }

  /** A scene's placement: its layout's, with the scene's regions over it; a name may be a scene parameter. */
  private placeOf(scene: ExpandedScene): Placement {
    const layout = own(this.workflow.layouts, scene.scene.layout);
    const written = { ...layout?.place, ...scene.scene.place };
    return Object.fromEntries(
      Object.entries(written).map(([region, held]) => [
        region,
        listOf(held).flatMap((control) => this.nameOf(control, scene.scope) ?? []),
      ]),
    );
  }

  /** The state each control starts a scene in: its placeholder's, with the scene's over it. */
  private setStates(scene: ExpandedScene): void {
    for (const [name, control] of Object.entries(this.workflow.controls)) {
      const drawn = this.drawn.get(name);
      const face = drawn?.interfaces[0];
      const scenes = own(scene.scene.state, name);
      if (face === undefined || (control.state === undefined && scenes === undefined)) continue;
      drawn?.instance.call(`${face}.set`, { ...control.state, ...fieldsOf(scenes) });
    }
  }

  /** Draws each placeholder for a scene: again when its inputs differ from what it shows, not at all when it has nothing to show. */
  private mountFor(scene: ExpandedScene): void {
    for (const name of Object.keys(this.workflow.controls)) {
      const component = componentOf(this.workflow, this.item, name) ?? null;
      const inputs = this.inputsOf(name, scene.scope);
      const shown = component !== null && !inputs.absent;
      const key = shown ? `${component}|${JSON.stringify(inputs.value)}` : '';
      if (this.keys.get(name) === key) continue;
      this.keys.set(name, key);
      this.mount(name, shown ? component : null, inputs.value);
    }
  }

  /** Each control whose inputs changed with the book is drawn again, showing what it showed. */
  private redrawChanged(): void {
    const scene = this.sceneAt(this.cursor?.index ?? -1);
    if (scene === undefined || this.destroyed) return;
    let changed = false;
    for (const [name, drawn] of [...this.drawn]) {
      const inputs = this.inputsOf(name, scene.scope);
      const key = `${drawn.component}|${JSON.stringify(inputs.value)}`;
      if (inputs.absent || key === this.keys.get(name)) continue;
      const state = drawn.instance.getState();
      this.keys.set(name, key);
      this.mount(name, drawn.component, inputs.value);
      this.drawn.get(name)?.instance.setState(state);
      changed = true;
    }
    if (!changed) return;
    this.stageLayout().fit();
    this.updateNav();
  }

  /** Draws a control again at its slot's width, showing what it showed. */
  private redraw(name: string): void {
    const drawn = this.drawn.get(name);
    if (!drawn) return;
    const state = drawn.instance.getState();
    this.mount(name, drawn.component, drawn.input);
    this.drawn.get(name)?.instance.setState(state);
    this.stageLayout().fit();
  }

  /** The events every course handles alike: closing, another item, moving among scenes. */
  private heard(name: string, event: LessonComponentEvent): void {
    switch (event.name) {
      case 'leave.press':
        this.emit({ type: 'leave' });
        return;
      case 'questions.pick':
        this.emit({ type: 'pick', item: textOf(event['id']) });
        return;
      case 'back.press':
        this.back();
        return;
      case 'forward.press':
        this.forward();
        return;
      case 'parts.pick':
        this.jumpTo(Number(event['index']));
        return;
      default:
        this.other(name, event);
    }
  }

  private inputsOf(name: string, scope: Scope): { value: unknown; absent: boolean } {
    return resolveInputs(own(this.workflow.controls, name)?.inputs, scope);
  }

  private scope(): Scope {
    return itemScope(this.workflow, this.item.params ?? {}, contextOf(this.options, this.book));
  }

  /** What the stage offers a component it creates. */
  private environment(name: string): LessonComponentEnvironment {
    return {
      mode: this.kind,
      moveMs: MOVE_MS,
      swap: (change: () => unknown) => this.stageLayout().crossfade(name, change),
      lift: (element: HTMLElement, origin: HTMLElement) => this.stageLayout().lift(element, origin),
    };
  }

  /** Where an item inside a control stands, from a control that gives positions. */
  private itemRect(name: string, item: unknown): Rect | null {
    const drawn = this.drawn.get(name);
    if (!drawn?.interfaces.includes('positions')) return null;
    const rect = drawn.instance.call('positions.rect', item);
    return isRect(rect) ? rect : null;
  }

  /** Collects resolved `do` calls from steps recursively, honoring `when` conditions. */
  private collectCalls(
    steps: readonly Step[] | undefined,
    scope: Scope,
    filterControls: ReadonlySet<string> | null,
    out: LessonStepCall[],
  ): void {
    for (const step of steps ?? []) {
      if (!holds(step.when, scope)) continue;
      if ('together' in step) {
        this.collectCalls(step.together, scope, filterControls, out);
      } else if ('await' in step) {
        this.collectAwaitCalls(step.await, scope, filterControls, out);
      } else if ('do' in step) {
        this.recordDoCall(step.do, scope, filterControls, out);
      }
    }
  }

  private collectAwaitCalls(
    turn: AwaitStep['await'],
    scope: Scope,
    filterControls: ReadonlySet<string> | null,
    out: LessonStepCall[],
  ): void {
    const target = this.nameOf(turn.control, scope);
    if (target !== null && (filterControls === null || filterControls.has(target))) {
      out.push({ call: 'answer.demo', value: undefined, ref: null });
    }
    this.collectCalls(turn.right, scope, filterControls, out);
    for (const wrong of turn.wrong ?? []) {
      this.collectCalls(wrong.steps, scope, filterControls, out);
    }
  }

  private recordDoCall(
    step: DoStep['do'],
    scope: Scope,
    filterControls: ReadonlySet<string> | null,
    out: LessonStepCall[],
  ): void {
    const target = this.nameOf(step.control, scope);
    if (target === null) return;
    if (filterControls !== null && !filterControls.has(target)) return;
    const given = givenOf(step, scope);
    if (given === null) return;
    out.push({ call: step.call, value: given.value, ref: given.path });
  }

  /** Generic call plan for one scene, scoped to `controls` (or all controls when `null`). */
  private scenePlan(scene: ExpandedScene, controls: readonly string[] | null): LessonScenePlan {
    const filter = controls === null ? null : new Set(controls);
    const calls: LessonStepCall[] = [];
    this.collectCalls(scene.start, scene.scope, filter, calls);
    this.collectCalls(scene.scene.steps, scene.scope, filter, calls);
    this.collectCalls(scene.scene.leave, scene.scope, filter, calls);
    return { index: scene.index, calls };
  }

  /** Clamps a scene index into `[0, scenes.length - 1]`, returning 0 when there are no scenes. */
  private clampScene(index: number): number {
    return this.scenes.length === 0 ? 0 : Math.max(0, Math.min(index, this.scenes.length - 1));
  }

  /** Scenes ordered starting from `startScene` and wrapping around so upcoming playback comes first. */
  private orderedScenes(startScene: number): ExpandedScene[] {
    if (this.scenes.length === 0) return [];
    const start = this.clampScene(startScene);
    return [...this.scenes.slice(start), ...this.scenes.slice(0, start)];
  }

  /** Builds the generic tiered preparation context for a participant. */
  private prepareContext(
    startScene: number,
    controls: readonly string[] | null,
    signal: AbortSignal,
  ): LessonPrepareContext {
    const clampedStart = this.clampScene(startScene);
    const ordered = this.orderedScenes(clampedStart);
    return {
      mode: this.kind,
      role: this.role,
      startScene: clampedStart,
      scenes: ordered.map((scene) => this.scenePlan(scene, controls)),
      signal,
    };
  }

  /**
   * Collects tiered participants in dependency order by resolving each control
   * placeholder with `resolveControl`, deduplicating by `(component, input)`,
   * and appending transitive `needs` components with `input: undefined`.
   */
  private collectParticipants(
    resolveControl: (name: string) => { value: unknown; absent: boolean } | null,
    include: (definition: LessonComponentDefinition) => boolean,
  ): TieredParticipant[] {
    const controlComponents = new Set<string>();
    const byKey = new Map<string, TieredParticipant & { controls: string[] }>();
    const entriesByComponent = new Map<string, TieredParticipant[]>();

    for (const name of Object.keys(this.workflow.controls)) {
      const component = componentOf(this.workflow, this.item, name);
      const resolved = component === undefined ? null : resolveControl(name);
      if (component === undefined || resolved === null || resolved.absent) continue;
      controlComponents.add(component);
      const definition = this.registry.get(component);
      if (!definition || !include(definition)) continue;
      this.addGroupedControl(byKey, entriesByComponent, {
        component,
        definition,
        input: resolved.value,
        control: name,
      });
    }

    return this.orderParticipants(controlComponents, entriesByComponent, include);
  }

  private addGroupedControl(
    byKey: Map<string, TieredParticipant & { controls: string[] }>,
    entriesByComponent: Map<string, TieredParticipant[]>,
    item: {
      component: string;
      definition: LessonComponentDefinition;
      input: unknown;
      control: string;
    },
  ): void {
    const key = `${item.component}|${JSON.stringify(item.input)}`;
    const existing = byKey.get(key);
    if (existing) {
      existing.controls.push(item.control);
      return;
    }
    const entry = {
      component: item.component,
      definition: item.definition,
      input: item.input,
      controls: [item.control],
    };
    byKey.set(key, entry);
    const list = entriesByComponent.get(item.component) ?? [];
    list.push(entry);
    entriesByComponent.set(item.component, list);
  }

  private orderParticipants(
    controlComponents: ReadonlySet<string>,
    entriesByComponent: ReadonlyMap<string, readonly TieredParticipant[]>,
    includeNeed: (definition: LessonComponentDefinition) => boolean,
  ): TieredParticipant[] {
    const result: TieredParticipant[] = [];
    for (const component of this.registry.expandNames([...controlComponents])) {
      if (controlComponents.has(component)) {
        result.push(...(entriesByComponent.get(component) ?? []));
        continue;
      }
      const definition = this.registry.get(component);
      if (definition && includeNeed(definition)) {
        result.push({ component, definition, input: undefined, controls: null });
      }
    }
    return result;
  }

  /**
   * Collects tiered participants matching `include` for opening or background
   * preparation in dependency order: workflow controls (using their input at
   * `startScene` or first present scene, deduplicated by component+input) plus
   * transitive `needs` components (with `input: undefined` and `controls: null`).
   */
  private tieredParticipants(
    startScene: number,
    include: (definition: LessonComponentDefinition) => boolean,
  ): TieredParticipant[] {
    const ordered = this.orderedScenes(startScene);
    return this.collectParticipants((name) => {
      for (const scene of ordered) {
        const inputs = this.inputsOf(name, scene.scope);
        if (!inputs.absent) return inputs;
      }
      return null;
    }, include);
  }

  /**
   * Collects all active participants in `scene` (active controls and their
   * transitive `needs`) that implement `prepareScene`, in dependency order.
   */
  private sceneParticipants(scene: ExpandedScene): TieredParticipant[] {
    return this.collectParticipants(
      (name) => this.inputsOf(name, scene.scope),
      (definition) => definition.prepareScene !== undefined,
    );
  }

  /** Legacy opening tasks (`preload` / `prepare`) for components without any tiered hooks. */
  private legacyInitialTasks(): PreparationTask[] {
    return [...this.legacyPreloadTasks(), ...this.legacyPrepareTasks()];
  }

  private legacyPreloadTasks(): PreparationTask[] {
    const tasks: PreparationTask[] = [];
    for (const component of this.registry.expandNames(itemComponents(this.workflow, this.item))) {
      const definition = this.registry.get(component);
      if (!definition || isTiered(definition) || !definition.preload) continue;
      const preload = definition.preload;
      tasks.push((progress) => preload(progress));
    }
    return tasks;
  }

  private legacyPrepareTasks(): PreparationTask[] {
    const seen = new Set<string>();
    const tasks: PreparationTask[] = [];
    for (const scene of this.scenes) {
      for (const name of Object.keys(this.workflow.controls)) {
        const task = this.legacyControlPrepareTask(name, scene, seen);
        if (task) tasks.push(task);
      }
    }
    return tasks;
  }

  private legacyControlPrepareTask(
    name: string,
    scene: ExpandedScene,
    seen: Set<string>,
  ): PreparationTask | null {
    const component = componentOf(this.workflow, this.item, name) ?? '';
    const definition = this.registry.get(component);
    if (!definition || isTiered(definition) || !definition.prepare) return null;
    const inputs = this.inputsOf(name, scene.scope);
    const key = `${component}|${JSON.stringify(inputs.value)}`;
    if (inputs.absent || seen.has(key)) return null;
    seen.add(key);
    const prepare = definition.prepare;
    return (progress) => prepare(inputs.value, progress);
  }

  private layoutOptions(): StageLayoutOptions {
    return {
      layouts: this.workflow.layouts,
      screens: this.workflow.screens,
      present: (name) => this.drawn.has(name) && !this.left.has(name),
      fluid: (name) => {
        const drawn = this.drawn.get(name);
        return drawn !== undefined && this.registry.get(drawn.component)?.fluid === true;
      },
      relayout: (name) => {
        this.redraw(name);
      },
      fit: (name, view) => {
        this.drawn.get(name)?.instance.fit(view);
      },
      itemRect: (name, item) => this.itemRect(name, item),
      problem: (text) => {
        this.emit({ type: 'problem', text });
      },
    };
  }
}
