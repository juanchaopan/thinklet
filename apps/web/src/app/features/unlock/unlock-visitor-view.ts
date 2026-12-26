import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { UnlockKeyPreviewResponse } from '@thinklet/contracts';
import { Art } from '../../shared/ui/art';
import { Button } from '../../shared/ui/button';
import { Card, Chip } from '../../shared/ui/card';
import { PlatformStrip } from '../../shared/ui/platform-strip';

interface GuideStep {
  readonly number: string;
  readonly title: string;
  readonly detail: string;
}

const GUIDE_STEPS: readonly GuideStep[] = [
  { number: '1', title: '登录或注册', detail: '完成家长账号登录' },
  { number: '2', title: '创建或选择家庭', detail: '核对目标家庭成员' },
  { number: '3', title: '永久解锁并学习', detail: '打开书本预览或添加孩子' },
];

/**
 * Signed-out direct-unlock landing view shown at `/unlock/:code`
 * (`.docs/design/screens/unlock-visitor`): book summary without fetching the
 * cover, 3-step guide, login CTA returning to `/unlock/:code`, and the
 * 3-pill platform availability strip.
 */
@Component({
  selector: 'app-unlock-visitor-view',
  imports: [Art, Button, Card, Chip, PlatformStrip],
  template: `
    <div
      class="mx-auto my-auto flex w-full max-w-2xl stagger flex-col items-center gap-6 px-4 py-6 sm:px-6"
    >
      <section appCard class="w-full p-6 text-center sm:p-8">
        <img alt="" appArt="key" class="mx-auto size-16" />
        <div class="mt-4 flex flex-wrap items-center justify-center gap-2">
          <span appChip="violet">{{ keyLabel() }}</span>
        </div>
        <h1 class="mt-4 text-3xl leading-tight font-black tracking-tight sm:text-4xl">
          <span class="inline-block">《{{ preview().bookTitle }}》</span>
        </h1>
        <p class="mt-3 text-base leading-relaxed text-ink-soft">{{ unitsLine() }}</p>
        <p class="mt-2 text-sm font-bold text-mint-ink">{{ permanenceLine() }}</p>
        <ol class="mt-6 grid gap-4 rounded-2xl bg-canvas p-4 text-left sm:grid-cols-3 sm:p-5">
          @for (step of steps; track step.number) {
            <li class="flex items-start gap-2.5">
              <span
                aria-hidden="true"
                class="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-white"
                >{{ step.number }}</span
              >
              <div class="min-w-0">
                <p class="text-sm font-bold text-ink">{{ step.title }}</p>
                <p class="mt-0.5 text-xs leading-relaxed text-ink-soft">{{ step.detail }}</p>
              </div>
            </li>
          }
        </ol>
        <div class="mt-6">
          <a appButton [href]="loginHref()" class="w-full">登录 / 注册并领取</a>
        </div>
      </section>
      <app-platform-strip />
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
      ? '一经绑定单个家庭永久有效'
      : `一经绑定单个家庭 ${String(durationDays)} 天内有效`;
  });
}
