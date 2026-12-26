import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  UNLOCK_CODE_LENGTH,
  formatUnlockCode,
  isValidUnlockCode,
  normalizeUnlockCode,
} from '@thinklet/contracts';
import { ApiError } from '../../core/api';
import { isSignedOut, showSomethingWentWrong, tooManyTries } from '../../core/failures';
import { Art } from '../../shared/ui/art';
import { Button } from '../../shared/ui/button';
import { Card } from '../../shared/ui/card';
import { TextField } from '../../shared/ui/edit-field';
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
  imports: [Art, Button, Card, TextField],
  template: `
    <div class="mx-auto flex w-full max-w-xl stagger flex-col gap-6">
      <header class="flex flex-col gap-1.5">
        <h1 class="text-3xl font-black">输入解锁码</h1>
        <p class="text-base leading-relaxed text-ink-soft">
          输入 16 位一次性书本解锁码，核对书本和目标家庭后再确认永久解锁。
        </p>
      </header>
      <section appCard>
        <div class="flex items-center gap-3.5">
          <img alt="" appArt="key" class="size-10 shrink-0" />
          <div class="min-w-0">
            <h2 class="text-lg font-black">书本解锁码</h2>
            <p class="mt-0.5 text-sm text-ink-soft">不区分大小写，可自动识别带横杠或空格的格式</p>
          </div>
        </div>
        <form class="mt-5 flex flex-col gap-5" (submit)="submit($event)">
          <div>
            <span aria-hidden="true" class="block text-sm font-bold">16 位解锁码</span>
            <app-text-field
              class="mt-2 block"
              label="16 位解锁码"
              hint="例如：7KQ4-M2NP-9X8R-V5TZ"
              [mono]="true"
              [value]="code()"
              (valueChange)="edited($event)"
              [filter]="filterCode"
              [error]="error()"
              [attempt]="attempt()"
            />
          </div>
          <button type="submit" appButton class="w-full" [disabled]="checking()">
            {{ checking() ? '查询中…' : '查询解锁码' }}
          </button>
        </form>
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
