import { Injectable, inject, signal } from '@angular/core';
import {
  bookContentsResponseSchema,
  childBookSchema,
  childBooksResponseSchema,
  type BookContentsResponse,
  type ChildBook,
  type ChildBooksResponse,
} from '@thinklet/contracts';
import { Api, type ApiError } from '../../core/api';
import { asApiError, isSignedOut } from '../../core/failures';
import { FreshReads } from '../../core/fresh-reads';

/** The address of one of the signed-in child's books in the api, with what follows it. */
export function childBookPath(bookId: string, suffix = ''): string {
  return `/api/child/books/${encodeURIComponent(bookId)}${suffix}`;
}

/**
 * The books assigned to the signed-in child and each book's details and
 * contents (`GET /api/child/books`, `GET /api/child/books/:bookId`,
 * `GET /api/child/books/:bookId/contents`, `PUT /api/child/books/:bookId/opened`,
 * interfaces.md, 孩子（孩子登录后）). Every call goes through the child's own
 * api only, so a login that has ended sends the child to the child login.
 *
 * Provide it on the page that shows the child's books or a book's contents.
 */
@Injectable()
export class ChildBooks {
  private readonly api = inject(Api);
  private readonly reads = new FreshReads();
  private readonly shownShelf = signal<ChildBooksResponse | null>(null);
  private readonly problem = signal<ApiError | null>(null);

  /** The child's books as last read; null until they have been read once. */
  readonly shelf = this.shownShelf.asReadonly();
  /** Why the books could not be read while none are shown; the page says it did not open. */
  readonly failure = this.problem.asReadonly();

  /**
   * Reads the books. A failure is shown only while no books are; the problem
   * shown stays until a read succeeds, so trying again does not flicker.
   */
  async load(): Promise<void> {
    const fresh = this.reads.start();
    try {
      const shelf = await this.api.get('/api/child/books', childBooksResponseSchema);
      if (fresh()) {
        this.shownShelf.set(shelf);
        this.problem.set(null);
      }
    } catch (error) {
      // A 401 has already sent the child to the child login.
      if (fresh() && !isSignedOut(error) && this.shownShelf() === null) {
        this.problem.set(asApiError(error));
      }
    }
  }

  /**
   * Reads the books shown again, so books assigned or taken back meanwhile
   * and the count of new books catch up; a failure keeps what is shown.
   */
  async refresh(): Promise<void> {
    if (this.shownShelf() !== null) {
      await this.load();
    }
  }

  /** Reads one book assigned to the signed-in child. */
  book(bookId: string): Promise<ChildBook> {
    return this.api.get(childBookPath(bookId), childBookSchema);
  }

  /** Reads the units and the signed-in child's own progress for one book. */
  contents(bookId: string): Promise<BookContentsResponse> {
    return this.api.get(childBookPath(bookId, '/contents'), bookContentsResponseSchema);
  }

  /** Records that the signed-in child has opened the book, clearing its 新 badge. */
  markOpened(bookId: string): Promise<void> {
    return this.api.sendWithoutContent('PUT', childBookPath(bookId, '/opened'));
  }
}
