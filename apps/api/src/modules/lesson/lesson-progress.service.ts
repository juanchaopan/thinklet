import { HttpStatus, Injectable } from '@nestjs/common';
import type { PracticeSubmissionResponse, StudySessionResponse } from '@thinklet/contracts';
import { answerParts, scorePart } from '@thinklet/engine';
import { ApiError } from '../../infrastructure/errors/api-error.js';
import { AuditService, byChild } from '../audit/audit.service.js';
import { BookAccessService } from '../book/book-access.service.js';
import { LessonContentLoader } from './lesson-content-loader.js';
import { lessonBookNotFound, lessonItemNotFound, lessonNotFound } from './lesson-errors.js';
import {
  AssignmentGoneError,
  LessonRepository,
  type LessonItemRecord,
} from './lesson.repository.js';

/** Input for scoring and persisting one submitted practice part. */
export interface SubmitPracticePartInput {
  readonly childId: string;
  readonly bookId: string;
  readonly name: string;
  readonly tag: string;
  readonly answers: Readonly<Record<string, string | number | boolean>>;
}

/** Formats unknown answer-point ids from `scorePart` into `invalid_request` field errors. */
function unknownAnswerFields(unknownIds: readonly string[]) {
  return unknownIds.map((id) => ({
    path: id === '' ? 'answers' : `answers.${id}`,
    code: 'invalid' as const,
  }));
}

/** Runs a write against an assigned book, turning a concurrent revocation into 404 `book_not_found`. */
async function whileAssigned<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw error instanceof AssignmentGoneError ? lessonBookNotFound() : error;
  }
}

/**
 * Records a signed-in child's learning progress: practice part submissions
 * (scored on the backend), lecture completions, and foreground study
 * sessions (`.docs/design/interfaces.md`, "书的目录和学习").
 */
@Injectable()
export class LessonProgressService {
  constructor(
    private readonly repository: LessonRepository,
    private readonly bookAccess: BookAccessService,
    private readonly loader: LessonContentLoader,
    private readonly audit: AuditService,
  ) {}

  /**
   * Scores one part of an assigned practice, overwrites the child's stored
   * result for `(child, book, item, part)`, and writes `practice.submitted`
   * in the same transaction. Answers are never persisted.
   */
  async submitPracticePart(input: SubmitPracticePartInput): Promise<PracticeSubmissionResponse> {
    const { childId, bookId, name, tag, answers } = input;
    const { familyId, item: row } = await this.requireAssignedItem(childId, bookId, name);
    if (row.kind !== 'practice' || !row.parts.includes(tag)) {
      throw lessonItemNotFound();
    }
    const loaded = await this.loader.load(bookId, name);
    if (loaded === undefined) {
      throw lessonItemNotFound();
    }
    const part = answerParts(loaded.workflow, loaded.item.params ?? {}, { name, book: [] }).find(
      (candidate) => candidate.tag === tag,
    );
    if (part === undefined) {
      throw lessonItemNotFound();
    }
    const scored = scorePart(part, answers);
    if (scored.unknown.length > 0) {
      throw new ApiError(
        'invalid_request',
        HttpStatus.BAD_REQUEST,
        unknownAnswerFields(scored.unknown),
      );
    }
    await whileAssigned(() =>
      this.repository.transaction(async (store, transaction) => {
        await store.upsertPracticeResult({
          childId,
          bookId,
          item: name,
          part: tag,
          result: scored.result,
        });
        await this.audit.record(transaction, {
          actor: byChild(childId),
          action: 'practice.submitted',
          targetId: `${bookId}/${name}`,
          familyId,
          details: { part: tag, result: scored.result },
        });
      }),
    );
    return { result: scored.result, points: scored.points };
  }

  /**
   * Marks an assigned lecture watched on the first completion and writes
   * `lecture.finished` in the same transaction. Subsequent calls change
   * nothing and write no audit event; practices return 404 `item_not_found`.
   */
  async markLectureWatched(childId: string, bookId: string, name: string): Promise<void> {
    const { familyId, item: row } = await this.requireAssignedItem(childId, bookId, name);
    if (row.kind !== 'lecture') {
      throw lessonItemNotFound();
    }
    await whileAssigned(() =>
      this.repository.transaction(async (store, transaction) => {
        if (await store.insertLectureView(childId, bookId, name)) {
          await this.audit.record(transaction, {
            actor: byChild(childId),
            action: 'lecture.finished',
            targetId: `${bookId}/${name}`,
            familyId,
          });
        }
      }),
    );
  }

  /** Opens a study session row for an assigned lecture or practice; writes no audit event. */
  async startStudySession(
    childId: string,
    bookId: string,
    name: string,
  ): Promise<StudySessionResponse> {
    await this.requireAssignedItem(childId, bookId, name);
    const id = await whileAssigned(() => this.repository.insertStudySession(childId, bookId, name));
    return { id };
  }

  /**
   * Updates cumulative foreground seconds for a child's own study session,
   * clamped monotonically against database elapsed time; 404 `not_found`
   * when missing or belonging to another child. Writes no audit event.
   */
  async updateStudySession(childId: string, sessionId: string, seconds: number): Promise<void> {
    const updated = await this.repository.updateStudySessionSeconds(childId, sessionId, seconds);
    if (!updated) {
      throw lessonNotFound();
    }
  }

  /** Verifies that the child is assigned the book and that the named item exists in it. */
  private async requireAssignedItem(
    childId: string,
    bookId: string,
    name: string,
  ): Promise<{ familyId: string; item: LessonItemRecord }> {
    const assignment = await this.bookAccess.findChildAssignment(childId, bookId);
    if (assignment === undefined) {
      throw lessonBookNotFound();
    }
    const item = await this.repository.findItem(bookId, name);
    if (item === undefined) {
      throw lessonItemNotFound();
    }
    return { familyId: assignment.familyId, item };
  }
}
