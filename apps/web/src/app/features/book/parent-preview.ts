import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import type { BookContentsResponse } from '@thinklet/contracts';
import { CurrentFamily } from '../../core/current-family';
import { asApiError, isSignedOut } from '../../core/failures';
import { FamilyBooks, leaveLostFamily } from '../../core/family-books';
import { LibraryAddress } from '../../core/library-address';
import { pageTitle } from '../../core/page-title';
import { Session } from '../../core/session';
import {
  bookUnitsFor,
  createScopedLessonLoader,
  isItemNotFoundError,
  lessonPageTitle,
  locateBookItemIn,
  unitLockedReason,
  type LoadedLessonItem,
} from '../../shared/lesson/player/lesson-book';
import { LessonPlayer } from '../../shared/lesson/player/lesson-player';
import { Button } from '../../shared/ui/button';
import { Dialog } from '../../shared/ui/dialog';
import { PageProblem } from '../../shared/ui/page-problem';

/**
 * Parent read-only preview player at `/books/:bookId/items/:name`
 * (lessons.md, 家长预览; interfaces.md, 书库和书本（家长）).
 *
 * Runs `LessonPlayer` in `viewer="parent"` with unredacted item payloads: the
 * title carries 预览, lectures demonstrate answers immediately without
 * waiting, practices lock answers and turn 提交 into 看答案 with no part card,
 * and ZERO write requests (`POST`/`PUT`/`PATCH`/`DELETE`) are ever sent.
 */
@Component({
  selector: 'app-parent-preview',
  imports: [Button, Dialog, LessonPlayer, PageProblem],
  template: `
    @if (bookMissing()) {
      <main class="flex min-h-screen items-center justify-center px-5 py-10">
        <app-page-problem kind="book-not-found" (action)="toLibrary()" />
      </main>
    } @else {
      @if (familyId() !== null && !notAcquired() && !itemMissing() && unitLocked() === null) {
        <app-lesson-player
          viewer="parent"
          [scope]="bookId()"
          [itemName]="name()"
          [loadItem]="loader.loadItem"
          [book]="bookUnits()"
          (opened)="onOpened($event)"
          (leave)="toBook()"
          (pick)="onPick($event)"
        />
      }
      <app-dialog
        [open]="notAcquired()"
        title="这本书已经不在我家的书里了"
        icon="search"
        size="bare"
        (dismissed)="toBook()"
      >
        <button type="button" appButton appDialogAction (click)="toBook()">知道了</button>
      </app-dialog>
      <app-dialog
        [open]="itemMissing()"
        title="找不到这道题"
        icon="search"
        size="bare"
        (dismissed)="toBook()"
      >
        <button type="button" appButton appDialogAction (click)="toBook()">返回书本</button>
      </app-dialog>
      <app-dialog
        [open]="unitLocked() !== null"
        [title]="unitLocked() === 'revoked' ? '这本书的解锁授权已失效' : '这部分还没解锁'"
        icon="key"
        size="bare"
        (dismissed)="toBook()"
      >
        <button type="button" appButton appDialogAction (click)="toBook()">知道了</button>
      </app-dialog>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ParentPreview {
  /** Book id from the route parameter. */
  readonly bookId = input.required<string>();
  /** Item name from the route parameter. */
  readonly name = input.required<string>();

  private readonly books = inject(FamilyBooks);
  private readonly currentFamily = inject(CurrentFamily);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly libraryQuery = inject(LibraryAddress).query;

  protected readonly familyId = computed(() => this.currentFamily.family()?.id ?? null);
  private readonly contents = signal<BookContentsResponse | null>(null);
  protected readonly bookMissing = signal(false);
  protected readonly notAcquired = signal(false);
  protected readonly itemMissing = signal(false);
  protected readonly unitLocked = signal<'locked' | 'revoked' | null>(null);
  private activeItem: string | null = null;

  protected readonly bookUnits = computed(() => bookUnitsFor(this.contents(), 'parent'));
  private readonly located = computed(() => locateBookItemIn(this.contents(), this.name()));

  /** Read-only item loader for parent preview with payload cache and single stale-hash retry. */
  protected readonly loader = createScopedLessonLoader<{ familyId: string; bookId: string }>({
    role: 'parent',
    scope: () => {
      const familyId = this.familyId();
      return familyId === null ? null : { familyId, bookId: this.bookId() };
    },
    scopeKey: ({ familyId, bookId }) => `${familyId}\0${bookId}`,
    currentContents: () => this.contents(),
    fetchContents: ({ familyId, bookId }) => this.fetchContents(familyId, bookId),
    fetchItem: ({ familyId, bookId }, itemName, version) =>
      this.books.item(familyId, bookId, itemName, version),
    onFailure: (error) => this.handleLoadFailure(error),
  });

  constructor() {
    let shown: { scope: string; name: string } | null = null;
    effect(() => {
      const scope = `${this.familyId() ?? ''}\0${this.bookId()}`;
      const itemName = this.name();
      untracked(() => {
        if (shown !== null) {
          if (shown.scope !== scope) {
            this.resetForBook();
          } else if (shown.name !== itemName) {
            this.itemMissing.set(false);
            this.unitLocked.set(null);
          }
        }
        shown = { scope, name: itemName };
      });
    });

    effect(() => {
      const current = this.located();
      if (current !== null) {
        this.title.setTitle(pageTitle(lessonPageTitle(current)));
      } else if (this.bookMissing()) {
        this.title.setTitle(pageTitle('找不到这本书'));
      }
    });
  }

  protected onOpened(loaded: LoadedLessonItem): void {
    this.activeItem = loaded.name;
  }

  protected onPick(nextItem: string): void {
    void this.router.navigate(['/books', this.bookId(), 'items', nextItem]);
  }

  protected toBook(): void {
    void this.router.navigate(['/books', this.bookId()]);
  }

  protected toLibrary(): void {
    void this.router.navigate(['/'], { queryParams: this.libraryQuery() });
  }

  private async fetchContents(familyId: string, bookId: string): Promise<BookContentsResponse> {
    const fetched = await this.books.contents(familyId, bookId);
    if (familyId === this.familyId() && bookId === this.bookId()) {
      this.contents.set(fetched);
    }
    return fetched;
  }

  private handleLoadFailure(error: unknown): null {
    if (isSignedOut(error)) {
      return null;
    }
    if (isItemNotFoundError(error)) {
      this.itemMissing.set(true);
      return null;
    }
    const code = asApiError(error).code;
    if (code === 'family_not_found') {
      leaveLostFamily(this.session, this.router);
      return null;
    }
    if (code === 'book_not_found') {
      this.bookMissing.set(true);
      return null;
    }
    if (code === 'book_not_acquired') {
      this.notAcquired.set(true);
      return null;
    }
    if (code === 'unit_locked') {
      this.unitLocked.set(unitLockedReason(this.activeItem, this.contents(), this.located()));
      return null;
    }
    throw error;
  }

  private resetForBook(): void {
    this.loader.clear();
    this.contents.set(null);
    this.bookMissing.set(false);
    this.notAcquired.set(false);
    this.itemMissing.set(false);
    this.unitLocked.set(null);
    this.activeItem = null;
  }
}
