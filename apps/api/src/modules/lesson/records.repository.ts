import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import {
  DATABASE,
  type Database,
  type Executor,
} from '../../infrastructure/database/database.module.js';
import {
  lectureViews,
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

  /** Executes `work` inside one database transaction. */
  runInTransaction<T>(work: (transaction: Executor) => Promise<T>): Promise<T> {
    return this.database.transaction((transaction) => work(transaction));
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
