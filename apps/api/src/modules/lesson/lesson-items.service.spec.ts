import {
  lessonItemRow,
  stubLessonAccess,
  stubLessonLoader,
  TEST_BOOK_ID,
  TEST_CHILD_ID,
  TEST_FAMILY_ID,
  TEST_ITEM_HASH,
  testLectureItem,
  testLectureWorkflow,
  testPracticeItem,
  testTheme,
} from '../../../test/support/lesson-unit-fixtures.js';
import type { LoadedLessonItem } from './lesson-content-loader.js';
import { itemFilesPrefix, LessonItemsService } from './lesson-items.service.js';
import type { LessonItemWithUnitRecord } from './lesson.repository.js';

describe('LessonItemsService', () => {
  function createService(
    options: {
      access?: { status: 'active' | 'inactive'; acquired: boolean } | undefined;
      assignment?: { familyId: string } | undefined;
      row?: LessonItemWithUnitRecord | undefined;
      loaded?: LoadedLessonItem | undefined;
      unlocked?: boolean;
    } = {},
  ) {
    return new LessonItemsService(stubLessonAccess(options), stubLessonLoader(options));
  }

  it('returns unredacted practice item for parent preview with files prefix', async () => {
    const service = createService();

    const payload = await service.familyItem(
      TEST_FAMILY_ID,
      TEST_BOOK_ID,
      'rhythm-practice-1',
      TEST_ITEM_HASH,
    );

    expect(payload.files).toBe(itemFilesPrefix(TEST_BOOK_ID, 'rhythm-practice-1'));
    expect(payload.item.params).toEqual(testPracticeItem.params);
  });

  it('returns 409 book_not_acquired when parent previews an unacquired active book', async () => {
    const service = createService({ access: { status: 'active', acquired: false } });

    await expect(
      service.familyItem(TEST_FAMILY_ID, TEST_BOOK_ID, 'rhythm-practice-1', TEST_ITEM_HASH),
    ).rejects.toMatchObject({ code: 'book_not_acquired' });
  });

  it('returns 404 book_not_found when parent previews a missing or unacquired inactive book', async () => {
    for (const access of [undefined, { status: 'inactive' as const, acquired: false }]) {
      const service = createService({ access });
      await expect(
        service.familyItem(TEST_FAMILY_ID, TEST_BOOK_ID, 'rhythm-practice-1', TEST_ITEM_HASH),
      ).rejects.toMatchObject({ code: 'book_not_found' });
    }
  });

  it('redacts backend-only answer parameters on practices for a child', async () => {
    const service = createService();

    const payload = await service.childItem(
      TEST_CHILD_ID,
      TEST_BOOK_ID,
      'rhythm-practice-1',
      TEST_ITEM_HASH,
    );

    expect(payload.item.params).toEqual({
      title: '拍号选择',
      parts: [{ tag: '(a)' }, { tag: '(b)', points: [{ item: 'top' }, { item: 'bottom' }] }],
    });
    expect(JSON.stringify(payload.item)).not.toContain('3/4');
  });

  it('keeps interactive answer parameters on lectures for a child', async () => {
    const service = createService({
      row: lessonItemRow('lecture'),
      loaded: { item: testLectureItem, workflow: testLectureWorkflow, theme: testTheme },
    });

    const payload = await service.childItem(
      TEST_CHILD_ID,
      TEST_BOOK_ID,
      'rhythm-intro',
      TEST_ITEM_HASH,
    );

    expect(payload.item.params).toEqual(testLectureItem.params);
  });

  it('returns 404 item_not_found on hash mismatch, missing item row or missing storage document', async () => {
    await expect(
      createService().childItem(TEST_CHILD_ID, TEST_BOOK_ID, 'rhythm-practice-1', '0'.repeat(64)),
    ).rejects.toMatchObject({ code: 'item_not_found' });

    await expect(
      createService({ row: undefined }).familyItem(
        TEST_FAMILY_ID,
        TEST_BOOK_ID,
        'rhythm-practice-1',
        TEST_ITEM_HASH,
      ),
    ).rejects.toMatchObject({ code: 'item_not_found' });

    await expect(
      createService({ loaded: undefined }).childItem(
        TEST_CHILD_ID,
        TEST_BOOK_ID,
        'rhythm-practice-1',
        TEST_ITEM_HASH,
      ),
    ).rejects.toMatchObject({ code: 'item_not_found' });
  });

  it('returns 404 book_not_found when child is not assigned the book', async () => {
    await expect(
      createService({ assignment: undefined }).childItem(
        TEST_CHILD_ID,
        TEST_BOOK_ID,
        'rhythm-practice-1',
        TEST_ITEM_HASH,
      ),
    ).rejects.toMatchObject({ code: 'book_not_found' });
  });

  it('rejects locked paid-unit items with 403 unit_locked and allows them once unlocked', async () => {
    const locked = createService({ row: lessonItemRow('practice', false), unlocked: false });
    await expect(
      locked.familyItem(TEST_FAMILY_ID, TEST_BOOK_ID, 'rhythm-practice-1', TEST_ITEM_HASH),
    ).rejects.toMatchObject({ code: 'unit_locked' });
    await expect(
      locked.childItem(TEST_CHILD_ID, TEST_BOOK_ID, 'rhythm-practice-1', TEST_ITEM_HASH),
    ).rejects.toMatchObject({ code: 'unit_locked' });

    const unlocked = createService({ row: lessonItemRow('practice', false), unlocked: true });
    await expect(
      unlocked.familyItem(TEST_FAMILY_ID, TEST_BOOK_ID, 'rhythm-practice-1', TEST_ITEM_HASH),
    ).resolves.toMatchObject({ files: itemFilesPrefix(TEST_BOOK_ID, 'rhythm-practice-1') });
    await expect(
      unlocked.childItem(TEST_CHILD_ID, TEST_BOOK_ID, 'rhythm-practice-1', TEST_ITEM_HASH),
    ).resolves.toMatchObject({ files: itemFilesPrefix(TEST_BOOK_ID, 'rhythm-practice-1') });
  });
});
