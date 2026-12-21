import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Logger } from '@nestjs/common';
import { formatGradeNotice } from '@thinklet/engine';
import { runCommand } from './infrastructure/commands/run-command.js';
import { CoverImportError, CoverImportService } from './modules/book/cover-import.service.js';
import {
  ContentImportError,
  ContentImportService,
} from './modules/lesson/content-import.service.js';
import {
  ContentMigrationError,
  ContentMigrationsService,
} from './modules/lesson/content-migrations.service.js';
import { RebuildModule } from './rebuild.module.js';

// Entry point of the cover and content import (`task rebuild`, decisions
// 0035 and 0047): runs unexecuted content migrations against object
// storage, validates and imports every book's cover and lesson content from
// the configured bucket, and exits non-zero when anything fails. Nothing it
// logs holds a configured value: summaries are counts, notices and problems
// name books, files and migrations only, and any other error goes through
// describeError.

const logger = new Logger('CoverImport');

/** The content migrations' TypeScript files, beside the build in `apps/api/dist/`. */
const contentMigrationsDirectory = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'src',
  'content-migrations',
);

await runCommand({
  module: RebuildModule,
  logger,
  failure: 'Cover and content import failed.',
  safeErrors: [CoverImportError, ContentImportError, ContentMigrationError],
  work: async (context) => {
    const applied = await context.get(ContentMigrationsService).apply(contentMigrationsDirectory);
    if (applied.length > 0) {
      logger.log(`Content migrations run: ${applied.join(', ')}`);
    }

    const contentImport = context.get(ContentImportService);
    const preparedContent = await contentImport.prepareImport();

    const coverSummary = await context.get(CoverImportService).importCovers();
    logger.log(
      `Covers of ${coverSummary.books} books: ${coverSummary.covers} found in storage, ${coverSummary.books - coverSummary.covers} without a cover, ${coverSummary.labelled} labelled with their hash; ${coverSummary.recorded} recorded in the book table`,
    );

    const contentSummary = await contentImport.commitImport(preparedContent);
    logger.log(
      `Lesson content imported: ${contentSummary.books} book(s), ${contentSummary.units} unit(s), ${contentSummary.items} item(s)`,
    );
    for (const notice of contentSummary.gradeNotices) {
      logger.warn(formatGradeNotice(notice));
    }
  },
});
