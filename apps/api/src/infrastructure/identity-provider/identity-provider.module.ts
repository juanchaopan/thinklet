import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Environment } from '../config/environment.js';
import { LogtoManagement } from './logto-management.js';
import { LogtoWebhookGuard } from './logto-webhook.guard.js';

/**
 * Logto beyond the OIDC login: its Management API, which deletes a parent's
 * account, and the HMAC-SHA256 signature guard for its webhook.
 */
@Module({
  providers: [
    {
      provide: LogtoManagement,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Environment, true>) => {
        const managementResource = config.get('LOGTO_MANAGEMENT_RESOURCE', { infer: true });
        return new LogtoManagement({
          endpoint: config.get('LOGTO_ENDPOINT', { infer: true }),
          ...(managementResource === undefined ? {} : { managementResource }),
          m2mAppId: config.get('LOGTO_M2M_APP_ID', { infer: true }),
          m2mAppSecret: config.get('LOGTO_M2M_APP_SECRET', { infer: true }),
        });
      },
    },
    LogtoWebhookGuard,
  ],
  exports: [LogtoManagement, LogtoWebhookGuard],
})
export class IdentityProviderModule {}
