import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { Avatar } from './avatar';
import { Button } from './button';
import { Dialog } from './dialog';
import { LineIcon } from './line-icon';
import type { Reader } from './reader-avatars';

/** A child of the family, as the dialog lists them. */
export interface FamilyChild {
  readonly id: string;
  readonly nickname: string;
}

/**
 * How the dialog chooses readers: `manage` is the library's 谁能读《<title>》
 * listing every child of the family; `add` is the book page's 让谁读《<title>》
 * listing only children who do not read the book yet.
 */
export type ReadersDialogMode = 'manage' | 'add';

/** Whether two lists hold the same ids in the same order. */
function sameList(first: readonly string[], second: readonly string[]): boolean {
  return first.length === second.length && first.every((id, index) => id === second[index]);
}

/** Whether two lists hold the same ids, in any order. */
function sameIds(first: ReadonlySet<string>, second: readonly string[]): boolean {
  return first.size === new Set(second).size && second.every((id) => first.has(id));
}

/**
 * 谁能读《<title>》 and 让谁读《<title>》 (rules.md, 谁能读): children of the
 * family in the order they were added, one row each with the avatar and the
 * nickname; the whole row ticks or unticks the child. A ticked row is tinted
 * with an accent border and ends in the accent circle-check icon.
 *
 * - In `manage` mode (the library), every child is listed, starting ticked for
 *   the current readers; 确定 appears once the choice differs from the readers
 *   and emits all chosen child ids. An inactive book (`retired`) fades and
 *   disables children who do not read it, with 下架的书不能再分派 below.
 * - In `add` mode (the book page's + and 选择谁能读), only children who do not
 *   read the book yet are listed, starting unticked; 确定 appears once at least
 *   one child is ticked and emits the existing readers together with the newly
 *   ticked children in family order.
 *
 * While the choice is saved (`busy`) 确定 says 处理中… and cannot be pressed again.
 */
@Component({
  selector: 'app-readers-dialog',
  imports: [Avatar, Button, Dialog, LineIcon],
  template: `
    <app-dialog
      [open]="open()"
      icon="child"
      [title]="heading()"
      size="medium"
      (dismissed)="dismissed.emit()"
    >
      @if (listedChildren().length > 0) {
        <p class="mt-1.5 text-sm text-ink-muted">{{ subtitle() }}</p>
        <ul class="mt-4 flex flex-col gap-2.5">
          @for (child of listedChildren(); track child.id) {
            <li>
              <button
                type="button"
                role="checkbox"
                class="flex min-h-14 w-full items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition-colors duration-100"
                [class]="rowClasses(child.id)"
                [attr.aria-checked]="chosen().has(child.id)"
                [disabled]="locked(child.id)"
                (click)="toggle(child.id)"
              >
                <app-avatar [name]="child.nickname" [personId]="child.id" size="large" />
                <span class="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{{
                  child.nickname
                }}</span>
                @if (chosen().has(child.id)) {
                  <app-line-icon name="check-circle" class="shrink-0 text-accent" />
                }
              </button>
            </li>
          }
        </ul>
        @if (retired() && mode() === 'manage') {
          <p class="mt-3 px-1 text-xs text-ink-muted">下架的书不能再分派</p>
        }
      } @else {
        <p class="mt-3 text-sm leading-relaxed text-ink-soft">
          家里还没有孩子。在「孩子」里添加孩子后，就能选谁能读。
        </p>
      }
      <button type="button" appButton="secondary" appDialogAction (click)="dismissed.emit()">
        取消
      </button>
      @if (changed()) {
        <button
          type="button"
          appButton
          appDialogAction
          [disabled]="busy()"
          (click)="confirmed.emit(choice())"
        >
          {{ busy() ? '处理中…' : '确定' }}
        </button>
      }
    </app-dialog>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReadersDialog {
  readonly open = input.required<boolean>();
  /** The book's title. */
  readonly title = input.required<string>();
  readonly children = input.required<readonly FamilyChild[]>();
  /** The children who read the book. */
  readonly readers = input.required<readonly Reader[]>();
  readonly mode = input<ReadersDialogMode>('manage');
  readonly retired = input(false);
  readonly busy = input(false);

  /** The full list of children chosen to read the book after applying this dialog. */
  readonly confirmed = output<string[]>();
  readonly dismissed = output();

  /**
   * The ids of the readers. A book read again with the same readers keeps
   * the same ids, so the choice under way is not reset.
   */
  private readonly readerIds = computed(() => this.readers().map(({ childId }) => childId), {
    equal: sameList,
  });

  protected readonly heading = computed(() =>
    this.mode() === 'add' ? `让谁读《${this.title()}》` : `谁能读《${this.title()}》`,
  );

  protected readonly subtitle = computed(() =>
    this.mode() === 'add' ? '选择要新分派这本书的孩子' : '选择可以在自己设备上阅读这本书的孩子',
  );

  /**
   * The rows shown in the dialog. Kept while the dialog leaves, so adding the
   * last child does not empty the list during the leave animation.
   */
  protected readonly listedChildren = linkedSignal<
    {
      readonly open: boolean;
      readonly mode: ReadersDialogMode;
      readonly children: readonly FamilyChild[];
      readonly readers: readonly string[];
    },
    readonly FamilyChild[]
  >({
    source: () => ({
      open: this.open(),
      mode: this.mode(),
      children: this.children(),
      readers: this.readerIds(),
    }),
    computation: ({ open, mode, children, readers }, previous) => {
      if (!open && previous) {
        return previous.value;
      }
      return mode === 'add' ? children.filter(({ id }) => !readers.includes(id)) : children;
    },
  });

  /** The children ticked so far, reset each time the dialog opens or the readers change. */
  protected readonly chosen = linkedSignal({
    source: () => ({ open: this.open(), mode: this.mode(), readers: this.readerIds() }),
    computation: ({ mode, readers }) => (mode === 'add' ? new Set<string>() : new Set(readers)),
  });

  protected readonly changed = computed(() =>
    this.mode() === 'add' ? this.chosen().size > 0 : !sameIds(this.chosen(), this.readerIds()),
  );

  /** The resulting full list of readers, in the order the family added them. */
  protected choice(): string[] {
    const selected =
      this.mode() === 'add' ? new Set([...this.readerIds(), ...this.chosen()]) : this.chosen();
    const known = this.children().map(({ id }) => id);
    return [
      ...known.filter((id) => selected.has(id)),
      ...[...selected].filter((id) => !known.includes(id)),
    ];
  }

  /** A child who does not read an inactive book cannot be given it. */
  protected locked(childId: string): boolean {
    return this.mode() === 'manage' && this.retired() && !this.readerIds().includes(childId);
  }

  protected rowClasses(childId: string): string {
    if (this.locked(childId)) {
      return 'cursor-not-allowed border-line bg-surface opacity-45';
    }
    return this.chosen().has(childId)
      ? 'border-accent bg-tint text-ink'
      : 'border-line bg-canvas/50 text-ink hover:bg-tint/50';
  }

  protected toggle(childId: string): void {
    this.chosen.update((chosen) => {
      const next = new Set(chosen);
      if (!next.delete(childId)) {
        next.add(childId);
      }
      return next;
    });
  }
}
