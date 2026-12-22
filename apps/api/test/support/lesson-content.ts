import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { BucketAccess } from './sample-covers.js';

// Fixed, original lesson content fixtures for `abrsm-theory-grade-5`, laid out
// identically to a content bucket (`books/`, `workflows/`, `themes/`).
// Integration and end-to-end tests upload them into throwaway storage before
// running `task rebuild`.

/** The folder holding the fixed lesson content fixtures. */
export const lessonContentDirectory = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'fixtures',
  'lesson-content',
);

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.yaml': 'application/yaml',
  '.yml': 'application/yaml',
  '.json': 'application/json',
  '.mp3': 'audio/mpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

function mediaTypeOf(path: string): string {
  const match = /\.[a-z0-9]+$/i.exec(path)?.[0].toLowerCase();
  return (match && CONTENT_TYPES[match]) || 'application/octet-stream';
}

async function listFiles(directory: string, prefix = ''): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (entry.name === '.git') continue;
    const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    const full = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(full, relative)));
    } else if (entry.isFile()) {
      files.push(relative);
    }
  }
  return files.sort();
}

/**
 * Uploads every file in `directory` (defaults to `lessonContentDirectory`)
 * into the configured S3 bucket under its relative `/`-separated key.
 * Returns how many objects were uploaded.
 */
export async function uploadLessonContent(
  access: BucketAccess,
  directory = lessonContentDirectory,
): Promise<number> {
  const client = new S3Client({
    endpoint: access.endpoint,
    region: access.region ?? 'us-east-1',
    forcePathStyle: access.forcePathStyle ?? true,
    credentials: { accessKeyId: access.accessKeyId, secretAccessKey: access.secretAccessKey },
  });
  try {
    const files = await listFiles(directory);
    await Promise.all(
      files.map(async (relative) =>
        client.send(
          new PutObjectCommand({
            Bucket: access.bucket,
            Key: relative,
            Body: await readFile(join(directory, relative)),
            ContentType: mediaTypeOf(relative),
          }),
        ),
      ),
    );
    return files.length;
  } finally {
    client.destroy();
  }
}
