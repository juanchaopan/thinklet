import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * One fact of the family on its info card (name, time zone or family code):
 * the muted label stacked above the row's content.
 */
@Component({
  selector: 'app-info-row',
  host: { class: 'block px-5 py-4 sm:px-6 sm:py-5' },
  template: `
    <p class="text-xs font-medium text-ink-muted">{{ label() }}</p>
    <div class="mt-1"><ng-content /></div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InfoRow {
  readonly label = input.required<string>();
}
