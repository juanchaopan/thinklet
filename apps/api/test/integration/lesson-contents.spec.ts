import { bookContentsResponseSchema, type Child, type FamilyDetail } from '@thinklet/contracts';
import { LESSON_BOOK, acquire, insertBook, setReaders } from '../support/books.js';
import { addChild } from '../support/children.js';
import {
  as,
  createFamily,
  outcomesOf,
  signInParent,
  useAppWithServices,
  type Parent,
} from '../support/families.js';
import {
  asChild,
  childContentsPath,
  childSubmissionPath,
  childWatchedPath,
  familyContentsPath,
  loadLessonFixtures,
} from '../support/lessons.js';

// Acceptance criteria covered (#20 AC5, AC8): parent contents with `?child=`
// matches child contents identically, including watched lectures, `x/y`
// practice part results and `submitted` (true even after blank hand-ins);
// without `?child=`, progress is empty; unacquired active books still return
// contents for the parent book page; books without imported content return
// empty units and components.
describe('lesson contents', () => {
  const running = useAppWithServices();
  let parent: Parent;
  let family: FamilyDetail;
  let xiaomi: Child;
  let doudou: Child;
  let emptyBookId: string;
  let inactiveBookId: string;

  beforeAll(async () => {
    await loadLessonFixtures(running);
    [emptyBookId, inactiveBookId] = await Promise.all([
      insertBook(running.databaseUrl, { minGradeId: 'grade-1', subjectId: 'logic-thinking' }),
      insertBook(running.databaseUrl, {
        minGradeId: 'grade-1',
        subjectId: 'logic-thinking',
        status: 'inactive',
      }),
    ]);
    parent = await signInParent(running.server, { name: '林悦' });
    family = await createFamily(running.server, parent);
    xiaomi = await addChild(running.server, parent, family.id, { nickname: '小米' });
    doudou = await addChild(running.server, parent, family.id, { nickname: '豆豆' });
  });

  it('returns unacquired active book contents with empty progress and refuses unacquired inactive books', async () => {
    const active = await as(running.server, parent).get(familyContentsPath(family.id, LESSON_BOOK));
    expect(active.status).toBe(200);
    expect(active.headers['cache-control']).toBe('no-store');
    const parsed = bookContentsResponseSchema.parse(active.body);
    expect(parsed.units.map(({ number, title }) => ({ number, title }))).toEqual([
      { number: 1, title: '基础节拍' },
      { number: 2, title: '基础音高' },
    ]);
    expect(parsed.components.length).toBeGreaterThan(0);
    expect(parsed.units[0]?.items).toEqual([
      expect.objectContaining({ name: 'rhythm-intro', kind: 'lecture', watched: false }),
      expect.objectContaining({
        name: 'rhythm-practice-1',
        kind: 'practice',
        submitted: false,
        parts: [
          { tag: '(a)', result: 'none' },
          { tag: '(b)', result: 'none' },
        ],
      }),
      expect.objectContaining({
        name: 'rhythm-practice-2',
        kind: 'practice',
        submitted: false,
        parts: [
          { tag: '(a)', result: 'none' },
          { tag: '(b)', result: 'none' },
        ],
      }),
    ]);

    const missing = [
      await as(running.server, parent).get(familyContentsPath(family.id, inactiveBookId)),
      await as(running.server, parent).get(familyContentsPath(family.id, 'no-such-book')),
    ];
    expect(outcomesOf(missing)).toEqual([
      [404, 'book_not_found'],
      [404, 'book_not_found'],
    ]);
  });

  it('returns empty units and components for a book that has no imported content', async () => {
    const response = await as(running.server, parent).get(
      familyContentsPath(family.id, emptyBookId),
    );
    expect(response.status).toBe(200);
    expect(bookContentsResponseSchema.parse(response.body)).toEqual({
      unlocked: false,
      units: [],
      components: [],
    });
  });

  it('matches child contents identically under parent ?child=, tracking watched, part results and blank submitted', async () => {
    await acquire(running.server, parent, family.id, LESSON_BOOK);
    await setReaders(running.server, parent, { familyId: family.id, bookId: LESSON_BOOK }, [
      xiaomi.id,
    ]);

    await asChild(running.server, xiaomi.id).put(childWatchedPath(LESSON_BOOK, 'rhythm-intro'));
    await asChild(running.server, xiaomi.id).post(
      childSubmissionPath(LESSON_BOOK, 'rhythm-practice-1', '(a)'),
      { answers: { '': '3/4' } },
    );
    await asChild(running.server, xiaomi.id).post(
      childSubmissionPath(LESSON_BOOK, 'rhythm-practice-1', '(b)'),
      { answers: { '': '4/4' } },
    );
    await asChild(running.server, xiaomi.id).post(
      childSubmissionPath(LESSON_BOOK, 'rhythm-practice-2', '(a)'),
      { answers: {} },
    );

    const [childResponse, parentResponse, noChildResponse] = await Promise.all([
      asChild(running.server, xiaomi.id).get(childContentsPath(LESSON_BOOK)),
      as(running.server, parent).get(familyContentsPath(family.id, LESSON_BOOK, xiaomi.id)),
      as(running.server, parent).get(familyContentsPath(family.id, LESSON_BOOK)),
    ]);

    expect([childResponse.status, parentResponse.status, noChildResponse.status]).toEqual([
      200, 200, 200,
    ]);
    const childContents = bookContentsResponseSchema.parse(childResponse.body);
    const parentContents = bookContentsResponseSchema.parse(parentResponse.body);
    const blankContents = bookContentsResponseSchema.parse(noChildResponse.body);

    expect(parentContents).toEqual(childContents);
    expect(childContents.units[0]?.items).toEqual([
      expect.objectContaining({ name: 'rhythm-intro', kind: 'lecture', watched: true }),
      expect.objectContaining({
        name: 'rhythm-practice-1',
        kind: 'practice',
        submitted: true,
        parts: [
          { tag: '(a)', result: 'right' },
          { tag: '(b)', result: 'wrong' },
        ],
      }),
      expect.objectContaining({
        name: 'rhythm-practice-2',
        kind: 'practice',
        submitted: true,
        parts: [
          { tag: '(a)', result: 'none' },
          { tag: '(b)', result: 'none' },
        ],
      }),
    ]);
    expect(blankContents.units[0]?.items).toEqual([
      expect.objectContaining({ name: 'rhythm-intro', watched: false }),
      expect.objectContaining({ name: 'rhythm-practice-1', submitted: false }),
      expect.objectContaining({ name: 'rhythm-practice-2', submitted: false }),
    ]);
  });

  it('refuses ?child= who is not reading the book or is malformed with 404 child_not_found', async () => {
    const responses = [
      await as(running.server, parent).get(familyContentsPath(family.id, LESSON_BOOK, doudou.id)),
      await as(running.server, parent).get(familyContentsPath(family.id, LESSON_BOOK, 'bad-id')),
    ];

    expect(outcomesOf(responses)).toEqual([
      [404, 'child_not_found'],
      [404, 'child_not_found'],
    ]);
  });
});
