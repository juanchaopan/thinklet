import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  childMeResponseSchema,
  childNicknameSchema,
  type ChildMeResponse,
} from '@thinklet/contracts';
import { Api, type ApiError } from '../../core/api';
import { CHILD_HOME_PATH, ChildSession } from '../../core/child-session';
import { whenBackInFront } from '../../core/connectivity';
import { asApiError, isSignedOut, showSomethingWentWrong } from '../../core/failures';
import { FieldEditing } from '../../core/field-editing';
import { PublicLayout } from '../../core/layout/public-layout';
import { Avatar } from '../../shared/ui/avatar';
import { Button, PRESS } from '../../shared/ui/button';
import { EditableField } from '../../shared/ui/editable-field';
import { fieldHint, type FieldHints } from '../../shared/ui/field-hint';
import { LineIcon } from '../../shared/ui/line-icon';
import { PageProblem } from '../../shared/ui/page-problem';
import { Toaster } from '../../shared/ui/toast';
import { ChildTopBar } from './child-top-bar';

/**
 * The hints for a nickname that cannot be saved, the same as when a parent
 * adds the child (rules.md, 孩子). A nickname is too short only when it is
 * empty, so both say to fill it in.
 */
const NICKNAME_HINTS: FieldHints = {
  required: '请填昵称',
  too_short: '请填昵称',
  too_long: '昵称最多 10 个字',
  invalid: '请填昵称',
};

/** The hint for a nickname that fails the parents' nickname rule, or null when it may be saved. */
export function nicknameHint(value: string): string | null {
  return fieldHint(childNicknameSchema, NICKNAME_HINTS, value);
}

/**
 * The child's own settings at `/child/profile` (rules.md, 孩子的个人设置;
 * look.md, 布局), under the child's top bar, where the avatar shows this page
 * as current. 返回 goes back to the child's home page. One white card holds
 * the child's identity nameplate (pastel avatar, nickname and family pill)
 * above a hairline divider and three horizontal detail rows: the nickname
 * changed with the pencil (in place with a mouse, in the 改昵称 sheet on a
 * touch screen) by the parents' rule and saved with the 已保存 toast, the
 * account and the family's name, which the child cannot change. Under it
 * 退出登录 signs the child out, leaving the children this browser remembers,
 * and opens the child login.
 *
 * The account and the family's name are read when the page opens. When
 * they cannot be, the content under the top bar says the page did not
 * open, with a retry. The child is asked about again whenever the window
 * comes back to the front, so a child deleted or whose password was reset
 * meanwhile goes to the child login.
 */
@Component({
  selector: 'app-child-profile',
  imports: [
    Avatar,
    Button,
    ChildTopBar,
    EditableField,
    LineIcon,
    PageProblem,
    PublicLayout,
    RouterLink,
  ],
  template: `
    @if (child(); as child) {
      <div class="flex min-h-screen flex-col">
        <app-child-top-bar [child]="child" [current]="true" />
        <main class="flex-1 px-6 py-8 md:py-14">
          @if (failure(); as failure) {
            <app-page-problem kind="server" [requestId]="failure.requestId" (action)="load()" />
          } @else if (profile(); as profile) {
            <div class="mx-auto flex w-full max-w-3xl stagger flex-col">
              <div class="mb-5">
                <a [class]="backLink" [routerLink]="homePath">
                  <app-line-icon name="back" size="sm" />返回
                </a>
              </div>
              <h1 class="mb-7 text-3xl font-bold tracking-heading text-ink md:mb-10 md:text-4xl">
                个人设置
              </h1>
              <section
                class="overflow-hidden rounded-card border border-line bg-surface shadow-card"
              >
                <div
                  class="flex items-center gap-4 p-6 md:gap-5 md:p-8"
                  data-testid="profile-identity"
                >
                  <app-avatar [name]="profile.nickname" [personId]="profile.id" size="profile" />
                  <div class="min-w-0 flex-1">
                    <div
                      class="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 md:flex-col md:items-start"
                    >
                      <p class="truncate text-xl font-semibold tracking-heading text-ink">
                        {{ profile.nickname }}
                      </p>
                      <span
                        class="inline-flex items-center rounded-full border border-line bg-tint px-3 py-0.5 text-xs font-medium text-accent"
                      >
                        {{ profile.familyName }}
                      </span>
                    </div>
                    <p class="mt-0.5 text-sm text-ink-muted md:hidden">孩子端账号</p>
                  </div>
                </div>
                <div class="h-px w-full bg-line"></div>
                <dl class="divide-y divide-line">
                  <div
                    class="flex min-h-profile-row-min items-center justify-between gap-4 px-6 py-3.5 md:px-8 md:py-5"
                  >
                    <dt class="shrink-0 text-sm text-ink-muted md:w-24">昵称</dt>
                    <dd class="min-w-0 md:flex-1">
                      <app-editable-field
                        [value]="profile.nickname"
                        label="昵称"
                        action="改昵称"
                        [spread]="true"
                        [validate]="nicknameHint"
                        [editing]="nickname.editing()"
                        [saving]="nickname.saving()"
                        [error]="nickname.serverError()"
                        (started)="nickname.start()"
                        (cancelled)="nickname.stop()"
                        (save)="save($event)"
                      />
                    </dd>
                  </div>
                  <div
                    class="flex min-h-profile-row-min items-center justify-between gap-4 px-6 py-3.5 md:px-8 md:py-5"
                  >
                    <dt class="shrink-0 text-sm text-ink-muted md:w-24">账号</dt>
                    <dd class="md:flex-1">
                      <span
                        class="inline-flex items-center rounded-lg border border-line bg-canvas px-2.5 py-1 font-mono text-sm text-ink-soft md:border-0 md:bg-transparent md:p-0"
                      >
                        {{ profile.account }}
                      </span>
                    </dd>
                  </div>
                  <div
                    class="flex min-h-profile-row-min items-center justify-between gap-4 px-6 py-3.5 md:px-8 md:py-5"
                  >
                    <dt class="shrink-0 text-sm text-ink-muted md:w-24">家庭</dt>
                    <dd class="md:flex-1">
                      <p class="text-base font-medium text-ink">{{ profile.familyName }}</p>
                    </dd>
                  </div>
                </dl>
              </section>
              <div class="mt-6 flex justify-end">
                <button
                  type="button"
                  appButton="secondary"
                  class="w-full shadow-card sm:w-auto"
                  [disabled]="signingOut()"
                  (click)="logout()"
                >
                  <app-line-icon name="door" size="sm" class="text-ink-soft" />退出登录
                </button>
              </div>
            </div>
          }
        </main>
      </div>
    } @else if (childSession.status() === 'failed') {
      <app-public-layout>
        <div class="px-5 sm:px-8">
          <app-page-problem
            kind="server"
            [requestId]="childSession.failure()?.requestId"
            (action)="retry()"
          />
        </div>
      </app-public-layout>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChildProfile {
  protected readonly childSession = inject(ChildSession);
  private readonly api = inject(Api);
  private readonly toaster = inject(Toaster);

  protected readonly homePath = CHILD_HOME_PATH;
  protected readonly backLink = `-ml-3 inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-ink-soft hover:bg-surface-container ${PRESS}`;
  protected readonly nicknameHint = nicknameHint;
  protected readonly child = this.childSession.child;
  /** The child as `/api/child/me` answered, once it has. */
  protected readonly profile = signal<ChildMeResponse | null>(null);
  /** Why the child's settings could not be read. */
  protected readonly failure = signal<ApiError | null>(null);
  protected readonly nickname = new FieldEditing('nickname', NICKNAME_HINTS);
  protected readonly signingOut = signal(false);

  constructor() {
    if (this.childSession.status() === 'signed-in') {
      void this.load();
    }
    whenBackInFront(() => {
      void this.childSession.refresh();
    });
  }

  /** Reads the child's settings; a failure other than a 401 says the page did not open. */
  protected async load(): Promise<void> {
    this.failure.set(null);
    try {
      this.profile.set(await this.api.get('/api/child/me', childMeResponseSchema));
    } catch (error) {
      if (!isSignedOut(error)) {
        this.failure.set(asApiError(error));
      }
    }
  }

  /** Saves the nickname, which the top bar and the greeting show from then on. */
  protected save(nickname: string): Promise<void> {
    return this.nickname.save(
      () =>
        this.api.send(
          'PATCH',
          '/api/child/me',
          { nickname: nickname.trim() },
          childMeResponseSchema,
        ),
      (child) => {
        this.profile.set(child);
        this.childSession.replace(child);
      },
    );
  }

  /** Signs the child out; a failure other than a 401 says 出了点问题 and the child stays. */
  protected async logout(): Promise<void> {
    this.signingOut.set(true);
    try {
      await this.childSession.logout();
    } catch (error) {
      if (!isSignedOut(error)) {
        showSomethingWentWrong(this.toaster);
      }
      this.signingOut.set(false);
    }
  }

  /** Asks for the child again; once the child is there, its settings follow. */
  protected async retry(): Promise<void> {
    if (await this.childSession.retry()) {
      await this.load();
    }
  }
}
