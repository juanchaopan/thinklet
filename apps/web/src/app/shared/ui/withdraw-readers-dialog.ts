import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ConfirmDialog } from './confirm-dialog';

/**
 * The question asked before taking a book back from one or more children who
 * already have learning records in it (rules.md, 不让读): 不让<昵称>读《<书名>》？
 * (nicknames joined by 、 when several), that their learning records in this
 * book will be deleted and cannot be recovered, 取消 and the red 不让读.
 * Used both from the book page's 不让<昵称>读这本书 and from the library's 谁能读.
 */
@Component({
  selector: 'app-withdraw-readers-dialog',
  imports: [ConfirmDialog],
  template: `
    <app-confirm-dialog
      [open]="open()"
      icon="door"
      [title]="heading()"
      [text]="body()"
      action="不让读"
      [danger]="true"
      size="large"
      [busy]="busy()"
      (confirmed)="confirmed.emit()"
      (dismissed)="dismissed.emit()"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WithdrawReadersDialog {
  readonly open = input.required<boolean>();
  /** The book's title. */
  readonly title = input.required<string>();
  /** The nicknames of the children whose learning records in this book will be deleted. */
  readonly nicknames = input.required<readonly string[]>();
  readonly busy = input(false);

  readonly confirmed = output();
  readonly dismissed = output();

  private readonly names = computed(() => this.nicknames().join('、'));
  protected readonly heading = computed(() => `不让${this.names()}读《${this.title()}》？`);
  protected readonly body = computed(
    () => `${this.names()}在这本书上的学习记录会一起删掉，不能恢复。`,
  );
}
