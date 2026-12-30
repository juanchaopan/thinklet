import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { UnlockKeyPreviewResponse } from '@thinklet/contracts';
import { BookCover } from '../../shared/ui/book-tile';
import { Button } from '../../shared/ui/button';
import { LineIcon } from '../../shared/ui/line-icon';
import { PlatformStrip } from '../../shared/ui/platform-strip';

interface GuideStep {
  readonly number: string;
  readonly label: string;
}

const GUIDE_STEPS: readonly GuideStep[] = [
  { number: '1', label: '登录或注册家长账号' },
  { number: '2', label: '创建或选择家庭' },
  { number: '3', label: '核对信息，永久解锁并学习' },
];

/**
 * Signed-out direct-unlock landing view shown at `/unlock/:code`
 * (`.docs/design/screens/unlock-visitor`): warm-tint key pill, editorial book
 * showcase card without fetching the protected cover endpoint, horizontal
 * 3-step onboarding strip, login CTA returning to `/unlock/:code`, and the
 * 3-pill platform availability strip.
 */
@Component({
  selector: 'app-unlock-visitor-view',
  imports: [BookCover, Button, LineIcon, PlatformStrip, RouterLink],
  template: `
    <div
      class="mx-auto flex w-full max-w-unlock-visitor flex-1 stagger flex-col items-center px-4 pt-2 pb-12 sm:px-8"
    >
      <span
        class="inline-flex items-center gap-2 rounded-full border border-line bg-tint px-4 py-1.5 text-xs font-semibold text-accent"
      >
        <app-line-icon name="key" size="sm" />{{ keyLabel() }}
      </span>

      <section
        class="mt-6 w-full rounded-card border border-line bg-surface p-6 shadow-card sm:p-8"
      >
        <div class="flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-8">
          <app-book-cover
            class="w-36 shrink-0 rounded-l-sm rounded-r-xl border border-ink/10 shadow-book sm:w-44"
            [coverUrl]="preview().coverUrl ?? null"
            [spine]="true"
          />
          <div
            class="flex min-w-0 flex-1 flex-col items-center text-center sm:items-start sm:text-left"
          >
            <h1 class="text-2xl font-bold tracking-heading text-ink sm:text-3xl">
              《{{ preview().bookTitle }}》
            </h1>
            <p class="mt-2.5 text-sm leading-relaxed text-ink-soft sm:text-base">
              {{ unitsLine() }}
            </p>
            <div
              class="mt-5 flex w-full flex-wrap items-center justify-center gap-2.5 border-t border-line pt-4 sm:justify-start"
            >
              <span
                class="inline-flex items-center gap-1.5 rounded-full bg-surface-container px-3 py-1 text-xs font-medium text-ink-soft"
              >
                <app-line-icon name="library" size="xs" class="text-accent" />
                共 {{ preview().totalUnits }} 个单元
              </span>
              <span
                class="inline-flex items-center gap-1.5 rounded-full bg-mint px-3 py-1 text-xs font-medium text-mint-ink"
              >
                <app-line-icon name="check-circle" size="xs" />
                {{ permanenceLine() }}
              </span>
            </div>
          </div>
        </div>
      </section>

      <section class="mt-5 w-full rounded-card border border-line bg-surface px-6 py-4 shadow-card">
        <ol
          class="flex flex-col items-start justify-between gap-3 text-sm font-medium text-ink sm:flex-row sm:items-center"
        >
          @for (step of steps; track step.number; let last = $last) {
            <li class="flex items-center gap-2">
              <span
                aria-hidden="true"
                class="inline-flex size-5 shrink-0 items-center justify-center rounded-full border border-ink/40 text-xs font-semibold"
                >{{ step.number }}</span
              >
              <span>{{ step.label }}</span>
            </li>
            @if (!last) {
              <li aria-hidden="true" class="hidden text-ink-muted sm:inline-flex">
                <app-line-icon name="arrow-right" size="sm" />
              </li>
            }
          }
        </ol>
      </section>

      <div class="mt-7 flex w-full flex-col items-center gap-3">
        <a appButton [href]="loginHref()" class="min-h-12 w-full max-w-xs px-8">
          登录 / 注册并领取
        </a>
        <a
          routerLink="/"
          class="inline-flex min-h-11 items-center px-4 text-sm font-medium text-ink-muted transition-colors hover:text-ink"
        >
          回到首页
        </a>
      </div>

      <div class="mt-4">
        <app-platform-strip />
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnlockVisitorView {
  readonly preview = input.required<UnlockKeyPreviewResponse>();
  readonly loginHref = input.required<string>();

  protected readonly steps = GUIDE_STEPS;

  protected readonly keyLabel = computed(() =>
    this.preview().durationDays === null ? '待领取永久解锁钥匙' : '待领取书本解锁钥匙',
  );

  protected readonly unitsLine = computed(() => {
    const { totalUnits, freeUnits } = this.preview();
    return freeUnits > 0
      ? `共 ${String(totalUnits)} 个单元，前 ${String(freeUnits)} 个单元免费试学`
      : `共 ${String(totalUnits)} 个单元，解锁后全部单元立即可学`;
  });

  protected readonly permanenceLine = computed(() => {
    const { durationDays } = this.preview();
    return durationDays === null
      ? '永久有效 · 不限孩子数'
      : `${String(durationDays)} 天内有效 · 不限孩子数`;
  });
}
