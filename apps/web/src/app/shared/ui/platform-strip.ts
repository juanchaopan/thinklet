import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LineIcon } from './line-icon';

/**
 * Three-pill platform availability strip shown on the visitor product home and
 * the signed-out unlock landing page (look.md, 解锁横幅与平台标识; rules.md,
 * 登录和登录状态): active 网页版 · 当前 pill with globe icon, followed by muted
 * iOS and Android 即将推出 pills. Display-only: never calls any API.
 */
@Component({
  selector: 'app-platform-strip',
  imports: [LineIcon],
  host: { class: 'block' },
  template: `
    <ul
      aria-label="支持平台"
      class="flex flex-col items-center gap-2.5 sm:flex-row sm:flex-wrap sm:justify-center"
      [class.lg:justify-start]="align() === 'responsive'"
    >
      <li
        class="inline-flex items-center gap-2 rounded-full border border-violet/25 bg-surface py-1.5 pr-2.5 pl-2 text-sm font-bold text-ink shadow-card"
      >
        <span
          aria-hidden="true"
          class="flex size-7 items-center justify-center rounded-full bg-tint text-violet"
        >
          <app-line-icon name="globe" />
        </span>
        <span>网页版</span>
        <span
          class="inline-flex items-center gap-1 rounded-full bg-mint px-2 py-0.5 text-xs font-bold text-mint-ink"
        >
          <span aria-hidden="true" class="size-1.5 rounded-full bg-mint-ink"></span>
          <span>当前</span>
        </span>
      </li>
      <li
        class="inline-flex items-center gap-2 rounded-full border border-line bg-surface/80 py-1.5 pr-2.5 pl-2 text-sm font-bold text-ink-soft"
      >
        <span
          aria-hidden="true"
          class="flex size-7 items-center justify-center rounded-full bg-canvas text-ink-muted"
        >
          <app-line-icon name="apple" />
        </span>
        <span>iOS</span>
        <span class="rounded-full bg-canvas px-2 py-0.5 text-xs font-bold text-ink-muted"
          >即将推出</span
        >
      </li>
      <li
        class="inline-flex items-center gap-2 rounded-full border border-line bg-surface/80 py-1.5 pr-2.5 pl-2 text-sm font-bold text-ink-soft"
      >
        <span
          aria-hidden="true"
          class="flex size-7 items-center justify-center rounded-full bg-canvas text-ink-muted"
        >
          <app-line-icon name="android" />
        </span>
        <span>Android</span>
        <span class="rounded-full bg-canvas px-2 py-0.5 text-xs font-bold text-ink-muted"
          >即将推出</span
        >
      </li>
    </ul>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlatformStrip {
  /** `responsive` left-aligns on desktop (`lg:justify-start`); `center` stays centered at all sizes. */
  readonly align = input<'center' | 'responsive'>('center');
}
