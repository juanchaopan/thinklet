import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../infrastructure/database/database.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { ContentImportRepository } from './content-import.repository.js';
import { RecordsRepository } from './records.repository.js';
import { RecordsService } from './records.service.js';

/**
 * Content records check and deletion on their own, depending only on the
 * database and audit module so `records.ts` starts no HTTP, auth or storage
 * wiring.
 */
@Module({
  imports: [DatabaseModule, AuditModule],
  providers: [ContentImportRepository, RecordsRepository, RecordsService],
  exports: [RecordsService],
})
export class LessonRecordsModule {}
