import { Injectable } from '@nestjs/common';
import { StorageService } from '../../infrastructure/storage/storage.service.js';
import { readStoredCover, type StoredCover } from './cover-files.js';
import { COVER_MEDIA_TYPES, COVER_SHA256_METADATA, coverStorageKey } from './cover-image.js';
import { CoverImportRepository } from './cover-import.repository.js';

/** What one import did. */
export interface CoverImportSummary {
  /** The books in the book table. */
  books: number;
  /** The books whose cover was found in storage; the others are recorded without a cover. */
  covers: number;
  /** Covers written again with their hash and media type, which they were stored without. */
  labelled: number;
  /** Books whose cover type or hash in the book table changed. */
  recorded: number;
}

/** A book whose cover cannot be imported, and why. */
export interface CoverProblem {
  bookId: string;
  problem: string;
}

/** The import stopped before changing anything because some books' covers break the rules. */
export class CoverImportError extends Error {
  override readonly name = 'CoverImportError';

  constructor(readonly problems: readonly CoverProblem[]) {
    super(
      [
        `Nothing was imported: ${problems.length} book(s) have a cover that cannot be imported.`,
        ...problems.map(({ bookId, problem }) => `- book ${bookId}: ${problem}`),
      ].join('\n'),
    );
  }
}

/**
 * Records in the book table the cover each book has in storage, where the
 * content publish puts it (decisions 0035, 0036 and 0047). It reads only
 * storage and the book table: only the books in the table are handled, a
 * folder without a book is ignored, and a book without a cover in storage
 * is recorded without one, so it shows the default cover until its cover
 * is published and imported.
 */
@Injectable()
export class CoverImportService {
  constructor(
    private readonly repository: CoverImportRepository,
    private readonly storage: StorageService,
  ) {}

  /**
   * Checks every book's stored cover first and changes nothing when any
   * breaks the rules. Then writes the hash and media type onto each cover
   * stored without them, records every book's cover type and hash in one
   * transaction, and last deletes each cover file left in the other format
   * by a change of format, so the table never points at a cover that is not
   * stored. Between labelling a cover and recording its hash, the address
   * with the old hash answers not found rather than the new bytes, as the
   * cover service serves an object only under the hash in its metadata.
   * Running it again with the same storage changes nothing.
   */
  async importCovers(): Promise<CoverImportSummary> {
    const books = await this.repository.listBooks();
    const readings = await Promise.all(
      books.map(async ({ bookId, coverType }) => ({
        bookId,
        reading: await readStoredCover(this.storage, bookId, coverType),
      })),
    );

    const problems: CoverProblem[] = [];
    const found: Array<{ bookId: string; cover: StoredCover | undefined }> = [];
    for (const { bookId, reading } of readings) {
      if ('problem' in reading) {
        problems.push({ bookId, problem: reading.problem });
      } else {
        found.push({ bookId, cover: reading.cover });
      }
    }
    if (problems.length > 0) {
      throw new CoverImportError(problems);
    }

    const covers = found.flatMap(({ bookId, cover }) => (cover ? [{ bookId, cover }] : []));
    let labelled = 0;
    for (const { bookId, cover } of covers) {
      if (!cover.labelled) {
        await this.label(bookId, cover);
        labelled += 1;
      }
    }
    const recorded = await this.repository.recordCovers(
      found.map(({ bookId, cover }) => ({
        bookId,
        type: cover?.type ?? null,
        sha256: cover?.sha256 ?? null,
      })),
    );
    for (const { bookId, cover } of covers) {
      for (const type of cover.stale) {
        await this.storage.deleteObject(coverStorageKey(bookId, type));
      }
    }
    return { books: books.length, covers: covers.length, labelled, recorded };
  }

  /**
   * Writes the cover again as it is, with the media type of its format and
   * its hash in the metadata, which the cover service checks before it
   * serves it. A content publish may store a file without either.
   */
  private async label(bookId: string, cover: StoredCover): Promise<void> {
    await this.storage.putObject(coverStorageKey(bookId, cover.type), {
      body: cover.bytes,
      contentType: COVER_MEDIA_TYPES[cover.type],
      metadata: { [COVER_SHA256_METADATA]: cover.sha256 },
    });
  }
}
