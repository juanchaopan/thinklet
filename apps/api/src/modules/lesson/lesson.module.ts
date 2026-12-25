import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../infrastructure/database/database.module.js';
import { StorageModule } from '../../infrastructure/storage/storage.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { BookModule } from '../book/book.module.js';
import { ChildModule } from '../child/child.module.js';
import { FamilyModule } from '../family/family.module.js';
import { UnlockModule } from '../unlock/unlock.module.js';
import { ChildLessonsController } from './child-lessons.controller.js';
import { FamilyLessonsController } from './family-lessons.controller.js';
import { LessonAccessService } from './lesson-access.service.js';
import { LessonContentLoader } from './lesson-content-loader.js';
import { LessonContentsService } from './lesson-contents.service.js';
import { LessonFamilyGuard } from './lesson-family.guard.js';
import { LessonFilesController } from './lesson-files.controller.js';
import { LessonFilesService } from './lesson-files.service.js';
import { LessonItemsService } from './lesson-items.service.js';
import { LessonProgressService } from './lesson-progress.service.js';
import { LessonChildGuard, LessonReaderGuard } from './lesson-reader.guard.js';
import { LessonRepository } from './lesson.repository.js';

/**
 * Lesson HTTP APIs: book contents, parent preview and child item payloads,
 * practice scoring, lecture completion, foreground study sessions, and item
 * asset files. Content migrations and content import live separately in
 * `LessonImportModule` so `RebuildModule` stays free of HTTP and auth
 * dependencies.
 */
@Module({
  imports: [
    DatabaseModule,
    StorageModule,
    AuditModule,
    AuthModule,
    FamilyModule,
    ChildModule,
    BookModule,
    UnlockModule,
  ],
  controllers: [FamilyLessonsController, ChildLessonsController, LessonFilesController],
  providers: [
    LessonRepository,
    LessonAccessService,
    LessonContentLoader,
    LessonContentsService,
    LessonItemsService,
    LessonProgressService,
    LessonFilesService,
    LessonFamilyGuard,
    LessonChildGuard,
    LessonReaderGuard,
  ],
})
export class LessonModule {}
