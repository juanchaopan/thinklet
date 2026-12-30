import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { PublicLayout } from '../../core/layout/public-layout';
import { Art } from '../../shared/ui/art';
import { PRESS } from '../../shared/ui/button';

/** Full-width 48 px primary pill button used on child login and QR login cards. */
export const CHILD_PRIMARY_BUTTON = `inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-6 text-base font-semibold text-white shadow-card hover:bg-primary-hover ${PRESS}`;

/**
 * The frame of the child's login pages: the public header at the top, and a
 * column in the middle of the screen holding the card and what goes under
 * it (440 px by default, or 460 px with `wide` for QR greeting forms). With
 * `rabbit`, the waving rabbit portrait sits in a white-matted editorial frame
 * above the card (the child login and invalid QR code pages), rising into
 * place and then bobbing gently.
 */
@Component({
  selector: 'app-child-column',
  imports: [Art, PublicLayout],
  template: `
    <app-public-layout>
      <div
        class="mx-auto flex w-full flex-1 flex-col items-center justify-center gap-6 px-5 py-8"
        [class]="wide() ? 'max-w-child-qr' : 'max-w-child-login'"
      >
        @if (rabbit()) {
          <div aria-hidden="true" class="animate-rabbit">
            <div
              class="size-28 animate-bob rounded-card border border-line bg-surface p-1.5 shadow-card motion-reduce:animate-none sm:size-32"
            >
              <img
                alt=""
                appArt="rabbit-wave"
                class="size-full rounded-rabbit-inner object-cover"
              />
            </div>
          </div>
        }
        <ng-content />
      </div>
    </app-public-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChildColumn {
  readonly rabbit = input(false);
  readonly wide = input(false);
}
