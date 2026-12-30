import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { ApplicantJoinRequest } from '@thinklet/contracts';
import { Button } from '../shared/ui/button';
import { formatDate } from '../shared/ui/dates';
import { IconBadge, LineIcon, type LineIconName } from '../shared/ui/line-icon';
import { JoinRequests } from './join-requests';

interface StatusLook {
  readonly label: string;
  readonly chipClass: string;
  readonly icon?: LineIconName;
  readonly action: string;
  readonly note?: string;
}

/** How each state of a request is shown, and the one action it allows (rules.md, 我的申请). */
const STATUSES: Record<ApplicantJoinRequest['status'], StatusLook> = {
  pending: {
    label: '等待中',
    chipClass: 'bg-sun text-sun-ink',
    icon: 'hourglass',
    action: '撤回',
  },
  approved: {
    label: '已同意',
    chipClass: 'bg-mint text-mint-ink',
    action: '知道了',
  },
  rejected: {
    label: '被拒绝',
    chipClass: 'bg-rose text-rose-ink',
    action: '知道了',
  },
  expired: {
    label: '已失效',
    chipClass: 'bg-surface-container text-ink-muted',
    action: '知道了',
    note: '家庭码已更换',
  },
};

let nextListId = 0;

/**
 * 我的申请: one divided white card holding the signed-in parent's requests,
 * newest first, with the family, its admin, the day the request was sent in
 * that family's time zone, the state chip, and 撤回 for a waiting request or
 * 知道了 for one with a result. Without requests the section is left out, or
 * shows the centered empty card saying 还没有发出过申请 where `showEmpty` asks
 * for it.
 */
@Component({
  selector: 'app-my-requests',
  imports: [Button, IconBadge, LineIcon],
  host: { class: 'block' },
  template: `
    @if (requests().length > 0) {
      <section class="flex flex-col gap-3" [attr.aria-labelledby]="headingId">
        <h2 [id]="headingId" class="text-base font-semibold text-ink">我的申请</h2>
        <ul
          class="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card"
        >
          @for (request of requests(); track request.id) {
            <!-- Keep the appcard attribute on each row so E2E requestCard() selectors stay scoped per request. -->
            <li
              [attr.appcard]="''"
              class="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6"
            >
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span [id]="familyId(request)" class="text-base font-semibold text-ink">{{
                    request.familyName
                  }}</span>
                  <span
                    class="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium"
                    [class]="look(request).chipClass"
                  >
                    @if (look(request).icon; as icon) {
                      <app-line-icon [name]="icon" size="2xs" />
                    }
                    {{ look(request).label }}
                  </span>
                </div>
                <p class="mt-1 text-xs text-ink-soft sm:text-sm">
                  管理员 {{ request.adminName }} · {{ sentOn(request) }}申请
                  @if (look(request).note; as note) {
                    <span aria-hidden="true">&#32;·&#32;</span><span>{{ note }}</span>
                  }
                </p>
              </div>
              <button
                type="button"
                appButton="secondary"
                [compact]="true"
                class="shrink-0"
                [attr.aria-describedby]="familyId(request)"
                [disabled]="store.busy().has(request.id)"
                (click)="act(request)"
              >
                {{ look(request).action }}
              </button>
            </li>
          }
        </ul>
      </section>
    } @else if (showEmpty()) {
      <section
        class="mx-auto mt-2 w-full max-w-empty rounded-card border border-line bg-surface px-6 py-12 text-center shadow-card"
      >
        <div class="flex justify-center">
          <app-icon-badge name="user-plus" tone="tint" size="empty" />
        </div>
        <h2 class="mt-5 text-lg font-semibold text-ink">还没有发出过申请</h2>
        <p class="mt-2 text-sm text-ink-soft">
          拿到家人的 6 位家庭码后，点击上方按钮即可申请加入。
        </p>
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyRequests {
  /** Shows the centered empty state when there are no requests, instead of leaving the section out. */
  readonly showEmpty = input(false);

  protected readonly store = inject(JoinRequests);
  protected readonly requests = computed(() => this.store.requests() ?? []);
  protected readonly headingId = `app-my-requests-${String(nextListId++)}`;

  protected look(request: ApplicantJoinRequest): StatusLook {
    return STATUSES[request.status];
  }

  protected familyId(request: ApplicantJoinRequest): string {
    return `${this.headingId}-${request.id}`;
  }

  protected sentOn(request: ApplicantJoinRequest): string {
    return formatDate(request.createdAt, request.familyTimezone);
  }

  protected act(request: ApplicantJoinRequest): void {
    void (request.status === 'pending'
      ? this.store.withdraw(request)
      : this.store.dismiss(request));
  }
}
