import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  UNLOCK_CODE_LENGTH,
  formatUnlockCode,
  isValidUnlockCode,
  normalizeUnlockCode,
} from '@thinklet/contracts';
import { ApiError } from '../../core/api';
import { isSignedOut, showSomethingWentWrong, tooManyTries } from '../../core/failures';
import { Button } from '../../shared/ui/button';
import { Card } from '../../shared/ui/card';
import { TextField } from '../../shared/ui/edit-field';
import { LineIcon } from '../../shared/ui/line-icon';
import { Toaster } from '../../shared/ui/toast';
import { UnlockApi, filterUnlockCodeInput } from './unlock-api';

const CODE_MISSING = '请填解锁码';
const CODE_INCOMPLETE = '请输入 16 位解锁码';
const CODE_INVALID = '这个解锁码不存在或已失效';

/**
 * Manual unlock code entry page at `/unlock` (`.docs/design/screens/unlock-enter`
 * and `unlock-enter-error`). Accepts a pasted direct-unlock URL or a 16-character
 * code with or without hyphens/spaces, formats it into `XXXX-XXXX-XXXX-XXXX`,
 * validates via `POST /api/unlock-keys/lookup`, and navigates to `/unlock/:code`.
 */
@Component({
  selector: 'app-unlock-enter-page',
  imports: [Button, Card, LineIcon, RouterLink, TextField],
  template: `
    <div class="mx-auto flex w-full max-w-3xl stagger flex-col gap-6">
      <div>
        <a
          routerLink="/"
          class="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-soft transition-colors hover:text-ink"
        >
          <app-line-icon name="back" size="sm" />返回
        </a>
        <h1 class="mt-1 text-3xl font-bold tracking-heading text-ink">输入解锁码</h1>
        <p class="mt-1.5 text-sm leading-relaxed text-ink-soft sm:text-base">
          输入 16 位一次性解锁码，为家庭永久解锁整本书的全部单元。
        </p>
      </div>

      <section appCard="flush" class="p-6 sm:p-7">
        <form (submit)="submit($event)">
          <span aria-hidden="true" class="block text-sm font-semibold text-ink">解锁码</span>
          <div class="mt-2.5 flex flex-col gap-3 sm:flex-row sm:items-start">
            <app-text-field
              class="block min-w-0 flex-1"
              label="解锁码"
              placeholder="XXXX-XXXX-XXXX-XXXX"
              hint="不区分大小写，输入时自动按 4 位分隔"
              [mono]="true"
              [value]="code()"
              (valueChange)="edited($event)"
              [filter]="filterCode"
              [error]="error()"
              [attempt]="attempt()"
            />
            <button
              type="submit"
              appButton
              class="min-h-12 w-full shrink-0 sm:w-auto"
              [disabled]="checking()"
            >
              {{ checking() ? '查询中…' : '查询解锁码' }}
            </button>
          </div>
        </form>
      </section>

      <section class="rounded-card border border-line bg-tint/75 p-5 sm:p-6">
        <ul class="flex flex-col gap-3.5 text-sm text-ink-soft">
          <li class="flex items-center gap-3">
            <app-line-icon name="check-circle" size="md" class="text-accent" />
            <span>永久解锁目标家庭全部单元</span>
          </li>
          <li class="flex items-center gap-3">
            <app-line-icon name="users" size="md" class="text-accent" />
            <span>不限家庭家长与孩子人数</span>
          </li>
          <li class="flex items-center gap-3">
            <app-line-icon name="lock" size="md" class="text-accent" />
            <span>确认绑定后不可收回或转移</span>
          </li>
        </ul>
      </section>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnlockEnterPage {
  private readonly unlockApi = inject(UnlockApi);
  private readonly router = inject(Router);
  private readonly toaster = inject(Toaster);

  protected readonly filterCode = filterUnlockCodeInput;
  protected readonly code = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly attempt = signal(0);
  protected readonly checking = signal(false);

  protected edited(value: string): void {
    this.code.set(value);
    this.error.set(null);
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    if (this.checking()) {
      return;
    }
    const normalized = normalizeUnlockCode(this.code());
    const validation = this.validate(normalized);
    if (validation) {
      this.failInline(validation);
      return;
    }
    this.checking.set(true);
    try {
      const preview = await this.unlockApi.lookupKey(normalized);
      const formatted = formatUnlockCode(normalized);
      await this.router.navigate(['/unlock', formatted], {
        state: { preview, code: normalized },
      });
    } catch (error) {
      this.handleFailure(error);
    } finally {
      this.checking.set(false);
    }
  }

  private validate(normalized: string): string | null {
    if (normalized.length === 0) {
      return CODE_MISSING;
    }
    if (normalized.length < UNLOCK_CODE_LENGTH || !isValidUnlockCode(normalized)) {
      return CODE_INCOMPLETE;
    }
    return null;
  }

  private failInline(message: string): void {
    this.error.set(message);
    this.attempt.update((count) => count + 1);
  }

  private handleFailure(error: unknown): void {
    if (isSignedOut(error)) {
      return;
    }
    const rateLimited = tooManyTries(error);
    if (rateLimited) {
      this.failInline(rateLimited);
      return;
    }
    if (error instanceof ApiError) {
      if (error.code === 'key_not_found' || error.code === 'key_voided') {
        this.failInline(CODE_INVALID);
        return;
      }
      if (error.code === 'invalid_request') {
        this.failInline(CODE_INCOMPLETE);
        return;
      }
    }
    showSomethingWentWrong(this.toaster);
  }
}
