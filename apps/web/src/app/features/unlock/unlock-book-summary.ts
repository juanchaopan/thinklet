import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { UnlockKeyPreviewResponse } from '@thinklet/contracts';
import { BookCover } from '../../shared/ui/book-tile';
import { Card } from '../../shared/ui/card';

/**
 * Signed-in book summary card shown at the top of the no-family and
 * confirmation unlock screens (`.docs/design/screens/unlock-no-family` and
 * `unlock-confirm-multi`): hardcover thumbnail, book title, optional masked
 * code hint pill, and unit/permanence metadata pills.
 */
@Component({
  selector: 'app-unlock-book-summary',
  imports: [BookCover, Card],
  template: `
    <section appCard>
      <div class="flex items-start gap-4 sm:items-center sm:gap-5">
        <app-book-cover
          class="w-16 shrink-0 rounded-l-sm rounded-r-lg border border-ink/10 shadow-book-sm sm:w-20"
          [coverUrl]="preview().coverUrl ?? null"
          [spine]="true"
        />
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <h1 class="text-lg font-bold tracking-subhead text-ink sm:text-xl">
              《{{ preview().bookTitle }}》
            </h1>
            @if (codeHint(); as hint) {
              <span
                class="hidden rounded-full border border-line bg-surface-container px-3 py-1 font-mono text-xs font-medium tracking-wider text-ink-soft sm:inline-flex"
              >
                {{ hint }}
              </span>
            }
          </div>
          <p class="mt-1 text-xs leading-relaxed text-ink-soft">{{ unitSummary() }}</p>
          <div class="mt-2 flex flex-wrap items-center gap-2">
            <span
              class="inline-flex items-center rounded-full bg-surface-container px-2.5 py-1 text-xs font-medium text-ink-soft"
            >
              共 {{ preview().totalUnits }} 个单元
            </span>
            <span
              class="inline-flex items-center gap-1.5 rounded-full bg-mint px-2.5 py-1 text-xs font-medium text-mint-ink"
            >
              <span aria-hidden="true" class="size-1.5 rounded-full bg-mint-ink"></span>
              {{ durationBadge() }}
            </span>
          </div>
        </div>
      </div>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnlockBookSummary {
  readonly preview = input.required<UnlockKeyPreviewResponse>();
  /** Optional masked key suffix (e.g. `••••-V5TZ`) when redeemed from a direct code. */
  readonly codeHint = input<string | null>(null);

  protected readonly durationBadge = computed(() => {
    const { durationDays } = this.preview();
    return durationDays === null ? '永久有效' : `${String(durationDays)} 天内有效`;
  });

  protected readonly unitSummary = computed(() => {
    const { totalUnits, durationDays } = this.preview();
    const duration =
      durationDays === null
        ? '对绑定的单个家庭永久有效'
        : `对绑定的单个家庭 ${String(durationDays)} 天内有效`;
    return `含 ${String(totalUnits)} 个单元，解锁后${duration}，全部单元立即可学。`;
  });
}
