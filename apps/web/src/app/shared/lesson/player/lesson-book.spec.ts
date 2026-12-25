import type {
  BookContentsResponse,
  BookContentUnit,
  LessonItemResponse,
} from '@thinklet/contracts';
import {
  effectiveStartPart,
  exitFullscreenSafely,
  itemFileAddress,
  lessonPageTitle,
  loadVersionedLessonItem,
  locateBookItem,
  practiceResultsMap,
  requestFullscreenSafely,
  toBookUnits,
} from './lesson-book';

const V1 = 'a'.repeat(64);
const V2 = 'b'.repeat(64);

const UNITS: readonly BookContentUnit[] = [
  {
    number: 1,
    title: '判断拍号',
    free: true,
    locked: false,
    items: [
      { name: 'rhythm-intro', kind: 'lecture', v: V1, watched: true },
      {
        name: 'rhythm-practice-1',
        kind: 'practice',
        v: V1,
        submitted: true,
        parts: [
          { tag: '(a)', result: 'right' },
          { tag: '(b)', result: 'wrong' },
          { tag: '(c)', result: 'none' },
        ],
      },
      {
        name: 'rhythm-practice-2',
        kind: 'practice',
        v: V1,
        submitted: false,
        parts: [
          { tag: '(a)', result: 'none' },
          { tag: '(b)', result: 'none' },
        ],
      },
    ],
  },
  {
    number: 2,
    title: '单拍子改写',
    free: true,
    locked: false,
    items: [{ name: 'compound-intro', kind: 'lecture', v: V1, watched: false }],
  },
];

const CONTENTS: BookContentsResponse = { unlocked: true, units: [...UNITS], components: [] };

const DUMMY_PAYLOAD = {
  item: { workflow: 'w', theme: 't', params: {} },
  workflow: {
    summary: 'test',
    grades: { from: 'grade-4', to: 'grade-8' },
    params: {},
    controls: {},
    layouts: {},
    scenes: {},
    sequence: [],
  },
  theme: {
    summary: 'test',
    constants: {} as LessonItemResponse['theme']['constants'],
  },
  files: '/api/books/b/items/rhythm-intro/files/',
} as LessonItemResponse;

describe('lesson-book helpers', () => {
  it('builds item file and folder addresses carrying ?v=<hash>', () => {
    const address = itemFileAddress('/api/books/b/items/i/files', V1);
    expect(address('narration', 'folder')).toBe(`/api/books/b/items/i/files/narration/?v=${V1}`);
    expect(address('/narration/', 'folder')).toBe(`/api/books/b/items/i/files/narration/?v=${V1}`);
    expect(address('.', 'folder')).toBe(`/api/books/b/items/i/files/?v=${V1}`);
    expect(address('diagram.png', 'file')).toBe(`/api/books/b/items/i/files/diagram.png?v=${V1}`);
  });

  it('converts book contents units with progress for children and none for parents', () => {
    const childUnits = toBookUnits(UNITS, 'child');
    expect(childUnits[0]).toEqual({
      no: '1',
      title: '判断拍号',
      items: [
        {
          name: 'rhythm-intro',
          kind: 'lecture',
          no: '1',
          title: '判断拍号',
          progress: { done: true },
        },
        {
          name: 'rhythm-practice-1',
          kind: 'practice',
          no: '1-1',
          title: '判断拍号',
          progress: { done: false, got: 1, total: 3 },
        },
        {
          name: 'rhythm-practice-2',
          kind: 'practice',
          no: '1-2',
          title: '判断拍号',
          progress: { done: false, got: 0, total: 2 },
        },
      ],
    });
    expect(childUnits[1].items[0].progress).toBeUndefined();

    const parentUnits = toBookUnits(UNITS, 'parent');
    expect(parentUnits[0].items.every((item) => item.progress === undefined)).toBe(true);
  });

  it('locates items, computes next items across units, and formats page titles', () => {
    const lecture = locateBookItem(UNITS, 'rhythm-intro');
    expect(lecture?.practiceIndex).toBe(0);
    expect(lecture?.nextItem).toEqual(UNITS[0].items[1]);
    expect(lecture ? lessonPageTitle(lecture) : '').toBe('讲题 1 · 判断拍号');

    const practice2 = locateBookItem(UNITS, 'rhythm-practice-2');
    expect(practice2?.practiceIndex).toBe(2);
    expect(practice2?.nextItem).toEqual(UNITS[1].items[0]);
    expect(practice2 ? lessonPageTitle(practice2) : '').toBe('练习 1-2 · 判断拍号');

    const last = locateBookItem(UNITS, 'compound-intro');
    expect(last?.nextItem).toBeNull();
    expect(locateBookItem(UNITS, 'unknown')).toBeNull();

    const withLockedNext: readonly BookContentUnit[] = [
      UNITS[0],
      { ...UNITS[1], free: false, locked: true },
    ];
    expect(locateBookItem(withLockedNext, 'rhythm-practice-2')?.nextItem).toBeNull();
    expect(toBookUnits(withLockedNext, 'child')[1]).toEqual({
      no: '2',
      title: '单拍子改写',
      locked: true,
      items: [{ name: 'compound-intro', kind: 'lecture', no: '2', title: '单拍子改写' }],
    });

    expect(practiceResultsMap(UNITS[0].items[0])).toBeUndefined();
    expect(practiceResultsMap(UNITS[0].items[1])).toEqual({
      '(a)': 'right',
      '(b)': 'wrong',
      '(c)': 'none',
    });
  });

  it('computes effectiveStartPart matching PracticeProcess.startSceneIndex()', () => {
    const lecture = UNITS[0].items[0];
    const partialPractice = UNITS[0].items[1];
    const freshPractice = UNITS[0].items[2];
    const allRightPractice = {
      name: 'all-right',
      kind: 'practice' as const,
      v: V1,
      submitted: true,
      parts: [
        { tag: '(a)', result: 'right' as const },
        { tag: '(b)', result: 'right' as const },
      ],
    };

    expect(effectiveStartPart(lecture, 'child')).toBe('');
    expect(effectiveStartPart(partialPractice, 'parent')).toBe('');
    expect(effectiveStartPart(partialPractice, 'child')).toBe('(b)');
    expect(effectiveStartPart(partialPractice, 'child', '(c)')).toBe('(c)');
    expect(effectiveStartPart(freshPractice, 'child')).toBe('(a)');
    expect(effectiveStartPart(allRightPractice, 'child')).toBe('(a)');
  });

  it('refreshes contents once and retries when item fetch answers stale 404 item_not_found', async () => {
    const freshContents: BookContentsResponse = {
      ...CONTENTS,
      units: [
        {
          ...UNITS[0],
          items: [{ ...UNITS[0].items[0], v: V2 }, ...UNITS[0].items.slice(1)],
        },
        UNITS[1],
      ],
    };
    const fetchContents = vi
      .fn<() => Promise<BookContentsResponse>>()
      .mockResolvedValue(freshContents);
    const fetchItem = vi
      .fn<(name: string, version: string) => Promise<LessonItemResponse>>()
      .mockRejectedValueOnce(new Error('stale'))
      .mockResolvedValueOnce(DUMMY_PAYLOAD);

    const loaded = await loadVersionedLessonItem({
      name: 'rhythm-intro',
      role: 'child',
      currentContents: () => CONTENTS,
      fetchContents,
      fetchItem,
      isStaleItem: (error) => error instanceof Error && error.message === 'stale',
      itemNotFoundError: () => new Error('missing'),
    });

    expect(fetchContents).toHaveBeenCalledTimes(1);
    expect(fetchItem).toHaveBeenNthCalledWith(1, 'rhythm-intro', V1);
    expect(fetchItem).toHaveBeenNthCalledWith(2, 'rhythm-intro', V2);
    expect(loaded.v).toBe(V2);
  });

  it('refreshes contents when an item is absent from cached contents, and throws when still missing', async () => {
    const fetchContents = vi.fn<() => Promise<BookContentsResponse>>().mockResolvedValue(CONTENTS);
    await expect(
      loadVersionedLessonItem({
        name: 'non-existent',
        role: 'parent',
        currentContents: () => CONTENTS,
        fetchContents,
        fetchItem: vi.fn(),
        isStaleItem: () => false,
        itemNotFoundError: () => new Error('item_not_found'),
      }),
    ).rejects.toThrow('item_not_found');
    expect(fetchContents).toHaveBeenCalledTimes(1);
  });

  it('requests and exits fullscreen safely even when browser APIs reject', async () => {
    const element = document.createElement('div');
    const request = vi.fn().mockRejectedValue(new Error('blocked'));
    Object.defineProperty(element, 'requestFullscreen', { value: request, configurable: true });
    requestFullscreenSafely(element);
    expect(request).toHaveBeenCalledTimes(1);

    await expect(exitFullscreenSafely()).resolves.toBeUndefined();
  });
});
