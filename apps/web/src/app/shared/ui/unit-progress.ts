import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { BookContentItem, BookContentUnit } from '@thinklet/contracts';
import { PRESS } from './button';
import { LineIcon } from './line-icon';

/** The scale of the unit cards: larger type and targets on a child's pages. */
export type UnitProgressSize = 'parent' | 'child';

/** An item chosen by pressing its tile when the tile does not navigate itself. */
export interface PickedUnitItem {
  readonly unit: BookContentUnit;
  readonly item: BookContentItem;
}

/** A route passed to `routerLink`, or null when the tile emits `itemPicked` instead. */
export type UnitItemLink = (
  item: BookContentItem,
  unit: BookContentUnit,
) => string | readonly string[] | null;

interface SizeTokens {
  readonly tile: string;
  readonly count: string;
  readonly heading: string;
}

const SIZE_TOKENS: Record<UnitProgressSize, SizeTokens> = {
  parent: { tile: 'min-h-12 text-base', count: 'text-sm', heading: 'text-lg' },
  child: { tile: 'min-h-14 text-lg', count: 'text-base', heading: 'text-xl' },
};

interface TileProgress {
  readonly share: number;
  readonly count: string;
  readonly full: boolean;
  readonly clipPath: string | null;
  readonly spoken: string;
}

interface DrawnTile {
  readonly key: string;
  readonly item: BookContentItem;
  readonly label: string;
  readonly progress: TileProgress;
  readonly link: string | readonly string[] | null;
}

interface DrawnUnit {
  readonly unit: BookContentUnit;
  readonly unitLocked: boolean;
  readonly tiles: readonly DrawnTile[];
}

const EMPTY_PROGRESS: TileProgress = {
  share: 0,
  count: '',
  full: false,
  clipPath: null,
  spoken: '',
};

let nextSectionId = 0;

/**
 * How far a child has come in one item: the share to fill in deep green, the
 * `x/y` count for practices, and what screen readers hear after the label.
 */
function progressOf(item: BookContentItem): TileProgress {
  if (item.kind === 'lecture') {
    return {
      share: item.watched ? 1 : 0,
      count: '',
      full: item.watched,
      clipPath: item.watched ? 'inset(0 0.0% 0 0)' : null,
      spoken: item.watched ? '，看完了' : '',
    };
  }
  const total = item.parts.length;
  const right = item.parts.filter((part) => part.result === 'right').length;
  const share = total > 0 ? right / total : 0;
  return {
    share,
    count: `${right}/${total}`,
    full: total > 0 && right === total,
    clipPath: share > 0 ? `inset(0 ${(100 - share * 100).toFixed(1)}% 0 0)` : null,
    spoken: `，做出来 ${right} 题，共 ${total} 题`,
  };
}

/** Builds the display rows of one unit in the book's order. */
function tilesOf(
  unit: BookContentUnit,
  showProgress: boolean,
  locked: boolean,
  itemLink: UnitItemLink | null,
): DrawnTile[] {
  const inactive = locked || unit.locked;
  let practiceNumber = 0;
  return unit.items.map((item) => {
    const label = item.kind === 'lecture' ? '讲题' : `练习 ${++practiceNumber}`;
    return {
      key: item.name,
      item,
      label,
      progress: showProgress && !inactive ? progressOf(item) : EMPTY_PROGRESS,
      link: inactive || !itemLink ? null : itemLink(item, unit),
    };
  });
}

/**
 * A book's units as cards (rules.md, 书的单元; look.md, 单元、进度格子): one
 * white card per unit from 第 1 单元 onwards, with the unit heading on the
 * left from 1024 px and its items as a grid of tiles (2 per row on phones, 4
 * from 640 px, wrapping onto further rows without horizontal scrolling).
 *
 * - With `showProgress`, each tile fills from the left in `mint-ink`: a
 *   watched lecture fills completely, and a practice fills by right / total
 *   parts with `x/y` at the right edge; a clipped white-on-green overlay
 *   keeps text contrast across the fill boundary.
 * - A unit with `unit.locked === true` displays a lock chip (`需解锁` for
 *   parents, `需家长解锁` for children) beside its heading and muted,
 *   non-interactive tiles carrying a line lock icon.
 * - With `locked` (a book the family has not acquired), unlocked units also
 *   render muted, non-interactive tiles, with `note` above the list.
 * - Otherwise, tiles whose `itemLink` returns a route render as links; tiles
 *   without a link render as buttons and emit `itemPicked`.
 *
 * Display-only: never calls any API.
 */
@Component({
  selector: 'app-unit-progress',
  imports: [LineIcon, NgTemplateOutlet, RouterLink],
  host: { class: 'block' },
  template: `
    <ng-template #tileFace let-tile="tile">
      <span class="min-w-0 truncate">{{ tile.label }}</span>
      @if (tile.progress.count) {
        <span class="font-bold text-ink-soft tabular-nums {{ tokens().count }}">{{
          tile.progress.count
        }}</span>
      }
      @if (tile.progress.clipPath; as clip) {
        <span
          aria-hidden="true"
          class="pointer-events-none absolute inset-0 flex items-center justify-between gap-2 bg-mint-ink px-4 text-white"
          [style.clip-path]="clip"
        >
          <span class="min-w-0 truncate">{{ tile.label }}</span>
          @if (tile.progress.count) {
            <span class="font-bold text-white tabular-nums {{ tokens().count }}">{{
              tile.progress.count
            }}</span>
          }
        </span>
      }
      @if (tile.progress.spoken) {
        <span class="sr-only">{{ tile.progress.spoken }}</span>
      }
    </ng-template>
    <section [attr.aria-labelledby]="headingId" class="mx-auto w-full max-w-5xl">
      <h2 [id]="headingId" class="sr-only">目录</h2>
      @if (note()) {
        <p class="mb-4 text-base text-ink-muted">{{ note() }}</p>
      }
      <ol class="flex flex-col gap-3">
        @for (entry of drawnUnits(); track entry.unit.number) {
          <li
            class="rounded-card border border-line p-4 shadow-card sm:p-5 lg:flex lg:items-center lg:gap-6"
            [class]="entry.unitLocked ? 'bg-surface/90' : 'bg-surface'"
          >
            <div class="flex flex-wrap items-center gap-x-2 gap-y-1 lg:w-80 lg:shrink-0">
              <h3
                class="leading-snug font-black {{ tokens().heading }}"
                [class.text-ink-soft]="entry.unitLocked"
              >
                <span class="text-ink-muted">第 {{ entry.unit.number }} 单元 ·</span>
                {{ entry.unit.title }}
              </h3>
              @if (entry.unitLocked) {
                <span
                  class="inline-flex shrink-0 items-center gap-1 rounded-full bg-canvas px-2.5 py-0.5 text-xs font-bold text-ink-muted"
                >
                  <app-line-icon name="lock" class="size-3.5" />
                  {{ lockLabel() }}
                </span>
              }
            </div>
            <ul class="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:mt-0 lg:flex-1">
              @for (tile of entry.tiles; track tile.key) {
                <li>
                  @if (entry.unitLocked) {
                    <span
                      class="flex w-full items-center justify-between gap-2 rounded-2xl bg-canvas px-4 font-bold text-ink-muted {{
                        tokens().tile
                      }}"
                    >
                      <span class="min-w-0 truncate">{{ tile.label }}</span>
                      <app-line-icon name="lock" class="size-4 shrink-0 text-ink-muted" />
                      <span class="sr-only">，{{ lockLabel() }}</span>
                    </span>
                  } @else if (locked()) {
                    <span
                      class="flex w-full items-center rounded-2xl bg-canvas px-4 font-bold text-ink-muted {{
                        tokens().tile
                      }}"
                      >{{ tile.label }}</span
                    >
                  } @else if (tile.link !== null) {
                    <a
                      [routerLink]="tile.link"
                      class="{{ interactiveClasses(tile.progress.full) }}"
                      (click)="onLinkClick($event, entry.unit, tile.item)"
                    >
                      <ng-container
                        [ngTemplateOutlet]="tileFace"
                        [ngTemplateOutletContext]="{ tile }"
                      />
                    </a>
                  } @else {
                    <button
                      type="button"
                      class="{{ interactiveClasses(tile.progress.full) }}"
                      (click)="itemPicked.emit({ unit: entry.unit, item: tile.item })"
                    >
                      <ng-container
                        [ngTemplateOutlet]="tileFace"
                        [ngTemplateOutletContext]="{ tile }"
                      />
                    </button>
                  }
                </li>
              }
            </ul>
          </li>
        }
      </ol>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnitProgress {
  /** The units of the book, in display order. */
  readonly units = input.required<readonly BookContentUnit[]>();
  /** Type and target scale: `parent` on the book page, `child` on the child's contents page. */
  readonly size = input<UnitProgressSize>('parent');
  /** Whether tiles are non-interactive (unacquired book). */
  readonly locked = input(false);
  /** Whether to draw progress bars, `x/y` counts and spoken progress. */
  readonly showProgress = input(false);
  /** Optional note shown above the unit cards (e.g. 获取以后可以预览每一道题。). */
  readonly note = input('');
  /** Route for an interactive tile; returning null renders a button that emits `itemPicked`. */
  readonly itemLink = input<UnitItemLink | null>(null);

  /** Emits when an interactive tile without a link is pressed. */
  readonly itemPicked = output<PickedUnitItem>();
  /** Emits synchronously when an interactive link tile is activated. */
  readonly linkActivated = output<PickedUnitItem>();

  protected readonly headingId = `app-unit-progress-${String(nextSectionId++)}`;
  protected readonly tokens = computed(() => SIZE_TOKENS[this.size()]);
  protected readonly lockLabel = computed(() =>
    this.size() === 'child' ? '需家长解锁' : '需解锁',
  );

  protected readonly drawnUnits = computed<readonly DrawnUnit[]>(() => {
    const showProgress = this.showProgress();
    const locked = this.locked();
    const itemLink = this.itemLink();
    return this.units().map((unit) => ({
      unit,
      unitLocked: unit.locked,
      tiles: tilesOf(unit, showProgress, locked, itemLink),
    }));
  });

  protected onLinkClick(event: MouseEvent, unit: BookContentUnit, item: BookContentItem): void {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }
    this.linkActivated.emit({ unit, item });
  }

  protected interactiveClasses(full: boolean): string {
    const border = full ? 'border-mint-ink' : 'border-line';
    return `relative isolate flex w-full items-center justify-between gap-2 overflow-hidden rounded-2xl border bg-surface px-4 text-left font-bold hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet ${border} ${this.tokens().tile} ${PRESS}`;
  }
}
