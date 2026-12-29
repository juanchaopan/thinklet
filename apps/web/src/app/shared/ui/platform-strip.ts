import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LineIcon } from './line-icon';

/**
 * Three compact single-layer platform availability pills shown on the visitor
 * product home and the signed-out unlock landing page (rules.md, 登录和登录状态):
 * active 网页版 · 当前 pill with emerald dot and globe icon, followed by muted
 * iOS and Android 即将推出 pills. Display-only: never calls any API.
 */
@Component({
  selector: 'app-platform-strip',
  imports: [LineIcon],
  host: { class: 'block' },
  template: `
    <ul
      aria-label="支持平台"
      class="flex flex-wrap items-center justify-center gap-2.5"
      [class.lg:justify-start]="align() === 'responsive'"
    >
      <li
        class="inline-flex items-center gap-2 rounded-full border border-line bg-surface/90 px-3.5 py-1.5 text-xs font-medium text-ink"
      >
        <span aria-hidden="true" class="size-2 shrink-0 rounded-full bg-mint-ink"></span>
        <span aria-hidden="true" class="text-mint-ink"><app-line-icon name="globe" /></span>
        <span>网页版 · 当前</span>
      </li>
      <li
        class="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas/80 px-3.5 py-1.5 text-xs font-medium text-ink-muted"
      >
        <span aria-hidden="true"><app-line-icon name="apple" /></span>
        <span>iOS · 即将推出</span>
      </li>
      <li
        class="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas/80 px-3.5 py-1.5 text-xs font-medium text-ink-muted"
      >
        <span aria-hidden="true"><app-line-icon name="android" /></span>
        <span>Android · 即将推出</span>
      </li>
    </ul>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlatformStrip {
  /** `responsive` left-aligns on desktop (`lg:justify-start`); `center` stays centered at all sizes. */
  readonly align = input<'center' | 'responsive'>('center');
}
