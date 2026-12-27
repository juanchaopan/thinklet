import {
  lessonItemRow,
  stubLessonAccess,
  stubLessonLoader,
  TEST_BOOK_ID,
  TEST_CHILD_ID,
  TEST_FAMILY_ID,
  testPracticeItem,
  testPracticeWorkflow,
  testTheme,
} from '../../../test/support/lesson-unit-fixtures.js';
import type { AuditService } from '../audit/audit.service.js';
import type { LoadedLessonItem } from './lesson-content-loader.js';
import { LessonProgressService } from './lesson-progress.service.js';
import {
  AssignmentGoneError,
  type LessonItemWithUnitRecord,
  type LessonRepository,
} from './lesson.repository.js';

const TRANSACTION = { transaction: 'lesson-progress' };

describe('LessonProgressService', () => {
  function setup(
    options: {
      assignment?: { familyId: string } | undefined;
      row?: LessonItemWithUnitRecord | undefined;
      loaded?: LoadedLessonItem | undefined;
      unlocked?: boolean;
      insertedLectureView?: boolean;
      updatedSession?: boolean;
    } = {},
  ) {
    const store = {
      upsertPracticeResult: vi.fn(() => Promise.resolve()),
      insertLectureView: vi.fn(() => Promise.resolve(options.insertedLectureView ?? true)),
      insertStudySession: vi.fn(() => Promise.resolve('session-uuid')),
      updateStudySessionSeconds: vi.fn(() => Promise.resolve(options.updatedSession ?? true)),
    };
    const repository = {
      ...store,
      transaction: vi.fn((work: (s: typeof store, tx: unknown) => Promise<unknown>) =>
        work(store, TRANSACTION),
      ),
    };
    const audit = { record: vi.fn(() => Promise.resolve()) };
    const service = new LessonProgressService(
      repository as unknown as LessonRepository,
      stubLessonAccess(options),
      stubLessonLoader(options),
      audit as unknown as AuditService,
    );
    return { service, store, audit };
  }

  describe('submitPracticePart', () => {
    it('scores a single-point part, upserts result and writes practice.submitted audit', async () => {
      const { service, store, audit } = setup();

      const scored = await service.submitPracticePart({
        childId: TEST_CHILD_ID,
        bookId: TEST_BOOK_ID,
        name: 'rhythm-practice-1',
        tag: '(a)',
        answers: { '': '3/4' },
      });

      expect(scored).toEqual({
        result: 'right',
        points: [{ id: '', right: true, correct: '3/4' }],
      });
      expect(store.upsertPracticeResult).toHaveBeenCalledWith({
        childId: TEST_CHILD_ID,
        bookId: TEST_BOOK_ID,
        item: 'rhythm-practice-1',
        part: '(a)',
        result: 'right',
      });
      expect(audit.record).toHaveBeenCalledWith(TRANSACTION, {
        actor: { kind: 'child', id: TEST_CHILD_ID },
        action: 'practice.submitted',
        targetId: `${TEST_BOOK_ID}/rhythm-practice-1`,
        familyId: TEST_FAMILY_ID,
        details: { part: '(a)', result: 'right' },
      });
    });

    it('scores multi-point answers and blank hand-ins (result: none)', async () => {
      const { service, store } = setup();

      const partial = await service.submitPracticePart({
        childId: TEST_CHILD_ID,
        bookId: TEST_BOOK_ID,
        name: 'rhythm-practice-1',
        tag: '(b)',
        answers: { top: '6', bottom: '4' },
      });
      const blank = await service.submitPracticePart({
        childId: TEST_CHILD_ID,
        bookId: TEST_BOOK_ID,
        name: 'rhythm-practice-1',
        tag: '(b)',
        answers: {},
      });

      expect(partial).toEqual({
        result: 'wrong',
        points: [
          { id: 'top', right: true, correct: '6' },
          { id: 'bottom', right: false, correct: '8' },
        ],
      });
      expect(blank.result).toBe('none');
      expect(store.upsertPracticeResult).toHaveBeenLastCalledWith({
        childId: TEST_CHILD_ID,
        bookId: TEST_BOOK_ID,
        item: 'rhythm-practice-1',
        part: '(b)',
        result: 'none',
      });
    });

    it('scores unordered multi-solution set answers (right, wrong, and none on empty array)', async () => {
      const setItem = {
        ...testPracticeItem,
        params: {
          title: '多解集合练习',
          parts: [
            { tag: '(a)', answer: { set: ['11', '13'] } },
            {
              tag: '(b)',
              answer: {
                sets: [
                  ['2', '6'],
                  ['3', '4'],
                ],
              },
            },
          ],
        },
      };
      const { service, store } = setup({
        loaded: { item: setItem, workflow: testPracticeWorkflow, theme: testTheme },
      });

      const rightReversed = await service.submitPracticePart({
        childId: TEST_CHILD_ID,
        bookId: TEST_BOOK_ID,
        name: 'rhythm-practice-1',
        tag: '(a)',
        answers: { '': ['13', '11', '13'] },
      });
      expect(rightReversed).toEqual({
        result: 'right',
        points: [{ id: '', right: true, correct: ['11', '13'] }],
      });

      const wrongPartial = await service.submitPracticePart({
        childId: TEST_CHILD_ID,
        bookId: TEST_BOOK_ID,
        name: 'rhythm-practice-1',
        tag: '(b)',
        answers: { '': ['2', '3'] },
      });
      expect(wrongPartial).toEqual({
        result: 'wrong',
        points: [{ id: '', right: false, correct: ['2', '6'] }],
      });

      const emptySet = await service.submitPracticePart({
        childId: TEST_CHILD_ID,
        bookId: TEST_BOOK_ID,
        name: 'rhythm-practice-1',
        tag: '(a)',
        answers: { '': [] },
      });
      expect(emptySet).toEqual({
        result: 'none',
        points: [{ id: '', right: false, correct: ['11', '13'] }],
      });
      expect(store.upsertPracticeResult).toHaveBeenLastCalledWith({
        childId: TEST_CHILD_ID,
        bookId: TEST_BOOK_ID,
        item: 'rhythm-practice-1',
        part: '(a)',
        result: 'none',
      });
    });

    it('rejects unknown answer point ids with 400 invalid_request and writes nothing', async () => {
      const { service, store, audit } = setup();

      await expect(
        service.submitPracticePart({
          childId: TEST_CHILD_ID,
          bookId: TEST_BOOK_ID,
          name: 'rhythm-practice-1',
          tag: '(b)',
          answers: { top: '6', stranger: '1' },
        }),
      ).rejects.toMatchObject({
        code: 'invalid_request',
        fields: [{ path: 'answers.stranger', code: 'invalid' }],
      });
      expect(store.upsertPracticeResult).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('rejects a lecture item or unknown part tag with 404 item_not_found', async () => {
      const lecture = setup({ row: lessonItemRow('lecture') });
      await expect(
        lecture.service.submitPracticePart({
          childId: TEST_CHILD_ID,
          bookId: TEST_BOOK_ID,
          name: 'rhythm-intro',
          tag: '(a)',
          answers: {},
        }),
      ).rejects.toMatchObject({ code: 'item_not_found' });

      const unknownTag = setup();
      await expect(
        unknownTag.service.submitPracticePart({
          childId: TEST_CHILD_ID,
          bookId: TEST_BOOK_ID,
          name: 'rhythm-practice-1',
          tag: '(z)',
          answers: {},
        }),
      ).rejects.toMatchObject({ code: 'item_not_found' });
    });

    it('translates AssignmentGoneError during upsert into 404 book_not_found', async () => {
      const { service, store } = setup();
      store.upsertPracticeResult.mockRejectedValueOnce(new AssignmentGoneError());

      await expect(
        service.submitPracticePart({
          childId: TEST_CHILD_ID,
          bookId: TEST_BOOK_ID,
          name: 'rhythm-practice-1',
          tag: '(a)',
          answers: {},
        }),
      ).rejects.toMatchObject({ code: 'book_not_found' });
    });
  });

  describe('markLectureWatched', () => {
    it('writes lecture.finished audit only on the first completion', async () => {
      const first = setup({ row: lessonItemRow('lecture'), insertedLectureView: true });
      await first.service.markLectureWatched(TEST_CHILD_ID, TEST_BOOK_ID, 'rhythm-intro');
      expect(first.audit.record).toHaveBeenCalledWith(TRANSACTION, {
        actor: { kind: 'child', id: TEST_CHILD_ID },
        action: 'lecture.finished',
        targetId: `${TEST_BOOK_ID}/rhythm-intro`,
        familyId: TEST_FAMILY_ID,
      });

      const repeat = setup({ row: lessonItemRow('lecture'), insertedLectureView: false });
      await repeat.service.markLectureWatched(TEST_CHILD_ID, TEST_BOOK_ID, 'rhythm-intro');
      expect(repeat.audit.record).not.toHaveBeenCalled();
    });

    it('rejects a practice item with 404 item_not_found', async () => {
      const { service } = setup({ row: lessonItemRow('practice') });

      await expect(
        service.markLectureWatched(TEST_CHILD_ID, TEST_BOOK_ID, 'rhythm-practice-1'),
      ).rejects.toMatchObject({ code: 'item_not_found' });
    });
  });

  describe('study sessions', () => {
    it('creates a study session for an assigned item without writing an audit event', async () => {
      const { service, audit } = setup({ row: lessonItemRow('lecture') });

      expect(await service.startStudySession(TEST_CHILD_ID, TEST_BOOK_ID, 'rhythm-intro')).toEqual({
        id: 'session-uuid',
      });
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('rejects missing items on start and missing/foreign sessions on update', async () => {
      const missingItem = setup({ row: undefined });
      await expect(
        missingItem.service.startStudySession(TEST_CHILD_ID, TEST_BOOK_ID, 'nope'),
      ).rejects.toMatchObject({ code: 'item_not_found' });

      const missingSession = setup({ updatedSession: false });
      await expect(
        missingSession.service.updateStudySession(TEST_CHILD_ID, 'other-session', 30),
      ).rejects.toMatchObject({ code: 'not_found' });
    });
  });

  describe('unit unlock gating', () => {
    it('blocks submission, watched, and study sessions on locked units with 403 unit_locked without writing', async () => {
      const lockedPractice = setup({ row: lessonItemRow('practice', false), unlocked: false });
      await expect(
        lockedPractice.service.submitPracticePart({
          childId: TEST_CHILD_ID,
          bookId: TEST_BOOK_ID,
          name: 'rhythm-practice-1',
          tag: '(a)',
          answers: { '': '3/4' },
        }),
      ).rejects.toMatchObject({ code: 'unit_locked' });
      expect(lockedPractice.store.upsertPracticeResult).not.toHaveBeenCalled();
      expect(lockedPractice.audit.record).not.toHaveBeenCalled();

      const lockedLecture = setup({ row: lessonItemRow('lecture', false), unlocked: false });
      await expect(
        lockedLecture.service.markLectureWatched(TEST_CHILD_ID, TEST_BOOK_ID, 'rhythm-intro'),
      ).rejects.toMatchObject({ code: 'unit_locked' });
      await expect(
        lockedLecture.service.startStudySession(TEST_CHILD_ID, TEST_BOOK_ID, 'rhythm-intro'),
      ).rejects.toMatchObject({ code: 'unit_locked' });
      expect(lockedLecture.store.insertLectureView).not.toHaveBeenCalled();
      expect(lockedLecture.store.insertStudySession).not.toHaveBeenCalled();
      expect(lockedLecture.audit.record).not.toHaveBeenCalled();
    });

    it('allows submission, watched, and study sessions on paid units once the book is unlocked', async () => {
      const unlockedPractice = setup({ row: lessonItemRow('practice', false), unlocked: true });
      await expect(
        unlockedPractice.service.submitPracticePart({
          childId: TEST_CHILD_ID,
          bookId: TEST_BOOK_ID,
          name: 'rhythm-practice-1',
          tag: '(a)',
          answers: { '': '3/4' },
        }),
      ).resolves.toMatchObject({ result: 'right' });

      const unlockedLecture = setup({ row: lessonItemRow('lecture', false), unlocked: true });
      await expect(
        unlockedLecture.service.markLectureWatched(TEST_CHILD_ID, TEST_BOOK_ID, 'rhythm-intro'),
      ).resolves.toBeUndefined();
      await expect(
        unlockedLecture.service.startStudySession(TEST_CHILD_ID, TEST_BOOK_ID, 'rhythm-intro'),
      ).resolves.toEqual({ id: 'session-uuid' });
    });
  });
});
