import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { SiteConfigResponse } from '@thinklet/contracts';
import { LineIcon } from './line-icon';

/** A link to one of the three public legal documents. */
export interface LegalLink {
  readonly route: string;
  readonly label: string;
}

/** Public legal document links shared by the public footer and profile page. */
export const LEGAL_LINKS: readonly LegalLink[] = [
  { route: '/legal/terms', label: '用户协议' },
  { route: '/legal/privacy', label: '隐私政策' },
  { route: '/legal/children-privacy', label: '儿童个人信息保护规则' },
];

/**
 * The public footer at the bottom of unauthenticated pages (look.md, 布局;
 * rules.md, 登录和登录状态): links to the three legal documents on the left,
 * optional ICP and public-security filing notices plus the copyright notice
 * on the right. Purely presentational; callers supply the loaded config.
 */
@Component({
  selector: 'app-site-footer',
  imports: [LineIcon, RouterLink],
  template: `
    <footer class="mt-auto border-t border-line bg-surface-bright/70 backdrop-blur-md">
      <div
        class="mx-auto flex w-full max-w-[1120px] flex-col items-center justify-between gap-x-6 gap-y-0 px-6 py-2.5 text-center text-xs font-medium text-ink-muted md:flex-row md:px-10 md:text-left"
      >
        <nav
          aria-label="法律协议"
          class="flex flex-wrap items-center justify-center gap-x-6 gap-y-0"
        >
          @for (link of legalLinks; track link.route) {
            <a
              [routerLink]="link.route"
              class="inline-flex min-h-11 items-center text-ink-muted underline-offset-4 hover:text-ink hover:underline"
            >
              {{ link.label }}
            </a>
          }
        </nav>
        <div
          class="flex flex-wrap items-center justify-center gap-x-5 gap-y-0 pb-2 md:justify-end md:pb-0"
        >
          @if (config()?.icpFiling; as icp) {
            <a
              href="https://beian.miit.gov.cn/"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex min-h-11 items-center underline-offset-4 hover:text-ink hover:underline"
            >
              {{ icp }}
            </a>
          }
          @if (config()?.publicSecurityFiling; as ps) {
            <a
              [href]="'https://beian.mps.gov.cn/#/query/webSearch?code=' + ps.code"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex min-h-11 items-center gap-1 underline-offset-4 hover:text-ink hover:underline"
            >
              <app-line-icon name="shield" />
              <span>{{ ps.number }}</span>
            </a>
          }
          <span class="inline-flex min-h-7 items-center text-ink-soft md:min-h-11"
            >© 2026 好奇星球</span
          >
        </div>
      </div>
    </footer>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SiteFooter {
  readonly config = input<SiteConfigResponse | null>(null);

  protected readonly legalLinks = LEGAL_LINKS;
}
