import { Logger } from '@nestjs/common';
import { formatGradeNotice } from '@thinklet/engine';
import { runCommand } from './infrastructure/commands/run-command.js';
import {
  formatDeletedRecord,
  parseRecordsItems,
  RecordsError,
  RecordsService,
} from './modules/lesson/records.service.js';
import { RecordsModule } from './records.module.js';

// Entry point of the content records command (`task records -- check|delete`,
// run by `.github/workflows/content-records.yml`). Starts only the database
// and audit modules, reads `RECORDS_ITEMS` JSON from the environment, and
// either lists orphaned child records + non-fatal workflow grade notices
// (exiting non-zero when orphaned records exist) or deletes those orphaned
// records inside one transaction with `lesson.records_deleted` audit events.

const logger = new Logger('ContentRecords');

/** Resolves the subcommand (`check` or `delete`) from process arguments. */
function requestedAction(): 'check' | 'delete' {
  const args = process.argv.slice(2).filter((arg) => arg !== '--');
  const action = args.at(0);
  if (action === 'check' || action === 'delete') {
    return action;
  }
  throw new RecordsError('Expected action "check" or "delete" (e.g. `task records -- check`).');
}

await runCommand({
  module: RecordsModule,
  logger,
  failure: 'Content records command failed.',
  safeErrors: [RecordsError],
  work: async (context) => {
    const action = requestedAction();
    const payload = parseRecordsItems(process.env['RECORDS_ITEMS']);
    const service = context.get(RecordsService);

    if (action === 'check') {
      const result = await service.check(payload);
      for (const notice of result.gradeNotices) {
        logger.warn(formatGradeNotice(notice));
      }
      if (result.missingRecords.length > 0) {
        throw RecordsError.forMissingRecords(result.missingRecords);
      }
      logger.log('Content records check passed: no child records for removed items or parts.');
      return;
    }

    const result = await service.delete(payload);
    if (result.deleted.length === 0) {
      logger.log('No orphaned child records to delete.');
      return;
    }
    for (const entry of result.deleted) {
      logger.log(formatDeletedRecord(entry));
    }
    logger.log(`Deleted orphaned child records for ${result.deleted.length} item(s).`);
  },
});
