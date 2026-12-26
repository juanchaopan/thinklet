import { Inject, Injectable } from '@nestjs/common';
import type { PracticePartResult } from '@thinklet/contracts';
import { and, asc, eq, sql } from 'drizzle-orm';
import {
  DATABASE,
  type Database,
  type Executor,
} from '../../infrastructure/database/database.module.js';
import * as schema from '../../infrastructure/database/schema.js';
import {
  FOREIGN_KEY_VIOLATIONS,
  translatingConstraintViolation,
} from '../../infrastructure/database/unique-violation.js';

const { lessonUnits, lessonItems, practiceResults, lectureViews, studySessions } = schema;

const PRACTICE_ASSIGNMENT_FK = 'practice_results_assignment_fk';
const LECTURE_ASSIGNMENT_FK = 'lecture_views_assignment_fk';
const SESSION_ASSIGNMENT_FK = 'study_sessions_assignment_fk';

const lessonItemColumns = {
  bookId: lessonItems.bookId,
  name: lessonItems.name,
  unit: lessonItems.unit,
  position: lessonItems.position,
  kind: lessonItems.kind,
  parts: lessonItems.parts,
  components: lessonItems.components,
  sha256: lessonItems.sha256,
};

const unitOfItem = and(
  eq(lessonUnits.bookId, lessonItems.bookId),
  eq(lessonUnits.number, lessonItems.unit),
);

/** The child's book assignment was revoked concurrently before the study record could be written. */
export class AssignmentGoneError extends Error {
  constructor(options?: ErrorOptions) {
    super('The child assignment for this book no longer exists', options);
    this.name = 'AssignmentGoneError';
  }
}

/** One unit row from `lesson_units`. */
export interface LessonUnitRecord {
  readonly number: number;
  readonly title: string;
  readonly free: boolean;
}

/** One item row from `lesson_items`. */
export interface LessonItemRecord {
  readonly bookId: string;
  readonly name: string;
  readonly unit: number;
  readonly position: number;
  readonly kind: schema.LessonItemKind;
  readonly parts: readonly string[];
  readonly components: readonly string[];
  readonly sha256: string;
}

/** One item row joined with its parent unit's `free` flag for access gating. */
export interface LessonItemWithUnitRecord extends LessonItemRecord {
  readonly unitFree: boolean;
}

/** One recorded practice part outcome from `practice_results`. */
export interface PracticeResultRecord {
  readonly item: string;
  readonly part: string;
  readonly result: PracticePartResult;
}

/** Input for upserting one practice part result. */
export interface UpsertPracticeResultInput {
  readonly childId: string;
  readonly bookId: string;
  readonly item: string;
  readonly part: string;
  readonly result: PracticePartResult;
}

/** Queries on lesson tables and child study records, usable on the pool or inside a transaction. */
export class LessonStore {
  constructor(protected readonly executor: Executor) {}

  /** All units of a book ordered by unit number ascending. */
  listUnits(bookId: string): Promise<LessonUnitRecord[]> {
    return this.executor
      .select({ number: lessonUnits.number, title: lessonUnits.title, free: lessonUnits.free })
      .from(lessonUnits)
      .where(eq(lessonUnits.bookId, bookId))
      .orderBy(asc(lessonUnits.number));
  }

  /** All items of a book ordered by unit number and position within the unit. */
  listItems(bookId: string): Promise<LessonItemRecord[]> {
    return this.executor
      .select(lessonItemColumns)
      .from(lessonItems)
      .where(eq(lessonItems.bookId, bookId))
      .orderBy(asc(lessonItems.unit), asc(lessonItems.position));
  }

  /** One item of a book by name with its unit's `free` flag, or undefined when missing. */
  async findItem(bookId: string, name: string): Promise<LessonItemWithUnitRecord | undefined> {
    const rows = await this.executor
      .select({ ...lessonItemColumns, unitFree: lessonUnits.free })
      .from(lessonItems)
      .innerJoin(lessonUnits, unitOfItem)
      .where(and(eq(lessonItems.bookId, bookId), eq(lessonItems.name, name)));
    return rows.at(0);
  }

  /** Names of lectures the child has finished in this book. */
  async listWatchedItems(childId: string, bookId: string): Promise<string[]> {
    const rows = await this.executor
      .select({ item: lectureViews.item })
      .from(lectureViews)
      .where(and(eq(lectureViews.childId, childId), eq(lectureViews.bookId, bookId)));
    return rows.map((row) => row.item);
  }

  /** Every submitted practice part result for the child on this book. */
  listPracticeResults(childId: string, bookId: string): Promise<PracticeResultRecord[]> {
    return this.executor
      .select({
        item: practiceResults.item,
        part: practiceResults.part,
        result: practiceResults.result,
      })
      .from(practiceResults)
      .where(and(eq(practiceResults.childId, childId), eq(practiceResults.bookId, bookId)));
  }

  /**
   * Writes or overwrites the child's latest result for one practice part,
   * using the database's clock. Throws AssignmentGoneError if the assignment
   * was revoked concurrently.
   */
  async upsertPracticeResult(input: UpsertPracticeResultInput): Promise<void> {
    const { childId, bookId, item, part, result } = input;
    await translatingConstraintViolation(
      FOREIGN_KEY_VIOLATIONS,
      PRACTICE_ASSIGNMENT_FK,
      (options) => new AssignmentGoneError(options),
      () =>
        this.executor
          .insert(practiceResults)
          .values({ childId, bookId, item, part, result, submittedAt: sql`now()` })
          .onConflictDoUpdate({
            target: [
              practiceResults.childId,
              practiceResults.bookId,
              practiceResults.item,
              practiceResults.part,
            ],
            set: { result, submittedAt: sql`now()` },
          }),
    );
  }

  /**
   * Records that the child finished a lecture for the first time, returning
   * true when a new row was inserted and false when already recorded.
   */
  async insertLectureView(childId: string, bookId: string, item: string): Promise<boolean> {
    const rows = await translatingConstraintViolation(
      FOREIGN_KEY_VIOLATIONS,
      LECTURE_ASSIGNMENT_FK,
      (options) => new AssignmentGoneError(options),
      () =>
        this.executor
          .insert(lectureViews)
          .values({ childId, bookId, item, finishedAt: sql`now()` })
          .onConflictDoNothing()
          .returning({ item: lectureViews.item }),
    );
    return rows.length > 0;
  }

  /** Creates a new study session row with the database clock and returns its id. */
  async insertStudySession(childId: string, bookId: string, item: string): Promise<string> {
    const rows = await translatingConstraintViolation(
      FOREIGN_KEY_VIOLATIONS,
      SESSION_ASSIGNMENT_FK,
      (options) => new AssignmentGoneError(options),
      () =>
        this.executor
          .insert(studySessions)
          .values({
            childId,
            bookId,
            item,
            startedAt: sql`now()`,
            seconds: 0,
            updatedAt: sql`now()`,
          })
          .returning({ id: studySessions.id }),
    );
    const id = rows.at(0)?.id;
    if (id === undefined) {
      throw new Error('Study session insert returned no id');
    }
    return id;
  }

  /**
   * Advances a child's study session seconds monotonically, clamped to the
   * whole seconds elapsed since `started_at` on the database clock. Returns
   * false when the session does not exist or belongs to another child.
   */
  async updateStudySessionSeconds(
    childId: string,
    sessionId: string,
    seconds: number,
  ): Promise<boolean> {
    const clamped = sql<number>`least(${seconds}::bigint, greatest(0::bigint, floor(extract(epoch from (now() - ${studySessions.startedAt})))::bigint))::integer`;
    const rows = await this.executor
      .update(studySessions)
      .set({
        seconds: sql`case when ${clamped} > ${studySessions.seconds} then ${clamped} else ${studySessions.seconds} end`,
        updatedAt: sql`case when ${clamped} > ${studySessions.seconds} then now() else ${studySessions.updatedAt} end`,
      })
      .where(and(eq(studySessions.id, sessionId), eq(studySessions.childId, childId)))
      .returning({ id: studySessions.id });
    return rows.length > 0;
  }
}

/** Lesson catalog and child study record persistence with transaction support. */
@Injectable()
export class LessonRepository extends LessonStore {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super(database);
  }

  /** Runs work inside one database transaction, exposing both store and raw transaction executor. */
  transaction<T>(work: (store: LessonStore, transaction: Executor) => Promise<T>): Promise<T> {
    return this.database.transaction((transaction) =>
      work(new LessonStore(transaction), transaction),
    );
  }
}
