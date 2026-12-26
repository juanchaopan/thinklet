import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../../infrastructure/errors/api-error.js';
import { UnlockRepository } from './unlock.repository.js';

/**
 * Checks whether a family may access paid units of a book. Exported from
 * `UnlockModule` so `LessonModule` enforces unit-level unlock gates without
 * reaching into unlock repositories or creating circular dependencies.
 */
@Injectable()
export class BookUnlockAccessService {
  constructor(private readonly repository: UnlockRepository) {}

  /** Returns whether `(familyId, bookId)` has an active, non-expired unlock grant. */
  isBookUnlocked(familyId: string, bookId: string): Promise<boolean> {
    return this.repository.isBookUnlocked(familyId, bookId);
  }

  /** Returns whether any family in `familyIds` has an active, non-expired unlock grant for `bookId`. */
  isBookUnlockedForAnyFamily(familyIds: readonly string[], bookId: string): Promise<boolean> {
    return this.repository.isBookUnlockedForAnyFamily(familyIds, bookId);
  }

  /**
   * Passes immediately when `unitFree` is true; otherwise requires an active
   * unlock grant on `(familyId, bookId)` or throws 403 `unit_locked`.
   */
  async assertUnitAccessible(familyId: string, bookId: string, unitFree: boolean): Promise<void> {
    if (unitFree) {
      return;
    }
    if (!(await this.isBookUnlocked(familyId, bookId))) {
      throw new ApiError('unit_locked', HttpStatus.FORBIDDEN);
    }
  }
}
