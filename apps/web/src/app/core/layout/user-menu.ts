import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs';
import { Avatar } from '../../shared/ui/avatar';
import { Badge, Dot } from '../../shared/ui/card';
import { InputMode } from '../../shared/ui/input-mode';
import { LineIcon } from '../../shared/ui/line-icon';
import { Menu, MenuDivider, MenuItem } from '../../shared/ui/menu';
import { Session } from '../session';
import { PARENT_PAGES } from './parent-pages';
import { countText, unreadMessagesText } from './waiting-count';

/**
 * The parent's own avatar at the right of the top bar (with the name from
 * 1024 px, where only the frame without a family shows it). It opens the
 * parent's menu, headed by the avatar and the name: 消息, 输入解锁码, 加入家庭
 * and 个人设置. A red dot on the avatar tells of unread messages or request
 * results not yet seen; inside the menu, 消息 carries the soft rose unread
 * count pill and 加入家庭 carries the accent dot. On a touch screen the menu
 * is a floating sheet; with a mouse it drops down from the avatar. In the top
 * bar of the family frame the avatar is shown as the current one on the pages
 * of its menu.
 *
 * Screen readers hear "<name>的菜单", and of unread messages or request
 * results not yet seen. The name is part of that text, the part shown from
 * 1024 px, so what is seen is always part of what is heard.
 */
@Component({
  selector: 'app-user-menu',
  imports: [Avatar, Badge, Dot, LineIcon, Menu, MenuDivider, MenuItem, RouterLink],
  template: `
    @if (session.me(); as me) {
      <button
        #trigger
        type="button"
        aria-haspopup="menu"
        [attr.aria-expanded]="open()"
        class="relative inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full p-1 transition-colors duration-100 lg:pr-3"
        [class]="markCurrent() && onOwnPage() ? 'bg-tint' : 'hover:bg-surface-container'"
        (click)="open.set(true)"
      >
        <app-avatar [name]="me.name" [personId]="me.id" />
        <span class="sr-only text-sm font-medium text-ink lg:not-sr-only">{{ me.name }}</span><span
          class="sr-only"
          >的菜单</span
        >
        @if (unreadMessages() > 0) {
          <span class="sr-only">{{ unreadMessagesText(unreadMessages()) }}</span>
        }
        @if (requestResults() > 0) {
          <span class="sr-only">，有新的申请结果</span>
        }
        @if (hasDot()) {
          <span
            aria-hidden="true"
            class="absolute top-1 left-7.5 size-2.5 rounded-full border-2 border-canvas bg-badge"
          ></span>
        }
      </button>
      <app-menu
        [open]="open()"
        [label]="me.name"
        [origin]="trigger"
        [dropDown]="!inputMode.touch()"
        align="end"
        (dismissed)="open.set(false)"
      >
        <div aria-hidden="true" class="flex items-center gap-3 px-3 py-3">
          <app-avatar [name]="me.name" [personId]="me.id" size="large" />
          <p class="truncate text-sm font-semibold text-ink">{{ me.name }}</p>
        </div>
        <div appMenuDivider class="my-1!"></div>
        @for (page of pages; track page.link) {
          <a
            appMenuItem
            [routerLink]="page.link"
            [current]="isCurrentPage(page.link)"
            (click)="open.set(false)"
          >
            <app-line-icon
              [name]="page.icon"
              [class]="isCurrentPage(page.link) ? 'text-accent' : 'text-ink-soft'"
            />
            <span class="flex-1">{{ page.label }}</span>
            @if (page.showsUnreadMessages && unreadMessages() > 0) {
              <span appBadge aria-hidden="true" class="bg-rose! text-rose-ink!">{{
                countText(unreadMessages())
              }}</span>
              <span class="sr-only">{{ unreadMessagesText(unreadMessages()) }}</span>
            }
            @if (page.showsRequestResults && requestResults() > 0) {
              <span appDot class="size-1.5! bg-accent!"></span
              ><span class="sr-only">，有新的申请结果</span>
            }
          </a>
        }
      </app-menu>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserMenu {
  /**
   * Whether the avatar is shown as current on the pages of its menu. The
   * frame without a family leaves it plain, as the design draws it.
   */
  readonly markCurrent = input(true);

  protected readonly session = inject(Session);
  protected readonly inputMode = inject(InputMode);
  protected readonly open = signal(false);
  protected readonly pages = PARENT_PAGES;
  protected readonly countText = countText;
  protected readonly unreadMessagesText = unreadMessagesText;

  private readonly router = inject(Router);

  /** The path of the page now open, without its query. */
  protected readonly path = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.currentPath()),
    ),
    { initialValue: this.currentPath() },
  );

  protected readonly onOwnPage = computed(() =>
    this.pages.some((page) => this.isCurrentPage(page.link)),
  );

  /** Unread inbox messages waiting to be read. */
  protected readonly unreadMessages = computed(() => this.session.me()?.unreadMessages ?? 0);

  /** Request results waiting to be dismissed. */
  protected readonly requestResults = computed(() => this.session.me()?.requestResults ?? 0);

  /** Whether the avatar button shows its red notification dot. */
  protected readonly hasDot = computed(
    () => this.unreadMessages() > 0 || this.requestResults() > 0,
  );

  protected isCurrentPage(link: string): boolean {
    const current = this.path();
    return current === link || current.startsWith(`${link}/`);
  }

  private currentPath(): string {
    return this.router.url.split(/[?#]/)[0] ?? '/';
  }
}
