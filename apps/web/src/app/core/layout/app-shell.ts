import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
  type IsActiveMatchOptions,
} from '@angular/router';
import { filter, map } from 'rxjs';
import { Logo } from '../../shared/ui/art';
import { Avatar } from '../../shared/ui/avatar';
import { Badge, Dot } from '../../shared/ui/card';
import { LineIcon, type LineIconName } from '../../shared/ui/line-icon';
import { PopOnChange } from '../../shared/ui/pop-on-change';
import { CreateFamilyDialog } from '../create-family-dialog';
import { CurrentFamily } from '../current-family';
import { FamilyCreation } from '../family-creation';
import { Session } from '../session';
import { FamilySwitcher } from './family-switcher';
import { PARENT_PAGES } from './parent-pages';
import { UserMenu } from './user-menu';
import { countText, unreadMessagesText, waitingText } from './waiting-count';

/**
 * How an entry of the family's pages is current: `page` on its own page,
 * `true` on a page that belongs to it (a book's page belongs to 书库), and
 * null elsewhere. It is the entry's `aria-current`.
 */
type Current = 'page' | 'true' | null;

interface NavItem {
  readonly label: string;
  readonly icon: LineIconName;
  readonly link: string;
  /** The number of join requests waiting, shown as a red count when there are any. */
  readonly count: number;
  readonly current: Current;
}

/** The path of an address, without its query and fragment. */
function pathOf(url: string): string {
  return url.split(/[?#]/, 1)[0] ?? url;
}

/** How the entry leading to `link` is current on `path`; pages under `section` belong to it. */
function currentOf(path: string, link: string, section?: string): Current {
  if (path === link) {
    return 'page';
  }
  return section !== undefined && path.startsWith(section) ? 'true' : null;
}

/**
 * The frame of the signed-in pages (look.md, 布局). The navigation has two
 * parts: the current family's pages (书库, 孩子 and 家庭管理, the same for
 * every parent of the family) under the family switcher, and the parent's
 * own pages (消息, 输入解锁码, 加入家庭, 个人设置) under the parent's avatar
 * and name.
 *
 * From 1024 px a 248 px canvas-tinted sidebar holds the logo, the single-line
 * family switcher pill, the family's pages and, anchored at the bottom under
 * a hairline border, the parent's group; there is no bar above the content.
 * Below that a translucent frosted top bar holds the compact logo, the family
 * switcher and the avatar, which opens the parent's menu, and the family's
 * pages are a fixed frosted tab bar at the bottom. A parent without a family
 * gets the bare frame instead: the full logo and the avatar with its menu, no
 * family pages. An entry is marked on its own page, whatever the query says;
 * 书库 is also marked on a book's page, which is reached from the library.
 *
 * For the family's admin, 家庭管理 carries the red count of the join
 * requests waiting in the current family (rules.md, 通知); it reads "99+"
 * past 99 and pops each time it changes, as when the admin handles a
 * request. Screen readers hear the count after the entry's name.
 *
 * The dialog that creates a family belongs to the frame, so it can open over
 * any signed-in page. Its code is loaded the first time it is asked for, so
 * the pages that never create a family do not wait for it.
 */
@Component({
  selector: 'app-shell',
  imports: [
    Avatar,
    Badge,
    CreateFamilyDialog,
    Dot,
    FamilySwitcher,
    LineIcon,
    Logo,
    PopOnChange,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    UserMenu,
  ],
  template: `
    @if (navItems(); as items) {
      <div class="min-h-screen lg:flex">
        <aside
          class="hidden w-[248px] shrink-0 flex-col justify-between gap-6 border-r border-line bg-canvas p-4 lg:flex"
        >
          <div class="flex flex-col gap-6">
            <div class="px-2 pt-1"><app-logo [height]="36" /></div>
            <app-family-switcher />
            <nav aria-label="主菜单" class="flex flex-col gap-1">
              @for (item of items; track item.link) {
                <a
                  [routerLink]="item.link"
                  [attr.aria-current]="item.current"
                  class="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm transition-colors duration-150"
                  [class]="
                    item.current
                      ? 'bg-tint font-semibold text-ink'
                      : 'font-normal text-ink-soft hover:bg-surface-container hover:text-ink'
                  "
                >
                  <app-line-icon
                    [name]="item.icon"
                    [class]="item.current ? 'text-accent' : 'text-ink-soft'"
                  />
                  <span class="flex-1">{{ item.label }}</span>
                  @if (item.count > 0) {
                    <span appBadge aria-hidden="true" [appPopOnChange]="item.count">{{
                      countText(item.count)
                    }}</span>
                    <span class="sr-only">{{ waitingText(item.count) }}</span>
                  }
                </a>
              }
            </nav>
          </div>
          @if (session.me(); as me) {
            <nav [attr.aria-label]="me.name" class="flex flex-col gap-2 border-t border-line pt-4">
              <div class="flex items-center gap-2.5 px-3 py-1.5">
                <app-avatar [name]="me.name" [personId]="me.id" size="small" />
                <span class="truncate text-sm font-medium text-ink">{{ me.name }}</span>
              </div>
              <div class="flex flex-col gap-0.5">
                @for (page of parentPages; track page.link) {
                  <a
                    [routerLink]="page.link"
                    routerLinkActive
                    #own="routerLinkActive"
                    [routerLinkActiveOptions]="samePage"
                    ariaCurrentWhenActive="page"
                    class="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm transition-colors duration-150"
                    [class]="
                      own.isActive
                        ? 'bg-tint font-semibold text-ink'
                        : 'font-normal text-ink-soft hover:bg-surface-container hover:text-ink'
                    "
                  >
                    <app-line-icon
                      [name]="page.icon"
                      [class]="own.isActive ? 'text-accent' : 'text-ink-soft'"
                    />
                    <span class="flex-1">{{ page.label }}</span>
                    @if (page.showsUnreadMessages && me.unreadMessages > 0) {
                      <span
                        appBadge
                        aria-hidden="true"
                        [appPopOnChange]="me.unreadMessages"
                        class="bg-rose! text-rose-ink!"
                        >{{ countText(me.unreadMessages) }}</span
                      >
                      <span class="sr-only">{{ unreadMessagesText(me.unreadMessages) }}</span>
                    }
                    @if (page.showsRequestResults && me.requestResults > 0) {
                      <span appDot class="mr-1 size-1.5! bg-accent!"></span>
                      <span class="sr-only">，有新的申请结果</span>
                    }
                  </a>
                }
              </div>
            </nav>
          }
        </aside>
        <div class="flex min-w-0 flex-1 flex-col">
          <header
            class="sticky top-0 z-10 flex h-16 items-center gap-3 border-b border-line bg-canvas/90 px-4 backdrop-blur-md sm:px-6 lg:hidden"
          >
            <app-logo [height]="34" />
            <span class="ml-auto"><app-family-switcher [compact]="true" /></span>
            <app-user-menu />
          </header>
          <main class="flex flex-1 flex-col px-4 pt-5 pb-24 sm:px-8 lg:px-10 lg:pt-8 lg:pb-14">
            <router-outlet />
          </main>
          <nav
            aria-label="主菜单"
            class="fixed inset-x-0 bottom-0 z-10 grid border-t border-line/70 bg-surface/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(23,33,54,0.04)] backdrop-blur-md lg:hidden"
            [style.grid-template-columns]="'repeat(' + items.length + ', minmax(0, 1fr))'"
          >
            @for (item of items; track item.link) {
              <a
                [routerLink]="item.link"
                [attr.aria-current]="item.current"
                class="relative flex min-h-16 flex-col items-center justify-center gap-1 text-xs"
                [class]="item.current ? 'font-semibold text-ink' : 'font-normal text-ink-muted'"
              >
                <span
                  class="relative flex h-7 w-12 items-center justify-center rounded-full"
                  [class]="item.current ? 'bg-tint text-accent' : ''"
                >
                  <app-line-icon [name]="item.icon" />
                  @if (item.count > 0) {
                    <span
                      appBadge
                      aria-hidden="true"
                      [appPopOnChange]="item.count"
                      class="absolute -top-1 right-0"
                      >{{ countText(item.count) }}</span
                    >
                  }
                </span>
                <span>{{ item.label }}</span>
                @if (item.count > 0) {
                  <span class="sr-only">{{ waitingText(item.count) }}</span>
                }
              </a>
            }
          </nav>
        </div>
      </div>
    } @else {
      <div class="flex min-h-screen flex-col">
        <header class="w-full">
          <div
            class="mx-auto flex max-w-[1120px] items-center justify-between px-6 pt-7 pb-4 md:px-10"
          >
            <app-logo [height]="40" />
            <app-user-menu [markCurrent]="false" />
          </div>
        </header>
        <main class="flex flex-1 flex-col px-4 pb-12 sm:px-8"><router-outlet /></main>
      </div>
    }
    @defer (when creation.requested()) {
      <app-create-family-dialog />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppShell {
  protected readonly session = inject(Session);
  protected readonly creation = inject(FamilyCreation);
  private readonly currentFamily = inject(CurrentFamily);
  private readonly router = inject(Router);

  protected readonly parentPages = PARENT_PAGES;
  protected readonly countText = countText;
  protected readonly waitingText = waitingText;
  protected readonly unreadMessagesText = unreadMessagesText;

  /** A parent menu entry is current on its own page and its sub-paths, whatever the query says. */
  protected readonly samePage: IsActiveMatchOptions = {
    paths: 'subset',
    queryParams: 'ignored',
    matrixParams: 'ignored',
    fragment: 'ignored',
  };

  /** The path of the page shown, updated as each navigation ends. */
  private readonly path = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => pathOf(this.router.url)),
    ),
    { initialValue: pathOf(this.router.url) },
  );

  protected readonly navItems = computed<readonly NavItem[] | null>(() => {
    const family = this.currentFamily.family();
    if (!family) {
      return null;
    }
    const path = this.path();
    const familyPage = `/families/${family.id}`;
    const childrenPage = `${familyPage}/children`;
    return [
      {
        label: '书库',
        icon: 'library',
        link: '/',
        count: 0,
        current: currentOf(path, '/', '/books/'),
      },
      {
        label: '孩子',
        icon: 'children',
        link: childrenPage,
        count: 0,
        current: currentOf(path, childrenPage),
      },
      {
        label: '家庭管理',
        icon: 'family',
        link: familyPage,
        count: family.role === 'admin' ? (family.pendingRequests ?? 0) : 0,
        current: currentOf(path, familyPage),
      },
    ];
  });
}
