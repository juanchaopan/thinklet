import { createHash } from 'node:crypto';
import type { CoverType } from '../../infrastructure/database/schema.js';
import type {
  NewObject,
  StorageService,
  StoredObject,
} from '../../infrastructure/storage/storage.service.js';
import type { BookCoverType, CoverImportRepository } from './cover-import.repository.js';
import { CoverImportError, CoverImportService } from './cover-import.service.js';

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/** An unsigned number in `size` bytes, big-endian as PNG writes it or little-endian as WebP does. */
function uint(value: number, size: number, littleEndian: boolean): Buffer {
  const bytes = Buffer.alloc(size);
  if (littleEndian) {
    bytes.writeUIntLE(value, 0, size);
  } else {
    bytes.writeUIntBE(value, 0, size);
  }
  return bytes;
}

/** The PNG signature and IHDR's start, which is all the import reads, then `padding` zero bytes. */
function png(width: number, height: number, padding = 0): Uint8Array {
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    uint(13, 4, false),
    Buffer.from('IHDR', 'ascii'),
    uint(width, 4, false),
    uint(height, 4, false),
    Buffer.alloc(padding),
  ]);
}

/** An extended (VP8X) WebP header for a canvas of the given size. */
function webp(width: number, height: number): Uint8Array {
  const canvas = Buffer.concat([
    Buffer.alloc(4),
    uint(width - 1, 3, true),
    uint(height - 1, 3, true),
  ]);
  const chunk = Buffer.concat([Buffer.from('VP8X', 'ascii'), uint(canvas.length, 4, true), canvas]);
  return Buffer.concat([
    Buffer.from('RIFF', 'ascii'),
    uint(chunk.length + 4, 4, true),
    Buffer.from('WEBP', 'ascii'),
    chunk,
  ]);
}

const pngBytes = png(600, 800);
const webpBytes = webp(300, 400);

/** A stored cover as a content publish leaves it: the bytes with no media type or hash. */
function published(body: Uint8Array): StoredObject {
  return { body, contentType: undefined, metadata: {} };
}

/** A stored cover as the import leaves it: with the media type of its format and its hash. */
function labelled(body: Uint8Array, type: CoverType): StoredObject {
  return { body, contentType: `image/${type}`, metadata: { sha256: sha256(body) } };
}

function setUp(books: BookCoverType[], stored: Record<string, StoredObject> = {}) {
  const objects = new Map(Object.entries(stored));
  const repository = {
    listBooks: vi.fn().mockResolvedValue(books),
    recordCovers: vi.fn().mockResolvedValue(0),
  };
  const storage = {
    getObject: vi.fn((key: string) => Promise.resolve(objects.get(key))),
    putObject: vi.fn((key: string, object: NewObject) => {
      objects.set(key, { ...object, metadata: object.metadata ?? {} });
      return Promise.resolve();
    }),
    deleteObject: vi.fn((key: string) => {
      objects.delete(key);
      return Promise.resolve();
    }),
  };
  const service = new CoverImportService(
    repository as unknown as CoverImportRepository,
    storage as unknown as StorageService,
  );
  return { service, repository, storage, objects };
}

/** The first call of each mock, in the order they were made. */
function callOrder(...mocks: Array<{ mock: { invocationCallOrder: number[] } }>): number[] {
  return mocks.map(({ mock }) => mock.invocationCallOrder[0] ?? Infinity);
}

describe('CoverImportService', () => {
  it('records each cover in storage with its type and hash, leaving labelled covers as they are', async () => {
    const { service, repository, storage } = setUp(
      [
        { bookId: 'a', coverType: null },
        { bookId: 'b', coverType: 'webp' },
      ],
      {
        'books/a/cover.png': labelled(pngBytes, 'png'),
        'books/b/cover.webp': labelled(webpBytes, 'webp'),
      },
    );
    repository.recordCovers.mockResolvedValue(1);

    const summary = await service.importCovers();

    expect(repository.recordCovers).toHaveBeenCalledWith([
      { bookId: 'a', type: 'png', sha256: sha256(pngBytes) },
      { bookId: 'b', type: 'webp', sha256: sha256(webpBytes) },
    ]);
    expect(storage.putObject).not.toHaveBeenCalled();
    expect(storage.deleteObject).not.toHaveBeenCalled();
    expect(summary).toEqual({ books: 2, covers: 2, labelled: 0, recorded: 1 });
  });

  it('records a book without a cover in storage with no type and hash', async () => {
    const { service, repository, storage } = setUp([{ bookId: 'a', coverType: 'png' }]);

    const summary = await service.importCovers();

    expect(repository.recordCovers).toHaveBeenCalledWith([
      { bookId: 'a', type: null, sha256: null },
    ]);
    expect(storage.putObject).not.toHaveBeenCalled();
    expect(summary).toEqual({ books: 1, covers: 0, labelled: 0, recorded: 0 });
  });

  it.each([
    ['without a media type or hash', published(pngBytes)],
    ['under another hash', { ...labelled(pngBytes, 'png'), metadata: { sha256: 'c'.repeat(64) } }],
    ['with another media type', { ...labelled(pngBytes, 'png'), contentType: 'image/webp' }],
  ])(
    'writes the media type and hash onto a cover stored %s before recording it',
    async (_name, object) => {
      const { service, repository, storage, objects } = setUp([{ bookId: 'a', coverType: null }], {
        'books/a/cover.png': object,
      });

      const summary = await service.importCovers();

      expect(objects.get('books/a/cover.png')).toEqual(labelled(pngBytes, 'png'));
      const [labelledAt = 0, recordedAt = 0] = callOrder(
        storage.putObject,
        repository.recordCovers,
      );
      expect(labelledAt).toBeLessThan(recordedAt);
      expect(summary).toMatchObject({ covers: 1, labelled: 1 });
    },
  );

  it.each([
    [
      'is not an image of its format',
      'cover.png',
      published(webpBytes),
      'cover.png is not a PNG image',
    ],
    [
      'is over 300 KB',
      'cover.png',
      published(png(600, 800, 300 * 1024)),
      `cover.png is ${300 * 1024 + 24} bytes, over the limit of ${300 * 1024} bytes (300 KB)`,
    ],
    [
      'is not 3:4',
      'cover.webp',
      published(webp(300, 300)),
      'cover.webp is 300×300 pixels, not 3:4 (width:height)',
    ],
  ])(
    'changes nothing when a cover %s, and names the book and the file',
    async (_name, file, object, problem) => {
      const { service, repository, storage } = setUp(
        [
          { bookId: 'a', coverType: null },
          { bookId: 'b', coverType: null },
        ],
        { 'books/a/cover.png': published(pngBytes), [`books/b/${file}`]: object },
      );

      const failure = service.importCovers();

      await expect(failure).rejects.toBeInstanceOf(CoverImportError);
      await expect(failure).rejects.toThrow(
        [
          'Nothing was imported: 1 book(s) have a cover that cannot be imported.',
          `- book b: ${problem}`,
        ].join('\n'),
      );
      expect(storage.putObject).not.toHaveBeenCalled();
      expect(storage.deleteObject).not.toHaveBeenCalled();
      expect(repository.recordCovers).not.toHaveBeenCalled();
    },
  );

  it('takes the WebP of a book the table records as a PNG when only the WebP is stored', async () => {
    const { service, repository, storage } = setUp([{ bookId: 'a', coverType: 'png' }], {
      'books/a/cover.webp': published(webpBytes),
    });

    await service.importCovers();

    expect(repository.recordCovers).toHaveBeenCalledWith([
      { bookId: 'a', type: 'webp', sha256: sha256(webpBytes) },
    ]);
    expect(storage.deleteObject).not.toHaveBeenCalled();
  });

  it.each([
    ['a PNG to a WebP', 'png', 'webp'],
    ['a WebP to a PNG', 'webp', 'png'],
  ] as const)(
    'with both formats stored, records the new one of a cover changed from %s and then deletes the old one',
    async (_name, from, to) => {
      const { service, repository, storage, objects } = setUp([{ bookId: 'a', coverType: from }], {
        'books/a/cover.png': labelled(pngBytes, 'png'),
        'books/a/cover.webp': labelled(webpBytes, 'webp'),
      });
      const bytes = to === 'png' ? pngBytes : webpBytes;

      await service.importCovers();

      expect(repository.recordCovers).toHaveBeenCalledWith([
        { bookId: 'a', type: to, sha256: sha256(bytes) },
      ]);
      expect(storage.deleteObject.mock.calls).toEqual([[`books/a/cover.${from}`]]);
      const [recordedAt = 0, deletedAt = 0] = callOrder(
        repository.recordCovers,
        storage.deleteObject,
      );
      expect(recordedAt).toBeLessThan(deletedAt);
      expect([...objects.keys()]).toEqual([`books/a/cover.${to}`]);
    },
  );

  it('changes nothing when both formats are stored for a book the table records no cover of', async () => {
    const { service, repository, storage } = setUp([{ bookId: 'a', coverType: null }], {
      'books/a/cover.png': published(pngBytes),
      'books/a/cover.webp': published(webpBytes),
    });

    await expect(service.importCovers()).rejects.toThrow(
      '- book a: both cover.webp and cover.png are stored and the book table records no cover to tell the new one; delete the other',
    );
    expect(storage.deleteObject).not.toHaveBeenCalled();
    expect(repository.recordCovers).not.toHaveBeenCalled();
  });

  it('keeps the old format when the new one breaks the rules', async () => {
    const { service, storage } = setUp([{ bookId: 'a', coverType: 'png' }], {
      'books/a/cover.png': labelled(pngBytes, 'png'),
      'books/a/cover.webp': published(webp(400, 400)),
    });

    await expect(service.importCovers()).rejects.toThrow(
      '- book a: cover.webp is 400×400 pixels, not 3:4 (width:height)',
    );
    expect(storage.deleteObject).not.toHaveBeenCalled();
  });

  it('leaves the old format in storage when recording the new hashes fails', async () => {
    const { service, repository, storage } = setUp([{ bookId: 'a', coverType: 'png' }], {
      'books/a/cover.png': labelled(pngBytes, 'png'),
      'books/a/cover.webp': labelled(webpBytes, 'webp'),
    });
    repository.recordCovers.mockRejectedValue(new Error('database down'));

    await expect(service.importCovers()).rejects.toThrow('database down');
    expect(storage.deleteObject).not.toHaveBeenCalled();
  });

  it('records nothing when storage fails', async () => {
    const { service, repository, storage } = setUp([{ bookId: 'a', coverType: null }], {
      'books/a/cover.png': published(pngBytes),
    });
    storage.putObject.mockRejectedValue(new Error('storage down'));

    await expect(service.importCovers()).rejects.toThrow('storage down');
    expect(repository.recordCovers).not.toHaveBeenCalled();
  });

  it('imports nothing when the book table is empty', async () => {
    const { service, repository, storage } = setUp([]);

    expect(await service.importCovers()).toEqual({
      books: 0,
      covers: 0,
      labelled: 0,
      recorded: 0,
    });
    expect(repository.recordCovers).toHaveBeenCalledWith([]);
    expect(storage.getObject).not.toHaveBeenCalled();
  });
});
