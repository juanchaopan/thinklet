import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { BookStatus } from '@thinklet/contracts';
import { GradeRange, type GradeSpan } from './grade-range';
import { LineIcon } from './line-icon';

/** What a book card shows of a book, the same for the parents' library and a child's books. */
export interface ShownBook extends GradeSpan {
  readonly title: string;
  readonly intro: string;
  readonly subject: { readonly name: string };
  readonly status: BookStatus;
  readonly coverUrl: string | null;
}

/** A label on a cover: a small pill in a top corner. */
const COVER_TAG = 'absolute top-2 rounded-full px-2.5 py-0.5 text-xs font-medium shadow-card';

/**
 * A book's cover at 3:4 (look.md, 书). A book without its own cover yet, or
 * whose cover cannot be read, shows the default one: the tint colour with a
 * line book a third as wide as the cover in the middle. When `spine` is set
 * and an image is shown, a subtle vertical highlight-and-shadow crease runs
 * along the left edge. An inactive book (`retired`) carries 已下架 at the top
 * left (`surface` tone in the parents' library, warm `sun` tone on the child's
 * home); a book the child has not opened yet (`isNew`) carries 新 at the top
 * right. It is as wide as its box unless the owner sizes it, and the owner
 * rounds its corners.
 */
@Component({
  selector: 'app-book-cover',
  imports: [LineIcon],
  host: { class: 'relative block aspect-3/4 overflow-hidden' },
  template: `
    @if (coverUrl() && !broken()) {
      <img
        alt=""
        draggable="false"
        class="block size-full object-cover select-none"
        [src]="coverUrl()"
        (error)="broken.set(true)"
      />
      @if (spine()) {
        <div
          aria-hidden="true"
          class="pointer-events-none absolute inset-y-0 left-0 book-spine-crease"
          [class]="spineWidth() === 'md' ? 'w-3.5' : 'w-3'"
        ></div>
      }
    } @else {
      <div class="flex size-full items-center justify-center bg-tint text-accent">
        <app-line-icon name="book" class="aspect-square w-1/3" />
      </div>
    }
    @if (retired()) {
      <span [class]="retiredBadgeClasses()">已下架</span>
    }
    @if (isNew()) {
      <span [class]="newBadgeClasses">新</span>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookCover {
  /** The cover's address, which changes with the cover; null without a cover. */
  readonly coverUrl = input.required<string | null>();
  readonly retired = input(false);
  /** Badge tone for `已下架`: neutral `surface` in the library or warm `sun` on child home. */
  readonly retiredTone = input<'surface' | 'sun'>('surface');
  readonly isNew = input(false);
  /** Whether to draw the hardcover spine crease along the left edge of a cover image. */
  readonly spine = input(false);
  /** Width of the spine crease: `sm` on cards, `md` on book detail heroes. */
  readonly spineWidth = input<'sm' | 'md'>('sm');

  protected readonly newBadgeClasses = `right-2 bg-badge text-white ${COVER_TAG}`;

  protected readonly retiredBadgeClasses = computed(() => {
    const tone =
      this.retiredTone() === 'sun'
        ? 'border-line bg-sun text-sun-ink'
        : 'border-line/80 bg-surface/95 text-ink-soft';
    return `left-2 border ${tone} ${COVER_TAG}`;
  });

  /** Whether the cover failed to load; a new address is tried afresh. */
  protected readonly broken = linkedSignal({ source: this.coverUrl, computation: () => false });
}

/**
 * A book in a grid (rules.md, 书的卡片; look.md, 书): a white card with an
 * inset 3:4 hardcover cover on top, then the title in at most two lines, the
 * grades and subject such as “五年级～初一 · 逻辑思维” or “四年级～初二 · 编程”,
 * and the introduction in at most two lines. When `compactPhone` is true, the
 * card drops its outer white frame and visually hides the intro below 768 px
 * for a cleaner hardcover gallery on phones while keeping the intro in the DOM.
 * With a `link` the whole card leads there, through the title's link stretched
 * over the card, and with a mouse it lifts a little while hovered. The card's
 * footer flows naturally under the copy; the children marked `appBookTileCorner`
 * sit over the cover's top right. Both stay above the stretched link, so
 * pressing them does not follow it.
 *
 *   <app-book-tile [book]="book" link="/books/…">…footer…</app-book-tile>
 */
@Component({
  selector: 'app-book-tile',
  imports: [BookCover, GradeRange, RouterLink],
  host: { class: 'block' },
  template: `
    <article [class]="articleClasses()">
      <div class="flex flex-col">
        <div class="relative">
          <app-book-cover
            [class]="coverClasses()"
            [coverUrl]="book().coverUrl"
            [retired]="book().status === 'inactive'"
            [retiredTone]="retiredTone()"
            [isNew]="isNew()"
            [spine]="true"
          />
          <div class="absolute top-0.5 right-0.5 z-1 empty:hidden">
            <ng-content select="[appBookTileCorner]" />
          </div>
        </div>
        <div [class]="contentClasses()">
          <h3
            class="line-clamp-2 text-base leading-card-title font-semibold tracking-subtle text-ink"
          >
            @if (link(); as link) {
              <a
                class="outline-none after:absolute after:inset-0 after:rounded-card after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-accent/40"
                [routerLink]="link"
                >{{ book().title }}</a
              >
            } @else {
              {{ book().title }}
            }
          </h3>
          <p class="text-xs leading-normal font-normal text-ink-muted">
            <app-grade-range [grades]="book()" /> · {{ book().subject.name }}
          </p>
          <p [class]="introClasses()">
            {{ book().intro }}
          </p>
        </div>
      </div>
      <div class="flex min-h-11 items-center justify-between gap-1 pt-1 empty:hidden sm:gap-2">
        <ng-content />
      </div>
    </article>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookTile {
  readonly book = input.required<ShownBook>();
  /** Where the card leads; null for a card that leads nowhere. */
  readonly link = input<string | null>(null);
  /** Whether the cover carries 新, for a book the child has not opened yet. */
  readonly isNew = input(false);
  /** Badge tone for `已下架`: neutral `surface` in the library or warm `sun` on child home. */
  readonly retiredTone = input<'surface' | 'sun'>('surface');
  /** Frameless hardcover gallery on phones (< 768 px), full white card from md upwards. */
  readonly compactPhone = input(false);

  protected readonly articleClasses = computed(() => {
    const compact = this.compactPhone();
    const surface = compact
      ? 'md:rounded-card md:border md:border-line md:bg-surface md:p-4 md:shadow-card'
      : 'rounded-card border border-line bg-surface p-3 shadow-card sm:p-4';
    const hoverShadow = compact ? 'md:mouse:hover:shadow-pop' : 'mouse:hover:shadow-pop';
    const hover = this.link()
      ? `transition-[transform,box-shadow] duration-150 mouse:hover:-translate-y-0.5 ${hoverShadow}`
      : '';
    return `relative flex h-full flex-col justify-between gap-3.5 ${surface} ${hover}`;
  });

  protected readonly coverClasses = computed(() =>
    this.compactPhone()
      ? 'rounded-2xl border border-line/70 shadow-card md:rounded-xl md:border-line md:shadow-book-sm'
      : 'rounded-lg border border-ink/8 shadow-book-sm',
  );

  protected readonly contentClasses = computed(() =>
    this.compactPhone() ? 'flex flex-col gap-1 pt-2.5 md:pt-3.5' : 'flex flex-col gap-1 pt-3',
  );

  protected readonly introClasses = computed(() => {
    const clamp = this.compactPhone() ? 'hidden md:line-clamp-2' : 'line-clamp-2';
    return `mt-0.5 text-sm leading-card-body font-normal text-ink-soft ${clamp}`;
  });
}

/**
 * Book cards two to a row where the content is narrowest (phones), three
 * from 576 px of content (tablets) and four from 896 px (the desktop), by
 * the width of the grid's own box.
 */
@Component({
  selector: 'app-book-grid',
  host: { class: '@container block' },
  template: `
    <div class="grid grid-cols-2 gap-4 @xl:grid-cols-3 @xl:gap-5 @4xl:grid-cols-4 @4xl:gap-6">
      <ng-content />
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookGrid {}
