import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../../infrastructure/errors/api-error.js';
import { BookUnlockAccessService } from './book-unlock-access.service.js';
import type { UnlockRepository } from './unlock.repository.js';

const FAMILY_ID = '5d1e7f2a-3b4c-4d5e-8f6a-9b0c1d2e3f4a';
const BOOK_ID = 'abrsm-theory-grade-5';

describe('BookUnlockAccessService', () => {
  it('allows free units without querying the repository', async () => {
    const repository = { isBookUnlocked: vi.fn() };
    const service = new BookUnlockAccessService(repository as unknown as UnlockRepository);

    await expect(service.assertUnitAccessible(FAMILY_ID, BOOK_ID, true)).resolves.toBeUndefined();
    expect(repository.isBookUnlocked).not.toHaveBeenCalled();
  });

  it('allows paid units when the book is unlocked for the family', async () => {
    const repository = { isBookUnlocked: vi.fn(() => Promise.resolve(true)) };
    const service = new BookUnlockAccessService(repository as unknown as UnlockRepository);

    await expect(service.assertUnitAccessible(FAMILY_ID, BOOK_ID, false)).resolves.toBeUndefined();
    expect(repository.isBookUnlocked).toHaveBeenCalledWith(FAMILY_ID, BOOK_ID);
  });

  it('throws 403 unit_locked for paid units when the book is not unlocked', async () => {
    const repository = { isBookUnlocked: vi.fn(() => Promise.resolve(false)) };
    const service = new BookUnlockAccessService(repository as unknown as UnlockRepository);

    const error = await service
      .assertUnitAccessible(FAMILY_ID, BOOK_ID, false)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe('unit_locked');
    expect((error as ApiError).getStatus()).toBe(HttpStatus.FORBIDDEN);
  });

  it('delegates batched family unlock checks to isBookUnlockedForAnyFamily', async () => {
    const repository = {
      isBookUnlocked: vi.fn(),
      isBookUnlockedForAnyFamily: vi.fn(() => Promise.resolve(true)),
    };
    const service = new BookUnlockAccessService(repository as unknown as UnlockRepository);

    await expect(service.isBookUnlockedForAnyFamily([FAMILY_ID], BOOK_ID)).resolves.toBe(true);
    expect(repository.isBookUnlockedForAnyFamily).toHaveBeenCalledWith([FAMILY_ID], BOOK_ID);
  });
});
