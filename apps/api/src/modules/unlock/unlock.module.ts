import { Module } from '@nestjs/common';
import { ChildDataModule } from '../../infrastructure/child-data/child-data.module.js';
import { DatabaseModule } from '../../infrastructure/database/database.module.js';
import { OpsAuthModule } from '../../infrastructure/ops/ops-auth.module.js';
import { RateLimitModule } from '../../infrastructure/rate-limit/rate-limit.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { InboxModule } from '../inbox/inbox.module.js';
import { BookUnlockAccessService } from './book-unlock-access.service.js';
import { OpsUnlockController } from './ops-unlock.controller.js';
import { OpsUnlockService } from './ops-unlock.service.js';
import { UnlockController } from './unlock.controller.js';
import { UnlockRepository } from './unlock.repository.js';
import { UnlockService } from './unlock.service.js';

/**
 * Unlock keys, family book unlocks, inbox key claims, and platform ops
 * endpoints. Exports `BookUnlockAccessService` for `LessonModule` unit gating.
 */
@Module({
  imports: [
    DatabaseModule,
    RateLimitModule,
    OpsAuthModule,
    ChildDataModule,
    AuditModule,
    InboxModule,
    AuthModule,
  ],
  controllers: [UnlockController, OpsUnlockController],
  providers: [UnlockRepository, BookUnlockAccessService, UnlockService, OpsUnlockService],
  exports: [BookUnlockAccessService],
})
export class UnlockModule {}
