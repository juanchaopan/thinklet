import { ApiError } from '../../infrastructure/errors/api-error.js';
import type { BookAccessService } from '../book/book-access.service.js';
import type { BookUnlockAccessService } from '../unlock/book-unlock-access.service.js';
import { buildBookContents, LessonContentsService } from './lesson-contents.service.js';
import type { LessonItemRecord, LessonRepository, LessonUnitRecord } from './lesson.repository.js';

const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);
const FAMILY_ID = 'family-1';
const CHILD_ID = 'child-1';
const BOOK_ID = 'abrsm-theory-grade-5';

const UNITS: LessonUnitRecord[] = [
  { number: 1, title: '判断拍号', free: true },
  { number: 2, title: '基础音高', free: false },
];

const ITEMS: LessonItemRecord[] = [
  {
    bookId: BOOK_ID,
    name: 'rhythm-intro',
    unit: 1,
    position: 0,
    kind: 'lecture',
    parts: [],
    components: ['score', 'narration'],
    sha256: HASH_A,
  },
  {
    bookId: BOOK_ID,
    name: 'rhythm-practice-1',
    unit: 1,
    position: 1,
    kind: 'practice',
    parts: ['(a)', '(b)', '(c)'],
    components: ['choice', 'score'],
    sha256: HASH_B,
  },
  {
    bookId: BOOK_ID,
    name: 'pitch-intro',
    unit: 2,
    position: 0,
    kind: 'lecture',
    parts: [],
    components: ['piano', 'score'],
    sha256: HASH_A,
  },
];

describe('buildBookContents', () => {
  it('marks paid units locked when unlocked is false and returns deduplicated sorted components', () => {
    expect(buildBookContents(UNITS, ITEMS, false)).toEqual({
      unlocked: false,
      units: [
        {
          number: 1,
          title: '判断拍号',
          free: true,
          locked: false,
          items: [
            { name: 'rhythm-intro', kind: 'lecture', v: HASH_A, watched: false },
            {
              name: 'rhythm-practice-1',
              kind: 'practice',
              v: HASH_B,
              submitted: false,
              parts: [
                { tag: '(a)', result: 'none' },
                { tag: '(b)', result: 'none' },
                { tag: '(c)', result: 'none' },
              ],
            },
          ],
        },
        {
          number: 2,
          title: '基础音高',
          free: false,
          locked: true,
          items: [{ name: 'pitch-intro', kind: 'lecture', v: HASH_A, watched: false }],
        },
      ],
      components: ['choice', 'narration', 'piano', 'score'],
    });
  });

  it('unlocks paid units when unlocked is true while preserving free flags', () => {
    const contents = buildBookContents(UNITS, ITEMS, true);
    expect(contents.unlocked).toBe(true);
    expect(contents.units.map(({ number, free, locked }) => ({ number, free, locked }))).toEqual([
      { number: 1, free: true, locked: false },
      { number: 2, free: false, locked: false },
    ]);
  });

  it('marks watched lectures, part results and submitted practices (including blank hand-ins)', () => {
    const contents = buildBookContents(UNITS, ITEMS, true, {
      watchedItems: ['rhythm-intro'],
      practiceResults: [{ item: 'rhythm-practice-1', part: '(a)', result: 'none' }],
    });

    expect(contents.units[0]?.items).toEqual([
      { name: 'rhythm-intro', kind: 'lecture', v: HASH_A, watched: true },
      {
        name: 'rhythm-practice-1',
        kind: 'practice',
        v: HASH_B,
        submitted: true,
        parts: [
          { tag: '(a)', result: 'none' },
          { tag: '(b)', result: 'none' },
          { tag: '(c)', result: 'none' },
        ],
      },
    ]);
  });

  it('returns empty units and components for a book without imported content', () => {
    expect(buildBookContents([], [], false)).toEqual({
      unlocked: false,
      units: [],
      components: [],
    });
  });
});

describe('LessonContentsService', () => {
  function createService(
    options: {
      access?: { status: 'active' | 'inactive'; acquired: boolean } | undefined;
      isReader?: boolean;
      assignment?: { familyId: string } | undefined;
      unlocked?: boolean;
    } = {},
  ) {
    const repository = {
      listUnits: vi.fn(() => Promise.resolve(UNITS)),
      listItems: vi.fn(() => Promise.resolve(ITEMS)),
      listWatchedItems: vi.fn(() => Promise.resolve(['rhythm-intro'])),
      listPracticeResults: vi.fn(() =>
        Promise.resolve([{ item: 'rhythm-practice-1', part: '(a)', result: 'right' as const }]),
      ),
    };
    const bookAccess = {
      findFamilyBookAccess: vi.fn(() =>
        Promise.resolve(
          'access' in options ? options.access : { status: 'active', acquired: true },
        ),
      ),
      isFamilyBookReader: vi.fn(() => Promise.resolve(options.isReader ?? true)),
      findChildAssignment: vi.fn(() =>
        Promise.resolve('assignment' in options ? options.assignment : { familyId: FAMILY_ID }),
      ),
    };
    const unlockAccess = {
      isBookUnlocked: vi.fn(() => Promise.resolve(options.unlocked ?? false)),
    };
    const service = new LessonContentsService(
      repository as unknown as LessonRepository,
      bookAccess as unknown as BookAccessService,
      unlockAccess as unknown as BookUnlockAccessService,
    );
    return { service, repository, bookAccess, unlockAccess };
  }

  it('allows an active unacquired book with no child query without reading progress', async () => {
    const { service, repository, unlockAccess } = createService({
      access: { status: 'active', acquired: false },
      unlocked: false,
    });

    const result = await service.familyContents(FAMILY_ID, BOOK_ID, undefined);

    expect(result.unlocked).toBe(false);
    expect(result.units).toHaveLength(2);
    expect(result.units[0]).toMatchObject({ number: 1, free: true, locked: false });
    expect(result.units[1]).toMatchObject({ number: 2, free: false, locked: true });
    expect(unlockAccess.isBookUnlocked).toHaveBeenCalledWith(FAMILY_ID, BOOK_ID);
    expect(repository.listWatchedItems).not.toHaveBeenCalled();
    expect(repository.listPracticeResults).not.toHaveBeenCalled();
  });

  it('rejects a missing book or an unacquired inactive book with 404 book_not_found', async () => {
    for (const access of [undefined, { status: 'inactive' as const, acquired: false }]) {
      const { service } = createService({ access });
      await expect(service.familyContents(FAMILY_ID, BOOK_ID, undefined)).rejects.toMatchObject({
        code: 'book_not_found',
      });
      await expect(service.familyContents(FAMILY_ID, BOOK_ID, undefined)).rejects.toBeInstanceOf(
        ApiError,
      );
    }
  });

  it('rejects a child who is not reading the book with 404 child_not_found', async () => {
    const { service, repository } = createService({ isReader: false });

    await expect(service.familyContents(FAMILY_ID, BOOK_ID, CHILD_ID)).rejects.toMatchObject({
      code: 'child_not_found',
    });
    expect(repository.listUnits).not.toHaveBeenCalled();
  });

  it('returns identical progress and unlock state for familyContents with child and childContents', async () => {
    const { service, unlockAccess } = createService({ unlocked: true });

    const parentView = await service.familyContents(FAMILY_ID, BOOK_ID, CHILD_ID);
    const childView = await service.childContents(CHILD_ID, BOOK_ID);

    expect(parentView).toEqual(childView);
    expect(childView.unlocked).toBe(true);
    expect(childView.units[1]).toMatchObject({ number: 2, free: false, locked: false });
    expect(unlockAccess.isBookUnlocked).toHaveBeenCalledWith(FAMILY_ID, BOOK_ID);
    expect(childView.units[0]?.items[1]).toMatchObject({
      kind: 'practice',
      submitted: true,
      parts: [
        { tag: '(a)', result: 'right' },
        { tag: '(b)', result: 'none' },
        { tag: '(c)', result: 'none' },
      ],
    });
  });

  it('rejects childContents for an unassigned book with 404 book_not_found', async () => {
    const { service } = createService({ assignment: undefined });

    await expect(service.childContents(CHILD_ID, BOOK_ID)).rejects.toMatchObject({
      code: 'book_not_found',
    });
  });
});
