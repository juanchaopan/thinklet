import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

// The sample books' plain covers (`.docs/design/data.md`), one folder per
// book as a content publish lays them out in a bucket. Catalog and cover
// tests upload them into their throwaway storage before the cover import,
// which reads only storage.

/** The folder of the sample covers: `<book id>/cover.png`. */
export const sampleCoversDirectory = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'fixtures',
  'sample-covers',
);

/** Where a bucket is and how to sign in to it. */
export interface BucketAccess {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Defaults to us-east-1, which S3-compatible services accept. */
  region?: string;
  /** Path-style addresses, which SeaweedFS needs; defaults to true. */
  forcePathStyle?: boolean;
}

/** The ids of the books that have a sample cover, in order. */
export async function sampleCoverBookIds(): Promise<string[]> {
  const entries = await readdir(sampleCoversDirectory, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/** The sample cover of the book. */
export function readSampleCover(bookId: string): Promise<Buffer> {
  return readFile(join(sampleCoversDirectory, bookId, 'cover.png'));
}

/** An S3 client for the bucket; the caller destroys it. */
export function bucketClient(access: BucketAccess): S3Client {
  return new S3Client({
    endpoint: access.endpoint,
    region: access.region ?? 'us-east-1',
    forcePathStyle: access.forcePathStyle ?? true,
    credentials: { accessKeyId: access.accessKeyId, secretAccessKey: access.secretAccessKey },
  });
}

/**
 * Uploads every sample cover to `books/<id>/cover.png` in the bucket, with
 * its media type and nothing else, as a content publish stores a file; the
 * cover import adds the hash. Answers how many covers it uploaded.
 */
export async function uploadSampleCovers(access: BucketAccess): Promise<number> {
  const client = bucketClient(access);
  try {
    const bookIds = await sampleCoverBookIds();
    await Promise.all(
      bookIds.map(async (bookId) =>
        client.send(
          new PutObjectCommand({
            Bucket: access.bucket,
            Key: `books/${bookId}/cover.png`,
            Body: await readSampleCover(bookId),
            ContentType: 'image/png',
          }),
        ),
      ),
    );
    return bookIds.length;
  } finally {
    client.destroy();
  }
}
