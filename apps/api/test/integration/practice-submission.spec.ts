import { practiceSubmissionResponseSchema } from '@thinklet/contracts';
import { LESSON_BOOK } from '../support/books.js';
import { query } from '../support/database.js';
import { outcomesOf, useAppWithServices } from '../support/families.js';
import {
  asChild,
  childSubmissionPath,
  setupAssignedLessonHousehold,
  type LessonHousehold,
} from '../support/lessons.js';

// Acceptance criterion covered (#20 AC8): backend scores single-point and
// multi-point practice parts, treats blank hand-ins as `none`, overwrites
// prior results for `(child_id, book_id, item, part)`, rejects unknown
// point ids with 400 and lectures/unknown tags with 404, and writes
// `practice.submitted` audit events without persisting the child's answers.
describe('practice submissions', () => {
  const running = useAppWithServices();
  let household: LessonHousehold;

  beforeAll(async () => {
    household = await setupAssignedLessonHousehold(running);
  });

  it('scores single-point submissions, overwrites prior results and records audit events', async () => {
    const path = childSubmissionPath(LESSON_BOOK, 'rhythm-practice-1', '(a)');
    const { child, family } = household;

    const wrong = await asChild(running.server, child.id).post(path, { answers: { '': '2/4' } });
    expect(wrong.status).toBe(200);
    expect(wrong.headers['cache-control']).toBe('no-store');
    expect(practiceSubmissionResponseSchema.parse(wrong.body)).toEqual({
      result: 'wrong',
      points: [{ id: '', right: false, correct: '3/4' }],
    });

    const right = await asChild(running.server, child.id).post(path, { answers: { '': '3/4' } });
    expect(right.status).toBe(200);
    expect(practiceSubmissionResponseSchema.parse(right.body)).toEqual({
      result: 'right',
      points: [{ id: '', right: true, correct: '3/4' }],
    });

    const stored = await query<{ part: string; result: string }>(
      running.databaseUrl,
      `select part, result from practice_results
       where child_id = $1 and book_id = $2 and item = 'rhythm-practice-1'`,
      [child.id, LESSON_BOOK],
    );
    expect(stored).toEqual([{ part: '(a)', result: 'right' }]);

    const audits = await query<{
      actor_kind: string;
      actor_id: string;
      target_kind: string;
      target_id: string;
      family_id: string;
      details: Record<string, unknown>;
    }>(
      running.databaseUrl,
      `select actor_kind, actor_id, target_kind, target_id, family_id, details
       from audit_events
       where actor_id = $1 and action = 'practice.submitted' and target_id = $2
       order by occurred_at, id`,
      [child.id, `${LESSON_BOOK}/rhythm-practice-1`],
    );
    expect(audits).toEqual([
      {
        actor_kind: 'child',
        actor_id: child.id,
        target_kind: 'item',
        target_id: `${LESSON_BOOK}/rhythm-practice-1`,
        family_id: family.id,
        details: { part: '(a)', result: 'wrong' },
      },
      {
        actor_kind: 'child',
        actor_id: child.id,
        target_kind: 'item',
        target_id: `${LESSON_BOOK}/rhythm-practice-1`,
        family_id: family.id,
        details: { part: '(a)', result: 'right' },
      },
    ]);
  });

  it('scores multi-point parts and blank hand-ins as none', async () => {
    const path = childSubmissionPath(LESSON_BOOK, 'rhythm-practice-2', '(a)');
    const client = asChild(running.server, household.child.id);

    const blank = await client.post(path, { answers: {} });
    expect(blank.status).toBe(200);
    expect(practiceSubmissionResponseSchema.parse(blank.body)).toEqual({
      result: 'none',
      points: [
        { id: 'top', right: false, correct: '4' },
        { id: 'bottom', right: false, correct: '4' },
      ],
    });

    const partial = await client.post(path, { answers: { top: '4', bottom: '8' } });
    expect(practiceSubmissionResponseSchema.parse(partial.body)).toEqual({
      result: 'wrong',
      points: [
        { id: 'top', right: true, correct: '4' },
        { id: 'bottom', right: false, correct: '4' },
      ],
    });

    const allRight = await client.post(path, { answers: { top: '4', bottom: '4' } });
    expect(practiceSubmissionResponseSchema.parse(allRight.body)).toEqual({
      result: 'right',
      points: [
        { id: 'top', right: true, correct: '4' },
        { id: 'bottom', right: true, correct: '4' },
      ],
    });
  });

  it('rejects unknown point ids with 400 and lectures or unknown tags with 404 item_not_found', async () => {
    const client = asChild(running.server, household.child.id);

    const badPoint = await client.post(
      childSubmissionPath(LESSON_BOOK, 'rhythm-practice-2', '(a)'),
      { answers: { top: '4', extra: '1' } },
    );
    expect(badPoint.status).toBe(400);
    expect(badPoint.body).toMatchObject({
      error: { code: 'invalid_request', fields: [{ path: 'answers.extra', code: 'invalid' }] },
    });

    const notFound = [
      await client.post(childSubmissionPath(LESSON_BOOK, 'rhythm-intro', '(a)'), { answers: {} }),
      await client.post(childSubmissionPath(LESSON_BOOK, 'rhythm-practice-1', '(z)'), {
        answers: {},
      }),
    ];
    expect(outcomesOf(notFound)).toEqual([
      [404, 'item_not_found'],
      [404, 'item_not_found'],
    ]);
  });
});
