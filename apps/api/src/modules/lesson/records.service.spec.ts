import type { RecordsItemsPayload } from '@thinklet/contracts';
import type { Executor } from '../../infrastructure/database/database.module.js';
import type { AuditService } from '../audit/audit.service.js';
import type { ContentImportRepository, RecordedChildren } from './content-import.repository.js';
import type { RecordsRepository } from './records.repository.js';
import {
  allowedFromRecordsItems,
  formatDeletedRecord,
  parseRecordsItems,
  planRecordDeletions,
  RecordsError,
  RecordsService,
} from './records.service.js';

const bookPayload: RecordsItemsPayload = {
  workflows: {
    'lec-flow': { from: 'grade-4', to: 'grade-8' },
    'prac-flow': { from: 'grade-1', to: 'grade-3' },
  },
  books: [
    {
      id: 'theory-book',
      items: [
        { name: 'intro-lesson', kind: 'lecture', workflow: 'lec-flow' },
        { name: 'drill-one', kind: 'practice', workflow: 'prac-flow', parts: ['p1'] },
      ],
    },
  ],
};

const seededRecords: RecordedChildren = {
  lectureViews: [
    { bookId: 'theory-book', item: 'intro-lesson', childId: 'kid-1' },
    { bookId: 'theory-book', item: 'gone-lesson', childId: 'kid-1' },
  ],
  studySessions: [
    { bookId: 'theory-book', item: 'gone-lesson', childId: 'kid-1' },
    { bookId: 'theory-book', item: 'gone-lesson', childId: 'kid-2' },
    { bookId: 'theory-book', item: 'drill-one', childId: 'kid-1' },
  ],
  practiceResults: [
    { bookId: 'theory-book', item: 'drill-one', part: 'p1', childId: 'kid-1' },
    { bookId: 'theory-book', item: 'drill-one', part: 'p2', childId: 'kid-1' },
    { bookId: 'theory-book', item: 'drill-one', part: 'p3', childId: 'kid-1' },
    { bookId: 'theory-book', item: 'drill-one', part: 'p3', childId: 'kid-2' },
    { bookId: 'theory-book', item: 'gone-drill', part: 'p1', childId: 'kid-3' },
  ],
};

describe('parseRecordsItems', () => {
  it('parses valid RECORDS_ITEMS JSON', () => {
    expect(parseRecordsItems(JSON.stringify(bookPayload))).toEqual(bookPayload);
  });

  it('rejects empty, malformed JSON, and schema-invalid payloads with RecordsError', () => {
    expect(() => parseRecordsItems(undefined)).toThrow(RecordsError);
    expect(() => parseRecordsItems('   ')).toThrow(RecordsError);
    expect(() => parseRecordsItems('{bad')).toThrow(RecordsError);
    expect(() => parseRecordsItems('{"workflows":{}}')).toThrow(RecordsError);
  });
});

describe('planRecordDeletions', () => {
  it('groups whole-item removals and parts-only removals with distinct child counts', () => {
    const plans = planRecordDeletions(allowedFromRecordsItems(bookPayload), seededRecords);

    expect(plans).toEqual([
      {
        deletion: {
          bookId: 'theory-book',
          item: 'drill-one',
          deleteLectureViews: false,
          deleteStudySessions: false,
          deleteAllPracticeResults: false,
          deleteParts: ['p2', 'p3'],
        },
        summary: {
          bookId: 'theory-book',
          item: 'drill-one',
          parts: ['p2', 'p3'],
          children: 2,
        },
      },
      {
        deletion: {
          bookId: 'theory-book',
          item: 'gone-drill',
          deleteLectureViews: false,
          deleteStudySessions: false,
          deleteAllPracticeResults: true,
          deleteParts: [],
        },
        summary: {
          bookId: 'theory-book',
          item: 'gone-drill',
          children: 1,
        },
      },
      {
        deletion: {
          bookId: 'theory-book',
          item: 'gone-lesson',
          deleteLectureViews: true,
          deleteStudySessions: true,
          deleteAllPracticeResults: false,
          deleteParts: [],
        },
        summary: {
          bookId: 'theory-book',
          item: 'gone-lesson',
          children: 2,
        },
      },
    ]);
  });

  it('keeps deleteParts when a kept practice has both stale lecture_views and removed practice parts', () => {
    const mixedRecords: RecordedChildren = {
      lectureViews: [{ bookId: 'theory-book', item: 'drill-one', childId: 'kid-1' }],
      studySessions: [{ bookId: 'theory-book', item: 'drill-one', childId: 'kid-1' }],
      practiceResults: [
        { bookId: 'theory-book', item: 'drill-one', part: 'p1', childId: 'kid-1' },
        { bookId: 'theory-book', item: 'drill-one', part: 'p2', childId: 'kid-2' },
      ],
    };

    const plans = planRecordDeletions(allowedFromRecordsItems(bookPayload), mixedRecords);

    expect(plans).toEqual([
      {
        deletion: {
          bookId: 'theory-book',
          item: 'drill-one',
          deleteLectureViews: true,
          deleteStudySessions: false,
          deleteAllPracticeResults: false,
          deleteParts: ['p2'],
        },
        summary: {
          bookId: 'theory-book',
          item: 'drill-one',
          parts: ['p2'],
          children: 2,
        },
      },
    ]);
  });

  it('formats deleted record summaries and missing record errors cleanly', () => {
    expect(formatDeletedRecord({ bookId: 'b1', item: 'i1', children: 2 })).toContain('2 个孩子');
    expect(
      formatDeletedRecord({ bookId: 'b1', item: 'i2', parts: ['p2', 'p3'], children: 1 }),
    ).toContain('p2、p3');

    const error = RecordsError.forMissingRecords([
      { bookId: 'b1', item: 'i1', children: 2 },
      { bookId: 'b1', item: 'i2', part: 'p2', children: 1 },
    ]);
    expect(error.message).toContain('i1');
    expect(error.message).toContain('p2');
  });
});

describe('RecordsService', () => {
  const tx = { transaction: 'records' } as unknown as Executor;

  function createService(recorded: RecordedChildren = seededRecords) {
    const contentImportRepository = {
      listBooks: vi.fn().mockResolvedValue([{ id: 'theory-book', teachingGradeId: 'grade-6' }]),
      listGradeLevels: vi.fn().mockResolvedValue({
        'grade-1': 1,
        'grade-3': 3,
        'grade-4': 4,
        'grade-6': 6,
        'grade-8': 8,
      }),
      listRecordedChildren: vi.fn().mockResolvedValue(recorded),
    } as unknown as ContentImportRepository;
    const deleteItemRecords = vi.fn().mockResolvedValue(undefined);
    const recordsRepository = {
      runInTransaction: vi.fn((work: (executor: Executor) => Promise<unknown>) => work(tx)),
      deleteItemRecords,
    } as unknown as RecordsRepository;
    const auditRecord = vi.fn().mockResolvedValue(undefined);
    const auditService = { record: auditRecord } as unknown as AuditService;

    return {
      service: new RecordsService(contentImportRepository, recordsRepository, auditService),
      deleteItemRecords,
      auditRecord,
    };
  }

  it('reports missing items/parts with child counts and non-fatal grade notices on check', async () => {
    const { service } = createService();

    const result = await service.check(bookPayload);

    expect(result.missingRecords).toEqual([
      { bookId: 'theory-book', item: 'drill-one', part: 'p2', children: 1 },
      { bookId: 'theory-book', item: 'drill-one', part: 'p3', children: 2 },
      { bookId: 'theory-book', item: 'gone-drill', children: 1 },
      { bookId: 'theory-book', item: 'gone-lesson', children: 2 },
    ]);
    expect(result.gradeNotices).toEqual([
      {
        book: 'theory-book',
        item: 'drill-one',
        workflow: 'prac-flow',
        from: 'grade-1',
        to: 'grade-3',
        teaching: 'grade-6',
      },
    ]);
  });

  it('deletes only missing item/part records in one transaction and writes lesson.records_deleted audits', async () => {
    const { service, deleteItemRecords, auditRecord } = createService();

    const summary = await service.delete(bookPayload);

    expect(summary.deleted).toHaveLength(3);
    expect(deleteItemRecords).toHaveBeenCalledTimes(3);
    expect(auditRecord).toHaveBeenNthCalledWith(1, tx, {
      actor: { kind: 'system' },
      action: 'lesson.records_deleted',
      targetId: 'theory-book/drill-one',
      familyId: null,
      details: { parts: ['p2', 'p3'], children: 2 },
    });
    expect(auditRecord).toHaveBeenNthCalledWith(2, tx, {
      actor: { kind: 'system' },
      action: 'lesson.records_deleted',
      targetId: 'theory-book/gone-drill',
      familyId: null,
      details: { children: 1 },
    });
    expect(auditRecord).toHaveBeenNthCalledWith(3, tx, {
      actor: { kind: 'system' },
      action: 'lesson.records_deleted',
      targetId: 'theory-book/gone-lesson',
      familyId: null,
      details: { children: 2 },
    });
  });

  it('does nothing and writes no audit events when no records are orphaned', async () => {
    const { service, deleteItemRecords, auditRecord } = createService({
      lectureViews: [{ bookId: 'theory-book', item: 'intro-lesson', childId: 'kid-1' }],
      studySessions: [{ bookId: 'theory-book', item: 'drill-one', childId: 'kid-1' }],
      practiceResults: [{ bookId: 'theory-book', item: 'drill-one', part: 'p1', childId: 'kid-1' }],
    });

    const summary = await service.delete(bookPayload);

    expect(summary).toEqual({ deleted: [] });
    expect(deleteItemRecords).not.toHaveBeenCalled();
    expect(auditRecord).not.toHaveBeenCalled();
  });
});
