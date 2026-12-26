import type { StorageService } from '../../infrastructure/storage/storage.service.js';
import type { BookAccessService } from '../book/book-access.service.js';
import type { BookUnlockAccessService } from '../unlock/book-unlock-access.service.js';
import {
  contentTypeForFilePath,
  LessonFilesService,
  normalizeItemFilePath,
} from './lesson-files.service.js';
import type { LessonItemWithUnitRecord, LessonRepository } from './lesson.repository.js';

const HASH = 'd'.repeat(64);
const BOOK_ID = 'abrsm-theory-grade-5';
const ITEM_NAME = 'rhythm-intro';

const ITEM_ROW: LessonItemWithUnitRecord = {
  bookId: BOOK_ID,
  name: ITEM_NAME,
  unit: 1,
  position: 0,
  kind: 'lecture',
  parts: [],
  components: ['narration'],
  sha256: HASH,
  unitFree: true,
};

const PAID_ITEM_ROW: LessonItemWithUnitRecord = {
  ...ITEM_ROW,
  unit: 2,
  unitFree: false,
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
      parentFamilyIds?: string[];
      childFamilyId?: string | undefined;
      unlockedFamilyIds?: readonly string[];
      row?: LessonItemWithUnitRecord | undefined;
      body?: Uint8Array | undefined;
    } = {},
  ) {
    const repository = {
      findItem: vi.fn(() => Promise.resolve('row' in options ? options.row : ITEM_ROW)),
    };
    const bookAccess = {
      parentAcquiredBookFamilyIds: vi.fn(() => Promise.resolve(options.parentFamilyIds ?? [])),
      findChildAssignment: vi.fn(() =>
        Promise.resolve(
          options.childFamilyId === undefined ? undefined : { familyId: options.childFamilyId },
        ),
      ),
    };
    const unlockedSet = new Set(options.unlockedFamilyIds ?? []);
    const unlockAccess = {
      isBookUnlockedForAnyFamily: vi.fn((familyIds: readonly string[]) =>
        Promise.resolve(familyIds.some((familyId) => unlockedSet.has(familyId))),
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
      unlockAccess as unknown as BookUnlockAccessService,
      storage as unknown as StorageService,
    );
    return { service, storage, unlockAccess };
  }

  it('serves the stored file to an authorized parent or assigned child on a free unit', async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const forParent = createService({ parentFamilyIds: ['family-1'], body: bytes });
    const forChild = createService({ childFamilyId: 'family-1', body: bytes });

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
    expect(forParent.unlockAccess.isBookUnlockedForAnyFamily).not.toHaveBeenCalled();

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

  it('returns 403 unit_locked on paid units unless child family or at least one acquired parent family is unlocked', async () => {
    const bytes = new Uint8Array([9, 8, 7]);

    const lockedChild = createService({
      childFamilyId: 'family-1',
      row: PAID_ITEM_ROW,
      body: bytes,
    });
    await expect(
      lockedChild.service.file({
        actor: { childId: 'child-1' },
        bookId: BOOK_ID,
        name: ITEM_NAME,
        rawPath: ['narration', 'lines-intro.mp3'],
        version: HASH,
      }),
    ).rejects.toMatchObject({ code: 'unit_locked' });
    expect(lockedChild.storage.getObject).not.toHaveBeenCalled();

    const lockedParent = createService({
      parentFamilyIds: ['family-1', 'family-2'],
      row: PAID_ITEM_ROW,
      body: bytes,
    });
    await expect(
      lockedParent.service.file({
        actor: { parentId: 'parent-1' },
        bookId: BOOK_ID,
        name: ITEM_NAME,
        rawPath: ['narration', 'lines-intro.mp3'],
        version: HASH,
      }),
    ).rejects.toMatchObject({ code: 'unit_locked' });

    const unlockedOneOfTwo = createService({
      parentFamilyIds: ['family-1', 'family-2'],
      unlockedFamilyIds: ['family-2'],
      row: PAID_ITEM_ROW,
      body: bytes,
    });
    await expect(
      unlockedOneOfTwo.service.file({
        actor: { parentId: 'parent-1' },
        bookId: BOOK_ID,
        name: ITEM_NAME,
        rawPath: ['narration', 'lines-intro.mp3'],
        version: HASH,
      }),
    ).resolves.toEqual({ body: bytes, contentType: 'audio/mpeg' });
    expect(unlockedOneOfTwo.unlockAccess.isBookUnlockedForAnyFamily).toHaveBeenCalledTimes(1);
    expect(unlockedOneOfTwo.unlockAccess.isBookUnlockedForAnyFamily).toHaveBeenCalledWith(
      ['family-1', 'family-2'],
      BOOK_ID,
    );

    const unlockedChild = createService({
      childFamilyId: 'family-1',
      unlockedFamilyIds: ['family-1'],
      row: PAID_ITEM_ROW,
      body: bytes,
    });
    await expect(
      unlockedChild.service.file({
        actor: { childId: 'child-1' },
        bookId: BOOK_ID,
        name: ITEM_NAME,
        rawPath: ['narration', 'lines-intro.mp3'],
        version: HASH,
      }),
    ).resolves.toEqual({ body: bytes, contentType: 'audio/mpeg' });
  });

  it('returns 404 not_found when unauthorized, item is missing, hash mismatches, path is unsafe or file is missing', async () => {
    const bytes = new Uint8Array([1]);

    const unauthorized = createService({
      parentFamilyIds: [],
      childFamilyId: undefined,
      row: PAID_ITEM_ROW,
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

    const missingItem = createService({
      childFamilyId: 'family-1',
      row: undefined,
      body: bytes,
    });
    await expect(
      missingItem.service.file({
        actor: { childId: 'child-1' },
        bookId: BOOK_ID,
        name: 'missing-item',
        rawPath: ['a.mp3'],
        version: HASH,
      }),
    ).rejects.toMatchObject({ code: 'not_found' });

    const wrongHash = createService({ childFamilyId: 'family-1', body: bytes });
    await expect(
      wrongHash.service.file({
        actor: { childId: 'child-1' },
        bookId: BOOK_ID,
        name: ITEM_NAME,
        rawPath: ['a.mp3'],
        version: '0'.repeat(64),
      }),
    ).rejects.toMatchObject({ code: 'not_found' });

    const itemYaml = createService({ childFamilyId: 'family-1', body: bytes });
    await expect(
      itemYaml.service.file({
        actor: { childId: 'child-1' },
        bookId: BOOK_ID,
        name: ITEM_NAME,
        rawPath: ['item.yaml'],
        version: HASH,
      }),
    ).rejects.toMatchObject({ code: 'not_found' });

    const missingObject = createService({ childFamilyId: 'family-1', body: undefined });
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
