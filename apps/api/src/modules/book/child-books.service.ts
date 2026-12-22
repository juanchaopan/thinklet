import { Injectable } from '@nestjs/common';
import type { ChildBook, ChildBooksResponse } from '@thinklet/contracts';
import { AuditService, byChild } from '../audit/audit.service.js';
import { toBookSummary } from './book-summary.js';
import { BooksRepository, type ChildBookRecord } from './books.repository.js';
import { bookNotFound } from './library.service.js';

/** A book assigned to the child as the child's home page shows it; new until the child opens it. */
export function toChildBook(book: ChildBookRecord): ChildBook {
  return { ...toBookSummary(book), isNew: book.openedAt === null };
}

/**
 * The books of the signed-in child (`.docs/design/interfaces.md`,
 * "孩子（孩子登录后）"): only those assigned to the child, so a child sees
 * no other child's books. The routes' child login check runs before it.
 */
@Injectable()
export class ChildBooksService {
  constructor(
    private readonly repository: BooksRepository,
    private readonly audit: AuditService,
  ) {}

  /** Every book assigned to the child, latest assignment first, and how many are new. */
  async books(childId: string): Promise<ChildBooksResponse> {
    const books = (await this.repository.listChildBooks(childId)).map(toChildBook);
    return { books, newCount: books.filter(({ isNew }) => isNew).length };
  }

  /** One book assigned to the child; 404 `book_not_found` when not assigned. */
  async book(childId: string, bookId: string): Promise<ChildBook> {
    const found = await this.repository.findChildBook(childId, bookId);
    if (found === undefined) {
      throw bookNotFound();
    }
    return toChildBook(found);
  }

  /**
   * Marks an assigned book opened on the child's first visit to its contents
   * page and writes the `book.opened` audit event in the same transaction.
   * Subsequent calls keep the first timestamp and write no audit event.
   */
  async markOpened(childId: string, bookId: string): Promise<void> {
    await this.repository.transaction(async (store, transaction) => {
      const outcome = await store.markOpened(childId, bookId);
      if (outcome === undefined) {
        throw bookNotFound();
      }
      if (outcome.firstOpen) {
        await this.audit.record(transaction, {
          actor: byChild(childId),
          action: 'book.opened',
          targetId: bookId,
          familyId: outcome.familyId,
        });
      }
    });
  }
}
