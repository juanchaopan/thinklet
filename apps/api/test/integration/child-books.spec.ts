import {
  childBookSchema,
  childBooksResponseSchema,
  type Child,
  type FamilyDetail,
} from '@thinklet/contracts';
import {
  ACTIVE_BOOK,
  CHILD_BOOKS_PATH,
  INACTIVE_BOOK,
  TEST_GRADE_NAME,
  acquire,
  getAsChild,
  insertAssignment,
  insertBook,
  insertFamilyBook,
  insertGrade,
  insertSubject,
  markOpened,
  setReaders,
} from '../support/books.js';
import { addChild } from '../support/children.js';
import { query } from '../support/database.js';
import {
  createFamily,
  outcomesOf,
  signInParent,
  useAppWithServices,
  type Parent,
} from '../support/families.js';
import { asChild, childBookOpenedPath, childBookPath } from '../support/lessons.js';

const COVER_URL = /^\/api\/books\/[a-z0-9-]+\/cover\?v=[0-9a-f]{64}$/;

// Acceptance criteria covered: a signed-in child sees the books assigned
// to them, all at once, the latest assignment first, with the inactive ones
// marked and the range of grades each is written for, never the grade it
// teaches at; the books the child has not opened are new, and their number
// is answered with them; opening a book records opened_at and book.opened
// once, clearing its "new" badge; a book taken away is gone at once.
describe("the child's books", () => {
  const running = useAppWithServices({ withSampleBooks: true });
  let parent: Parent;
  let family: FamilyDetail;

  /** The child's books, read through the strict schema, which refuses any key it does not name. */
  const booksOf = async (child: Child) => {
    const response = await getAsChild(running.server, child.id, CHILD_BOOKS_PATH);
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    return childBooksResponseSchema.parse(response.body);
  };

  /** Adds a child assigned the active sample book. */
  const childWithActiveBook = async () => {
    const child = await addChild(running.server, parent, family.id);
    await setReaders(running.server, parent, { familyId: family.id, bookId: ACTIVE_BOOK }, [
      child.id,
    ]);
    return child;
  };

  beforeAll(async () => {
    parent = await signInParent(running.server, { name: '林悦' });
    family = await createFamily(running.server, parent);
    for (const bookId of [ACTIVE_BOOK, 'abc-songs', 'pinyin-train']) {
      await acquire(running.server, parent, family.id, bookId);
    }
  });

  it('answers no books for a child who has none', async () => {
    const child = await addChild(running.server, parent, family.id);

    expect(await booksOf(child)).toEqual({ books: [], newCount: 0 });
  });

  it('answers the books assigned to the child, latest first, all new', async () => {
    const child = await addChild(running.server, parent, family.id);
    for (const bookId of [ACTIVE_BOOK, 'abc-songs', 'pinyin-train']) {
      await setReaders(running.server, parent, { familyId: family.id, bookId }, [child.id]);
    }

    const { books, newCount } = await booksOf(child);

    expect(books.map(({ id }) => id)).toEqual(['pinyin-train', 'abc-songs', ACTIVE_BOOK]);
    expect(newCount).toBe(3);
    expect(books.find(({ id }) => id === ACTIVE_BOOK)).toEqual({
      id: ACTIVE_BOOK,
      title: '胡萝卜数数大冒险',
      intro: expect.any(String),
      minGrade: { id: 'grade-1', name: '一年级' },
      maxGrade: { id: 'grade-1', name: '一年级' },
      subject: { id: 'logic-thinking', name: '逻辑思维' },
      status: 'active',
      coverUrl: expect.stringMatching(COVER_URL),
      isNew: true,
    });
  });

  it('answers a book of a range of grades with its lowest and highest grades, never the grade it teaches at', async () => {
    const lowest = await insertGrade(running.databaseUrl);
    const middle = await insertGrade(running.databaseUrl);
    const highest = await insertGrade(running.databaseUrl);
    const bookId = await insertBook(running.databaseUrl, {
      minGradeId: lowest,
      maxGradeId: highest,
      teachingGradeId: middle,
      subjectId: await insertSubject(running.databaseUrl),
    });
    const child = await addChild(running.server, parent, family.id);
    await acquire(running.server, parent, family.id, bookId);
    await setReaders(running.server, parent, { familyId: family.id, bookId }, [child.id]);

    const [book] = (await booksOf(child)).books;

    expect(book).toMatchObject({
      id: bookId,
      minGrade: { id: lowest, name: TEST_GRADE_NAME },
      maxGrade: { id: highest, name: TEST_GRADE_NAME },
    });
  });

  it('answers a book the child has opened as not new and leaves it out of the count', async () => {
    const child = await childWithActiveBook();
    await setReaders(running.server, parent, { familyId: family.id, bookId: 'abc-songs' }, [
      child.id,
    ]);
    await markOpened(running.databaseUrl, child.id, ACTIVE_BOOK);

    const { books, newCount } = await booksOf(child);

    expect(books.map(({ id, isNew }) => ({ id, isNew }))).toEqual([
      { id: 'abc-songs', isNew: true },
      { id: ACTIVE_BOOK, isNew: false },
    ]);
    expect(newCount).toBe(1);
  });

  it('answers an inactive book the child still has, marked inactive', async () => {
    const ours = await createFamily(running.server, parent);
    const child = await addChild(running.server, parent, ours.id);
    await insertFamilyBook(running.databaseUrl, ours.id, INACTIVE_BOOK);
    await insertAssignment(
      running.databaseUrl,
      { familyId: ours.id, bookId: INACTIVE_BOOK },
      child.id,
    );

    const { books } = await booksOf(child);

    expect(books.map(({ id, status }) => ({ id, status }))).toEqual([
      { id: INACTIVE_BOOK, status: 'inactive' },
    ]);
  });

  it("answers only the child's own books and drops a book taken away at once", async () => {
    const child = await addChild(running.server, parent, family.id);
    const sibling = await addChild(running.server, parent, family.id);
    await setReaders(running.server, parent, { familyId: family.id, bookId: 'pinyin-train' }, [
      child.id,
      sibling.id,
    ]);
    await setReaders(running.server, parent, { familyId: family.id, bookId: 'abc-songs' }, [
      sibling.id,
    ]);

    const before = await booksOf(child);
    await setReaders(running.server, parent, { familyId: family.id, bookId: 'pinyin-train' }, [
      sibling.id,
    ]);
    const after = await booksOf(child);

    expect(before.books.map(({ id }) => id)).toEqual(['pinyin-train']);
    expect(after).toEqual({ books: [], newCount: 0 });
    expect((await booksOf(sibling)).books.map(({ id }) => id)).toEqual([
      'abc-songs',
      'pinyin-train',
    ]);
  });

  describe('single book and opening', () => {
    it('answers an assigned book by id and refuses unassigned or invalid book ids with 404 book_not_found', async () => {
      const child = await childWithActiveBook();

      const found = await asChild(running.server, child.id).get(childBookPath(ACTIVE_BOOK));
      expect(found.status).toBe(200);
      expect(found.headers['cache-control']).toBe('no-store');
      expect(childBookSchema.parse(found.body)).toMatchObject({
        id: ACTIVE_BOOK,
        title: '胡萝卜数数大冒险',
        isNew: true,
      });

      const missing = [
        await asChild(running.server, child.id).get(childBookPath('abc-songs')),
        await asChild(running.server, child.id).get(childBookPath('Bad_Id')),
      ];
      expect(outcomesOf(missing)).toEqual([
        [404, 'book_not_found'],
        [404, 'book_not_found'],
      ]);
    });

    it('marks a book opened once, clears isNew, writes book.opened audit once and is idempotent', async () => {
      const child = await childWithActiveBook();

      const first = await asChild(running.server, child.id).put(childBookOpenedPath(ACTIVE_BOOK));
      expect(first.status).toBe(204);

      const [afterFirst] = await query<{ opened_at: Date | null }>(
        running.databaseUrl,
        'select opened_at from book_assignments where child_id = $1 and book_id = $2',
        [child.id, ACTIVE_BOOK],
      );
      expect(afterFirst?.opened_at).toBeInstanceOf(Date);

      const detail = await asChild(running.server, child.id).get(childBookPath(ACTIVE_BOOK));
      expect(childBookSchema.parse(detail.body).isNew).toBe(false);
      expect((await booksOf(child)).newCount).toBe(0);

      const second = await asChild(running.server, child.id).put(childBookOpenedPath(ACTIVE_BOOK));
      expect(second.status).toBe(204);

      const [afterSecond] = await query<{ opened_at: Date | null }>(
        running.databaseUrl,
        'select opened_at from book_assignments where child_id = $1 and book_id = $2',
        [child.id, ACTIVE_BOOK],
      );
      expect(afterSecond?.opened_at).toEqual(afterFirst?.opened_at);

      const audits = await query<{
        actor_kind: string;
        actor_id: string;
        action: string;
        target_kind: string;
        target_id: string;
        family_id: string;
        details: Record<string, unknown>;
      }>(
        running.databaseUrl,
        `select actor_kind, actor_id, action, target_kind, target_id, family_id, details
         from audit_events where actor_id = $1 and action = 'book.opened'`,
        [child.id],
      );
      expect(audits).toEqual([
        {
          actor_kind: 'child',
          actor_id: child.id,
          action: 'book.opened',
          target_kind: 'book',
          target_id: ACTIVE_BOOK,
          family_id: family.id,
          details: {},
        },
      ]);
    });

    it('refuses PUT opened for an unassigned book with 404 book_not_found', async () => {
      const child = await addChild(running.server, parent, family.id);

      const response = await asChild(running.server, child.id).put(
        childBookOpenedPath('abc-songs'),
      );

      expect(outcomesOf([response])).toEqual([[404, 'book_not_found']]);
    });
  });
});
