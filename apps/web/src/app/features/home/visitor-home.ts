import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PublicLayout } from '../../core/layout/public-layout';
import { loginUrl } from '../../core/login';
import { LoginFailedDialog } from '../../core/login-failed-dialog';
import { Art } from '../../shared/ui/art';
import { Button } from '../../shared/ui/button';
import { PlatformStrip } from '../../shared/ui/platform-strip';
import { AccountDeletedDialog } from './account-deleted-dialog';

/**
 * The product home at `/` for visitors: what the product is, the parents'
 * way in (to the hosted login page, coming back to `returnTo` afterwards)
 * and the children's, plus the 3-pill platform availability strip. The framed
 * study illustration rises into place and its speech bubble pops in above it.
 *
 * `?login=failed` is where a failed sign-in lands: 登录没有成功 covers the
 * page and offers another try. `?account=deleted` is where a parent lands
 * once they deleted their account: 你的账号已删除 covers the page.
 */
@Component({
  selector: 'app-visitor-home',
  imports: [
    Art,
    AccountDeletedDialog,
    Button,
    LoginFailedDialog,
    PlatformStrip,
    PublicLayout,
    RouterLink,
  ],
  template: `
    <app-public-layout>
      <section class="mx-auto my-auto w-full max-w-[1120px] px-6 py-10 md:px-10 md:py-16">
        <div class="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-14">
          <div
            class="flex stagger flex-col items-center text-center lg:col-span-6 lg:items-start lg:text-left"
          >
            <h1
              class="text-[36px] leading-[1.2] font-bold tracking-[-0.025em] text-ink md:text-[48px]"
            >
              把难懂的课，<br />变成好玩的题
            </h1>
            <p class="mt-6 max-w-lg text-base leading-[1.65] font-normal text-ink-soft">
              用有趣的方式带孩子学习难懂、复杂的课程，教他们解题，帮他们整理思路。
            </p>
            <div class="mt-8 flex w-full flex-col items-center gap-3.5 sm:w-auto sm:flex-row">
              <a appButton [href]="loginHref()" class="w-full px-7! sm:w-auto sm:min-w-40"
                >家长登录 / 注册</a
              >
              <a
                appButton="secondary"
                routerLink="/child"
                class="w-full px-7! font-semibold! sm:w-auto sm:min-w-32"
                >孩子登录</a
              >
            </div>
            <div class="mt-10 animate-rise">
              <app-platform-strip align="responsive" />
            </div>
          </div>
          <div aria-hidden="true" class="flex flex-col items-center lg:col-span-6 lg:items-end">
            <div class="flex w-full max-w-[480px] flex-col items-center gap-5">
              <div
                class="flex animate-bubble items-center gap-2.5 self-start rounded-full border border-line bg-surface px-5 py-2.5 shadow-card lg:ml-6"
              >
                <span class="size-2 shrink-0 rounded-full bg-accent/80"></span>
                <p class="text-sm font-medium text-ink">一起把难题想明白吧！</p>
              </div>
              <div
                class="w-full animate-rabbit rounded-[24px] border border-line bg-linear-to-br from-tint/75 via-surface-bright to-surface p-5 shadow-card md:p-7"
              >
                <div
                  class="aspect-4/3 w-full overflow-hidden rounded-[18px] border border-line/70 bg-surface-bright"
                >
                  <img alt="" appArt="rabbit" class="block size-full object-cover select-none" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </app-public-layout>

    <app-login-failed-dialog />
    <app-account-deleted-dialog />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VisitorHome {
  /** The page to come back to after signing in. */
  readonly returnTo = input<string>();

  protected readonly loginHref = computed(() => loginUrl(this.returnTo()));
}
