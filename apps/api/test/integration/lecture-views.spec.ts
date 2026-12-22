import { LESSON_BOOK } from '../support/books.js';
import { query } from '../support/database.js';
import { outcomesOf, useAppWithServices } from '../support/families.js';
import {
  asChild,
  childWatchedPath,
  setupAssignedLessonHousehold,
  type LessonHousehold,
} from '../support/lessons.js';

// Integration coverage for lecture completion: first PUT writes a
// `lecture_views` row and a `lecture.finished` audit event in the same
// transaction; repeated calls keep the first timestamp and write no second
// audit event; practice items are refused with 404 item_not_found.
describe('lecture views', () => {
  const running = useAppWithServices();
  let household: LessonHousehold;

  beforeAll(async () => {
    household = await setupAssignedLessonHousehold(running);
  });

  it('records finished_at and lecture.finished audit on the first call and is idempotent afterwards', async () => {
    const path = childWatchedPath(LESSON_BOOK, 'rhythm-intro');
    const { child, family } = household;

    const first = await asChild(running.server, child.id).put(path);
    expect(first.status).toBe(204);

    const readFinishedAt = async () => {
      const [row] = await query<{ finished_at: Date }>(
        running.databaseUrl,
        `select finished_at from lecture_views
         where child_id = $1 and book_id = $2 and item = 'rhythm-intro'`,
        [child.id, LESSON_BOOK],
      );
      return row?.finished_at;
    };
    const firstFinishedAt = await readFinishedAt();
    expect(firstFinishedAt).toBeInstanceOf(Date);

    const second = await asChild(running.server, child.id).put(path);
    expect(second.status).toBe(204);
    expect(await readFinishedAt()).toEqual(firstFinishedAt);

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
       from audit_events where actor_id = $1 and action = 'lecture.finished'`,
      [child.id],
    );
    expect(audits).toEqual([
      {
        actor_kind: 'child',
        actor_id: child.id,
        target_kind: 'item',
        target_id: `${LESSON_BOOK}/rhythm-intro`,
        family_id: family.id,
        details: {},
      },
    ]);
  });

  it('refuses a practice item or unknown item with 404 item_not_found', async () => {
    const client = asChild(running.server, household.child.id);
    const responses = [
      await client.put(childWatchedPath(LESSON_BOOK, 'rhythm-practice-1')),
      await client.put(childWatchedPath(LESSON_BOOK, 'no-such-lecture')),
    ];

    expect(outcomesOf(responses)).toEqual([
      [404, 'item_not_found'],
      [404, 'item_not_found'],
    ]);
  });
});
