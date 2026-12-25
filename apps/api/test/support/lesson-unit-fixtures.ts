import { HttpStatus } from '@nestjs/common';
import {
  THEME_CONSTANT_NAMES,
  type ItemFile,
  type ThemeFile,
  type WorkflowFile,
} from '@thinklet/contracts';
import { ApiError } from '../../src/infrastructure/errors/api-error.js';
import type { BookAccessService } from '../../src/modules/book/book-access.service.js';
import { LessonAccessService } from '../../src/modules/lesson/lesson-access.service.js';
import type {
  LessonContentLoader,
  LoadedLessonItem,
} from '../../src/modules/lesson/lesson-content-loader.js';
import type {
  LessonItemWithUnitRecord,
  LessonRepository,
} from '../../src/modules/lesson/lesson.repository.js';
import type { BookUnlockAccessService } from '../../src/modules/unlock/book-unlock-access.service.js';

export const TEST_BOOK_ID = 'abrsm-theory-grade-5';
export const TEST_FAMILY_ID = 'family-1';
export const TEST_CHILD_ID = 'child-1';
export const TEST_ITEM_HASH = 'c'.repeat(64);

/** Minimal valid theme for lesson service unit tests. */
export const testTheme: ThemeFile = {
  summary: '暖纸',
  constants: Object.fromEntries(
    THEME_CONSTANT_NAMES.map((name) => [name, '#ffffff']),
  ) as ThemeFile['constants'],
};

/** Minimal valid practice workflow declaring both single-point `answer` and multi-point `points`. */
export const testPracticeWorkflow: WorkflowFile = {
  summary: '单元测试练习流程',
  grades: { from: 'grade-4', to: 'grade-8' },
  controls: { answer: { needs: ['answer'] } },
  layouts: {
    page: { variants: [{ columns: ['1fr'], rows: ['1fr'], areas: ['work'] }] },
  },
  scenes: {
    page: {
      layout: 'page',
      answer: { control: 'answer', accept: '$part.answer', points: '$part.points' },
    },
  },
  sequence: [{ for: '$parts', as: 'part', segment: '$part.tag', sequence: ['page'] }],
  params: {
    title: { type: 'text', required: true },
    parts: {
      type: 'list',
      required: true,
      each: {
        tag: { type: 'text', required: true },
        points: {
          type: 'list',
          each: {
            answer: { type: 'answers', required: true },
            item: {},
          },
        },
        answer: { type: 'answers' },
      },
    },
  },
};

/** Minimal practice item with one single-point part `(a)` and one multi-point part `(b)`. */
export const testPracticeItem: ItemFile = {
  workflow: 'sample-practice',
  theme: 'warm-paper',
  params: {
    title: '拍号选择',
    parts: [
      { tag: '(a)', answer: ['3/4'] },
      {
        tag: '(b)',
        points: [
          { item: 'top', answer: ['6'] },
          { item: 'bottom', answer: ['8'] },
        ],
      },
    ],
  },
};

/** Minimal lecture workflow and item keeping an interactive `answer` parameter. */
export const testLectureWorkflow: WorkflowFile = {
  ...testPracticeWorkflow,
  params: {
    title: { type: 'text', required: true },
    answer: { type: 'answers', required: true },
  },
  scenes: { page: { layout: 'page' } },
  sequence: ['page'],
};

export const testLectureItem: ItemFile = {
  workflow: 'sample-lecture',
  theme: 'warm-paper',
  params: { title: '基础节拍', answer: ['4/4'] },
};

/** Builds a `LessonItemWithUnitRecord` stub for unit tests. */
export function lessonItemRow(
  kind: 'lecture' | 'practice',
  unitFree = true,
): LessonItemWithUnitRecord {
  return {
    bookId: TEST_BOOK_ID,
    name: kind === 'practice' ? 'rhythm-practice-1' : 'rhythm-intro',
    unit: unitFree ? 1 : 2,
    position: kind === 'practice' ? 1 : 0,
    kind,
    parts: kind === 'practice' ? ['(a)', '(b)'] : [],
    components: ['choice'],
    sha256: TEST_ITEM_HASH,
    unitFree,
  };
}

/** Builds a `LessonContentLoader` double resolving to the provided payload (or practice fixture). */
export function stubLessonLoader(
  options: { loaded?: LoadedLessonItem | undefined } = {},
): LessonContentLoader {
  const payload =
    'loaded' in options
      ? options.loaded
      : { item: testPracticeItem, workflow: testPracticeWorkflow, theme: testTheme };
  return { load: vi.fn(() => Promise.resolve(payload)) } as unknown as LessonContentLoader;
}

/** Builds a `BookAccessService` double for lesson service unit tests. */
export function stubBookAccess(
  options: {
    access?: { status: 'active' | 'inactive'; acquired: boolean } | undefined;
    assignment?: { familyId: string } | undefined;
  } = {},
): BookAccessService {
  return {
    findFamilyBookAccess: vi.fn(() =>
      Promise.resolve('access' in options ? options.access : { status: 'active', acquired: true }),
    ),
    findChildAssignment: vi.fn(() =>
      Promise.resolve('assignment' in options ? options.assignment : { familyId: TEST_FAMILY_ID }),
    ),
  } as unknown as BookAccessService;
}

/** Builds a `BookUnlockAccessService` double enforcing `unit_locked` on paid units when not unlocked. */
export function stubBookUnlockAccess(unlocked = false): BookUnlockAccessService {
  return {
    isBookUnlocked: vi.fn(() => Promise.resolve(unlocked)),
    assertUnitAccessible: vi.fn((_familyId: string, _bookId: string, unitFree: boolean) => {
      if (!unitFree && !unlocked) {
        return Promise.reject(new ApiError('unit_locked', HttpStatus.FORBIDDEN));
      }
      return Promise.resolve();
    }),
  } as unknown as BookUnlockAccessService;
}

/** Builds a real `LessonAccessService` wired with repository, book-access, and unlock-access doubles. */
export function stubLessonAccess(
  options: {
    access?: { status: 'active' | 'inactive'; acquired: boolean } | undefined;
    assignment?: { familyId: string } | undefined;
    row?: LessonItemWithUnitRecord | undefined;
    unlocked?: boolean;
  } = {},
): LessonAccessService {
  const repository = {
    findItem: vi.fn(() =>
      Promise.resolve('row' in options ? options.row : lessonItemRow('practice')),
    ),
  };
  return new LessonAccessService(
    repository as unknown as LessonRepository,
    stubBookAccess(options),
    stubBookUnlockAccess(options.unlocked ?? false),
  );
}
