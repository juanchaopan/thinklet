import { createHash } from 'node:crypto';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  type S3Client,
} from '@aws-sdk/client-s3';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { importCovers } from '../support/app.js';
import {
  migrate,
  startDatabase,
  startStorage,
  type StartedStorage,
} from '../support/containers.js';
import { LOGIC_BOOK } from '../support/books.js';
import { query } from '../support/database.js';
import { seedSampleBooks } from '../support/sample-books.js';
import {
  bucketClient,
  readSampleCover,
  sampleCoverBookIds,
  uploadSampleCovers,
} from '../support/sample-covers.js';

interface BookCoverRow {
  id: string;
  cover_type: string | null;
  cover_sha256: string | null;
  updated_at: Date;
}

interface Stored {
  contentType: string | undefined;
  sha256: string | undefined;
  body: Uint8Array;
}

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/** A WebP header of the extended (VP8X) form for a 3:4 canvas, which is all the import reads. */
function webpCover(): Buffer {
  const canvas = Buffer.alloc(10);
  canvas.writeUIntLE(300 - 1, 4, 3);
  canvas.writeUIntLE(400 - 1, 7, 3);
  const chunkSize = Buffer.alloc(4);
  chunkSize.writeUInt32LE(canvas.length);
  const body = Buffer.concat([Buffer.from('WEBPVP8X', 'ascii'), chunkSize, canvas]);
  const riffSize = Buffer.alloc(4);
  riffSize.writeUInt32LE(body.length);
  return Buffer.concat([Buffer.from('RIFF', 'ascii'), riffSize, body]);
}

// The cover import reads only the bucket, where a content publish puts the
// covers, and the book table; these tests change the bucket as a publish
// would, with files that carry no hash, and run the import. The sample
// books have sample covers to upload; a book whose cover comes with its
// content, which the tests do not publish, has none.
describe('cover import', () => {
  let database: StartedPostgreSqlContainer | undefined;
  let storage: StartedStorage | undefined;
  let databaseUrl: string;
  let s3: S3Client;
  /** How many books the book table holds. */
  let bookCount: number;
  /** The books with a sample cover, in order. */
  let bookIds: string[];

  const run = () => {
    if (!storage) {
      throw new Error('Storage did not start');
    }
    return importCovers(databaseUrl, storage);
  };

  const rows = () =>
    query<BookCoverRow>(
      databaseUrl,
      'select id, cover_type, cover_sha256, updated_at from books order by id',
    );

  const coverKey = (bookId: string, type = 'png') => `books/${bookId}/cover.${type}`;

  /** Stores the bytes at the key as a content publish does: no media type or hash. */
  async function publish(key: string, body: Uint8Array | string): Promise<void> {
    await s3.send(new PutObjectCommand({ Bucket: storage?.bucket, Key: key, Body: body }));
  }

  async function unpublish(key: string): Promise<void> {
    await s3.send(new DeleteObjectCommand({ Bucket: storage?.bucket, Key: key }));
  }

  async function storedKeys(): Promise<string[]> {
    const listed = await s3.send(new ListObjectsV2Command({ Bucket: storage?.bucket }));
    return (listed.Contents ?? []).map((object) => object.Key ?? '').sort();
  }

  async function stored(key: string): Promise<Stored> {
    const object = await s3.send(new GetObjectCommand({ Bucket: storage?.bucket, Key: key }));
    return {
      contentType: object.ContentType,
      sha256: object.Metadata?.['sha256'],
      body: (await object.Body?.transformToByteArray()) ?? new Uint8Array(),
    };
  }

  const rowOf = async (bookId: string) => (await rows()).find((row) => row.id === bookId);

  beforeAll(async () => {
    database = await startDatabase();
    storage = await startStorage();
    databaseUrl = database.getConnectionUri();
    await migrate(databaseUrl);
    await seedSampleBooks(databaseUrl);
    s3 = bucketClient(storage);
    bookCount = (await rows()).length;
    bookIds = await sampleCoverBookIds();
  });

  afterAll(async () => {
    s3?.destroy();
    await Promise.all([database?.stop(), storage?.container.stop()]);
  });

  it('has books with and without a sample cover, every sample cover of a book', async () => {
    const tableIds = (await rows()).map(({ id }) => id);

    expect(bookIds.length).toBeGreaterThan(3);
    expect(bookIds.length).toBeLessThan(bookCount);
    expect(tableIds).toEqual(expect.arrayContaining(bookIds));
  });

  describe('before any cover is imported', () => {
    it('records every book without a cover when the bucket has none', async () => {
      expect(await run()).toEqual({
        books: bookCount,
        covers: 0,
        labelled: 0,
        recorded: 0,
      });
      expect(
        (await rows()).every((row) => row.cover_type === null && row.cover_sha256 === null),
      ).toBe(true);
    });

    it('changes nothing when covers break the rules, and names each book', async () => {
      if (!storage) {
        throw new Error('Storage did not start');
      }
      await uploadSampleCovers(storage);
      const [first = '', second = ''] = bookIds;
      await publish(coverKey(first), 'not an image');
      await publish(coverKey(second, 'webp'), webpCover());

      const failure = run();

      await expect(failure).rejects.toThrow(`- book ${first}: cover.png is not a PNG image`);
      await expect(failure).rejects.toThrow(
        `- book ${second}: both cover.webp and cover.png are stored and the book table records no cover to tell the new one; delete the other`,
      );
      expect((await rows()).every((row) => row.cover_type === null)).toBe(true);
      expect((await stored(coverKey(second))).sha256).toBeUndefined();
      await publish(coverKey(first), await readSampleCover(first));
      await unpublish(coverKey(second, 'webp'));
    });
  });

  describe('importing the covers', () => {
    it('records every stored cover with its type and hash and labels it, leaving other folders and the books without one alone', async () => {
      // A folder without a book is ignored, even with a broken cover.
      await publish(coverKey('removed-book'), 'old cover');

      expect(await run()).toEqual({
        books: bookCount,
        covers: bookIds.length,
        labelled: bookIds.length,
        recorded: bookIds.length,
      });

      for (const row of await rows()) {
        if (!bookIds.includes(row.id)) {
          expect(row).toMatchObject({ cover_type: null, cover_sha256: null });
          continue;
        }
        const file = await readSampleCover(row.id);
        expect(row).toMatchObject({ cover_type: 'png', cover_sha256: sha256(file) });
        expect(await stored(coverKey(row.id))).toEqual({
          contentType: 'image/png',
          sha256: sha256(file),
          body: new Uint8Array(file),
        });
      }
      expect(await storedKeys()).toEqual(
        [...bookIds.map((id) => coverKey(id)), coverKey('removed-book')].sort(),
      );
    });

    it('labels and records nothing when it runs again', async () => {
      const before = await rows();

      expect(await run()).toEqual({
        books: bookCount,
        covers: bookIds.length,
        labelled: 0,
        recorded: 0,
      });
      expect(await rows()).toEqual(before);
    });

    it('records the new hash of a cover a publish changed', async () => {
      const [first = '', second = ''] = bookIds;
      const replacement = await readSampleCover(second);
      await publish(coverKey(first), replacement);
      const before = await rows();

      expect(await run()).toMatchObject({ labelled: 1, recorded: 1 });

      expect((await rowOf(first))?.cover_sha256).toBe(sha256(replacement));
      expect((await stored(coverKey(first))).sha256).toBe(sha256(replacement));
      expect((await rows()).filter((row) => row.id !== first)).toEqual(
        before.filter((row) => row.id !== first),
      );
    });

    it('records a cover that turned into a WebP while the PNG is still stored, then deletes the PNG', async () => {
      const [, , third = ''] = bookIds;
      const bytes = webpCover();
      await publish(coverKey(third, 'webp'), bytes);

      expect(await run()).toMatchObject({ labelled: 1, recorded: 1 });

      expect(await rowOf(third)).toMatchObject({ cover_type: 'webp', cover_sha256: sha256(bytes) });
      expect(await stored(coverKey(third, 'webp'))).toEqual({
        contentType: 'image/webp',
        sha256: sha256(bytes),
        body: new Uint8Array(bytes),
      });
      expect((await storedKeys()).filter((key) => key.startsWith(`books/${third}/`))).toEqual([
        coverKey(third, 'webp'),
      ]);
    });

    it('records a cover that turned back into a PNG once the publish deleted the WebP', async () => {
      const [, , third = ''] = bookIds;
      const bytes = await readSampleCover(third);
      await publish(coverKey(third), bytes);
      await unpublish(coverKey(third, 'webp'));

      expect(await run()).toMatchObject({ labelled: 1, recorded: 1 });

      expect(await rowOf(third)).toMatchObject({ cover_type: 'png', cover_sha256: sha256(bytes) });
    });

    it('records a book whose cover is gone from storage without a cover', async () => {
      const [, , , fourth = ''] = bookIds;
      await unpublish(coverKey(fourth));

      expect(await run()).toMatchObject({ covers: bookIds.length - 1, labelled: 0, recorded: 1 });

      expect(await rowOf(fourth)).toMatchObject({ cover_type: null, cover_sha256: null });
    });

    it('imports a 3:4 WebP cover for thinking-adventure-grade-6 and records its type and hash', async () => {
      const before = await rows();
      const bytes = webpCover();
      await publish(coverKey(LOGIC_BOOK, 'webp'), bytes);

      expect(await run()).toMatchObject({ labelled: 1, recorded: 1 });

      expect(await rowOf(LOGIC_BOOK)).toMatchObject({
        cover_type: 'webp',
        cover_sha256: sha256(bytes),
      });
      expect(await stored(coverKey(LOGIC_BOOK, 'webp'))).toEqual({
        contentType: 'image/webp',
        sha256: sha256(bytes),
        body: new Uint8Array(bytes),
      });
      expect((await rows()).filter((row) => row.id !== LOGIC_BOOK)).toEqual(
        before.filter((row) => row.id !== LOGIC_BOOK),
      );
    });

    it('keeps the recorded covers when a later import fails', async () => {
      const [first = '', second = '', third = ''] = bookIds;
      const before = await rows();
      try {
        await publish(coverKey(first), await readSampleCover(third));
        await publish(coverKey(second), 'not an image');

        await expect(run()).rejects.toThrow(`- book ${second}: cover.png is not a PNG image`);

        expect(await rows()).toEqual(before);
        expect((await stored(coverKey(first))).sha256).toBeUndefined();
      } finally {
        await Promise.all([
          publish(coverKey(first), await readSampleCover(first)),
          publish(coverKey(second), await readSampleCover(second)),
        ]);
      }
    });
  });
});
