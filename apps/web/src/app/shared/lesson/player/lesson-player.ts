import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  ViewEncapsulation,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { BookUnitContext } from '@thinklet/engine';
import {
  COMPONENTS_FOLDER,
  ItemPreparations,
  LoadingScreen,
  PracticeProcess,
  createProcess,
  itemComponents,
  lessonComponents,
  type LectureProcess,
  type LessonRole,
  type PartOutcome,
  type PreparationTask,
  type ProcessEvent,
} from '../engine';
import {
  effectiveStartPart,
  exitFullscreenSafely,
  itemFileAddress,
  type LoadedLessonItem,
} from './lesson-book';

/** Callback provided by a feature page to fetch one item's payload and metadata. */
export type LessonItemLoader = (
  name: string,
  options: { readonly ahead: boolean },
) => Promise<LoadedLessonItem | null>;

/** Practice part submission emitted by the player host. */
export interface SubmittedPart {
  readonly item: string;
  readonly part: string;
  readonly answers: Record<string, unknown>;
}

/** Identifies the scoped item opening request passed between loading and mounting. */
interface OpenTarget {
  readonly scope: string;
  readonly name: string;
  readonly part: string | undefined;
  readonly role: LessonRole;
}

/** Short-lived handoff between `prepareActive` and `prepareResource`. */
interface PreparationHandoff {
  readonly loaded: LoadedLessonItem;
  readonly part: string | undefined;
}

/** Thrown when preparation cannot proceed (e.g., ahead fetch skipped) so `ItemPreparations` evicts the key. */
class PreparationSkippedError extends Error {
  constructor() {
    super('Preparation skipped');
    this.name = 'PreparationSkippedError';
  }
}

/** Reads `signal.aborted` without TypeScript narrowing it across `await` points. */
function isAborted(signal: AbortSignal): boolean {
  return signal.aborted;
}

/** Scales progress updates into the sub-range `[from, to]`. */
function shareProgress(progress: LessonProgress, from: number, to: number): LessonProgress {
  return (fraction, text) => {
    progress(fraction === null ? null : from + (to - from) * fraction, text);
  };
}

/** Cache key combining scope, item name, content hash and optional starting part. */
function resourceKey(scope: string, name: string, version: string, part?: string): string {
  return `${scope}\0${name}\0${version}\0${part ?? ''}`;
}

/**
 * Full-screen lesson player host for both lectures and practices
 * (lessons.md, 讲题播放器, 练习播放器).
 *
 * Display and runtime host only: receives item data via the `loadItem`
 * callback and emits player events, never calling HTTP APIs itself.
 * Coordinates `LoadingScreen`, `ItemPreparations` (including quiet background
 * preloading of the next item 1.5 s after opening), unified loading via
 * `LoadingScreen.cover()`, and stage teardown. Keeps no CSS transforms on any
 * ancestor of the stage so fixed overlays (`part-card`, `question-menu`,
 * `question-title` panel) anchor to the viewport.
 */
@Component({
  selector: 'app-lesson-player',
  template: `
    <div #stage class="tl-player-stage"></div>
    @if (stageProblem(); as text) {
      <div class="tl-player-curtain" role="alert">{{ text }}</div>
    }
    <div #loadingHost></div>
  `,
  styles: `
    .tl-player-stage {
      position: fixed;
      inset: 0;
    }
    .tl-player-curtain {
      position: fixed;
      inset: 0;
      z-index: 900;
      display: grid;
      place-items: center;
      padding: 24px;
      text-align: center;
      font-weight: 700;
      color: var(--th-glass-ink, #fbf8f3);
      background: var(--th-backdrop-c, #160f0b);
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LessonPlayer {
  /** Who is viewing the stage (`child` or `parent`). Named `viewer` to avoid the HTML ARIA `role` attribute. */
  readonly viewer = input.required<LessonRole>();
  /** Scope identifying the active book so switching books reloads even matching item names. */
  readonly scope = input.required<string>();
  /** Name of the item to show. */
  readonly itemName = input.required<string>();
  /** Optional part tag to start a practice at, skipping its opening part card. */
  readonly part = input<string | undefined>(undefined);
  /** Fetches item data and metadata from the hosting feature page. */
  readonly loadItem = input.required<LessonItemLoader>();
  /** Updated book units for `question-menu` after progress changes. */
  readonly book = input<readonly BookUnitContext[] | null>(null);
  /** Whether practice submissions are currently blocked by network failure. */
  readonly offline = input(false);
  /** Published lesson components folder base URL. */
  readonly componentsBase = input(`/${COMPONENTS_FOLDER}`);
  /** Component registry used to load and instantiate stage controls. */
  readonly registry = input<LessonComponentRegistry>(lessonComponents);

  /** Emits once an item starts on stage. */
  readonly opened = output<LoadedLessonItem>();
  /** Emits when the close control is pressed. */
  readonly leave = output();
  /** Emits the chosen item name when another item is picked from `question-menu`. */
  readonly pick = output<string>();
  /** Emits the item name once a child finishes watching a lecture. */
  readonly watched = output<string>();
  /** Emits when a child submits a practice part. */
  readonly submitPart = output<SubmittedPart>();
  /** Emits when the child presses 再试一次 on the offline card. */
  readonly retry = output();
  /** Emits when the engine reports a stage or item problem. */
  readonly problem = output<string>();

  protected readonly stageProblem = signal<string | null>(null);

  private readonly stageRef = viewChild.required<ElementRef<HTMLDivElement>>('stage');
  private readonly loadingHostRef = viewChild.required<ElementRef<HTMLDivElement>>('loadingHost');

  /** Short-lived handoff between `prepareActive` and `prepareResource`, cleared in `finally`. */
  private readonly handoff = new Map<string, PreparationHandoff>();
  private readonly resourcePreparations: ItemPreparations;
  private loading: LoadingScreen | null = null;
  private process: LectureProcess | PracticeProcess | null = null;
  private unsubscribe: (() => void) | null = null;
  private activeScope: string | null = null;
  private activeItemName: string | null = null;
  private generation = 0;
  private destroyed = false;

  constructor() {
    this.resourcePreparations = new ItemPreparations((key, progress, signal) =>
      this.prepareResource(key, progress, signal),
    );

    effect(() => {
      const target: OpenTarget = {
        scope: this.scope(),
        name: this.itemName(),
        part: this.part(),
        role: this.viewer(),
      };
      untracked(() => {
        void this.openItem(target);
      });
    });

    effect(() => {
      const book = this.book();
      untracked(() => {
        if (book !== null) {
          this.process?.setBook(book);
        }
      });
    });

    effect(() => {
      const offline = this.offline();
      untracked(() => {
        if (this.process instanceof PracticeProcess) {
          this.process.setOffline(offline);
        }
      });
    });

    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.generation += 1;
      this.resourcePreparations.cancel();
      this.handoff.clear();
      this.teardownProcess();
      this.loading?.destroy();
      this.loading = null;
      void exitFullscreenSafely();
    });
  }

  /** Delivers a backend scoring outcome to the active practice process. */
  scored(itemName: string, part: string, outcome: PartOutcome): void {
    if (
      this.activeScope !== this.scope() ||
      this.activeItemName !== itemName ||
      !(this.process instanceof PracticeProcess)
    ) {
      return;
    }
    this.process.scored(part, outcome);
  }

  private ensureLoadingScreen(): LoadingScreen {
    this.loading ??= new LoadingScreen(this.loadingHostRef().nativeElement);
    return this.loading;
  }

  private async openItem(target: OpenTarget): Promise<void> {
    const run = ++this.generation;
    this.process?.cancelBackground();
    this.resourcePreparations.clearAheadTimer();
    const screen = this.ensureLoadingScreen();
    const result: { loaded: LoadedLessonItem | null } = { loaded: null };
    const task: PreparationTask = async (progress) => {
      result.loaded = await this.prepareActive(run, target, progress);
    };
    const ready = await screen.cover(task);
    if (!ready || this.destroyed || run !== this.generation || result.loaded === null) {
      return;
    }
    this.mount(run, result.loaded, target);
  }

  /** Fetches the active item in parallel with `manifests.json` pre-warming, then prepares opening resources. */
  private async prepareActive(
    run: number,
    target: OpenTarget,
    progress: LessonProgress,
  ): Promise<LoadedLessonItem | null> {
    progress(0.05, '读取题目');
    // Pre-warm `manifests.json` in parallel with `loadItem`; swallow pre-warm
    // errors here so `registry.load()` retries and surfaces any real failure
    // cleanly to `LoadingScreen.cover()`.
    void this.registry()
      .warmIndex(this.componentsBase())
      .catch(() => undefined);
    const loaded = await this.loadItem()(target.name, { ahead: false });
    if (loaded === null) {
      // The hosting page took over with a fatal error and is unmounting the player.
      return new Promise<LoadedLessonItem | null>(() => undefined);
    }
    if (this.destroyed || run !== this.generation) {
      return null;
    }
    const startPart = effectiveStartPart(loaded.located.item, target.role, target.part);
    const key = resourceKey(target.scope, loaded.name, loaded.v, startPart);
    this.resourcePreparations.cancel(key);
    const entry: PreparationHandoff = { loaded, part: target.part };
    this.handoff.set(key, entry);
    try {
      await this.resourcePreparations.prepare(key, shareProgress(progress, 0.05, 1));
    } catch (error: unknown) {
      if (!(error instanceof PreparationSkippedError)) throw error;
      await this.resourcePreparations.prepare(key, shareProgress(progress, 0.05, 1));
    } finally {
      if (this.handoff.get(key) === entry) {
        this.handoff.delete(key);
      }
    }
    return loaded;
  }

  /** Resolves the item payload and optional starting part for `prepareResource`, loading ahead if needed. */
  private async resolvePreparedEntry(key: string): Promise<PreparationHandoff | null> {
    const entry = this.handoff.get(key);
    if (entry !== undefined) {
      return entry;
    }
    const [keyScope = '', name = '', keyVersion = '', keyPart = ''] = key.split('\0');
    if (keyScope !== this.scope()) {
      return null;
    }
    const loaded = await this.loadItem()(name, { ahead: true });
    if (
      loaded?.v !== keyVersion ||
      effectiveStartPart(loaded.located.item, this.viewer()) !== keyPart
    ) {
      return null;
    }
    return { loaded, part: undefined };
  }

  /** Loads an item's components and runs opening preparation once per scoped version. */
  private async prepareResource(
    key: string,
    progress: LessonProgress,
    signal: AbortSignal,
  ): Promise<void> {
    const entry = await this.resolvePreparedEntry(key);
    if (isAborted(signal)) {
      return;
    }
    if (entry === null) {
      throw new PreparationSkippedError();
    }
    progress(0.1, '加载组件');
    const names = itemComponents(entry.loaded.payload.workflow, entry.loaded.payload.item);
    await this.registry().load(names, this.componentsBase());
    if (isAborted(signal)) {
      return;
    }
    progress(0.25, '准备题目资源');
    const probe = this.makeProcess(entry.loaded, this.viewer(), entry.part);
    try {
      await probe.prepareInitial(shareProgress(progress, 0.25, 1), signal);
    } finally {
      probe.destroy();
    }
  }

  /** Instantiates and starts the prepared item on stage, then schedules quiet preloading of the next item. */
  private mount(run: number, loaded: LoadedLessonItem, target: OpenTarget): void {
    if (this.destroyed || run !== this.generation) {
      return;
    }
    this.teardownProcess();
    this.stageProblem.set(null);
    const stage = this.stageRef().nativeElement;
    stage.replaceChildren();
    const process = this.makeProcess(loaded, target.role, target.part);
    if (process.problems.length > 0) {
      const message = `题目文件对不上流程：${process.problems.join('；')}`;
      this.stageProblem.set(message);
      this.problem.emit(message);
      process.destroy();
      return;
    }
    this.process = process;
    this.activeScope = target.scope;
    this.activeItemName = loaded.name;
    this.unsubscribe = process.on((event) => {
      this.handleProcessEvent(loaded.name, event);
    });
    if (process instanceof PracticeProcess && this.offline()) {
      process.setOffline(true);
    }
    process.start(stage);
    this.opened.emit(loaded);
    const next = loaded.located.nextItem;
    this.resourcePreparations.ahead(
      next
        ? resourceKey(target.scope, next.name, next.v, effectiveStartPart(next, target.role))
        : null,
    );
  }

  private makeProcess(
    loaded: LoadedLessonItem,
    role: LessonRole,
    part: string | undefined,
  ): LectureProcess | PracticeProcess {
    const book = this.book() ?? loaded.book;
    return createProcess(loaded.kind, {
      item: loaded.payload.item,
      workflow: loaded.payload.workflow,
      theme: loaded.payload.theme,
      name: loaded.name,
      book,
      address: itemFileAddress(loaded.payload.files, loaded.v),
      role,
      registry: this.registry(),
      submitted: loaded.submitted,
      ...(loaded.results === undefined ? {} : { results: loaded.results }),
      ...(part === undefined ? {} : { part }),
    });
  }

  private handleProcessEvent(item: string, event: ProcessEvent): void {
    switch (event.type) {
      case 'leave':
        void exitFullscreenSafely();
        this.leave.emit();
        return;
      case 'pick':
        this.pick.emit(event.item);
        return;
      case 'watched':
        this.watched.emit(item);
        return;
      case 'submit':
        this.submitPart.emit({ item, part: event.part, answers: event.answers });
        return;
      case 'retry':
        this.retry.emit();
        return;
      case 'problem':
        this.problem.emit(event.text);
    }
  }

  private teardownProcess(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.process?.destroy();
    this.process = null;
    this.activeScope = null;
    this.activeItemName = null;
  }
}
