import { Injectable, inject, signal } from '@angular/core';
import {
  bookContentsResponseSchema,
  childBookSchema,
  childBooksResponseSchema,
  lessonItemResponseSchema,
  practiceSubmissionResponseSchema,
  studySessionResponseSchema,
  type BookContentsResponse,
  type ChildBook,
  type ChildBooksResponse,
  type LessonItemResponse,
  type PracticeSubmissionResponse,
  type StudySessionResponse,
} from '@thinklet/contracts';
import { Api, type ApiError } from '../../core/api';
import { asApiError, isSignedOut } from '../../core/failures';
import { FreshReads } from '../../core/fresh-reads';

/** The address of one of the signed-in child's books in the api, with what follows it. */
export function childBookPath(bookId: string, suffix = ''): string {
  return `/api/child/books/${encodeURIComponent(bookId)}${suffix}`;
}

/** The address of one of the signed-in child's study sessions in the api. */
export function childStudySessionPath(sessionId: string): string {
  return `/api/child/study-sessions/${encodeURIComponent(sessionId)}`;
}

/**
 * The books assigned to the signed-in child and each book's details,
 * contents, lesson items, practice submissions, lecture views and study
 * sessions (interfaces.md, 孩子（孩子登录后）). Every call goes through the
 * child's own api only, so a login that has ended sends the child to the
 * child login.
 *
 * Provide it on the page that shows the child's books, contents or player.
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

  /** Reads one item of an assigned book with practice answers redacted. */
  item(bookId: string, name: string, version: string): Promise<LessonItemResponse> {
    const suffix = `/items/${encodeURIComponent(name)}?v=${encodeURIComponent(version)}`;
    return this.api.get(childBookPath(bookId, suffix), lessonItemResponseSchema);
  }

  /** Submits one practice part for backend scoring. */
  submitPart(
    bookId: string,
    name: string,
    tag: string,
    answers: Record<string, unknown>,
  ): Promise<PracticeSubmissionResponse> {
    const suffix = `/items/${encodeURIComponent(name)}/parts/${encodeURIComponent(tag)}/submission`;
    return this.api.send(
      'POST',
      childBookPath(bookId, suffix),
      { answers },
      practiceSubmissionResponseSchema,
    );
  }

  /** Records that the signed-in child watched a lecture to the end. */
  markWatched(bookId: string, name: string): Promise<void> {
    const suffix = `/items/${encodeURIComponent(name)}/watched`;
    return this.api.sendWithoutContent('PUT', childBookPath(bookId, suffix));
  }

  /** Opens a new study session for an assigned item. */
  startSession(bookId: string, name: string): Promise<StudySessionResponse> {
    const suffix = `/items/${encodeURIComponent(name)}/sessions`;
    return this.api.send(
      'POST',
      childBookPath(bookId, suffix),
      undefined,
      studySessionResponseSchema,
    );
  }

  /** Updates cumulative foreground seconds for a study session. */
  updateSession(sessionId: string, seconds: number): Promise<void> {
    return this.api.sendWithoutContent('PATCH', childStudySessionPath(sessionId), { seconds });
  }
}
