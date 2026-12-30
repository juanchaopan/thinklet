import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import type { Child, ChildLoginLink } from '@thinklet/contracts';
import { FreshReads } from '../../core/fresh-reads';
import { Button } from '../../shared/ui/button';
import { Dialog } from '../../shared/ui/dialog';
import { IconBadge } from '../../shared/ui/line-icon';
import { QrCode } from '../../shared/ui/qr-code';
import { ChildrenStore } from './children-store';

/** How often the link is checked while the dialog is open and the page is in front. */
export const CHECK_INTERVAL = 3000;

/** The longest the link is checked for: as long as a link is valid (rules.md, 登录二维码). */
export const CHECK_LIMIT = 10 * 60 * 1000;

/** How often the time left is counted down. */
const TICK = 1000;

/** Where the dialog is: making the link, showing it, the link no longer valid, or the child signed in. */
type QrState = 'making' | 'live' | 'invalid' | 'used';

/** The time left until `expiresAt` at `now`, as minutes and seconds: "9:41". */
export function timeLeft(expiresAt: string, now: number): string {
  const seconds = Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 1000));
  return `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * The dialog that lets a child scan in (rules.md, 登录二维码): 让<昵称>扫码登录,
 * the QR code of a new login link made each time the dialog opens, 10 分钟内
 * 有效，还剩 <time left> counting down, and 用手机或平板的相机扫一扫. While the
 * link is being made its place is kept empty.
 *
 * While the dialog is open and the page is in front, the link is checked
 * every 3 s, for at most 10 minutes, and once more the moment its time is
 * up. Once the child has signed in with it, a large check mark and
 * <昵称>已登录 take its place, with 完成 to close; once it has run out, been
 * revoked (by a newer link, say) or the child has been deleted, the QR code
 * fades under 已失效 and 重新生成 makes a new link. The check mark replaces
 * the code without an animation.
 *
 * The time left counts down to the server's expiry time on this browser's
 * clock, which may be behind the server's; the 10 minutes of 3 s checks are
 * timed on the browser alone. So the countdown runs on after the 3 s checks
 * stop, until its own end, and the check there still finds the link run out.
 *
 * A link that cannot be made is said in a toast and the dialog closes.
 */
@Component({
  selector: 'app-child-qr-dialog',
  imports: [Button, Dialog, IconBadge, QrCode],
  template: `
    <app-dialog
      [open]="open()"
      icon="qr"
      [title]="'让' + child().nickname + '扫码登录'"
      [closable]="state() !== 'used'"
      size="small"
      (dismissed)="closed.emit()"
    >
      @switch (state()) {
        @case ('used') {
          <div class="mt-6 flex flex-col items-center gap-4 text-center">
            <app-icon-badge name="check-circle" tone="mint" size="hero" />
            <p class="text-lg font-semibold text-ink">{{ child().nickname }}已登录</p>
            <button type="button" appButton class="mt-2 w-full" (click)="closed.emit()">
              完成
            </button>
          </div>
        }
        @case ('invalid') {
          <div class="mt-5 flex flex-col items-center gap-4 text-center">
            <div class="relative rounded-2xl border border-line bg-surface-bright p-5">
              @if (link(); as link) {
                <div aria-hidden="true" class="opacity-25 grayscale">
                  <app-qr-code [text]="link.url" label="" [modulePixels]="5" />
                </div>
              }
              <span class="absolute inset-0 flex items-center justify-center">
                <span
                  class="rounded-full border border-line bg-surface px-4 py-1.5 text-sm font-semibold text-ink shadow-card"
                  >已失效</span
                >
              </span>
            </div>
            <button type="button" appButton class="w-full" (click)="makeLink()">重新生成</button>
          </div>
        }
        @default {
          <div class="mt-5 flex flex-col items-center gap-4 text-center">
            <div class="rounded-2xl border border-line bg-surface-bright p-5">
              @if (link(); as link) {
                <app-qr-code
                  [text]="link.url"
                  [label]="child().nickname + '的登录二维码'"
                  [modulePixels]="5"
                />
              } @else {
                <div class="size-52"></div>
              }
            </div>
            <span
              class="inline-flex items-center rounded-full bg-sun px-3.5 py-1 font-mono text-xs font-semibold text-sun-ink"
              [class.invisible]="!link()"
            >
              10 分钟内有效，还剩 <span class="ml-1 tabular-nums">{{ left() }}</span>
            </span>
            <p class="text-xs text-ink-soft">用手机或平板的相机扫一扫</p>
            <button type="button" appButton="secondary" [compact]="true" (click)="closed.emit()">
              关闭
            </button>
          </div>
        }
      }
    </app-dialog>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChildQrDialog {
  readonly open = input.required<boolean>();
  readonly child = input.required<Child>();

  readonly closed = output();

  private readonly store = inject(ChildrenStore);
  private readonly document = inject(DOCUMENT);

  protected readonly link = signal<ChildLoginLink | null>(null);
  protected readonly state = signal<QrState>('making');
  private readonly now = signal(Date.now());

  protected readonly left = computed(() => {
    const link = this.link();
    return link ? timeLeft(link.expiresAt, this.now()) : '';
  });

  /** The countdown of the link shown now, until its end check. */
  private countdown: ReturnType<typeof setInterval> | undefined;
  /** The 3 s checks of the link shown now, for at most 10 minutes. */
  private checks: ReturnType<typeof setInterval> | undefined;
  /**
   * Each link made starts a read that its making and its checks share; a
   * stop marks it stale, so answers about a link no longer watched are
   * dropped.
   */
  private readonly reads = new FreshReads();

  constructor() {
    effect(() => {
      if (this.open()) {
        untracked(() => void this.makeLink());
      } else {
        untracked(() => {
          this.stop();
        });
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this.stop();
    });
  }

  /** Makes a new link, which revokes the child's links not used yet, and starts watching it. */
  protected async makeLink(): Promise<void> {
    this.stop();
    const watched = this.reads.start();
    this.link.set(null);
    this.state.set('making');
    const made = await this.store.createLink(this.child());
    if (!watched()) {
      return;
    }
    if (typeof made === 'string') {
      this.closed.emit();
      return;
    }
    this.link.set(made);
    this.now.set(Date.now());
    this.state.set('live');
    this.watch(made, watched);
  }

  /**
   * Counts the time left down every second until it is up, then checks the
   * link once; and checks it every 3 s while the page is in front, for at
   * most 10 minutes. The two end on their own: the end of the 3 s checks
   * leaves the countdown running.
   */
  private watch(link: ChildLoginLink, watched: () => boolean): void {
    const started = Date.now();
    const expires = Date.parse(link.expiresAt);
    this.countdown = setInterval(() => {
      this.now.set(Date.now());
      if (expires <= this.now()) {
        this.stopCountdown();
        void this.check(link, watched);
      }
    }, TICK);
    this.checks = setInterval(() => {
      if (Date.now() - started > CHECK_LIMIT) {
        this.stopChecks();
      } else if (this.document.visibilityState === 'visible') {
        void this.check(link, watched);
      }
    }, CHECK_INTERVAL);
  }

  /** Shows what the check of the link found, while that link is still the one watched. */
  private async check(link: ChildLoginLink, watched: () => boolean): Promise<void> {
    const found = await this.store.checkLink(this.child(), link);
    if (!watched()) {
      return;
    }
    if (found === 'used') {
      this.state.set('used');
      this.stop();
    } else if (found === 'expired' || found === 'revoked' || found === 'invalid') {
      this.state.set('invalid');
      this.stop();
    }
  }

  /** Stops counting and checking; answers still on their way are dropped. */
  private stop(): void {
    this.reads.wrote();
    this.stopCountdown();
    this.stopChecks();
  }

  private stopCountdown(): void {
    clearInterval(this.countdown);
    this.countdown = undefined;
  }

  private stopChecks(): void {
    clearInterval(this.checks);
    this.checks = undefined;
  }
}
