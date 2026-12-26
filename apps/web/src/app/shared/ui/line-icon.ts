import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type LineIconName =
  | 'copy'
  | 'share'
  | 'qr'
  | 'device'
  | 'eye'
  | 'close'
  | 'pencil'
  | 'chevron'
  | 'check'
  | 'tick'
  | 'plus'
  | 'back'
  | 'forward'
  | 'search'
  | 'more'
  | 'book'
  | 'lock'
  | 'globe'
  | 'apple'
  | 'android'
  | 'warning'
  | 'shield';

/**
 * The project's line icons, drawn in the current text colour and hidden from
 * screen readers (the button around an icon carries the name). Copy, share,
 * QR, device and eye are 20 px with 1.75 px strokes, round caps and joins:
 * copy is two overlapping rounded squares, share an arrow rising out of an
 * open box, QR three finder corners and a few modules, device a tablet
 * standing upright with a short bar for its home button, for a remembered
 * device, and eye an almond outline around a round pupil, for the button
 * that shows a password. The chevron is 16 px and points down, for a button
 * that opens a menu or a list; check is the 20 px selection mark; tick is
 * the 16 px mark of 已获取 and plus the 16 px plus of an empty choice; back
 * points left, for 返回; forward points right, for a card that leads on;
 * search is the magnifier of a search box; more is three dots in a row, for
 * the button that opens a row's actions. Book is an open book seen from the
 * front, the middle of a default cover; it fills the box its owner sizes.
 * Shield is the 14 px badge icon next to the public security filing notice.
 */
@Component({
  selector: 'app-line-icon',
  host: {
    class: 'inline-flex shrink-0 items-center justify-center',
    '[class.size-3.5]': "name() === 'shield'",
    '[class.size-4]':
      "name() === 'chevron' || name() === 'tick' || name() === 'plus' || name() === 'lock' || name() === 'globe' || name() === 'apple' || name() === 'android'",
  },
  template: `
    @switch (name()) {
      @case ('copy') {
        <svg
          class="size-5"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.75"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <rect x="7" y="7" width="10" height="10" rx="2.25" />
          <path
            d="M13 7V5.25A2.25 2.25 0 0 0 10.75 3h-5.5A2.25 2.25 0 0 0 3 5.25v5.5A2.25 2.25 0 0 0 5.25 13H7"
          />
        </svg>
      }
      @case ('share') {
        <svg
          class="size-5"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.75"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M7 8.5H6a2 2 0 0 0-2 2V15a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-4.5a2 2 0 0 0-2-2h-1" />
          <path d="M10 12V2.75M6.75 6 10 2.75 13.25 6" />
        </svg>
      }
      @case ('qr') {
        <svg
          class="size-5"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.75"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <rect x="3" y="3" width="5.5" height="5.5" rx="1.25" />
          <rect x="11.5" y="3" width="5.5" height="5.5" rx="1.25" />
          <rect x="3" y="11.5" width="5.5" height="5.5" rx="1.25" />
          <g fill="currentColor" stroke="none">
            <rect x="11.5" y="11.5" width="2.25" height="2.25" rx=".5" />
            <rect x="14.75" y="11.5" width="2.25" height="2.25" rx=".5" />
            <rect x="14.75" y="14.75" width="2.25" height="2.25" rx=".5" />
          </g>
        </svg>
      }
      @case ('device') {
        <svg
          class="size-5"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.75"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <rect x="4.5" y="2.5" width="11" height="15" rx="2.25" />
          <path d="M8.5 14.5h3" />
        </svg>
      }
      @case ('eye') {
        <svg
          class="size-5"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.75"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10Z" />
          <circle cx="10" cy="10" r="2.5" />
        </svg>
      }
      @case ('close') {
        <svg class="size-5" viewBox="0 0 20 20" aria-hidden="true">
          <path
            d="m5.5 5.5 9 9m0-9-9 9"
            stroke="currentColor"
            stroke-width="1.8"
            fill="none"
            stroke-linecap="round"
          />
        </svg>
      }
      @case ('pencil') {
        <svg class="size-5" viewBox="0 0 20 20" aria-hidden="true">
          <path
            d="M12.8 4.2 15.8 7.2M4 16l.8-3.6L13.6 3.6a1.4 1.4 0 0 1 2 0l.8.8a1.4 1.4 0 0 1 0 2l-8.8 8.8L4 16Z"
            stroke="currentColor"
            stroke-width="1.6"
            fill="none"
            stroke-linejoin="round"
          />
        </svg>
      }
      @case ('chevron') {
        <svg class="size-4" viewBox="0 0 20 20" aria-hidden="true">
          <path
            d="M5.5 7.5 10 12l4.5-4.5"
            stroke="currentColor"
            stroke-width="1.8"
            fill="none"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      }
      @case ('check') {
        <svg class="size-5" viewBox="0 0 20 20" aria-hidden="true">
          <path
            d="m5 10.5 3.2 3L15 7"
            stroke="currentColor"
            stroke-width="2.4"
            fill="none"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      }
      @case ('tick') {
        <svg class="size-4" viewBox="0 0 20 20" aria-hidden="true">
          <path
            d="m4.5 10.5 3.6 3.4L15.5 6.5"
            stroke="currentColor"
            stroke-width="2.6"
            fill="none"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      }
      @case ('plus') {
        <svg class="size-4" viewBox="0 0 20 20" aria-hidden="true">
          <path
            d="M10 4.5v11M4.5 10h11"
            stroke="currentColor"
            stroke-width="2"
            fill="none"
            stroke-linecap="round"
          />
        </svg>
      }
      @case ('back') {
        <svg class="size-5" viewBox="0 0 20 20" aria-hidden="true">
          <path
            d="M12 4.5 6.5 10l5.5 5.5"
            stroke="currentColor"
            stroke-width="1.8"
            fill="none"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      }
      @case ('forward') {
        <svg class="size-5" viewBox="0 0 20 20" aria-hidden="true">
          <path
            d="m8 5 5 5-5 5"
            stroke="currentColor"
            stroke-width="2"
            fill="none"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      }
      @case ('search') {
        <svg class="size-5" viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="9" cy="9" r="5.5" stroke="currentColor" stroke-width="1.8" fill="none" />
          <path
            d="m13.2 13.2 3.3 3.3"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
          />
        </svg>
      }
      @case ('more') {
        <svg class="size-5" viewBox="0 0 20 20" aria-hidden="true" fill="currentColor">
          <circle cx="4.5" cy="10" r="1.6" />
          <circle cx="10" cy="10" r="1.6" />
          <circle cx="15.5" cy="10" r="1.6" />
        </svg>
      }
      @case ('book') {
        <svg
          class="size-full"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.75"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path
            d="M10 5.5C8.4 4.3 6.2 3.75 3 3.75v11.5c3.2 0 5.4.55 7 1.75 1.6-1.2 3.8-1.75 7-1.75V3.75c-3.2 0-5.4.55-7 1.75Z"
          />
          <path d="M10 5.5V17" />
        </svg>
      }
      @case ('lock') {
        <svg
          class="size-full"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.75"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <rect x="4.25" y="9" width="11.5" height="8" rx="2" />
          <path d="M6.75 9V6.75a3.25 3.25 0 0 1 6.5 0V9" />
        </svg>
      }
      @case ('globe') {
        <svg
          class="size-4"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.65"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="10" cy="10" r="7.25" />
          <ellipse cx="10" cy="10" rx="3.25" ry="7.25" />
          <path d="M3.2 7.5h13.6M3.2 12.5h13.6" />
        </svg>
      }
      @case ('apple') {
        <svg class="size-4" viewBox="0 0 20 20" aria-hidden="true" fill="currentColor">
          <path
            d="M13.65 10.45c-.02-1.85 1.51-2.74 1.58-2.79-.86-1.26-2.2-1.43-2.68-1.45-1.13-.12-2.22.67-2.8.67-.58 0-1.46-.65-2.4-.63-1.23.02-2.37.72-3 1.82-1.29 2.23-.33 5.53.92 7.34.61.88 1.34 1.87 2.3 1.84.93-.04 1.28-.6 2.4-.6s1.43.6 2.41.58c1-.02 1.63-.9 2.24-1.78.71-1.03 1-2.03 1.01-2.08-.02-.01-1.95-.75-1.98-2.92ZM11.82 5.02c.51-.62.85-1.47.76-2.32-.73.03-1.63.49-2.15 1.1-.47.54-.88 1.42-.77 2.25.82.06 1.65-.42 2.16-1.03Z"
          />
        </svg>
      }
      @case ('android') {
        <svg class="size-4" viewBox="0 0 20 20" aria-hidden="true" fill="currentColor">
          <path
            d="M13.38 7.57 14.5 5.6a.45.45 0 0 0-.78-.45l-1.16 2.02a7.1 7.1 0 0 0-5.12 0L6.28 5.15a.45.45 0 1 0-.78.45l1.12 1.97C4.83 8.55 3.63 10.4 3.5 12.6h13c-.13-2.2-1.33-4.05-3.12-5.03ZM7.6 10.7a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5Zm4.8 0a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5Z"
          />
        </svg>
      }
      @case ('warning') {
        <svg
          class="size-5"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.75"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path
            d="M8.57 3.63 2.55 14.1A1.65 1.65 0 0 0 3.98 16.5h12.04a1.65 1.65 0 0 0 1.43-2.4L11.43 3.63a1.65 1.65 0 0 0-2.86 0Z"
          />
          <path d="M10 7.75v3.5M10 13.75h.01" />
        </svg>
      }
      @case ('shield') {
        <svg
          class="size-3.5"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M10 2.5 4 5v4.5c0 4 2.6 6.8 6 8 3.4-1.2 6-4 6-8V5l-6-2.5Z" />
          <path d="M7.5 10.2 9.2 12l3.3-3.5" />
        </svg>
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LineIcon {
  readonly name = input.required<LineIconName>();
}
