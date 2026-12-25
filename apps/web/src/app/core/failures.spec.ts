import { ApiError } from './api';
import { UNLOCK_ERROR_MESSAGES, unlockErrorMessage } from './failures';

describe('unlockErrorMessage', () => {
  it('maps unlock and unit-lock API error codes to their Chinese UI copy', () => {
    expect(UNLOCK_ERROR_MESSAGES.unit_locked).toBe('这部分还没解锁');
    expect(unlockErrorMessage(new ApiError(403, 'unit_locked'))).toBe('这部分还没解锁');
    expect(unlockErrorMessage(new ApiError(404, 'key_not_found'))).toBe('这个解锁码不存在或已失效');
    expect(unlockErrorMessage(new ApiError(409, 'key_voided'))).toBe('这个解锁码不存在或已失效');
    expect(unlockErrorMessage(new ApiError(409, 'key_already_used'))).toBe('这个解锁码已被使用');
    expect(unlockErrorMessage(new ApiError(409, 'book_already_unlocked'))).toBe(
      '这本书已经解锁了，这把钥匙未被使用',
    );
  });

  it('returns null for unrelated or non-API errors', () => {
    expect(unlockErrorMessage(new ApiError(0, 'network'))).toBeNull();
    expect(unlockErrorMessage(new ApiError(500, 'internal'))).toBeNull();
    expect(unlockErrorMessage(new Error('other'))).toBeNull();
  });
});
