import type { StorageService } from '../../infrastructure/storage/storage.service.js';
import type { BookAccessService } from '../book/book-access.service.js';
import {
  contentTypeForFilePath,
  LessonFilesService,
  normalizeItemFilePath,
} from './lesson-files.service.js';
import type { LessonItemRecord, LessonRepository } from './lesson.repository.js';

const HASH = 'd'.repeat(64);
const BOOK_ID = 'abrsm-theory-grade-5';
const ITEM_NAME = 'rhythm-intro';

const ITEM_ROW: LessonItemRecord = {
  bookId: BOOK_ID,
  name: ITEM_NAME,
  unit: 1,
  position: 0,
  kind: 'lecture',
  parts: [],
  components: ['narration'],
  sha256: HASH,
};

describe('normalizeItemFilePath', () => {
  it('accepts clean relative paths given as a string or Express v5 segment array', () => {
    expect(normalizeItemFilePath(['narration', 'lines-intro.mp3'])).toBe(
      'narration/lines-intro.mp3',
    );
    expect(normalizeItemFilePath('narration/manifest.json')).toBe('narration/manifest.json');
  });

  it.each([
    undefined,
    '',
    [],
    [''],
    'item.yaml',
    'ITEM.YAML',
    ['item.yaml'],
    '../book.yaml',
    ['..', 'book.yaml'],
    ['narration', '..', 'item.yaml'],
    ['.', 'narration'],
    '/narration/lines-intro.mp3',
    'narration/lines-intro.mp3/',
    'narration//lines-intro.mp3',
    'narration\\lines-intro.mp3',
    'narration/lines-intro.mp3\0.png',
    'https://example.com/a.mp3',
  ])('rejects unsafe or forbidden path %j', (input) => {
    expect(normalizeItemFilePath(input)).toBeUndefined();
  });
});

describe('contentTypeForFilePath', () => {
  it('maps known extensions and falls back to application/octet-stream', () => {
    expect(contentTypeForFilePath('narration/a.mp3')).toBe('audio/mpeg');
    expect(contentTypeForFilePath('narration/manifest.json')).toBe(
      'application/json; charset=utf-8',
    );
    expect(contentTypeForFilePath('diagram.webp')).toBe('image/webp');
    expect(contentTypeForFilePath('raw.bin')).toBe('application/octet-stream');
  });
});

describe('LessonFilesService', () => {
  function createService(
    options: {
      parentAcquired?: boolean;
      childAssigned?: boolean;
      row?: LessonItemRecord | undefined;
      body?: Uint8Array | undefined;
    } = {},
  ) {
    const repository = {
      findItem: vi.fn(() => Promise.resolve('row' in options ? options.row : ITEM_ROW)),
    };
    const bookAccess = {
      hasParentAcquiredBook: vi.fn(() => Promise.resolve(options.parentAcquired ?? false)),
      findChildAssignment: vi.fn(() =>
        Promise.resolve(options.childAssigned ? { familyId: 'family-1' } : undefined),
      ),
    };
    const storage = {
      getObject: vi.fn(() =>
        Promise.resolve(
          options.body === undefined
            ? undefined
            : { body: options.body, contentType: 'audio/mpeg', metadata: {} },
        ),
      ),
    };
    const service = new LessonFilesService(
      repository as unknown as LessonRepository,
      bookAccess as unknown as BookAccessService,
      storage as unknown as StorageService,
    );
    return { service, storage };
  }

  it('serves the stored file to an authorized parent or assigned child', async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const forParent = createService({ parentAcquired: true, body: bytes });
    const forChild = createService({ childAssigned: true, body: bytes });

    expect(
      await forParent.service.file({
        actor: { parentId: 'parent-1' },
        bookId: BOOK_ID,
        name: ITEM_NAME,
        rawPath: ['narration', 'lines-intro.mp3'],
        version: HASH,
      }),
    ).toEqual({ body: bytes, contentType: 'audio/mpeg' });
    expect(forParent.storage.getObject).toHaveBeenCalledWith(
      `books/${BOOK_ID}/items/${ITEM_NAME}/narration/lines-intro.mp3`,
    );

    expect(
      await forChild.service.file({
        actor: { parentId: 'parent-without-book', childId: 'child-1' },
        bookId: BOOK_ID,
        name: ITEM_NAME,
        rawPath: ['narration', 'manifest.json'],
        version: HASH,
      }),
    ).toEqual({ body: bytes, contentType: 'application/json; charset=utf-8' });
  });

  it('returns 404 not_found when unauthorized, hash mismatches, path is unsafe or file is missing', async () => {
    const bytes = new Uint8Array([1]);

    const unauthorized = createService({
      parentAcquired: false,
      childAssigned: false,
      body: bytes,
    });
    await expect(
      unauthorized.service.file({
        actor: { childId: 'child-1' },
        bookId: BOOK_ID,
        name: ITEM_NAME,
        rawPath: ['a.mp3'],
        version: HASH,
      }),
    ).rejects.toMatchObject({ code: 'not_found' });

    const wrongHash = createService({ childAssigned: true, body: bytes });
    await expect(
      wrongHash.service.file({
        actor: { childId: 'child-1' },
        bookId: BOOK_ID,
        name: ITEM_NAME,
        rawPath: ['a.mp3'],
        version: '0'.repeat(64),
      }),
    ).rejects.toMatchObject({ code: 'not_found' });

    const itemYaml = createService({ childAssigned: true, body: bytes });
    await expect(
      itemYaml.service.file({
        actor: { childId: 'child-1' },
        bookId: BOOK_ID,
        name: ITEM_NAME,
        rawPath: ['item.yaml'],
        version: HASH,
      }),
    ).rejects.toMatchObject({ code: 'not_found' });

    const missingObject = createService({ childAssigned: true, body: undefined });
    await expect(
      missingObject.service.file({
        actor: { childId: 'child-1' },
        bookId: BOOK_ID,
        name: ITEM_NAME,
        rawPath: ['missing.mp3'],
        version: HASH,
      }),
    ).rejects.toMatchObject({ code: 'not_found' });
  });
});
