import * as z from 'zod';
import './runtime.js';
import {
  contentNameSchema,
  gradeIdSchema,
  itemFileSchema,
  themeFileSchema,
  workflowFileSchema,
} from './lesson-files.js';

/** A content SHA-256 hash carried in item and file URLs (`?v=<sha256>`). */
export const contentHashSchema = z
  .string({ error: 'invalid' })
  .regex(/^[0-9a-f]{64}$/, { error: 'invalid' });

/** How a practice part was scored: every point right, at least one answered wrong, or none answered. */
export const practicePartResultSchema = z.enum(['right', 'wrong', 'none']);

/** Progress of one part of a practice in a book's contents. */
export const practicePartProgressSchema = z.strictObject({
  tag: z.string().min(1),
  result: practicePartResultSchema,
});

/** A lecture in a book's contents, with its content hash and whether the child watched it to the end. */
export const lectureContentItemSchema = z.strictObject({
  name: contentNameSchema,
  kind: z.literal('lecture'),
  v: contentHashSchema,
  watched: z.boolean(),
});

/**
 * A practice in a book's contents. `submitted` is true when the child has
 * submitted at least one part (blank hand-ins included), since a part's
 * `result` is `none` both before any submission and after a blank one.
 */
export const practiceContentItemSchema = z.strictObject({
  name: contentNameSchema,
  kind: z.literal('practice'),
  v: contentHashSchema,
  submitted: z.boolean(),
  parts: z.array(practicePartProgressSchema),
});

/** One item in a unit: either a lecture or a practice. */
export const bookContentItemSchema = z.discriminatedUnion('kind', [
  lectureContentItemSchema,
  practiceContentItemSchema,
]);

/** One unit of a book, with its number, title, unlock flags and items in order. */
export const bookContentUnitSchema = z.strictObject({
  number: z.int().positive(),
  title: z.string(),
  free: z.boolean(),
  locked: z.boolean(),
  items: z.array(bookContentItemSchema),
});

/**
 * Response body of `GET /api/families/{familyId}/books/{bookId}/contents`
 * and `GET /api/child/books/{bookId}/contents`. `unlocked` reports whether
 * the family has unlocked the book; `components` lists every unique
 * component name used across the book's items, for credits on the parent
 * book page.
 */
export const bookContentsResponseSchema = z.strictObject({
  unlocked: z.boolean(),
  units: z.array(bookContentUnitSchema),
  components: z.array(contentNameSchema),
});

/**
 * Response body of `GET /api/families/{familyId}/books/{bookId}/items/{name}`
 * and `GET /api/child/books/{bookId}/items/{name}`: the resolved item, its
 * workflow and theme as JSON, and the URL prefix for the item's asset files.
 */
export const lessonItemResponseSchema = z.strictObject({
  item: itemFileSchema,
  workflow: workflowFileSchema,
  theme: themeFileSchema,
  files: z.string().min(1),
});

/** Upper bounds guarding practice submissions against oversized payloads and set allocations. */
const MAX_ANSWER_STRING_LENGTH = 256;
const MAX_ANSWER_ARRAY_ITEMS = 64;
const MAX_ANSWER_KEY_LENGTH = 128;
const MAX_ANSWER_ENTRIES = 64;

/** A plain scalar answer value for one answer point. */
const answerScalarSchema = z.union(
  [z.string().max(MAX_ANSWER_STRING_LENGTH), z.number(), z.boolean()],
  { error: 'invalid' },
);

/**
 * A child's answer to one answer point: a plain scalar, or an array of plain
 * scalars for unordered multi-selection and multi-solution set points (an
 * empty array counts as unanswered).
 */
export const answerValueSchema = z.union(
  [answerScalarSchema, z.array(answerScalarSchema).max(MAX_ANSWER_ARRAY_ITEMS)],
  { error: 'invalid' },
);

/**
 * Request body of `POST /api/child/books/{bookId}/items/{name}/parts/{tag}/submission`:
 * the child's answers by point id (unanswered points omitted).
 */
export const practiceSubmissionRequestSchema = z.strictObject({
  answers: z
    .record(z.string().max(MAX_ANSWER_KEY_LENGTH), answerValueSchema, {
      error: (issue) => (issue.input === undefined ? 'required' : 'invalid'),
    })
    .refine((record) => Object.keys(record).length <= MAX_ANSWER_ENTRIES, { error: 'too_long' }),
});

/**
 * One scored answer point returned after submitting a practice part: `correct`
 * is a string for scalar points, a string array (first accepted set) for
 * unordered set points, or `null` when no accepted answer is configured.
 */
export const scoredPointSchema = z.strictObject({
  id: z.string(),
  right: z.boolean(),
  correct: z.union([z.string(), z.array(z.string())]).nullable(),
});

/** Response body of `POST /api/child/books/{bookId}/items/{name}/parts/{tag}/submission`. */
export const practiceSubmissionResponseSchema = z.strictObject({
  result: practicePartResultSchema,
  points: z.array(scoredPointSchema),
});

/** Response body of `POST /api/child/books/{bookId}/items/{name}/sessions`. */
export const studySessionResponseSchema = z.strictObject({
  id: z.uuid(),
});

/** Upper bound matching PostgreSQL's signed 32-bit `integer` column. */
const MAX_STUDY_SESSION_SECONDS = 2_147_483_647;

/** Request body of `PATCH /api/child/study-sessions/{id}`: cumulative foreground seconds. */
export const updateStudySessionRequestSchema = z.strictObject({
  seconds: z
    .int({ error: (issue) => (issue.input === undefined ? 'required' : 'invalid') })
    .min(0, { error: 'invalid' })
    .max(MAX_STUDY_SESSION_SECONDS, { error: 'invalid' }),
});

/** The grade span a workflow declares, carried inside `RECORDS_ITEMS`. */
export const workflowGradeRangeSchema = z.strictObject({
  from: gradeIdSchema,
  to: gradeIdSchema,
});

/** One item entry inside `RECORDS_ITEMS` for `content-records.yml`. */
export const recordsItemSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    name: contentNameSchema,
    kind: z.literal('lecture'),
    workflow: contentNameSchema,
  }),
  z.strictObject({
    name: contentNameSchema,
    kind: z.literal('practice'),
    workflow: contentNameSchema,
    parts: z.array(z.string().min(1)),
  }),
]);

/** One book's items inside `RECORDS_ITEMS`. */
export const recordsBookSchema = z.strictObject({
  id: contentNameSchema,
  items: z.array(recordsItemSchema),
});

/**
 * Compact JSON payload passed via `RECORDS_ITEMS` from content publishing
 * (`publish-content` / `delete-records`) to `content-records.yml` (`task records`):
 * maps each referenced workflow to its declared grade range and lists every book's
 * items and practice parts so the remote job can detect or delete orphaned child
 * records and report non-fatal workflow grade hints against `books.teaching_grade_id`.
 */
export const recordsItemsSchema = z
  .strictObject({
    workflows: z.record(contentNameSchema, workflowGradeRangeSchema),
    books: z.array(recordsBookSchema),
  })
  .superRefine((payload, context) => {
    payload.books.forEach((book, bookIndex) => {
      book.items.forEach((item, itemIndex) => {
        if (!Object.hasOwn(payload.workflows, item.workflow)) {
          context.addIssue({
            code: 'custom',
            message: `unknown workflow ${item.workflow}`,
            path: ['books', bookIndex, 'items', itemIndex, 'workflow'],
          });
        }
      });
    });
  });

export type PracticePartResult = z.infer<typeof practicePartResultSchema>;
export type PracticePartProgress = z.infer<typeof practicePartProgressSchema>;
export type LectureContentItem = z.infer<typeof lectureContentItemSchema>;
export type PracticeContentItem = z.infer<typeof practiceContentItemSchema>;
export type BookContentItem = z.infer<typeof bookContentItemSchema>;
export type BookContentUnit = z.infer<typeof bookContentUnitSchema>;
export type BookContentsResponse = z.infer<typeof bookContentsResponseSchema>;
export type LessonItemResponse = z.infer<typeof lessonItemResponseSchema>;
export type AnswerValue = z.infer<typeof answerValueSchema>;
export type PracticeSubmissionRequest = z.infer<typeof practiceSubmissionRequestSchema>;
export type ScoredPointContract = z.infer<typeof scoredPointSchema>;
export type PracticeSubmissionResponse = z.infer<typeof practiceSubmissionResponseSchema>;
export type StudySessionResponse = z.infer<typeof studySessionResponseSchema>;
export type UpdateStudySessionRequest = z.infer<typeof updateStudySessionRequestSchema>;
export type WorkflowGradeRange = z.infer<typeof workflowGradeRangeSchema>;
export type RecordsItem = z.infer<typeof recordsItemSchema>;
export type RecordsBook = z.infer<typeof recordsBookSchema>;
export type RecordsItemsPayload = z.infer<typeof recordsItemsSchema>;
