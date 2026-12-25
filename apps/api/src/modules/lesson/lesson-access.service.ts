import { Injectable } from '@nestjs/common';
import { BookAccessService } from '../book/book-access.service.js';
import { BookUnlockAccessService } from '../unlock/book-unlock-access.service.js';
import { lessonBookNotAcquired, lessonBookNotFound, lessonItemNotFound } from './lesson-errors.js';
import { LessonRepository, type LessonItemWithUnitRecord } from './lesson.repository.js';

/**
 * Shared item-level authorization and unit-unlock gating for parent preview
 * and child study services (`LessonItemsService`, `LessonProgressService`).
 */
@Injectable()
export class LessonAccessService {
  constructor(
    private readonly repository: LessonRepository,
    private readonly bookAccess: BookAccessService,
    private readonly unlockAccess: BookUnlockAccessService,
  ) {}

  /**
   * Verifies that `familyId` has acquired `bookId`, that `name` exists in the
   * book, and that the item's unit is free or unlocked for the family.
   */
  async requireFamilyItem(
    familyId: string,
    bookId: string,
    name: string,
  ): Promise<LessonItemWithUnitRecord> {
    const access = await this.bookAccess.findFamilyBookAccess(familyId, bookId);
    if (access === undefined || (access.status === 'inactive' && !access.acquired)) {
      throw lessonBookNotFound();
    }
    if (!access.acquired) {
      throw lessonBookNotAcquired();
    }
    return this.requireAccessibleItem(familyId, bookId, name);
  }

  /**
   * Verifies that `childId` is assigned `bookId`, that `name` exists in the
   * book, and that the item's unit is free or unlocked for the child's family.
   */
  async requireChildItem(
    childId: string,
    bookId: string,
    name: string,
  ): Promise<{ familyId: string; item: LessonItemWithUnitRecord }> {
    const assignment = await this.bookAccess.findChildAssignment(childId, bookId);
    if (assignment === undefined) {
      throw lessonBookNotFound();
    }
    const item = await this.requireAccessibleItem(assignment.familyId, bookId, name);
    return { familyId: assignment.familyId, item };
  }

  private async requireAccessibleItem(
    familyId: string,
    bookId: string,
    name: string,
  ): Promise<LessonItemWithUnitRecord> {
    const item = await this.repository.findItem(bookId, name);
    if (item === undefined) {
      throw lessonItemNotFound();
    }
    await this.unlockAccess.assertUnitAccessible(familyId, bookId, item.unitFree);
    return item;
  }
}
