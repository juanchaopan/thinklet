import { userEvent } from 'vitest/browser';
import { expectNoAxeViolations } from '../../../../testing/accessibility';
import { expectScreenshotsAtEverySize } from '../../../../testing/screenshots';
import {
  AHEAD_AFTER_MS,
  COVER_AFTER_MS,
  ItemPreparations,
  LoadingScreen,
  loadPageFonts,
  runSharing,
  type PreparationTask,
} from './loading';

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

function loadingScreen(report?: (error: unknown) => void): LoadingScreen {
  screen = new LoadingScreen(document.body, report);
  return screen;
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
    button: () => loading.element.querySelector<HTMLButtonElement>('.pl-start'),
    buttons: () => [...loading.element.querySelectorAll<HTMLButtonElement>('.pl-start')],
    press: async () => {
      await userEvent.click(part('.pl-start'));
    },
  };
}

/** Lets the promises that are ready run. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

afterEach(() => {
  screen?.destroy();
  screen = undefined;
});

describe('the loading screen of the first item', () => {
  it('shows how far it is, then 开始, whose tap starts the item', async () => {
    const loading = loadingScreen();
    const parts = partsOf(loading);
    const first = heldTask();
    const second = heldTask();
    const start = vi.fn<() => void>();

    const opened = loading.open([first.task, second.task], start);
    expect(loading.shown).toBe(true);
    expect(parts.title()).toBe('正在准备这道题');
    expect(parts.fill().classList.contains('pl-unknown')).toBe(true);

    first.report(0.5, '准备钢琴');
    expect(parts.bar().getAttribute('aria-valuenow')).toBe('25');
    expect(parts.note()).toBe('准备钢琴');
    second.report(null, '读题目');
    expect(parts.note()).toBe('读题目');

    first.done.resolve();
    second.done.resolve();
    await vi.waitFor(() => {
      expect(parts.button()?.textContent).toBe('开始');
    });
    expect(parts.title()).toBe('准备好了');
    expect(parts.bar().getAttribute('aria-valuenow')).toBe('100');
    expect(document.activeElement).toBe(parts.button());
    expect(start).not.toHaveBeenCalled();

    await userEvent.keyboard('{Enter}');
    await opened;
    expect(start).toHaveBeenCalledOnce();
    expect(loading.shown).toBe(false);
  });

  it('offers 再试一次 when preparing fails, and starts once a try succeeds', async () => {
    const report = vi.fn<(error: unknown) => void>();
    const loading = loadingScreen(report);
    const parts = partsOf(loading);
    let tries = 0;
    const flaky: PreparationTask = () => {
      tries += 1;
      return tries === 1 ? Promise.reject(new Error('offline')) : Promise.resolve();
    };
    const start = vi.fn<() => void>();

    const opened = loading.open([flaky], start);
    await vi.waitFor(() => {
      expect(parts.button()?.textContent).toBe('再试一次');
    });
    expect(parts.title()).toBe('没有准备好');
    expect(parts.note()).toBe('网络可能断了，请再试一次');
    expect(report).toHaveBeenCalledWith(new Error('offline'));

    await parts.press();
    await vi.waitFor(() => {
      expect(parts.button()?.textContent).toBe('开始');
    });
    expect(tries).toBe(2);
    await parts.press();
    await opened;
    expect(start).toHaveBeenCalledOnce();
  });

  it('cancels a superseded open() without duplicating 开始 buttons or letting stale failures show', async () => {
    const report = vi.fn<(error: unknown) => void>();
    const loading = loadingScreen(report);
    const parts = partsOf(loading);
    const stale = heldTask();
    const fresh = heldTask();
    const staleStart = vi.fn<() => void>();
    const freshStart = vi.fn<() => void>();

    const firstOpen = loading.open([stale.task], staleStart);
    const secondOpen = loading.open([fresh.task], freshStart);
    await firstOpen;

    // Stale progress and failure must not mutate the screen or invoke report.
    stale.report(0.9, '旧任务');
    expect(parts.note()).toBe('');
    stale.done.reject(new Error('stale failure'));
    await settle();
    expect(report).not.toHaveBeenCalled();
    expect(parts.title()).toBe('正在准备这道题');

    fresh.done.resolve();
    await vi.waitFor(() => {
      expect(parts.buttons()).toHaveLength(1);
    });
    expect(parts.button()?.textContent).toBe('开始');
    await parts.press();
    await secondOpen;
    expect(staleStart).not.toHaveBeenCalled();
    expect(freshStart).toHaveBeenCalledOnce();
  });
});

describe('the loading screen of a later item', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });

  it('does not come when the item is prepared within a moment, and needs no 开始', async () => {
    const loading = loadingScreen();
    const quick = heldTask();

    const covered = loading.cover(quick.task);
    vi.advanceTimersByTime(COVER_AFTER_MS - 10);
    quick.done.resolve();
    await covered;
    vi.advanceTimersByTime(100);

    expect(loading.shown).toBe(false);
    expect(partsOf(loading).button()).toBeNull();
  });

  it('comes back over the stage when preparing takes longer, and goes by itself when done', async () => {
    const loading = loadingScreen();
    const slow = heldTask();

    const covered = loading.cover(slow.task);
    vi.advanceTimersByTime(COVER_AFTER_MS);
    expect(loading.shown).toBe(true);
    slow.report(0.4, '准备录音');
    expect(partsOf(loading).bar().getAttribute('aria-valuenow')).toBe('40');

    slow.done.resolve();
    await covered;
    expect(loading.shown).toBe(false);
    expect(partsOf(loading).button()).toBeNull();
  });

  it('shows at once when preparing fails, and goes once a try succeeds', async () => {
    const loading = loadingScreen();
    let tries = 0;
    const flaky: PreparationTask = () => {
      tries += 1;
      return tries === 1 ? Promise.reject(new Error('offline')) : Promise.resolve();
    };

    const covered = loading.cover(flaky);
    await settle();
    expect(loading.shown).toBe(true);
    partsOf(loading).button()?.click();
    await covered;

    expect(loading.shown).toBe(false);
    expect(tries).toBe(2);
  });

  it('cancels a superseded cover() timer and ignores stale failures after a newer item succeeds', async () => {
    const report = vi.fn<(error: unknown) => void>();
    const loading = loadingScreen(report);
    const slow = heldTask();
    const fast = heldTask();

    const first = loading.cover(slow.task);
    vi.advanceTimersByTime(COVER_AFTER_MS - 50);

    const second = loading.cover(fast.task);
    await first;
    fast.done.resolve();
    await second;

    // Advancing past the superseded timer and rejecting the stale task must leave the stage uncovered.
    vi.advanceTimersByTime(COVER_AFTER_MS);
    slow.done.reject(new Error('stale cover failed'));
    await settle();

    expect(loading.shown).toBe(false);
    expect(report).not.toHaveBeenCalled();
    expect(partsOf(loading).button()).toBeNull();
  });

  it('clears the pending cover timer and ignores rejections after destroy()', async () => {
    const report = vi.fn<(error: unknown) => void>();
    const loading = loadingScreen(report);
    const slow = heldTask();

    const covered = loading.cover(slow.task);
    loading.destroy();
    await covered;

    vi.advanceTimersByTime(COVER_AFTER_MS + 100);
    slow.done.reject(new Error('late rejection'));
    await settle();

    expect(loading.shown).toBe(false);
    expect(report).not.toHaveBeenCalled();
  });
});

describe('preparing items', () => {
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

describe('how the loading screen looks', () => {
  it('while it prepares, with how far it is', async () => {
    const loading = loadingScreen();
    const held = heldTask();
    void loading.open([held.task], () => undefined);
    held.report(0.4, '准备钢琴的声音');

    await expectNoAxeViolations(loading.element);
    await expectScreenshotsAtEverySize('loading-progress');
  });

  it('ready, with 开始', async () => {
    const loading = loadingScreen();
    void loading.open([() => Promise.resolve()], () => undefined);
    await vi.waitFor(() => {
      expect(partsOf(loading).button()).not.toBeNull();
    });

    await expectNoAxeViolations(loading.element);
    await expectScreenshotsAtEverySize('loading-ready');
  });

  it('failed, with 再试一次', async () => {
    const loading = loadingScreen();
    void loading.open([() => Promise.reject(new Error('offline'))], () => undefined);
    await vi.waitFor(() => {
      expect(partsOf(loading).button()?.textContent).toBe('再试一次');
    });

    await expectNoAxeViolations(loading.element);
    await expectScreenshotsAtEverySize('loading-failed');
  });
});
