import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { BookCover } from './book-tile';

/** A white pill above a book page's title: the grades or the subject. */
export const BOOK_HERO_PILL =
  'inline-flex items-center rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink-soft';

/**
 * A book's cover drawn as a hardcover book (look.md, 书本页): smaller radius
 * at the spine than on the open edge, a subtle vertical spine crease and a
 * deep soft shadow below. An inactive book (`retired`) carries 已下架 like
 * its card. The owner sets its width.
 */
@Component({
  selector: 'app-book-object',
  imports: [BookCover],
  host: { class: 'block' },
  template: `
    <div
      class="relative overflow-hidden rounded-l-sm rounded-r-xl border border-line/40 shadow-book"
    >
      <app-book-cover
        class="rounded-l-sm rounded-r-xl"
        [coverUrl]="coverUrl()"
        [retired]="retired()"
        [spine]="true"
        spineWidth="md"
      />
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookObject {
  /** The cover's address; null for a book without a cover yet. */
  readonly coverUrl = input.required<string | null>();
  readonly retired = input(false);
}

/**
 * The luminous warm atmospheric band behind the top of a book page (look.md,
 * 书本页): a warm apricot-to-canvas gradient topped with a soft top-left
 * terracotta-amber glow so the hero melts cleanly into the page background.
 * It fills its positioned owner and is purely decorative.
 */
@Component({
  selector: 'app-cover-glow',
  host: {
    'aria-hidden': 'true',
    class:
      'pointer-events-none absolute inset-0 overflow-hidden bg-linear-to-b from-tint via-surface-bright to-canvas',
  },
  template: `
    <div
      class="size-full"
      style="background: radial-gradient(ellipse at top left, rgb(168 82 22 / 0.08), transparent 55%)"
    ></div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoverGlow {
  /** Accepted for caller compatibility with book pages; the band uses a uniform warm glow. */
  readonly coverUrl = input<string | null>(null);
}
