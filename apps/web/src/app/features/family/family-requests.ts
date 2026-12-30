import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { countText, waitingText } from '../../core/layout/waiting-count';
import { Avatar } from '../../shared/ui/avatar';
import { Button } from '../../shared/ui/button';
import { Badge, Card } from '../../shared/ui/card';
import { formatDate } from '../../shared/ui/dates';
import { FamilyStore } from './family-store';

/**
 * 等你处理 on the admin's family page (rules.md, 等你处理（管理员）): a row
 * for each join request waiting, newest first, with the applicant's avatar,
 * name, email (— when there is none) and the day they asked in the family's
 * time zone, then 拒绝 and 同意. On phones each row sits in a warm inset box
 * with equal-width buttons; from 640 px rows are hairline-divided with the
 * buttons at the end.
 *
 * A decided row slides out to the right while its height closes; nothing
 * else is said. A row's buttons wait while its request is being decided.
 * The family page shows the card only to the admin, and only while
 * requests wait.
 */
@Component({
  selector: 'app-family-requests',
  imports: [Avatar, Badge, Button, Card],
  host: { class: 'block' },
  template: `
    <section appCard>
      <div class="flex items-center gap-2">
        <h2 class="text-base font-semibold text-ink">等你处理</h2>
        <span appBadge aria-hidden="true">{{ countText(store.requests().length) }}</span>
        <span class="sr-only">{{ waitingText(store.requests().length) }}</span>
      </div>
      <ul class="mt-4 flex flex-col gap-3 sm:block sm:gap-0 sm:divide-y sm:divide-line">
        @for (request of store.requests(); track request.id) {
          <li
            class="flex flex-col gap-3 overflow-hidden rounded-2xl border border-line bg-surface-bright p-4 sm:flex-row sm:items-center sm:justify-between sm:rounded-none sm:border-0 sm:bg-transparent sm:px-0 sm:py-3.5 sm:first:pt-0 sm:last:pb-0"
            [class.animate-slide-away]="store.isLeaving(request.id)"
          >
            <div class="flex min-w-0 items-center gap-3.5">
              <app-avatar [name]="request.name" [personId]="request.parentId" size="list" />
              <div class="min-w-0 flex-1">
                <p [id]="nameId(request.id)" class="text-sm font-semibold text-ink sm:text-base">
                  {{ request.name }}
                </p>
                <p class="mt-0.5 text-xs text-ink-muted sm:truncate">
                  <span>{{ request.email ?? '—' }}</span> ·
                  <span>{{ dayOf(request.createdAt) }}申请</span>
                </p>
              </div>
            </div>
            <div class="grid grid-cols-2 gap-2.5 sm:flex sm:shrink-0 sm:items-center">
              <button
                type="button"
                appButton="secondary"
                [compact]="true"
                [attr.aria-describedby]="nameId(request.id)"
                [disabled]="store.decidingRequests().has(request.id)"
                (click)="store.decide(request, 'reject')"
              >
                拒绝
              </button>
              <button
                type="button"
                appButton
                [compact]="true"
                [attr.aria-describedby]="nameId(request.id)"
                [disabled]="store.decidingRequests().has(request.id)"
                (click)="store.decide(request, 'approve')"
              >
                同意
              </button>
            </div>
          </li>
        }
      </ul>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FamilyRequests {
  protected readonly store = inject(FamilyStore);
  protected readonly countText = countText;
  protected readonly waitingText = waitingText;

  /** The id of the applicant's name in a row, which the row's buttons are described by. */
  protected nameId(requestId: string): string {
    return `app-family-request-${requestId}`;
  }

  /** The day a request was sent, in the family's time zone. */
  protected dayOf(moment: string): string {
    return formatDate(moment, this.store.family()?.timezone ?? 'UTC');
  }
}
