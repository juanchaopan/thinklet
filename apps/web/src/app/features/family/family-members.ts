import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { FamilyMember } from '@thinklet/contracts';
import { Avatar } from '../../shared/ui/avatar';
import { IconButton } from '../../shared/ui/button';
import { Chip } from '../../shared/ui/card';
import { ConfirmDialog } from '../../shared/ui/confirm-dialog';
import { InputMode } from '../../shared/ui/input-mode';
import { LineIcon } from '../../shared/ui/line-icon';
import { Menu, MenuItem } from '../../shared/ui/menu';
import { FamilyStore } from './family-store';
import { LeaveFamily } from './leave-family';

/** What the admin is asked to confirm for a member. */
type MemberAction = 'admin' | 'remove';

/**
 * 成员 card: the family's parents in the order they joined, each with a
 * pastel avatar, name, 管理员 crown pill (or 我 pill for a non-admin viewing
 * themselves) and email (— when there is none), with the leave/delete danger
 * footer integrated at the bottom. The admin opens each other member's
 * actions with the button at the end of the row: 设为管理员 and 移出家庭,
 * each confirmed first. With a mouse they drop down from the button; on a
 * touch screen they rise in a sheet headed by the member.
 */
@Component({
  selector: 'app-family-members',
  imports: [Avatar, Chip, ConfirmDialog, IconButton, LeaveFamily, LineIcon, Menu, MenuItem],
  host: { class: 'block' },
  template: `
    @if (store.family(); as family) {
      <section class="rounded-card border border-line bg-surface shadow-card">
        <div class="px-5 pt-5 pb-2 sm:px-6">
          <h2 class="text-base font-semibold text-ink">成员</h2>
        </div>
        <ul class="divide-y divide-line px-5 sm:px-6">
          @for (member of family.members; track member.parentId) {
            <li class="flex items-center justify-between gap-3 py-4">
              <div class="flex min-w-0 items-center gap-3.5">
                <app-avatar [name]="member.name" [personId]="member.parentId" size="list" />
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="text-sm font-semibold text-ink sm:text-base">{{
                      member.name
                    }}</span>
                    @if (member.role === 'admin') {
                      <span appChip="sun"> <app-line-icon name="crown" size="xs" />管理员 </span>
                    }
                    @if (member.you && member.role !== 'admin') {
                      <span
                        class="inline-flex items-center rounded-full bg-surface-container px-2 py-0.5 text-xs font-medium text-ink-muted"
                        >我</span
                      >
                    }
                  </div>
                  <p class="mt-0.5 truncate text-xs text-ink-muted">{{ member.email ?? '—' }}</p>
                </div>
              </div>
              @if (store.admin() && !member.you) {
                <button
                  #actions
                  type="button"
                  appIconButton
                  aria-haspopup="menu"
                  [attr.aria-label]="member.name + '的操作'"
                  [attr.aria-expanded]="menuFor() === member.parentId"
                  [class.bg-tint]="menuFor() === member.parentId"
                  (click)="menuFor.set(member.parentId)"
                >
                  <app-line-icon
                    name="more"
                    size="sm"
                    [class]="menuFor() === member.parentId ? 'text-accent' : ''"
                  />
                </button>
                <app-menu
                  class="contents"
                  [open]="menuFor() === member.parentId"
                  [label]="member.name + '的操作'"
                  [origin]="actions"
                  [dropDown]="!inputMode.touch()"
                  align="end"
                  width="narrow"
                  (dismissed)="menuFor.set(null)"
                >
                  @if (inputMode.touch()) {
                    <div aria-hidden="true" class="flex items-center gap-3 px-3 py-3">
                      <app-avatar [name]="member.name" [personId]="member.parentId" size="list" />
                      <div class="min-w-0">
                        <p class="text-base font-semibold text-ink">{{ member.name }}</p>
                        <p class="truncate text-xs text-ink-muted">{{ member.email ?? '—' }}</p>
                      </div>
                    </div>
                    <div role="separator" class="my-1 border-t border-line"></div>
                  }
                  <button type="button" appMenuItem (click)="ask('admin', member)">
                    <app-line-icon name="crown" size="sm" class="text-accent" />
                    <span class="font-medium text-ink">设为管理员</span>
                  </button>
                  <button type="button" appMenuItem [danger]="true" (click)="ask('remove', member)">
                    <app-line-icon name="door" size="sm" />
                    <span>移出家庭</span>
                  </button>
                </app-menu>
              }
            </li>
          }
        </ul>
        <app-leave-family />
      </section>
    }
    <app-confirm-dialog
      [open]="asking() === 'admin'"
      icon="crown"
      iconTone="sun"
      [title]="'把管理员设给' + askedName() + '？'"
      [text]="askedName() + '将成为「' + familyName() + '」的管理员，你会变成普通家长。'"
      action="设为管理员"
      [busy]="store.busy() === 'admin'"
      (confirmed)="confirm()"
      (dismissed)="asking.set(null)"
    />
    <app-confirm-dialog
      [open]="asking() === 'remove'"
      icon="door"
      [title]="'移出' + askedName() + '？'"
      [text]="askedName() + '将离开「' + familyName() + '」，不再能查看这个家庭的孩子和书本。'"
      action="移出"
      [danger]="true"
      [busy]="store.busy() === 'remove'"
      (confirmed)="confirm()"
      (dismissed)="asking.set(null)"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FamilyMembers {
  protected readonly store = inject(FamilyStore);
  protected readonly inputMode = inject(InputMode);

  /** The member whose actions are open. */
  protected readonly menuFor = signal<string | null>(null);
  /** What the admin is asked to confirm now. */
  protected readonly asking = signal<MemberAction | null>(null);
  /**
   * The member last asked about. It stays after the question closes, so the
   * dialog keeps its words while it leaves.
   */
  private readonly asked = signal<FamilyMember | null>(null);

  protected readonly askedName = computed(() => this.asked()?.name ?? '');
  protected readonly familyName = computed(() => this.store.family()?.name ?? '');

  protected ask(action: MemberAction, member: FamilyMember): void {
    this.menuFor.set(null);
    this.asked.set(member);
    this.asking.set(action);
  }

  /** Carries out what was confirmed; the question closes whatever the outcome. */
  protected async confirm(): Promise<void> {
    const member = this.asked();
    if (!member) {
      return;
    }
    if (this.asking() === 'admin') {
      await this.store.makeAdmin(member);
    } else {
      await this.store.remove(member);
    }
    this.asking.set(null);
  }
}
