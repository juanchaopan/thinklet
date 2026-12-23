import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../testing/accessibility';
import { useKeyboardFocusModality } from '../../../../testing/focus';
import { ETUDE_THEME } from '../../../../testing/lesson-player';
import { moveMouseOffPage } from '../../../../testing/pointer';
import { expectScreenshotsAtEverySize } from '../../../../testing/screenshots';
import {
  AHEAD_AFTER_MS,
  COVER_AFTER_MS,
  ItemPreparations,
  LoadingScreen,
  SceneWaitOverlay,
  loadPageFonts,
  runSharing,
  type PreparationTask,
  type SceneWaitMode,
} from './loading';
import { applyTheme } from './theme';

/** A promise the test settles. */
interface Deferred {
  promise: Promise<void>;
  resolve(): void;
  reject(error: Error): void;
}

function deferred(): Deferred {
  let resolve: () => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

/** A task that reports progress through the test and settles when the test says. */
function heldTask(): { task: PreparationTask; done: Deferred; report: LessonProgress } {
  const done = deferred();
  let report: LessonProgress = () => undefined;
  const task: PreparationTask = (progress) => {
    report = progress;
    return done.promise;
  };
  return {
    task,
    done,
    report: (fraction, text) => {
      report(fraction, text);
    },
  };
}

let screen: LoadingScreen | undefined;
let waitOverlay: SceneWaitOverlay | undefined;
let stageBackdrop: HTMLElement | undefined;

function loadingScreen(report?: (error: unknown) => void): LoadingScreen {
  screen = new LoadingScreen(document.body, report);
  return screen;
}

function sceneWaitOverlay(
  mode: SceneWaitMode = 'lecture',
  parent: HTMLElement = document.body,
): SceneWaitOverlay {
  waitOverlay = new SceneWaitOverlay(mode, parent);
  return waitOverlay;
}

/** Creates a full-viewport backdrop with `etude` theme variables for mid-scene pill screenshots. */
function themedStageBackdrop(): HTMLElement {
  const backdrop = document.createElement('div');
  applyTheme(backdrop, ETUDE_THEME);
  backdrop.style.position = 'fixed';
  backdrop.style.inset = '0';
  backdrop.style.background =
    'radial-gradient(70% 60% at 18% 8%, color-mix(in srgb, var(--th-frame-glow-a) 60%, transparent), transparent 70%), radial-gradient(60% 55% at 88% 12%, color-mix(in srgb, var(--th-frame-glow-b) 50%, transparent), transparent 70%), radial-gradient(90% 70% at 50% 110%, color-mix(in srgb, var(--th-frame-glow-c) 75%, transparent), transparent 70%), var(--th-frame)';
  document.body.append(backdrop);
  stageBackdrop = backdrop;
  return backdrop;
}

function partsOf(loading: LoadingScreen) {
  const part = (selector: string) => {
    const found = loading.element.querySelector<HTMLElement>(selector);
    if (!found) throw new Error(`No ${selector} on the loading screen`);
    return found;
  };
  return {
    title: () => part('.pl-title').textContent,
    note: () => part('.pl-note').textContent,
    bar: () => part('.pl-bar'),
    fill: () => part('.pl-fill'),
    button: () => loading.element.querySelector<HTMLButtonElement>('.pl-retry'),
    buttons: () => [...loading.element.querySelectorAll<HTMLButtonElement>('.pl-retry')],
    press: async () => {
      await userEvent.click(part('.pl-retry'));
    },
  };
}

/** Lets pending microtasks and a paint frame settle. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

afterEach(() => {
  screen?.destroy();
  screen = undefined;
  waitOverlay?.destroy();
  waitOverlay = undefined;
  stageBackdrop?.remove();
  stageBackdrop = undefined;
});

describe('LoadingScreen unified cover()', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });

  it('stays hidden when preparation finishes within COVER_AFTER_MS and resolves true with no button', async () => {
    const loading = loadingScreen();
    const quick = heldTask();

    const covered = loading.cover(quick.task);
    vi.advanceTimersByTime(COVER_AFTER_MS - 10);
    expect(loading.shown).toBe(false);

    quick.done.resolve();
    await expect(covered).resolves.toBe(true);
    vi.advanceTimersByTime(100);

    expect(loading.shown).toBe(false);
    expect(partsOf(loading).button()).toBeNull();
  });

  it('shows progress across multiple tasks when slower than COVER_AFTER_MS and hides automatically on finish', async () => {
    const loading = loadingScreen();
    const parts = partsOf(loading);
    const first = heldTask();
    const second = heldTask();

    const covered = loading.cover([first.task, second.task]);
    vi.advanceTimersByTime(COVER_AFTER_MS);
    expect(loading.shown).toBe(true);
    expect(parts.title()).toBe('正在准备这道题');
    expect(parts.fill().classList.contains('pl-unknown')).toBe(true);

    first.report(0.5, '准备首幕旁白');
    expect(parts.bar().getAttribute('aria-valuenow')).toBe('25');
    expect(parts.note()).toBe('准备首幕旁白');
    second.report(null, '读题目');
    expect(parts.note()).toBe('读题目');

    first.done.resolve();
    second.done.resolve();
    await expect(covered).resolves.toBe(true);
    expect(loading.shown).toBe(false);
    expect(parts.button()).toBeNull();
  });

  it('shows immediately on failure with 再试一次 focused and hides automatically once retry succeeds', async () => {
    const report = vi.fn<(error: unknown) => void>();
    const loading = loadingScreen(report);
    const parts = partsOf(loading);
    let tries = 0;
    const flaky: PreparationTask = () => {
      tries += 1;
      return tries === 1 ? Promise.reject(new Error('offline')) : Promise.resolve();
    };

    const covered = loading.cover([flaky]);
    await settle();
    expect(loading.shown).toBe(true);
    expect(parts.title()).toBe('没有准备好');
    expect(parts.note()).toBe('网络可能断了，请再试一次');
    expect(parts.button()?.textContent).toBe('再试一次');
    expect(document.activeElement).toBe(parts.button());
    expect(report).toHaveBeenCalledWith(new Error('offline'));

    parts.button()?.click();
    await expect(covered).resolves.toBe(true);
    expect(loading.shown).toBe(false);
    expect(parts.button()).toBeNull();
    expect(tries).toBe(2);
  });

  it('cancels a superseded cover() run, resolves it false, and ignores stale progress or rejections', async () => {
    const report = vi.fn<(error: unknown) => void>();
    const loading = loadingScreen(report);
    const parts = partsOf(loading);
    const slow = heldTask();
    const fast = heldTask();

    const first = loading.cover(slow.task);
    vi.advanceTimersByTime(COVER_AFTER_MS - 50);

    const second = loading.cover(fast.task);
    await expect(first).resolves.toBe(false);

    slow.report(0.9, '旧任务');
    expect(parts.note()).toBe('');

    fast.done.resolve();
    await expect(second).resolves.toBe(true);

    vi.advanceTimersByTime(COVER_AFTER_MS);
    slow.done.reject(new Error('stale cover failed'));
    await settle();

    expect(loading.shown).toBe(false);
    expect(report).not.toHaveBeenCalled();
    expect(parts.buttons()).toHaveLength(0);
  });

  it('resolves false, clears timers, and ignores late rejections after destroy()', async () => {
    const report = vi.fn<(error: unknown) => void>();
    const loading = loadingScreen(report);
    const slow = heldTask();

    const covered = loading.cover(slow.task);
    loading.destroy();
    await expect(covered).resolves.toBe(false);

    vi.advanceTimersByTime(COVER_AFTER_MS + 100);
    slow.done.reject(new Error('late rejection'));
    await settle();

    expect(loading.shown).toBe(false);
    expect(report).not.toHaveBeenCalled();
  });
});

describe('SceneWaitOverlay', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });

  it('stays hidden when work finishes within COVER_AFTER_MS', async () => {
    const overlay = sceneWaitOverlay('lecture');
    const held = deferred();

    const waiting = overlay.waitFor(() => held.promise);
    vi.advanceTimersByTime(COVER_AFTER_MS - 10);
    expect(overlay.shown).toBe(false);
    expect(overlay.status).toBe('hidden');

    held.resolve();
    await expect(waiting).resolves.toBe(true);
    vi.advanceTimersByTime(COVER_AFTER_MS);
    expect(overlay.shown).toBe(false);
  });

  it('shows mode-specific loading pill after COVER_AFTER_MS and hides once ready', async () => {
    const lectureOverlay = sceneWaitOverlay('lecture');
    const held = deferred();

    const waiting = lectureOverlay.waitFor(() => held.promise);
    vi.advanceTimersByTime(COVER_AFTER_MS);
    expect(lectureOverlay.shown).toBe(true);
    expect(lectureOverlay.status).toBe('loading');
    const status = lectureOverlay.element.querySelector<HTMLElement>('[role="status"]');
    expect(status?.getAttribute('aria-live')).toBe('polite');
    expect(status?.textContent).toContain('正在加载这一幕…');

    held.resolve();
    await expect(waiting).resolves.toBe(true);
    expect(lectureOverlay.shown).toBe(false);
    lectureOverlay.destroy();

    const practiceOverlay = sceneWaitOverlay('practice');
    const heldPractice = deferred();
    const practiceWaiting = practiceOverlay.waitFor(() => heldPractice.promise);
    vi.advanceTimersByTime(COVER_AFTER_MS);
    expect(practiceOverlay.element.textContent).toContain('正在加载这一页…');
    heldPractice.resolve();
    await expect(practiceWaiting).resolves.toBe(true);
  });

  it('shows retry button immediately on failure, returns to loading on click, and succeeds on retry', async () => {
    const overlay = sceneWaitOverlay('lecture');
    let tries = 0;
    const secondTry = deferred();

    const waiting = overlay.waitFor(() => {
      tries += 1;
      return tries === 1 ? Promise.reject(new Error('network')) : secondTry.promise;
    });
    await settle();

    expect(overlay.shown).toBe(true);
    expect(overlay.status).toBe('failed');
    const button = overlay.element.querySelector<HTMLButtonElement>('button.pl-scene-failed');
    expect(button?.textContent).toContain('没加载出来，点此重试');

    button?.click();
    await settle();
    expect(overlay.status).toBe('loading');
    expect(overlay.element.textContent).toContain('正在加载这一幕…');

    secondTry.resolve();
    await expect(waiting).resolves.toBe(true);
    expect(overlay.shown).toBe(false);
    expect(tries).toBe(2);
  });

  it('cancels cleanly when AbortSignal fires during loading or while waiting for retry', async () => {
    const overlay = sceneWaitOverlay('lecture');
    const controller1 = new AbortController();
    const held = deferred();
    let passedSignal: AbortSignal | undefined;

    const first = overlay.waitFor((signal) => {
      passedSignal = signal;
      return held.promise;
    }, controller1.signal);
    vi.advanceTimersByTime(COVER_AFTER_MS);
    expect(overlay.shown).toBe(true);

    controller1.abort();
    await expect(first).resolves.toBe(false);
    expect(passedSignal?.aborted).toBe(true);
    expect(overlay.shown).toBe(false);

    const controller2 = new AbortController();
    const second = overlay.waitFor(() => Promise.reject(new Error('offline')), controller2.signal);
    await settle();
    expect(overlay.status).toBe('failed');

    controller2.abort();
    await expect(second).resolves.toBe(false);
    expect(overlay.shown).toBe(false);
  });

  it('lets a newer waitFor supersede an older aborted wait without hiding the newer pill', async () => {
    const overlay = sceneWaitOverlay('lecture');
    const controller1 = new AbortController();
    const held1 = deferred();
    const held2 = deferred();

    const first = overlay.waitFor(() => held1.promise, controller1.signal);
    vi.advanceTimersByTime(COVER_AFTER_MS);
    expect(overlay.shown).toBe(true);

    controller1.abort();
    const second = overlay.waitFor(() => held2.promise);
    await expect(first).resolves.toBe(false);

    vi.advanceTimersByTime(COVER_AFTER_MS);
    expect(overlay.shown).toBe(true);
    expect(overlay.status).toBe('loading');

    held2.resolve();
    await expect(second).resolves.toBe(true);
    expect(overlay.shown).toBe(false);
  });

  it('resolves awaitRetry to false without hanging when superseded or destroyed without a signal', async () => {
    const overlay = sceneWaitOverlay('lecture');
    const held = deferred();

    const superseded = overlay.waitFor(() => Promise.reject(new Error('offline')));
    await settle();
    expect(overlay.status).toBe('failed');

    const replacement = overlay.waitFor(() => held.promise);
    await expect(superseded).resolves.toBe(false);

    held.resolve();
    await expect(replacement).resolves.toBe(true);

    const destroyedWait = overlay.waitFor(() => Promise.reject(new Error('offline')));
    await settle();
    expect(overlay.status).toBe('failed');

    overlay.destroy();
    await expect(destroyedWait).resolves.toBe(false);
  });
});

describe('ItemPreparations', () => {
  it('prepares an item once, and tells a later listener how far it is', async () => {
    const held = deferred();
    const prepare = vi.fn((_key: string, progress: LessonProgress) => {
      progress(0.3, '组件');
      return held.promise;
    });
    const items = new ItemPreparations(prepare);
    const later = vi.fn<LessonProgress>();

    const first = items.prepare('one');
    const second = items.prepare('one', later);
    held.resolve();
    await Promise.all([first, second]);

    expect(prepare).toHaveBeenCalledOnce();
    expect(later).toHaveBeenCalledWith(0.3, '组件');
    expect(items.has('one')).toBe(true);
  });

  it('forgets a preparing that failed, so it is tried again', async () => {
    let tries = 0;
    const items = new ItemPreparations(() => {
      tries += 1;
      return tries === 1 ? Promise.reject(new Error('offline')) : Promise.resolve();
    });

    await expect(items.prepare('one')).rejects.toThrow('offline');
    expect(items.has('one')).toBe(false);
    await items.prepare('one');

    expect(tries).toBe(2);
  });

  it('prepares the next item quietly a moment after one opens, in place of one asked for before', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const prepare = vi.fn((key: string) =>
      key === 'broken' ? Promise.reject(new Error('offline')) : Promise.resolve(),
    );
    const items = new ItemPreparations(prepare);

    items.ahead('two');
    items.ahead('three');
    vi.advanceTimersByTime(AHEAD_AFTER_MS - 1);
    expect(prepare).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(prepare.mock.calls.map(([key]) => key)).toEqual(['three']);

    items.ahead('three');
    items.ahead(null);
    items.ahead('broken');
    items.cancel();
    vi.advanceTimersByTime(AHEAD_AFTER_MS);
    expect(prepare).toHaveBeenCalledTimes(1);

    items.ahead('broken');
    vi.advanceTimersByTime(AHEAD_AFTER_MS);
    expect(prepare).toHaveBeenCalledTimes(2);
  });

  it('passes AbortSignal and aborts in-flight ahead/active preparations cleanly without forgetting finished ones', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const signals = new Map<string, AbortSignal>();
    const pending = new Map<string, Deferred>();
    const items = new ItemPreparations((key, _progress, signal) => {
      signals.set(key, signal);
      const d = deferred();
      pending.set(key, d);
      return d.promise;
    });

    // Completed item stays cached across cancel().
    const donePromise = items.prepare('done');
    pending.get('done')?.resolve();
    await donePromise;
    expect(items.has('done')).toBe(true);

    // In-flight ahead item is aborted by cancelAhead() and forgotten.
    items.ahead('next');
    vi.advanceTimersByTime(AHEAD_AFTER_MS);
    expect(signals.get('next')?.aborted).toBe(false);
    items.cancelAhead();
    expect(signals.get('next')?.aborted).toBe(true);
    expect(items.has('next')).toBe(false);
    expect(items.has('done')).toBe(true);

    // Promoted ahead item is kept by cancelAhead(), while cancel() aborts it.
    items.ahead('promoted');
    vi.advanceTimersByTime(AHEAD_AFTER_MS);
    const active = items.prepare('promoted');
    items.cancelAhead();
    expect(signals.get('promoted')?.aborted).toBe(false);

    items.cancel();
    expect(signals.get('promoted')?.aborted).toBe(true);
    expect(items.has('promoted')).toBe(false);
    pending.get('promoted')?.resolve();
    await active;
    expect(items.has('promoted')).toBe(false);
  });
});

describe('progress and fonts', () => {
  it('shares the progress equally among tasks run side by side', async () => {
    const told: Array<[number | null, string]> = [];
    const step =
      (fraction: number): PreparationTask =>
      (progress) => {
        progress(fraction, '');
        return Promise.resolve();
      };

    await runSharing([step(1), step(0.5)], (fraction, text) => {
      told.push([fraction, text]);
    });

    expect(told).toEqual([
      [0.5, ''],
      [0.75, ''],
    ]);
  });

  it('loads every declared face that covers basic Latin, and leaves faces for other scripts', async () => {
    const latin = new FontFace('Loading Test Latin', 'local("No Such Font")');
    const cjk = new FontFace('Loading Test CJK', 'local("No Such Font")', {
      unicodeRange: 'U+4E00-9FFF',
    });
    document.fonts.add(latin);
    document.fonts.add(cjk);
    try {
      await loadPageFonts();

      expect(latin.status).toBe('error');
      expect(cjk.status).toBe('unloaded');
    } finally {
      document.fonts.delete(latin);
      document.fonts.delete(cjk);
    }
  });
});

describe('how the loading curtain and wait pill look', () => {
  it('while it prepares, with how far it is', async () => {
    const loading = loadingScreen();
    const held = heldTask();
    void loading.cover([held.task]);
    held.report(0.4, '准备钢琴的声音');
    await vi.waitFor(() => {
      expect(loading.shown).toBe(true);
    });

    await expectNoAxeViolations(loading.element);
    await expectScreenshotsAtEverySize('loading-progress');
  });

  it('failed, with 再试一次', async () => {
    await useKeyboardFocusModality();
    const loading = loadingScreen();
    void loading.cover([() => Promise.reject(new Error('offline'))]);
    await vi.waitFor(() => {
      expect(partsOf(loading).button()?.textContent).toBe('再试一次');
    });

    await expectNoAxeViolations(loading.element);
    await expectScreenshotsAtEverySize('loading-failed');
  });

  it('mid-scene wait pill while loading, over a themed stage backdrop', async () => {
    const backdrop = themedStageBackdrop();
    const overlay = sceneWaitOverlay('lecture', backdrop);
    const held = deferred();
    const controller = new AbortController();
    void overlay.waitFor(() => held.promise, controller.signal);
    await vi.waitFor(() => {
      expect(overlay.status).toBe('loading');
    });

    await moveMouseOffPage();
    await expectNoAxeViolations(backdrop);
    await expectScreenshotsAtEverySize('scene-wait-loading');
    controller.abort();
  });

  it('mid-scene wait pill on failure, with retry button', async () => {
    const backdrop = themedStageBackdrop();
    const overlay = sceneWaitOverlay('lecture', backdrop);
    const failController = new AbortController();
    void overlay.waitFor(() => Promise.reject(new Error('offline')), failController.signal);
    await vi.waitFor(() => {
      expect(overlay.status).toBe('failed');
    });
    const retryButton = overlay.element.querySelector<HTMLButtonElement>('button.pl-scene-failed');
    expect(retryButton).not.toBeNull();
    if (retryButton) {
      expect(retryButton.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }

    await moveMouseOffPage();
    await expectNoAxeViolations(backdrop);
    await expectScreenshotsAtEverySize('scene-wait-failed');
    failController.abort();
  });
});
