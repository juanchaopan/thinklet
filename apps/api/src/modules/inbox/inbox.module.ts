import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../infrastructure/database/database.module.js';
import { OpsAuthModule } from '../../infrastructure/ops/ops-auth.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { InboxController } from './inbox.controller.js';
import { InboxRepository } from './inbox.repository.js';
import { InboxService } from './inbox.service.js';
import { OpsInboxController } from './ops-inbox.controller.js';

/**
 * Parent inbox module: lists and marks parent inbox messages, serves
 * `POST /api/ops/inbox/notice`, and exports `InboxService` for `FamilyModule`
 * (unread badge count on `GET /api/me`) and unlock key delivery flows.
 */
@Module({
  imports: [DatabaseModule, AuditModule, OpsAuthModule],
  controllers: [InboxController, OpsInboxController],
  providers: [InboxRepository, InboxService],
  exports: [InboxService],
})
export class InboxModule {}
