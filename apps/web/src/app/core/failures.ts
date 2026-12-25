import type { ErrorCode, FieldError } from '@thinklet/contracts';
import type { Toaster } from '../shared/ui/toast';
import { ApiError } from './api';

/** The toast for a failure the parent can only try again later. */
const SOMETHING_WENT_WRONG = '出了点问题，请稍后再试';

/** Default Chinese UI messages for unlock and unit-lock API error codes (interfaces.md, 错误码和界面上的提示). */
export const UNLOCK_ERROR_MESSAGES: Partial<Record<ErrorCode, string>> = {
  unit_locked: '这部分还没解锁',
  key_not_found: '这个解锁码不存在或已失效',
  key_voided: '这个解锁码不存在或已失效',
  key_already_used: '这个解锁码已被使用',
  book_already_unlocked: '这本书已经解锁了，这把钥匙未被使用',
};

/** Returns the default Chinese message for an unlock-related API error code, or null for any other error. */
export function unlockErrorMessage(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.code === 'network') {
    return null;
  }
  return UNLOCK_ERROR_MESSAGES[error.code] ?? null;
}

/** A 401: the session has already sent the parent to the product home. */
export function isSignedOut(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'unauthenticated';
}

/**
 * The failure as an ApiError. `Api` throws nothing else, so anything else
 * is a fault of the app itself and is shown as the server failing.
 */
export function asApiError(error: unknown): ApiError {
  return error instanceof ApiError ? error : new ApiError(0, 'internal');
}

/** The fields the server turned down in a request it found invalid; none for any other failure. */
export function rejectedFields(error: unknown): readonly FieldError[] {
  return error instanceof ApiError && error.code === 'invalid_request' ? error.fields : [];
}

/**
 * What a form says where it says its other mistakes when the source has
 * tried too often (rules.md, 限流): 试得太多了, with the minutes left of
 * the window rounded up, at least one. Null for any other failure.
 */
export function tooManyTries(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.code !== 'rate_limited') {
    return null;
  }
  const minutes = Math.max(1, Math.ceil((error.retryAfterSeconds ?? 0) / 60));
  return `试得太多了，请 ${String(minutes)} 分钟后再试`;
}

/** Says 出了点问题: the parent can only try again later, and what is on the screen stays. */
export function showSomethingWentWrong(toaster: Toaster): void {
  toaster.show(SOMETHING_WENT_WRONG, 'error', 'wrench');
}

/**
 * Explains a change that failed: nothing for a 401 (the parent is on the
 * way to the product home); for a code in `changedMeanwhile`, which means
 * what the change was about changed meanwhile (rules.md, 同时操作), the toast
 * says why and `reload` reads it again; anything else, a request that got
 * no answer included, is 出了点问题 and leaves the screen as it was.
 * Answers whether the failure was a change made meanwhile, so the caller
 * can tell it from one that left the screen as it was.
 */
export function explainChange(
  error: unknown,
  toaster: Toaster,
  changedMeanwhile: Partial<Record<ErrorCode, string>>,
  reload: () => void,
): boolean {
  if (isSignedOut(error)) {
    return false;
  }
  const { code } = asApiError(error);
  const message = code === 'network' ? undefined : changedMeanwhile[code];
  if (!message) {
    showSomethingWentWrong(toaster);
    return false;
  }
  toaster.show(message, 'error', 'wrench');
  reload();
  return true;
}
