import { ChangeDetectionStrategy, Component, Directive, computed, input } from '@angular/core';

/** The project's icon keys, backed by architectural badges in `public/art/icon-<name>.webp`. */
export type IconArt =
  | 'home'
  | 'child'
  | 'settings'
  | 'letter'
  | 'family'
  | 'key'
  | 'consent'
  | 'globe'
  | 'seedling'
  | 'hourglass'
  | 'crown'
  | 'door'
  | 'search'
  | 'wrench'
  | 'party';

/** The rabbit teacher: celestial study scene (`rabbit`) or waving portrait (`rabbit-wave`). */
export type RabbitArt = 'rabbit' | 'rabbit-wave';

export type ArtName = IconArt | RabbitArt;

function artFile(name: ArtName): string {
  return name === 'rabbit' || name === 'rabbit-wave'
    ? `/art/${name}.webp`
    : `/art/icon-${name}.webp`;
}

/**
 * Shows one of the project's pictures. They decorate text that says the same
 * thing, so the image carries an empty `alt`. The size comes from the
 * element's classes.
 *
 *   <img alt="" appArt="rabbit-wave" class="size-full object-cover" />
 */
@Directive({
  selector: 'img[appArt]',
  host: {
    '[src]': 'src()',
    draggable: 'false',
    class: 'block shrink-0 object-contain select-none',
  },
})
export class Art {
  readonly appArt = input.required<ArtName>();

  protected readonly src = computed(() => artFile(this.appArt()));
}

/**
 * The product logo: the blue-green planet mark (`logo-mark.webp`) paired
 * horizontally with the `好奇星球` wordmark when `mark` is false. Screen
 * readers hear the product name once from the image `alt`; the visual wordmark
 * is hidden from assistive technology to prevent duplicate announcements.
 */
@Component({
  selector: 'app-logo',
  host: {
    class: 'inline-flex shrink-0 items-center',
    '[class.gap-2]': 'compactWordmark()',
    '[class.gap-2.5]': '!compactWordmark()',
  },
  template: `
    <img
      src="/art/logo-mark.webp"
      alt="好奇星球"
      draggable="false"
      [style.height.px]="height()"
      class="w-auto shrink-0 animate-planet object-contain select-none"
    />
    @if (!mark()) {
      <span
        aria-hidden="true"
        class="font-semibold text-ink select-none"
        [class]="compactWordmark() ? 'text-base tracking-tight' : 'text-xl tracking-[-0.02em]'"
        >好奇星球</span
      >
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Logo {
  /** The planet mark height in CSS pixels. */
  readonly height = input.required<number>();
  /** When true, hides the horizontal wordmark and shows the planet mark alone. */
  readonly mark = input(false);

  protected readonly compactWordmark = computed(() => this.height() <= 34);
}
