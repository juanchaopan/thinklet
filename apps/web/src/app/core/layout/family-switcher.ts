import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Badge, Chip } from '../../shared/ui/card';
import { InputMode } from '../../shared/ui/input-mode';
import { LineIcon } from '../../shared/ui/line-icon';
import { Menu, MenuDivider, MenuItem } from '../../shared/ui/menu';
import { PopOnChange } from '../../shared/ui/pop-on-change';
import { CurrentFamily, pageAfterSwitch } from '../current-family';
import { FamilyCreation } from '../family-creation';
import { Session } from '../session';
import { countText, waitingInAll, waitingText } from './waiting-count';

/**
 * The current family in the navigation as a single-line white pill; it opens
 * the menu of the parent's families, in the order they joined them with the
 * current one ticked, and 创建家庭 under them. In the sidebar, with a mouse,
 * its menu drops down; in the narrow top bar it uses a compact pill and its
 * menu rises from the bottom. Screen readers always hear "<family> 切换家庭".
 *
 * The join requests waiting are counted in red (rules.md, 通知): on the
 * button, those of every family the parent runs, so requests to another
 * family are seen without switching to it; in the menu, each family the
 * parent runs carries its own. The button's count pops each time it
 * changes, as when the admin handles a request.
 */
@Component({
  selector: 'app-family-switcher',
  imports: [Badge, Chip, LineIcon, Menu, MenuDivider, MenuItem, PopOnChange],
  template: `
    @if (currentFamily.family(); as family) {
      <button
        #trigger
        type="button"
        aria-haspopup="menu"
        [attr.aria-expanded]="open()"
        class="flex min-h-11 items-center justify-between rounded-full border border-line bg-surface px-3 text-left shadow-card transition-colors duration-100 hover:border-line-strong hover:bg-surface-container"
        [class]="compact() ? 'max-w-44 gap-1.5' : 'w-full gap-2 py-2'"
        (click)="open.set(true)"
      >
        <span class="flex min-w-0 items-center gap-2">
          @if (!compact()) {
            <app-line-icon name="family" class="text-accent" />
          }
          <span class="truncate font-medium text-ink" [class]="compact() ? 'text-xs' : 'text-sm'">{{
            family.name
          }}</span><span class="sr-only"> 切换家庭</span>
        </span>
        <span class="flex shrink-0 items-center gap-1.5">
          @if (waiting() > 0) {
            <span appBadge aria-hidden="true" [appPopOnChange]="waiting()">{{
              countText(waiting())
            }}</span>
            <span class="sr-only">{{ waitingText(waiting()) }}</span>
          }
          <app-line-icon name="chevron" class="text-ink-muted" />
        </span>
      </button>
      <app-menu
        [open]="open()"
        label="切换家庭"
        [origin]="trigger"
        [dropDown]="dropDown()"
        (dismissed)="open.set(false)"
      >
        @for (item of families(); track item.id) {
          <button
            type="button"
            appMenuItem
            [current]="item.id === family.id"
            [attr.aria-current]="item.id === family.id ? 'true' : null"
            (click)="choose(item.id)"
          >
            <app-line-icon
              name="family"
              [class]="item.id === family.id ? 'text-accent' : 'text-ink-muted'"
            />
            <span class="min-w-0 flex-1 truncate">{{ item.name }}</span>
            @if (item.role === 'admin') {
              <span appChip="sun">管理员</span>
            }
            @if (item.pendingRequests) {
              <span appBadge aria-hidden="true">{{ countText(item.pendingRequests) }}</span>
              <span class="sr-only">{{ waitingText(item.pendingRequests) }}</span>
            }
            @if (item.id === family.id) {
              <app-line-icon name="check" class="text-accent" />
            }
          </button>
        }
        <div appMenuDivider></div>
        <button type="button" appMenuItem (click)="create()">
          <app-line-icon name="seedling" class="text-accent" />
          <span class="font-medium text-ink">创建家庭</span>
        </button>
      </app-menu>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FamilySwitcher {
  /** The top bar's version: compact pill without the leading house icon, at most 176 px wide. */
  readonly compact = input(false);

  protected readonly currentFamily = inject(CurrentFamily);
  protected readonly open = signal(false);
  private readonly session = inject(Session);
  protected readonly families = computed(() => this.session.me()?.families ?? []);

  /** The join requests waiting in every family the parent runs. */
  protected readonly waiting = computed(() => waitingInAll(this.families()));

  protected readonly countText = countText;
  protected readonly waitingText = waitingText;

  private readonly inputMode = inject(InputMode);
  private readonly router = inject(Router);
  private readonly creation = inject(FamilyCreation);

  protected readonly dropDown = computed(() => !this.compact() && !this.inputMode.touch());

  /**
   * Makes the family current and opens the page the rules give for the page
   * the parent is on (rules.md, 导航); the counts and red dots are read again
   * for the new family. Choosing the current family changes nothing where
   * the page already shows it, or shows no family of its own; on the page
   * of another family, such as one the parent is not in, it opens the
   * current family's page as switching to it does.
   */
  protected choose(familyId: string): void {
    this.open.set(false);
    const next = this.families().find((family) => family.id === familyId);
    if (!next) {
      return;
    }
    const page = pageAfterSwitch(this.router.url, next);
    const shown = page === null || page === this.router.url;
    if (next.id === this.currentFamily.family()?.id && shown) {
      return;
    }
    this.currentFamily.select(next.id);
    if (page) {
      void this.router.navigateByUrl(page);
    } else {
      void this.session.refresh();
    }
  }

  /** Asks for the dialog that creates a family, over the page the parent is on. */
  protected create(): void {
    this.open.set(false);
    this.creation.request();
  }
}
