import { Injectable } from '@nestjs/common';
import type {
  BookContentItem,
  BookContentsResponse,
  PracticePartResult,
} from '@thinklet/contracts';
import { BookAccessService } from '../book/book-access.service.js';
import { BookUnlockAccessService } from '../unlock/book-unlock-access.service.js';
import { sortPaths } from './content-reader.js';
import { lessonBookNotFound, lessonChildNotFound } from './lesson-errors.js';
import {
  LessonRepository,
  type LessonItemRecord,
  type LessonUnitRecord,
  type PracticeResultRecord,
} from './lesson.repository.js';

/** A child's stored progress on one book, used to annotate the book's contents. */
export interface ChildBookProgress {
  readonly watchedItems: readonly string[];
  readonly practiceResults: readonly PracticeResultRecord[];
}

interface ProgressIndex {
  readonly watched: ReadonlySet<string>;
  readonly submittedPractices: ReadonlySet<string>;
  readonly results: ReadonlyMap<string, PracticePartResult>;
}

function resultKey(item: string, part: string): string {
  return `${item}\0${part}`;
}

function indexProgress(progress?: ChildBookProgress): ProgressIndex {
  const submittedPractices = new Set<string>();
  const results = new Map<string, PracticePartResult>();
  for (const row of progress?.practiceResults ?? []) {
    submittedPractices.add(row.item);
    results.set(resultKey(row.item, row.part), row.result);
  }
  return { watched: new Set(progress?.watchedItems ?? []), submittedPractices, results };
}

function toContentItem(item: LessonItemRecord, progress: ProgressIndex): BookContentItem {
  if (item.kind === 'lecture') {
    return {
      name: item.name,
      kind: 'lecture',
      v: item.sha256,
      watched: progress.watched.has(item.name),
    };
  }
  return {
    name: item.name,
    kind: 'practice',
    v: item.sha256,
    submitted: progress.submittedPractices.has(item.name),
    parts: item.parts.map((tag) => ({
      tag,
      result: progress.results.get(resultKey(item.name, tag)) ?? 'none',
    })),
  };
}

/**
 * Combines a book's units and items with optional child progress into the
 * `contents` payload. Without progress (parent view with no `?child=`),
 * lectures are unwatched, practices have `submitted: false`, and every
 * practice part is `none`.
 */
export function buildBookContents(
  units: readonly LessonUnitRecord[],
  items: readonly LessonItemRecord[],
  unlocked: boolean,
  progress?: ChildBookProgress,
): BookContentsResponse {
  const indexed = indexProgress(progress);
  const itemsByUnit = new Map<number, BookContentItem[]>();
  const componentSet = new Set<string>();

  for (const item of items) {
    for (const component of item.components) {
      componentSet.add(component);
    }
    const bucket = itemsByUnit.get(item.unit) ?? [];
    bucket.push(toContentItem(item, indexed));
    itemsByUnit.set(item.unit, bucket);
  }

  return {
    unlocked,
    units: units.map((unit) => ({
      number: unit.number,
      title: unit.title,
      free: unit.free,
      locked: !unit.free && !unlocked,
      items: itemsByUnit.get(unit.number) ?? [],
    })),
    components: sortPaths([...componentSet]),
  };
}

/**
 * Serves a book's table of contents (units, items, components and optional
 * per-child progress) for both parent book pages and child book pages
 * (`.docs/design/interfaces.md`, "书的目录").
 */
@Injectable()
export class LessonContentsService {
  constructor(
    private readonly repository: LessonRepository,
    private readonly bookAccess: BookAccessService,
    private readonly unlockAccess: BookUnlockAccessService,
  ) {}

  /**
   * Book contents for a family member. An unacquired active book still
   * returns its contents (with empty progress), while an unacquired inactive
   * book or unknown book returns 404 `book_not_found`. When `childId` is
   * given, that child must currently read this book in this family, else
   * 404 `child_not_found`.
   */
  async familyContents(
    familyId: string,
    bookId: string,
    childId: string | undefined,
  ): Promise<BookContentsResponse> {
    const access = await this.bookAccess.findFamilyBookAccess(familyId, bookId);
    if (access === undefined || (access.status === 'inactive' && !access.acquired)) {
      throw lessonBookNotFound();
    }
    if (childId !== undefined) {
      const isReader = await this.bookAccess.isFamilyBookReader(familyId, bookId, childId);
      if (!isReader) {
        throw lessonChildNotFound();
      }
    }
    return this.loadContents(familyId, bookId, childId);
  }

  /** Book contents with the signed-in child's own progress; 404 `book_not_found` if not assigned. */
  async childContents(childId: string, bookId: string): Promise<BookContentsResponse> {
    const assignment = await this.bookAccess.findChildAssignment(childId, bookId);
    if (assignment === undefined) {
      throw lessonBookNotFound();
    }
    return this.loadContents(assignment.familyId, bookId, childId);
  }

  private async loadContents(
    familyId: string,
    bookId: string,
    childId: string | undefined,
  ): Promise<BookContentsResponse> {
    const [units, items, unlocked, watchedItems, practiceResults] = await Promise.all([
      this.repository.listUnits(bookId),
      this.repository.listItems(bookId),
      this.unlockAccess.isBookUnlocked(familyId, bookId),
      childId === undefined
        ? Promise.resolve(undefined)
        : this.repository.listWatchedItems(childId, bookId),
      childId === undefined
        ? Promise.resolve(undefined)
        : this.repository.listPracticeResults(childId, bookId),
    ]);
    const progress =
      watchedItems === undefined || practiceResults === undefined
        ? undefined
        : { watchedItems, practiceResults };
    return buildBookContents(units, items, unlocked, progress);
  }
}
