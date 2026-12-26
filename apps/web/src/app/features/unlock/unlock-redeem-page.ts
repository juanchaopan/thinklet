import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChildren,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  formatUnlockCode,
  isValidUnlockCode,
  normalizeUnlockCode,
  type UnlockFamilyOption,
  type UnlockKeyPreviewResponse,
  type UnlockRedeemResponse,
} from '@thinklet/contracts';
import { ApiError } from '../../core/api';
import { CurrentFamily } from '../../core/current-family';
import { asApiError, isSignedOut, showSomethingWentWrong, tooManyTries } from '../../core/failures';
import { FreshReads } from '../../core/fresh-reads';
import { PublicLayout } from '../../core/layout/public-layout';
import { loginUrl } from '../../core/login';
import { Session } from '../../core/session';
import { Art } from '../../shared/ui/art';
import { Button, PRESS } from '../../shared/ui/button';
import { Card, Chip } from '../../shared/ui/card';
import { Checkbox } from '../../shared/ui/checkbox';
import { LineIcon } from '../../shared/ui/line-icon';
import { PageProblem } from '../../shared/ui/page-problem';
import { Toaster } from '../../shared/ui/toast';
import { UnlockApi } from './unlock-api';
import { UnlockBookSummary } from './unlock-book-summary';
import { UnlockCreateFamilyCard } from './unlock-create-family-card';
import { UnlockVisitorView } from './unlock-visitor-view';

interface UnavailableInfo {
  readonly title: string;
  readonly detail: string;
}

interface UnlockNavigationState {
  readonly preview?: UnlockKeyPreviewResponse;
  readonly code?: string;
}

const RADIO_KEY_STEP: Readonly<Record<string, number | undefined>> = {
  ArrowDown: 1,
  ArrowRight: 1,
  ArrowUp: -1,
  ArrowLeft: -1,
};

const USED_INFO: UnavailableInfo = {
  title: '这个解锁码已被使用',
  detail:
    '每把一次性解锁钥匙仅可绑定一个家庭，不能重复领取。如你未曾领取，请联系卖家核实发货记录。',
};

const INVALID_KEY_CODES = new Set(['key_voided', 'key_not_found', 'not_found']);

const INVALID_INFO: UnavailableInfo = {
  title: '这个解锁码不存在或已失效',
  detail: '请核对解锁码是否输入正确，或联系卖家核实发货记录。',
};

/**
 * Unlock redemption page for direct code links (`/unlock/:code`, both visitor
 * and signed-in) and inbox-delivered keys (`/unlock/message/:messageId`).
 *
 * Handles every state of the unlock flow:
 * - Visitor landing (`unlock-visitor`) with `<app-public-layout>` and login CTA
 * - Used / voided / invalid key (`unlock-used`)
 * - Signed-in parent with 0 families (`unlock-no-family`) with inline creation
 * - Signed-in parent confirmation (`unlock-confirm-unselected`, `unlock-confirm-multi`)
 * - Unlock success (`unlock-success`) switching active family and refreshing session
 */
@Component({
  selector: 'app-unlock-redeem-page',
  imports: [
    Art,
    Button,
    Card,
    Checkbox,
    Chip,
    LineIcon,
    PageProblem,
    PublicLayout,
    RouterLink,
    UnlockBookSummary,
    UnlockCreateFamilyCard,
    UnlockVisitorView,
  ],
  template: `
    @if (isVisitor()) {
      <app-public-layout>
        @if (serverFailure(); as failure) {
          <app-page-problem
            class="my-auto px-4"
            kind="server"
            [requestId]="failure.requestId"
            (action)="load()"
          />
        } @else if (unavailable(); as info) {
          <div class="mx-auto my-auto w-full max-w-lg stagger px-4 py-8">
            <section appCard class="p-6 text-center sm:p-8">
              <img alt="" appArt="search" class="mx-auto size-16" />
              <h1 class="mt-4 text-2xl font-black">{{ info.title }}</h1>
              <p class="mt-2 text-base leading-relaxed text-ink-soft">{{ info.detail }}</p>
              <div class="mt-6">
                <a appButton="secondary" routerLink="/" class="w-full">回到首页</a>
              </div>
            </section>
          </div>
        } @else if (preview(); as preview) {
          <app-unlock-visitor-view [preview]="preview" [loginHref]="loginHref()" />
        }
      </app-public-layout>
    } @else if (serverFailure(); as failure) {
      <app-page-problem kind="server" [requestId]="failure.requestId" (action)="load()" />
    } @else if (redeemed(); as result) {
      <div class="mx-auto w-full max-w-lg stagger">
        <section appCard class="p-6 text-center sm:p-8">
          <img alt="" appArt="party" class="mx-auto size-16" />
          <h1 class="mt-4 text-2xl leading-snug font-black">
            已永久解锁 <span class="inline-block">《{{ result.bookTitle }}》</span>
          </h1>
          <p class="mt-2 text-base leading-relaxed text-ink-soft">{{ successDetail(result) }}</p>
          <div class="mt-6 flex flex-col gap-3">
            <button type="button" appButton class="w-full" (click)="openBook(result)">
              打开《{{ result.bookTitle }}》
            </button>
            <a appButton="secondary" routerLink="/" class="w-full">回到书库</a>
          </div>
        </section>
      </div>
    } @else if (unavailable(); as info) {
      <div class="mx-auto w-full max-w-lg stagger">
        <section appCard class="p-6 text-center sm:p-8">
          <img alt="" appArt="search" class="mx-auto size-16" />
          <h1 class="mt-4 text-2xl font-black">{{ info.title }}</h1>
          <p class="mt-2 text-base leading-relaxed text-ink-soft">{{ info.detail }}</p>
          <div class="mt-6 flex flex-col gap-3">
            <a appButton routerLink="/unlock" class="w-full">输入其他解锁码</a>
            <a appButton="secondary" routerLink="/" class="w-full">回到书库</a>
          </div>
        </section>
      </div>
    } @else if (preview(); as preview) {
      <div class="mx-auto flex w-full max-w-2xl stagger flex-col gap-5">
        <app-unlock-book-summary [preview]="preview" />
        @if (families().length === 0) {
          <app-unlock-create-family-card (created)="onFamilyCreated()" />
        } @else {
          <section appCard>
            <h2 class="text-xl font-black">
              {{ families().length > 1 ? '选择要永久解锁的家庭' : '核对要永久解锁的家庭' }}
            </h2>
            <p class="mt-1 text-sm leading-relaxed text-ink-soft">
              @if (families().length > 1) {
                你有多个家庭，请核对家庭名称、管理员与孩子列表后手动选择。钥匙一经确认即永久绑定该家庭，无法收回或转移。
              } @else {
                请核对家庭名称、管理员与孩子列表。钥匙一经确认即永久绑定该家庭，无法收回或转移。
              }
            </p>
            <div
              role="radiogroup"
              aria-label="选择要永久解锁的家庭"
              class="mt-5 flex flex-col gap-3"
            >
              @for (family of families(); track family.id; let index = $index) {
                <button
                  #familyRadio
                  type="button"
                  role="radio"
                  [disabled]="family.alreadyUnlocked"
                  [attr.aria-checked]="selectedFamilyId() === family.id"
                  [tabIndex]="radioTabIndex(family, index)"
                  [class]="familyCardClasses(family)"
                  (click)="selectFamily(family)"
                  (keydown)="onFamilyKeydown($event, index)"
                >
                  <span
                    aria-hidden="true"
                    class="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-100"
                    [class]="radioCircleClasses(family)"
                  >
                    @if (selectedFamilyId() === family.id) {
                      <app-line-icon name="tick" />
                    }
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="flex flex-wrap items-center gap-2">
                      <span class="text-base font-bold text-ink">{{ family.name }}</span>
                      <span appChip="gray">管理员：{{ family.adminName }}</span>
                      @if (family.alreadyUnlocked) {
                        <span appChip="mint">已永久解锁</span>
                      }
                    </span>
                    <span class="mt-1 block text-sm text-ink-soft">{{
                      childrenSummary(family)
                    }}</span>
                  </span>
                </button>
              }
            </div>
            <div class="mt-5 border-t border-line pt-4">
              <app-checkbox [(checked)]="confirmed">{{ confirmationSentence() }}</app-checkbox>
            </div>
            @if (submitError(); as message) {
              <p
                role="alert"
                class="mt-3 animate-fade rounded-2xl bg-rose px-4 py-3 text-sm font-bold text-rose-ink"
              >
                {{ message }}
              </p>
            }
            <div class="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <a appButton="secondary" [routerLink]="cancelLink()" class="w-full sm:w-auto">取消</a>
              <button
                type="button"
                appButton
                class="w-full sm:w-auto"
                [disabled]="!canSubmit()"
                (click)="redeem()"
              >
                {{ submitting() ? '解锁中…' : '确认永久解锁' }}
              </button>
            </div>
          </section>
        }
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnlockRedeemPage {
  /** Unlock code from `/unlock/:code`. */
  readonly code = input<string>();
  /** Inbox message id from `/unlock/message/:messageId`. */
  readonly messageId = input<string>();

  private readonly session = inject(Session);
  private readonly currentFamily = inject(CurrentFamily);
  private readonly unlockApi = inject(UnlockApi);
  private readonly router = inject(Router);
  private readonly toaster = inject(Toaster);
  private readonly familyRadios = viewChildren<ElementRef<HTMLButtonElement>>('familyRadio');

  protected readonly preview = signal<UnlockKeyPreviewResponse | null>(null);
  protected readonly unavailable = signal<UnavailableInfo | null>(null);
  protected readonly serverFailure = signal<ApiError | null>(null);
  protected readonly selectedFamilyId = signal<string | null>(null);
  protected readonly confirmed = signal(false);
  protected readonly submitting = signal(false);
  protected readonly submitError = signal<string | null>(null);
  protected readonly redeemed = signal<UnlockRedeemResponse | null>(null);

  protected readonly isVisitor = computed(() => this.session.status() === 'visitor');

  protected readonly families = computed<readonly UnlockFamilyOption[]>(
    () => this.preview()?.families ?? [],
  );

  protected readonly selectedFamily = computed<UnlockFamilyOption | null>(() => {
    const id = this.selectedFamilyId();
    return id ? (this.families().find((family) => family.id === id) ?? null) : null;
  });

  protected readonly canSubmit = computed(() => {
    const family = this.selectedFamily();
    return family !== null && !family.alreadyUnlocked && this.confirmed() && !this.submitting();
  });

  protected readonly cancelLink = computed(() => (this.messageId() ? '/messages' : '/unlock'));

  protected readonly loginHref = computed(() => {
    const raw = this.code();
    if (!raw) {
      return loginUrl('/unlock');
    }
    const formatted = isValidUnlockCode(raw) ? formatUnlockCode(raw) : raw;
    return loginUrl(`/unlock/${formatted}`);
  });

  protected readonly confirmationSentence = computed(() => {
    const family = this.selectedFamily();
    const target = family
      ? `目标家庭为「${family.name}」（管理员：${family.adminName}）`
      : '目标家庭';
    return `我已核对${target}，确认永久绑定且不可收回或转移（仅供你自己的家庭使用，不可用于商业用途）`;
  });

  private readonly reads = new FreshReads();

  constructor() {
    effect(() => {
      const code = this.code();
      const messageId = this.messageId();
      untracked(() => {
        void this.startLoad(code, messageId);
      });
    });
  }

  protected load(): void {
    void this.startLoad(this.code(), this.messageId(), true);
  }

  protected onFamilyCreated(): void {
    void this.startLoad(this.code(), this.messageId(), true);
  }

  protected selectFamily(family: UnlockFamilyOption): void {
    if (family.alreadyUnlocked) {
      return;
    }
    if (this.selectedFamilyId() !== family.id) {
      this.selectedFamilyId.set(family.id);
      this.confirmed.set(false);
    }
    this.submitError.set(null);
  }

  protected onFamilyKeydown(event: KeyboardEvent, index: number): void {
    const step = RADIO_KEY_STEP[event.key];
    if (step === undefined) {
      return;
    }
    const enabled = this.families()
      .map((family, i) => ({ family, index: i }))
      .filter(({ family }) => !family.alreadyUnlocked);
    if (enabled.length === 0) {
      return;
    }
    event.preventDefault();
    const currentPos = enabled.findIndex((entry) => entry.index === index);
    const nextPos = currentPos === -1 ? 0 : (currentPos + step + enabled.length) % enabled.length;
    const target = enabled[nextPos];
    this.selectFamily(target.family);
    this.familyRadios().at(target.index)?.nativeElement.focus();
  }

  protected radioTabIndex(family: UnlockFamilyOption, index: number): number {
    if (family.alreadyUnlocked) {
      return -1;
    }
    const selectedId = this.selectedFamilyId();
    if (selectedId !== null) {
      return selectedId === family.id ? 0 : -1;
    }
    const firstEnabled = this.families().findIndex((candidate) => !candidate.alreadyUnlocked);
    return index === firstEnabled ? 0 : -1;
  }

  protected familyCardClasses(family: UnlockFamilyOption): string {
    const base = `flex min-h-16 w-full items-start gap-3.5 rounded-2xl border-2 p-4 text-left ${PRESS}`;
    if (family.alreadyUnlocked) {
      return `${base} cursor-default border-line bg-canvas/60 opacity-65`;
    }
    const tone =
      this.selectedFamilyId() === family.id
        ? 'border-violet bg-tint'
        : 'border-line bg-surface hover:bg-canvas';
    return `${base} ${tone}`;
  }

  protected radioCircleClasses(family: UnlockFamilyOption): string {
    if (this.selectedFamilyId() === family.id) {
      return 'border-violet bg-violet text-white';
    }
    return 'border-line-strong bg-surface';
  }

  protected childrenSummary(family: UnlockFamilyOption): string {
    return family.children.length > 0 ? `孩子：${family.children.join('、')}` : '还没有孩子';
  }

  protected successDetail(result: UnlockRedeemResponse): string {
    const totalUnits = this.preview()?.totalUnits;
    const acquired = result.autoAcquired ? '并自动加入家庭书架' : '';
    const units = totalUnits !== undefined ? `，全部 ${String(totalUnits)} 个单元立即可学` : '';
    return `已绑定到「${result.familyName}」${acquired}${units}。解锁回执已发送到你的「消息」。`;
  }

  protected openBook(result: UnlockRedeemResponse): void {
    this.currentFamily.select(result.familyId);
    void this.router.navigate(['/books', result.bookId]);
  }

  protected async redeem(): Promise<void> {
    const family = this.selectedFamily();
    if (!family || !this.canSubmit()) {
      return;
    }
    const fresh = this.reads.start();
    this.submitting.set(true);
    this.submitError.set(null);
    try {
      const messageId = this.messageId();
      const result = messageId
        ? await this.unlockApi.claimInboxKey(messageId, family.id)
        : await this.unlockApi.redeemKey(normalizeUnlockCode(this.code() ?? ''), family.id);
      if (!fresh()) {
        return;
      }
      this.currentFamily.select(result.familyId);
      this.redeemed.set(result);
      void this.session.refresh();
    } catch (error) {
      if (!fresh()) {
        return;
      }
      this.handleRedeemFailure(error, family);
    } finally {
      if (fresh()) {
        this.submitting.set(false);
      }
    }
  }

  private async startLoad(
    code: string | undefined,
    messageId: string | undefined,
    forceFetch = false,
  ): Promise<void> {
    const fresh = this.reads.start();
    this.resetViewState();

    if (messageId) {
      await this.fetchPreview(fresh, () => this.unlockApi.previewInboxKey(messageId));
      return;
    }
    if (!code || !isValidUnlockCode(code)) {
      this.unavailable.set(INVALID_INFO);
      return;
    }
    const normalized = normalizeUnlockCode(code);
    const carried = forceFetch ? null : this.carriedPreview(normalized);
    if (carried) {
      await this.applyPreview(carried, fresh);
      return;
    }
    await this.fetchPreview(fresh, () => this.unlockApi.lookupKey(normalized));
  }

  private carriedPreview(normalized: string): UnlockKeyPreviewResponse | null {
    const state = this.router.lastSuccessfulNavigation()?.extras.state as
      UnlockNavigationState | undefined;
    if (!state?.preview || state.code !== normalized) {
      return null;
    }
    // Only reuse a preview that matches the current authentication state.
    if (!this.isVisitor() && state.preview.families === undefined) {
      return null;
    }
    return state.preview;
  }

  private resetViewState(): void {
    this.preview.set(null);
    this.unavailable.set(null);
    this.serverFailure.set(null);
    this.selectedFamilyId.set(null);
    this.confirmed.set(false);
    this.submitting.set(false);
    this.submitError.set(null);
    this.redeemed.set(null);
  }

  private async fetchPreview(
    fresh: () => boolean,
    request: () => Promise<UnlockKeyPreviewResponse>,
  ): Promise<void> {
    try {
      const data = await request();
      if (!fresh()) {
        return;
      }
      await this.applyPreview(data, fresh);
    } catch (error) {
      if (!fresh()) {
        return;
      }
      this.handlePreviewFailure(error);
    }
  }

  private async applyPreview(data: UnlockKeyPreviewResponse, fresh: () => boolean): Promise<void> {
    if (data.status === 'claimed') {
      this.unavailable.set(USED_INFO);
      return;
    }
    if (data.status === 'voided') {
      this.unavailable.set(INVALID_INFO);
      return;
    }
    if (!this.isVisitor() && data.families === undefined) {
      // A signed-in parent receiving a visitor preview means the session cookie likely expired;
      // refresh the session so 401 transitions to visitor/login rather than showing create-family.
      await this.session.refresh();
      if (!fresh()) {
        return;
      }
      if (!this.isVisitor()) {
        this.serverFailure.set(new ApiError(0, 'internal'));
        return;
      }
    }
    this.preview.set(data);
    const families = data.families ?? [];
    // Never pre-select when the parent has multiple families (rules.md).
    const single = families.length === 1 && !families[0].alreadyUnlocked ? families[0].id : null;
    this.selectedFamilyId.set(single);
  }

  private handlePreviewFailure(error: unknown): void {
    if (isSignedOut(error)) {
      return;
    }
    const rateLimited = tooManyTries(error);
    if (rateLimited) {
      this.unavailable.set({ title: rateLimited, detail: '请稍后再试。' });
      return;
    }
    const failure = asApiError(error);
    if (INVALID_KEY_CODES.has(failure.code) || failure.code === 'invalid_request') {
      this.unavailable.set(INVALID_INFO);
      return;
    }
    if (failure.code === 'key_already_used') {
      this.unavailable.set(USED_INFO);
      return;
    }
    this.serverFailure.set(failure);
  }

  private handleRedeemFailure(error: unknown, family: UnlockFamilyOption): void {
    if (isSignedOut(error)) {
      return;
    }
    const rateLimited = tooManyTries(error);
    if (rateLimited) {
      this.submitError.set(rateLimited);
      return;
    }
    const failure = asApiError(error);
    if (failure.code === 'book_already_unlocked') {
      const title = this.preview()?.bookTitle ?? '';
      this.submitError.set(`「${family.name}」已经解锁《${title}》了，这把钥匙未被使用`);
      void this.refreshFamiliesAfterAlreadyUnlocked(family.id);
      return;
    }
    if (failure.code === 'key_already_used') {
      this.unavailable.set(USED_INFO);
      return;
    }
    if (INVALID_KEY_CODES.has(failure.code)) {
      this.unavailable.set(INVALID_INFO);
      return;
    }
    if (failure.code === 'family_not_found') {
      this.toaster.show('找不到这个家庭', 'error', 'wrench');
      void this.session.refresh();
      this.load();
      return;
    }
    showSomethingWentWrong(this.toaster);
  }

  /** Marks the already-unlocked family disabled in place while preserving the inline error message. */
  private async refreshFamiliesAfterAlreadyUnlocked(familyId: string): Promise<void> {
    const current = this.preview();
    if (!current?.families) {
      return;
    }
    this.preview.set({
      ...current,
      families: current.families.map((item) =>
        item.id === familyId ? { ...item, alreadyUnlocked: true } : item,
      ),
    });
    this.selectedFamilyId.set(null);
    this.confirmed.set(false);
    await this.session.refresh();
  }
}
