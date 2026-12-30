import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { InboxMessage } from '@thinklet/contracts';
import type { ApiError } from '../../core/api';
import { whenBackInFront } from '../../core/connectivity';
import { asApiError, isSignedOut, showSomethingWentWrong } from '../../core/failures';
import { FreshReads } from '../../core/fresh-reads';
import { Session } from '../../core/session';
import { Button, PRESS } from '../../shared/ui/button';
import { formatDate } from '../../shared/ui/dates';
import { IconBadge, type IconBadgeTone, type LineIconName } from '../../shared/ui/line-icon';
import { PageProblem } from '../../shared/ui/page-problem';
import { BrowserTimeZone } from '../../shared/ui/time-zones';
import { Toaster } from '../../shared/ui/toast';
import { MessagesApi } from './messages-api';

interface MessageBadgeConfig {
  readonly icon: LineIconName;
  readonly tone: IconBadgeTone;
}

/**
 * Signed-in parent inbox page at `/messages` (`.docs/design/screens/messages`
 * and `messages-empty`). Displays unlock key delivery cards, unlock receipts
 * and system notices, and amber warning cards; supports clicking an unread
 * card to mark it read, marking all read, and cursor pagination.
 */
@Component({
  selector: 'app-messages-page',
  imports: [Button, IconBadge, PageProblem, RouterLink],
  host: { class: 'flex flex-1 flex-col' },
  template: `
    @if (failure(); as error) {
      <app-page-problem kind="server" [requestId]="error.requestId" (action)="load()" />
    } @else {
      <div class="mx-auto flex w-full max-w-3xl flex-1 stagger flex-col gap-6">
        <header class="flex items-center justify-between gap-4">
          <h1 class="text-3xl font-bold tracking-heading text-ink">消息</h1>
          @if (unreadCount() > 0) {
            <button
              type="button"
              class="inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-surface px-4 text-sm font-medium text-ink shadow-pill hover:bg-surface-container {{
                press
              }}"
              [disabled]="markingAll()"
              (click)="markAllRead()"
            >
              全部标为已读
            </button>
          }
        </header>
        @if (loaded()) {
          @if (messages().length === 0) {
            <div class="mx-auto my-auto flex w-full max-w-empty flex-col py-8">
              <section
                class="rounded-card border border-line bg-surface px-6 py-14 text-center shadow-card sm:px-10"
              >
                <div class="flex justify-center">
                  <app-icon-badge name="mail" tone="tint" size="empty" />
                </div>
                <h2 class="mt-5 text-xl font-semibold text-ink">还没有消息</h2>
                <p class="mt-2 text-sm leading-relaxed text-ink-soft">
                  解锁回执、钥匙投递和重要通知会出现在这里。
                </p>
              </section>
            </div>
          } @else {
            <ul class="flex flex-col gap-4">
              @for (message of messages(); track message.id) {
                @let badge = badgeConfig(message);
                @let pendingKey = isPendingKey(message);
                @let hasChip = hasStatusChip(message);
                <li>
                  <article [class]="cardClasses(message)">
                    @if (message.readAt === null) {
                      <span
                        aria-hidden="true"
                        class="absolute top-4 right-4 size-2 rounded-full bg-badge"
                      ></span>
                    }
                    <div
                      [class]="
                        pendingKey
                          ? 'flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between'
                          : 'flex items-start gap-4'
                      "
                    >
                      <div
                        [class]="pendingKey ? 'flex min-w-0 flex-1 items-start gap-4' : 'contents'"
                      >
                        <app-icon-badge [name]="badge.icon" [tone]="badge.tone" size="sq" />
                        <div
                          class="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 sm:flex-col sm:flex-nowrap sm:items-start"
                          [class.pr-4]="message.readAt === null"
                        >
                          @if (message.kind === 'unlock_key') {
                            @if (message.keyStatus === 'available') {
                              <span
                                class="order-1 inline-flex items-center rounded-full bg-tint px-2.5 py-0.5 text-xs font-semibold text-accent"
                                >待领取</span
                              >
                            } @else if (message.keyStatus === 'claimed') {
                              <span
                                class="order-1 inline-flex items-center rounded-full bg-mint px-2.5 py-0.5 text-xs font-semibold text-mint-ink"
                                >已领取</span
                              >
                            } @else if (message.keyStatus === 'voided') {
                              <span
                                class="order-1 inline-flex items-center rounded-full bg-surface-container px-2.5 py-0.5 text-xs font-semibold text-ink-muted"
                                >已失效</span
                              >
                            }
                          } @else if (message.kind === 'warning') {
                            <span
                              class="order-1 inline-flex items-center rounded-full bg-surface/80 px-2.5 py-0.5 text-xs font-semibold text-sun-ink"
                              >使用警告</span
                            >
                          }
                          <time
                            [class]="timeClasses(message, hasChip)"
                            [attr.datetime]="message.createdAt"
                            >{{ formatTime(message.createdAt) }}</time
                          >
                          <h2
                            class="order-3 w-full text-base leading-snug font-semibold text-ink sm:order-2"
                            [class]="hasChip ? 'mt-1.5' : 'mt-0.5 sm:mt-0'"
                          >
                            @if (message.readAt === null) {
                              <button
                                type="button"
                                class="text-left outline-none after:absolute after:inset-0 after:rounded-card after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-accent/40"
                                (click)="markRead(message)"
                              >
                                {{ message.title }}<span class="sr-only">，未读，点击标为已读</span>
                              </button>
                            } @else {
                              {{ message.title }}
                            }
                          </h2>
                          <p
                            class="order-4 mt-1 w-full text-sm leading-relaxed whitespace-pre-line text-ink-soft sm:order-3"
                          >
                            {{ bodyText(message) }}
                          </p>
                        </div>
                      </div>
                      @if (pendingKey) {
                        <a
                          appButton
                          class="relative z-1 w-full shrink-0 sm:w-auto"
                          [routerLink]="['/unlock/message', message.id]"
                          >去领取</a
                        >
                      }
                    </div>
                  </article>
                </li>
              }
            </ul>
            @if (nextCursor() !== null) {
              <div class="flex justify-center pt-2">
                <button
                  type="button"
                  appButton="secondary"
                  [disabled]="loadingMore()"
                  (click)="loadMore()"
                >
                  {{ loadingMore() ? '加载中…' : '加载更多' }}
                </button>
              </div>
            }
          }
        }
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessagesPage {
  private readonly messagesApi = inject(MessagesApi);
  private readonly session = inject(Session);
  private readonly browserTimeZone = inject(BrowserTimeZone);
  private readonly toaster = inject(Toaster);
  private readonly reads = new FreshReads();
  private readonly markingIds = new Set<string>();
  private activeLoadMore: (() => boolean) | null = null;

  protected readonly press = PRESS;
  protected readonly messages = signal<readonly InboxMessage[]>([]);
  protected readonly unreadCount = signal(0);
  protected readonly nextCursor = signal<string | null>(null);
  protected readonly loaded = signal(false);
  protected readonly failure = signal<ApiError | null>(null);
  protected readonly loadingMore = signal(false);
  protected readonly markingAll = signal(false);

  constructor() {
    void this.load();
    whenBackInFront(() => void this.load());
  }

  protected async load(): Promise<void> {
    const fresh = this.reads.start();
    this.activeLoadMore = null;
    this.loadingMore.set(false);
    try {
      const response = await this.messagesApi.listMessages();
      if (!fresh()) {
        return;
      }
      this.messages.set(response.messages);
      this.unreadCount.set(response.unreadCount);
      this.nextCursor.set(response.nextCursor);
      this.failure.set(null);
      this.loaded.set(true);
      this.syncSessionUnread(response.unreadCount);
    } catch (error) {
      if (!fresh() || isSignedOut(error)) {
        return;
      }
      if (!this.loaded()) {
        this.failure.set(asApiError(error));
      }
    }
  }

  protected async loadMore(): Promise<void> {
    const cursor = this.nextCursor();
    if (cursor === null || this.loadingMore()) {
      return;
    }
    const fresh = this.reads.start();
    this.activeLoadMore = fresh;
    this.loadingMore.set(true);
    try {
      const response = await this.messagesApi.listMessages(cursor);
      if (!fresh()) {
        return;
      }
      const seen = new Set(this.messages().map((item) => item.id));
      const appended = response.messages.filter((item) => !seen.has(item.id));
      this.messages.update((existing) => [...existing, ...appended]);
      this.unreadCount.set(response.unreadCount);
      this.nextCursor.set(response.nextCursor);
      this.syncSessionUnread(response.unreadCount);
    } catch (error) {
      if (!fresh()) {
        return;
      }
      if (!isSignedOut(error)) {
        showSomethingWentWrong(this.toaster);
      }
    } finally {
      if (this.activeLoadMore === fresh) {
        this.activeLoadMore = null;
        this.loadingMore.set(false);
      }
    }
  }

  protected async markRead(message: InboxMessage): Promise<void> {
    if (message.readAt !== null || this.markingIds.has(message.id)) {
      return;
    }
    this.reads.wrote();
    this.markingIds.add(message.id);
    try {
      await this.messagesApi.markRead(message.id);
      this.reads.wrote();
      const now = new Date().toISOString();
      this.messages.update((items) =>
        items.map((item) => (item.id === message.id ? { ...item, readAt: now } : item)),
      );
      const nextUnread = Math.max(0, this.unreadCount() - 1);
      this.unreadCount.set(nextUnread);
      this.syncSessionUnread(nextUnread);
      void this.session.refresh();
    } catch (error) {
      if (!isSignedOut(error)) {
        showSomethingWentWrong(this.toaster);
      }
    } finally {
      this.markingIds.delete(message.id);
    }
  }

  protected async markAllRead(): Promise<void> {
    if (this.markingAll() || this.unreadCount() === 0) {
      return;
    }
    this.reads.wrote();
    this.markingAll.set(true);
    try {
      await this.messagesApi.markAllRead();
      this.reads.wrote();
      const now = new Date().toISOString();
      this.messages.update((items) =>
        items.map((item) => (item.readAt === null ? { ...item, readAt: now } : item)),
      );
      this.unreadCount.set(0);
      this.syncSessionUnread(0);
      void this.session.refresh();
      this.toaster.show('已全部标为已读', 'success', 'party');
    } catch (error) {
      if (!isSignedOut(error)) {
        showSomethingWentWrong(this.toaster);
      }
    } finally {
      this.markingAll.set(false);
    }
  }

  protected isPendingKey(message: InboxMessage): boolean {
    return message.kind === 'unlock_key' && message.keyStatus === 'available';
  }

  protected hasStatusChip(message: InboxMessage): boolean {
    return (
      message.kind === 'warning' || (message.kind === 'unlock_key' && message.keyStatus !== null)
    );
  }

  protected badgeConfig(message: InboxMessage): MessageBadgeConfig {
    if (message.kind === 'warning') {
      return { icon: 'warning', tone: 'surface' };
    }
    if (message.kind === 'unlock_key') {
      return message.keyStatus === 'available'
        ? { icon: 'key', tone: 'tint' }
        : { icon: 'key', tone: 'muted' };
    }
    return message.bookId ? { icon: 'check-circle', tone: 'mint' } : { icon: 'mail', tone: 'tint' };
  }

  protected cardClasses(message: InboxMessage): string {
    const base =
      'relative rounded-card border p-5 shadow-card transition-colors duration-150 sm:p-6';
    if (message.kind === 'warning') {
      return `${base} border-sun-ink/15 bg-sun`;
    }
    if (this.isPendingKey(message)) {
      return message.readAt === null
        ? `${base} border-line border-l-4 border-l-accent bg-surface`
        : `${base} border-line bg-surface`;
    }
    if (message.kind === 'unlock_key') {
      return `${base} border-line bg-surface/90`;
    }
    return `${base} border-line bg-surface`;
  }

  /**
   * Positions the timestamp inline with the status chip (or above the title)
   * on phones and below the body on wider screens without duplicating the node.
   */
  protected timeClasses(message: InboxMessage, hasChip: boolean): string {
    const width = hasChip ? '' : 'w-full sm:w-auto';
    const color = message.kind === 'warning' ? 'text-ink-soft' : 'text-ink-muted';
    return `order-2 shrink-0 text-xs sm:order-4 sm:mt-2 ${width} ${color}`.trim();
  }

  protected bodyText(message: InboxMessage): string {
    if (message.kind === 'unlock_key') {
      if (message.keyStatus === 'claimed' && message.claimedFamilyName) {
        return `这把解锁钥匙已绑定到「${message.claimedFamilyName}」。`;
      }
      if (message.keyStatus === 'voided') {
        return '这把解锁钥匙已失效，无法再领取。';
      }
    }
    return message.body;
  }

  protected formatTime(value: string): string {
    const timeZone = this.browserTimeZone.current() ?? 'UTC';
    return formatDate(value, timeZone, { withTime: true });
  }

  private syncSessionUnread(count: number): void {
    const me = this.session.me();
    if (me && me.unreadMessages !== count) {
      this.session.replace({ ...me, unreadMessages: count });
    }
  }
}
