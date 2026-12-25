import { Inject, Injectable } from '@nestjs/common';
import { asc, sql } from 'drizzle-orm';
import {
  DATABASE,
  type Database,
  type Executor,
} from '../../infrastructure/database/database.module.js';
import {
  books,
  grades,
  lectureViews,
  lessonItems,
  lessonUnits,
  practiceResults,
  studySessions,
  type LessonItemKind,
} from '../../infrastructure/database/schema.js';

/** A book in the `books` table as content import needs it. */
export interface BookForContentImport {
  readonly id: string;
  readonly teachingGradeId: string;
}

/** One row to write into `lesson_units`. */
export interface LessonUnitRow {
  readonly bookId: string;
  readonly number: number;
  readonly title: string;
  readonly free: boolean;
}

/** One row to write into `lesson_items`. */
export interface LessonItemRow {
  readonly bookId: string;
  readonly name: string;
  readonly unit: number;
  readonly position: number;
  readonly kind: LessonItemKind;
  readonly parts: string[];
  readonly components: string[];
  readonly sha256: string;
}

/** Existing child records across all three study-record tables, used to guard removals. */
export interface RecordedChildren {
  readonly lectureViews: ReadonlyArray<{ bookId: string; item: string; childId: string }>;
  readonly studySessions: ReadonlyArray<{ bookId: string; item: string; childId: string }>;
  readonly practiceResults: ReadonlyArray<{
    bookId: string;
    item: string;
    part: string;
    childId: string;
  }>;
}

@Injectable()
export class ContentImportRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  /** Every book in the `books` table, ordered by id, with its teaching grade id. */
  async listBooks(): Promise<BookForContentImport[]> {
    return this.database
      .select({ id: books.id, teachingGradeId: books.teachingGradeId })
      .from(books)
      .orderBy(asc(books.id));
  }

  /** Every grade's numeric level by grade id, from the `grades` table. */
  async listGradeLevels(): Promise<Record<string, number>> {
    const rows = await this.database.select({ id: grades.id, level: grades.level }).from(grades);
    return Object.fromEntries(rows.map((row) => [row.id, row.level]));
  }

  /**
   * Distinct children with existing records on every recorded item and practice
   * part. Queries run sequentially so the method is safe on a single-connection
   * transaction client.
   */
  async listRecordedChildren(executor: Executor = this.database): Promise<RecordedChildren> {
    const views = await executor
      .selectDistinct({
        bookId: lectureViews.bookId,
        item: lectureViews.item,
        childId: lectureViews.childId,
      })
      .from(lectureViews);
    const sessions = await executor
      .selectDistinct({
        bookId: studySessions.bookId,
        item: studySessions.item,
        childId: studySessions.childId,
      })
      .from(studySessions);
    const results = await executor
      .select({
        bookId: practiceResults.bookId,
        item: practiceResults.item,
        part: practiceResults.part,
        childId: practiceResults.childId,
      })
      .from(practiceResults);
    return { lectureViews: views, studySessions: sessions, practiceResults: results };
  }

  /**
   * Rebuilds `lesson_units` and `lesson_items` in a single transaction after
   * locking lesson and study-record tables in SHARE ROW EXCLUSIVE mode so
   * concurrent imports, record deletions, and child study writes serialize
   * cleanly while read-only SELECT queries stay unblocked.
   */
  async replaceAll(
    units: readonly LessonUnitRow[],
    items: readonly LessonItemRow[],
    verify: (recorded: RecordedChildren) => void,
  ): Promise<void> {
    await this.database.transaction(async (transaction) => {
      await transaction.execute(
        sql`lock table ${lessonUnits}, ${lessonItems}, ${practiceResults}, ${lectureViews}, ${studySessions} in share row exclusive mode`,
      );
      const recorded = await this.listRecordedChildren(transaction);
      verify(recorded);
      await transaction.delete(lessonItems);
      await transaction.delete(lessonUnits);
      if (units.length > 0) {
        await transaction.insert(lessonUnits).values([...units]);
      }
      if (items.length > 0) {
        await transaction.insert(lessonItems).values([...items]);
      }
    });
  }
}
