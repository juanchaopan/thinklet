import { ApiError } from '../../infrastructure/errors/api-error.js';
import type { AuditService } from '../audit/audit.service.js';
import type { BooksRepository, ChildBookRecord, OpenedOutcome } from './books.repository.js';
import { ChildBooksService } from './child-books.service.js';

const TRANSACTION = { transaction: 'child-books' };

/** A book assigned to the child, written for the first to the third grade, opened at the given time or not yet. */
function assigned(id: string, openedAt: Date | null): ChildBookRecord {
  return {
    id,
    title: `书 ${id}`,
    intro: '简介',
    minGrade: { id: 'grade-1', name: '一年级' },
    maxGrade: { id: 'grade-3', name: '三年级' },
    subject: { id: 'logic-thinking', name: '逻辑思维' },
    status: 'active',
    coverSha256: id === 'with-cover' ? 'c'.repeat(64) : null,
    openedAt,
  };
}

/** The service over a repository double and an audit double. */
function serviceOf(
  books: ChildBookRecord[],
  options: { markOpened?: OpenedOutcome | undefined } = {},
) {
  const store = {
    listChildBooks: vi.fn(() => Promise.resolve(books)),
    findChildBook: vi.fn((_childId: string, bookId: string) =>
      Promise.resolve(books.find((book) => book.id === bookId)),
    ),
    markOpened: vi.fn(() => Promise.resolve(options.markOpened)),
  };
  const repository = {
    ...store,
    transaction: vi.fn(
      (work: (transactionStore: typeof store, transaction: unknown) => Promise<unknown>) =>
        work(store, TRANSACTION),
    ),
  };
  const audit = { record: vi.fn(() => Promise.resolve()) };
  const service = new ChildBooksService(
    repository as unknown as BooksRepository,
    audit as unknown as AuditService,
  );
  return { service, store, audit };
}

describe('ChildBooksService', () => {
  it("answers the child's books in the repository's order, the unopened ones new, and counts them", async () => {
    const { service, store } = serviceOf([
      assigned('with-cover', null),
      assigned('opened', new Date('2026-11-23T08:00:00Z')),
      assigned('new', null),
    ]);

    const { books, newCount } = await service.books('child-1');

    expect(store.listChildBooks).toHaveBeenCalledWith('child-1');
    expect(books.map(({ id, isNew, coverUrl }) => ({ id, isNew, coverUrl }))).toEqual([
      {
        id: 'with-cover',
        isNew: true,
        coverUrl: `/api/books/with-cover/cover?v=${'c'.repeat(64)}`,
      },
      { id: 'opened', isNew: false, coverUrl: null },
      { id: 'new', isNew: true, coverUrl: null },
    ]);
    expect(newCount).toBe(2);
  });

  it('answers the range of grades of a book and nothing more about its grades', async () => {
    const { service } = serviceOf([assigned('opened', new Date('2026-11-23T08:00:00Z'))]);

    const { books } = await service.books('child-1');

    expect(books).toEqual([
      {
        id: 'opened',
        title: '书 opened',
        intro: '简介',
        minGrade: { id: 'grade-1', name: '一年级' },
        maxGrade: { id: 'grade-3', name: '三年级' },
        subject: { id: 'logic-thinking', name: '逻辑思维' },
        status: 'active',
        coverUrl: null,
        isNew: false,
      },
    ]);
  });

  it('answers no books and no new ones for a child without books', async () => {
    const { service } = serviceOf([]);

    expect(await service.books('child-1')).toEqual({ books: [], newCount: 0 });
  });

  describe('book', () => {
    it('answers one assigned book with isNew matching openedAt', async () => {
      const { service } = serviceOf([assigned('with-cover', null)]);

      expect(await service.book('child-1', 'with-cover')).toMatchObject({
        id: 'with-cover',
        isNew: true,
        coverUrl: `/api/books/with-cover/cover?v=${'c'.repeat(64)}`,
      });
    });

    it('refuses an unassigned book with 404 book_not_found', async () => {
      const { service } = serviceOf([]);

      await expect(service.book('child-1', 'carrot-counting')).rejects.toMatchObject({
        code: 'book_not_found',
      });
      await expect(service.book('child-1', 'carrot-counting')).rejects.toBeInstanceOf(ApiError);
    });
  });

  describe('markOpened', () => {
    it('writes a book.opened audit event on the first open in the same transaction', async () => {
      const { service, audit } = serviceOf([], {
        markOpened: { familyId: 'family-1', firstOpen: true },
      });

      await service.markOpened('child-1', 'carrot-counting');

      expect(audit.record).toHaveBeenCalledWith(TRANSACTION, {
        actor: { kind: 'child', id: 'child-1' },
        action: 'book.opened',
        targetId: 'carrot-counting',
        familyId: 'family-1',
      });
    });

    it('writes no audit event when the book was already opened', async () => {
      const { service, audit } = serviceOf([], {
        markOpened: { familyId: 'family-1', firstOpen: false },
      });

      await service.markOpened('child-1', 'carrot-counting');

      expect(audit.record).not.toHaveBeenCalled();
    });

    it('refuses an unassigned book with 404 book_not_found', async () => {
      const { service, audit } = serviceOf([], { markOpened: undefined });

      await expect(service.markOpened('child-1', 'carrot-counting')).rejects.toMatchObject({
        code: 'book_not_found',
      });
      expect(audit.record).not.toHaveBeenCalled();
    });
  });
});
