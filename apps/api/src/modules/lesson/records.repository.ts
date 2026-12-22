import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import {
  DATABASE,
  type Database,
  type Executor,
} from '../../infrastructure/database/database.module.js';
import {
  lectureViews,
  lessonItems,
  lessonUnits,
  practiceResults,
  studySessions,
} from '../../infrastructure/database/schema.js';

/** Exact study-record deletions to execute for one `(bookId, item)`. */
export interface ItemRecordDeletion {
  readonly bookId: string;
  readonly item: string;
  readonly deleteLectureViews: boolean;
  readonly deleteStudySessions: boolean;
  readonly deleteAllPracticeResults: boolean;
  readonly deleteParts: readonly string[];
}

@Injectable()
export class RecordsRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  /**
   * Executes `work` inside one database transaction after locking lesson and
   * study-record tables in SHARE ROW EXCLUSIVE mode, matching the lock order
   * of content import so concurrent rebuilds, record deletions, and child
   * study writes serialize cleanly while read-only SELECT queries stay unblocked.
   */
  runInTransaction<T>(work: (transaction: Executor) => Promise<T>): Promise<T> {
    return this.database.transaction(async (transaction) => {
      await transaction.execute(
        sql`lock table ${lessonUnits}, ${lessonItems}, ${practiceResults}, ${lectureViews}, ${studySessions} in share row exclusive mode`,
      );
      return work(transaction);
    });
  }

  /** Deletes only the specified orphaned study records for one `(bookId, item)`. */
  async deleteItemRecords(transaction: Executor, plan: ItemRecordDeletion): Promise<void> {
    if (plan.deleteLectureViews) {
      await transaction
        .delete(lectureViews)
        .where(and(eq(lectureViews.bookId, plan.bookId), eq(lectureViews.item, plan.item)));
    }
    if (plan.deleteStudySessions) {
      await transaction
        .delete(studySessions)
        .where(and(eq(studySessions.bookId, plan.bookId), eq(studySessions.item, plan.item)));
    }
    if (plan.deleteAllPracticeResults) {
      await transaction
        .delete(practiceResults)
        .where(and(eq(practiceResults.bookId, plan.bookId), eq(practiceResults.item, plan.item)));
    } else if (plan.deleteParts.length > 0) {
      await transaction
        .delete(practiceResults)
        .where(
          and(
            eq(practiceResults.bookId, plan.bookId),
            eq(practiceResults.item, plan.item),
            inArray(practiceResults.part, [...plan.deleteParts]),
          ),
        );
    }
  }
}
