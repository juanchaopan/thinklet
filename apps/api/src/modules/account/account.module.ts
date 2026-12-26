import { Module } from '@nestjs/common';
import { IdentityProviderModule } from '../../infrastructure/identity-provider/identity-provider.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { ChildModule } from '../child/child.module.js';
import { FamilyModule } from '../family/family.module.js';
import { AccountController } from './account.controller.js';
import { AccountService } from './account.service.js';
import { FamilyDeletionController } from './family-deletion.controller.js';
import { FamilyDeletionService } from './family-deletion.service.js';
import { LogtoWebhookController } from './logto-webhook.controller.js';

/**
 * Deleting parents' accounts and families: a parent's own deletion,
 * `DELETE /api/me`, Logto's notification of users deleted in its console,
 * `POST /api/webhooks/logto`, and an admin's deletion of a family,
 * `DELETE /api/families/{familyId}`. It joins what the deletions touch in
 * other modules: Logto's Management API, the family module's
 * ParentDeletionService for the parent's data and families and its
 * FamiliesService for deleting a family, the child module's
 * ChildrenService for the login links of children deleted with a family,
 * and the auth module's ParentSessionService to end the login.
 */
@Module({
  imports: [IdentityProviderModule, AuthModule, FamilyModule, ChildModule],
  controllers: [AccountController, LogtoWebhookController, FamilyDeletionController],
  providers: [AccountService, FamilyDeletionService],
})
export class AccountModule {}
