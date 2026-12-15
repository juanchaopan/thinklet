import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, or, sql } from 'drizzle-orm';
import { DATABASE, type Database } from '../../infrastructure/database/database.module.js';
import { books, type CoverType } from '../../infrastructure/database/schema.js';

/** A book in the book table and the cover type it records, null when it has no cover. */
export interface BookCoverType {
  bookId: string;
  coverType: CoverType | null;
}

/** The cover to record for a book; type and hash are both null for a book without a cover. */
export interface RecordedCover {
  bookId: string;
  type: CoverType | null;
  sha256: string | null;
}

@Injectable()
export class CoverImportRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  /** Every book in the book table, in order of id, with the cover type it records. */
  async listBooks(): Promise<BookCoverType[]> {
    return this.database
      .select({ bookId: books.id, coverType: books.coverType })
      .from(books)
      .orderBy(asc(books.id));
  }

  /**
   * Records every book's cover type and hash in one transaction, so the
   * table holds either the old covers or the new ones. Only rows whose
   * cover differs are written, so a rerun leaves the table as it is.
   * Answers how many rows changed.
   */
  async recordCovers(covers: readonly RecordedCover[]): Promise<number> {
    return this.database.transaction(async (transaction) => {
      let changed = 0;
      for (const cover of covers) {
        const result = await transaction
          .update(books)
          .set({ coverType: cover.type, coverSha256: cover.sha256 })
          .where(
            and(
              eq(books.id, cover.bookId),
              or(
                sql`${books.coverType} is distinct from ${cover.type}`,
                sql`${books.coverSha256} is distinct from ${cover.sha256}`,
              ),
            ),
          );
        changed += result.rowCount ?? 0;
      }
      return changed;
    });
  }
}
