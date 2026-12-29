import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { PublicLayout } from '../../core/layout/public-layout';
import { Art } from '../../shared/ui/art';

/**
 * The frame of the child's login pages: the public header at the top, and a
 * column in the middle of the screen holding the card and what goes under
 * it. With `rabbit`, the waving rabbit portrait sits in a rounded editorial
 * frame above the card (the child login and invalid QR code pages), rising
 * into place and then bobbing gently.
 */
@Component({
  selector: 'app-child-column',
  imports: [Art, PublicLayout],
  template: `
    <app-public-layout>
      <div
        class="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 px-5 py-8"
      >
        @if (rabbit()) {
          <div aria-hidden="true" class="animate-rabbit">
            <div
              class="size-28 animate-bob overflow-hidden rounded-2xl border border-line bg-surface-bright shadow-card motion-reduce:animate-none sm:size-36"
            >
              <img alt="" appArt="rabbit-wave" class="size-full object-cover" />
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
}
