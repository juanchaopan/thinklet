import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { PRESS } from '../../shared/ui/button';
import { ConfirmDialog } from '../../shared/ui/confirm-dialog';
import { DeleteFamily } from './delete-family';
import { FamilyStore } from './family-store';

let nextNoteId = 0;

/**
 * The danger footer integrated at the bottom of the members card (rules.md,
 * 权限 and 删除家庭; look.md, 家庭管理): 离开家庭 and, for the admin, 删除家庭
 * last. A member leaves after confirming. The admin cannot leave: the button
 * is faded and disabled with the reason before it in `ink-muted`.
 */
@Component({
  selector: 'app-leave-family',
  imports: [ConfirmDialog, DeleteFamily],
  host: { class: 'block' },
  template: `
    @if (store.family(); as family) {
      @if (store.admin()) {
        <div
          class="flex flex-col items-end gap-2.5 border-t border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-end sm:gap-3 sm:px-6"
        >
          <p [id]="noteId" class="text-right text-xs text-ink-muted">
            你还是这个家庭的管理员，先把管理员设给别人才能离开
          </p>
          <div class="flex items-center gap-3">
            <button
              type="button"
              class="inline-flex min-h-11 cursor-default items-center justify-center rounded-full bg-surface-container px-4 text-xs font-semibold text-ink-soft opacity-45"
              disabled
              [attr.aria-describedby]="noteId"
            >
              离开家庭
            </button>
            <app-delete-family />
          </div>
        </div>
      } @else {
        <div class="flex justify-end border-t border-line px-5 py-3.5 sm:px-6">
          <button
            type="button"
            class="inline-flex min-h-11 items-center justify-center rounded-full px-3 text-sm font-semibold text-rose-ink hover:bg-rose/60 {{
              press
            }}"
            (click)="asking.set(true)"
          >
            离开家庭
          </button>
        </div>
      }
      <app-confirm-dialog
        [open]="asking()"
        icon="door"
        [title]="'离开「' + family.name + '」？'"
        text="离开后你将不再能查看这个家庭的孩子和书本，重新加入需要再次申请。"
        action="离开"
        [danger]="true"
        [busy]="store.busy() === 'leave'"
        (confirmed)="leave()"
        (dismissed)="asking.set(false)"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LeaveFamily {
  protected readonly store = inject(FamilyStore);
  protected readonly press = PRESS;
  protected readonly asking = signal(false);
  protected readonly noteId = `app-leave-family-note-${String(nextNoteId++)}`;

  protected async leave(): Promise<void> {
    await this.store.leave();
    this.asking.set(false);
  }
}
