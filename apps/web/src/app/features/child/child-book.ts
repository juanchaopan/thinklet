import { ViewportScroller } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import type {
  BookContentItem,
  BookContentsResponse,
  ChildBook as ChildBookModel,
  PracticePartProgress,
} from '@thinklet/contracts';
import type { ApiError } from '../../core/api';
import { CHILD_HOME_PATH, ChildSession } from '../../core/child-session';
import { whenBackInFront } from '../../core/connectivity';
import { asApiError, isSignedOut } from '../../core/failures';
import { FreshReads } from '../../core/fresh-reads';
import { PublicLayout } from '../../core/layout/public-layout';
import { pageTitle } from '../../core/page-title';
import { PartCardHost } from '../../shared/lesson/part-card-host';
import { preparePlaybackFromGesture } from '../../shared/lesson/player/playback-boot';
import { BOOK_HERO_PILL, BookObject, CoverGlow } from '../../shared/ui/book-hero';
import { Button, PRESS } from '../../shared/ui/button';
import { Dialog } from '../../shared/ui/dialog';
import { GradeRange } from '../../shared/ui/grade-range';
import { LineIcon } from '../../shared/ui/line-icon';
import { PageProblem } from '../../shared/ui/page-problem';
import {
  UnitProgress,
  type PickedUnitItem,
  type UnitItemLink,
} from '../../shared/ui/unit-progress';
import { ChildBooks } from './child-books';
import { ChildTopBar } from './child-top-bar';

/** A submitted practice whose part-card overlay is open on the contents page. */
interface ActivePracticeCard {
  readonly title: string;
  readonly itemName: string;
  readonly parts: readonly PracticePartProgress[];
}

/**
 * The signed-in child's book contents page at `/child/books/:bookId`
 * (rules.md, 孩子的目录页; look.md, 书本页、单元、小题卡片).
 *
 * Shows the child's top bar, the cover ribbon (back link to child home,
 * cover object, grade range and subject pills, book title) and the book's
 * units with the child's own progress. Opening the book records `opened`
 * once so its 新 mark disappears on the home page. Lectures and unsubmitted
 * practices open the player directly; a submitted practice opens the hosted
 * `part-card` overlay so the child can pick which part to start from. If the
 * book is no longer assigned to the child (`404 book_not_found`), a notice
 * dialog sends the child back to `/child/home`.
 */
@Component({
  selector: 'app-child-book',
  providers: [ChildBooks],
  imports: [
    BookObject,
    Button,
    ChildTopBar,
    CoverGlow,
    Dialog,
    GradeRange,
    LineIcon,
    PageProblem,
    PartCardHost,
    PublicLayout,
    RouterLink,
    UnitProgress,
  ],
  template: `
    @if (child(); as child) {
      <div class="flex min-h-screen flex-col">
        <app-child-top-bar [child]="child" />
        <main class="flex-1 px-4 pt-5 pb-12 sm:px-8 lg:px-10 lg:pt-8 lg:pb-14">
          @if (failure(); as failure) {
            <app-page-problem
              kind="server"
              [requestId]="failure.requestId"
              (action)="retryBook()"
            />
          } @else if (book(); as book) {
            <div class="flex stagger flex-col">
              <section
                class="relative -mx-4 -mt-5 overflow-hidden px-4 pt-5 pb-10 sm:-mx-8 sm:px-8 lg:-mx-10 lg:-mt-8 lg:px-10 lg:pt-6 lg:pb-10"
              >
                <app-cover-glow [coverUrl]="book.coverUrl" />
                <div class="relative mx-auto max-w-5xl">
                  <div class="mb-6">
                    <a [class]="backLink" [routerLink]="homePath">
                      <app-line-icon name="back" size="sm" />返回
                    </a>
                  </div>
                  <div class="flex flex-col items-center gap-6 sm:flex-row sm:items-end md:gap-10">
                    <app-book-object
                      class="w-40 shrink-0 sm:w-48 md:w-52"
                      [coverUrl]="book.coverUrl"
                      [retired]="book.status === 'inactive'"
                    />
                    <div
                      class="flex min-w-0 flex-1 flex-col items-center text-center sm:items-start sm:pb-1 sm:text-left"
                    >
                      <div class="mb-2.5 flex flex-wrap justify-center gap-2 sm:justify-start">
                        <span [class]="pill"><app-grade-range [grades]="book" /></span>
                        <span
                          class="inline-flex items-center rounded-full bg-sun px-3 py-1 text-xs font-medium text-sun-ink"
                        >
                          {{ book.subject.name }}
                        </span>
                      </div>
                      <h1
                        class="text-3xl leading-display font-bold tracking-tight text-ink md:text-5xl md:leading-display"
                      >
                        {{ book.title }}
                      </h1>
                    </div>
                  </div>
                </div>
              </section>
              @if (units().length > 0) {
                <app-unit-progress
                  [units]="units()"
                  size="child"
                  [showProgress]="true"
                  [itemLink]="itemLink"
                  (itemPicked)="openPartCard($event)"
                  (linkActivated)="preparePlayback()"
                />
              }
            </div>
          }
        </main>
      </div>
      <app-part-card-host
        [open]="activePractice() !== null"
        [title]="shownPractice()?.title ?? ''"
        [parts]="shownPractice()?.parts ?? []"
        (picked)="openPart($event)"
        (dismissed)="closePartCard()"
      />
      <app-dialog
        [open]="gone()"
        title="这本书不在你的书里了"
        icon="search"
        size="bare"
        (dismissed)="toHome()"
      >
        <button type="button" appButton appDialogAction (click)="toHome()">知道了</button>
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
export class ChildBook {
  /** The id of the book, from the route parameter. */
  readonly bookId = input.required<string>();

  protected readonly childSession = inject(ChildSession);
  private readonly books = inject(ChildBooks);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly scroller = inject(ViewportScroller);
  private readonly reads = new FreshReads();

  protected readonly homePath = CHILD_HOME_PATH;
  protected readonly pill = BOOK_HERO_PILL;
  protected readonly backLink = `-ml-3 inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-ink-soft hover:bg-surface-container ${PRESS}`;
  protected readonly child = this.childSession.child;

  protected readonly book = signal<ChildBookModel | null>(null);
  private readonly contents = signal<BookContentsResponse | null>(null);
  protected readonly failure = signal<ApiError | null>(null);
  protected readonly gone = signal(false);
  protected readonly activePractice = signal<ActivePracticeCard | null>(null);

  /** Retains the last opened practice's heading and parts while the card closes. */
  protected readonly shownPractice = linkedSignal<
    ActivePracticeCard | null,
    ActivePracticeCard | null
  >({
    source: this.activePractice,
    computation: (practice, previous) => practice ?? previous?.value ?? null,
  });

  protected readonly units = computed(() => this.contents()?.units ?? []);

  /** Links lectures and unsubmitted practices straight to the player; submitted practices open `part-card`. */
  protected readonly itemLink: UnitItemLink = (item: BookContentItem) => {
    if (item.kind === 'practice' && item.submitted) {
      return null;
    }
    return ['/child/books', this.bookId(), 'items', item.name];
  };

  private openedBookId: string | null = null;

  constructor() {
    let bookShown: string | null = null;
    effect(() => {
      const bookId = this.bookId();
      const signedIn = this.childSession.status() === 'signed-in';
      untracked(() => {
        if (!signedIn) {
          return;
        }
        if (bookId !== bookShown) {
          bookShown = bookId;
          this.resetForBook();
          this.scroller.scrollToPosition([0, 0]);
        }
        void this.load(bookId);
      });
    });

    effect(() => {
      const current = this.book();
      if (current) {
        this.title.setTitle(pageTitle(current.title));
      }
    });

    whenBackInFront(() => {
      void this.childSession.refresh();
      if (this.childSession.status() === 'signed-in' && !this.gone()) {
        void this.load(this.bookId());
      }
    });
  }

  /** Unlocks audio and requests fullscreen synchronously inside the entry click gesture. */
  protected preparePlayback(): void {
    preparePlaybackFromGesture();
  }

  /** Opens the `part-card` overlay for a submitted practice. */
  protected openPartCard({ unit, item }: PickedUnitItem): void {
    if (item.kind !== 'practice') {
      return;
    }
    const index = unit.items.filter((entry) => entry.kind === 'practice').indexOf(item) + 1;
    this.activePractice.set({
      title: `练习 ${String(index)} · ${unit.title}`,
      itemName: item.name,
      parts: item.parts,
    });
  }

  /** Navigates to the player starting at the part picked from `part-card`. */
  protected openPart(tag: string): void {
    const practice = this.activePractice();
    this.activePractice.set(null);
    if (!practice) {
      return;
    }
    this.preparePlayback();
    void this.router.navigate(['/child/books', this.bookId(), 'items', practice.itemName], {
      queryParams: { part: tag },
    });
  }

  protected closePartCard(): void {
    this.activePractice.set(null);
  }

  protected toHome(): void {
    void this.router.navigateByUrl(CHILD_HOME_PATH);
  }

  protected retryBook(): void {
    void this.load(this.bookId());
  }

  protected async retrySession(): Promise<void> {
    if (await this.childSession.retry()) {
      await this.load(this.bookId());
    }
  }

  private resetForBook(): void {
    this.reads.wrote();
    this.book.set(null);
    this.contents.set(null);
    this.failure.set(null);
    this.gone.set(false);
    this.activePractice.set(null);
  }

  private async load(bookId: string): Promise<void> {
    const fresh = this.reads.start();
    try {
      const [book, contents] = await Promise.all([
        this.books.book(bookId),
        this.books.contents(bookId),
      ]);
      if (!fresh() || bookId !== this.bookId()) {
        return;
      }
      this.book.set(book);
      this.contents.set(contents);
      this.failure.set(null);
      this.gone.set(false);
      if (this.openedBookId !== bookId) {
        this.openedBookId = bookId;
        void this.markOpened(bookId);
      }
    } catch (error) {
      if (fresh() && bookId === this.bookId()) {
        this.handleReadFailure(error);
      }
    }
  }

  /** Marks the book opened once; a failure never breaks the page unless the current book was revoked. */
  private async markOpened(bookId: string): Promise<void> {
    try {
      await this.books.markOpened(bookId);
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

  private handleReadFailure(error: unknown): void {
    if (isSignedOut(error)) {
      return;
    }
    const apiError = asApiError(error);
    if (apiError.code === 'book_not_found') {
      this.showGone();
      return;
    }
    if (this.book() === null) {
      this.failure.set(apiError);
    }
  }

  private showGone(): void {
    this.activePractice.set(null);
    this.failure.set(null);
    this.gone.set(true);
  }
}
