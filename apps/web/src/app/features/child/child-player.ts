import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import type { BookContentsResponse } from '@thinklet/contracts';
import { CHILD_HOME_PATH, ChildSession } from '../../core/child-session';
import { asApiError, isSignedOut } from '../../core/failures';
import { FreshReads } from '../../core/fresh-reads';
import { PublicLayout } from '../../core/layout/public-layout';
import { pageTitle } from '../../core/page-title';
import {
  bookUnitsFor,
  createScopedLessonLoader,
  isItemNotFoundError,
  lessonPageTitle,
  locateBookItemIn,
  unitLockedReason,
  type LoadedLessonItem,
} from '../../shared/lesson/player/lesson-book';
import { LessonPlayer, type SubmittedPart } from '../../shared/lesson/player/lesson-player';
import { Button } from '../../shared/ui/button';
import { Dialog } from '../../shared/ui/dialog';
import { PageProblem } from '../../shared/ui/page-problem';
import { ChildBooks } from './child-books';
import { PracticeSubmissionQueue } from './practice-submission-queue';
import { StudySessionTimer } from './study-session-timer';

/**
 * Signed-in child's full-screen lecture and practice player at
 * `/child/books/:bookId/items/:name` (optional `?part=<tag>`)
 * (lessons.md, 讲题播放器, 练习播放器, 学习记录; interfaces.md, 书的目录和学习).
 *
 * Fetches book contents and versioned item payloads (retrying once on stale
 * `404 item_not_found`), sends practice submissions through a resilient
 * offline-aware queue, records lecture completion once via `PUT .../watched`,
 * tracks foreground study time via `StudySessionTimer`, and updates browser
 * titles and navigation cleanly.
 */
@Component({
  selector: 'app-child-player',
  providers: [ChildBooks],
  imports: [Button, Dialog, LessonPlayer, PageProblem, PublicLayout],
  template: `
    @if (childSession.status() === 'signed-in') {
      @if (!gone() && !itemMissing() && unitLocked() === null) {
        <app-lesson-player
          viewer="child"
          [scope]="bookId()"
          [itemName]="name()"
          [part]="part()"
          [loadItem]="loader.loadItem"
          [book]="bookUnits()"
          [offline]="offline()"
          (opened)="onOpened($event)"
          (leave)="onLeave()"
          (pick)="onPick($event)"
          (watched)="onWatched($event)"
          (submitPart)="onSubmitPart($event)"
          (retry)="onRetry()"
        />
      }
      <app-dialog
        [open]="gone()"
        title="这本书不在你的书里了"
        icon="search"
        size="bare"
        (dismissed)="toHome()"
      >
        <button type="button" appButton appDialogAction (click)="toHome()">知道了</button>
      </app-dialog>
      <app-dialog
        [open]="itemMissing()"
        title="找不到这道题"
        icon="search"
        size="bare"
        (dismissed)="toContents()"
      >
        <button type="button" appButton appDialogAction (click)="toContents()">返回目录</button>
      </app-dialog>
      <app-dialog
        [open]="unitLocked() !== null"
        [title]="unitLocked() === 'revoked' ? '这本书的解锁授权已失效' : '这部分还没解锁'"
        icon="search"
        size="bare"
        (dismissed)="toContents()"
      >
        <button type="button" appButton appDialogAction (click)="toContents()">知道了</button>
      </app-dialog>
    } @else if (childSession.status() === 'failed') {
      <app-public-layout>
        <div class="px-5 sm:px-8">
          <app-page-problem
            kind="server"
            [requestId]="childSession.failure()?.requestId"
            (action)="retrySession()"
          />
        </div>
      </app-public-layout>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChildPlayer {
  /** Book id from the route parameter. */
  readonly bookId = input.required<string>();
  /** Item name from the route parameter. */
  readonly name = input.required<string>();
  /** Optional practice part tag from `?part=<tag>`. */
  readonly part = input<string | undefined>(undefined);

  protected readonly childSession = inject(ChildSession);
  private readonly books = inject(ChildBooks);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly player = viewChild(LessonPlayer);
  private readonly contentsReads = new FreshReads();

  private readonly contents = signal<BookContentsResponse | null>(null);
  protected readonly offline = signal(false);
  protected readonly gone = signal(false);
  protected readonly itemMissing = signal(false);
  protected readonly unitLocked = signal<'locked' | 'revoked' | null>(null);

  protected readonly bookUnits = computed(() => bookUnitsFor(this.contents(), 'child'));
  private readonly located = computed(() => locateBookItemIn(this.contents(), this.name()));

  private readonly queue: PracticeSubmissionQueue;
  private readonly timer: StudySessionTimer;
  private activeItem: string | null = null;
  private watchedSent = false;

  /** Item loader passed into `LessonPlayer`; handles payload cache, stale-hash retries and errors. */
  protected readonly loader = createScopedLessonLoader<string>({
    role: 'child',
    scope: () => this.bookId(),
    scopeKey: (bookId) => bookId,
    currentContents: () => this.contents(),
    fetchContents: (bookId) => this.fetchContents(bookId),
    fetchItem: (bookId, itemName, version) => this.books.item(bookId, itemName, version),
    onFailure: (error) => this.handleLoadFailure(error),
  });

  constructor() {
    this.queue = this.createSubmissionQueue();
    this.timer = new StudySessionTimer({
      openSession: (bookId, itemName) => this.books.startSession(bookId, itemName),
      updatePeriodic: (sessionId, seconds) => this.books.updateSession(sessionId, seconds),
      onOpenError: (error) => {
        this.handleMidSessionError(error);
      },
    });

    let previousBook: string | null = null;
    let previousItem: string | null = null;
    effect(() => {
      const bookId = this.bookId();
      const itemName = this.name();
      untracked(() => {
        if (previousBook !== null && previousBook !== bookId) {
          this.resetForBook();
        } else if (previousItem !== null && previousItem !== itemName) {
          this.itemMissing.set(false);
          this.unitLocked.set(null);
        }
        previousBook = bookId;
        previousItem = itemName;
      });
    });

    effect(() => {
      const current = this.located();
      if (current !== null) {
        this.title.setTitle(pageTitle(lessonPageTitle(current)));
      }
    });

    inject(DestroyRef).onDestroy(() => {
      this.timer.destroy();
      this.queue.destroy();
    });
  }

  protected onOpened(loaded: LoadedLessonItem): void {
    if (this.activeItem !== loaded.name) {
      this.queue.reset();
    }
    this.activeItem = loaded.name;
    this.watchedSent = false;
    this.timer.start(this.bookId(), loaded.name);
  }

  protected onLeave(): void {
    this.timer.stop();
    this.toContents();
  }

  protected onPick(nextItem: string): void {
    this.timer.stop();
    this.queue.reset();
    void this.router.navigate(['/child/books', this.bookId(), 'items', nextItem]);
  }

  protected onWatched(itemName: string): void {
    if (this.watchedSent) {
      return;
    }
    this.watchedSent = true;
    void this.recordWatched(this.bookId(), itemName);
  }

  protected onSubmitPart(event: SubmittedPart): void {
    this.queue.enqueue({
      bookId: this.bookId(),
      item: event.item,
      part: event.part,
      answers: event.answers,
    });
  }

  protected onRetry(): void {
    this.queue.retry();
  }

  protected toHome(): void {
    void this.router.navigateByUrl(CHILD_HOME_PATH);
  }

  protected toContents(): void {
    void this.router.navigate(['/child/books', this.bookId()]);
  }

  protected async retrySession(): Promise<void> {
    await this.childSession.retry();
  }

  private createSubmissionQueue(): PracticeSubmissionQueue {
    return new PracticeSubmissionQueue({
      send: (entry) => this.books.submitPart(entry.bookId, entry.item, entry.part, entry.answers),
      onScored: (entry, outcome) => {
        if (entry.bookId !== this.bookId()) {
          return;
        }
        this.player()?.scored(entry.item, entry.part, outcome);
        void this.refreshContents(entry.bookId);
      },
      onOfflineChange: (offline) => {
        this.offline.set(offline);
      },
      onBookGone: () => {
        this.showGone();
      },
      onUnitLocked: () => {
        this.showUnitLocked('revoked');
      },
      onItemInvalid: (entry) => {
        if (entry.bookId !== this.bookId() || entry.item !== this.name()) {
          return;
        }
        this.showItemMissing();
      },
    });
  }

  private async fetchContents(bookId: string): Promise<BookContentsResponse> {
    const fresh = this.contentsReads.start();
    const fetched = await this.books.contents(bookId);
    if (fresh() && bookId === this.bookId()) {
      this.contents.set(fetched);
    }
    return fetched;
  }

  private async refreshContents(bookId: string = this.bookId()): Promise<void> {
    try {
      await this.fetchContents(bookId);
    } catch (error) {
      if (
        bookId === this.bookId() &&
        !isSignedOut(error) &&
        asApiError(error).code === 'book_not_found'
      ) {
        this.showGone();
      }
    }
  }

  private async recordWatched(bookId: string, itemName: string): Promise<void> {
    try {
      await this.books.markWatched(bookId, itemName);
      if (bookId === this.bookId()) {
        await this.refreshContents(bookId);
      }
    } catch (error) {
      if (bookId === this.bookId()) {
        this.handleMidSessionError(error);
      }
    }
  }

  private handleMidSessionError(error: unknown): void {
    if (isSignedOut(error)) {
      return;
    }
    const code = asApiError(error).code;
    if (code === 'book_not_found') {
      this.showGone();
    } else if (code === 'unit_locked') {
      this.showUnitLocked('revoked');
    }
  }

  private handleLoadFailure(error: unknown): null {
    if (isSignedOut(error)) {
      return null;
    }
    if (isItemNotFoundError(error)) {
      this.showItemMissing();
      return null;
    }
    const code = asApiError(error).code;
    if (code === 'book_not_found') {
      this.showGone();
      return null;
    }
    if (code === 'unit_locked') {
      this.showUnitLocked(unitLockedReason(this.activeItem, this.contents(), this.located()));
      return null;
    }
    throw error;
  }

  private showUnitLocked(reason: 'locked' | 'revoked'): void {
    this.timer.stop();
    this.queue.reset();
    this.gone.set(false);
    this.itemMissing.set(false);
    this.unitLocked.set(reason);
  }

  private showItemMissing(): void {
    this.timer.stop();
    this.queue.reset();
    this.gone.set(false);
    this.unitLocked.set(null);
    this.itemMissing.set(true);
  }

  private showGone(): void {
    this.timer.stop();
    this.queue.reset();
    this.itemMissing.set(false);
    this.unitLocked.set(null);
    this.gone.set(true);
  }

  private resetForBook(): void {
    this.contentsReads.wrote();
    this.timer.stop();
    this.queue.reset();
    this.loader.clear();
    this.contents.set(null);
    this.gone.set(false);
    this.itemMissing.set(false);
    this.unitLocked.set(null);
    this.activeItem = null;
  }
}
