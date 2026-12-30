import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import type { FamilyDetail } from '@thinklet/contracts';
import { CreateFamilyForm } from '../../core/create-family-form';
import { Button } from '../../shared/ui/button';
import { Card } from '../../shared/ui/card';
import { TextField } from '../../shared/ui/edit-field';
import { IconBadge } from '../../shared/ui/line-icon';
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
  imports: [Button, Card, IconBadge, TextField, TimeZoneField],
  template: `
    <section appCard="flush" class="p-6 sm:p-7">
      <div class="flex items-start gap-3.5">
        <app-icon-badge name="seedling" tone="tint" size="md" />
        <div class="min-w-0">
          <h2 class="text-lg font-semibold text-ink">先创建你的家庭</h2>
          <p class="mt-1 text-sm leading-relaxed text-ink-soft">
            书本解锁授权永久绑定到家庭，建好家庭后立即完成领取。
          </p>
        </div>
      </div>
      <form class="mt-6 flex flex-col gap-5" (submit)="submit($event)">
        <div>
          <span aria-hidden="true" class="block text-sm font-semibold text-ink">家庭名称</span>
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
        <button type="submit" appButton class="mt-1 min-h-12 w-full" [disabled]="form.saving()">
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
