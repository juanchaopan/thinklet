import { Injectable } from '@nestjs/common';
import { recordsItemsSchema, type RecordsItemsPayload } from '@thinklet/contracts';
import type { CheckedBook, CheckedItem, GradeNotice } from '@thinklet/engine';
import { AuditService, BY_SYSTEM } from '../audit/audit.service.js';
import { ContentImportRepository, type RecordedChildren } from './content-import.repository.js';
import {
  collectGradeNotices,
  findMissingRecordsFromAllowed,
  formatMissingRecord,
  type AllowedByBook,
  type AllowedItem,
  type MissingItemRecord,
} from './content-import.service.js';
import { RecordsRepository, type ItemRecordDeletion } from './records.repository.js';

/** Result of `records -- check`: orphaned records and non-fatal workflow grade notices. */
export interface RecordsCheckSummary {
  readonly missingRecords: readonly MissingItemRecord[];
  readonly gradeNotices: readonly GradeNotice[];
}

/** One item whose orphaned child records were deleted by `records -- delete`. */
export interface DeletedItemRecords {
  readonly bookId: string;
  readonly item: string;
  readonly children: number;
  /** Present when only specific parts of a kept practice were deleted; omitted for a whole item. */
  readonly parts?: readonly string[];
}

/** Result of `records -- delete`. */
export interface RecordsDeleteSummary {
  readonly deleted: readonly DeletedItemRecords[];
}

/**
 * Safe error for the `records` command: names only books, items, parts, counts
 * and schema validation paths, never database URLs or personal data.
 */
export class RecordsError extends Error {
  override readonly name = 'RecordsError';

  constructor(
    message: string,
    readonly missingRecords: readonly MissingItemRecord[] = [],
  ) {
    super(message);
  }

  static forMissingRecords(records: readonly MissingItemRecord[]): RecordsError {
    const message = [
      `Content records check failed: ${records.length} removed item(s) or part(s) still have child records.`,
      ...records.map((record) => `- ${formatMissingRecord(record)}`),
    ].join('\n');
    return new RecordsError(message, records);
  }
}

/** Parses and validates the JSON payload passed via `RECORDS_ITEMS`. */
export function parseRecordsItems(raw: string | undefined): RecordsItemsPayload {
  if (raw === undefined || raw.trim() === '') {
    throw new RecordsError('RECORDS_ITEMS is required and must be a JSON object.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new RecordsError(`RECORDS_ITEMS is not valid JSON: ${detail}`);
  }
  const result = recordsItemsSchema.safeParse(parsed);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    throw new RecordsError(`RECORDS_ITEMS is invalid: ${issues}`);
  }
  return result.data;
}

/** Indexes allowed items from a validated `RECORDS_ITEMS` payload by book id and item name. */
export function allowedFromRecordsItems(payload: RecordsItemsPayload): AllowedByBook {
  const byBook: AllowedByBook = new Map();
  for (const book of payload.books) {
    const items = new Map<string, AllowedItem>();
    for (const item of book.items) {
      items.set(item.name, {
        kind: item.kind,
        parts: new Set(item.kind === 'practice' ? item.parts : []),
      });
    }
    byBook.set(book.id, items);
  }
  return byBook;
}

/**
 * Projects a `RECORDS_ITEMS` payload into `CheckedBook[]` for `collectGradeNotices`,
 * placing each item into its own unit slot so workflow grade spans are checked
 * identically for both lectures and practices.
 */
function checkedBooksForGrades(payload: RecordsItemsPayload): CheckedBook[] {
  return payload.books.map((book) => ({
    id: book.id,
    units: book.items.map((item, index) => {
      if (!Object.hasOwn(payload.workflows, item.workflow)) {
        throw new RecordsError(`Unknown workflow ${item.workflow}`);
      }
      const checked: CheckedItem = {
        name: item.name,
        kind: item.kind,
        no: String(index + 1),
        title: '',
        workflow: item.workflow,
        theme: '',
        grades: payload.workflows[item.workflow],
        components: [],
        parts: item.kind === 'practice' ? [...item.parts] : [],
      };
      return { no: String(index + 1), title: '', lecture: checked, practices: [] };
    }),
  }));
}

interface ItemDeletionBucket {
  readonly bookId: string;
  readonly item: string;
  deleteLectureViews: boolean;
  deleteStudySessions: boolean;
  deleteAllPracticeResults: boolean;
  readonly deleteParts: Set<string>;
  readonly children: Set<string>;
}

/** Planned deletion and audit details for one `(bookId, item)`. */
export interface PlannedItemDeletion {
  readonly deletion: ItemRecordDeletion;
  readonly summary: DeletedItemRecords;
}

function getOrCreateBucket(
  buckets: Map<string, ItemDeletionBucket>,
  bookId: string,
  item: string,
): ItemDeletionBucket {
  const key = `${bookId}\0${item}`;
  const existing = buckets.get(key);
  if (existing !== undefined) {
    return existing;
  }
  const created: ItemDeletionBucket = {
    bookId,
    item,
    deleteLectureViews: false,
    deleteStudySessions: false,
    deleteAllPracticeResults: false,
    deleteParts: new Set(),
    children: new Set(),
  };
  buckets.set(key, created);
  return created;
}

function collectOrphanedPracticeRows(
  allowed: AllowedByBook,
  buckets: Map<string, ItemDeletionBucket>,
  rows: RecordedChildren['practiceResults'],
): void {
  for (const row of rows) {
    const found = allowed.get(row.bookId)?.get(row.item);
    if (found?.kind !== 'practice') {
      const bucket = getOrCreateBucket(buckets, row.bookId, row.item);
      bucket.deleteAllPracticeResults = true;
      bucket.children.add(row.childId);
    } else if (!found.parts.has(row.part)) {
      const bucket = getOrCreateBucket(buckets, row.bookId, row.item);
      bucket.deleteParts.add(row.part);
      bucket.children.add(row.childId);
    }
  }
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function finalizeBucket(bucket: ItemDeletionBucket): PlannedItemDeletion {
  const parts = [...bucket.deleteParts].sort(compareText);
  const wholeItem =
    bucket.deleteLectureViews || bucket.deleteStudySessions || bucket.deleteAllPracticeResults;
  return {
    deletion: {
      bookId: bucket.bookId,
      item: bucket.item,
      deleteLectureViews: bucket.deleteLectureViews,
      deleteStudySessions: bucket.deleteStudySessions,
      deleteAllPracticeResults: bucket.deleteAllPracticeResults,
      deleteParts: wholeItem ? [] : parts,
    },
    summary: wholeItem
      ? { bookId: bucket.bookId, item: bucket.item, children: bucket.children.size }
      : { bookId: bucket.bookId, item: bucket.item, parts, children: bucket.children.size },
  };
}

/**
 * Computes the deterministic per-item deletion plan and audit metadata for
 * every child record belonging to an item or practice part absent from `allowed`.
 */
export function planRecordDeletions(
  allowed: AllowedByBook,
  recorded: RecordedChildren,
): PlannedItemDeletion[] {
  const buckets = new Map<string, ItemDeletionBucket>();

  for (const row of recorded.lectureViews) {
    if (allowed.get(row.bookId)?.get(row.item)?.kind !== 'lecture') {
      const bucket = getOrCreateBucket(buckets, row.bookId, row.item);
      bucket.deleteLectureViews = true;
      bucket.children.add(row.childId);
    }
  }
  for (const row of recorded.studySessions) {
    if (allowed.get(row.bookId)?.get(row.item) === undefined) {
      const bucket = getOrCreateBucket(buckets, row.bookId, row.item);
      bucket.deleteStudySessions = true;
      bucket.children.add(row.childId);
    }
  }
  collectOrphanedPracticeRows(allowed, buckets, recorded.practiceResults);

  return [...buckets.values()]
    .map(finalizeBucket)
    .sort(
      (left, right) =>
        compareText(left.summary.bookId, right.summary.bookId) ||
        compareText(left.summary.item, right.summary.item),
    );
}

/** Formats one deleted-records summary as a single readable line. */
export function formatDeletedRecord(entry: DeletedItemRecords): string {
  if (entry.parts === undefined) {
    return `已删掉书 ${entry.bookId} 题目 ${entry.item} 的学习记录（涉及 ${entry.children} 个孩子）`;
  }
  return `已删掉书 ${entry.bookId} 题目 ${entry.item} 小题 ${entry.parts.join('、')} 的学习记录（涉及 ${entry.children} 个孩子）`;
}

/**
 * Checks or deletes children's study records for items and practice parts
 * removed from new content (`.docs/architecture.md`, "内容发布和导入").
 */
@Injectable()
export class RecordsService {
  constructor(
    private readonly contentImportRepository: ContentImportRepository,
    private readonly recordsRepository: RecordsRepository,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Lists removed items and practice parts that still have child records,
   * together with non-fatal workflow grade notices against `books.teaching_grade_id`.
   */
  async check(payload: RecordsItemsPayload): Promise<RecordsCheckSummary> {
    const [books, levels, recorded] = await Promise.all([
      this.contentImportRepository.listBooks(),
      this.contentImportRepository.listGradeLevels(),
      this.contentImportRepository.listRecordedChildren(),
    ]);
    return {
      missingRecords: findMissingRecordsFromAllowed(allowedFromRecordsItems(payload), recorded),
      gradeNotices: collectGradeNotices(checkedBooksForGrades(payload), books, levels),
    };
  }

  /**
   * Deletes only the child records belonging to removed items and practice parts
   * inside one transaction, recording one `lesson.records_deleted` audit event
   * per affected `<bookId>/<item>`.
   */
  async delete(payload: RecordsItemsPayload): Promise<RecordsDeleteSummary> {
    const allowed = allowedFromRecordsItems(payload);
    const deleted = await this.recordsRepository.runInTransaction(async (transaction) => {
      const recorded = await this.contentImportRepository.listRecordedChildren(transaction);
      const plans = planRecordDeletions(allowed, recorded);
      for (const plan of plans) {
        await this.recordsRepository.deleteItemRecords(transaction, plan.deletion);
        const details =
          plan.summary.parts === undefined
            ? { children: plan.summary.children }
            : { parts: [...plan.summary.parts], children: plan.summary.children };
        await this.auditService.record(transaction, {
          actor: BY_SYSTEM,
          action: 'lesson.records_deleted',
          targetId: `${plan.summary.bookId}/${plan.summary.item}`,
          familyId: null,
          details,
        });
      }
      return plans.map((plan) => plan.summary);
    });
    return { deleted };
  }
}
