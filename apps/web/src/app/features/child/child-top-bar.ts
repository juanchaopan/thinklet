import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { SignedInChild } from '@thinklet/contracts';
import { CHILD_PROFILE_PATH } from '../../core/child-session';
import { Logo } from '../../shared/ui/art';
import { Avatar } from '../../shared/ui/avatar';
import { PRESS } from '../../shared/ui/button';

/** Pill back link leading to `/child/home` on signed-in child sub-pages. */
export const CHILD_BACK_LINK = `-ml-3 inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-ink-soft hover:bg-surface-container ${PRESS}`;

/**
 * The sticky translucent parchment top bar of the signed-in child's pages
 * (look.md, 布局): the planet medallion and 好奇星球 wordmark on the left,
 * and the child's pastel avatar pill on the right (showing the nickname from
 * 1024 px) linking to the child's own settings. On the settings page the pill
 * takes the active `tint` surface with an `accent` border and `aria-current`.
 *
 * Screen readers hear "<nickname>的个人设置". The nickname is part of that
 * text, the part shown from 1024 px, so what is seen is always part of what
 * is heard, as with the parent's avatar.
 */
@Component({
  selector: 'app-child-top-bar',
  imports: [Avatar, Logo, RouterLink],
  template: `
    <header class="sticky top-0 z-10 border-b border-line bg-canvas/90 backdrop-blur-md">
      <div class="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4 sm:h-16 sm:px-8">
        <app-logo [height]="36" />
        <a
          [routerLink]="profilePath"
          [attr.aria-current]="current() ? 'page' : null"
          [class]="linkClasses()"
        >
          <app-avatar [name]="child().nickname" [personId]="child().id" size="bar" />
          <span class="sr-only text-sm font-medium lg:not-sr-only">{{
            child().nickname
          }}</span><span class="sr-only">的个人设置</span>
        </a>
      </div>
    </header>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChildTopBar {
  readonly child = input.required<SignedInChild>();
  /** Whether the page is the child's own settings, which the avatar opens. */
  readonly current = input(false);

  protected readonly profilePath = CHILD_PROFILE_PATH;

  protected readonly linkClasses = computed(() => {
    const state = this.current()
      ? 'border-2 border-accent bg-tint text-ink lg:border'
      : 'border border-line bg-surface text-ink hover:border-line-strong';
    return `ml-auto inline-flex min-h-11 min-w-11 items-center justify-center gap-2.5 rounded-full p-1 shadow-pill lg:py-1 lg:pr-3.5 lg:pl-1.5 ${PRESS} ${state}`;
  });
}
