import { ViewportScroller } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChildren,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import type { BookContentItem, BookDetail, BookReader } from '@thinklet/contracts';
import { whenBackInFront } from '../../core/connectivity';
import { CurrentFamily } from '../../core/current-family';
import { FamilyTroubleView } from '../../core/family-pages';
import { LibraryAddress } from '../../core/library-address';
import { pageTitle } from '../../core/page-title';
import { preparePlaybackFromGesture } from '../../shared/lesson/player/playback-boot';
import { Avatar } from '../../shared/ui/avatar';
import { BOOK_HERO_PILL, BookObject, CoverGlow } from '../../shared/ui/book-hero';
import { Button, PRESS } from '../../shared/ui/button';
import { GradeRange } from '../../shared/ui/grade-range';
import { IconBadge, LineIcon } from '../../shared/ui/line-icon';
import { PageProblem } from '../../shared/ui/page-problem';
import { ReadersDialog } from '../../shared/ui/readers-dialog';
import { RemoveBookDialog } from '../../shared/ui/remove-book-dialog';
import { UnitProgress, type UnitItemLink } from '../../shared/ui/unit-progress';
import { WithdrawReadersDialog } from '../../shared/ui/withdraw-readers-dialog';
import { BookStore } from './book-store';

/** What is open for the book. */
type BookDialog = 'add-readers' | 'withdraw' | 'remove';

/** Arrow-key direction for moving through the reading-child radio group. */
const READER_KEY_STEP: Readonly<Record<string, number | undefined>> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/** A button that is only text on the page, 44 px high. */
const TEXT_BUTTON = `inline-flex min-h-11 items-center justify-center rounded-full text-sm font-medium hover:bg-surface-container ${PRESS}`;

/**
 * One book as the current family sees it, at `/books/<id>` (rules.md, 书本页;
 * look.md, 书本页). A luminous warm atmospheric band at the top holds 返回,
 * the cover drawn as a hardcover book, the grades and subject pills, the title
 * and the actions: 获取 while the family does not have the book; once it does,
 * ✓ 已获取 followed by a radio group of reading-child capsules and a dashed +
 * button (or 选择谁能读 while nobody reads it) opening 让谁读, or 还没有孩子 with
 * 去添加孩子 while the family has no children.
 *
 * The full intro follows under the band with no subheading, then the book's
 * units as airy bottom-bar progress tiles for the selected child (clicking
 * opens the parent preview when acquired; non-interactive with
 * 获取以后可以预览每一道题。 when not acquired), then the bottom action line
 * (不让<昵称>读这本书 for the selected child, confirming when that child has
 * learning records; otherwise 从我家的书里移除), and finally the deduplicated
 * component credits footer.
 */
@Component({
  selector: 'app-book-page',
  providers: [BookStore],
  imports: [
    Avatar,
    BookObject,
    Button,
    CoverGlow,
    FamilyTroubleView,
    GradeRange,
    IconBadge,
    LineIcon,
    PageProblem,
    ReadersDialog,
    RemoveBookDialog,
    RouterLink,
    UnitProgress,
    WithdrawReadersDialog,
  ],
  host: { class: 'flex flex-1 flex-col' },
  template: `
    @if (store.trouble(); as trouble) {
      @if (trouble === 'book-not-found') {
        <app-page-problem kind="book-not-found" (action)="toLibrary()" />
      } @else {
        <app-family-trouble [trouble]="trouble" (retry)="store.load()" />
      }
    } @else if (store.book(); as book) {
      <div class="flex stagger flex-col">
        <section
          class="relative -mx-4 -mt-5 overflow-hidden px-4 pt-5 pb-10 sm:-mx-8 sm:px-8 lg:-mx-10 lg:-mt-8 lg:px-10 lg:pt-8 lg:pb-11"
        >
          <app-cover-glow [coverUrl]="book.coverUrl" />
          <div class="relative mx-auto max-w-[1024px]">
            <div class="mb-6">
              <a
                class="-ml-3 inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-ink-soft hover:bg-surface-container {{
                  press
                }}"
                routerLink="/"
                [queryParams]="libraryQuery()"
              >
                <app-line-icon name="back" />返回
              </a>
            </div>
            <div class="flex flex-col items-center gap-7 md:flex-row md:items-end md:gap-10">
              <app-book-object
                class="w-[180px] shrink-0 sm:w-[210px] md:w-[236px]"
                [coverUrl]="book.coverUrl"
                [retired]="book.status === 'inactive'"
              />
              <div
                class="flex min-w-0 flex-1 flex-col items-center text-center md:items-start md:pb-1 md:text-left"
              >
                @if (book.status === 'inactive') {
                  <p
                    class="mb-4 rounded-2xl border border-sun-ink/15 bg-sun px-4 py-2.5 text-sm text-sun-ink"
                  >
                    <span>这本书已下架。</span>
                    @if (book.replacement; as replacement) {
                      <span>可以换成</span>
                      <a
                        class="inline-block font-semibold underline underline-offset-2"
                        [routerLink]="['/books', replacement.id]"
                        >《{{ replacement.title }}》</a
                      >
                    }
                  </p>
                }
                <div class="mb-3 flex flex-wrap justify-center gap-2 md:justify-start">
                  <span class="{{ pill }}"><app-grade-range [grades]="book" /></span>
                  <span class="{{ pill }}">{{ book.subject.name }}</span>
                </div>
                <h1
                  class="mb-5 text-[30px] leading-[1.2] font-bold tracking-[-0.025em] text-ink md:text-[44px]"
                >
                  {{ book.title }}
                </h1>
                @if (book.acquired) {
                  <div class="flex flex-wrap items-center justify-center gap-2.5 md:justify-start">
                    <span
                      class="inline-flex min-h-11 items-center gap-1 rounded-full bg-mint px-4 text-xs font-semibold whitespace-nowrap text-mint-ink"
                    >
                      <app-line-icon name="tick" size="xs" />已获取
                    </span>
                    @if (showUnlockedBadge()) {
                      <span
                        class="inline-flex min-h-11 items-center gap-1 rounded-full bg-mint px-4 text-xs font-semibold whitespace-nowrap text-mint-ink"
                      >
                        <app-line-icon name="tick" size="xs" />已永久解锁全部单元
                      </span>
                    }
                    @if (store.children().length === 0) {
                      <span class="flex flex-wrap items-center justify-center gap-x-1.5 pl-1">
                        <span class="text-sm text-ink-muted">还没有孩子</span>
                        <a
                          class="px-2 font-semibold text-ink underline underline-offset-4 {{
                            textButton
                          }}"
                          [routerLink]="childrenLink()"
                          >去添加孩子</a
                        >
                      </span>
                    } @else {
                      @if (book.readers.length > 0) {
                        <div role="radiogroup" aria-label="在读的孩子" class="contents">
                          @for (reader of book.readers; track reader.childId; let index = $index) {
                            <button
                              #readerRadio
                              type="button"
                              role="radio"
                              [attr.aria-checked]="reader.childId === store.selectedChildId()"
                              [tabIndex]="reader.childId === store.selectedChildId() ? 0 : -1"
                              [class]="readerChipClasses(reader.childId)"
                              (click)="store.selectChild(reader.childId)"
                              (keydown)="onReaderKeydown($event, index)"
                            >
                              <app-avatar
                                [name]="reader.nickname"
                                [personId]="reader.childId"
                                size="chip"
                              />
                              <span>{{ reader.nickname }}</span>
                            </button>
                          }
                        </div>
                      }
                      @if (canAddReaders()) {
                        @if (book.readers.length > 0) {
                          <button
                            type="button"
                            aria-haspopup="dialog"
                            [attr.aria-label]="'让更多孩子读《' + book.title + '》'"
                            class="inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-dashed border-line-strong bg-surface/70 text-ink-soft hover:bg-surface-container {{
                              press
                            }}"
                            (click)="dialog.set('add-readers')"
                          >
                            <app-line-icon name="plus" />
                          </button>
                        } @else {
                          <button
                            type="button"
                            aria-haspopup="dialog"
                            class="inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong bg-surface py-1.5 pr-4 pl-2 text-sm font-medium text-ink shadow-card hover:bg-surface-container {{
                              press
                            }}"
                            (click)="dialog.set('add-readers')"
                          >
                            <span
                              aria-hidden="true"
                              class="flex size-7 shrink-0 items-center justify-center rounded-full border border-dashed border-line-strong text-ink-muted"
                            >
                              <app-line-icon name="plus" size="xs" />
                            </span>
                            <span>选择谁能读</span>
                          </button>
                        }
                      }
                    }
                  </div>
                } @else if (book.status === 'active') {
                  <div class="w-full sm:w-auto">
                    <button
                      type="button"
                      appButton
                      class="w-full sm:w-auto sm:min-w-40"
                      [disabled]="store.busy()?.action === 'acquire'"
                      (click)="store.acquire()"
                    >
                      {{ store.busy()?.action === 'acquire' ? '处理中…' : '获取' }}
                    </button>
                  </div>
                }
              </div>
            </div>
          </div>
        </section>
        <div class="mx-auto w-full max-w-[1024px] space-y-6 md:space-y-8">
          <p class="max-w-[768px] text-base leading-[1.7] font-normal text-ink-soft">
            {{ book.intro }}
          </p>
          @if (trialBanner(); as banner) {
            <section
              aria-label="试学与解锁说明"
              class="flex flex-col justify-between gap-4 rounded-card border border-line bg-tint p-4 sm:flex-row sm:items-center md:px-6 md:py-4"
            >
              <div class="flex items-start gap-3 sm:items-center">
                <app-icon-badge name="key" tone="tint" size="md" class="bg-surface!" />
                <div class="min-w-0">
                  <p class="text-sm font-semibold text-ink">{{ banner.heading }}</p>
                  <p class="mt-0.5 text-sm leading-relaxed text-ink-soft">{{ banner.detail }}</p>
                </div>
              </div>
              <a
                appButton
                [compact]="true"
                routerLink="/unlock"
                class="w-full shrink-0 sm:w-auto sm:min-w-32"
                >输入解锁码</a
              >
            </section>
          }
          @if (units().length > 0) {
            <app-unit-progress
              class="block"
              [units]="units()"
              size="parent"
              [locked]="!book.acquired"
              [showProgress]="book.acquired && book.readers.length > 0"
              [note]="unitProgressNote()"
              [itemLink]="book.acquired ? previewLink : null"
              (linkActivated)="preparePlayback()"
            />
          }
          @if (book.acquired) {
            <div class="flex justify-end border-t border-line pt-4">
              @if (selectedReader(); as reader) {
                <button
                  type="button"
                  class="px-4 text-rose-ink {{ textButton }}"
                  [disabled]="store.busy()?.action === 'readers'"
                  (click)="requestWithdraw(reader)"
                >
                  不让{{ reader.nickname }}读这本书
                </button>
              } @else {
                <button
                  type="button"
                  class="px-4 text-rose-ink {{ textButton }}"
                  (click)="dialog.set('remove')"
                >
                  从我家的书里移除
                </button>
              }
            </div>
          }
          @if (store.credits().length > 0) {
            <footer class="pt-2">
              @for (credit of store.credits(); track credit) {
                <p class="text-xs leading-relaxed text-ink-muted sm:text-right">
                  @for (piece of creditPieces(credit); track $index; let last = $last) {
                    <span class="inline-block">{{ piece }}{{ last ? '' : '，' }}</span>
                  }
                </p>
              }
            </footer>
          }
        </div>
      </div>
    }
    @if (dialogBook(); as book) {
      <app-readers-dialog
        [open]="dialog() === 'add-readers'"
        mode="add"
        [title]="book.title"
        [children]="store.children()"
        [readers]="book.readers"
        [busy]="store.busy()?.action === 'readers'"
        (confirmed)="saveReaders($event)"
        (dismissed)="close()"
      />
      @if (withdrawTarget(); as target) {
        <app-withdraw-readers-dialog
          [open]="dialog() === 'withdraw'"
          [title]="book.title"
          [nicknames]="[target.nickname]"
          [busy]="store.busy()?.action === 'readers'"
          (confirmed)="confirmWithdraw()"
          (dismissed)="close()"
        />
      }
      <app-remove-book-dialog
        [open]="dialog() === 'remove'"
        [title]="book.title"
        [busy]="store.busy()?.action === 'remove'"
        (confirmed)="remove()"
        (dismissed)="close()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookPage {
  /** The id of the book, from the address. */
  readonly bookId = input.required<string>();

  protected readonly store = inject(BookStore);
  protected readonly press = PRESS;
  protected readonly pill = BOOK_HERO_PILL;
  protected readonly textButton = TEXT_BUTTON;
  private readonly currentFamily = inject(CurrentFamily);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly scroller = inject(ViewportScroller);
  private readonly readerRadios = viewChildren<ElementRef<HTMLButtonElement>>('readerRadio');

  /** The query of the library's address to go back to, with the filters it had. */
  protected readonly libraryQuery = inject(LibraryAddress).query;

  /** The family whose view of the book is shown: the current one. */
  private readonly familyId = computed(() => this.currentFamily.family()?.id ?? null);

  protected readonly childrenLink = computed(() => `/families/${this.familyId() ?? ''}/children`);

  /** What is open now for the book. */
  protected readonly dialog = signal<BookDialog | null>(null);

  /** The reader whose withdrawal is being confirmed; kept while the dialog leaves. */
  protected readonly withdrawTarget = signal<BookReader | null>(null);

  /**
   * The book the dialogs are about: the book shown, or the one shown last,
   * so a dialog keeps its words while it leaves.
   */
  protected readonly dialogBook = linkedSignal<BookDetail | null, BookDetail | null>({
    source: this.store.book,
    computation: (book, previous) => book ?? previous?.value ?? null,
  });

  protected readonly units = computed(() => this.store.contents()?.units ?? []);

  private readonly hasNonFreeUnits = computed(() => this.units().some((unit) => !unit.free));
  private readonly hasLockedUnits = computed(() => this.units().some((unit) => unit.locked));

  /** Positive badge for acquired books that have paid units and are permanently unlocked. */
  protected readonly showUnlockedBadge = computed(() => {
    const contents = this.store.contents();
    return contents !== null && contents.unlocked && this.hasNonFreeUnits();
  });

  /** Trial and unlock banner shown above units for acquired books with locked units. */
  protected readonly trialBanner = computed<{ heading: string; detail: string } | null>(() => {
    const book = this.store.book();
    const contents = this.store.contents();
    if (!book?.acquired || !contents || contents.unlocked || !this.hasLockedUnits()) {
      return null;
    }
    const units = contents.units;
    const freeCount = units.filter((unit) => unit.free).length;
    const lockedCount = units.filter((unit) => unit.locked).length;
    const leadingFree = freeCount > 0 && units.slice(0, freeCount).every((unit) => unit.free);
    if (freeCount > 0) {
      return {
        heading: leadingFree
          ? `前 ${String(freeCount)} 个单元免费试学`
          : `${String(freeCount)} 个单元免费试学`,
        detail: `其余 ${String(lockedCount)} 个单元需永久解锁，解锁后当前家庭的全部孩子永久可用。`,
      };
    }
    return {
      heading: '本套课程需解锁学习',
      detail: `解锁后当前家庭的全部孩子可永久学习全部 ${String(units.length)} 个单元。`,
    };
  });

  /** Guidance line shown above units before the family acquires the book. */
  protected readonly unitProgressNote = computed(() => {
    if (this.store.book()?.acquired) {
      return '';
    }
    return this.hasLockedUnits()
      ? '获取以后可以预览免费单元的每一道题。'
      : '获取以后可以预览每一道题。';
  });

  protected readonly selectedReader = computed<BookReader | null>(() => {
    const book = this.store.book();
    const selectedId = this.store.selectedChildId();
    if (!book || selectedId === null) {
      return null;
    }
    return book.readers.find((reader) => reader.childId === selectedId) ?? null;
  });

  /** Whether more children in the family can be assigned to read this active book. */
  protected readonly canAddReaders = computed(() => {
    const book = this.store.book();
    if (book?.status !== 'active') {
      return false;
    }
    const readerIds = new Set(book.readers.map(({ childId }) => childId));
    return this.store.children().some(({ id }) => !readerIds.has(id));
  });

  /** Route builder for previewing an item when the family has acquired the book. */
  protected readonly previewLink: UnitItemLink = (item: BookContentItem) => [
    '/books',
    this.bookId(),
    'items',
    item.name,
  ];

  constructor() {
    let bookShown: string | null = null;
    effect(() => {
      const familyId = this.familyId();
      const bookId = this.bookId();
      untracked(() => {
        if (familyId === null) {
          return;
        }
        if (bookId !== bookShown) {
          bookShown = bookId;
          this.scroller.scrollToPosition([0, 0]);
        }
        this.close();
        void this.store.open(familyId, bookId);
      });
    });
    effect(() => {
      const book = this.store.book();
      const trouble = this.store.trouble();
      if (book) {
        this.title.setTitle(pageTitle(book.title));
      } else if (trouble === 'book-not-found') {
        this.title.setTitle(pageTitle('找不到这本书'));
      }
    });
    whenBackInFront(() => void this.store.load());
  }

  /** Unlocks audio and requests fullscreen synchronously inside the entry click gesture. */
  protected preparePlayback(): void {
    preparePlaybackFromGesture();
  }

  /** 回到书库: the library, with the filters it had. */
  protected toLibrary(): void {
    void this.router.navigate(['/'], { queryParams: this.libraryQuery() });
  }

  protected close(): void {
    this.dialog.set(null);
  }

  /** Splits a credit line at Chinese commas so names never break mid-piece on narrow screens. */
  protected creditPieces(credit: string): string[] {
    return credit.split('，');
  }

  protected readerChipClasses(childId: string): string {
    const state =
      childId === this.store.selectedChildId()
        ? 'border-2 border-accent bg-tint/80 text-ink'
        : 'border border-line bg-surface text-ink-soft hover:bg-surface-container';
    return `inline-flex min-h-11 items-center gap-2 rounded-full py-1.5 pr-4 pl-2 text-sm font-medium ${PRESS} ${state}`;
  }

  /** Moves selection and focus across reading-child radio pills with arrow keys. */
  protected onReaderKeydown(event: KeyboardEvent, index: number): void {
    const readers = this.store.book()?.readers ?? [];
    const step = READER_KEY_STEP[event.key];
    if (step === undefined || readers.length < 2) {
      return;
    }
    event.preventDefault();
    const nextIndex = (index + step + readers.length) % readers.length;
    void this.store.selectChild(readers[nextIndex].childId);
    this.readerRadios().at(nextIndex)?.nativeElement.focus();
  }

  /**
   * Takes the book back from the selected child: confirms first when the child
   * has learning records in this book, otherwise withdraws immediately.
   */
  protected requestWithdraw(reader: BookReader): void {
    if (reader.hasRecords) {
      this.withdrawTarget.set(reader);
      this.dialog.set('withdraw');
      return;
    }
    void this.withdraw(reader);
  }

  /** Withdraws the target reader once confirmed; closes regardless of outcome. */
  protected async confirmWithdraw(): Promise<void> {
    const target = this.withdrawTarget();
    if (target) {
      await this.withdraw(target);
    }
    this.close();
  }

  /** Saves who reads the book; a choice that failed stays open to try again. */
  protected async saveReaders(childIds: readonly string[]): Promise<void> {
    if ((await this.store.setReaders(childIds)) !== 'failed') {
      this.close();
    }
  }

  /** Removes the book once confirmed; the question closes whatever the outcome. */
  protected async remove(): Promise<void> {
    await this.store.remove();
    this.close();
  }

  private async withdraw(reader: BookReader): Promise<void> {
    const book = this.store.book();
    if (!book) {
      return;
    }
    const remaining = book.readers
      .filter(({ childId }) => childId !== reader.childId)
      .map(({ childId }) => childId);
    await this.store.setReaders(remaining);
  }
}
