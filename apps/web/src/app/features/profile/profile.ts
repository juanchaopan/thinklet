import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { meResponseSchema, parentNameSchema } from '@thinklet/contracts';
import { Api } from '../../core/api';
import { isSignedOut, showSomethingWentWrong } from '../../core/failures';
import { FieldEditing } from '../../core/field-editing';
import { Session } from '../../core/session';
import { Avatar } from '../../shared/ui/avatar';
import { PRESS } from '../../shared/ui/button';
import { Card } from '../../shared/ui/card';
import { EditableField } from '../../shared/ui/editable-field';
import { fieldHint, type FieldHints } from '../../shared/ui/field-hint';
import { LineIcon } from '../../shared/ui/line-icon';
import { LEGAL_LINKS } from '../../shared/ui/site-footer';
import { Toaster } from '../../shared/ui/toast';
import { DeleteAccount } from './delete-account';

/**
 * The hints for a name that cannot be saved (rules.md, 个人设置). A name is
 * any text, so only an empty or a long one is rejected; a name is too short
 * only when it is empty.
 */
const NAME_HINTS: FieldHints = {
  required: '请填名字',
  too_short: '请填名字',
  too_long: '名字最多 20 个字',
  invalid: '请填名字',
};

/** The hint for a name that fails the shared name rule, or null when it may be saved. */
export function nameHint(value: string): string | null {
  return fieldHint(parentNameSchema, NAME_HINTS, value);
}

/**
 * The parent's own settings at `/profile`: a single white card holding the
 * parent's identity nameplate (pastel avatar, name, desktop email or mobile
 * role pill) above a hairline divider and two horizontal detail rows — the
 * name changed with the pencil (in place with a mouse, in a sheet on a touch
 * screen) and saved with the 已保存 toast, and the email as the identity
 * provider reports it (— when there is none). Below the card sit 退出登录,
 * 删除账号 under a thin line, and the three public legal links anchored to the
 * foot of the page. A parent without a family reaches it from the start page,
 * in the frame without menus, and goes back there with 返回.
 */
@Component({
  selector: 'app-profile',
  imports: [Avatar, Card, DeleteAccount, EditableField, LineIcon, RouterLink],
  host: { class: 'flex flex-1 flex-col' },
  template: `
    @if (session.me(); as me) {
      <div class="mx-auto flex w-full max-w-3xl flex-1 stagger flex-col gap-6">
        <div>
          @if (me.families.length === 0) {
            <a [class]="backLink" routerLink="/start">
              <app-line-icon name="back" size="sm" />返回
            </a>
          }
          <h1
            class="text-3xl font-bold tracking-heading text-ink"
            [class.mt-1]="me.families.length === 0"
          >
            个人设置
          </h1>
        </div>

        <section appCard="flush">
          <div class="flex items-center gap-4 px-6 py-6" data-testid="profile-identity">
            <app-avatar [name]="me.name" [personId]="me.id" size="profile" />
            <div class="min-w-0">
              <p class="truncate text-xl font-bold text-ink">{{ me.name }}</p>
              @if (me.email; as email) {
                <p class="mt-0.5 hidden truncate text-sm text-ink-muted sm:block">{{ email }}</p>
              }
              <span
                class="mt-1.5 inline-flex items-center rounded-full bg-tint px-2.5 py-0.5 text-xs font-medium text-accent sm:hidden"
              >
                家长账号
              </span>
            </div>
          </div>

          <dl class="divide-y divide-line border-t border-line px-6">
            <div class="flex min-h-15 flex-wrap items-center justify-between gap-3 py-3">
              <dt class="shrink-0 text-sm text-ink-muted">名字</dt>
              <dd class="min-w-0">
                <app-editable-field
                  [value]="me.name"
                  label="名字"
                  action="改名字"
                  [validate]="nameHint"
                  [editing]="name.editing()"
                  [saving]="name.saving()"
                  [error]="name.serverError()"
                  (started)="name.start()"
                  (cancelled)="name.stop()"
                  (save)="save($event)"
                />
              </dd>
            </div>
            <div class="flex min-h-15 items-center justify-between gap-3 py-4">
              <dt class="shrink-0 text-sm text-ink-muted">邮箱</dt>
              <dd class="min-w-0 truncate text-sm font-medium text-ink">{{ me.email ?? '—' }}</dd>
            </div>
          </dl>
        </section>

        <div class="flex justify-end">
          <button
            type="button"
            [class]="signOutButton"
            [disabled]="signingOut()"
            (click)="logout()"
          >
            <app-line-icon name="door" size="sm" class="text-ink-soft" />退出登录
          </button>
        </div>

        <app-delete-account />

        <nav
          aria-label="法律协议"
          class="mt-auto flex flex-wrap items-center justify-center gap-x-3 gap-y-1 pt-4 text-xs text-ink-muted"
        >
          @for (link of legalLinks; track link.route; let last = $last) {
            <a
              [routerLink]="link.route"
              class="inline-flex min-h-11 items-center underline-offset-4 hover:text-ink hover:underline"
            >
              {{ link.label }}
            </a>
            @if (!last) {
              <span aria-hidden="true">·</span>
            }
          }
        </nav>
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Profile {
  protected readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly toaster = inject(Toaster);

  protected readonly backLink = `-ml-3 inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-ink-soft hover:bg-surface-container ${PRESS}`;
  protected readonly signOutButton = `inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-line bg-surface px-6 text-sm font-semibold text-ink shadow-card hover:bg-surface-container sm:w-auto ${PRESS}`;
  protected readonly nameHint = nameHint;
  protected readonly legalLinks = LEGAL_LINKS;
  protected readonly name = new FieldEditing('name', NAME_HINTS);
  protected readonly signingOut = signal(false);

  protected save(name: string): Promise<void> {
    return this.name.save(
      () => this.api.send('PATCH', '/api/me', { name: name.trim() }, meResponseSchema),
      (me) => {
        this.session.replace(me);
      },
    );
  }

  /** Signs out here and at the identity provider; a failure other than a 401 says 出了点问题. */
  protected async logout(): Promise<void> {
    this.signingOut.set(true);
    try {
      await this.session.logout();
    } catch (error) {
      if (!isSignedOut(error)) {
        showSomethingWentWrong(this.toaster);
      }
      this.signingOut.set(false);
    }
  }
}
