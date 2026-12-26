import { render } from '@testing-library/angular';
import type { BookContentItem, PracticePartResult } from '@thinklet/contracts';
import { AHEAD_AFTER_MS } from '../engine';
import { TestBench } from '../engine/testing/test-components';
import {
  testLecture,
  testLectureWorkflow,
  testPractice,
  testPracticeWorkflow,
} from '../engine/testing/test-lessons';
import { TEST_THEME } from '../engine/testing/test-stage';
import type { LoadedLessonItem } from './lesson-book';
import { LessonPlayer, type LessonItemLoader } from './lesson-player';

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
  readonly reject: (error: Error) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function deferredSignal(): { readonly promise: Promise<void>; readonly resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}

function makeLoadedLecture(
  name: string,
  version: string,
  nextItem: BookContentItem | null = null,
): LoadedLessonItem {
  return {
    name,
    kind: 'lecture',
    v: version,
    payload: {
      item: testLecture,
      workflow: testLectureWorkflow,
      theme: TEST_THEME,
      files: `/api/books/book-1/items/${name}/files/`,
    },
    book: [{ no: '1', title: '第一单元', items: [{ name, kind: 'lecture', no: '1' }] }],
    located: {
      unit: {
        number: 1,
        title: '第一单元',
        free: true,
        locked: false,
        items: [{ name, kind: 'lecture', v: version, watched: false }],
      },
      item: { name, kind: 'lecture', v: version, watched: false },
      practiceIndex: 0,
      nextItem,
    },
    submitted: false,
  };
}

function makeLoadedPractice(
  name: string,
  version: string,
  results: Readonly<Record<string, PracticePartResult>> = { '1': 'none', '2': 'none', '3': 'none' },
): LoadedLessonItem {
  const parts = Object.entries(results).map(([tag, result]) => ({ tag, result }));
  return {
    name,
    kind: 'practice',
    v: version,
    payload: {
      item: testPractice,
      workflow: testPracticeWorkflow,
      theme: TEST_THEME,
      files: `/api/books/book-1/items/${name}/files/`,
    },
    book: [{ no: '1', title: '第一单元', items: [{ name, kind: 'practice', no: '1-1' }] }],
    located: {
      unit: {
        number: 1,
        title: '第一单元',
        free: true,
        locked: false,
        items: [{ name, kind: 'practice', v: version, submitted: false, parts }],
      },
      item: { name, kind: 'practice', v: version, submitted: false, parts },
      practiceIndex: 1,
      nextItem: null,
    },
    submitted: false,
    results,
  };
}

function createBench(): TestBench {
  const bench = new TestBench();
  bench.instant = true;
  vi.spyOn(bench.registry, 'warmIndex').mockResolvedValue();
  vi.spyOn(bench.registry, 'load').mockResolvedValue([]);
  return bench;
}

async function mountPlayer(options: {
  bench: TestBench;
  itemName: string;
  loadItem: LessonItemLoader;
  part?: string;
}) {
  const opened: string[] = [];
  const rendered = await render(LessonPlayer, {
    inputs: {
      viewer: 'child',
      scope: 'book-1',
      itemName: options.itemName,
      part: options.part,
      loadItem: options.loadItem,
      registry: options.bench.registry,
    },
    on: {
      opened: (item: LoadedLessonItem) => opened.push(item.name),
    },
  });
  return { ...rendered, opened };
}

function hangBackground(bgSignals: AbortSignal[]): Partial<LessonComponentDefinition> {
  return {
    prepareBackground: (_input, _progress, context) => {
      bgSignals.push(context.signal);
      return new Promise<void>(() => undefined);
    },
  };
}

function registerHeldAheadBoard(bench: TestBench, trackBackground = false) {
  const initialSignals: AbortSignal[] = [];
  const bgSignals: AbortSignal[] = [];
  const aheadHold = deferredSignal();
  let initialCount = 0;
  bench.registry.register('test-board', {
    ...bench.registry.get('test-board'),
    prepareInitial: (_input, progress, context) => {
      initialCount += 1;
      initialSignals.push(context.signal);
      progress(1, 'init');
      return initialCount === 2 ? aheadHold.promise : Promise.resolve();
    },
    ...(trackBackground ? hangBackground(bgSignals) : {}),
  });
  return {
    initialSignals,
    bgSignals,
    aheadHold,
    initialCount: () => initialCount,
  };
}

function registerStartSceneTracker(bench: TestBench, trackBackground = false) {
  const startScenes: number[] = [];
  const bgSignals: AbortSignal[] = [];
  // Register on test-submit (used only by practices) so lecture openings do not mix into counts.
  bench.registry.register('test-submit', {
    ...bench.registry.get('test-submit'),
    prepareInitial: (_input, progress, context) => {
      startScenes.push(context.startScene);
      progress(1, 'ready');
      return Promise.resolve();
    },
    ...(trackBackground ? hangBackground(bgSignals) : {}),
  });
  return { startScenes, bgSignals };
}

describe('LessonPlayer orchestration and cancellation', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('starts warmIndex concurrently with loadItem and swallows pre-warm failures so registry.load retries cleanly', async () => {
    const bench = new TestBench();
    bench.instant = true;
    const itemDeferred = deferred<LoadedLessonItem | null>();
    const warmIndexSpy = vi
      .spyOn(bench.registry, 'warmIndex')
      .mockRejectedValue(new Error('transient index error'));
    const loadSpy = vi.spyOn(bench.registry, 'load').mockResolvedValue([]);
    const loadItem = vi.fn<LessonItemLoader>(() => itemDeferred.promise);

    const { opened } = await mountPlayer({ bench, itemName: 'item-a', loadItem });

    // Both warmIndex and loadItem started before loadItem resolved.
    await vi.waitFor(() => {
      expect(loadItem).toHaveBeenCalledWith('item-a', { ahead: false });
      expect(warmIndexSpy).toHaveBeenCalledTimes(1);
    });
    expect(loadSpy).not.toHaveBeenCalled();

    itemDeferred.resolve(makeLoadedLecture('item-a', 'v1'));

    await vi.waitFor(() => {
      expect(opened).toEqual(['item-a']);
    });
    expect(loadSpy).toHaveBeenCalledTimes(1);
  });

  it('aborts the active item background preparation and any in-flight ahead preparation immediately on item switch', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const bench = createBench();
    const { bgSignals, initialSignals, aheadHold } = registerHeldAheadBoard(bench, true);

    const itemNext = makeLoadedLecture('item-next', 'v-next');
    const itemA = makeLoadedLecture('item-a', 'v1', itemNext.located.item);
    const itemB = makeLoadedLecture('item-b', 'v2');
    const itemBDeferred = deferred<LoadedLessonItem | null>();

    const loadItem = vi.fn<LessonItemLoader>((name) => {
      if (name === 'item-a') return Promise.resolve(itemA);
      if (name === 'item-next') return Promise.resolve(itemNext);
      if (name === 'item-b') return itemBDeferred.promise;
      return Promise.resolve(null);
    });

    const { fixture, opened } = await mountPlayer({ bench, itemName: 'item-a', loadItem });

    await vi.waitFor(() => {
      expect(opened).toEqual(['item-a']);
    });
    expect(bgSignals).toHaveLength(1);
    expect(bgSignals[0].aborted).toBe(false);

    // Advance past AHEAD_AFTER_MS so quiet ahead preparation for item-next starts.
    vi.advanceTimersByTime(AHEAD_AFTER_MS);
    await vi.waitFor(() => {
      expect(initialSignals).toHaveLength(2);
    });
    // Ahead preparation runs only prepareInitial, NEVER prepareBackground.
    expect(bgSignals).toHaveLength(1);
    expect(initialSignals[1].aborted).toBe(false);

    // Switching to item-b immediately aborts item-a's background work; once item-b's payload
    // resolves, its key is known and the stale ahead preparation for item-next is aborted.
    fixture.componentRef.setInput('itemName', 'item-b');
    fixture.detectChanges();

    await vi.waitFor(() => {
      expect(bgSignals[0].aborted).toBe(true);
    });

    itemBDeferred.resolve(itemB);
    await vi.waitFor(() => {
      expect(initialSignals[1].aborted).toBe(true);
    });

    aheadHold.resolve();
    await vi.waitFor(() => {
      expect(opened).toEqual(['item-a', 'item-b']);
    });
    expect(bgSignals).toHaveLength(2);
    expect(bgSignals[1].aborted).toBe(false);
  });

  it('joins an in-flight ahead preparation instead of aborting and restarting it when switching to that item', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const bench = createBench();
    const { initialSignals, aheadHold, initialCount } = registerHeldAheadBoard(bench);

    const itemNext = makeLoadedLecture('item-next', 'v-next');
    const itemA = makeLoadedLecture('item-a', 'v1', itemNext.located.item);
    const loadItem = vi.fn<LessonItemLoader>((name) =>
      Promise.resolve(name === 'item-a' ? itemA : itemNext),
    );

    const { fixture, opened } = await mountPlayer({ bench, itemName: 'item-a', loadItem });
    await vi.waitFor(() => expect(opened).toEqual(['item-a']));

    // Start quiet ahead preparation for item-next.
    vi.advanceTimersByTime(AHEAD_AFTER_MS);
    await vi.waitFor(() => expect(initialSignals).toHaveLength(2));
    expect(initialSignals[1].aborted).toBe(false);

    // Switching to item-next must join its in-flight ahead preparation without aborting or restarting it.
    fixture.componentRef.setInput('itemName', 'item-next');
    fixture.detectChanges();
    await vi.waitFor(() => expect(loadItem).toHaveBeenCalledWith('item-next', { ahead: false }));
    expect(initialSignals[1].aborted).toBe(false);
    expect(initialCount()).toBe(2);

    aheadHold.resolve();
    await vi.waitFor(() => expect(opened).toEqual(['item-a', 'item-next']));
    expect(initialCount()).toBe(2);
  });

  it('does not cache a skipped ahead preparation when loadItem returns null, so opening later prepares cleanly', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const bench = createBench();
    const loadSpy = vi.spyOn(bench.registry, 'load').mockResolvedValue([]);
    const prepareInitial = vi.fn((_input: unknown, progress: LessonProgress) => {
      progress(1, 'ok');
      return Promise.resolve();
    });
    bench.registry.register('test-board', {
      ...bench.registry.get('test-board'),
      prepareInitial,
    });

    const itemNext = makeLoadedLecture('item-next', 'v-next');
    const itemA = makeLoadedLecture('item-a', 'v1', itemNext.located.item);
    const loadItem = vi.fn<LessonItemLoader>((name, { ahead }) => {
      if (name === 'item-a') return Promise.resolve(itemA);
      if (name === 'item-next') return Promise.resolve(ahead ? null : itemNext);
      return Promise.resolve(null);
    });

    const { fixture, opened } = await mountPlayer({ bench, itemName: 'item-a', loadItem });
    await vi.waitFor(() => expect(opened).toEqual(['item-a']));
    expect(loadSpy).toHaveBeenCalledTimes(1);
    expect(prepareInitial).toHaveBeenCalledTimes(1);

    // Ahead preparation for item-next gets null from loadItem and must NOT cache done = true.
    vi.advanceTimersByTime(AHEAD_AFTER_MS);
    await vi.waitFor(() => expect(loadItem).toHaveBeenCalledWith('item-next', { ahead: true }));
    for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
    expect(loadSpy).toHaveBeenCalledTimes(1);

    // Opening item-next actively later must still load components and run prepareInitial.
    fixture.componentRef.setInput('itemName', 'item-next');
    fixture.detectChanges();
    await vi.waitFor(() => expect(opened).toEqual(['item-a', 'item-next']));
    expect(loadSpy).toHaveBeenCalledTimes(2);
    expect(prepareInitial).toHaveBeenCalledTimes(2);
  });

  it('passes the requested part to prepareInitial so startScene matches the requested part', async () => {
    const bench = createBench();
    const { startScenes } = registerStartSceneTracker(bench);

    const { opened } = await mountPlayer({
      bench,
      itemName: 'practice-1',
      part: '2',
      loadItem: () => Promise.resolve(makeLoadedPractice('practice-1', 'v1')),
    });

    await vi.waitFor(() => {
      expect(opened).toEqual(['practice-1']);
    });
    expect(startScenes).toEqual([1]);
  });

  it('re-prepares a practice when its effective starting part advances after progress updates', async () => {
    const bench = createBench();
    const { startScenes, bgSignals } = registerStartSceneTracker(bench, true);

    let practiceResults: Record<string, PracticePartResult> = {
      '1': 'none',
      '2': 'none',
      '3': 'none',
    };
    const lecture = makeLoadedLecture('lecture-1', 'v1');
    const loadItem = vi.fn<LessonItemLoader>((name) =>
      Promise.resolve(
        name === 'practice-1' ? makeLoadedPractice('practice-1', 'v1', practiceResults) : lecture,
      ),
    );

    const { fixture, opened } = await mountPlayer({ bench, itemName: 'practice-1', loadItem });
    await vi.waitFor(() => expect(opened).toEqual(['practice-1']));
    expect(startScenes).toEqual([0]);
    expect(bgSignals).toHaveLength(1);

    // Switch away before background finishes part 2.
    fixture.componentRef.setInput('itemName', 'lecture-1');
    fixture.detectChanges();
    await vi.waitFor(() => expect(opened).toEqual(['practice-1', 'lecture-1']));
    expect(bgSignals[0].aborted).toBe(true);

    // Update book progress so part 1 is right and effective start advances to part 2 (scene 1).
    practiceResults = { '1': 'right', '2': 'none', '3': 'none' };
    fixture.componentRef.setInput('itemName', 'practice-1');
    fixture.detectChanges();

    await vi.waitFor(() => expect(opened).toEqual(['practice-1', 'lecture-1', 'practice-1']));
    expect(startScenes).toEqual([0, 1]);
  });

  it('preloads a following practice under its effective starting part key so switching reuses it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const bench = createBench();
    const { startScenes } = registerStartSceneTracker(bench);

    const practiceNext = makeLoadedPractice('practice-1', 'v1', {
      '1': 'right',
      '2': 'none',
      '3': 'none',
    });
    const lecture = makeLoadedLecture('lecture-1', 'v1', practiceNext.located.item);
    const loadItem = vi.fn<LessonItemLoader>((name) =>
      Promise.resolve(name === 'lecture-1' ? lecture : practiceNext),
    );

    const { fixture, opened } = await mountPlayer({ bench, itemName: 'lecture-1', loadItem });
    await vi.waitFor(() => expect(opened).toEqual(['lecture-1']));

    // Quiet ahead preparation prepares practice-1 at effective start scene 1 (part 2).
    vi.advanceTimersByTime(AHEAD_AFTER_MS);
    await vi.waitFor(() => expect(startScenes).toEqual([1]));

    // Opening practice-1 without ?part= reuses the completed ahead preparation without re-running it.
    fixture.componentRef.setInput('itemName', 'practice-1');
    fixture.detectChanges();
    await vi.waitFor(() => expect(opened).toEqual(['lecture-1', 'practice-1']));
    expect(startScenes).toEqual([1]);
  });

  it('aborts the active item background preparation immediately when unmounted', async () => {
    const bench = createBench();
    let bgSignal: AbortSignal | undefined;
    bench.registry.register('test-board', {
      ...bench.registry.get('test-board'),
      prepareBackground: (_input, _progress, context) => {
        bgSignal = context.signal;
        return new Promise<void>(() => undefined);
      },
    });

    const { fixture, opened } = await mountPlayer({
      bench,
      itemName: 'item-a',
      loadItem: () => Promise.resolve(makeLoadedLecture('item-a', 'v1')),
    });

    await vi.waitFor(() => {
      expect(opened).toEqual(['item-a']);
    });
    expect(bgSignal?.aborted).toBe(false);

    fixture.destroy();
    expect(bgSignal?.aborted).toBe(true);
  });
});
