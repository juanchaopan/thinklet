import { lessonItemResponseSchema, type Child, type FamilyDetail } from '@thinklet/contracts';
import { LESSON_BOOK, acquire, setReaders } from '../support/books.js';
import { addChild } from '../support/children.js';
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
  childItemPath,
  familyItemPath,
  itemFileUrl,
  itemHashOf,
  loadLessonFixtures,
} from '../support/lessons.js';

const IMMUTABLE = 'private, max-age=31536000, immutable';

// Integration coverage for parent preview item payloads (unredacted, with
// `{ shared: ... }` resolved and 409 book_not_acquired when unacquired),
// child item payloads (practices redacted, lectures retaining interactive
// answers), content-hash verification, and item asset files.
describe('lesson items and files', () => {
  const running = useAppWithServices();
  let parent: Parent;
  let acquiredFamily: FamilyDetail;
  let unacquiredFamily: FamilyDetail;
  let child: Child;
  let lectureHash: string;
  let practiceHash: string;

  const parseImmutableItem = (response: {
    status: number;
    headers: Record<string, unknown>;
    body: unknown;
  }) => {
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe(IMMUTABLE);
    return lessonItemResponseSchema.parse(response.body);
  };

  beforeAll(async () => {
    await loadLessonFixtures(running);
    parent = await signInParent(running.server, { name: '林悦' });
    acquiredFamily = await createFamily(running.server, parent, {
      name: '林悦的家',
      timezone: 'Asia/Shanghai',
    });
    unacquiredFamily = await createFamily(running.server, parent, {
      name: '外婆家',
      timezone: 'Asia/Shanghai',
    });
    child = await addChild(running.server, parent, acquiredFamily.id, { nickname: '小米' });
    await acquire(running.server, parent, acquiredFamily.id, LESSON_BOOK);
    await setReaders(running.server, parent, { familyId: acquiredFamily.id, bookId: LESSON_BOOK }, [
      child.id,
    ]);
    lectureHash = await itemHashOf(running.databaseUrl, 'rhythm-intro');
    practiceHash = await itemHashOf(running.databaseUrl, 'rhythm-practice-1');
  });

  it('returns unredacted practice and resolved shared lecture params for parent preview with immutable cache', async () => {
    const practice = parseImmutableItem(
      await as(running.server, parent).get(
        familyItemPath(acquiredFamily.id, LESSON_BOOK, 'rhythm-practice-1', practiceHash),
      ),
    );
    expect(practice.files).toBe(`/api/books/${LESSON_BOOK}/items/rhythm-practice-1/files/`);
    const parts = practice.item.params?.['parts'] as Array<Record<string, unknown>>;
    expect(parts[0]?.['answer']).toEqual(['3/4']);

    const lecture = parseImmutableItem(
      await as(running.server, parent).get(
        familyItemPath(acquiredFamily.id, LESSON_BOOK, 'rhythm-intro', lectureHash),
      ),
    );
    expect(lecture.item.params?.['title']).toBe('基础节拍');
    expect(lecture.item.params?.['prompt']).toBe('看下方一小节乐谱，判断它的拍号。');
  });

  it('refuses parent preview on an unacquired active book with 409 book_not_acquired', async () => {
    const response = await as(running.server, parent).get(
      familyItemPath(unacquiredFamily.id, LESSON_BOOK, 'rhythm-practice-1', practiceHash),
    );

    expect(outcomesOf([response])).toEqual([[409, 'book_not_acquired']]);
    expect(response.headers['cache-control']).toBeUndefined();
  });

  it('redacts answers on child practice items while keeping lecture interactive answers', async () => {
    const practice = parseImmutableItem(
      await asChild(running.server, child.id).get(
        childItemPath(LESSON_BOOK, 'rhythm-practice-1', practiceHash),
      ),
    );
    const parts = practice.item.params?.['parts'] as Array<Record<string, unknown>>;
    expect(parts.every((part) => !Object.hasOwn(part, 'answer'))).toBe(true);

    const lecture = parseImmutableItem(
      await asChild(running.server, child.id).get(
        childItemPath(LESSON_BOOK, 'rhythm-intro', lectureHash),
      ),
    );
    expect(lecture.item.params?.['title']).toBe('基础节拍');
    expect(lecture.item.params?.['answer']).toEqual(['4/4']);
  });

  it('refuses missing or mismatched item content hashes with 404 item_not_found and no immutable cache', async () => {
    const responses = [
      await as(running.server, parent).get(
        familyItemPath(acquiredFamily.id, LESSON_BOOK, 'rhythm-practice-1', '0'.repeat(64)),
      ),
      await as(running.server, parent).get(
        familyItemPath(acquiredFamily.id, LESSON_BOOK, 'rhythm-practice-1'),
      ),
      await asChild(running.server, child.id).get(
        childItemPath(LESSON_BOOK, 'rhythm-practice-1', '0'.repeat(64)),
      ),
    ];

    expect(outcomesOf(responses)).toEqual([
      [404, 'item_not_found'],
      [404, 'item_not_found'],
      [404, 'item_not_found'],
    ]);
    for (const response of responses) {
      expect(response.headers['cache-control']).toBeUndefined();
    }
  });

  it('serves item asset files with media types and immutable cache, refusing wrong v and item.yaml', async () => {
    const mp3 = await asChild(running.server, child.id).get(
      itemFileUrl(LESSON_BOOK, 'rhythm-intro', 'narration/lines-intro.mp3', lectureHash),
    );
    expect(mp3.status).toBe(200);
    expect(mp3.headers['content-type']).toMatch(/^audio\/mpeg/);
    expect(mp3.headers['cache-control']).toBe(IMMUTABLE);
    expect((mp3.body as Buffer).length).toBeGreaterThan(0);

    const manifest = await as(running.server, parent).get(
      itemFileUrl(LESSON_BOOK, 'rhythm-intro', 'narration/manifest.json', lectureHash),
    );
    expect(manifest.status).toBe(200);
    expect(manifest.headers['content-type']).toMatch(/^application\/json/);
    expect(manifest.headers['cache-control']).toBe(IMMUTABLE);

    const refused = [
      await asChild(running.server, child.id).get(
        itemFileUrl(LESSON_BOOK, 'rhythm-intro', 'narration/lines-intro.mp3', '0'.repeat(64)),
      ),
      await asChild(running.server, child.id).get(
        itemFileUrl(LESSON_BOOK, 'rhythm-intro', 'item.yaml', lectureHash),
      ),
    ];
    expect(outcomesOf(refused)).toEqual([
      [404, 'not_found'],
      [404, 'not_found'],
    ]);
    for (const response of refused) {
      expect(response.headers['cache-control']).toBeUndefined();
    }
  });
});
