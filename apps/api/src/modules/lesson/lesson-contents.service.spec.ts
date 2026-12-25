import { ApiError } from '../../infrastructure/errors/api-error.js';
import type { BookAccessService } from '../book/book-access.service.js';
import { buildBookContents, LessonContentsService } from './lesson-contents.service.js';
import type { LessonItemRecord, LessonRepository, LessonUnitRecord } from './lesson.repository.js';

const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);
const FAMILY_ID = 'family-1';
const CHILD_ID = 'child-1';
const BOOK_ID = 'abrsm-theory-grade-5';

const UNITS: LessonUnitRecord[] = [
  { number: 1, title: '判断拍号' },
  { number: 2, title: '基础音高' },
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
  it('returns empty progress and deduplicated sorted components when no child progress is given', () => {
    expect(buildBookContents(UNITS, ITEMS)).toEqual({
      unlocked: true,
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
          free: true,
          locked: false,
          items: [{ name: 'pitch-intro', kind: 'lecture', v: HASH_A, watched: false }],
        },
      ],
      components: ['choice', 'narration', 'piano', 'score'],
    });
  });

  it('marks watched lectures, part results and submitted practices (including blank hand-ins)', () => {
    const contents = buildBookContents(UNITS, ITEMS, {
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
    expect(buildBookContents([], [])).toEqual({ unlocked: true, units: [], components: [] });
  });
});

describe('LessonContentsService', () => {
  function createService(
    options: {
      access?: { status: 'active' | 'inactive'; acquired: boolean } | undefined;
      isReader?: boolean;
      assignment?: { familyId: string } | undefined;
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
    const service = new LessonContentsService(
      repository as unknown as LessonRepository,
      bookAccess as unknown as BookAccessService,
    );
    return { service, repository, bookAccess };
  }

  it('allows an active unacquired book with no child query without reading progress', async () => {
    const { service, repository } = createService({
      access: { status: 'active', acquired: false },
    });

    const result = await service.familyContents(FAMILY_ID, BOOK_ID, undefined);

    expect(result.units).toHaveLength(2);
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

  it('returns identical progress for familyContents with child and childContents', async () => {
    const { service } = createService();

    const parentView = await service.familyContents(FAMILY_ID, BOOK_ID, CHILD_ID);
    const childView = await service.childContents(CHILD_ID, BOOK_ID);

    expect(parentView).toEqual(childView);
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
