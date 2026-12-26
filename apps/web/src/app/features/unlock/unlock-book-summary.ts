import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { UnlockKeyPreviewResponse } from '@thinklet/contracts';
import { BookCover } from '../../shared/ui/book-tile';
import { Card, Chip } from '../../shared/ui/card';

/**
 * Signed-in book summary card shown at the top of the no-family and
 * confirmation unlock screens (`.docs/design/screens/unlock-no-family` and
 * `unlock-confirm-multi`): cover thumbnail, key badge, book title, and unit
 * permanence summary.
 */
@Component({
  selector: 'app-unlock-book-summary',
  imports: [BookCover, Card, Chip],
  template: `
    <section appCard>
      <div class="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-5">
        <app-book-cover
          class="w-24 shrink-0 rounded-2xl shadow-card sm:w-28"
          [coverUrl]="preview().coverUrl ?? null"
        />
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <span appChip="violet">{{ keyLabel() }}</span>
          </div>
          <h1 class="mt-2 text-2xl leading-snug font-black tracking-tight sm:text-3xl">
            <span class="inline-block">《{{ preview().bookTitle }}》</span>
          </h1>
          <p class="mt-1.5 text-sm leading-relaxed text-ink-soft">{{ unitSummary() }}</p>
        </div>
      </div>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnlockBookSummary {
  readonly preview = input.required<UnlockKeyPreviewResponse>();

  protected readonly keyLabel = computed(() =>
    this.preview().durationDays === null ? '永久解锁钥匙' : '书本解锁钥匙',
  );

  protected readonly unitSummary = computed(() => {
    const { totalUnits, durationDays } = this.preview();
    const duration =
      durationDays === null
        ? '对绑定的单个家庭永久有效'
        : `对绑定的单个家庭 ${String(durationDays)} 天内有效`;
    return `含 ${String(totalUnits)} 个单元，解锁后${duration}，全部单元立即可学。`;
  });
}
