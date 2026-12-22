import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../infrastructure/database/database.module.js';
import { StorageModule } from '../../infrastructure/storage/storage.module.js';
import { ContentImportRepository } from './content-import.repository.js';
import { ContentImportService } from './content-import.service.js';
import { ContentMigrationsService } from './content-migrations.service.js';

/**
 * Lesson content migrations and content import on their own, depending
 * only on the database and object storage so `rebuild.ts` starts no more
 * of the api than it uses.
 */
@Module({
  imports: [DatabaseModule, StorageModule],
  providers: [ContentImportRepository, ContentImportService, ContentMigrationsService],
  exports: [ContentImportService, ContentMigrationsService],
})
export class LessonImportModule {}
