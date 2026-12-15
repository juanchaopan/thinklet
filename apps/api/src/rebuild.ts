import { Logger } from '@nestjs/common';
import { runCommand } from './infrastructure/commands/run-command.js';
import { CoverImportError, CoverImportService } from './modules/book/cover-import.service.js';
import { RebuildModule } from './rebuild.module.js';

// Entry point of the cover import (`task rebuild`, decisions 0035 and
// 0047): records in the book table the cover each book has in the
// configured bucket, where the content publish puts it. It reads no file of
// the repository. It runs after the migrations, starts only the database,
// storage and the import, and exits with a non-zero code when anything
// fails. Nothing it logs holds a configured value: the summary is counts, a
// cover problem names the book and the file, and any other error is logged
// through describeError, which leaves out URLs and database messages.

const logger = new Logger('CoverImport');

await runCommand({
  module: RebuildModule,
  logger,
  failure: 'Cover import failed.',
  safeErrors: [CoverImportError],
  work: async (context) => {
    const summary = await context.get(CoverImportService).importCovers();
    logger.log(
      `Covers of ${summary.books} books: ${summary.covers} found in storage, ${summary.books - summary.covers} without a cover, ${summary.labelled} labelled with their hash; ${summary.recorded} recorded in the book table`,
    );
  },
});
