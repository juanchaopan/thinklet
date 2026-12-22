import { Injectable, PendingTasks, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { BookContentsResponse, BookDetail, Child } from '@thinklet/contracts';
import { asApiError, showSomethingWentWrong } from '../../core/failures';
import {
  BookChanges,
  FamilyBooks,
  leaveLostFamily,
  type BookAction,
  type BookOutcome,
} from '../../core/family-books';
import { readTrouble, type FamilyTrouble } from '../../core/family-pages';
import { FreshReads } from '../../core/fresh-reads';
import { Session } from '../../core/session';
import { readComponentCredits } from '../../shared/lesson/credits';
import { Toaster } from '../../shared/ui/toast';

/**
 * Why the page shows no book: the family's troubles, or `book-not-found`
 * for a book that does not exist or that the family cannot see (an
 * inactive book it does not have).
 */
export type BookTrouble = FamilyTrouble | 'book-not-found';

/** Additional state applied alongside an updated book detail. */
interface BookProgressUpdate {
  readonly selectedChildId?: string | null;
  readonly contents?: BookContentsResponse;
}

/** Picks the reader whose progress to show: the current one if still reading, else the first reader. */
function chosenReaderId(book: BookDetail, current: string | null): string | null {
  if (current !== null && book.readers.some(({ childId }) => childId === current)) {
    return current;
  }
  return book.readers[0]?.childId ?? null;
}

/**
 * One book of the current family at `/books/<id>` (rules.md, 书本页;
 * interfaces.md, 书库和书本（家长）): the book as the family sees it, the
 * family's children, the chosen reading child, the book's units and that
 * child's progress, and the deduplicated credits of the components its items
 * use; acquiring the book, changing who reads it and removing it from the
 * family's books.
 *
 * A read shows its answer only when no newer read started and no change was
 * shown meanwhile, and a change shows its answer only while the page still
 * shows the same book of the same family. Switching the chosen reading child
 * re-fetches contents with `?child=<childId>` and updates only the progress
 * tiles. The page provides its own instance.
 */
@Injectable()
export class BookStore {
  private readonly books = inject(FamilyBooks);
  private readonly pendingTasks = inject(PendingTasks);
  private readonly toaster = inject(Toaster);
  private readonly changes = new BookChanges({
    familyLost: () => {
      this.familyLost();
    },
    bookGone: () => void this.read(),
    readAgain: () => void this.read(),
  });
  private readonly reads = new FreshReads();
  private readonly progressReads = new FreshReads();
  private readonly session = inject(Session);
  private readonly router = inject(Router);

  /** The family and the book shown. */
  private familyId = '';
  private bookId = '';

  private readonly shownBook = signal<BookDetail | null>(null);
  private readonly shownChildren = signal<readonly Child[]>([]);
  private readonly shownSelectedChildId = signal<string | null>(null);
  private readonly shownContents = signal<BookContentsResponse | null>(null);
  private readonly shownCredits = signal<readonly string[]>([]);
  private readonly shownTrouble = signal<BookTrouble | null>(null);

  /** The book as the family sees it; null until it has been read, and while there is trouble. */
  readonly book = this.shownBook.asReadonly();
  /** The family's children in the order they were added. */
  readonly children = this.shownChildren.asReadonly();
  /** The reading child whose progress is shown; null when nobody reads the book. */
  readonly selectedChildId = this.shownSelectedChildId.asReadonly();
  /** The book's units and components, with the selected child's progress when one is chosen. */
  readonly contents = this.shownContents.asReadonly();
  /** Deduplicated credit lines from the manifests of the book's components. */
  readonly credits = this.shownCredits.asReadonly();
  /** Why the page shows no book, if it does not. */
  readonly trouble = this.shownTrouble.asReadonly();
  /** The change to the book running now. */
  readonly busy = this.changes.busy;

  /** Shows the book with the id as the family with the id sees it, read afresh. */
  async open(familyId: string, bookId: string): Promise<void> {
    this.familyId = familyId;
    this.bookId = bookId;
    this.shownChildren.set([]);
    this.resetShown(null);
    await this.read();
  }

  /**
   * Reads the book, children, contents and credits again. A failure while a
   * book is shown leaves it as it is, without a word.
   */
  async load(): Promise<void> {
    await this.read();
  }

  /** Switches the selected reading child and reads that child's progress, rolling back on failure. */
  async selectChild(childId: string): Promise<void> {
    const book = this.shownBook();
    const previous = this.shownSelectedChildId();
    if (
      !book ||
      childId === previous ||
      !book.readers.some((reader) => reader.childId === childId)
    ) {
      return;
    }
    const { familyId, bookId } = this;
    this.reads.wrote();
    this.shownSelectedChildId.set(childId);
    const fresh = this.progressReads.start();
    try {
      const contents = await this.books.contents(familyId, bookId, childId);
      if (fresh() && this.shows(familyId, bookId)) {
        this.shownContents.set(contents);
      }
    } catch (error) {
      if (fresh() && this.shows(familyId, bookId)) {
        this.shownSelectedChildId.set(previous);
        this.progressFailed(error, familyId, bookId);
      }
    }
  }

  /** Takes the book into the family's books, without a word: the button's change is the answer. */
  acquire(): Promise<BookOutcome> {
    return this.change('acquire', async (familyId, book) => {
      this.show(familyId, book.id, await this.books.acquire(familyId, book.id));
    });
  }

  /** Sets the children who read the book, commits the updated detail, then refreshes contents and credits. */
  setReaders(childIds: readonly string[]): Promise<BookOutcome> {
    return this.change('readers', async (familyId, book) => {
      const updated = await this.books.setReaders(familyId, book.id, childIds);
      const selectedChildId = chosenReaderId(updated, this.shownSelectedChildId());
      this.show(familyId, book.id, updated, { selectedChildId });
      await this.refreshProgress(familyId, book.id, selectedChildId);
    });
  }

  /**
   * Removes the book from the family's books, saying 已移除《<title>》. The
   * page stays: the book goes back to 获取, and an inactive book, which the
   * family can no longer see, becomes 找不到这本书.
   */
  remove(): Promise<BookOutcome> {
    return this.change('remove', async (familyId, book) => {
      await this.books.remove(familyId, book.id);
      if (book.status === 'inactive') {
        this.showNotFound(familyId, book.id);
      } else {
        this.show(
          familyId,
          book.id,
          { ...book, acquired: false, readers: [] },
          { selectedChildId: null },
        );
      }
      this.toaster.show(`已移除《${book.title}》`, 'success', 'door');
    });
  }

  /** Runs a change to the book shown, if there is one. */
  private change(
    action: BookAction,
    work: (familyId: string, book: BookDetail) => Promise<void>,
  ): Promise<BookOutcome> {
    const book = this.shownBook();
    if (!book) {
      return Promise.resolve('failed');
    }
    const familyId = this.familyId;
    return this.changes.run(book.id, action, () => work(familyId, book));
  }

  /** Reads the book, children, contents and credits, unless something newer was shown meanwhile. */
  private async read(): Promise<void> {
    const { familyId, bookId } = this;
    const fresh = this.reads.start();
    try {
      const [book, children] = await Promise.all([
        this.books.detail(familyId, bookId),
        this.books.children(familyId),
      ]);
      const childId = chosenReaderId(book, this.shownSelectedChildId());
      const contents = await this.readContents(familyId, bookId, childId);
      const credits = await this.readCredits(contents.components);
      if (fresh()) {
        this.progressReads.wrote();
        this.shownChildren.set(children);
        this.shownSelectedChildId.set(childId);
        this.shownContents.set(contents);
        this.shownCredits.set(credits);
        this.shownTrouble.set(null);
        this.shownBook.set(book);
      }
    } catch (error) {
      if (fresh()) {
        this.readFailed(error);
      }
    }
  }

  /** Refreshes contents and credits after a committed reader change; failures toast without rolling back. */
  private async refreshProgress(
    familyId: string,
    bookId: string,
    childId: string | null,
  ): Promise<void> {
    if (!this.shows(familyId, bookId)) {
      return;
    }
    const fresh = this.progressReads.start();
    try {
      const contents = await this.readContents(familyId, bookId, childId);
      const credits = await this.readCredits(contents.components);
      if (fresh() && this.shows(familyId, bookId)) {
        this.shownContents.set(contents);
        this.shownCredits.set(credits);
      }
    } catch (error) {
      if (fresh() && this.shows(familyId, bookId)) {
        this.progressFailed(error, familyId, bookId);
      }
    }
  }

  /** Tracks the raw fetch for component manifests in Angular stability so initial render waits for it. */
  private async readCredits(components: readonly string[]): Promise<readonly string[]> {
    const done = this.pendingTasks.add();
    try {
      return await readComponentCredits(components);
    } finally {
      done();
    }
  }

  /**
   * Reads the book's contents for `childId` when given; if that child stopped
   * reading the book between `detail` and `contents`, falls back to empty progress.
   */
  private async readContents(
    familyId: string,
    bookId: string,
    childId: string | null,
  ): Promise<BookContentsResponse> {
    if (childId === null) {
      return this.books.contents(familyId, bookId);
    }
    try {
      return await this.books.contents(familyId, bookId, childId);
    } catch (error) {
      if (asApiError(error).code === 'child_not_found') {
        return this.books.contents(familyId, bookId);
      }
      throw error;
    }
  }

  private progressFailed(error: unknown, familyId: string, bookId: string): void {
    const code = asApiError(error).code;
    if (code === 'family_not_found') {
      this.familyLost();
    } else if (code === 'book_not_found') {
      this.showNotFound(familyId, bookId);
    } else if (code === 'child_not_found') {
      void this.read();
    } else if (readTrouble(error) !== null) {
      showSomethingWentWrong(this.toaster);
    }
  }

  /**
   * A read that failed: a family the parent is not in moves the page on, a
   * book the family cannot see is 找不到这本书, and any other failure is
   * shown in place of the book unless a book is shown already, which stays.
   */
  private readFailed(error: unknown): void {
    const trouble = readTrouble(error);
    if (trouble === null) {
      return;
    }
    if (trouble === 'not-found') {
      this.familyLost();
    } else if (trouble.code === 'book_not_found') {
      this.showNotFound(this.familyId, this.bookId);
    } else if (this.shownBook() === null) {
      this.shownTrouble.set(trouble);
    }
  }

  /** Shows the book as a change left it, while the page still shows it for that family. */
  private show(
    familyId: string,
    bookId: string,
    book: BookDetail,
    progress?: BookProgressUpdate,
  ): void {
    if (!this.shows(familyId, bookId)) {
      return;
    }
    this.reads.wrote();
    this.progressReads.wrote();
    if (progress?.selectedChildId !== undefined) {
      this.shownSelectedChildId.set(progress.selectedChildId);
    }
    if (progress?.contents !== undefined) {
      this.shownContents.set(progress.contents);
    }
    this.shownBook.set(book);
  }

  /** Shows 找不到这本书, while the page still shows that book for that family. */
  private showNotFound(familyId: string, bookId: string): void {
    if (this.shows(familyId, bookId)) {
      this.reads.wrote();
      this.progressReads.wrote();
      this.resetShown('book-not-found');
    }
  }

  private shows(familyId: string, bookId: string): boolean {
    return familyId === this.familyId && bookId === this.bookId;
  }

  /**
   * The parent is no longer a member of the family: the page says so while
   * the parent's families are read again, which moves the page to another
   * family, or to the start page when none is left.
   */
  private familyLost(): void {
    this.reads.wrote();
    this.progressReads.wrote();
    this.resetShown('not-found');
    leaveLostFamily(this.session, this.router);
  }

  private resetShown(trouble: BookTrouble | null): void {
    this.shownBook.set(null);
    this.shownContents.set(null);
    this.shownCredits.set([]);
    this.shownSelectedChildId.set(null);
    this.shownTrouble.set(trouble);
  }
}
