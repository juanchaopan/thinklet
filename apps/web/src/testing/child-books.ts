import type { BookContentsResponse, ChildBook, ChildBooksResponse } from '@thinklet/contracts';
import { http, HttpResponse } from 'msw';
import { XIAOMI_ID } from './children';
import { ABRSM_BOOK_ID, RETIRED_BOOK_ID, type FakeLibrary } from './library';
import { worker } from './network';
import { errorBody } from './sample-data';

// The books of the signed-in child as the `/api/child/books*` endpoints
// answer them, read from the fake library's assignments: what the parents of
// 林悦的家 give a child, the child's home and contents pages show.

/**
 * 小米's books as the design draws them on the child's home page, latest
 * assignment first, with whether the child has opened each: 英皇乐理五级精讲,
 * 森林推理大冒险 and 思维探险六级 are new.
 */
const XIAOMI_SHELF: ReadonlyArray<readonly [string, boolean]> = [
  [ABRSM_BOOK_ID, true],
  ['forest-clues', true],
  ['thinking-adventure-grade-6', true],
  ['sound-studio', false],
  ['pattern-hide-and-seek', false],
  [RETIRED_BOOK_ID, false],
];

/** No books assigned yet. */
export const NO_BOOKS: ChildBooksResponse = { books: [], newCount: 0 };

/** The child's books as the api answers them, from the fake library. */
export class FakeChildShelf {
  /** The child signed in on the child's side; 小米 unless a test signs in another. */
  childId = XIAOMI_ID;

  /** Keys `<childId>:<bookId>` that have been marked opened via `PUT .../opened`. */
  readonly opened = new Set<string>();

  /** The books each child read when the fake started. */
  private readonly atStart: ReadonlyMap<string, readonly string[]>;

  constructor(private readonly library: FakeLibrary) {
    this.atStart = new Map(library.children.map(({ id }) => [id, this.readBy(id)]));
  }

  /**
   * The signed-in child's books, latest assignment first. Books assigned
   * after the fake started come first and are new; the books the child had
   * then follow, 小米's in the design's order and new where the design
   * draws them new, the other children's in the library's order. Opening a
   * book clears its `isNew` flag.
   */
  answer(): ChildBooksResponse {
    const now = this.readBy(this.childId);
    const before = this.atStart.get(this.childId) ?? [];
    const given = now.filter((bookId) => !before.includes(bookId)).reverse();
    const kept = this.ordered(before.filter((bookId) => now.includes(bookId)));
    const books = [
      ...given.map((bookId) => this.book(bookId, !this.wasOpened(bookId))),
      ...kept.map((bookId) => this.book(bookId, this.drawnNew(bookId) && !this.wasOpened(bookId))),
    ];
    return { books, newCount: books.filter(({ isNew }) => isNew).length };
  }

  /** One book assigned to the signed-in child, or `404 book_not_found`. */
  detail(bookId: unknown): Response {
    if (typeof bookId !== 'string' || !this.isAssigned(bookId)) {
      return HttpResponse.json(errorBody('book_not_found'), { status: 404 });
    }
    const found = this.answer().books.find((book) => book.id === bookId);
    return found
      ? HttpResponse.json(found)
      : HttpResponse.json(errorBody('book_not_found'), { status: 404 });
  }

  /** Records that the signed-in child opened an assigned book (`204`), or `404 book_not_found`. */
  markOpened(bookId: unknown): Response {
    if (typeof bookId !== 'string' || !this.isAssigned(bookId)) {
      return HttpResponse.json(errorBody('book_not_found'), { status: 404 });
    }
    this.opened.add(this.openKey(bookId));
    return new HttpResponse(null, { status: 204 });
  }

  /** The units and signed-in child's progress for an assigned book, or `404 book_not_found`. */
  contents(bookId: unknown): Response {
    if (typeof bookId !== 'string' || !this.isAssigned(bookId)) {
      return HttpResponse.json(errorBody('book_not_found'), { status: 404 });
    }
    return this.library.contents(bookId, this.childId);
  }

  private isAssigned(bookId: string): boolean {
    return this.readBy(this.childId).includes(bookId);
  }

  private openKey(bookId: string): string {
    return `${this.childId}:${bookId}`;
  }

  private wasOpened(bookId: string): boolean {
    return this.opened.has(this.openKey(bookId));
  }

  /** The ids of the books the child reads now, in the library's order. */
  private readBy(childId: string): string[] {
    return [...this.library.owned]
      .filter(([, readers]) => readers.includes(childId))
      .map(([bookId]) => bookId);
  }

  /** The books in the order the child was given them; 小米's as the design draws them. */
  private ordered(bookIds: readonly string[]): readonly string[] {
    if (this.childId !== XIAOMI_ID) {
      return bookIds;
    }
    const drawn = XIAOMI_SHELF.map(([bookId]) => bookId);
    const rank = (bookId: string) => {
      const index = drawn.indexOf(bookId);
      return index === -1 ? drawn.length : index;
    };
    return [...bookIds].sort((first, second) => rank(first) - rank(second));
  }

  private drawnNew(bookId: string): boolean {
    return (
      this.childId === XIAOMI_ID && XIAOMI_SHELF.some(([drawn, isNew]) => drawn === bookId && isNew)
    );
  }

  private book(bookId: string, isNew: boolean): ChildBook {
    const { id, title, intro, minGrade, maxGrade, subject, status, coverUrl } =
      this.library.card(bookId);
    return { id, title, intro, minGrade, maxGrade, subject, status, coverUrl, isNew };
  }
}

/**
 * Serves `/api/child/books`, `/api/child/books/:bookId`,
 * `/api/child/books/:bookId/opened` and `/api/child/books/:bookId/contents`
 * from the fake library for the signed-in child (小米 unless `childId` is
 * changed). Returns the shelf.
 */
export function stubChildShelf(library: FakeLibrary): FakeChildShelf {
  const shelf = new FakeChildShelf(library);
  worker.use(
    http.get('/api/child/books', () => HttpResponse.json(shelf.answer())),
    http.get('/api/child/books/:bookId', ({ params }) => shelf.detail(params['bookId'])),
    http.put('/api/child/books/:bookId/opened', ({ params }) => shelf.markOpened(params['bookId'])),
    http.get('/api/child/books/:bookId/contents', ({ params }) => shelf.contents(params['bookId'])),
  );
  return shelf;
}

/** Answers `GET /api/child/books` with the books given. */
export function stubChildBooks(response: ChildBooksResponse): void {
  worker.use(http.get('/api/child/books', () => HttpResponse.json(response)));
}

/** Answers `GET /api/child/books/:bookId/contents` for `bookId` with the contents given. */
export function stubChildBookContents(bookId: string, response: BookContentsResponse): void {
  worker.use(http.get(`/api/child/books/${bookId}/contents`, () => HttpResponse.json(response)));
}

/** Records the pathname of every `/api/*` request sent until the current test finishes. */
export function recordApiPaths(): string[] {
  const paths: string[] = [];
  const started = ({ request }: { request: Request }) => {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/')) {
      paths.push(pathname);
    }
  };
  worker.events.on('request:start', started);
  onTestFinished(() => {
    worker.events.removeListener('request:start', started);
  });
  return paths;
}
