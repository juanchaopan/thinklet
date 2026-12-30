import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';

let nextCheckboxId = 0;

/**
 * A checkbox with its text, the content; the whole line is the 44 px target.
 * A ticked box uses the brand accent like every selection mark. With an
 * `error` the empty box turns red and the message shows under the text,
 * fading in over 200 ms; screen readers hear it with the box. Setting `boxed`
 * wraps the label in an inset surface container for standalone consent boxes.
 *
 *   <app-checkbox [(checked)]="agreed" [error]="error()">我同意…</app-checkbox>
 */
@Component({
  selector: 'app-checkbox',
  host: { class: 'block' },
  template: `
    <label class="flex min-h-11 cursor-pointer items-start gap-3" [class]="labelClasses()">
      <input
        #box
        type="checkbox"
        class="peer sr-only"
        [checked]="checked()"
        [attr.aria-invalid]="error() ? 'true' : null"
        [attr.aria-describedby]="error() ? errorId : null"
        (change)="checked.set(box.checked)"
      />
      <span
        aria-hidden="true"
        class="flex size-5 shrink-0 items-center justify-center border transition-colors duration-100 peer-focus-visible:ring-2 peer-focus-visible:ring-accent/40"
        [class]="boxClasses()"
      >
        @if (checked()) {
          <svg class="size-3.5" viewBox="0 0 20 20">
            <path
              d="m4.5 10.5 3.6 3.4L15.5 6.5"
              stroke="currentColor"
              stroke-width="2.75"
              fill="none"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        }
      </span>
      <span [class]="textClasses()"><ng-content /></span>
    </label>
    @if (error(); as message) {
      <p
        [id]="errorId"
        class="animate-fade text-xs font-semibold text-rose-ink"
        [class]="boxed() ? 'mt-1.5' : 'pl-8'"
        [textContent]="message"
      ></p>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Checkbox {
  readonly checked = model(false);
  readonly error = input<string | null>(null);
  readonly boxed = input(false);

  protected readonly errorId = `app-checkbox-error-${String(nextCheckboxId++)}`;

  protected readonly labelClasses = computed(() => {
    if (!this.boxed()) {
      return 'py-3';
    }
    const tone = this.error() ? 'border-rose-ink/40 bg-rose/15' : 'border-line bg-surface-bright';
    return `rounded-2xl border p-3.5 ${tone}`;
  });

  /** Ticked, empty with an error, or empty. */
  protected readonly boxClasses = computed(() => {
    const shape = this.boxed() ? 'mt-0.5 rounded-md' : 'rounded';
    if (this.checked()) {
      return `${shape} border-accent bg-accent text-white`;
    }
    if (this.error()) {
      const fill = this.boxed() ? 'bg-surface' : 'bg-rose/40';
      return `${shape} border-rose-ink ${fill}`;
    }
    return `${shape} border-line-strong bg-surface`;
  });

  protected readonly textClasses = computed(() =>
    this.boxed()
      ? 'text-xs leading-relaxed text-ink sm:text-sm'
      : 'text-sm leading-5 text-ink-soft',
  );
}
