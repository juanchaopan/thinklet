import { Injectable } from '@nestjs/common';
import type { LessonItemResponse } from '@thinklet/contracts';
import { redactItem } from '@thinklet/engine';
import { LessonAccessService } from './lesson-access.service.js';
import { LessonContentLoader } from './lesson-content-loader.js';
import { lessonItemNotFound } from './lesson-errors.js';
import type { LessonItemWithUnitRecord } from './lesson.repository.js';

/** URL prefix under which relative asset paths of an item are served. */
export function itemFilesPrefix(bookId: string, name: string): string {
  return `/api/books/${bookId}/items/${name}/files/`;
}

/**
 * Serves resolved lesson item JSON payloads for parent preview (unredacted,
 * read-only) and child study (practice answers redacted so the browser
 * never receives them) (`.docs/design/interfaces.md`, "题目的内容").
 */
@Injectable()
export class LessonItemsService {
  constructor(
    private readonly lessonAccess: LessonAccessService,
    private readonly loader: LessonContentLoader,
  ) {}

  /**
   * Unredacted item JSON for parent preview. Requires the family to have
   * acquired the book (409 `book_not_acquired` for an unacquired active
   * book, 404 `book_not_found` for a missing or unacquired inactive book),
   * enforces unit unlock gating (403 `unit_locked`), and writes no study records.
   */
  async familyItem(
    familyId: string,
    bookId: string,
    name: string,
    version: string | undefined,
  ): Promise<LessonItemResponse> {
    const row = await this.lessonAccess.requireFamilyItem(familyId, bookId, name);
    return this.loadVerifiedItem(row, version, false);
  }

  /**
   * Item JSON for a signed-in child assigned the book. Practice items have
   * all backend-only (`answers`) parameters stripped; lecture items keep
   * their interactive answers so the lecture player can demonstrate them.
   * Enforces unit unlock gating (403 `unit_locked`).
   */
  async childItem(
    childId: string,
    bookId: string,
    name: string,
    version: string | undefined,
  ): Promise<LessonItemResponse> {
    const { item: row } = await this.lessonAccess.requireChildItem(childId, bookId, name);
    return this.loadVerifiedItem(row, version, true);
  }

  private async loadVerifiedItem(
    row: LessonItemWithUnitRecord,
    version: string | undefined,
    redactPractices: boolean,
  ): Promise<LessonItemResponse> {
    if (version !== row.sha256) {
      throw lessonItemNotFound();
    }
    const loaded = await this.loader.load(row.bookId, row.name);
    if (loaded === undefined) {
      throw lessonItemNotFound();
    }
    const item =
      redactPractices && row.kind === 'practice'
        ? redactItem(loaded.workflow.params, loaded.item)
        : loaded.item;
    return {
      item,
      workflow: loaded.workflow,
      theme: loaded.theme,
      files: itemFilesPrefix(row.bookId, row.name),
    };
  }
}
