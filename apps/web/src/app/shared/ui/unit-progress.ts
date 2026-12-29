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
  readonly label: string;
  readonly heading: string;
}

const SIZE_TOKENS: Record<UnitProgressSize, SizeTokens> = {
  parent: { tile: 'min-h-15 p-3', label: 'text-xs', heading: 'text-base' },
  child: { tile: 'min-h-16 p-3.5', label: 'text-sm', heading: 'text-lg' },
};

interface TileProgress {
  readonly share: number;
  readonly percent: number;
  readonly count: string;
  readonly full: boolean;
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
  percent: 0,
  count: '',
  full: false,
  spoken: '',
};

let nextSectionId = 0;

/**
 * How far a child has come in one item: the share and percentage for the
 * bottom progress bar, the `x/y` count for practices, and what screen readers
 * hear after the label.
 */
function progressOf(item: BookContentItem): TileProgress {
  if (item.kind === 'lecture') {
    const share = item.watched ? 1 : 0;
    return {
      share,
      percent: share * 100,
      count: '',
      full: item.watched,
      spoken: item.watched ? '，看完了' : '',
    };
  }
  const total = item.parts.length;
  const right = item.parts.filter((part) => part.result === 'right').length;
  const share = total > 0 ? right / total : 0;
  return {
    share,
    percent: Math.round(share * 1000) / 10,
    count: `${right}/${total}`,
    full: total > 0 && right === total,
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
 * A book's units as cards (rules.md, 书的单元; look.md, 书本页): one white
 * card per unit from 第 1 单元 onwards, with the unit heading and status label
 * on the left from 1024 px and its items as a grid of airy bottom-bar progress
 * tiles (2 per row on phones, 4 from 640 px, wrapping onto further rows
 * without horizontal scrolling).
 *
 * - With `showProgress`, each tile shows its label (`讲题` or `练习 N · x/y`)
 *   above a 6 px rounded track filled in `mint-ink` to the child's progress.
 * - A unit with `unit.locked === true` displays a lock chip (`需解锁` for
 *   parents, `需家长解锁` for children) under its heading and muted,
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
      <span class="min-w-0 truncate font-medium text-ink {{ tokens().label }}">
        {{ tile.label }}
        @if (tile.progress.count) {
          <span class="tabular-nums"> · {{ tile.progress.count }}</span>
        }
      </span>
      <span
        aria-hidden="true"
        class="block h-1.5 w-full overflow-hidden rounded-full"
        [class]="tile.progress.share > 0 ? 'bg-mint' : 'bg-line/85'"
      >
        @if (tile.progress.share > 0) {
          <span
            class="block h-full rounded-full bg-mint-ink"
            [style.width.%]="tile.progress.percent"
          ></span>
        }
      </span>
      @if (tile.progress.spoken) {
        <span class="sr-only">{{ tile.progress.spoken }}</span>
      }
    </ng-template>
    <section [attr.aria-labelledby]="headingId" class="mx-auto w-full max-w-[1024px]">
      <h2 [id]="headingId" class="sr-only">目录</h2>
      @if (note()) {
        <p class="mb-4 text-sm text-ink-muted">{{ note() }}</p>
      }
      <ol class="flex flex-col gap-4">
        @for (entry of drawnUnits(); track entry.unit.number) {
          <li
            class="flex flex-col justify-between gap-5 rounded-card border border-line p-5 shadow-card md:p-6 lg:flex-row lg:items-center"
            [class]="entry.unitLocked ? 'bg-surface/90' : 'bg-surface'"
          >
            <div class="shrink-0 lg:w-[252px]">
              <h3
                class="leading-snug font-semibold tracking-[-0.01em] {{ tokens().heading }}"
                [class]="entry.unitLocked ? 'text-ink-soft' : 'text-ink'"
              >
                第 {{ entry.unit.number }} 单元 · {{ entry.unit.title }}
              </h3>
              @if (entry.unitLocked) {
                <div class="mt-1.5">
                  <span
                    class="inline-flex items-center gap-1 rounded-full bg-canvas px-2.5 py-0.5 text-xs font-medium text-ink-muted"
                  >
                    <app-line-icon name="lock" size="xs" />
                    {{ lockLabel() }}
                  </span>
                </div>
              } @else if (size() === 'parent' && hasPaidUnits()) {
                <div class="mt-1.5">
                  <span class="text-xs font-medium text-mint-ink">{{
                    entry.unit.free ? '免费试学' : '已解锁'
                  }}</span>
                </div>
              }
            </div>
            <ul class="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-4">
              @for (tile of entry.tiles; track tile.key) {
                <li>
                  @if (entry.unitLocked) {
                    <span
                      class="flex w-full flex-col justify-between gap-2.5 rounded-xl border border-line/70 bg-canvas/50 text-ink-muted {{
                        tokens().tile
                      }}"
                    >
                      <span
                        class="flex items-center justify-between gap-2 font-medium {{
                          tokens().label
                        }}"
                      >
                        <span class="min-w-0 truncate">{{ tile.label }}</span>
                        <app-line-icon name="lock" size="xs" class="shrink-0 text-ink-muted" />
                      </span>
                      <span
                        aria-hidden="true"
                        class="block h-1.5 w-full rounded-full bg-line/65"
                      ></span>
                      <span class="sr-only">，{{ lockLabel() }}</span>
                    </span>
                  } @else if (locked()) {
                    <span
                      class="flex w-full flex-col justify-between gap-2.5 rounded-xl border border-line/75 bg-canvas/55 text-ink-muted {{
                        tokens().tile
                      }}"
                    >
                      <span class="min-w-0 truncate font-medium {{ tokens().label }}">{{
                        tile.label
                      }}</span>
                      <span
                        aria-hidden="true"
                        class="block h-1.5 w-full rounded-full bg-line/65"
                      ></span>
                    </span>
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
  protected readonly hasPaidUnits = computed(() => this.units().some((unit) => !unit.free));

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
    const border = full
      ? 'border-mint-ink/35 bg-canvas/70 hover:border-mint-ink/55 hover:bg-mint/30'
      : 'border-line bg-canvas/70 hover:border-line-strong hover:bg-tint/45';
    return `flex w-full flex-col justify-between gap-2.5 rounded-xl border text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${border} ${this.tokens().tile} ${PRESS}`;
  }
}
