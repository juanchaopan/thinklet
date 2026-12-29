import { randomUUID } from 'node:crypto';
import {
  bookContentsResponseSchema,
  errorResponseSchema,
  type Child,
  type FamilyDetail,
} from '@thinklet/contracts';
import request from 'supertest';
import { LESSON_BOOK, LOGIC_BOOK, acquire, setReaders } from '../support/books.js';
import { addChild } from '../support/children.js';
import { TEST_OPS_API_KEY } from '../support/containers.js';
import { query } from '../support/database.js';
import {
  as,
  createFamily,
  outcomesOf,
  signInParent,
  useAppWithServices,
  type Parent,
} from '../support/families.js';
import {
  asChild,
  callChildProgressEndpoints,
  childItemPath,
  familyContentsPath,
  familyItemPath,
  itemFileUrl,
  itemHashOf,
  loadGatedLessonFixtures,
  studyRecordCounts,
} from '../support/lessons.js';
import { each } from '../support/routes.js';
import { redeemBookUnlock } from '../support/unlock.js';

// Security test cases for #31 Work Unit 5:
// - Direct URL requests to locked items, asset files, submissions, watched,
//   and sessions by child or parent always return `403 unit_locked` without
//   leaking item JSON, audio/manifest bytes, cache headers, or writing records.
// - Multi-family isolation: a parent belonging to an unlocked Family A and a
//   locked Family B can preview paid units under Family A (`200`) but receives
//   `403 unit_locked` under Family B; Family B's child is blocked everywhere.
// - Unauthenticated access to item files still returns `401 unauthenticated`;
//   non-existent items and unsafe paths still return `404`.
describe('lesson unit unlock gate security', () => {
  const running = useAppWithServices({ opsApiKey: TEST_OPS_API_KEY });
  let multiFamilyParent: Parent;
  let lockedOnlyParent: Parent;
  let unacquiredParent: Parent;
  let unlockedFamily: FamilyDetail;
  let lockedFamily: FamilyDetail;
  let unlockedChild: Child;
  let lockedChild: Child;
  let paidLectureHash: string;
  let paidPracticeHash: string;

  beforeAll(async () => {
    await loadGatedLessonFixtures(running);
    [multiFamilyParent, lockedOnlyParent, unacquiredParent] = await Promise.all([
      signInParent(running.server, { name: '林悦' }),
      signInParent(running.server, { name: '周子航' }),
      signInParent(running.server, { name: '陈晓' }),
    ]);

    unlockedFamily = await createFamily(running.server, multiFamilyParent, {
      name: '已解锁之家',
      timezone: 'Asia/Shanghai',
    });
    lockedFamily = await createFamily(running.server, multiFamilyParent, {
      name: '未解锁之家',
      timezone: 'Asia/Shanghai',
    });
    // lockedOnlyParent belongs to a separate locked family that acquired the book.
    const lockedOnlyFamily = await createFamily(running.server, lockedOnlyParent, {
      name: '周家',
      timezone: 'Asia/Shanghai',
    });
    await createFamily(running.server, unacquiredParent, {
      name: '未获取之家',
      timezone: 'Asia/Shanghai',
    });

    unlockedChild = await addChild(running.server, multiFamilyParent, unlockedFamily.id, {
      nickname: '小米',
    });
    lockedChild = await addChild(running.server, multiFamilyParent, lockedFamily.id, {
      nickname: '豆豆',
    });

    await Promise.all([
      acquire(running.server, multiFamilyParent, unlockedFamily.id, LESSON_BOOK),
      acquire(running.server, multiFamilyParent, lockedFamily.id, LESSON_BOOK),
      acquire(running.server, lockedOnlyParent, lockedOnlyFamily.id, LESSON_BOOK),
    ]);
    await Promise.all([
      setReaders(
        running.server,
        multiFamilyParent,
        { familyId: unlockedFamily.id, bookId: LESSON_BOOK },
        [unlockedChild.id],
      ),
      setReaders(
        running.server,
        multiFamilyParent,
        { familyId: lockedFamily.id, bookId: LESSON_BOOK },
        [lockedChild.id],
      ),
    ]);

    // Unlock ONLY `unlockedFamily`.
    await redeemBookUnlock(running.server, multiFamilyParent, {
      familyId: unlockedFamily.id,
      bookId: LESSON_BOOK,
      batchId: 'batch-sec-gate-1',
    });

    [paidLectureHash, paidPracticeHash] = await Promise.all([
      itemHashOf(running.databaseUrl, 'pitch-intro'),
      itemHashOf(running.databaseUrl, 'pitch-practice-1'),
    ]);
  });

  it('blocks direct URL access to locked items, assets, and writes without leaking payloads or mutating study tables', async () => {
    const beforeRecords = await studyRecordCounts(running.databaseUrl, lockedChild.id, LESSON_BOOK);
    const beforeAudits = await query<{ total: string }>(
      running.databaseUrl,
      'select count(*)::text as total from audit_events where family_id = $1',
      [lockedFamily.id],
    );

    const childClient = asChild(running.server, lockedChild.id);
    const lockedParentClient = as(running.server, lockedOnlyParent);
    const [reads, writes] = await Promise.all([
      Promise.all([
        as(running.server, multiFamilyParent).get(
          familyItemPath(lockedFamily.id, LESSON_BOOK, 'pitch-intro', paidLectureHash),
        ),
        as(running.server, multiFamilyParent).get(
          familyItemPath(lockedFamily.id, LESSON_BOOK, 'pitch-practice-1'),
        ),
        childClient.get(childItemPath(LESSON_BOOK, 'pitch-intro', paidLectureHash)),
        childClient.get(childItemPath(LESSON_BOOK, 'pitch-practice-1', '0'.repeat(64))),
        childClient.get(
          itemFileUrl(LESSON_BOOK, 'pitch-intro', 'narration/lines-intro.mp3', paidLectureHash),
        ),
        childClient.get(
          itemFileUrl(LESSON_BOOK, 'pitch-intro', 'narration/manifest.json', paidLectureHash),
        ),
        lockedParentClient.get(
          itemFileUrl(LESSON_BOOK, 'pitch-intro', 'narration/lines-intro.mp3', paidLectureHash),
        ),
      ]),
      callChildProgressEndpoints(running.server, lockedChild.id, {
        lecture: 'pitch-intro',
        practice: 'pitch-practice-1',
        part: '(a)',
        answer: 'C',
      }),
    ]);
    const blocked = [...reads, ...writes];

    expect(outcomesOf(blocked)).toEqual(each(blocked, [403, 'unit_locked']));
    for (const response of reads) {
      expect(response.headers['cache-control']).toBeUndefined();
    }
    for (const response of blocked) {
      expect(response.headers['cache-control'] ?? '').not.toContain('immutable');
      const parsed = errorResponseSchema.parse(response.body);
      expect(parsed.error.code).toBe('unit_locked');
      const serialized = JSON.stringify(response.body);
      expect(serialized).not.toContain('基础音高');
      expect(serialized).not.toContain('音名选择');
      expect(serialized).not.toContain('lines-intro');
    }

    expect(await studyRecordCounts(running.databaseUrl, lockedChild.id, LESSON_BOOK)).toEqual(
      beforeRecords,
    );
    const afterAudits = await query<{ total: string }>(
      running.databaseUrl,
      'select count(*)::text as total from audit_events where family_id = $1',
      [lockedFamily.id],
    );
    expect(afterAudits).toEqual(beforeAudits);
  });

  it('enforces multi-family isolation between unlocked Family A and locked Family B', async () => {
    const parentClient = as(running.server, multiFamilyParent);

    const [contentsA, contentsB] = await Promise.all([
      parentClient.get(familyContentsPath(unlockedFamily.id, LESSON_BOOK)),
      parentClient.get(familyContentsPath(lockedFamily.id, LESSON_BOOK)),
    ]);
    expect(bookContentsResponseSchema.parse(contentsA.body).unlocked).toBe(true);
    expect(bookContentsResponseSchema.parse(contentsA.body).units[1]?.locked).toBe(false);
    expect(bookContentsResponseSchema.parse(contentsB.body).unlocked).toBe(false);
    expect(bookContentsResponseSchema.parse(contentsB.body).units[1]?.locked).toBe(true);

    // Same parent: Family A preview succeeds (200), Family B preview is forbidden (403 unit_locked).
    const [previewA, previewB] = await Promise.all([
      parentClient.get(
        familyItemPath(unlockedFamily.id, LESSON_BOOK, 'pitch-practice-1', paidPracticeHash),
      ),
      parentClient.get(
        familyItemPath(lockedFamily.id, LESSON_BOOK, 'pitch-practice-1', paidPracticeHash),
      ),
    ]);
    expect(previewA.status).toBe(200);
    expect(outcomesOf([previewB])).toEqual([[403, 'unit_locked']]);

    // Children follow their own family's unlock status.
    const [childAItem, childAFile, childBItem, childBFile] = await Promise.all([
      asChild(running.server, unlockedChild.id).get(
        childItemPath(LESSON_BOOK, 'pitch-intro', paidLectureHash),
      ),
      asChild(running.server, unlockedChild.id).get(
        itemFileUrl(LESSON_BOOK, 'pitch-intro', 'narration/lines-intro.mp3', paidLectureHash),
      ),
      asChild(running.server, lockedChild.id).get(
        childItemPath(LESSON_BOOK, 'pitch-intro', paidLectureHash),
      ),
      asChild(running.server, lockedChild.id).get(
        itemFileUrl(LESSON_BOOK, 'pitch-intro', 'narration/lines-intro.mp3', paidLectureHash),
      ),
    ]);
    expect([childAItem.status, childAFile.status]).toEqual([200, 200]);
    expect(outcomesOf([childBItem, childBFile])).toEqual([
      [403, 'unit_locked'],
      [403, 'unit_locked'],
    ]);

    // Parent file endpoint checks whether ANY acquired family of that parent is unlocked:
    // multiFamilyParent owns unlockedFamily (200), lockedOnlyParent has none (403), unacquiredParent has not acquired (404).
    const [multiParentFile, lockedParentFile, unacquiredParentFile] = await Promise.all([
      parentClient.get(
        itemFileUrl(LESSON_BOOK, 'pitch-intro', 'narration/lines-intro.mp3', paidLectureHash),
      ),
      as(running.server, lockedOnlyParent).get(
        itemFileUrl(LESSON_BOOK, 'pitch-intro', 'narration/lines-intro.mp3', paidLectureHash),
      ),
      as(running.server, unacquiredParent).get(
        itemFileUrl(LESSON_BOOK, 'pitch-intro', 'narration/lines-intro.mp3', paidLectureHash),
      ),
    ]);
    expect(multiParentFile.status).toBe(200);
    expect(outcomesOf([lockedParentFile, unacquiredParentFile])).toEqual([
      [403, 'unit_locked'],
      [404, 'not_found'],
    ]);
  });

  it('preserves 401 unauthenticated and 404 item_not_found / not_found precedence over 403 unit_locked', async () => {
    const unauthFile = await request(running.server).get(
      itemFileUrl(LESSON_BOOK, 'pitch-intro', 'narration/lines-intro.mp3', paidLectureHash),
    );
    expect(outcomesOf([unauthFile])).toEqual([[401, 'unauthenticated']]);

    const childClient = asChild(running.server, lockedChild.id);
    const [missingReads, missingWrites] = await Promise.all([
      Promise.all([
        as(running.server, multiFamilyParent).get(
          familyItemPath(lockedFamily.id, LESSON_BOOK, 'no-such-item', paidLectureHash),
        ),
        childClient.get(childItemPath(LESSON_BOOK, 'no-such-item', paidLectureHash)),
      ]),
      callChildProgressEndpoints(running.server, lockedChild.id, {
        lecture: 'no-such-item',
        practice: 'no-such-item',
        part: '(a)',
        answer: 'C',
      }),
    ]);
    const missingItemResponses = [...missingReads, ...missingWrites];
    expect(outcomesOf(missingItemResponses)).toEqual(
      each(missingItemResponses, [404, 'item_not_found']),
    );

    const fileNotFoundResponses = await Promise.all([
      childClient.get(
        itemFileUrl(LESSON_BOOK, 'no-such-item', 'narration/lines-intro.mp3', paidLectureHash),
      ),
      childClient.get(itemFileUrl(LESSON_BOOK, 'pitch-intro', 'item.yaml', paidLectureHash)),
      childClient.get(itemFileUrl(LESSON_BOOK, 'pitch-intro', '../book.yaml', paidLectureHash)),
    ]);
    expect(outcomesOf(fileNotFoundResponses)).toEqual(
      each(fileNotFoundResponses, [404, 'not_found']),
    );
  });

  it('does not leak an abrsm-theory-grade-5 family unlock to locked units of thinking-adventure-grade-6', async () => {
    const parent = await signInParent(running.server, { name: '林悦' });
    const family = await createFamily(running.server, parent, {
      name: '跨书隔离之家',
      timezone: 'Asia/Shanghai',
    });
    const child = await addChild(running.server, parent, family.id, { nickname: '乐乐' });

    await Promise.all([
      acquire(running.server, parent, family.id, LESSON_BOOK),
      acquire(running.server, parent, family.id, LOGIC_BOOK),
    ]);
    await Promise.all([
      setReaders(running.server, parent, { familyId: family.id, bookId: LESSON_BOOK }, [child.id]),
      setReaders(running.server, parent, { familyId: family.id, bookId: LOGIC_BOOK }, [child.id]),
    ]);

    // Unlock only abrsm-theory-grade-5; thinking-adventure-grade-6 unit 3 must stay locked.
    await redeemBookUnlock(running.server, parent, {
      familyId: family.id,
      bookId: LESSON_BOOK,
      batchId: `batch-sec-cross-book-${randomUUID().slice(0, 8)}`,
    });

    const logicPaidHash = await itemHashOf(running.databaseUrl, 'pitch-intro', LOGIC_BOOK);
    const parentClient = as(running.server, parent);
    const childClient = asChild(running.server, child.id);

    const [musicUnlocked, ...logicBlocked] = await Promise.all([
      parentClient.get(familyItemPath(family.id, LESSON_BOOK, 'pitch-intro', paidLectureHash)),
      parentClient.get(familyItemPath(family.id, LOGIC_BOOK, 'pitch-intro', logicPaidHash)),
      childClient.get(childItemPath(LOGIC_BOOK, 'pitch-intro', logicPaidHash)),
      childClient.get(
        itemFileUrl(LOGIC_BOOK, 'pitch-intro', 'narration/lines-intro.mp3', logicPaidHash),
      ),
      parentClient.get(
        itemFileUrl(LOGIC_BOOK, 'pitch-intro', 'narration/lines-intro.mp3', logicPaidHash),
      ),
    ]);

    expect(musicUnlocked.status).toBe(200);
    expect(outcomesOf(logicBlocked)).toEqual(each(logicBlocked, [403, 'unit_locked']));
  });
});
