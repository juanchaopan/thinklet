import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { IconArt } from './art';
import { Button } from './button';
import { Card } from './card';
import { IconBadge } from './line-icon';

export type PageProblemKind = 'not-found' | 'book-not-found' | 'server';

interface ProblemText {
  readonly icon: IconArt;
  readonly title: string;
  /** The line under the title; empty for none. */
  readonly text: string;
  readonly action: string;
}

const PROBLEMS: Record<PageProblemKind, ProblemText> = {
  'not-found': {
    icon: 'search',
    title: '找不到这个家庭',
    text: '它不存在，或者你已经不是成员。',
    action: '回到我的家庭',
  },
  'book-not-found': {
    icon: 'search',
    title: '找不到这本书',
    text: '',
    action: '回到书库',
  },
  server: {
    icon: 'wrench',
    title: '页面没能打开',
    text: '出了点问题，请稍后再试。',
    action: '重试',
  },
};

/**
 * The error number shown for a request: the first 8 characters of its id,
 * written in two groups of four ("a1f3-92c0"). The logs find the request by
 * the same 8 characters.
 */
export function errorNumber(requestId: string): string {
  const leading = requestId.replaceAll('-', '').slice(0, 8);
  return leading.length > 4 ? `${leading.slice(0, 4)}-${leading.slice(4)}` : leading;
}

/**
 * A page whose content could not be shown, vertically centred in place of
 * that content over a subtle warm-white radial glow: the family is not there
 * (or the parent is no longer a member), the book is not there (or the family
 * cannot see it), or the server failed while the page was opening. The server
 * problem shows the error number of the request; without an answer from the
 * server there is no request id and no error number. The button emits
 * `action`: back to the parent's own family, back to the library, or try
 * again.
 */
@Component({
  selector: 'app-page-problem',
  imports: [Button, Card, IconBadge],
  host: { class: 'relative flex flex-1 animate-rise items-center justify-center py-10' },
  template: `
    <div
      aria-hidden="true"
      class="pointer-events-none absolute inset-0"
      style="background: radial-gradient(circle at 50% 42%, rgb(255 255 255 / 0.6), transparent 62%)"
    ></div>
    <section appCard class="relative z-10 w-full max-w-[448px] p-8 sm:p-10">
      <div class="flex flex-col items-center text-center">
        <app-icon-badge [art]="problem().icon" size="lg" />
        <h1 class="mt-5 text-2xl leading-snug font-semibold tracking-[-0.02em] text-ink">
          {{ problem().title }}
        </h1>
        @if (problem().text) {
          <p class="mt-2.5 text-base leading-relaxed text-ink-soft">{{ problem().text }}</p>
        }
        @if (kind() === 'server' && number()) {
          <p
            class="mt-4 rounded-full border border-line bg-canvas px-3.5 py-1.5 font-mono text-xs text-ink-muted"
          >
            错误编号 {{ number() }}
          </p>
        }
        <div class="mt-7 w-full">
          <button type="button" appButton class="w-full" (click)="action.emit()">
            {{ problem().action }}
          </button>
        </div>
      </div>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageProblem {
  readonly kind = input.required<PageProblemKind>();
  /** The id of the request that failed, as the error response gave it. */
  readonly requestId = input<string>();

  readonly action = output();

  protected readonly problem = computed(() => PROBLEMS[this.kind()]);
  protected readonly number = computed(() => {
    const requestId = this.requestId();
    return requestId ? errorNumber(requestId) : '';
  });
}
