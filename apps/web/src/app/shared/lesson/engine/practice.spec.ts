import { withReducedMotion } from '../../../../testing/reduced-motion';
import type { PartOutcome, PracticeProcess } from './practice';
import { closeLessons, openPractice, type OpenLesson } from './testing/open-lesson';
import { TestBench } from './testing/test-components';
import { testBook, testPractice } from './testing/test-lessons';

// The test practice's pages, one for each part: 1 with one answer (A),
// 2 with two points (x and y), 3 with one answer (C).

type Practice = OpenLesson<PracticeProcess>;

interface Submit {
  mode: string;
  ready: boolean;
  enabled: boolean;
}

interface PartItem {
  label: string;
  done: boolean;
  tick: boolean;
  mark: string | null;
}

function submitOf(practice: Practice): Submit {
  return practice.control('test-submit').last('submit.set') as Submit;
}

function partsOf(practice: Practice): { current: number; items: PartItem[] } {
  return practice.control('test-parts').last('parts.set') as {
    current: number;
    items: PartItem[];
  };
}

function answer(practice: Practice, value: string, item?: number): void {
  practice.press('test-answer', 'answer.given', item === undefined ? { value } : { item, value });
}

function hand(practice: Practice): void {
  practice.press('test-submit', 'submit.press');
}

/** The backend's result for a part: right when the points' answers all are. */
function outcome(points: Array<[string, boolean, string]>): PartOutcome {
  const scored = points.map(([id, right, correct]) => ({ id, right, correct }));
  const result = scored.every((point) => point.right) ? 'right' : 'wrong';
  return { result, points: scored };
}

/** Hands in all three pages: A right, x right and z wrong, nothing on the third. */
function handAll(practice: Practice): void {
  answer(practice, 'A');
  hand(practice);
  answer(practice, 'x', 0);
  answer(practice, 'z', 1);
  hand(practice);
  hand(practice);
}

/** The backend's results for handAll. */
function scoreAll(practice: Practice): void {
  practice.process.scored('1', outcome([['', true, 'A']]));
  practice.process.scored(
    '2',
    outcome([
      ['0', true, 'x'],
      ['1', false, 'y'],
    ]),
  );
  practice.process.scored('3', {
    result: 'none',
    points: [{ id: '', right: false, correct: 'C' }],
  });
}

function cardOf(practice: Practice): unknown {
  return practice.control('test-card').last('card.show');
}

withReducedMotion();
afterEach(closeLessons);

describe('a practice', () => {
  it('sends each part as it is handed in and shows nothing until the round is scored (AC8)', async () => {
    const practice = openPractice();
    expect(submitOf(practice)).toEqual({ mode: 'submit', ready: false, enabled: true });
    answer(practice, 'A');
    expect(submitOf(practice).ready).toBe(true);
    hand(practice);
    expect(practice.events).toEqual([{ type: 'submit', part: '1', answers: { '': 'A' } }]);
    expect(partsOf(practice).current).toBe(1);
    answer(practice, 'x', 0);
    expect(submitOf(practice).ready).toBe(false);
    answer(practice, 'z', 1);
    expect(submitOf(practice).ready).toBe(true);
    hand(practice);
    hand(practice);
    expect(practice.events.slice(1)).toEqual([
      { type: 'submit', part: '2', answers: { '0': 'x', '1': 'z' } },
      { type: 'submit', part: '3', answers: {} },
    ]);
    expect(submitOf(practice)).toEqual({ mode: 'score', ready: false, enabled: false });
    expect(practice.control('test-answer').last('answer.lock')).toBe(true);
    expect(practice.control('test-card').calls).toEqual([]);
    scoreAll(practice);
    expect(practice.control('test-answer').values('answer.reveal')).toEqual([
      { item: null, value: 'C' },
    ]);
    expect(partsOf(practice).items.map((item) => item.mark)).toEqual(['right', 'wrong', null]);
    expect(partsOf(practice).items.map((item) => item.tick)).toEqual([true, false, false]);
    await vi.waitFor(() => {
      expect(cardOf(practice)).toEqual({
        items: [
          { label: '1', state: 'right' },
          { label: '2', state: 'wrong' },
          { label: '3', state: 'none' },
        ],
      });
    });
    expect(practice.control('test-feedback').values('feedback.play')).toEqual([
      { kind: 'wrong' },
      { kind: 'some' },
    ]);
  });

  it('locks a page once it is handed in', () => {
    const practice = openPractice();
    answer(practice, 'A');
    hand(practice);
    practice.press('test-back', 'back.press');
    expect(partsOf(practice).current).toBe(0);
    expect(practice.control('test-answer').last('answer.lock')).toBe(true);
    expect(submitOf(practice)).toEqual({ mode: 'sent', ready: false, enabled: false });
    answer(practice, 'B');
    hand(practice);
    expect(practice.events).toHaveLength(1);
    practice.press('test-forward', 'forward.press');
    expect(partsOf(practice).current).toBe(1);
    expect(practice.control('test-answer').last('answer.lock')).toBe(false);
  });

  it('marks each answer of a scored page, and shows the right answer beside a wrong one', () => {
    const practice = openPractice();
    handAll(practice);
    scoreAll(practice);
    practice.press('test-parts', 'parts.pick', { index: 1 });
    const page = practice.control('test-answer');
    const checks = page.calls.filter((call) => call.command === 'answer.check');
    expect(checks.map((call) => [call.value, call.extra])).toEqual([
      [{ item: 0, value: 'x' }, true],
      [{ item: 1, value: 'z' }, false],
    ]);
    expect(page.values('answer.reveal')).toEqual([{ item: 1, value: 'y' }]);
  });

  it('starts a new round from a part picked on the card, with the parts not right blank again', async () => {
    const practice = openPractice();
    handAll(practice);
    scoreAll(practice);
    await vi.waitFor(() => {
      expect(cardOf(practice)).toBeDefined();
    });
    hand(practice);
    expect(practice.control('test-card').values('card.show')).toHaveLength(1);
    const drawn = practice.bench.count('test-answer');
    practice.press('test-card', 'card.pick', { index: 1 });
    expect(practice.bench.count('test-answer')).toBe(drawn + 1);
    expect(partsOf(practice).current).toBe(1);
    expect(submitOf(practice)).toEqual({ mode: 'submit', ready: false, enabled: true });
    expect(partsOf(practice).items.map((item) => item.done)).toEqual([false, false, false]);
    expect(practice.control('test-answer').values('answer.check')).toEqual([]);
    answer(practice, 'x', 0);
    answer(practice, 'y', 1);
    hand(practice);
    hand(practice);
    expect(practice.events.slice(3)).toEqual([
      { type: 'submit', part: '2', answers: { '0': 'x', '1': 'y' } },
      { type: 'submit', part: '3', answers: {} },
    ]);
  });

  it('opens at the part the page asks for, without the card', () => {
    const practice = openPractice({
      part: '2',
      submitted: true,
      results: { '1': 'right', '2': 'wrong', '3': 'none' },
    });
    expect(partsOf(practice).current).toBe(1);
    expect(practice.control('test-card').calls).toEqual([]);
  });

  it('opens a practice handed in before with the card over the first part not right', () => {
    const practice = openPractice({
      submitted: true,
      results: { '1': 'right', '2': 'wrong', '3': 'none' },
    });
    expect(partsOf(practice).current).toBe(1);
    expect(partsOf(practice).items.map((item) => item.tick)).toEqual([true, false, false]);
    expect(cardOf(practice)).toEqual({
      items: [
        { label: '1', state: 'right' },
        { label: '2', state: 'wrong' },
        { label: '3', state: 'none' },
      ],
    });
    practice.press('test-card', 'card.close');
    hand(practice);
    hand(practice);
    expect(practice.events.map((event) => (event.type === 'submit' ? event.part : ''))).toEqual([
      '2',
      '3',
    ]);
  });

  it('opens a practice whose every part was handed in blank with the card over its first part', () => {
    const practice = openPractice({
      submitted: true,
      results: { '1': 'none', '2': 'none', '3': 'none' },
    });
    expect(partsOf(practice).current).toBe(0);
    expect(cardOf(practice)).toEqual({
      items: [
        { label: '1', state: 'none' },
        { label: '2', state: 'none' },
        { label: '3', state: 'none' },
      ],
    });
  });

  it('opens a practice never handed in on its first part, without the card', () => {
    const practice = openPractice({ results: { '1': 'none', '2': 'none', '3': 'none' } });
    expect(partsOf(practice).current).toBe(0);
    expect(practice.control('test-card').calls).toEqual([]);
  });

  it('says so on the card when the network is down at the end of a round, and asks the page to send again', async () => {
    const practice = openPractice();
    practice.process.setOffline(true);
    handAll(practice);
    expect(cardOf(practice)).toEqual({ offline: true });
    expect(submitOf(practice).enabled).toBe(true);
    practice.press('test-card', 'card.retry');
    expect(practice.events.at(-1)).toEqual({ type: 'retry' });
    practice.press('test-card', 'card.close');
    practice.process.setOffline(false);
    practice.process.setOffline(true);
    expect(practice.control('test-card').values('card.show')).toHaveLength(1);
    hand(practice);
    expect(practice.control('test-card').values('card.show')).toHaveLength(2);
    practice.process.setOffline(false);
    scoreAll(practice);
    await vi.waitFor(() => {
      expect(cardOf(practice)).toMatchObject({ items: expect.any(Array) as unknown });
    });
  });

  it('lets a parent see every page with its answers locked and shown on asking, sending nothing (AC4)', () => {
    const practice = openPractice({ role: 'parent' });
    expect(practice.control('test-answer').last('answer.lock')).toBe(true);
    expect(submitOf(practice)).toEqual({ mode: 'reveal', ready: false, enabled: true });
    expect(practice.control('test-title').values('title.set')).toContainEqual({ preview: true });
    answer(practice, 'B');
    hand(practice);
    expect(practice.control('test-answer').values('answer.reveal')).toEqual([
      { item: null, value: 'A' },
    ]);
    expect(submitOf(practice).enabled).toBe(false);
    practice.press('test-forward', 'forward.press');
    expect(practice.control('test-answer').values('answer.reveal')).toEqual([
      { item: 0, value: 'x' },
      { item: 1, value: 'y' },
    ]);
    expect(practice.events).toEqual([]);
    expect(practice.control('test-card').calls).toEqual([]);
  });

  it('holds the book with the child’s progress until the round is scored', () => {
    const practice = openPractice({ book: testBook('new') });
    practice.process.setBook(testBook('done'));
    expect(practice.bench.count('test-title')).toBe(1);
    handAll(practice);
    expect(practice.bench.count('test-title')).toBe(1);
    scoreAll(practice);
    expect(practice.bench.count('test-title')).toBe(2);
  });

  it('orders scenes starting from the opening part in tiered preparation context', async () => {
    const bench = new TestBench();
    let seenContext: LessonPrepareContext | undefined;
    bench.registry.register('test-answer', {
      ...bench.registry.get('test-answer'),
      prepareInitial: (_input, progress, context) => {
        seenContext = context;
        progress(1, '');
        return Promise.resolve();
      },
    });

    const practice = openPractice(
      { part: '2', submitted: true, results: { '1': 'right', '2': 'wrong', '3': 'none' } },
      bench,
    );
    await practice.process.prepareInitial();

    expect(seenContext?.mode).toBe('practice');
    expect(seenContext?.startScene).toBe(1);
    expect(seenContext?.scenes.map((scene) => scene.index)).toEqual([1, 2, 0]);
  });

  it('shows 正在加载这一页… on slow page jump, retries on failure, and aborts cleanly on switch', async () => {
    const bench = new TestBench();
    let page2Tries = 0;
    let releasePage2: (() => void) | undefined;
    let page3Signal: AbortSignal | undefined;
    bench.registry.register('test-answer', {
      ...bench.registry.get('test-answer'),
      prepareScene: (_input, scene, _progress, context) => {
        if (scene.index === 1) {
          page2Tries += 1;
          if (page2Tries === 1) return Promise.reject(new Error('offline'));
          return new Promise<void>((resolve) => {
            releasePage2 = resolve;
          });
        }
        if (scene.index === 2) {
          page3Signal = context.signal;
          return new Promise<void>(() => undefined);
        }
        return Promise.resolve();
      },
    });

    const practice = openPractice({}, bench);
    practice.press('test-parts', 'parts.pick', { index: 1 });

    await vi.waitFor(() => {
      const btn = document.querySelector<HTMLButtonElement>('.pl-scene-failed');
      expect(btn?.textContent).toContain('没加载出来，点此重试');
      btn?.click();
    });
    await vi.waitFor(() => {
      expect(document.querySelector('.pl-scene-pill')?.textContent).toContain('正在加载这一页…');
    });

    releasePage2?.();
    await vi.waitFor(() => {
      expect(document.querySelector('.pl-scene-pill')).toBeNull();
    });

    // Jumping to page 3 and switching back aborts page 3's wait cleanly.
    practice.press('test-parts', 'parts.pick', { index: 2 });
    await vi.waitFor(() => {
      expect(document.querySelector('.pl-scene-pill')?.textContent).toContain('正在加载这一页…');
    });
    expect(page3Signal?.aborted).toBe(false);

    practice.press('test-parts', 'parts.pick', { index: 0 });
    expect(page3Signal?.aborted).toBe(true);
    await vi.waitFor(() => {
      expect(document.querySelector('.pl-scene-pill')).toBeNull();
    });
  });

  it('skips prepareScene on initial start and calls prepareScene when moving to subsequent pages', async () => {
    const bench = new TestBench();
    const preparedScenes: number[] = [];
    bench.registry.register('test-answer', {
      ...bench.registry.get('test-answer'),
      prepareScene: (_input, scene) => {
        preparedScenes.push(scene.index);
        return Promise.resolve();
      },
    });

    const practice = openPractice({}, bench);
    await vi.waitFor(() => {
      expect(submitOf(practice)).toEqual({ mode: 'submit', ready: false, enabled: true });
    });
    expect(preparedScenes).toEqual([]);

    practice.press('test-forward', 'forward.press');
    await vi.waitFor(() => {
      expect(preparedScenes).toEqual([1]);
    });

    practice.press('test-parts', 'parts.pick', { index: 2 });
    await vi.waitFor(() => {
      expect(preparedScenes).toEqual([1, 2]);
    });

    practice.press('test-back', 'back.press');
    await vi.waitFor(() => {
      expect(preparedScenes).toEqual([1, 2, 1]);
    });
  });

  it('handles unordered multi-solution set answers, treats empty arrays as unanswered, and reveals set arrays', () => {
    const setItem = {
      ...testPractice,
      params: {
        title: '多解练习',
        parts: [
          { tag: '1', answer: { set: ['11', '13'] } },
          {
            tag: '2',
            answer: {
              sets: [
                ['2', '6'],
                ['3', '4'],
              ],
            },
          },
        ],
      },
    };
    const practice = openPractice({ item: setItem });

    // Empty array keeps submit not ready and is omitted on hand-in.
    practice.press('test-answer', 'answer.given', { value: [] });
    expect(submitOf(practice).ready).toBe(false);

    // Non-empty array marks ready and submits as array.
    practice.press('test-answer', 'answer.given', { value: ['13', '11'] });
    expect(submitOf(practice).ready).toBe(true);
    // Clearing back to empty array removes the answer again.
    practice.press('test-answer', 'answer.given', { value: [] });
    expect(submitOf(practice).ready).toBe(false);
    practice.press('test-answer', 'answer.given', { value: ['11'] });
    hand(practice);
    hand(practice);

    expect(practice.events).toEqual([
      { type: 'submit', part: '1', answers: { '': ['11'] } },
      { type: 'submit', part: '2', answers: {} },
    ]);

    practice.process.scored('1', {
      result: 'wrong',
      points: [{ id: '', right: false, correct: ['11', '13'] }],
    });
    practice.process.scored('2', {
      result: 'none',
      points: [{ id: '', right: false, correct: ['2', '6'] }],
    });

    // Current page (part 2) reveals the first accepted set as string[].
    expect(practice.control('test-answer').values('answer.reveal')).toEqual([
      { item: null, value: ['2', '6'] },
    ]);
    // Switching back to part 1 reveals its set answer beside the wrong submission.
    practice.press('test-parts', 'parts.pick', { index: 0 });
    expect(practice.control('test-answer').values('answer.reveal')).toEqual([
      { item: null, value: ['11', '13'] },
    ]);

    // Parent preview reveals set answers directly from the item's accepted spec.
    const preview = openPractice({ item: setItem, role: 'parent' });
    hand(preview);
    expect(preview.control('test-answer').values('answer.reveal')).toEqual([
      { item: null, value: ['11', '13'] },
    ]);
    preview.press('test-forward', 'forward.press');
    expect(preview.control('test-answer').values('answer.reveal')).toEqual([
      { item: null, value: ['2', '6'] },
    ]);
  });
});
