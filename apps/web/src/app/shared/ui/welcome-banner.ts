import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Art } from './art';

/**
 * The rabbit teacher's welcome banner at the top of the library and of the
 * child's home page (look.md, 书; rules.md, 书库 and 孩子首页).
 *
 * The library banner is a compact pure-white elevated card with the square
 * waving rabbit portrait framed on the left (rising 120 ms after the banner)
 * and the greeting and subtitle on the right. The child's banner (`large`)
 * keeps the greeting and two-line child headline on the left with a larger
 * framed portrait on the right.
 */
@Component({
  selector: 'app-welcome-banner',
  imports: [Art],
  host: {
    '[class]': 'hostClasses()',
  },
  template: `
    @if (large()) {
      <div class="min-w-0">
        <p class="text-sm font-medium text-ink-muted md:text-base md:text-ink-soft">
          {{ greeting() }}
        </p>
        <h1
          class="mt-1.5 text-xl leading-snug font-bold tracking-heading text-ink sm:text-3xl md:mt-2 md:text-4xl md:leading-tight"
        >
          <span class="whitespace-nowrap">我是小兔老师，</span><br /><span class="whitespace-nowrap"
            >今天也一起学习吧！</span
          >
        </h1>
      </div>
      <div
        aria-hidden="true"
        class="size-child-rabbit-sm shrink-0 overflow-hidden rounded-xl border border-line bg-tint sm:size-36 md:size-44 md:rounded-card"
      >
        <img alt="" appArt="rabbit-wave" class="size-full object-cover" />
      </div>
    } @else {
      <div
        aria-hidden="true"
        class="size-16 shrink-0 animate-rabbit overflow-hidden rounded-2xl border border-line bg-tint [animation-delay:120ms]"
      >
        <img alt="" appArt="rabbit-wave" class="size-full object-cover" />
      </div>
      <div class="flex min-w-0 flex-col gap-0.5">
        <h1 class="text-xl leading-card-title font-semibold tracking-heading text-ink">
          {{ greeting() }}
        </h1>
        <p class="text-sm leading-normal font-normal text-ink-soft">{{ line() }}</p>
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WelcomeBanner {
  readonly greeting = input.required<string>();
  /** What the low banner says under the greeting. */
  readonly line = input('');
  readonly large = input(false);

  protected readonly hostClasses = computed(() =>
    this.large()
      ? 'flex items-center justify-between gap-4 rounded-card border border-line bg-surface p-4 shadow-card sm:gap-8 sm:p-7 md:p-10'
      : 'flex items-center gap-5 rounded-card border border-line bg-surface px-5 py-4 shadow-card sm:px-6',
  );
}
