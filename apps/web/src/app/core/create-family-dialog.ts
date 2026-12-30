import { ChangeDetectionStrategy, Component, effect, inject, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { Button } from '../shared/ui/button';
import { Dialog } from '../shared/ui/dialog';
import { TextField } from '../shared/ui/edit-field';
import { TimeZoneField } from '../shared/ui/time-zone-picker';
import { Toaster } from '../shared/ui/toast';
import { CreateFamilyForm } from './create-family-form';
import { FamilyCreation } from './family-creation';

export {
  FAMILY_NAME_HINTS,
  TIME_ZONE_HINT,
  familyNameHint,
  suggestedFamilyName,
} from './create-family-form';

/**
 * The dialog that creates a family, over whatever page asked for it (the
 * start page, or 创建家庭 in the family menu). The name starts as
 * "<name>的家" and the time zone as the browser's own; both are checked
 * before anything is sent. The new family becomes the current one, and the
 * parent lands on its home page with 已创建「<name>」.
 */
@Component({
  selector: 'app-create-family-dialog',
  providers: [CreateFamilyForm],
  imports: [Button, Dialog, TextField, TimeZoneField],
  template: `
    <app-dialog
      [open]="creation.requested()"
      title="创建家庭"
      icon="seedling"
      [closable]="true"
      size="large"
      (dismissed)="cancel()"
    >
      <form class="mt-5 flex flex-col gap-5" (submit)="create($event)">
        <div>
          <span aria-hidden="true" class="block text-sm font-semibold text-ink">家庭名称</span>
          <app-text-field
            class="mt-2 block"
            label="家庭名称"
            placeholder="例如：林悦的家"
            [value]="form.name()"
            (valueChange)="form.editName($event)"
            [error]="form.nameError()"
            [attempt]="form.attempt()"
            [autofocus]="false"
            [focusInitial]="true"
          />
        </div>
        <app-time-zone-field
          [value]="form.timeZone()"
          (valueChange)="form.chooseTimeZone($event)"
          [error]="form.timeZoneError()"
        />
      </form>
      <button type="button" appButton="secondary" appDialogAction (click)="cancel()">取消</button>
      <button type="button" appButton appDialogAction [disabled]="form.saving()" (click)="create()">
        {{ form.saving() ? '创建中…' : '创建' }}
      </button>
    </app-dialog>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateFamilyDialog {
  protected readonly creation = inject(FamilyCreation);
  protected readonly form = inject(CreateFamilyForm);
  private readonly router = inject(Router);
  private readonly toaster = inject(Toaster);

  constructor() {
    effect(() => {
      if (this.creation.requested()) {
        untracked(() => this.form.reset());
      }
    });
  }

  protected cancel(): void {
    this.creation.done();
  }

  protected async create(event?: Event): Promise<void> {
    event?.preventDefault();
    const family = await this.form.submit();
    if (!family) {
      return;
    }
    this.creation.done();
    void this.router.navigateByUrl('/');
    this.toaster.show(`已创建「${family.name}」`, 'success', 'party');
  }
}
