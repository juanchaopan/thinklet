import { Directive, computed, input } from '@angular/core';

export type CardVariant = 'default' | 'flush';

/**
 * A white card with 20 px corners on the page background. Pass `appCard="flush"`
 * when the caller controls its own padding (for example edge-to-edge dividers or
 * custom inner spacing).
 *
 *   <section appCard>…</section>
 *   <section appCard="flush" class="p-6 sm:p-7">…</section>
 */
@Directive({
  selector: '[appCard]',
  host: { '[class]': 'classes()' },
})
export class Card {
  readonly appCard = input<CardVariant | ''>('default');

  protected readonly classes = computed(() => {
    const padding = this.appCard() === 'flush' ? '' : ' p-5 sm:p-6';
    return `rounded-card border border-line bg-surface shadow-card${padding}`;
  });
}

export type ChipTone = 'mint' | 'sun' | 'rose' | 'gray' | 'accent' | 'violet';

const CHIP_TONES: Record<ChipTone, string> = {
  mint: 'bg-mint text-mint-ink',
  sun: 'bg-sun text-sun-ink',
  rose: 'bg-rose text-rose-ink',
  gray: 'bg-canvas text-ink-soft',
  accent: 'bg-tint text-accent',
  violet: 'bg-tint text-accent',
};

/**
 * A small rounded label: the admin tag, a request's state, the age range.
 *
 *   <span appChip="sun">管理员</span>
 */
@Directive({
  selector: '[appChip]',
  host: { '[class]': 'classes()' },
})
export class Chip {
  readonly appChip = input.required<ChipTone>();

  protected readonly classes = computed(
    () =>
      `inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${CHIP_TONES[this.appChip()]}`,
  );
}

export type BadgeTone = 'badge' | 'rose';

const BADGE_TONES: Record<BadgeTone, string> = {
  badge: 'bg-badge text-white',
  rose: 'bg-rose text-rose-ink',
};

/** The badge with a count (waiting requests or unread messages), next to a menu entry. */
@Directive({
  selector: '[appBadge]',
  host: { '[class]': 'classes()' },
})
export class Badge {
  readonly appBadge = input<BadgeTone | ''>('badge');

  protected readonly classes = computed(() => {
    const tone = this.appBadge() || 'badge';
    return `inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-xs leading-5 font-medium ${BADGE_TONES[tone]}`;
  });
}

export type DotTone = 'badge' | 'accent';

const DOT_TONES: Record<DotTone, string> = {
  badge: 'size-2.5 bg-badge',
  accent: 'size-1.5 bg-accent',
};

/**
 * The notification dot for news without a number, such as request results not
 * yet seen. It is only a mark; the entry it sits on says the same in words for
 * screen readers.
 *
 *   <span appDot></span>
 *   <span appDot="accent"></span>
 */
@Directive({
  selector: '[appDot]',
  host: { 'aria-hidden': 'true', '[class]': 'classes()' },
})
export class Dot {
  readonly appDot = input<DotTone | ''>('badge');

  protected readonly classes = computed(() => {
    const tone = this.appDot() || 'badge';
    return `block shrink-0 rounded-full ${DOT_TONES[tone]}`;
  });
}
