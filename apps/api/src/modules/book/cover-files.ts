import { createHash } from 'node:crypto';
import type { CoverType } from '../../infrastructure/database/schema.js';
import type { StorageService, StoredObject } from '../../infrastructure/storage/storage.service.js';
import {
  COVER_MEDIA_TYPES,
  COVER_SHA256_METADATA,
  COVER_TYPES,
  coverFileName,
  coverProblem,
  coverStorageKey,
} from './cover-image.js';

/** A book's cover found in storage that meets the rules. */
export interface StoredCover {
  type: CoverType;
  bytes: Uint8Array;
  /** The SHA-256 of the file, in lowercase hex as the book table keeps it. */
  sha256: string;
  /**
   * Whether the stored object already carries this hash in its metadata and
   * the media type of its format, which serving the cover needs.
   */
  labelled: boolean;
  /** The book's cover files in the other formats, left behind when the cover changed format. */
  stale: readonly CoverType[];
}

/**
 * What a book's folder in storage holds: its cover, undefined when it has
 * none, or what keeps its cover from being imported.
 */
export type CoverReading = { cover: StoredCover | undefined } | { problem: string };

interface FoundFile {
  type: CoverType;
  object: StoredObject;
}

/**
 * The cover file in force among those found. With both formats stored, the
 * cover changed format: the new file is the one in the format the book
 * table does not record. When the table records no cover, nothing tells
 * which file is new.
 */
function currentFile(
  found: readonly FoundFile[],
  recorded: CoverType | null,
): FoundFile | { problem: string } | undefined {
  if (found.length <= 1) {
    return found[0];
  }
  const changed = found.filter(({ type }) => type !== recorded);
  if (changed.length === 1) {
    return changed[0];
  }
  return {
    problem: `both ${found.map(({ type }) => coverFileName(type)).join(' and ')} are stored and the book table records no cover to tell the new one; delete the other`,
  };
}

/**
 * Reads the cover in the book's folder in storage: cover.webp or cover.png,
 * which must meet the cover rules. `recorded` is the cover type the book
 * table holds for the book, which picks the new file when both are stored.
 */
export async function readStoredCover(
  storage: StorageService,
  bookId: string,
  recorded: CoverType | null,
): Promise<CoverReading> {
  const found: FoundFile[] = [];
  for (const type of COVER_TYPES) {
    const object = await storage.getObject(coverStorageKey(bookId, type));
    if (object !== undefined) {
      found.push({ type, object });
    }
  }
  const current = currentFile(found, recorded);
  if (current === undefined) {
    return { cover: undefined };
  }
  if ('problem' in current) {
    return current;
  }
  const { type, object } = current;
  const problem = coverProblem(type, object.body);
  if (problem !== undefined) {
    return { problem: `${coverFileName(type)} ${problem}` };
  }
  const sha256 = createHash('sha256').update(object.body).digest('hex');
  return {
    cover: {
      type,
      bytes: object.body,
      sha256,
      labelled:
        object.contentType === COVER_MEDIA_TYPES[type] &&
        object.metadata[COVER_SHA256_METADATA] === sha256,
      stale: found.filter((file) => file !== current).map((file) => file.type),
    },
  };
}
