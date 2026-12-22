import { DOCUMENT } from '@angular/common';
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
  type ProcessEvent,
} from '../engine';
import {
  exitFullscreenSafely,
  itemFileAddress,
  requestFullscreenSafely,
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

/** Scales progress updates into the sub-range `[from, to]`. */
function shareProgress(progress: LessonProgress, from: number, to: number): LessonProgress {
  return (fraction, text) => {
    progress(fraction === null ? null : from + (to - from) * fraction, text);
  };
}

/** Cache key combining an item's name and content hash so stale versions re-prepare cleanly. */
function resourceKey(name: string, version: string): string {
  return `${name}\0${version}`;
}

/**
 * Full-screen lesson player host for both lectures and practices
 * (lessons.md, 讲题播放器, 练习播放器).
 *
 * Display and runtime host only: receives item data via the `loadItem`
 * callback and emits player events, never calling HTTP APIs itself.
 * Coordinates `LoadingScreen`, `ItemPreparations` (including quiet background
 * preloading of the next item 1.5 s after opening), fullscreen entry on the
 * initial 开始 tap, smooth item switching via `LoadingScreen.cover()` without
 * a second 开始 click, and stage teardown. Keeps no CSS transforms on any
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

  private readonly document = inject(DOCUMENT);
  private readonly stageRef = viewChild.required<ElementRef<HTMLDivElement>>('stage');
  private readonly loadingHostRef = viewChild.required<ElementRef<HTMLDivElement>>('loadingHost');

  private readonly loadedItems = new Map<string, LoadedLessonItem>();
  private readonly resourcePreparations: ItemPreparations;
  private loading: LoadingScreen | null = null;
  private process: LectureProcess | PracticeProcess | null = null;
  private unsubscribe: (() => void) | null = null;
  private activeItemName: string | null = null;
  private started = false;
  private generation = 0;
  private destroyed = false;

  constructor() {
    this.resourcePreparations = new ItemPreparations((key, progress) =>
      this.prepareResource(key, progress),
    );

    effect(() => {
      const name = this.itemName();
      const part = this.part();
      const role = this.viewer();
      untracked(() => {
        void this.openItem(name, part, role);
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
      this.teardownProcess();
      this.loading?.destroy();
      this.loading = null;
      void exitFullscreenSafely();
    });
  }

  /** Delivers a backend scoring outcome to the active practice process. */
  scored(itemName: string, part: string, outcome: PartOutcome): void {
    if (this.activeItemName !== itemName || !(this.process instanceof PracticeProcess)) {
      return;
    }
    this.process.scored(part, outcome);
  }

  private ensureLoadingScreen(): LoadingScreen {
    this.loading ??= new LoadingScreen(this.loadingHostRef().nativeElement);
    return this.loading;
  }

  private async openItem(name: string, part: string | undefined, role: LessonRole): Promise<void> {
    const run = ++this.generation;
    const screen = this.ensureLoadingScreen();
    if (!this.started) {
      await screen.open([(progress) => this.prepareActive(name, progress)], () => {
        if (this.destroyed || run !== this.generation) {
          return;
        }
        this.started = true;
        requestFullscreenSafely(this.document.documentElement);
        this.mount(run, name, part, role);
      });
      return;
    }
    await screen.cover((progress) => this.prepareActive(name, progress));
    if (!this.destroyed && run === this.generation) {
      this.mount(run, name, part, role);
    }
  }

  /** Fetches the active item and prepares its components and recordings under the loading screen. */
  private async prepareActive(name: string, progress: LessonProgress): Promise<void> {
    progress(0.05, '读取题目');
    const loaded = await this.loadItem()(name, { ahead: false });
    if (loaded === null) {
      // The hosting page took over with a fatal error and is unmounting the player.
      return new Promise<void>(() => undefined);
    }
    const key = resourceKey(loaded.name, loaded.v);
    this.loadedItems.set(key, loaded);
    await this.resourcePreparations.prepare(key, shareProgress(progress, 0.05, 1));
  }

  /** Loads and preloads an item's components and process resources (recordings) once per version. */
  private async prepareResource(key: string, progress: LessonProgress): Promise<void> {
    const sep = key.indexOf('\0');
    const name = sep >= 0 ? key.slice(0, sep) : key;
    let loaded = this.loadedItems.get(key) ?? null;
    if (loaded === null) {
      loaded = await this.loadItem()(name, { ahead: true });
      if (loaded === null) {
        return;
      }
      this.loadedItems.set(key, loaded);
    }
    progress(0.1, '加载组件');
    const names = itemComponents(loaded.payload.workflow, loaded.payload.item);
    const registry = this.registry();
    await registry.load(names, this.componentsBase());
    await registry.preload(names, shareProgress(progress, 0.1, 0.55));
    progress(0.55, '准备题目要用的录音');
    const probe = this.makeProcess(loaded, this.viewer(), undefined);
    try {
      await probe.prepare(shareProgress(progress, 0.55, 1));
    } finally {
      probe.destroy();
    }
  }

  /** Instantiates and starts the prepared item on stage, then schedules quiet preloading of the next item. */
  private mount(run: number, name: string, part: string | undefined, role: LessonRole): void {
    if (this.destroyed || run !== this.generation) {
      return;
    }
    const loaded = this.latestLoaded(name);
    if (loaded === null) {
      return;
    }
    this.teardownProcess();
    this.stageProblem.set(null);
    const stage = this.stageRef().nativeElement;
    stage.replaceChildren();
    const process = this.makeProcess(loaded, role, part);
    if (process.problems.length > 0) {
      const message = `题目文件对不上流程：${process.problems.join('；')}`;
      this.stageProblem.set(message);
      this.problem.emit(message);
      process.destroy();
      return;
    }
    this.process = process;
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
    this.resourcePreparations.ahead(next ? resourceKey(next.name, next.v) : null);
  }

  private latestLoaded(name: string): LoadedLessonItem | null {
    let found: LoadedLessonItem | null = null;
    for (const loaded of this.loadedItems.values()) {
      if (loaded.name === name) {
        found = loaded;
      }
    }
    return found;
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
    this.activeItemName = null;
  }
}
