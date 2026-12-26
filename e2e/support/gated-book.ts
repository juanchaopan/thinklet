import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  lessonContentDirectory,
  uploadLessonContent,
} from '../../apps/api/test/support/lesson-content.ts';
import type { BucketAccess } from '../../apps/api/test/support/sample-covers.ts';
import { LESSON_BOOK } from './books.ts';

/**
 * Sample book seeded with gated lesson content in the E2E environment:
 * unit 1 is free (`free: true`) and unit 2 requires family unlock
 * (`free: false`). Using a dedicated sample book keeps `abrsm-theory-grade-5`
 * and its existing lesson tests untouched while also providing a real cover.
 */
export const GATED_BOOK = { id: 'pizza-fractions', title: '分披萨学分数' } as const;

/** Unit headings imported for `GATED_BOOK`. */
export const GATED_UNITS = {
  free: '第 1 单元 · 基础节拍',
  locked: '第 2 单元 · 基础音高',
} as const;

/** Item names imported for `GATED_BOOK`. */
export const GATED_ITEMS = {
  freeLecture: 'rhythm-intro',
  freePractice1: 'rhythm-practice-1',
  lockedLecture: 'pitch-intro',
  lockedPractice1: 'pitch-practice-1',
} as const;

const GATED_BOOK_YAML = [
  'shared:',
  '  glossary: shared/glossary.yaml',
  'units:',
  '  - free: true',
  '    lecture: rhythm-intro',
  '    practices:',
  '      - rhythm-practice-1',
  '      - rhythm-practice-2',
  '  - free: false',
  '    lecture: pitch-intro',
  '    practices:',
  '      - pitch-practice-1',
  '',
].join('\n');

/**
 * Clones the fixed lesson book directory under `GATED_BOOK.id` with unit 1
 * free and unit 2 locked, then uploads only that book's objects into storage
 * so `rebuild` imports it alongside its existing sample cover.
 */
export async function uploadGatedLessonBook(storage: BucketAccess): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'thinklet-e2e-gated-book-'));
  try {
    const sourceBook = join(lessonContentDirectory, 'books', LESSON_BOOK.id);
    const targetBook = join(dir, 'books', GATED_BOOK.id);
    cpSync(sourceBook, targetBook, { recursive: true });
    writeFileSync(join(targetBook, 'book.yaml'), GATED_BOOK_YAML, 'utf8');
    await uploadLessonContent(storage, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
