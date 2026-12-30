import { Directive, computed, input } from '@angular/core';

export type ButtonKind = 'primary' | 'secondary' | 'danger' | 'text' | 'danger-text';

/** Darkens on hover (mouse only) and shrinks slightly while pressed, both in 100 ms. */
export const PRESS =
  'transition duration-100 ease-move active:scale-97 disabled:cursor-default disabled:opacity-60 disabled:active:scale-100';

const KINDS: Record<ButtonKind, string> = {
  primary: 'bg-primary font-semibold text-white shadow-card hover:bg-primary-hover',
  secondary: 'border border-line-strong bg-surface font-medium text-ink hover:bg-surface-container',
  danger: 'bg-rose-ink font-semibold text-white',
  text: 'font-medium text-ink-soft hover:bg-surface-container',
  'danger-text': 'font-semibold text-rose-ink hover:bg-rose/60',
};

/**
 * A pill-shaped button or link meeting the 44 px minimum tap target with
 * Stitch editorial typography (14 px, semibold for primary/danger/danger-text,
 * medium for secondary/text).
 *
 *   <button type="button" appButton="secondary">取消</button>
 */
@Directive({
  selector: 'button[appButton], a[appButton]',
  host: { '[class]': 'classes()' },
})
export class Button {
  readonly appButton = input<ButtonKind | ''>('primary');
  readonly compact = input(false);

  protected readonly classes = computed(() => {
    const kind = this.appButton() || 'primary';
    const padding =
      kind === 'danger-text'
        ? this.compact()
          ? 'px-3'
          : 'px-4'
        : kind === 'text'
          ? 'px-4'
          : this.compact()
            ? 'px-5'
            : 'px-6';
    return `inline-flex min-h-11 items-center justify-center gap-2 rounded-full text-sm ${padding} ${KINDS[kind]} ${PRESS}`;
  });
}

/**
 * A 44×44 round button holding only a symbol. It must carry an `aria-label`,
 * the name screen readers announce.
 */
@Directive({
  selector: 'button[appIconButton]',
  host: {
    class: `inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-surface-container ${PRESS}`,
  },
})
export class IconButton {}
