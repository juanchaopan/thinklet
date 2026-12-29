import {
  bookContentsResponseSchema,
  lessonItemResponseSchema,
  practiceSubmissionResponseSchema,
  studySessionResponseSchema,
} from '@thinklet/contracts';
import { acquire, LESSON_BOOK, LOGIC_BOOK, setReaders } from '../support/books.js';
import { TEST_CLIENT_IP_HEADER, TEST_OPS_API_KEY } from '../support/containers.js';
import { query } from '../support/database.js';
import { as, outcomesOf, useAppWithServices } from '../support/families.js';
import {
  asChild,
  callChildProgressEndpoints,
  childContentsPath,
  childItemPath,
  familyContentsPath,
  familyItemPath,
  itemFileUrl,
  itemHashOf,
  loadGatedLessonFixtures,
  setupAssignedLessonHousehold,
  type LessonHousehold,
} from '../support/lessons.js';
import { newClientIp } from '../support/rate-limits.js';
import { each } from '../support/routes.js';
import { mintKeyBatch, postOps } from '../support/unlock.js';

// Integration coverage for #31 Work Unit 5:
// - `task rebuild` / content import syncs `lesson_units.free` (explicit true,
//   explicit false, and omitted defaulting to true).
// - Book contents reflects `unlocked`, `free`, and `locked` for both parent and child.
// - All 6 item/asset endpoints enforce `403 unit_locked` before unlock, allow
//   access immediately after redeeming an unlock key, and re-lock immediately
//   after revoking the unlock via ops API.
describe('lesson unit unlock gating', () => {
  const running = useAppWithServices({ opsApiKey: TEST_OPS_API_KEY });
  let household: LessonHousehold;
  let freeLectureHash: string;
  let paidLectureHash: string;
  let paidPracticeHash: string;
  let defaultFreeLectureHash: string;

  beforeAll(async () => {
    household = await setupAssignedLessonHousehold(running, loadGatedLessonFixtures);
    [freeLectureHash, paidLectureHash, paidPracticeHash, defaultFreeLectureHash] =
      await Promise.all([
        itemHashOf(running.databaseUrl, 'rhythm-intro'),
        itemHashOf(running.databaseUrl, 'pitch-intro'),
        itemHashOf(running.databaseUrl, 'pitch-practice-1'),
        itemHashOf(running.databaseUrl, 'bonus-intro'),
      ]);
  });

  async function callAllSixEndpointsOnPaidUnit() {
    const { parent, family, child } = household;
    const childClient = asChild(running.server, child.id);
    const parentClient = as(running.server, parent);
    const [parentItem, childItem, progress, childFile, parentFile] = await Promise.all([
      parentClient.get(familyItemPath(family.id, LESSON_BOOK, 'pitch-intro', paidLectureHash)),
      childClient.get(childItemPath(LESSON_BOOK, 'pitch-intro', paidLectureHash)),
      callChildProgressEndpoints(running.server, child.id, {
        lecture: 'pitch-intro',
        practice: 'pitch-practice-1',
        part: '(a)',
        answer: 'C',
      }),
      childClient.get(
        itemFileUrl(LESSON_BOOK, 'pitch-intro', 'narration/lines-intro.mp3', paidLectureHash),
      ),
      parentClient.get(
        itemFileUrl(LESSON_BOOK, 'pitch-intro', 'narration/lines-intro.mp3', paidLectureHash),
      ),
    ]);
    return [parentItem, childItem, ...progress, childFile, parentFile];
  }

  it('syncs explicit and default unit free flags into lesson_units during content import', async () => {
    const rows = await query<{ number: number; title: string; free: boolean }>(
      running.databaseUrl,
      'select number, title, free from lesson_units where book_id = $1 order by number',
      [LESSON_BOOK],
    );
    expect(rows).toEqual([
      { number: 1, title: '基础节拍', free: true },
      { number: 2, title: '基础音高', free: false },
      { number: 3, title: '默认免费单元', free: true },
    ]);
  });

  it('reports locked unit 2 in contents, allows free/default-free units, and returns 403 unit_locked on all 6 endpoints before unlock', async () => {
    const { parent, family, child } = household;
    const [parentContentsRes, childContentsRes] = await Promise.all([
      as(running.server, parent).get(familyContentsPath(family.id, LESSON_BOOK, child.id)),
      asChild(running.server, child.id).get(childContentsPath(LESSON_BOOK)),
    ]);
    expect([parentContentsRes.status, childContentsRes.status]).toEqual([200, 200]);

    const parentContents = bookContentsResponseSchema.parse(parentContentsRes.body);
    const childContents = bookContentsResponseSchema.parse(childContentsRes.body);
    expect(parentContents).toEqual(childContents);
    expect(parentContents.unlocked).toBe(false);
    expect(
      parentContents.units.map(({ number, free, locked }) => ({ number, free, locked })),
    ).toEqual([
      { number: 1, free: true, locked: false },
      { number: 2, free: false, locked: true },
      { number: 3, free: true, locked: false },
    ]);

    // Unit 1 (explicit free: true) and Unit 3 (omitted free -> true) both work across all 6 endpoints.
    const childClient = asChild(running.server, child.id);
    const parentClient = as(running.server, parent);
    const [pItem, cItem, progress, cFile, pFile, bonusItem, bonusFile] = await Promise.all([
      parentClient.get(familyItemPath(family.id, LESSON_BOOK, 'rhythm-intro', freeLectureHash)),
      childClient.get(childItemPath(LESSON_BOOK, 'rhythm-intro', freeLectureHash)),
      callChildProgressEndpoints(running.server, child.id, {
        lecture: 'rhythm-intro',
        practice: 'rhythm-practice-1',
        part: '(a)',
        answer: '3/4',
      }),
      childClient.get(
        itemFileUrl(LESSON_BOOK, 'rhythm-intro', 'narration/lines-intro.mp3', freeLectureHash),
      ),
      parentClient.get(
        itemFileUrl(LESSON_BOOK, 'rhythm-intro', 'narration/lines-intro.mp3', freeLectureHash),
      ),
      childClient.get(childItemPath(LESSON_BOOK, 'bonus-intro', defaultFreeLectureHash)),
      childClient.get(
        itemFileUrl(
          LESSON_BOOK,
          'bonus-intro',
          'narration/lines-intro.mp3',
          defaultFreeLectureHash,
        ),
      ),
    ]);
    expect(
      [pItem, cItem, ...progress, cFile, pFile, bonusItem, bonusFile].map((r) => r.status),
    ).toEqual([200, 200, 200, 204, 201, 200, 200, 200, 200]);

    // Unit 2 (free: false) returns 403 unit_locked on all 6 endpoints (including parent + child asset files).
    const paidResponses = await callAllSixEndpointsOnPaidUnit();
    expect(outcomesOf(paidResponses)).toEqual(each(paidResponses, [403, 'unit_locked']));
  });

  it('unlocks unit 2 across contents and all 6 endpoints after redeeming a key, then immediately re-locks on revoke', async () => {
    const { parent, family, child } = household;
    const batch = await mintKeyBatch(running.server, {
      bookId: LESSON_BOOK,
      count: 1,
      batchId: 'batch-lesson-gate-1',
    });
    const key = batch.keys[0];
    expect(key).toBeDefined();

    await as(running.server, parent)
      .post('/api/unlock-keys/redeem', {
        code: key.code,
        familyId: family.id,
        confirmed: true,
      })
      .set(TEST_CLIENT_IP_HEADER, newClientIp())
      .expect(200);

    // Contents now show unlocked: true and unit 2 locked: false.
    const unlockedContentsRes = await asChild(running.server, child.id).get(
      childContentsPath(LESSON_BOOK),
    );
    expect(unlockedContentsRes.status).toBe(200);
    const unlockedContents = bookContentsResponseSchema.parse(unlockedContentsRes.body);
    expect(unlockedContents.unlocked).toBe(true);
    expect(
      unlockedContents.units.map(({ number, free, locked }) => ({ number, free, locked })),
    ).toEqual([
      { number: 1, free: true, locked: false },
      { number: 2, free: false, locked: false },
      { number: 3, free: true, locked: false },
    ]);

    // All 6 endpoints now succeed on unit 2.
    const [parentItem, childItem, submission, watched, session, childFile, parentFile] =
      await callAllSixEndpointsOnPaidUnit();
    expect(parentItem.status).toBe(200);
    expect(lessonItemResponseSchema.parse(parentItem.body).item.params?.['title']).toBe('基础音高');
    expect(childItem.status).toBe(200);
    expect(lessonItemResponseSchema.parse(childItem.body).item.params?.['title']).toBe('基础音高');
    expect(submission.status).toBe(200);
    expect(practiceSubmissionResponseSchema.parse(submission.body).result).toBe('right');
    expect(watched.status).toBe(204);
    expect(session.status).toBe(201);
    expect(studySessionResponseSchema.parse(session.body).id).toBeTruthy();
    expect(childFile.status).toBe(200);
    expect((childFile.body as Buffer).length).toBeGreaterThan(0);
    expect(parentFile.status).toBe(200);
    expect((parentFile.body as Buffer).length).toBeGreaterThan(0);

    // Also verify parent preview on unit 2 practice returns unredacted answers.
    const parentPractice = await as(running.server, parent)
      .get(familyItemPath(family.id, LESSON_BOOK, 'pitch-practice-1', paidPracticeHash))
      .expect(200);
    expect(lessonItemResponseSchema.parse(parentPractice.body).files).toContain('pitch-practice-1');

    // Revoke unlock via ops API -> contents and all 6 endpoints immediately re-lock.
    await postOps(running.server, '/api/ops/unlocks/revoke', {
      familyId: family.id,
      bookId: LESSON_BOOK,
      reason: 'refund',
    }).expect(200);

    const revokedContents = bookContentsResponseSchema.parse(
      (await as(running.server, parent).get(familyContentsPath(family.id, LESSON_BOOK)).expect(200))
        .body,
    );
    expect(revokedContents.unlocked).toBe(false);
    expect(revokedContents.units[1]).toMatchObject({ number: 2, free: false, locked: true });

    const reLockedResponses = await callAllSixEndpointsOnPaidUnit();
    expect(outcomesOf(reLockedResponses)).toEqual(each(reLockedResponses, [403, 'unit_locked']));
  });

  it('keeps units 1–2 free, gates unit 3 before unlock, and unlocks unit 3 after redeeming a key for thinking-adventure-grade-6', async () => {
    const { parent, family, child } = household;
    await acquire(running.server, parent, family.id, LOGIC_BOOK);
    await setReaders(running.server, parent, { familyId: family.id, bookId: LOGIC_BOOK }, [
      child.id,
    ]);
    const [unit1Hash, unit2Hash, unit3Hash] = await Promise.all([
      itemHashOf(running.databaseUrl, 'rhythm-intro', LOGIC_BOOK),
      itemHashOf(running.databaseUrl, 'bonus-intro', LOGIC_BOOK),
      itemHashOf(running.databaseUrl, 'pitch-intro', LOGIC_BOOK),
    ]);

    const beforeContentsRes = await asChild(running.server, child.id).get(
      childContentsPath(LOGIC_BOOK),
    );
    expect(beforeContentsRes.status).toBe(200);
    const beforeContents = bookContentsResponseSchema.parse(beforeContentsRes.body);
    expect(beforeContents.unlocked).toBe(false);
    expect(
      beforeContents.units.map(({ number, free, locked }) => ({ number, free, locked })),
    ).toEqual([
      { number: 1, free: true, locked: false },
      { number: 2, free: true, locked: false },
      { number: 3, free: false, locked: true },
    ]);

    const childClient = asChild(running.server, child.id);
    const parentClient = as(running.server, parent);
    const [u1, u2, blockedParent, blockedChild, blockedProgress, blockedFile] = await Promise.all([
      childClient.get(childItemPath(LOGIC_BOOK, 'rhythm-intro', unit1Hash)),
      childClient.get(childItemPath(LOGIC_BOOK, 'bonus-intro', unit2Hash)),
      parentClient.get(familyItemPath(family.id, LOGIC_BOOK, 'pitch-intro', unit3Hash)),
      childClient.get(childItemPath(LOGIC_BOOK, 'pitch-intro', unit3Hash)),
      callChildProgressEndpoints(
        running.server,
        child.id,
        { lecture: 'pitch-intro', practice: 'pitch-practice-1', part: '(a)', answer: 'C' },
        LOGIC_BOOK,
      ),
      childClient.get(
        itemFileUrl(LOGIC_BOOK, 'pitch-intro', 'narration/lines-intro.mp3', unit3Hash),
      ),
    ]);
    expect([u1.status, u2.status]).toEqual([200, 200]);
    const blocked = [blockedParent, blockedChild, ...blockedProgress, blockedFile];
    expect(outcomesOf(blocked)).toEqual(each(blocked, [403, 'unit_locked']));

    const batch = await mintKeyBatch(running.server, {
      bookId: LOGIC_BOOK,
      count: 1,
      batchId: 'batch-logic-gate-1',
    });
    await parentClient
      .post('/api/unlock-keys/redeem', {
        code: batch.keys[0].code,
        familyId: family.id,
        confirmed: true,
      })
      .set(TEST_CLIENT_IP_HEADER, newClientIp())
      .expect(200);

    const afterContentsRes = await childClient.get(childContentsPath(LOGIC_BOOK));
    expect(afterContentsRes.status).toBe(200);
    const afterContents = bookContentsResponseSchema.parse(afterContentsRes.body);
    expect(afterContents.unlocked).toBe(true);
    expect(afterContents.units[2]).toMatchObject({ number: 3, free: false, locked: false });

    const [unlockedParent, unlockedChild, unlockedFile] = await Promise.all([
      parentClient.get(familyItemPath(family.id, LOGIC_BOOK, 'pitch-intro', unit3Hash)),
      childClient.get(childItemPath(LOGIC_BOOK, 'pitch-intro', unit3Hash)),
      childClient.get(
        itemFileUrl(LOGIC_BOOK, 'pitch-intro', 'narration/lines-intro.mp3', unit3Hash),
      ),
    ]);
    expect([unlockedParent.status, unlockedChild.status, unlockedFile.status]).toEqual([
      200, 200, 200,
    ]);
  });
});
