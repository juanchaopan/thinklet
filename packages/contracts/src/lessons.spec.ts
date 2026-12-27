import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { toFieldErrors } from './errors.js';
import {
  bookContentsResponseSchema,
  contentHashSchema,
  lessonItemResponseSchema,
  practiceSubmissionRequestSchema,
  practiceSubmissionResponseSchema,
  recordsItemsSchema,
  studySessionResponseSchema,
  updateStudySessionRequestSchema,
} from './lessons.js';
import { THEME_CONSTANT_NAMES } from './theme-constants.js';

const HASH = 'a'.repeat(64);
const SESSION_ID = '5d1e7f3a-9b2c-4d4e-a6f8-1a2b3c4d5e6f';

function fieldErrorsOf(schema: z.ZodType, value: unknown) {
  const result = schema.safeParse(value);
  return result.success ? [] : toFieldErrors(result.error);
}

const themeConstants = Object.fromEntries(THEME_CONSTANT_NAMES.map((name) => [name, '#ffffff']));

const sampleLessonItemResponse = {
  item: {
    workflow: 'sample-practice',
    theme: 'warm-paper',
    components: { answer: 'choice' },
    params: { title: '拍号选择' },
  },
  workflow: {
    summary: '练习流程',
    grades: { from: 'grade-4', to: 'grade-8' },
    params: { title: { type: 'text', required: true } },
    controls: { answer: { needs: ['answer'] } },
    layouts: {
      page: {
        variants: [{ columns: ['1fr'], rows: ['1fr'], areas: ['work'] }],
      },
    },
    scenes: {
      page: { layout: 'page' },
    },
    sequence: ['page'],
  },
  theme: {
    summary: '暖纸',
    constants: themeConstants,
  },
  files: '/api/books/abrsm-theory-grade-5/items/rhythm-practice-1/files/',
};

describe('contentHashSchema', () => {
  it('accepts a 64-character lowercase hex digest and rejects anything else', () => {
    expect(contentHashSchema.safeParse(HASH).success).toBe(true);
    for (const bad of ['A'.repeat(64), 'a'.repeat(63), 'g'.repeat(64), '']) {
      expect(contentHashSchema.safeParse(bad).success, bad).toBe(false);
    }
  });
});

describe('bookContentsResponseSchema', () => {
  it('accepts units with lectures, practices and unlock flags including submitted and part results', () => {
    const body = {
      unlocked: false,
      units: [
        {
          number: 1,
          title: '判断拍号',
          free: true,
          locked: false,
          items: [
            { name: 'time-signatures', kind: 'lecture', v: HASH, watched: true },
            {
              name: 'time-signatures-practice-1',
              kind: 'practice',
              v: HASH,
              submitted: true,
              parts: [
                { tag: '(a)', result: 'right' },
                { tag: '(b)', result: 'wrong' },
                { tag: '(c)', result: 'none' },
              ],
            },
          ],
        },
        {
          number: 2,
          title: '复拍子',
          free: false,
          locked: true,
          items: [{ name: 'compound-time', kind: 'lecture', v: HASH, watched: false }],
        },
      ],
      components: ['piano', 'sound'],
    };

    expect(bookContentsResponseSchema.parse(body)).toEqual(body);
  });

  it('accepts a book without content yet', () => {
    expect(bookContentsResponseSchema.parse({ unlocked: true, units: [], components: [] })).toEqual(
      {
        unlocked: true,
        units: [],
        components: [],
      },
    );
  });

  it('rejects missing unlock flags, a practice missing submitted or unknown fields', () => {
    const missingUnlocked = { units: [], components: [] };
    const missingUnitFlags = {
      unlocked: true,
      units: [
        {
          number: 1,
          title: '判断拍号',
          items: [{ name: 'lecture-1', kind: 'lecture', v: HASH, watched: false }],
        },
      ],
      components: [],
    };
    const missingSubmitted = {
      unlocked: true,
      units: [
        {
          number: 1,
          title: '判断拍号',
          free: true,
          locked: false,
          items: [
            {
              name: 'practice-1',
              kind: 'practice',
              v: HASH,
              parts: [{ tag: 'a', result: 'none' }],
            },
          ],
        },
      ],
      components: [],
    };
    const extraOnLecture = {
      unlocked: true,
      units: [
        {
          number: 1,
          title: '判断拍号',
          free: true,
          locked: false,
          items: [{ name: 'lecture-1', kind: 'lecture', v: HASH, watched: false, submitted: true }],
        },
      ],
      components: [],
    };

    expect(bookContentsResponseSchema.safeParse(missingUnlocked).success).toBe(false);
    expect(bookContentsResponseSchema.safeParse(missingUnitFlags).success).toBe(false);
    expect(bookContentsResponseSchema.safeParse(missingSubmitted).success).toBe(false);
    expect(bookContentsResponseSchema.safeParse(extraOnLecture).success).toBe(false);
  });
});

describe('lessonItemResponseSchema', () => {
  it('accepts a resolved item with its workflow, theme and files prefix', () => {
    expect(lessonItemResponseSchema.parse(sampleLessonItemResponse)).toEqual(
      sampleLessonItemResponse,
    );
  });

  it('rejects a missing files prefix or unknown keys', () => {
    expect(
      lessonItemResponseSchema.safeParse({ ...sampleLessonItemResponse, files: '' }).success,
    ).toBe(false);
    expect(
      lessonItemResponseSchema.safeParse({ ...sampleLessonItemResponse, extra: true }).success,
    ).toBe(false);
  });
});

describe('practiceSubmissionRequestSchema', () => {
  it('accepts scalar and unordered scalar-array answers including empty-string keys and empty hand-ins', () => {
    expect(practiceSubmissionRequestSchema.parse({ answers: {} })).toEqual({ answers: {} });
    expect(
      practiceSubmissionRequestSchema.parse({
        answers: { '': '3/4', '1': 4, ok: true, roots: ['11', '13'], nums: [2, 5], empty: [] },
      }),
    ).toEqual({
      answers: { '': '3/4', '1': 4, ok: true, roots: ['11', '13'], nums: [2, 5], empty: [] },
    });
  });

  it('rejects missing answers, invalid answer values, non-scalar array elements and extra keys', () => {
    expect(fieldErrorsOf(practiceSubmissionRequestSchema, {})).toEqual([
      { path: 'answers', code: 'required' },
    ]);
    expect(fieldErrorsOf(practiceSubmissionRequestSchema, { answers: { a: null } })).toEqual([
      { path: 'answers.a', code: 'invalid' },
    ]);
    expect(
      fieldErrorsOf(practiceSubmissionRequestSchema, { answers: { a: { nested: 1 } } }),
    ).toEqual([{ path: 'answers.a', code: 'invalid' }]);
    expect(fieldErrorsOf(practiceSubmissionRequestSchema, { answers: { a: [null] } })).toEqual([
      { path: 'answers.a', code: 'invalid' },
    ]);
    expect(fieldErrorsOf(practiceSubmissionRequestSchema, { answers: { a: [['3/4']] } })).toEqual([
      { path: 'answers.a', code: 'invalid' },
    ]);
    expect(fieldErrorsOf(practiceSubmissionRequestSchema, { answers: {}, extra: 1 })).toEqual([
      { path: '', code: 'invalid' },
    ]);
  });

  it('enforces size bounds on answer strings, arrays, keys and entry counts', () => {
    const maxAnswers = Object.fromEntries(
      Array.from({ length: 64 }, (_, index) => [`p${index}`, 'a'.repeat(256)]),
    );
    expect(practiceSubmissionRequestSchema.safeParse({ answers: maxAnswers }).success).toBe(true);
    expect(
      practiceSubmissionRequestSchema.safeParse({
        answers: { ['k'.repeat(128)]: Array.from({ length: 64 }, (_, index) => String(index)) },
      }).success,
    ).toBe(true);

    expect(
      fieldErrorsOf(practiceSubmissionRequestSchema, { answers: { a: 'x'.repeat(257) } }),
    ).toEqual([{ path: 'answers.a', code: 'invalid' }]);
    expect(
      fieldErrorsOf(practiceSubmissionRequestSchema, {
        answers: { a: Array.from({ length: 65 }, (_, index) => String(index)) },
      }),
    ).toEqual([{ path: 'answers.a', code: 'invalid' }]);
    const longKey = 'k'.repeat(129);
    expect(fieldErrorsOf(practiceSubmissionRequestSchema, { answers: { [longKey]: '1' } })).toEqual(
      [{ path: `answers.${longKey}`, code: 'invalid' }],
    );
    const tooManyEntries = Object.fromEntries(
      Array.from({ length: 65 }, (_, index) => [`p${index}`, '1']),
    );
    expect(fieldErrorsOf(practiceSubmissionRequestSchema, { answers: tooManyEntries })).toEqual([
      { path: 'answers', code: 'too_long' },
    ]);
  });
});

describe('practiceSubmissionResponseSchema', () => {
  it('accepts scored points with scalar, set array and nullable correct answers', () => {
    const body = {
      result: 'wrong',
      points: [
        { id: '1', right: true, correct: '6/8' },
        { id: '2', right: false, correct: ['11', '13'] },
        { id: '3', right: false, correct: null },
      ],
    };

    expect(practiceSubmissionResponseSchema.parse(body)).toEqual(body);
  });

  it('rejects unknown result values and non-string correct array entries', () => {
    expect(
      practiceSubmissionResponseSchema.safeParse({ result: 'partial', points: [] }).success,
    ).toBe(false);
    expect(
      practiceSubmissionResponseSchema.safeParse({
        result: 'wrong',
        points: [{ id: '1', right: false, correct: [11, 13] }],
      }).success,
    ).toBe(false);
  });
});

describe('studySessionResponseSchema', () => {
  it('accepts a UUID session id and rejects non-UUIDs', () => {
    expect(studySessionResponseSchema.parse({ id: SESSION_ID })).toEqual({ id: SESSION_ID });
    expect(studySessionResponseSchema.safeParse({ id: 'session-1' }).success).toBe(false);
  });
});

describe('updateStudySessionRequestSchema', () => {
  it('accepts zero and positive integer seconds', () => {
    expect(updateStudySessionRequestSchema.parse({ seconds: 0 })).toEqual({ seconds: 0 });
    expect(updateStudySessionRequestSchema.parse({ seconds: 125 })).toEqual({ seconds: 125 });
  });

  it('rejects missing, negative, fractional, non-numeric or out-of-range seconds', () => {
    expect(fieldErrorsOf(updateStudySessionRequestSchema, {})).toEqual([
      { path: 'seconds', code: 'required' },
    ]);
    for (const seconds of [-1, 1.5, '12', 3_000_000_000]) {
      expect(fieldErrorsOf(updateStudySessionRequestSchema, { seconds })).toEqual([
        { path: 'seconds', code: 'invalid' },
      ]);
    }
    expect(fieldErrorsOf(updateStudySessionRequestSchema, { seconds: 10, extra: true })).toEqual([
      { path: '', code: 'invalid' },
    ]);
  });
});

describe('recordsItemsSchema', () => {
  it('accepts workflows with grade ranges and books with lectures and practices', () => {
    const payload = {
      workflows: {
        'wf-a': { from: 'grade-2', to: 'grade-5' },
        'wf-b': { from: 'grade-1', to: 'grade-3' },
      },
      books: [
        {
          id: 'book-alpha',
          items: [
            { name: 'unit-1-talk', kind: 'lecture', workflow: 'wf-a' },
            { name: 'unit-1-quiz', kind: 'practice', workflow: 'wf-b', parts: ['1', '2'] },
          ],
        },
      ],
    };

    expect(recordsItemsSchema.parse(payload)).toEqual(payload);
  });

  it('rejects an item referencing a workflow absent from workflows', () => {
    const result = recordsItemsSchema.safeParse({
      workflows: {},
      books: [
        {
          id: 'book-alpha',
          items: [{ name: 'unit-1-talk', kind: 'lecture', workflow: 'missing-wf' }],
        },
      ],
    });

    expect(result.success).toBe(false);
  });
});
