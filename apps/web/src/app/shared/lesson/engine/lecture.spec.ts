import { withReducedMotion } from '../../../../testing/reduced-motion';
import { LectureProcess } from './lecture';
import { itemComponents } from './lesson-check';
import { closeLessons, goOn, openLecture, type OpenLesson } from './testing/open-lesson';
import { TestBench } from './testing/test-components';
import { testBook, testLecture, testLectureWorkflow } from './testing/test-lessons';
import { TEST_THEME } from './testing/test-stage';

// The test lecture's scenes, in order: read, 甲, 乙, ask 乙, 丙; its
// parts: 读题, 甲, 乙, 丙.

type Lecture = OpenLesson<LectureProcess>;

interface Forward {
  enabled: boolean;
  ready: boolean;
  shown: boolean;
}

interface Parts {
  current: number;
  items: Array<{ label: string; enabled: boolean }>;
}

function forwardOf(lecture: Lecture): Forward {
  return lecture.control('test-forward').last('forward.set') as Forward;
}

function partsOf(lecture: Lecture): Parts {
  return lecture.control('test-parts').last('parts.set') as Parts;
}

function marksOf(lecture: Lecture): unknown[] {
  return lecture.control('test-board').marks;
}

function replayShown(lecture: Lecture): unknown {
  return lecture.control('test-restart').last('restart.set');
}

/** Whether the child cannot touch a control. */
function inert(lecture: Lecture, component: string): boolean {
  return lecture.control(component).element.closest('[inert]') !== null;
}

/** Goes on scene after scene until a part is on. */
async function reach(lecture: Lecture, part: number): Promise<void> {
  while (partsOf(lecture).current < part) await goOn(lecture);
}

/** Goes on to the scene that asks, and waits for the child's turn. */
async function toTheQuestion(lecture: Lecture): Promise<void> {
  await reach(lecture, 2);
  await goOn(lecture);
  await vi.waitFor(() => {
    expect(inert(lecture, 'test-answer')).toBe(false);
  });
}

/** Answers right, goes on to the last scene and waits for its end. */
async function toTheEnd(lecture: Lecture): Promise<void> {
  lecture.press('test-answer', 'answer.given', { value: '3' });
  await goOn(lecture);
  await vi.waitFor(() => {
    expect(replayShown(lecture)).toEqual({ shown: true });
  });
}

withReducedMotion();
afterEach(closeLessons);

describe('a lecture', () => {
  it('lights 下一幕 only once a scene is over', async () => {
    const lecture = openLecture();
    await vi.waitFor(() => {
      expect(lecture.bench.speaking).toBe(true);
    });
    expect(forwardOf(lecture)).toEqual({ enabled: true, ready: false, shown: true });
    expect(marksOf(lecture)).toEqual([]);
    lecture.bench.release();
    await vi.waitFor(() => {
      expect(forwardOf(lecture)).toEqual({ enabled: true, ready: true, shown: true });
    });
    expect(marksOf(lecture)).toEqual(['title']);
  });

  it('runs the rest of a scene at once when 下一幕 is pressed halfway, and goes on', async () => {
    const lecture = openLecture();
    await vi.waitFor(() => {
      expect(lecture.bench.speaking).toBe(true);
    });
    lecture.press('test-forward', 'forward.press');
    await vi.waitFor(() => {
      expect(partsOf(lecture).current).toBe(1);
    });
    const hurried = lecture.control('test-board').calls.find((call) => call.value === 'title');
    expect(hurried?.context).toMatchObject({ hurry: true });
    expect(marksOf(lecture)).toEqual(['title']);
    await vi.waitFor(() => {
      expect(lecture.bench.speaking).toBe(true);
    });
  });

  it('sets the stage back to how the scene before began, whenever 上一幕 is pressed', async () => {
    const lecture = openLecture();
    expect(lecture.control('test-back').last('back.set')).toEqual({ enabled: false });
    lecture.bench.instant = true;
    await reach(lecture, 2);
    await vi.waitFor(() => {
      expect(marksOf(lecture)).toEqual(['title', '甲', '乙']);
    });
    const said = lecture.control('test-narrator').values('narrate.say');
    expect(said).toEqual(['title', 'marks.0.line', 'marks.1.line']);
    lecture.bench.instant = false;
    lecture.press('test-back', 'back.press');
    expect(partsOf(lecture).current).toBe(1);
    expect(marksOf(lecture)).toEqual(['title']);
    await vi.waitFor(() => {
      expect(lecture.bench.speaking).toBe(true);
    });
    lecture.press('test-back', 'back.press');
    expect(partsOf(lecture).current).toBe(0);
    expect(marksOf(lecture)).toEqual([]);
    expect(lecture.control('test-back').last('back.set')).toEqual({ enabled: false });
  });

  it('holds 下一幕 and the parts after while the child is asked, and lets the child answer only then', async () => {
    const lecture = openLecture();
    expect(inert(lecture, 'test-answer')).toBe(true);
    lecture.bench.instant = true;
    await toTheQuestion(lecture);
    expect(forwardOf(lecture).enabled).toBe(false);
    expect(partsOf(lecture).items.map((item) => item.enabled)).toEqual([true, true, true, false]);
    expect(lecture.control('test-narrator').last('narrate.turn')).toBe(true);
    lecture.press('test-forward', 'forward.press');
    lecture.press('test-parts', 'parts.pick', { index: 3 });
    expect(partsOf(lecture).current).toBe(2);
    expect(inert(lecture, 'test-answer')).toBe(false);
    lecture.press('test-answer', 'answer.given', { value: '3' });
    await vi.waitFor(() => {
      expect(forwardOf(lecture).ready).toBe(true);
    });
    expect(lecture.control('test-answer').calls.at(-1)).toMatchObject({
      command: 'answer.check',
      value: { item: null, value: '3' },
      extra: true,
    });
    expect(marksOf(lecture)).toEqual(['title', '甲', '乙', 'right']);
    expect(inert(lecture, 'test-answer')).toBe(true);
    expect(partsOf(lecture).items.every((item) => item.enabled)).toBe(true);
  });

  it('gives a hint after a first wrong answer and shows the answer after a second', async () => {
    const lecture = openLecture();
    lecture.bench.instant = true;
    await toTheQuestion(lecture);
    lecture.press('test-answer', 'answer.given', { value: '1' });
    await vi.waitFor(() => {
      expect(lecture.control('test-answer').values('answer.clear')).toHaveLength(2);
    });
    expect(marksOf(lecture)).toEqual(['title', '甲', '乙', 'hint']);
    lecture.press('test-answer', 'answer.given', { value: '2' });
    await vi.waitFor(() => {
      expect(forwardOf(lecture).ready).toBe(true);
    });
    const answer = lecture.control('test-answer');
    const checks = answer.calls.filter((call) => call.command === 'answer.check');
    expect(answer.values('answer.demo')).toEqual([{ item: null, value: '3' }]);
    expect(checks.map((call) => call.extra)).toEqual([false, false, true]);
  });

  it('keeps the answer control interactive and wired to check, clear and demo when redrawn during a turn', async () => {
    const bench = new TestBench();
    bench.registry.register('test-answer', {
      ...bench.registry.get('test-answer'),
      fluid: false,
    });
    const baseStage = testLectureWorkflow.layouts['stage'];
    const workflow = {
      ...testLectureWorkflow,
      layouts: {
        stage: {
          ...baseStage,
          place: { ...baseStage.place, side: null, answer: 'answer' },
          regions: {
            ...baseStage.regions,
            side: { regions: ['answer'], flow: 'column' as const, fit: 'contain' as const },
          },
          variants: [
            {
              columns: ['auto', 'minmax(0, 1fr)', 'minmax(0, 1fr)'],
              rows: ['auto', 'minmax(0, 1fr)', 'auto'],
              areas: ['tabs title close', 'prev main side', 'foot foot next'],
            },
          ],
        },
      },
    };
    const lecture = openLecture({ workflow }, bench);
    bench.instant = true;
    await toTheQuestion(lecture);

    const beforeRedraw = lecture.control('test-answer');
    const stage = beforeRedraw.element.closest<HTMLElement>('.lx-stage');
    if (!stage) throw new Error('No stage found');
    const countBeforeResize = bench.count('test-answer');
    stage.style.width = '500px';

    await vi.waitFor(() => {
      expect(bench.count('test-answer')).toBeGreaterThan(countBeforeResize);
    });

    const redrawn = lecture.control('test-answer');
    expect(redrawn).not.toBe(beforeRedraw);
    expect(inert(lecture, 'test-answer')).toBe(false);

    // First wrong answer triggers check and clear on the redrawn instance.
    lecture.press('test-answer', 'answer.given', { value: '1' });
    await vi.waitFor(() => {
      expect(redrawn.values('answer.clear')).toHaveLength(1);
    });
    // Second wrong answer triggers check, clear, demo and final check on the redrawn instance.
    lecture.press('test-answer', 'answer.given', { value: '2' });
    await vi.waitFor(() => {
      expect(forwardOf(lecture).ready).toBe(true);
    });

    const checks = redrawn.calls.filter((call) => call.command === 'answer.check');
    expect(checks.map((call) => call.extra)).toEqual([false, false, true]);
    expect(redrawn.values('answer.demo')).toEqual([{ item: null, value: '3' }]);
    expect(beforeRedraw.calls.filter((call) => call.command === 'answer.check')).toEqual([]);
  });

  it('brings in the replay after the last scene and tells the page once that it was watched, and nothing else (AC7)', async () => {
    const lecture = openLecture();
    lecture.bench.instant = true;
    await toTheQuestion(lecture);
    await toTheEnd(lecture);
    expect(forwardOf(lecture).shown).toBe(false);
    expect(lecture.control('test-narrator').last('narrate.flag')).toBe('讲完了');
    expect(lecture.events).toEqual([{ type: 'watched' }]);
    lecture.press('test-restart', 'restart.press');
    expect(replayShown(lecture)).toEqual({ shown: false });
    expect(partsOf(lecture).current).toBe(0);
    await toTheQuestion(lecture);
    await toTheEnd(lecture);
    expect(lecture.events).toEqual([{ type: 'watched' }]);
  });

  it('never asks a parent: each turn shows its answer at once and nothing holds 下一幕 (AC4)', async () => {
    const lecture = openLecture({ role: 'parent' });
    lecture.bench.instant = true;
    expect(lecture.control('test-title').values('title.set')).toContainEqual({ preview: true });
    await reach(lecture, 3);
    await vi.waitFor(() => {
      expect(replayShown(lecture)).toEqual({ shown: true });
    });
    const demos = lecture.control('test-answer').values('answer.demo');
    const forward = lecture.control('test-forward').values('forward.set') as Forward[];
    expect(demos).toEqual([{ item: null, value: '3' }]);
    expect(forward.slice(0, -1).every((state) => state.enabled)).toBe(true);
    expect(lecture.events).toEqual([]);
  });

  it('tells the page the child closed it or picked another item', () => {
    const lecture = openLecture();
    lecture.press('test-leave', 'leave.press');
    lecture.press('test-parts', 'questions.pick', { id: 'other' });
    expect(lecture.events).toEqual([{ type: 'leave' }, { type: 'pick', item: 'other' }]);
  });

  it('draws what shows the book again when the page gives its progress, and only then', () => {
    const lecture = openLecture({ book: testBook('new') });
    expect(lecture.bench.count('test-title')).toBe(1);
    lecture.process.setBook(testBook('new'));
    expect(lecture.bench.count('test-title')).toBe(1);
    lecture.process.setBook(testBook('watched'));
    expect(lecture.bench.count('test-title')).toBe(2);
  });

  it('runs a workflow written only for the tests to its end, from a part picked (AC11)', async () => {
    const lecture = openLecture();
    lecture.bench.instant = true;
    lecture.press('test-parts', 'parts.pick', { index: 1 });
    expect(partsOf(lecture).current).toBe(1);
    await toTheQuestion(lecture);
    await toTheEnd(lecture);
    expect(marksOf(lecture)).toEqual(['甲', '乙', 'right', '丙']);
    expect(lecture.events).toEqual([{ type: 'watched' }]);
  });

  it('matches unordered set answers in await turns and demonstrates the first accepted set', async () => {
    const setLecture = {
      ...testLecture,
      params: {
        title: '集合作答',
        marks: [
          { id: '甲', line: '先画甲' },
          { id: '乙', line: '再画乙', answer: { set: ['11', '13'] } },
          { id: '丙', line: '最后画丙' },
        ],
      },
    };
    const lecture = openLecture({ item: setLecture });
    lecture.bench.instant = true;
    await toTheQuestion(lecture);

    // Partial set triggers hint and retry; reversed order succeeds.
    lecture.press('test-answer', 'answer.given', { value: ['11'] });
    await vi.waitFor(() => {
      expect(lecture.control('test-answer').values('answer.clear')).toHaveLength(2);
    });
    expect(marksOf(lecture)).toEqual(['title', '甲', '乙', 'hint']);

    lecture.press('test-answer', 'answer.given', { value: ['13', '11'] });
    await vi.waitFor(() => {
      expect(forwardOf(lecture).ready).toBe(true);
    });
    expect(lecture.control('test-answer').calls.at(-1)).toMatchObject({
      command: 'answer.check',
      value: { item: null, value: ['13', '11'] },
      extra: true,
    });

    // Parent preview demonstrates the canonical set array directly.
    const preview = openLecture({ item: setLecture, role: 'parent' });
    preview.bench.instant = true;
    await reach(preview, 3);
    await vi.waitFor(() => {
      expect(replayShown(preview)).toEqual({ shown: true });
    });
    expect(preview.control('test-answer').values('answer.demo')).toEqual([
      { item: null, value: ['11', '13'] },
    ]);
  });
});

describe('the check before a lecture opens', () => {
  it('names the components the item needs, each once', () => {
    expect(itemComponents(testLectureWorkflow, testLecture)).toEqual([
      'test-narrator',
      'test-board',
      'test-answer',
      'test-restart',
      'test-back',
      'test-forward',
      'test-parts',
      'test-leave',
      'test-title',
    ]);
  });

  it('keeps an item off the stage when a component it needs is not loaded', () => {
    const controls = { ...testLectureWorkflow.controls, board: { component: 'missing' } };
    const lecture = new LectureProcess({
      item: testLecture,
      workflow: { ...testLectureWorkflow, controls },
      theme: TEST_THEME,
      name: 'test-lecture',
      registry: new TestBench().registry,
    });
    expect(lecture.problems.join('；')).toContain('missing');
    expect(() => {
      lecture.start(document.createElement('div'));
    }).toThrow(/这道题打不开/);
  });
});

describe('mid-scene on-demand preparation', () => {
  async function openWithSceneWait(
    prepareScene: NonNullable<LessonComponentDefinition['prepareScene']>,
  ): Promise<Lecture> {
    const bench = new TestBench();
    bench.instant = true;
    bench.registry.register('test-board', { ...bench.registry.get('test-board'), prepareScene });
    const lecture = openLecture({}, bench);
    await vi.waitFor(() => {
      expect(forwardOf(lecture).ready).toBe(true);
    });
    return lecture;
  }

  it('shows 正在加载这一幕… when a jumped scene waits > 350ms, then hides and plays once ready', async () => {
    let releaseScene1: (() => void) | undefined;
    const lecture = await openWithSceneWait((_input, scene) =>
      scene.index === 1
        ? new Promise<void>((resolve) => {
            releaseScene1 = resolve;
          })
        : Promise.resolve(),
    );

    lecture.press('test-parts', 'parts.pick', { index: 1 });
    expect(partsOf(lecture).current).toBe(1);

    await vi.waitFor(() => {
      expect(document.querySelector('.pl-scene-pill')?.textContent).toContain('正在加载这一幕…');
    });
    expect(marksOf(lecture)).toEqual(['title']);

    releaseScene1?.();
    await vi.waitFor(() => {
      expect(marksOf(lecture)).toEqual(['title', '甲']);
    });
    expect(document.querySelector('.pl-scene-pill')).toBeNull();
  });

  it('shows 没加载出来，点此重试 when prepareScene fails, and recovers on retry click', async () => {
    let attempts = 0;
    const lecture = await openWithSceneWait((_input, scene) => {
      if (scene.index !== 1) return Promise.resolve();
      attempts += 1;
      return attempts === 1 ? Promise.reject(new Error('offline')) : Promise.resolve();
    });

    lecture.press('test-parts', 'parts.pick', { index: 1 });
    const retryButton = await vi.waitFor(() => {
      const button = document.querySelector<HTMLButtonElement>('button.pl-scene-failed');
      expect(button?.textContent).toContain('没加载出来，点此重试');
      return button;
    });

    retryButton?.click();
    await vi.waitFor(() => {
      expect(marksOf(lecture)).toEqual(['title', '甲']);
    });
    expect(attempts).toBe(2);
    expect(document.querySelector('.pl-scene-pill')).toBeNull();
    expect(lecture.events).toEqual([]);
  });

  it('aborts an in-flight prepareScene cleanly when switching to another scene mid-wait', async () => {
    let scene1Signal: AbortSignal | undefined;
    const lecture = await openWithSceneWait((_input, scene, _progress, context) => {
      if (scene.index !== 1) return Promise.resolve();
      scene1Signal = context.signal;
      return new Promise<void>(() => undefined);
    });

    lecture.press('test-parts', 'parts.pick', { index: 1 });
    await vi.waitFor(() => {
      expect(document.querySelector('.pl-scene-pill')?.textContent).toContain('正在加载这一幕…');
    });
    expect(scene1Signal?.aborted).toBe(false);

    // Navigation controls stay responsive; going back cancels scene 1's wait cleanly.
    lecture.press('test-back', 'back.press');
    expect(scene1Signal?.aborted).toBe(true);
    expect(partsOf(lecture).current).toBe(0);
    await vi.waitFor(() => {
      expect(document.querySelector('.pl-scene-pill')).toBeNull();
    });
    expect(lecture.events).toEqual([]);
  });

  it('skips prepareScene on initial start while running prepareBackground, and calls prepareScene on subsequent moves', async () => {
    const bench = new TestBench();
    bench.instant = true;
    const preparedScenes: number[] = [];
    const bgStarted = vi.fn(() => Promise.resolve());
    bench.registry.register('test-board', {
      ...bench.registry.get('test-board'),
      prepareBackground: bgStarted,
      prepareScene: (_input, scene) => {
        preparedScenes.push(scene.index);
        return Promise.resolve();
      },
    });

    const lecture = openLecture({}, bench);
    await vi.waitFor(() => {
      expect(forwardOf(lecture).ready).toBe(true);
    });
    // Initial scene 0 must play immediately without invoking prepareScene; background prefetch starts on mount.
    expect(bgStarted).toHaveBeenCalledOnce();
    expect(preparedScenes).toEqual([]);

    // Moving to subsequent scenes via next, jump, and back invokes prepareScene.
    await goOn(lecture);
    expect(preparedScenes).toEqual([1]);

    lecture.press('test-parts', 'parts.pick', { index: 2 });
    await vi.waitFor(() => {
      expect(preparedScenes).toEqual([1, 2]);
    });

    lecture.press('test-back', 'back.press');
    await vi.waitFor(() => {
      expect(preparedScenes).toEqual([1, 2, 1]);
    });
  });
});
