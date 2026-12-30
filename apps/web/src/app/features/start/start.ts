import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import type { MeFamily } from '@thinklet/contracts';
import { whenBackInFront } from '../../core/connectivity';
import { CurrentFamily } from '../../core/current-family';
import { FamilyCreation } from '../../core/family-creation';
import { JoinFamilyDialog } from '../../core/join-family-dialog';
import { JoinRequests } from '../../core/join-requests';
import { MyRequests } from '../../core/my-requests';
import { Session } from '../../core/session';
import { Button } from '../../shared/ui/button';
import { IconBadge } from '../../shared/ui/line-icon';
import { PageProblem } from '../../shared/ui/page-problem';
import { Toaster } from '../../shared/ui/toast';

/**
 * The start page at `/start` for a signed-in parent without a family: an
 * editorial welcome above two equal action cards (creating a family or asking
 * to join one), followed by the parent's own join requests when there are any.
 * An invitation link `/join/<code>` shows this page under the join dialog,
 * filled with the link's code; closing the dialog goes back to `/start`.
 *
 * The requests are read again whenever the window comes back to the front.
 * When the parent turns out to have joined a family meanwhile (a request was
 * approved), that family's home page opens with 你已加入「<name>」. A family
 * the parent creates here is theirs to run, so only a family they are a
 * member of counts as joined.
 */
@Component({
  selector: 'app-start',
  imports: [Button, IconBadge, JoinFamilyDialog, MyRequests, PageProblem],
  host: { class: 'flex flex-1 flex-col' },
  template: `
    @if (store.failure(); as failure) {
      <app-page-problem kind="server" [requestId]="failure.requestId" (action)="reload()" />
    } @else {
      <div class="mx-auto flex w-full max-w-3xl flex-1 stagger flex-col justify-center gap-6">
        <header>
          <h1 class="text-3xl font-bold tracking-heading text-ink">
            你好，{{ session.me()?.name }}！先建立或加入一个家庭吧
          </h1>
          <p class="mt-2 text-sm leading-relaxed text-ink-soft sm:text-base">
            在家庭里为孩子建立账号、分派书本并查看学习进度。
          </p>
        </header>

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5">
          <section class="flex flex-col rounded-card border border-line bg-surface p-6 shadow-card">
            <app-icon-badge name="seedling" tone="tint" size="lg" />
            <h2 class="mt-4 text-lg font-semibold text-ink">创建家庭</h2>
            <p class="mt-1.5 flex-1 text-sm leading-relaxed text-ink-soft">
              如果你是家里第一位使用好奇星球的家长，创建自己的家庭并成为管理员。
            </p>
            <button
              type="button"
              appButton
              class="mt-6 min-h-12 w-full"
              (click)="creation.request()"
            >
              创建家庭
            </button>
          </section>

          <section class="flex flex-col rounded-card border border-line bg-surface p-6 shadow-card">
            <app-icon-badge name="user-plus" tone="tint" size="lg" />
            <h2 class="mt-4 text-lg font-semibold text-ink">申请加入家庭</h2>
            <p class="mt-1.5 flex-1 text-sm leading-relaxed text-ink-soft">
              家里已经有其他人创建了家庭？输入 6 位家庭码申请加入。
            </p>
            <button
              type="button"
              appButton="secondary"
              class="mt-6 min-h-12 w-full"
              (click)="joining.set(true)"
            >
              申请加入家庭
            </button>
          </section>
        </div>

        @if (hasRequests()) {
          <app-my-requests class="mt-2" />
        }
      </div>
    }
    <app-join-family-dialog
      [open]="joining()"
      [code]="code()"
      [leaveTo]="code() === undefined ? undefined : '/start'"
      (closed)="joining.set(false)"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Start {
  /** The family code of an invitation link, from the address `/join/<code>`. */
  readonly code = input<string>();

  protected readonly session = inject(Session);
  protected readonly creation = inject(FamilyCreation);
  protected readonly store = inject(JoinRequests);
  private readonly currentFamily = inject(CurrentFamily);
  private readonly router = inject(Router);
  private readonly toaster = inject(Toaster);

  protected readonly joining = linkedSignal(() => this.code() !== undefined);
  protected readonly hasRequests = computed(() => (this.store.requests()?.length ?? 0) > 0);

  private entered = false;

  constructor() {
    void this.reload();
    whenBackInFront(() => void this.reload());
    effect(() => {
      const joined = this.session.me()?.families.find((family) => family.role === 'member');
      if (joined) {
        untracked(() => this.enter(joined));
      }
    });
  }

  protected reload(): Promise<void> {
    return this.store.load();
  }

  /** Opens the home page of the family the parent has joined, once. */
  private enter(family: MeFamily): void {
    if (this.entered) {
      return;
    }
    this.entered = true;
    this.currentFamily.select(family.id);
    void this.router.navigateByUrl('/');
    this.toaster.show(`你已加入「${family.name}」`, 'success', 'party');
  }
}
