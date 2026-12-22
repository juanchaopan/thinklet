import type { Step, WorkflowFile } from '@thinklet/contracts';
import { withReducedMotion } from '../../../../testing/reduced-motion';
import { createProcess, LectureProcess, PracticeProcess } from './index';
import { closeLessons, goOn, openLecture, type OpenLesson } from './testing/open-lesson';
import { TestBench } from './testing/test-components';
import {
  testLecture,
  testLectureWorkflow,
  testPractice,
  testPracticeWorkflow,
} from './testing/test-lessons';
import { TEST_THEME } from './testing/test-stage';

// What a lecture and a practice share: preparing, the steps of a scene,
// going back to where a value came up, and what the page hears.

/** The test lecture with other steps in its first scene. */
function withRead(steps: Step[]): WorkflowFile {
  const read = { title: '读题', layout: 'stage', steps };
  return { ...testLectureWorkflow, scenes: { ...testLectureWorkflow.scenes, read } };
}

function partOf(lecture: OpenLesson<LectureProcess>): unknown {
  return (lecture.control('test-parts').last('parts.set') as { current: number }).current;
}

withReducedMotion();
afterEach(closeLessons);

describe('a course', () => {
  it('lets each component prepare what its inputs name, each set of inputs once', async () => {
    const bench = new TestBench();
    const lecture = createProcess('lecture', {
      item: testLecture,
      workflow: testLectureWorkflow,
      theme: TEST_THEME,
      name: 'test-lecture',
      registry: bench.registry,
    });
    const progress: Array<[number | null, string]> = [];
    await lecture.prepare((fraction, text) => progress.push([fraction, text]));
    expect(lecture).toBeInstanceOf(LectureProcess);
    expect(bench.prepared).toEqual([{ title: '画一画' }]);
    expect(progress).toEqual([[1, 'board']]);
  });

  it('is ready at once when nothing it shows needs preparing', async () => {
    const practice = createProcess('practice', {
      item: testPractice,
      workflow: testPracticeWorkflow,
      theme: TEST_THEME,
      name: 'test-practice',
      registry: new TestBench().registry,
      role: 'parent',
    });
    const progress: Array<[number | null, string]> = [];
    await practice.prepare((fraction, text) => progress.push([fraction, text]));
    expect(practice).toBeInstanceOf(PracticeProcess);
    expect(progress).toEqual([[1, '']]);
  });

  it('goes back to the scene where a value came up when a control asks', async () => {
    const lecture = openLecture();
    lecture.bench.instant = true;
    while (partOf(lecture) !== 2) await goOn(lecture);
    lecture.press('test-board', 'go.origin', { ref: 'marks.0.line' });
    expect(partOf(lecture)).toBe(1);
    expect(lecture.control('test-board').marks).toEqual(['title']);
    lecture.press('test-board', 'go.origin', { ref: 'nowhere' });
    expect(partOf(lecture)).toBe(1);
  });

  it('hands a command the place on screen it is reached from', async () => {
    const lecture = openLecture({
      workflow: withRead([
        { do: { control: 'board', call: 'show.mark', with: 'from', from: 'answer' } },
      ]),
    });
    await vi.waitFor(() => {
      expect(lecture.control('test-board').marks).toEqual(['from']);
    });
    const [call] = lecture.control('test-board').calls;
    expect(call?.context).toMatchObject({
      hurry: false,
      ref: null,
      from: { left: expect.any(Number) as unknown, width: expect.any(Number) as unknown },
    });
  });

  it('tells the page what went wrong on stage', async () => {
    const workflow = withRead([{ do: { control: 'board', call: 'show.fail' } }]);
    const lecture = openLecture({ workflow });
    await vi.waitFor(() => {
      expect(lecture.events).toEqual([{ type: 'problem', text: '画不出来' }]);
    });
  });

  it('stops telling a listener that stopped listening, and takes its stage away when closed', () => {
    const lecture = openLecture();
    const heard: unknown[] = [];
    const stop = lecture.process.on((event) => heard.push(event));
    stop();
    lecture.press('test-leave', 'leave.press');
    expect(heard).toEqual([]);
    const control = lecture.control('test-board');
    lecture.process.destroy();
    expect(control.element.isConnected).toBe(false);
    lecture.press('test-leave', 'leave.press');
    expect(lecture.events).toEqual([{ type: 'leave' }]);
  });
});

describe('tiered preparation contract', () => {
  it('extracts generic scene plans across start, steps, together, await, leave and when with resolved refs', async () => {
    const bench = new TestBench();
    let boardContext: LessonPrepareContext | undefined;
    let helperContext: LessonPrepareContext | undefined;
    let helperInput: unknown = 'sentinel';

    // Register a non-drawn helper component via transitive needs of test-board.
    bench.registry.register('test-helper', {
      prepareInitial: (input, progress, context) => {
        helperInput = input;
        helperContext = context;
        progress(1, 'helper');
        return Promise.resolve();
      },
    });
    bench.registry.register('test-board', {
      ...bench.registry.get('test-board'),
      prepareInitial: (_input, progress, context) => {
        boardContext = context;
        progress(1, 'board-tiered');
        return Promise.resolve();
      },
    });
    vi.spyOn(bench.registry, 'needsOf').mockImplementation((name) =>
      name === 'test-board' ? ['test-helper'] : [],
    );

    const baseRead = testLectureWorkflow.scenes['read'];
    const workflow: WorkflowFile = {
      ...testLectureWorkflow,
      params: { ...testLectureWorkflow.params, extra: { type: 'text' } },
      scenes: {
        ...testLectureWorkflow.scenes,
        read: {
          ...baseRead,
          steps: [
            ...(baseRead.steps ?? []),
            {
              do: { control: 'board', call: 'show.mark', with: 'skipped' },
              when: { has: '$extra' },
            },
          ],
          leave: [{ do: { control: 'board', call: 'show.mark', with: 'leaving' } }],
        },
      },
    };

    const lecture = createProcess('lecture', {
      item: testLecture,
      workflow,
      theme: TEST_THEME,
      name: 'test-lecture',
      registry: bench.registry,
    });
    expect(lecture.problems).toEqual([]);
    await lecture.prepareInitial();

    expect(helperInput).toBeUndefined();
    expect(boardContext).toBeDefined();
    expect(helperContext).toBeDefined();
    if (!boardContext || !helperContext) return;
    expect(boardContext.mode).toBe('lecture');
    expect(boardContext.role).toBe('child');
    expect(boardContext.startScene).toBe(0);
    // Board's scene 0 sees its own steps and leave step, excluding the false `when` step and narrator calls.
    expect(boardContext.scenes[0]).toEqual({
      index: 0,
      calls: [
        { call: 'show.mark', value: 'title', ref: null },
        { call: 'show.mark', value: 'leaving', ref: null },
      ],
    });
    // Board's scene 3 (ask) includes both await.right and await.wrong[].steps calls.
    expect(boardContext.scenes[3]).toEqual({
      index: 3,
      calls: [
        { call: 'show.mark', value: 'right', ref: null },
        { call: 'show.mark', value: 'hint', ref: null },
      ],
    });
    // Transitive `needs` helper sees all controls' calls including resolved ref paths inside `together`.
    expect(helperContext.scenes[0].calls).toEqual([
      { call: 'narrate.say', value: '画一画', ref: 'title' },
      { call: 'show.mark', value: 'title', ref: null },
      { call: 'show.mark', value: 'leaving', ref: null },
    ]);
    expect(helperContext.scenes[1].calls).toEqual([
      { call: 'narrate.say', value: '先画甲', ref: 'marks.0.line' },
      { call: 'show.mark', value: '甲', ref: 'marks.0.id' },
    ]);
    // Scene 3 (ask) records `answer.demo` for the awaited control so transitive needs (e.g. piano) detect it.
    expect(helperContext.scenes[3].calls).toContainEqual({
      call: 'answer.demo',
      value: undefined,
      ref: null,
    });
  });

  it('records answer.demo in LessonScenePlan.calls for the awaited control itself', async () => {
    const bench = new TestBench();
    let answerContext: LessonPrepareContext | undefined;
    bench.registry.register('test-answer', {
      ...bench.registry.get('test-answer'),
      prepareInitial: (_input, progress, context) => {
        answerContext = context;
        progress(1, '');
        return Promise.resolve();
      },
    });

    const lecture = createProcess('lecture', {
      item: testLecture,
      workflow: testLectureWorkflow,
      theme: TEST_THEME,
      name: 'test-lecture',
      registry: bench.registry,
    });
    await lecture.prepareInitial();

    expect(answerContext?.scenes[3].calls).toEqual([
      { call: 'answer.demo', value: undefined, ref: null },
    ]);
  });

  it('skips legacy preload/prepare when a component implements tiered hooks, while keeping legacy components working', async () => {
    const bench = new TestBench();
    const legacyPreload = vi.fn((progress: LessonProgress) => {
      progress(1, 'legacy-font');
      return Promise.resolve();
    });
    const skippedPreload = vi.fn(() => Promise.resolve());
    const skippedPrepare = vi.fn(() => Promise.resolve());
    const bgHook = vi.fn(() => Promise.resolve());

    bench.registry.register('test-legacy-font', { preload: legacyPreload });
    bench.registry.register('test-tiered-only-bg', {
      preload: skippedPreload,
      prepare: skippedPrepare,
      prepareBackground: bgHook,
    });
    vi.spyOn(bench.registry, 'needsOf').mockImplementation((name) =>
      name === 'test-board' ? ['test-legacy-font', 'test-tiered-only-bg'] : [],
    );

    const lecture = createProcess('lecture', {
      item: testLecture,
      workflow: testLectureWorkflow,
      theme: TEST_THEME,
      name: 'test-lecture',
      registry: bench.registry,
    });
    await lecture.prepareInitial();

    // Legacy preload on transitive need and legacy prepare on test-board both ran.
    expect(legacyPreload).toHaveBeenCalledOnce();
    expect(bench.prepared).toEqual([{ title: '画一画' }]);
    // Component with tiered `prepareBackground` did NOT run legacy preload/prepare or block initial.
    expect(skippedPreload).not.toHaveBeenCalled();
    expect(skippedPrepare).not.toHaveBeenCalled();
    expect(bgHook).not.toHaveBeenCalled();
  });

  it('starts prepareBackground on start(), aborts its signal on destroy(), and swallows background errors', async () => {
    const bench = new TestBench();
    let helperSignal: AbortSignal | undefined;
    const bgControl = vi.fn(() => Promise.reject(new Error('background network failed')));
    const bgHelper = vi.fn(
      (_input: unknown, _progress: LessonProgress, context: LessonPrepareContext) => {
        helperSignal = context.signal;
        return new Promise<void>(() => undefined);
      },
    );

    bench.registry.register('test-helper', { prepareBackground: bgHelper });
    bench.registry.register('test-board', {
      ...bench.registry.get('test-board'),
      prepareBackground: bgControl,
    });
    vi.spyOn(bench.registry, 'needsOf').mockImplementation((name) =>
      name === 'test-board' ? ['test-helper'] : [],
    );

    const lecture = openLecture({}, bench);
    expect(bgControl).toHaveBeenCalledOnce();
    expect(bgHelper).toHaveBeenCalledOnce();
    expect(helperSignal?.aborted).toBe(false);

    // Wait a tick for the rejected background promise to settle; it must not emit a fatal problem.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(lecture.events).toEqual([]);

    lecture.process.destroy();
    expect(helperSignal?.aborted).toBe(true);
  });

  it('rejects prepareInitial immediately when given an already-aborted AbortSignal', async () => {
    const bench = new TestBench();
    const lecture = createProcess('lecture', {
      item: testLecture,
      workflow: testLectureWorkflow,
      theme: TEST_THEME,
      name: 'test-lecture',
      registry: bench.registry,
    });
    const controller = new AbortController();
    controller.abort();

    await expect(lecture.prepareInitial(undefined, controller.signal)).rejects.toThrow();
    expect(bench.prepared).toEqual([]);
  });
});
