import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { InboxMessage } from '@thinklet/contracts';
import type { ApiError } from '../../core/api';
import { whenBackInFront } from '../../core/connectivity';
import { asApiError, isSignedOut, showSomethingWentWrong } from '../../core/failures';
import { FreshReads } from '../../core/fresh-reads';
import { Session } from '../../core/session';
import { Art } from '../../shared/ui/art';
import { Button } from '../../shared/ui/button';
import { Card, Chip, Dot } from '../../shared/ui/card';
import { formatDate } from '../../shared/ui/dates';
import { LineIcon } from '../../shared/ui/line-icon';
import { PageProblem } from '../../shared/ui/page-problem';
import { BrowserTimeZone } from '../../shared/ui/time-zones';
import { Toaster } from '../../shared/ui/toast';
import { MessagesApi } from './messages-api';

/**
 * Signed-in parent inbox page at `/messages` (`.docs/design/screens/messages`
 * and `messages-empty`). Displays unlock key delivery cards, unlock receipts
 * and system notices, and amber warning cards; supports clicking an unread
 * card to mark it read, marking all read, and cursor pagination.
 */
@Component({
  selector: 'app-messages-page',
  imports: [Art, Button, Card, Chip, Dot, LineIcon, PageProblem, RouterLink],
  template: `
    @if (failure(); as error) {
      <app-page-problem kind="server" [requestId]="error.requestId" (action)="load()" />
    } @else {
      <div class="mx-auto flex w-full max-w-3xl stagger flex-col gap-5">
        <header class="flex items-center justify-between gap-4">
          <h1 class="text-3xl font-black">消息</h1>
          @if (unreadCount() > 0) {
            <button
              type="button"
              appButton="text"
              class="-mr-4 text-ink"
              [disabled]="markingAll()"
              (click)="markAllRead()"
            >
              全部标为已读
            </button>
          }
        </header>
        @if (loaded()) {
          @if (messages().length === 0) {
            <section appCard class="py-12 text-center">
              <img alt="" appArt="seedling" class="mx-auto size-16" />
              <h2 class="mt-4 text-xl font-black">还没有消息</h2>
              <p class="mt-2 text-sm text-ink-soft">
                解锁回执、系统提醒和收到的解锁钥匙会显示在这里。
              </p>
            </section>
          } @else {
            <ul class="flex flex-col gap-4">
              @for (message of messages(); track message.id) {
                <li>
                  <article
                    class="relative rounded-card border p-5 shadow-card transition-colors duration-150 sm:p-6"
                    [class]="cardClasses(message)"
                  >
                    <div class="flex items-start gap-3.5 sm:gap-4">
                      @if (message.kind === 'warning') {
                        <span
                          aria-hidden="true"
                          class="flex size-10 shrink-0 items-center justify-center rounded-full bg-sun text-sun-ink"
                        >
                          <app-line-icon name="warning" />
                        </span>
                      } @else if (message.kind === 'unlock_key') {
                        <img alt="" appArt="key" class="size-10 shrink-0" />
                      } @else {
                        <img
                          alt=""
                          [appArt]="message.bookId ? 'party' : 'letter'"
                          class="size-10 shrink-0"
                        />
                      }
                      <div class="min-w-0 flex-1">
                        <div class="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                          @if (message.readAt === null) {
                            <span appDot></span>
                          }
                          <h2 class="text-base leading-snug font-black text-ink">
                            @if (message.readAt === null) {
                              <button
                                type="button"
                                class="text-left outline-none after:absolute after:inset-0 after:rounded-card after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-violet/40"
                                (click)="markRead(message)"
                              >
                                {{ message.title }}<span class="sr-only">，未读，点击标为已读</span>
                              </button>
                            } @else {
                              {{ message.title }}
                            }
                          </h2>
                          @if (message.kind === 'unlock_key') {
                            @if (message.keyStatus === 'available') {
                              <span appChip="violet">待领取</span>
                            } @else if (message.keyStatus === 'claimed') {
                              <span appChip="mint">已领取</span>
                            } @else if (message.keyStatus === 'voided') {
                              <span appChip="gray">已失效</span>
                            }
                          } @else if (message.kind === 'warning') {
                            <span appChip="sun">使用警告</span>
                          }
                          <time
                            class="ml-auto shrink-0 text-xs"
                            [class]="
                              message.kind === 'warning' ? 'text-ink-soft' : 'text-ink-muted'
                            "
                            [attr.datetime]="message.createdAt"
                            >{{ formatTime(message.createdAt) }}</time
                          >
                        </div>
                        <p class="mt-2 text-sm leading-relaxed whitespace-pre-line text-ink-soft">
                          {{ bodyText(message) }}
                        </p>
                        @if (message.kind === 'unlock_key' && message.keyStatus === 'available') {
                          <div class="relative z-1 mt-4">
                            <a
                              appButton
                              [compact]="true"
                              [routerLink]="['/unlock/message', message.id]"
                              >去领取</a
                            >
                          </div>
                        }
                      </div>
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

  protected cardClasses(message: InboxMessage): string {
    if (message.kind === 'warning') {
      return 'border-sun-ink/25 bg-sun/55';
    }
    return message.readAt === null ? 'border-violet/30 bg-tint/85' : 'border-line bg-surface';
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
