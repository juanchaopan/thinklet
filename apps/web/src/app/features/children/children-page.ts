import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import type { Child } from '@thinklet/contracts';
import { FamilyTroubleView, followFamily } from '../../core/family-pages';
import { Avatar } from '../../shared/ui/avatar';
import { Button, IconButton } from '../../shared/ui/button';
import { Chip } from '../../shared/ui/card';
import { ConfirmDialog } from '../../shared/ui/confirm-dialog';
import { formatDate } from '../../shared/ui/dates';
import { InputMode } from '../../shared/ui/input-mode';
import { IconBadge, LineIcon } from '../../shared/ui/line-icon';
import { Menu, MenuDivider, MenuItem } from '../../shared/ui/menu';
import { ToolButton } from '../../shared/ui/tool-button';
import { ChildDevicesDialog } from './child-devices-dialog';
import { ChildFormDialog } from './child-form-dialog';
import { ChildQrDialog } from './child-qr-dialog';
import { ChildrenStore } from './children-store';

/** What is open for a child, or for adding one. */
type ChildDialog = 'add' | 'edit' | 'qr' | 'devices' | 'reset' | 'delete';

/** What a child without a password does once the time to set one with the account has run out. */
const SETUP_OVER = '请让孩子扫登录二维码设密码，或者重设密码';

/**
 * The children page at `/families/:familyId/children` (rules.md, 孩子页;
 * look.md, 孩子管理): 孩子 heading with 添加孩子 button, and a white card
 * listing the children in the order they were added, each with a pastel
 * avatar, nickname, monospace account, optional 还没设密码 chip and setup
 * guidance, QR button (显示登录二维码) and action menu (更多操作): 改昵称和账号,
 * 记住的设备, 重设密码 and 删除. With a mouse the actions drop down from the
 * button; on a touch screen they rise in a sheet headed by the child.
 * Without children it shows a centred empty-state card with a seedling badge
 * and 添加孩子. Every parent of the family sees the same page.
 *
 * The children are read again whenever the window comes back to the front,
 * and after a password reset, which gives the child a new time to set one.
 * A family the parent is not in says 找不到这个家庭. The QR code's library is
 * loaded when a QR code is first shown (decision 0032).
 */
@Component({
  selector: 'app-children-page',
  providers: [ChildrenStore],
  imports: [
    Avatar,
    Button,
    ChildDevicesDialog,
    ChildFormDialog,
    ChildQrDialog,
    Chip,
    ConfirmDialog,
    FamilyTroubleView,
    IconBadge,
    IconButton,
    LineIcon,
    Menu,
    MenuDivider,
    MenuItem,
    ToolButton,
  ],
  template: `
    @if (store.problem(); as trouble) {
      <app-family-trouble [trouble]="trouble" (retry)="store.load()" />
    } @else if (store.children(); as children) {
      <div class="mx-auto flex w-full max-w-3xl stagger flex-col gap-6">
        <header class="flex flex-wrap items-center justify-between gap-4">
          <h1 class="text-3xl font-bold tracking-heading text-ink">孩子</h1>
          @if (children.length > 0) {
            <button type="button" appButton [compact]="true" (click)="add()">
              <app-line-icon name="plus" size="sm" />添加孩子
            </button>
          }
        </header>
        @if (children.length > 0) {
          <section class="rounded-card border border-line bg-surface shadow-card">
            <ul class="divide-y divide-line">
              @for (child of children; track child.id) {
                <li
                  class="flex items-start justify-between gap-3 px-5 py-4 sm:items-center sm:px-6"
                >
                  <div class="flex min-w-0 items-start gap-3.5">
                    <app-avatar [name]="child.nickname" [personId]="child.id" size="list" />
                    <div class="min-w-0">
                      <p [id]="nameId(child)" class="text-base font-semibold text-ink">
                        {{ child.nickname }}
                      </p>
                      <div class="mt-0.5 flex flex-wrap items-center gap-2">
                        <p class="max-w-full truncate text-xs text-ink-muted">
                          账号
                          <span class="font-mono tracking-wide text-ink-soft">{{
                            child.account
                          }}</span>
                        </p>
                        @if (!child.passwordSet) {
                          <span appChip="sun" class="shrink-0">还没设密码</span>
                        }
                      </div>
                      @if (!child.passwordSet) {
                        <p class="mt-1 text-xs text-ink-soft">{{ passwordSetup(child) }}</p>
                      }
                    </div>
                  </div>
                  <div class="flex shrink-0 items-center gap-1">
                    <app-tool-button
                      label="显示登录二维码"
                      [describedBy]="nameId(child)"
                      (click)="openFor('qr', child)"
                    >
                      <app-line-icon name="qr" size="md" />
                    </app-tool-button>
                    <button
                      #actions
                      type="button"
                      appIconButton
                      aria-haspopup="menu"
                      aria-label="更多操作"
                      [attr.aria-describedby]="nameId(child)"
                      [attr.aria-expanded]="menuFor() === child.id"
                      [class.bg-tint]="menuFor() === child.id"
                      (click)="menuFor.set(child.id)"
                    >
                      <app-line-icon
                        name="more"
                        size="sm"
                        [class]="menuFor() === child.id ? 'text-accent' : ''"
                      />
                    </button>
                  </div>
                  <app-menu
                    class="contents"
                    [open]="menuFor() === child.id"
                    [label]="child.nickname + '的操作'"
                    [origin]="actions"
                    [dropDown]="!inputMode.touch()"
                    align="end"
                    width="medium"
                    (dismissed)="menuFor.set(null)"
                  >
                    @if (inputMode.touch()) {
                      <div aria-hidden="true" class="flex items-center gap-3 px-3 py-3">
                        <app-avatar [name]="child.nickname" [personId]="child.id" size="list" />
                        <div class="min-w-0">
                          <p class="text-base font-semibold text-ink">{{ child.nickname }}</p>
                          <p class="truncate text-xs text-ink-muted">
                            账号 <span class="font-mono">{{ child.account }}</span>
                          </p>
                        </div>
                      </div>
                      <div role="separator" class="my-1 border-t border-line"></div>
                    }
                    <button type="button" appMenuItem (click)="openFor('edit', child)">
                      <app-line-icon name="pencil" size="sm" class="text-ink-soft" />
                      <span class="font-medium text-ink">改昵称和账号</span>
                    </button>
                    <button type="button" appMenuItem (click)="openFor('devices', child)">
                      <app-line-icon name="device" size="sm" class="text-ink-soft" />
                      <span class="font-medium text-ink">记住的设备</span>
                    </button>
                    <button type="button" appMenuItem (click)="openFor('reset', child)">
                      <app-line-icon name="key" size="sm" class="text-ink-soft" />
                      <span class="font-medium text-ink">重设密码</span>
                    </button>
                    <div appMenuDivider></div>
                    <button
                      type="button"
                      appMenuItem
                      [danger]="true"
                      (click)="openFor('delete', child)"
                    >
                      <app-line-icon name="trash" size="sm" />
                      <span>删除</span>
                    </button>
                  </app-menu>
                </li>
              }
            </ul>
          </section>
        } @else {
          <section
            class="mx-auto mt-2 w-full max-w-empty rounded-card border border-line bg-surface px-6 py-14 text-center shadow-card"
          >
            <div class="flex justify-center">
              <app-icon-badge name="seedling" tone="tint" size="empty" />
            </div>
            <h2 class="mt-5 text-xl font-semibold text-ink">还没有孩子</h2>
            <p class="mt-2 text-sm text-ink-soft">添加孩子后，孩子就能用自己的账号登录。</p>
            <div class="mt-6">
              <button type="button" appButton (click)="add()">
                <app-line-icon name="plus" size="sm" />添加孩子
              </button>
            </div>
          </section>
        }
      </div>
    }
    <app-child-form-dialog
      [open]="dialog() === 'add' || dialog() === 'edit'"
      [child]="formChild()"
      (closed)="close()"
    />
    @if (asked(); as child) {
      @defer (when dialog() === 'qr') {
        <app-child-qr-dialog [open]="dialog() === 'qr'" [child]="child" (closed)="close()" />
      }
      <app-child-devices-dialog
        [open]="dialog() === 'devices'"
        [child]="child"
        (closed)="close()"
      />
      <app-confirm-dialog
        [open]="dialog() === 'reset'"
        icon="key"
        [title]="'重设' + child.nickname + '的密码？'"
        [text]="
          '旧密码马上不能用，已经登录的设备会退出，记住的设备也会一起撤销。之后 48 小时内，' +
          child.nickname +
          '用账号登录就能设新密码；也可以扫登录二维码设。'
        "
        action="重设"
        [busy]="store.busy() === 'reset'"
        (confirmed)="resetPassword(child)"
        (dismissed)="close()"
      />
      <app-confirm-dialog
        [open]="dialog() === 'delete'"
        icon="trash"
        [title]="'删除' + child.nickname + '？'"
        [text]="child.nickname + '的账号、记住的设备、分派给他的书和学习记录都会删掉，不能恢复。'"
        action="删除"
        [danger]="true"
        [busy]="store.busy() === 'delete'"
        (confirmed)="remove(child)"
        (dismissed)="close()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChildrenPage {
  /** The family's id, from the address. */
  readonly familyId = input.required<string>();

  protected readonly store = inject(ChildrenStore);
  protected readonly inputMode = inject(InputMode);

  /** The child whose actions are open. */
  protected readonly menuFor = signal<string | null>(null);
  /** What is open now. */
  protected readonly dialog = signal<ChildDialog | null>(null);
  /**
   * The child last asked about. It stays after the dialog closes, so the
   * dialog keeps its words while it leaves.
   */
  protected readonly asked = signal<Child | null>(null);
  /**
   * The child the form changes, none while it adds a child. It stays after
   * the form closes, so the form keeps its title while it leaves.
   */
  protected readonly formChild = signal<Child | null>(null);

  constructor() {
    followFamily(this.familyId, this.store);
  }

  /** The id of a child's nickname, which the row's buttons are described by. */
  protected nameId(child: Child): string {
    return `app-children-${child.id}`;
  }

  /**
   * For a child without a password: until when the child may set one by
   * logging in with the account, in the family's time zone, while that time
   * has not run out; else how the child sets one now.
   */
  protected passwordSetup(child: Child): string {
    const until = child.passwordSetupUntil;
    if (until === null || Date.parse(until) <= Date.now()) {
      return SETUP_OVER;
    }
    const timeZone = this.store.family()?.timezone ?? 'UTC';
    return `${formatDate(until, timeZone, { withTime: true })} 前可以用账号登录设密码`;
  }

  protected add(): void {
    this.formChild.set(null);
    this.dialog.set('add');
  }

  protected openFor(dialog: ChildDialog, child: Child): void {
    this.menuFor.set(null);
    this.asked.set(child);
    if (dialog === 'edit') {
      this.formChild.set(child);
    }
    this.dialog.set(dialog);
  }

  protected close(): void {
    this.dialog.set(null);
  }

  /**
   * Resets the password once confirmed; the question closes whatever the
   * outcome. Once reset, the children are read again for the child's new
   * time to set a password.
   */
  protected async resetPassword(child: Child): Promise<void> {
    if ((await this.store.resetPassword(child)) === 'done') {
      void this.store.load();
    }
    this.close();
  }

  /** Deletes the child once confirmed; the question closes whatever the outcome. */
  protected async remove(child: Child): Promise<void> {
    await this.store.remove(child);
    this.close();
  }
}
