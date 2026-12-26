import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import type { FamilyDetail } from '@thinklet/contracts';
import { CreateFamilyForm } from '../../core/create-family-form';
import { Art } from '../../shared/ui/art';
import { Button } from '../../shared/ui/button';
import { Card } from '../../shared/ui/card';
import { TextField } from '../../shared/ui/edit-field';
import { TimeZoneField } from '../../shared/ui/time-zone-picker';

/**
 * Inline family creation card shown on `/unlock/:code` or `/unlock/message/:id`
 * when a signed-in parent has no family yet (`unlock-no-family`). Creating a
 * family updates `Session` and `CurrentFamily` and emits `created` so the
 * parent moves straight into unlock confirmation without leaving the page.
 */
@Component({
  selector: 'app-unlock-create-family-card',
  providers: [CreateFamilyForm],
  imports: [Art, Button, Card, TextField, TimeZoneField],
  template: `
    <section appCard>
      <div class="flex items-center gap-3.5">
        <img alt="" appArt="seedling" class="size-10 shrink-0" />
        <div class="min-w-0">
          <h2 class="text-xl font-black">先创建你的家庭</h2>
          <p class="mt-0.5 text-sm leading-relaxed text-ink-soft">
            书本解锁授权永久绑定到家庭，建好家庭后立即完成领取。
          </p>
        </div>
      </div>
      <form class="mt-5 flex flex-col gap-4" (submit)="submit($event)">
        <div>
          <span aria-hidden="true" class="block text-sm font-bold">家庭名称</span>
          <app-text-field
            class="mt-2 block"
            label="家庭名称"
            [value]="form.name()"
            (valueChange)="form.editName($event)"
            [error]="form.nameError()"
            [attempt]="form.attempt()"
          />
        </div>
        <app-time-zone-field
          [value]="form.timeZone()"
          (valueChange)="form.chooseTimeZone($event)"
          [error]="form.timeZoneError()"
        />
        <button type="submit" appButton class="mt-2 w-full" [disabled]="form.saving()">
          {{ form.saving() ? '创建中…' : '创建家庭并继续领取' }}
        </button>
      </form>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnlockCreateFamilyCard {
  readonly created = output<FamilyDetail>();

  protected readonly form = inject(CreateFamilyForm);

  constructor() {
    this.form.reset();
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    const family = await this.form.submit();
    if (family) {
      this.created.emit(family);
    }
  }
}
