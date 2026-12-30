import {
  ChangeDetectionStrategy,
  Component,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { childAccountSchema, type RememberedChild } from '@thinklet/contracts';
import { asApiError, tooManyTries } from '../../core/failures';
import { Avatar } from '../../shared/ui/avatar';
import { Button, PRESS } from '../../shared/ui/button';
import { Checkbox } from '../../shared/ui/checkbox';
import { CHILD_ACCOUNT_HINTS, childAccountText } from '../../shared/ui/child-account';
import { CodeBoxes, codeSlots, filledCode } from '../../shared/ui/code-boxes';
import { TextField } from '../../shared/ui/edit-field';
import { fieldHint } from '../../shared/ui/field-hint';
import { LineIcon } from '../../shared/ui/line-icon';
import { CHILD_PRIMARY_BUTTON } from './child-column';
import { ChildForm } from './child-form';
import { ChildSetPassword, type FirstPasswordLogin } from './child-set-password';
import { ForgotPasswordDialog } from './forgot-password-dialog';

/** The hint for a family code with an empty box. */
const CODE_REQUIRED = '请填家庭码';

/** What a login the api turns down says, without telling which of the three was wrong. */
const LOGIN_FAILED = '家庭码、账号或密码不对';

/**
 * The card of the child login that signs in with the family code, the
 * account and the password (rules.md, 孩子登录页). The family code goes into
 * six boxes by the rules of 输入家庭码, without looking the code up once
 * they are full; the account box takes small letters and digits only, as
 * every box for a child's account does. Remembering this device is not
 * ticked at first. 忘记密码, under the password box, explains in a dialog
 * how a parent's reset lets the child set a new password.
 *
 * The family code and the account are checked before anything is sent,
 * each mistake said under its field; the password may be left empty, since
 * a child without one yet logs in to set it. When the family code and the
 * account find such a child, whatever the password box holds, the card
 * turns into setting the first password, whose 返回 leads back to the form.
 * A login the api turns down does not say which of the three was wrong:
 * 家庭码、账号或密码不对 shows above 登录 and the password box is emptied. A
 * device that has tried too often (rules.md, 限流) is told so in the same
 * place, with the minutes to wait, and the password box is emptied too;
 * 登录 can still be pressed.
 *
 * Given the remembered child whose device has to type the password again
 * (`relogin`), the card says so with the child's avatar, the family code and
 * the account are filled in, and the password box takes the focus; otherwise
 * the first box of the family code does. With `canGoBack`, 返回 at the top
 * left leads back to the children this device remembers.
 */
@Component({
  selector: 'app-child-login-form',
  imports: [
    Avatar,
    Button,
    Checkbox,
    ChildSetPassword,
    CodeBoxes,
    ForgotPasswordDialog,
    LineIcon,
    TextField,
  ],
  host: { class: 'block w-full' },
  template: `
    @if (settingUp(); as login) {
      <app-child-set-password [login]="login" (back)="closeSetUp()" (refused)="refuseSetUp()" />
    } @else {
      <section
        class="relative w-full animate-rise rounded-card border border-line bg-surface p-6 shadow-card [animation-delay:150ms] sm:p-10"
      >
        @if (canGoBack()) {
          <span class="absolute top-4 left-4">
            <button type="button" appButton="text" (click)="back.emit()">
              <app-line-icon name="back" size="sm" />返回
            </button>
          </span>
        }
        <h1 class="text-center text-xl font-semibold tracking-heading text-ink">孩子登录</h1>
        @if (relogin(); as child) {
          <div
            role="status"
            class="mt-5 flex items-center gap-3 rounded-xl border border-line bg-tint px-4 py-3"
          >
            <app-avatar [name]="child.nickname" [personId]="child.childId" size="large" />
            <p class="text-sm font-medium text-ink">这台设备需要重新输入密码</p>
          </div>
        }
        <form novalidate (submit)="submit($event)">
          <div class="mt-6 flex flex-col gap-5">
            <div>
              <p aria-hidden="true" class="mb-2 text-sm font-medium text-ink-soft">家庭码</p>
              <app-code-boxes
                [characters]="code()"
                (charactersChange)="editCode($event)"
                [error]="codeError()"
                [attempt]="attempt()"
                [autofocus]="!relogin()"
              />
            </div>
            <div>
              <span aria-hidden="true" class="mb-2 block text-sm font-medium text-ink-soft"
                >账号</span
              >
              <app-text-field
                class="block"
                label="账号"
                placeholder="请输入孩子账号"
                [value]="account()"
                (valueChange)="editAccount($event)"
                [error]="accountError()"
                [filter]="accountFilter"
                [attempt]="attempt()"
                [autofocus]="false"
                [large]="true"
              />
            </div>
            <div>
              <span aria-hidden="true" class="mb-2 block text-sm font-medium text-ink-soft"
                >密码</span
              >
              <app-text-field
                class="block"
                label="密码"
                placeholder="请输入密码"
                [value]="password()"
                (valueChange)="editPassword($event)"
                [attempt]="attempt()"
                [autofocus]="relogin() !== null"
                [large]="true"
                [password]="true"
                autocomplete="current-password"
              />
              <div class="mt-1.5 flex justify-end">
                <button
                  type="button"
                  class="inline-flex min-h-11 items-center justify-center rounded-full px-3 text-sm font-medium text-accent hover:bg-surface-container md:text-xs md:text-ink-muted"
                  [class]="press"
                  (click)="forgotOpen.set(true)"
                >
                  忘记密码
                </button>
              </div>
            </div>
          </div>
          <app-checkbox class="mt-1" [(checked)]="remember">在这台设备上记住我</app-checkbox>
          @if (refusal(); as message) {
            <p role="alert" class="mt-2 animate-fade text-sm font-semibold text-rose-ink">
              {{ message }}
            </p>
          }
          <button type="submit" class="mt-5" [class]="primaryButton" [disabled]="sending()">
            {{ sending() ? '登录中…' : '登录' }}
          </button>
        </form>
      </section>
    }
    <app-forgot-password-dialog [open]="forgotOpen()" (closed)="forgotOpen.set(false)" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChildLoginForm extends ChildForm {
  readonly relogin = input<RememberedChild | null>(null);
  readonly canGoBack = input(false);

  readonly back = output();

  protected readonly accountFilter = childAccountText;
  protected readonly press = PRESS;
  protected readonly primaryButton = CHILD_PRIMARY_BUTTON;

  protected readonly code = linkedSignal<readonly string[]>(() =>
    codeSlots(this.relogin()?.familyCode),
  );
  protected readonly account = linkedSignal(() => this.relogin()?.account ?? '');
  protected readonly codeError = signal<string | null>(null);
  protected readonly accountError = signal<string | null>(null);
  /** Why the api turned the login down, said above 登录; null while it has not. */
  protected readonly refusal = signal<string | null>(null);
  /** The child setting the first password in place of the form, or null while the form shows. */
  protected readonly settingUp = signal<FirstPasswordLogin | null>(null);
  protected readonly forgotOpen = signal(false);

  protected editCode(code: readonly string[]): void {
    this.code.set(code);
    this.codeError.set(null);
  }

  protected editAccount(account: string): void {
    this.account.set(account);
    this.accountError.set(null);
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    if (this.sending()) {
      return;
    }
    this.refusal.set(null);
    const code = filledCode(this.code());
    const account = this.account().trim();
    const password = this.password();
    this.codeError.set(code ? null : CODE_REQUIRED);
    this.accountError.set(fieldHint(childAccountSchema, CHILD_ACCOUNT_HINTS, account));
    if (!code || this.accountError()) {
      this.shake();
      return;
    }
    const remember = this.remember();
    const request =
      password === '' ? { code, account, remember } : { code, account, password, remember };
    await this.send(async () => {
      const child = await this.entry.login(request);
      if (child !== null) {
        this.settingUp.set({ child, code, account, remember });
      }
    });
  }

  /** Back from setting the first password to the form as it was left. */
  protected closeSetUp(): void {
    this.settingUp.set(null);
  }

  /** Back to the form, as for a wrong login, when setting the first password was turned down. */
  protected refuseSetUp(): void {
    this.settingUp.set(null);
    this.refuse(LOGIN_FAILED);
  }

  protected explain(error: unknown): boolean {
    const refusal = asApiError(error).code === 'login_failed' ? LOGIN_FAILED : tooManyTries(error);
    if (refusal === null) {
      return false;
    }
    this.refuse(refusal);
    return true;
  }

  /** Says why above 登录 and empties the password box. */
  private refuse(refusal: string): void {
    this.refusal.set(refusal);
    this.password.set('');
  }
}
