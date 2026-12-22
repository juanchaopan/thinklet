import { studySessionResponseSchema } from '@thinklet/contracts';
import { LESSON_BOOK } from '../support/books.js';
import { query } from '../support/database.js';
import { outcomesOf, useAppWithServices } from '../support/families.js';
import {
  asChild,
  childSessionPath,
  childSessionsPath,
  setupAssignedLessonHousehold,
  type LessonHousehold,
} from '../support/lessons.js';

// Acceptance criterion covered (#20 AC9): opening a lecture or practice
// creates a `study_sessions` row starting at 0 seconds; PATCH updates
// seconds monotonically and clamps any excess to elapsed database time
// since `started_at`, writing no audit events.
describe('study sessions', () => {
  const running = useAppWithServices();
  let household: LessonHousehold;

  beforeAll(async () => {
    household = await setupAssignedLessonHousehold(running);
  });

  it('creates a session, enforces monotonic updates, clamps to DB elapsed time and writes no audit', async () => {
    const client = asChild(running.server, household.child.id);
    const beforeAuditCount = await query<{ total: string }>(
      running.databaseUrl,
      'select count(*)::text as total from audit_events',
    );

    const created = await client.post(childSessionsPath(LESSON_BOOK, 'rhythm-practice-1'));
    expect(created.status).toBe(201);
    expect(created.headers['cache-control']).toBe('no-store');
    const { id } = studySessionResponseSchema.parse(created.body);

    // Move started_at back 120 seconds on the DB clock to test monotonic growth and clamping deterministically.
    await query(
      running.databaseUrl,
      "update study_sessions set started_at = now() - interval '120 seconds' where id = $1",
      [id],
    );

    const patchAndRead = async (seconds: number) => {
      const response = await client.patch(childSessionPath(id), { seconds });
      expect(response.status).toBe(204);
      const [row] = await query<{ seconds: number }>(
        running.databaseUrl,
        'select seconds from study_sessions where id = $1',
        [id],
      );
      return row?.seconds;
    };

    expect(await patchAndRead(60)).toBe(60);
    // Smaller values leave stored seconds untouched.
    expect(await patchAndRead(30)).toBe(60);
    // Values exceeding elapsed time are clamped to elapsed DB seconds (~120s).
    const clamped = await patchAndRead(9999);
    expect(clamped).toBeGreaterThanOrEqual(119);
    expect(clamped).toBeLessThanOrEqual(130);

    const afterAuditCount = await query<{ total: string }>(
      running.databaseUrl,
      'select count(*)::text as total from audit_events',
    );
    expect(afterAuditCount).toEqual(beforeAuditCount);
  });

  it('rejects malformed seconds with 400 and missing sessions or items with 404', async () => {
    const client = asChild(running.server, household.child.id);
    const created = await client.post(childSessionsPath(LESSON_BOOK, 'rhythm-intro'));
    const { id } = studySessionResponseSchema.parse(created.body);

    const badBodies = [{}, { seconds: -5 }, { seconds: 1.5 }, { seconds: '10' }];
    for (const body of badBodies) {
      const response = await client.patch(childSessionPath(id), body);
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: { code: 'invalid_request' } });
    }

    const notFound = [
      await client.patch(childSessionPath(crypto.randomUUID()), { seconds: 5 }),
      await client.patch(childSessionPath('not-a-uuid'), { seconds: 5 }),
      await client.post(childSessionsPath(LESSON_BOOK, 'no-such-item')),
    ];
    expect(outcomesOf(notFound)).toEqual([
      [404, 'not_found'],
      [404, 'not_found'],
      [404, 'item_not_found'],
    ]);
  });
});
