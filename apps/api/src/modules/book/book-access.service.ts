import { Injectable } from '@nestjs/common';
import { BooksRepository, type FamilyBookAccess } from './books.repository.js';

/**
 * Cross-module read-only book access checks for modules such as `lesson`
 * that authorize against book acquisition and child assignments without
 * reaching into `BooksRepository` directly.
 */
@Injectable()
export class BookAccessService {
  constructor(private readonly repository: BooksRepository) {}

  /** The book's status and whether the family has acquired it, or undefined when missing. */
  findFamilyBookAccess(familyId: string, bookId: string): Promise<FamilyBookAccess | undefined> {
    return this.repository.findBookAccess(familyId, bookId);
  }

  /** Whether the child belongs to the family and is assigned this book. */
  isFamilyBookReader(familyId: string, bookId: string, childId: string): Promise<boolean> {
    return this.repository.isFamilyBookReader(familyId, bookId, childId);
  }

  /** The family id of the child's assignment to the book, or undefined when not assigned. */
  findChildAssignment(childId: string, bookId: string): Promise<{ familyId: string } | undefined> {
    return this.repository.findChildAssignment(childId, bookId);
  }

  /** Family ids the parent belongs to that have acquired the book. */
  parentAcquiredBookFamilyIds(parentId: string, bookId: string): Promise<string[]> {
    return this.repository.parentAcquiredBookFamilyIds(parentId, bookId);
  }
}
