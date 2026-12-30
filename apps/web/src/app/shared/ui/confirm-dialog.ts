import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Button } from './button';
import { Dialog, type DialogSize } from './dialog';
import type { DialogIcon, IconBadgeTone } from './line-icon';

/**
 * The dialog that asks before an action that cannot simply be taken back:
 * the icon and the question as its title, a line saying what will happen,
 * 取消 and the action. An action that loses something (`danger`) is red.
 * A question that names something long, such as a book's title, takes a
 * wider dialog (`size`) to keep it on as few lines as possible. While the
 * action runs (`busy`) its button says 处理中… and cannot be pressed again.
 * 取消, Escape and the backdrop emit `dismissed`.
 */
@Component({
  selector: 'app-confirm-dialog',
  imports: [Button, Dialog],
  template: `
    <app-dialog
      [open]="open()"
      [title]="title()"
      [icon]="icon()"
      [iconTone]="iconTone()"
      [size]="size()"
      (dismissed)="dismissed.emit()"
    >
      <p class="mt-3 text-base text-ink-soft">{{ text() }}</p>
      <button type="button" appButton="secondary" appDialogAction (click)="dismissed.emit()">
        取消
      </button>
      <button
        type="button"
        [appButton]="danger() ? 'danger' : 'primary'"
        appDialogAction
        [disabled]="busy()"
        (click)="confirmed.emit()"
      >
        {{ busy() ? '处理中…' : action() }}
      </button>
    </app-dialog>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmDialog {
  readonly open = input.required<boolean>();
  readonly icon = input.required<DialogIcon>();
  readonly iconTone = input<IconBadgeTone>();
  readonly title = input.required<string>();
  readonly text = input.required<string>();
  readonly action = input.required<string>();
  readonly danger = input(false);
  readonly size = input<DialogSize>('small');
  readonly busy = input(false);

  readonly confirmed = output();
  readonly dismissed = output();
}
