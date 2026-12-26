import { Injectable } from '@nestjs/common';
import type { BookFile, ItemFile } from '@thinklet/contracts';
import {
  checkContent,
  COMPONENT_INDEX,
  formatProblem,
  gradeNotices,
  itemFilePath,
  type CheckedBook,
  type CheckedItem,
  type ContentProblem,
  type GradeCheckBook,
  type GradeNotice,
} from '@thinklet/engine';
import { StorageService } from '../../infrastructure/storage/storage.service.js';
import {
  ContentImportRepository,
  type BookForContentImport,
  type LessonItemRow,
  type LessonUnitRow,
  type RecordedChildren,
} from './content-import.repository.js';
import {
  CONTENT_PARSERS,
  hashItemContent,
  readBucketContent,
  type BucketContent,
} from './content-reader.js';

/** A removed item or practice part that still has child study records. */
export interface MissingItemRecord {
  readonly bookId: string;
  readonly item: string;
  /** Present when the practice still exists and only this part was removed; omitted when the whole item was removed. */
  readonly part?: string;
  /** Distinct children with records on this item or part. */
  readonly children: number;
}

/** What one content import wrote, plus non-fatal workflow grade notices. */
export interface ContentImportSummary {
  readonly books: number;
  readonly units: number;
  readonly items: number;
  readonly gradeNotices: readonly GradeNotice[];
}

/** Validated and hashed content ready to commit inside one database transaction. */
export interface PreparedContentImport {
  readonly checkedBooks: readonly CheckedBook[];
  readonly units: readonly LessonUnitRow[];
  readonly items: readonly LessonItemRow[];
  readonly gradeNotices: readonly GradeNotice[];
}

/** Formats one missing-record entry as a single readable line. */
export function formatMissingRecord(record: MissingItemRecord): string {
  if (record.part === undefined) {
    return `书 ${record.bookId} 的题目 ${record.item} 在新内容里没有了，还有 ${record.children} 个孩子的学习记录`;
  }
  return `书 ${record.bookId} 的题目 ${record.item} 的小题 ${record.part} 在新内容里没有了，还有 ${record.children} 个孩子的学习记录`;
}

/**
 * The content import refused before changing the database because some
 * content files failed validation or removing items/parts would orphan
 * existing child records. Names only books, content files, items and counts.
 */
export class ContentImportError extends Error {
  override readonly name = 'ContentImportError';

  constructor(
    message: string,
    readonly problems: readonly ContentProblem[] = [],
    readonly missingRecords: readonly MissingItemRecord[] = [],
  ) {
    super(message);
  }

  static forProblems(problems: readonly ContentProblem[]): ContentImportError {
    const message = [
      `Content import failed: ${problems.length} problem(s) found; nothing was changed.`,
      ...problems.map((problem) => `- ${formatProblem(problem)}`),
    ].join('\n');
    return new ContentImportError(message, problems, []);
  }

  static forMissingRecords(records: readonly MissingItemRecord[]): ContentImportError {
    const message = [
      `Content import refused: ${records.length} removed item(s) or part(s) still have child records; nothing was changed.`,
      ...records.map((record) => `- ${formatMissingRecord(record)}`),
    ].join('\n');
    return new ContentImportError(message, [], records);
  }
}

/** An item present in the new content, with its kind and valid practice part tags. */
export interface AllowedItem {
  readonly kind: CheckedItem['kind'];
  readonly parts: ReadonlySet<string>;
}

/** Map of book id to item name to allowed item specification. */
export type AllowedByBook = Map<string, Map<string, AllowedItem>>;

/** One child study record whose book, item, item kind, or practice part is absent from the allowed content. */
export type OrphanedRecord =
  | {
      readonly kind: 'lecture-view';
      readonly bookId: string;
      readonly item: string;
      readonly childId: string;
    }
  | {
      readonly kind: 'study-session';
      readonly bookId: string;
      readonly item: string;
      readonly childId: string;
    }
  | {
      readonly kind: 'practice-item';
      readonly bookId: string;
      readonly item: string;
      readonly childId: string;
    }
  | {
      readonly kind: 'practice-part';
      readonly bookId: string;
      readonly item: string;
      readonly part: string;
      readonly childId: string;
    };

interface MissingBucket {
  readonly bookId: string;
  readonly item: string;
  readonly part?: string;
  readonly children: Set<string>;
}

/** Indexes every item present in the new content by book id and item name. */
function allowedItemsByBook(checkedBooks: readonly CheckedBook[]): AllowedByBook {
  const byBook: AllowedByBook = new Map();
  for (const book of checkedBooks) {
    const items = new Map<string, AllowedItem>();
    for (const unit of book.units) {
      items.set(unit.lecture.name, { kind: 'lecture', parts: new Set() });
      for (const practice of unit.practices) {
        items.set(practice.name, { kind: 'practice', parts: new Set(practice.parts) });
      }
    }
    byBook.set(book.id, items);
  }
  return byBook;
}

function visitOrphanedPracticeResults(
  allowed: AllowedByBook,
  rows: RecordedChildren['practiceResults'],
  visit: (record: OrphanedRecord) => void,
): void {
  for (const row of rows) {
    const found = allowed.get(row.bookId)?.get(row.item);
    if (found?.kind !== 'practice') {
      visit({ kind: 'practice-item', bookId: row.bookId, item: row.item, childId: row.childId });
    } else if (!found.parts.has(row.part)) {
      visit({
        kind: 'practice-part',
        bookId: row.bookId,
        item: row.item,
        part: row.part,
        childId: row.childId,
      });
    }
  }
}

/**
 * Visits every child study record whose book, item, item kind, or practice part
 * is absent from `allowed`.
 */
export function forEachOrphanedRecord(
  allowed: AllowedByBook,
  recorded: RecordedChildren,
  visit: (record: OrphanedRecord) => void,
): void {
  for (const row of recorded.lectureViews) {
    if (allowed.get(row.bookId)?.get(row.item)?.kind !== 'lecture') {
      visit({ kind: 'lecture-view', bookId: row.bookId, item: row.item, childId: row.childId });
    }
  }
  for (const row of recorded.studySessions) {
    if (allowed.get(row.bookId)?.get(row.item) === undefined) {
      visit({ kind: 'study-session', bookId: row.bookId, item: row.item, childId: row.childId });
    }
  }
  visitOrphanedPracticeResults(allowed, recorded.practiceResults, visit);
}

/** Adds `childId` into the bucket for `(bookId, item, part?)`. */
function recordChild(
  buckets: Map<string, MissingBucket>,
  target: { bookId: string; item: string; part?: string },
  childId: string,
): void {
  const key =
    target.part === undefined
      ? `${target.bookId}\0${target.item}`
      : `${target.bookId}\0${target.item}\0${target.part}`;
  const existing = buckets.get(key);
  if (existing !== undefined) {
    existing.children.add(childId);
    return;
  }
  buckets.set(key, { ...target, children: new Set([childId]) });
}

/** Sorts missing-record entries deterministically by book, item and optional part. */
function compareMissing(left: MissingItemRecord, right: MissingItemRecord): number {
  const byBook = left.bookId.localeCompare(right.bookId, 'en');
  if (byBook !== 0) return byBook;
  const byItem = left.item.localeCompare(right.item, 'en');
  if (byItem !== 0) return byItem;
  return (left.part ?? '').localeCompare(right.part ?? '', 'en');
}

/**
 * Compares existing child records against an indexed set of allowed items
 * and reports every removed item or practice part with distinct child counts.
 */
export function findMissingRecordsFromAllowed(
  allowed: AllowedByBook,
  recorded: RecordedChildren,
): MissingItemRecord[] {
  const buckets = new Map<string, MissingBucket>();

  forEachOrphanedRecord(allowed, recorded, (record) => {
    const target =
      record.kind === 'practice-part'
        ? { bookId: record.bookId, item: record.item, part: record.part }
        : { bookId: record.bookId, item: record.item };
    recordChild(buckets, target, record.childId);
  });

  return [...buckets.values()]
    .map(({ bookId, item, part, children }) =>
      part === undefined
        ? { bookId, item, children: children.size }
        : { bookId, item, part, children: children.size },
    )
    .sort(compareMissing);
}

/**
 * Compares existing child records against the new content and reports every
 * removed item or removed practice part that still has child records, with
 * distinct child counts.
 */
export function findMissingItemRecords(
  checkedBooks: readonly CheckedBook[],
  recorded: RecordedChildren,
): MissingItemRecord[] {
  return findMissingRecordsFromAllowed(allowedItemsByBook(checkedBooks), recorded);
}

/** Key combining book id and item name in the item hash map. */
export function itemHashKey(bookId: string, itemName: string): string {
  return `${bookId}\0${itemName}`;
}

/** Builds the `lesson_units` and `lesson_items` rows for all validated books. */
export function buildLessonRows(
  checkedBooks: readonly CheckedBook[],
  hashes: ReadonlyMap<string, string>,
): { units: LessonUnitRow[]; items: LessonItemRow[] } {
  const units: LessonUnitRow[] = [];
  const items: LessonItemRow[] = [];
  for (const book of checkedBooks) {
    book.units.forEach((unit, unitIndex) => {
      const unitNumber = unitIndex + 1;
      units.push({ bookId: book.id, number: unitNumber, title: unit.title, free: unit.free });
      const unitItems = [unit.lecture, ...unit.practices];
      unitItems.forEach((item, position) => {
        const sha256 = hashes.get(itemHashKey(book.id, item.name));
        if (sha256 === undefined) {
          throw new Error(`Missing content hash for ${book.id}/${item.name}`);
        }
        items.push({
          bookId: book.id,
          name: item.name,
          unit: unitNumber,
          position,
          kind: item.kind,
          parts: item.kind === 'practice' ? [...item.parts] : [],
          components: [...item.components],
          sha256,
        });
      });
    });
  }
  return { units, items };
}

/** Collects non-fatal notices for items whose workflow grade range omits their book's teaching grade. */
export function collectGradeNotices(
  checkedBooks: readonly GradeCheckBook[],
  books: readonly BookForContentImport[],
  levels: Readonly<Record<string, number>>,
): GradeNotice[] {
  const teachingByBook = new Map(books.map((book) => [book.id, book.teachingGradeId]));
  return checkedBooks.flatMap((checkedBook) => {
    const teaching = teachingByBook.get(checkedBook.id);
    return teaching === undefined ? [] : gradeNotices(checkedBook, teaching, levels);
  });
}

/** Reads an already-validated document value out of `BucketContent`. */
function validatedDocument(bucket: BucketContent, path: string): unknown {
  const { documents } = bucket.content;
  const document = Object.hasOwn(documents, path) ? documents[path] : undefined;
  if (document === undefined || 'error' in document) {
    throw new Error(`Validated document ${path} is unavailable`);
  }
  return document.value;
}

/**
 * Validates and imports lesson content from object storage into `lesson_units`
 * and `lesson_items` (decision 0047).
 */
@Injectable()
export class ContentImportService {
  constructor(
    private readonly repository: ContentImportRepository,
    private readonly storage: StorageService,
  ) {}

  /**
   * Reads object storage for every book in `books`, validates all content,
   * verifies no removed item or part still has child records, and computes
   * every item's content hash without writing to the database.
   */
  async prepareImport(): Promise<PreparedContentImport> {
    const [books, levels] = await Promise.all([
      this.repository.listBooks(),
      this.repository.listGradeLevels(),
    ]);
    const bucket = await readBucketContent(this.storage, new Set(books.map((book) => book.id)));
    const report = checkContent({
      content: bucket.content,
      components: COMPONENT_INDEX,
      parsers: CONTENT_PARSERS,
    });
    if (report.problems.length > 0) {
      throw ContentImportError.forProblems(report.problems);
    }
    const missing = findMissingItemRecords(
      report.books,
      await this.repository.listRecordedChildren(),
    );
    if (missing.length > 0) {
      throw ContentImportError.forMissingRecords(missing);
    }
    const hashes = await this.computeHashes(report.books, bucket);
    const { units, items } = buildLessonRows(report.books, hashes);
    return {
      checkedBooks: report.books,
      units,
      items,
      gradeNotices: collectGradeNotices(report.books, books, levels),
    };
  }

  /** Writes a prepared import in one transaction after re-verifying child records. */
  async commitImport(prepared: PreparedContentImport): Promise<ContentImportSummary> {
    await this.repository.replaceAll(prepared.units, prepared.items, (recorded) => {
      const missing = findMissingItemRecords(prepared.checkedBooks, recorded);
      if (missing.length > 0) {
        throw ContentImportError.forMissingRecords(missing);
      }
    });
    return {
      books: prepared.checkedBooks.length,
      units: prepared.units.length,
      items: prepared.items.length,
      gradeNotices: prepared.gradeNotices,
    };
  }

  /** Prepares and commits the lesson content import in one call. */
  async importContent(): Promise<ContentImportSummary> {
    return this.commitImport(await this.prepareImport());
  }

  private async computeHashes(
    checkedBooks: readonly CheckedBook[],
    bucket: BucketContent,
  ): Promise<Map<string, string>> {
    const hashes = new Map<string, string>();
    for (const checkedBook of checkedBooks) {
      const book = validatedDocument(bucket, `books/${checkedBook.id}/book.yaml`) as BookFile;
      const checkedItems = checkedBook.units.flatMap((unit) => [unit.lecture, ...unit.practices]);
      const computed = await Promise.all(
        checkedItems.map(async (checkedItem) => {
          const item = validatedDocument(
            bucket,
            `books/${checkedBook.id}/${itemFilePath(checkedItem.name)}`,
          ) as ItemFile;
          const hash = await hashItemContent({
            bookId: checkedBook.id,
            itemName: checkedItem.name,
            item,
            book,
            bucket,
            storage: this.storage,
          });
          return [itemHashKey(checkedBook.id, checkedItem.name), hash] as const;
        }),
      );
      for (const [key, hash] of computed) {
        hashes.set(key, hash);
      }
    }
    return hashes;
  }
}
