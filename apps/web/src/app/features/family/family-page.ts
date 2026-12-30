import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { FamilyTroubleView, followFamily } from '../../core/family-pages';
import { FamilyCode } from './family-code';
import { FamilyMembers } from './family-members';
import { FamilyName } from './family-name';
import { FamilyRequests } from './family-requests';
import { FamilyStore } from './family-store';
import { FamilyTimeZone } from './family-time-zone';
import { InfoRow } from './info-row';

/**
 * The family page at `/families/:familyId` (rules.md, 家庭 and 等你处理
 * （管理员）; look.md, 家庭管理): the 家庭管理 heading, the family info card
 * (name, time zone and family code), the join requests waiting for the admin,
 * and the members card with its leave/delete footer. Every parent of the
 * family sees the same page; only the admin sees the pencils, the actions
 * and, while any wait, the requests card.
 *
 * A family the parent is not a member of says 找不到这个家庭; a page the
 * server could not open says so with the error number. The family and its
 * requests are read again whenever the window comes back to the front, so a
 * code changed elsewhere shows, in the QR code too, and so do new requests.
 */
@Component({
  selector: 'app-family-page',
  providers: [FamilyStore],
  imports: [
    FamilyCode,
    FamilyMembers,
    FamilyName,
    FamilyRequests,
    FamilyTimeZone,
    FamilyTroubleView,
    InfoRow,
  ],
  template: `
    @if (store.problem(); as trouble) {
      <app-family-trouble [trouble]="trouble" (retry)="store.load()" />
    } @else if (store.family()) {
      <div class="mx-auto flex w-full max-w-3xl stagger flex-col gap-5">
        <h1 class="text-3xl font-bold tracking-heading text-ink">家庭管理</h1>
        <section
          class="divide-y divide-line rounded-card border border-line bg-surface shadow-card"
        >
          <app-info-row label="家庭名称"><app-family-name /></app-info-row>
          <app-info-row label="时区"><app-family-time-zone /></app-info-row>
          <app-info-row label="家庭码"><app-family-code /></app-info-row>
        </section>
        @if (store.admin() && store.requests().length > 0) {
          <app-family-requests />
        }
        <app-family-members />
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FamilyPage {
  /** The family's id, from the address. */
  readonly familyId = input.required<string>();

  protected readonly store = inject(FamilyStore);

  constructor() {
    followFamily(this.familyId, this.store);
  }
}
