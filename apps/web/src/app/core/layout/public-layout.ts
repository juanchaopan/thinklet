import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Logo } from '../../shared/ui/art';
import { SiteFooter } from '../../shared/ui/site-footer';
import { SiteConfig } from '../site-config';

/**
 * The frame of the pages a visitor sees before signing in (the product home,
 * the child login, the visitor unlock landing and the public legal pages):
 * the 40 px planet mark and wordmark linking home at the top, and the public
 * footer with legal links and optional filing notices at the bottom.
 */
@Component({
  selector: 'app-public-layout',
  imports: [Logo, RouterLink, SiteFooter],
  host: { class: 'flex min-h-screen flex-col' },
  template: `
    <header class="w-full">
      <div class="mx-auto flex max-w-[1120px] items-center justify-between px-6 pt-7 pb-4 md:px-10">
        <a routerLink="/" aria-label="好奇星球首页" class="inline-flex min-h-11 items-center">
          <app-logo [height]="40" />
        </a>
      </div>
    </header>
    <main class="flex flex-1 flex-col"><ng-content /></main>
    <app-site-footer [config]="siteConfig.config()" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PublicLayout {
  protected readonly siteConfig = inject(SiteConfig);

  constructor() {
    void this.siteConfig.load();
  }
}
