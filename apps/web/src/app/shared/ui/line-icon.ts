import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { ArtName, IconArt } from './art';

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
  | 'check-circle'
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
  | 'shield'
  | 'library'
  | 'children'
  | 'family'
  | 'mail'
  | 'key'
  | 'user-plus'
  | 'settings'
  | 'seedling'
  | 'door'
  | 'wrench'
  | 'grade'
  | 'subject'
  | 'scope'
  | 'wifi-off'
  | 'crown'
  | 'hourglass'
  | 'party';

export type LineIconSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'full';

const SIZE_CLASSES: Record<LineIconSize, string> = {
  xs: 'size-3.5',
  sm: 'size-4',
  md: 'size-5',
  lg: 'size-6',
  xl: 'size-8',
  full: 'size-full',
};

const DEFAULT_SIZES: Partial<Record<LineIconName, LineIconSize>> = {
  shield: 'xs',
  chevron: 'sm',
  tick: 'sm',
  plus: 'sm',
  lock: 'sm',
  globe: 'sm',
  apple: 'sm',
  android: 'sm',
  grade: 'sm',
  subject: 'sm',
  scope: 'sm',
  book: 'full',
};

export type IconBadgeTone = 'tint' | 'rose' | 'sun' | 'mint' | 'canvas';

export interface ArtIconMapping {
  readonly name: LineIconName;
  readonly tone: IconBadgeTone;
}

const ART_ICON_MAP: Record<IconArt, ArtIconMapping> = {
  home: { name: 'library', tone: 'tint' },
  child: { name: 'children', tone: 'tint' },
  settings: { name: 'settings', tone: 'tint' },
  letter: { name: 'mail', tone: 'tint' },
  family: { name: 'family', tone: 'tint' },
  key: { name: 'key', tone: 'tint' },
  consent: { name: 'shield', tone: 'tint' },
  globe: { name: 'globe', tone: 'tint' },
  seedling: { name: 'seedling', tone: 'tint' },
  hourglass: { name: 'hourglass', tone: 'sun' },
  crown: { name: 'crown', tone: 'sun' },
  door: { name: 'door', tone: 'rose' },
  search: { name: 'search', tone: 'tint' },
  wrench: { name: 'wrench', tone: 'rose' },
  party: { name: 'party', tone: 'mint' },
};

/** Maps a legacy `ArtName` icon key to its architectural line icon and soft badge tone. */
export function iconArtToLineIcon(art: ArtName): ArtIconMapping {
  if (art === 'rabbit' || art === 'rabbit-wave') {
    return { name: 'library', tone: 'tint' };
  }
  return ART_ICON_MAP[art];
}

/**
 * The project's architectural line icons, drawn in `currentColor` with crisp
 * 1.5 px strokes (round caps and joins) and hidden from screen readers so the
 * enclosing control carries the accessible name.
 */
@Component({
  selector: 'app-line-icon',
  host: {
    class: 'inline-flex shrink-0 items-center justify-center',
    '[class.size-3.5]': "resolvedSize() === 'xs'",
    '[class.size-4]': "resolvedSize() === 'sm'",
  },
  template: `
    @switch (name()) {
      @case ('copy') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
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
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M7 8.5H6a2 2 0 0 0-2 2V15a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-4.5a2 2 0 0 0-2-2h-1" />
          <path d="M10 12V2.75M6.75 6 10 2.75 13.25 6" />
        </svg>
      }
      @case ('qr') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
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
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <rect x="4.5" y="2.5" width="11" height="15" rx="2.25" />
          <path d="M8.5 14.5h3" />
        </svg>
      }
      @case ('eye') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10Z" />
          <circle cx="10" cy="10" r="2.5" />
        </svg>
      }
      @case ('close') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="m5.5 5.5 9 9m0-9-9 9" />
        </svg>
      }
      @case ('pencil') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path
            d="M12.8 4.2 15.8 7.2M4 16l.8-3.6L13.6 3.6a1.4 1.4 0 0 1 2 0l.8.8a1.4 1.4 0 0 1 0 2l-8.8 8.8L4 16Z"
          />
        </svg>
      }
      @case ('chevron') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M5.5 7.5 10 12l4.5-4.5" />
        </svg>
      }
      @case ('check') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="m4.5 10.5 3.5 3.2L15.5 6.5" />
        </svg>
      }
      @case ('check-circle') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="10" cy="10" r="7.25" />
          <path d="m6.75 10.25 2.25 2.25 4.5-4.75" />
        </svg>
      }
      @case ('tick') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="2.1"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="m4.5 10.5 3.5 3.2L15.5 6.5" />
        </svg>
      }
      @case ('plus') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.75"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M10 4.5v11M4.5 10h11" />
        </svg>
      }
      @case ('back') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M12.5 5 7.5 10l5 5" />
        </svg>
      }
      @case ('forward') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="m8 5 5 5-5 5" />
        </svg>
      }
      @case ('search') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="9" cy="9" r="5.5" />
          <path d="m13.2 13.2 3.3 3.3" />
        </svg>
      }
      @case ('more') {
        <svg [class]="svgClass()" viewBox="0 0 20 20" aria-hidden="true" fill="currentColor">
          <circle cx="4.5" cy="10" r="1.4" />
          <circle cx="10" cy="10" r="1.4" />
          <circle cx="15.5" cy="10" r="1.4" />
        </svg>
      }
      @case ('book') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path
            d="M10 5.5C8.4 4.3 6.2 3.75 3 3.75v11.5c3.2 0 5.4.55 7 1.75 1.6-1.2 3.8-1.75 7-1.75V3.75c-3.2 0-5.4.55-7 1.75Z"
          />
          <path d="M10 5.5V17" />
        </svg>
      }
      @case ('library') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path
            d="M10 5.5C8.4 4.3 6.2 3.75 3 3.75v11.5c3.2 0 5.4.55 7 1.75 1.6-1.2 3.8-1.75 7-1.75V3.75c-3.2 0-5.4.55-7 1.75Z"
          />
          <path d="M10 5.5V17" />
        </svg>
      }
      @case ('children') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="10" cy="10" r="7.25" />
          <path d="M7.5 11.75a3.2 3.2 0 0 0 5 0" />
          <circle cx="7.6" cy="8.6" r=".7" fill="currentColor" stroke="none" />
          <circle cx="12.4" cy="8.6" r=".7" fill="currentColor" stroke="none" />
        </svg>
      }
      @case ('family') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M3.25 9.25 10 3.75l6.75 5.5" />
          <path d="M5 8.5v7.25a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V8.5" />
          <path d="M8.25 16.75v-4.25a1.75 1.75 0 0 1 3.5 0v4.25" />
        </svg>
      }
      @case ('mail') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M10 3a5 5 0 0 0-5 5v3.25L3.75 13.5h12.5L15 11.25V8a5 5 0 0 0-5-5Z" />
          <path d="M8.25 15.75a1.85 1.85 0 0 0 3.5 0" />
        </svg>
      }
      @case ('key') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="6.75" cy="10" r="3" />
          <path d="M9.75 10h7.5" />
          <path d="M14.5 10v2.25" />
          <path d="M17 10v1.75" />
        </svg>
      }
      @case ('user-plus') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="8" cy="6.75" r="2.9" />
          <path d="M2.75 16.25a5.25 5.25 0 0 1 10.5 0" />
          <path d="M15.5 7.5v4.5M13.25 9.75h4.5" />
        </svg>
      }
      @case ('settings') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="10" cy="10" r="2.5" />
          <path
            d="M10 3v1.5M10 15.5V17M3 10h1.5M15.5 10H17M5.05 5.05l1.1 1.1M13.85 13.85l1.1 1.1M14.95 5.05l-1.1 1.1M6.15 13.85l-1.1 1.1"
          />
        </svg>
      }
      @case ('seedling') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M10 16.75V9.5" />
          <path d="M10 10.25c0-3.25 2.5-5.5 6.25-5.5 0 3.5-2.25 5.5-6.25 5.5Z" />
          <path d="M10 12.25c0-2.75-2.1-4.75-5.5-4.75 0 3 1.9 4.75 5.5 4.75Z" />
          <path d="M6.5 16.75h7" />
        </svg>
      }
      @case ('door') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M11 3.5H5.75a1.5 1.5 0 0 0-1.5 1.5v10a1.5 1.5 0 0 0 1.5 1.5H11" />
          <path d="M13.5 7 16.75 10l-3.25 3" />
          <path d="M8.5 10h8" />
        </svg>
      }
      @case ('wrench') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="10" cy="10" r="7" />
          <path d="M10 6.5v4.25" />
          <circle cx="10" cy="13.5" r=".75" fill="currentColor" stroke="none" />
        </svg>
      }
      @case ('grade') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="m2.5 7.5 7.5-3.5 7.5 3.5-7.5 3.5-7.5-3.5Z" />
          <path d="M5.25 9v4.25c0 1.25 2.1 2.25 4.75 2.25s4.75-1 4.75-2.25V9" />
        </svg>
      }
      @case ('subject') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="10" cy="10" r="6.75" />
          <polygon points="12.6,7.4 11.1,11.1 7.4,12.6 8.9,8.9" />
        </svg>
      }
      @case ('scope') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <rect x="4.25" y="4.5" width="11.5" height="11" rx="1.5" />
          <path d="M7.5 4.5v11" />
          <path d="M10.5 8.25h2.75M10.5 11.5h2.75" />
        </svg>
      }
      @case ('wifi-off') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M3 3l14 14" />
          <path d="M7.4 7.4A9 9 0 0 1 17 9.5" />
          <path d="M3 9.5a9 9 0 0 1 2.2-1.4" />
          <path d="M6.2 12.6a5.4 5.4 0 0 1 5.6-.9" />
          <circle cx="10" cy="15.75" r="1" fill="currentColor" stroke="none" />
        </svg>
      }
      @case ('crown') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M3.5 14.5 4.75 6.75 8.25 10 10 5.5 11.75 10l3.5-3.25 1.25 7.75H3.5Z" />
          <path d="M4.5 16.75h11" />
        </svg>
      }
      @case ('hourglass') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M5.5 3.25h9M5.5 16.75h9" />
          <path
            d="M6.75 3.25v2.4a3.25 3.25 0 0 0 1.45 2.7L10 9.6l1.8-1.25a3.25 3.25 0 0 0 1.45-2.7v-2.4"
          />
          <path
            d="M6.75 16.75v-2.4a3.25 3.25 0 0 1 1.45-2.7L10 10.4l1.8 1.25a3.25 3.25 0 0 1 1.45 2.7v2.4"
          />
        </svg>
      }
      @case ('party') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path
            d="M10 3.25 11.45 7.8 16 9.25l-4.55 1.45L10 15.25l-1.45-4.55L4 9.25l4.55-1.45L10 3.25Z"
          />
          <path d="M15.25 4.25v2M14.25 5.25h2M4.75 14.25v1.75M3.88 15.12h1.75" />
        </svg>
      }
      @case ('lock') {
        <svg
          class="size-full"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <rect x="4.5" y="9" width="11" height="7.75" rx="2" />
          <path d="M7 9V6.75a3 3 0 0 1 6 0V9" />
        </svg>
      }
      @case ('globe') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="10" cy="10" r="7" />
          <ellipse cx="10" cy="10" rx="3.1" ry="7" />
          <path d="M3.4 7.5h13.2M3.4 12.5h13.2" />
        </svg>
      }
      @case ('apple') {
        <svg [class]="svgClass()" viewBox="0 0 20 20" aria-hidden="true" fill="currentColor">
          <path
            d="M13.65 10.45c-.02-1.85 1.51-2.74 1.58-2.79-.86-1.26-2.2-1.43-2.68-1.45-1.13-.12-2.22.67-2.8.67-.58 0-1.46-.65-2.4-.63-1.23.02-2.37.72-3 1.82-1.29 2.23-.33 5.53.92 7.34.61.88 1.34 1.87 2.3 1.84.93-.04 1.28-.6 2.4-.6s1.43.6 2.41.58c1-.02 1.63-.9 2.24-1.78.71-1.03 1-2.03 1.01-2.08-.02-.01-1.95-.75-1.98-2.92ZM11.82 5.02c.51-.62.85-1.47.76-2.32-.73.03-1.63.49-2.15 1.1-.47.54-.88 1.42-.77 2.25.82.06 1.65-.42 2.16-1.03Z"
          />
        </svg>
      }
      @case ('android') {
        <svg [class]="svgClass()" viewBox="0 0 20 20" aria-hidden="true" fill="currentColor">
          <path
            d="M13.38 7.57 14.5 5.6a.45.45 0 0 0-.78-.45l-1.16 2.02a7.1 7.1 0 0 0-5.12 0L6.28 5.15a.45.45 0 1 0-.78.45l1.12 1.97C4.83 8.55 3.63 10.4 3.5 12.6h13c-.13-2.2-1.33-4.05-3.12-5.03ZM7.6 10.7a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5Zm4.8 0a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5Z"
          />
        </svg>
      }
      @case ('warning') {
        <svg
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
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
          [class]="svgClass()"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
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
  readonly size = input<LineIconSize>();

  protected readonly resolvedSize = computed<LineIconSize>(
    () => this.size() ?? DEFAULT_SIZES[this.name()] ?? 'md',
  );

  protected readonly svgClass = computed(() => SIZE_CLASSES[this.resolvedSize()]);
}

const BADGE_TONES: Record<IconBadgeTone, string> = {
  tint: 'bg-tint text-accent border border-line',
  rose: 'bg-rose text-rose-ink border border-rose-ink/15',
  sun: 'bg-sun text-sun-ink border border-sun-ink/15',
  mint: 'bg-mint text-mint-ink border border-mint-ink/15',
  canvas: 'bg-canvas text-ink border border-line',
};

const BADGE_SIZES: Record<'md' | 'lg' | 'empty', { box: string; icon: LineIconSize }> = {
  md: { box: 'size-10 rounded-full', icon: 'md' },
  lg: { box: 'size-12 rounded-full', icon: 'lg' },
  empty: { box: 'size-16 rounded-2xl', icon: 'xl' },
};

/**
 * A soft-tinted circular or rounded-square badge holding a line icon, used in
 * dialog headers, page problem states and empty-state cards (look.md).
 */
@Component({
  selector: 'app-icon-badge',
  imports: [LineIcon],
  host: {
    'aria-hidden': 'true',
    '[class]': 'classes()',
  },
  template: `<app-line-icon [name]="resolvedName()" [size]="iconSize()" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IconBadge {
  /** Direct line icon name; takes precedence over `art`. */
  readonly name = input<LineIconName>();
  /** Legacy art key mapped to its line icon and default tone. */
  readonly art = input<ArtName>();
  /** Optional tone override; defaults to the mapped tone or `tint`. */
  readonly tone = input<IconBadgeTone>();
  readonly size = input<'md' | 'lg' | 'empty'>('md');

  private readonly mapped = computed<ArtIconMapping>(() => {
    const art = this.art();
    return art ? iconArtToLineIcon(art) : { name: 'library', tone: 'tint' };
  });

  protected readonly resolvedName = computed(() => this.name() ?? this.mapped().name);

  protected readonly iconSize = computed(() => BADGE_SIZES[this.size()].icon);

  protected readonly classes = computed(() => {
    const tone = this.tone() ?? this.mapped().tone;
    return `inline-flex shrink-0 items-center justify-center ${BADGE_SIZES[this.size()].box} ${BADGE_TONES[tone]}`;
  });
}
