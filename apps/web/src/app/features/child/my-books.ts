import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { ChildBooksResponse } from '@thinklet/contracts';
import { countText } from '../../core/layout/waiting-count';
import { BookGrid, BookTile } from '../../shared/ui/book-tile';
import { Badge } from '../../shared/ui/card';
import { LineIcon } from '../../shared/ui/line-icon';

/**
 * 我的书 on the child's home page (rules.md, 孩子首页): the books assigned to
 * the child, latest assignment first and all at once, as frameless hardcover
 * tiles on phones and full white cards from tablets upwards. Each card opens
 * the book's contents page at `/child/books/<id>`. A book the child has not
 * opened yet carries 新 over its cover, and the red count beside the heading
 * says how many such books there are; an inactive book carries a warm `sun`
 * 已下架 pill.
 *
 * The count is only a mark; screen readers hear it as part of the heading,
 * "我的书，2 本新书". Without books it shows a centred card with a seedling
 * line-icon badge and 还没有书.
 */
@Component({
  selector: 'app-my-books',
  imports: [Badge, BookGrid, BookTile, LineIcon],
  host: { class: 'block' },
  template: `
    @if (shelf().books.length > 0) {
      <section class="flex flex-col gap-4 md:gap-6">
        <h2
          class="flex items-center gap-2.5 text-xl font-bold tracking-heading text-ink md:text-3xl md:font-semibold"
        >
          我的书
          @if (newCount(); as count) {
            <span appBadge aria-hidden="true">{{ count }}</span>
            <span class="sr-only">，{{ count }} 本新书</span>
          }
        </h2>
        <app-book-grid>
          @for (book of shelf().books; track book.id) {
            <app-book-tile
              [book]="book"
              [isNew]="book.isNew"
              [compactPhone]="true"
              retiredTone="sun"
              [link]="'/child/books/' + book.id"
            />
          }
        </app-book-grid>
      </section>
    } @else {
      <section
        class="mx-auto mt-4 flex w-full max-w-child-empty flex-col items-center rounded-card border border-line bg-surface px-6 py-12 text-center shadow-card md:mt-6 md:py-14"
      >
        <span
          aria-hidden="true"
          class="mb-6 flex size-16 items-center justify-center rounded-2xl border border-line bg-tint text-accent"
        >
          <app-line-icon name="seedling" size="lg" />
        </span>
        <h2 class="text-xl font-semibold tracking-subhead text-ink">还没有书</h2>
        <p class="mt-2 max-w-sm text-base leading-editorial text-ink-muted">
          家长给你分派书以后，会出现在这里。
        </p>
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyBooks {
  readonly shelf = input.required<ChildBooksResponse>();

  /** The count of new books as its badge writes it; empty without new books. */
  protected readonly newCount = computed(() => {
    const count = this.shelf().newCount;
    return count > 0 ? countText(count) : '';
  });
}
