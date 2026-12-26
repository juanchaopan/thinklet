import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PublicLayout } from '../../core/layout/public-layout';
import { SiteConfig } from '../../core/site-config';
import { Button } from '../../shared/ui/button';
import { Card } from '../../shared/ui/card';
import { LineIcon } from '../../shared/ui/line-icon';
import {
  LEGAL_DOCS,
  LEGAL_EFFECTIVE_DATE,
  LEGAL_OPERATOR,
  LEGAL_TABS,
  LEGAL_VERSION,
  type LegalDocKind,
} from './legal-content';

const TAB_BASE =
  'inline-flex min-h-11 items-center rounded-full px-4 text-sm font-bold transition-colors';
const TAB_ACTIVE = `${TAB_BASE} bg-primary text-white`;
const TAB_INACTIVE = `${TAB_BASE} bg-surface text-ink-soft ring-1 ring-line hover:bg-tint hover:text-ink`;

/**
 * Public legal document page at `/legal/terms`, `/legal/privacy` and
 * `/legal/children-privacy` (rules.md, 协议同意与法律协议页; look.md, 布局).
 * Accessible without login to visitors, parents and children alike. Shows
 * the document selected by route data, pill tabs to switch between the three
 * documents, the operator entity and, when configured, the support email.
 */
@Component({
  selector: 'app-legal-page',
  imports: [Button, Card, LineIcon, PublicLayout, RouterLink],
  template: `
    <app-public-layout>
      <article class="mx-auto flex w-full max-w-3xl stagger flex-col gap-6 px-5 pt-2 pb-12 sm:px-8">
        <div>
          <a appButton="text" routerLink="/" class="-ml-3 pl-2">
            <app-line-icon name="back" />返回首页
          </a>
        </div>
        <nav aria-label="协议文档切换" class="flex flex-wrap gap-2">
          @for (tab of tabs; track tab.kind) {
            <a
              [routerLink]="tab.route"
              [attr.aria-current]="tab.kind === doc() ? 'page' : null"
              [class]="tabClass(tab.kind)"
            >
              {{ tab.tabLabel }}
            </a>
          }
        </nav>
        <header class="flex flex-col gap-3">
          <h1 class="text-3xl font-black tracking-tight sm:text-4xl">{{ content().title }}</h1>
          <div class="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-muted">
            <span>版本：{{ version }}</span>
            <span>生效日期：{{ effectiveDate }}</span>
          </div>
          <p class="text-sm leading-relaxed text-ink-soft">{{ content().summary }}</p>
        </header>
        <div appCard>
          <div class="flex flex-col gap-7 sm:p-2">
            @for (section of content().sections; track section.heading) {
              <section class="flex flex-col gap-2.5">
                <h2 class="text-lg font-black text-ink">{{ section.heading }}</h2>
                @for (paragraph of section.paragraphs; track paragraph) {
                  <p class="text-sm leading-7 text-ink-soft">{{ paragraph }}</p>
                }
              </section>
            }
            <div class="border-t border-line pt-5 text-sm leading-7 text-ink-muted">
              <p><strong class="font-bold text-ink">运营主体：</strong>{{ operator }}</p>
              @if (siteConfig.config().supportEmail; as email) {
                <p><strong class="font-bold text-ink">联系邮箱：</strong>{{ email }}</p>
              }
            </div>
          </div>
        </div>
      </article>
    </app-public-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LegalPage {
  /** Which legal document to display, bound from route `data`. */
  readonly doc = input.required<LegalDocKind>();

  protected readonly siteConfig = inject(SiteConfig);
  protected readonly tabs = LEGAL_TABS;
  protected readonly version = LEGAL_VERSION;
  protected readonly effectiveDate = LEGAL_EFFECTIVE_DATE;
  protected readonly operator = LEGAL_OPERATOR;
  protected readonly content = computed(() => LEGAL_DOCS[this.doc()]);

  protected tabClass(kind: LegalDocKind): string {
    return kind === this.doc() ? TAB_ACTIVE : TAB_INACTIVE;
  }
}
