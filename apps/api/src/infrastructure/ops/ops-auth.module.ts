import { Module } from '@nestjs/common';
import { RateLimitModule } from '../rate-limit/rate-limit.module.js';
import { OpsAuthGuard } from './ops-auth.guard.js';

/** Authentication guard and dependencies for platform ops routes (`/api/ops/*`). */
@Module({
  imports: [RateLimitModule],
  providers: [OpsAuthGuard],
  exports: [OpsAuthGuard, RateLimitModule],
})
export class OpsAuthModule {}
