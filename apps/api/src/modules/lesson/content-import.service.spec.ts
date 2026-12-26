import type { CheckedBook } from '@thinklet/engine';
import type { StorageService } from '../../infrastructure/storage/storage.service.js';
import type { ContentImportRepository, RecordedChildren } from './content-import.repository.js';
import {
  buildLessonRows,
  collectGradeNotices,
  ContentImportError,
  ContentImportService,
  findMissingItemRecords,
  formatMissingRecord,
  itemHashKey,
} from './content-import.service.js';

const sampleBook: CheckedBook = {
  id: 'abrsm-theory-grade-5',
  units: [
    {
      no: '1',
      title: '基础节拍',
      free: true,
      lecture: {
        name: 'rhythm-intro',
        kind: 'lecture',
        no: '1',
        title: '基础节拍',
        workflow: 'sample-lecture',
        theme: 'warm-paper',
        grades: { from: 'grade-4', to: 'grade-8' },
        components: ['sound', 'stage-glass', 'narration', 'score'],
        parts: [],
      },
      practices: [
        {
          name: 'rhythm-practice-1',
          kind: 'practice',
          no: '1-1',
          title: '拍号练习一',
          workflow: 'sample-practice',
          theme: 'warm-paper',
          grades: { from: 'grade-1', to: 'grade-3' },
          components: ['sound', 'stage-glass', 'submit-button', 'part-card', 'choice'],
          parts: ['(a)', '(b)'],
        },
      ],
    },
    {
      no: '2',
      title: '进阶音高',
      free: false,
      lecture: {
        name: 'pitch-intro',
        kind: 'lecture',
        no: '2',
        title: '进阶音高',
        workflow: 'sample-lecture',
        theme: 'warm-paper',
        grades: { from: 'grade-4', to: 'grade-8' },
        components: ['sound', 'stage-glass', 'narration', 'score'],
        parts: [],
      },
      practices: [],
    },
  ],
};

const emptyRecorded: RecordedChildren = {
  lectureViews: [],
  studySessions: [],
  practiceResults: [],
};

function createRepository(bookId: string) {
  const replaceAll = vi.fn((_units, _items, verify: (r: RecordedChildren) => void) => {
    verify(emptyRecorded);
    return Promise.resolve();
  });
  const repository = {
    listBooks: vi.fn().mockResolvedValue([{ id: bookId, teachingGradeId: 'grade-1' }]),
    listGradeLevels: vi.fn().mockResolvedValue({ 'grade-1': 1 }),
    listRecordedChildren: vi.fn().mockResolvedValue(emptyRecorded),
    replaceAll,
  } as unknown as ContentImportRepository;
  return { repository, replaceAll };
}

describe('content-import rules', () => {
  it('builds unit titles, free flags, positions from 0, parts and component closure', () => {
    const hashA = 'a'.repeat(64);
    const hashB = 'b'.repeat(64);
    const hashC = 'c'.repeat(64);
    const hashes = new Map([
      [itemHashKey('abrsm-theory-grade-5', 'rhythm-intro'), hashA],
      [itemHashKey('abrsm-theory-grade-5', 'rhythm-practice-1'), hashB],
      [itemHashKey('abrsm-theory-grade-5', 'pitch-intro'), hashC],
    ]);

    const { units, items } = buildLessonRows([sampleBook], hashes);

    expect(units).toEqual([
      { bookId: 'abrsm-theory-grade-5', number: 1, title: '基础节拍', free: true },
      { bookId: 'abrsm-theory-grade-5', number: 2, title: '进阶音高', free: false },
    ]);
    expect(items).toEqual([
      {
        bookId: 'abrsm-theory-grade-5',
        name: 'rhythm-intro',
        unit: 1,
        position: 0,
        kind: 'lecture',
        parts: [],
        components: ['sound', 'stage-glass', 'narration', 'score'],
        sha256: hashA,
      },
      {
        bookId: 'abrsm-theory-grade-5',
        name: 'rhythm-practice-1',
        unit: 1,
        position: 1,
        kind: 'practice',
        parts: ['(a)', '(b)'],
        components: ['sound', 'stage-glass', 'submit-button', 'part-card', 'choice'],
        sha256: hashB,
      },
      {
        bookId: 'abrsm-theory-grade-5',
        name: 'pitch-intro',
        unit: 2,
        position: 0,
        kind: 'lecture',
        parts: [],
        components: ['sound', 'stage-glass', 'narration', 'score'],
        sha256: hashC,
      },
    ]);
  });

  it('collects non-fatal grade notices when workflow grades omit the book teaching grade', () => {
    const notices = collectGradeNotices(
      [sampleBook],
      [{ id: 'abrsm-theory-grade-5', teachingGradeId: 'grade-6' }],
      { 'grade-1': 1, 'grade-3': 3, 'grade-4': 4, 'grade-6': 6, 'grade-8': 8 },
    );

    expect(notices).toEqual([
      {
        book: 'abrsm-theory-grade-5',
        item: 'rhythm-practice-1',
        workflow: 'sample-practice',
        from: 'grade-1',
        to: 'grade-3',
        teaching: 'grade-6',
      },
    ]);
  });

  it('detects removed items and removed practice parts with distinct child counts', () => {
    const recorded: RecordedChildren = {
      lectureViews: [
        { bookId: 'abrsm-theory-grade-5', item: 'rhythm-intro', childId: 'c1' },
        { bookId: 'abrsm-theory-grade-5', item: 'deleted-lecture', childId: 'c1' },
      ],
      studySessions: [
        { bookId: 'abrsm-theory-grade-5', item: 'deleted-lecture', childId: 'c1' },
        { bookId: 'abrsm-theory-grade-5', item: 'deleted-lecture', childId: 'c2' },
        { bookId: 'abrsm-theory-grade-5', item: 'rhythm-practice-1', childId: 'c1' },
      ],
      practiceResults: [
        { bookId: 'abrsm-theory-grade-5', item: 'rhythm-practice-1', part: '(a)', childId: 'c1' },
        { bookId: 'abrsm-theory-grade-5', item: 'rhythm-practice-1', part: '(c)', childId: 'c1' },
        { bookId: 'abrsm-theory-grade-5', item: 'rhythm-practice-1', part: '(c)', childId: 'c2' },
        { bookId: 'abrsm-theory-grade-5', item: 'deleted-practice', part: '(a)', childId: 'c3' },
        { bookId: 'abrsm-theory-grade-5', item: 'deleted-practice', part: '(b)', childId: 'c3' },
      ],
    };

    const missing = findMissingItemRecords([sampleBook], recorded);

    expect(missing).toEqual([
      { bookId: 'abrsm-theory-grade-5', item: 'deleted-lecture', children: 2 },
      { bookId: 'abrsm-theory-grade-5', item: 'deleted-practice', children: 1 },
      { bookId: 'abrsm-theory-grade-5', item: 'rhythm-practice-1', part: '(c)', children: 2 },
    ]);
    const [first, , third] = missing;
    expect(first).toBeDefined();
    expect(third).toBeDefined();
    if (first && third) {
      expect(formatMissingRecord(first)).toContain('deleted-lecture');
      expect(formatMissingRecord(third)).toContain('小题 (c)');
    }
  });

  it('formats ContentImportError for validation problems and missing records', () => {
    const invalid = ContentImportError.forProblems([
      { file: 'books/b1/book.yaml', message: '缺少 units' },
    ]);
    expect(invalid.message).toContain('books/b1/book.yaml：缺少 units');

    const refused = ContentImportError.forMissingRecords([
      { bookId: 'b1', item: 'p1', part: '(b)', children: 3 },
    ]);
    expect(refused.message).toContain('p1');
    expect(refused.message).toContain('(b)');
    expect(refused.message).toContain('3');
  });

  it('imports cleanly when the bucket has no lesson content for any book', async () => {
    const { repository, replaceAll } = createRepository('abc-songs');
    const storage = {
      listKeys: vi.fn().mockResolvedValue(['books/abc-songs/cover.png']),
      getObject: vi.fn(),
    } as unknown as StorageService;

    const summary = await new ContentImportService(repository, storage).importContent();

    expect(summary).toEqual({ books: 0, units: 0, items: 0, gradeNotices: [] });
    expect(replaceAll).toHaveBeenCalledWith([], [], expect.any(Function));
  });

  it('refuses to write when content validation fails', async () => {
    const { repository, replaceAll } = createRepository('b1');
    const storage = {
      listKeys: vi.fn().mockResolvedValue(['books/b1/book.yaml']),
      getObject: vi.fn().mockResolvedValue({
        body: Buffer.from('units: []\n'),
        contentType: 'application/yaml',
        metadata: {},
      }),
    } as unknown as StorageService;

    await expect(new ContentImportService(repository, storage).importContent()).rejects.toThrow(
      ContentImportError,
    );
    expect(replaceAll).not.toHaveBeenCalled();
  });
});
