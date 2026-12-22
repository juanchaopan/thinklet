import { studySessionResponseSchema, type Child, type FamilyDetail } from '@thinklet/contracts';
import request from 'supertest';
import { LESSON_BOOK, acquire, childLoginCookie, setReaders } from '../support/books.js';
import { CHILD_SESSION_COOKIE } from '../support/child-login.js';
import { addChild } from '../support/children.js';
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
  childBookOpenedPath,
  childBookPath,
  childContentsPath,
  childItemPath,
  childSessionPath,
  childSessionsPath,
  childSubmissionPath,
  childWatchedPath,
  familyContentsPath,
  familyItemPath,
  itemFileUrl,
  itemHashOf,
  loadLessonFixtures,
  studyRecordCounts,
} from '../support/lessons.js';
import { cookieHeader, testSessionTokens } from '../support/login.js';
import { each, FOREIGN_ORIGINS, type Route } from '../support/routes.js';

// Security test cases for lesson APIs (#20 AC4, AC5, AC8, AC9):
// - Child isolation: unassigned books and another child's sessions return 404.
// - Family isolation (IDOR): another family's contents/items return 404
//   `family_not_found`, another family's child returns 404 `child_not_found`,
//   and unacquired books cannot be previewed or have files read.
// - Answer secrecy: child practice JSON never contains answer values.
// - Parent preview read-only: previewing lectures and practices writes zero
//   rows to `practice_results`, `lecture_views`, `study_sessions` or `audit_events`.
// - Path traversal defence: `..`, encoded `..`, backslash, null byte,
//   leading slash and `item.yaml` all return 404 `not_found`.
// - Auth separation & CSRF Origin checks on every route.
describe('lesson access security', () => {
  const running = useAppWithServices();
  let ourParent: Parent;
  let theirParent: Parent;
  let ourFamily: FamilyDetail;
  let theirFamily: FamilyDetail;
  let assignedChild: Child;
  let unassignedChild: Child;
  let theirChild: Child;
  let lectureHash: string;
  let practiceHash: string;

  beforeAll(async () => {
    await loadLessonFixtures(running);
    [ourParent, theirParent] = await Promise.all([
      signInParent(running.server, { name: '林悦' }),
      signInParent(running.server, { name: '周子航' }),
    ]);
    ourFamily = await createFamily(running.server, ourParent, {
      name: '我们家',
      timezone: 'Asia/Shanghai',
    });
    theirFamily = await createFamily(running.server, theirParent, {
      name: '他们家',
      timezone: 'Asia/Shanghai',
    });
    assignedChild = await addChild(running.server, ourParent, ourFamily.id, { nickname: '小米' });
    unassignedChild = await addChild(running.server, ourParent, ourFamily.id, { nickname: '豆豆' });
    theirChild = await addChild(running.server, theirParent, theirFamily.id, { nickname: '阿乐' });

    await acquire(running.server, ourParent, ourFamily.id, LESSON_BOOK);
    await setReaders(running.server, ourParent, { familyId: ourFamily.id, bookId: LESSON_BOOK }, [
      assignedChild.id,
    ]);
    lectureHash = await itemHashOf(running.databaseUrl, 'rhythm-intro');
    practiceHash = await itemHashOf(running.databaseUrl, 'rhythm-practice-1');
  });

  it('refuses unassigned children across all child book, lesson, progress and file routes', async () => {
    const client = asChild(running.server, unassignedChild.id);
    const bookNotFoundResponses = [
      await client.get(childBookPath(LESSON_BOOK)),
      await client.put(childBookOpenedPath(LESSON_BOOK)),
      await client.get(childContentsPath(LESSON_BOOK)),
      await client.get(childItemPath(LESSON_BOOK, 'rhythm-practice-1', practiceHash)),
      await client.post(childSubmissionPath(LESSON_BOOK, 'rhythm-practice-1', '(a)'), {
        answers: { '': '3/4' },
      }),
      await client.put(childWatchedPath(LESSON_BOOK, 'rhythm-intro')),
      await client.post(childSessionsPath(LESSON_BOOK, 'rhythm-intro')),
    ];
    const fileResponse = await client.get(
      itemFileUrl(LESSON_BOOK, 'rhythm-intro', 'narration/lines-intro.mp3', lectureHash),
    );

    expect(outcomesOf(bookNotFoundResponses)).toEqual(
      each(bookNotFoundResponses, [404, 'book_not_found']),
    );
    expect(outcomesOf([fileResponse])).toEqual([[404, 'not_found']]);
  });

  it("refuses PATCH on another child's study session without modifying it", async () => {
    const created = await asChild(running.server, assignedChild.id).post(
      childSessionsPath(LESSON_BOOK, 'rhythm-intro'),
    );
    const { id } = studySessionResponseSchema.parse(created.body);
    await query(
      running.databaseUrl,
      "update study_sessions set started_at = now() - interval '60 seconds' where id = $1",
      [id],
    );

    const crossChild = await asChild(running.server, unassignedChild.id).patch(
      childSessionPath(id),
      { seconds: 30 },
    );

    expect(outcomesOf([crossChild])).toEqual([[404, 'not_found']]);
    const [row] = await query<{ seconds: number }>(
      running.databaseUrl,
      'select seconds from study_sessions where id = $1',
      [id],
    );
    expect(row?.seconds).toBe(0);
  });

  it('enforces family boundaries and acquisition checks on parent lesson routes and files', async () => {
    const crossFamily = [
      await as(running.server, theirParent).get(familyContentsPath(ourFamily.id, LESSON_BOOK)),
      await as(running.server, theirParent).get(
        familyItemPath(ourFamily.id, LESSON_BOOK, 'rhythm-intro', lectureHash),
      ),
    ];
    expect(outcomesOf(crossFamily)).toEqual([
      [404, 'family_not_found'],
      [404, 'family_not_found'],
    ]);

    const foreignChild = await as(running.server, ourParent).get(
      familyContentsPath(ourFamily.id, LESSON_BOOK, theirChild.id),
    );
    expect(outcomesOf([foreignChild])).toEqual([[404, 'child_not_found']]);

    const unacquiredPreview = await as(running.server, theirParent).get(
      familyItemPath(theirFamily.id, LESSON_BOOK, 'rhythm-practice-1', practiceHash),
    );
    expect(outcomesOf([unacquiredPreview])).toEqual([[409, 'book_not_acquired']]);

    const unacquiredFile = await as(running.server, theirParent).get(
      itemFileUrl(LESSON_BOOK, 'rhythm-intro', 'narration/lines-intro.mp3', lectureHash),
    );
    expect(outcomesOf([unacquiredFile])).toEqual([[404, 'not_found']]);
  });

  it('strips every backend-only answer from child practice payloads', async () => {
    const practice2Hash = await itemHashOf(running.databaseUrl, 'rhythm-practice-2');
    const [p1, p2] = await Promise.all([
      asChild(running.server, assignedChild.id).get(
        childItemPath(LESSON_BOOK, 'rhythm-practice-1', practiceHash),
      ),
      asChild(running.server, assignedChild.id).get(
        childItemPath(LESSON_BOOK, 'rhythm-practice-2', practice2Hash),
      ),
    ]);

    expect([p1.status, p2.status]).toEqual([200, 200]);
    const p1Parts = (p1.body as { item: { params: { parts: Array<Record<string, unknown>> } } })
      .item.params.parts;
    const p2Parts = (p2.body as { item: { params: { parts: Array<Record<string, unknown>> } } })
      .item.params.parts;
    expect(p1Parts.every((part) => !Object.hasOwn(part, 'answer'))).toBe(true);
    expect(
      p2Parts.every((part) => {
        const points = (part['points'] as Array<Record<string, unknown>> | undefined) ?? [];
        return !Object.hasOwn(part, 'answer') && points.every((pt) => !Object.hasOwn(pt, 'answer'));
      }),
    ).toBe(true);
  });

  it('writes zero study records or audit events during parent preview (AC4)', async () => {
    const beforeAudits = await query<{ total: string }>(
      running.databaseUrl,
      'select count(*)::text as total from audit_events',
    );
    const beforeRecords = await studyRecordCounts(
      running.databaseUrl,
      assignedChild.id,
      LESSON_BOOK,
    );

    const [lecture, practice, audio] = await Promise.all([
      as(running.server, ourParent).get(
        familyItemPath(ourFamily.id, LESSON_BOOK, 'rhythm-intro', lectureHash),
      ),
      as(running.server, ourParent).get(
        familyItemPath(ourFamily.id, LESSON_BOOK, 'rhythm-practice-1', practiceHash),
      ),
      as(running.server, ourParent).get(
        itemFileUrl(LESSON_BOOK, 'rhythm-intro', 'narration/lines-intro.mp3', lectureHash),
      ),
    ]);

    expect([lecture.status, practice.status, audio.status]).toEqual([200, 200, 200]);
    expect(await studyRecordCounts(running.databaseUrl, assignedChild.id, LESSON_BOOK)).toEqual(
      beforeRecords,
    );
    const afterAudits = await query<{ total: string }>(
      running.databaseUrl,
      'select count(*)::text as total from audit_events',
    );
    expect(afterAudits).toEqual(beforeAudits);
  });

  it('blocks path traversal, encoded dots, backslashes, null bytes and item.yaml on files endpoint', async () => {
    const attacks = [
      'item.yaml',
      'ITEM.YAML',
      '../book.yaml',
      '%2e%2e/book.yaml',
      'narration/..%2fitem.yaml',
      'narration%5clines-intro.mp3',
      'narration/lines-intro.mp3%00.png',
      '/narration/lines-intro.mp3',
    ];

    const responses = await Promise.all(
      attacks.map((attack) =>
        asChild(running.server, assignedChild.id).get(
          `/api/books/${LESSON_BOOK}/items/rhythm-intro/files/${attack}?v=${lectureHash}`,
        ),
      ),
    );

    expect(outcomesOf(responses)).toEqual(each(responses, [404, 'not_found']));
  });

  it('separates parent and child auth and rejects unauthenticated requests', async () => {
    const parentToken = await testSessionTokens().issueSession('parent', ourParent.id);
    const childToken = await testSessionTokens().issueSession('child', assignedChild.id);

    const parentOnChild = await request(running.server)
      .get(childContentsPath(LESSON_BOOK))
      .set('Cookie', cookieHeader({ [CHILD_SESSION_COOKIE]: parentToken }));
    const childOnParent = await request(running.server)
      .get(familyContentsPath(ourFamily.id, LESSON_BOOK))
      .set('Cookie', cookieHeader({ thinklet_session: childToken }));
    const unauthFile = await request(running.server).get(
      itemFileUrl(LESSON_BOOK, 'rhythm-intro', 'narration/lines-intro.mp3', lectureHash),
    );

    expect(outcomesOf([parentOnChild, childOnParent, unauthFile])).toEqual([
      [401, 'unauthenticated'],
      [401, 'unauthenticated'],
      [401, 'unauthenticated'],
    ]);
  });

  it('rejects mutating child lesson routes when Origin is missing or foreign', async () => {
    const created = await asChild(running.server, assignedChild.id).post(
      childSessionsPath(LESSON_BOOK, 'rhythm-intro'),
    );
    const { id: sessionId } = studySessionResponseSchema.parse(created.body);
    const childCookie = await childLoginCookie(assignedChild.id);

    const mutations: Route[] = [
      { method: 'put', path: childBookOpenedPath(LESSON_BOOK) },
      {
        method: 'post',
        path: childSubmissionPath(LESSON_BOOK, 'rhythm-practice-1', '(a)'),
        body: { answers: { '': '3/4' } },
      },
      { method: 'put', path: childWatchedPath(LESSON_BOOK, 'rhythm-intro') },
      { method: 'post', path: childSessionsPath(LESSON_BOOK, 'rhythm-intro') },
      { method: 'patch', path: childSessionPath(sessionId), body: { seconds: 1 } },
    ];

    for (const [, foreign] of FOREIGN_ORIGINS) {
      const prepare = foreign(ourParent);
      for (const route of mutations) {
        const call = request(running.server)[route.method](route.path);
        prepare(call);
        call.set('Cookie', childCookie);
        if (route.body !== undefined) {
          call.send(route.body);
        }
        const response = await call;
        expect(outcomesOf([response]), `${route.method} ${route.path}`).toEqual([
          [403, 'bad_origin'],
        ]);
      }
    }
  });
});
