import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Dialog } from '../../shared/ui/dialog';
import { QrCode } from '../../shared/ui/qr-code';

/**
 * The invitation as a QR code (rules.md, 分享家庭码): 扫码加入「<family>」, the
 * QR code of the invitation link, which a phone's camera opens as the join
 * dialog with the code filled in, and the code itself under it for typing.
 * It only shows something, so it closes with its ×.
 */
@Component({
  selector: 'app-qr-dialog',
  imports: [Dialog, QrCode],
  template: `
    <app-dialog
      [open]="open()"
      icon="qr"
      [title]="'扫码加入「' + familyName() + '」'"
      [closable]="true"
      size="small"
      (dismissed)="dismissed.emit()"
    >
      <div class="mt-5 flex flex-col items-center gap-4 text-center">
        <div class="rounded-2xl border border-line bg-surface-bright p-5">
          <app-qr-code [text]="link()" label="邀请链接的二维码" [modulePixels]="5" />
        </div>
        <p class="text-sm text-ink-soft">
          也可以输入家庭码
          <span
            class="ml-1 inline-flex rounded-lg bg-surface-container px-2.5 py-1 font-mono text-base font-bold tracking-widest text-ink"
            >{{ code() }}</span
          >
        </p>
      </div>
    </app-dialog>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QrDialog {
  readonly open = input.required<boolean>();
  readonly familyName = input.required<string>();
  readonly code = input.required<string>();
  /** The invitation link the QR code holds. */
  readonly link = input.required<string>();

  readonly dismissed = output();
}
