import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { environmentSchema } from './infrastructure/config/environment.js';
import { LoggingModule } from './infrastructure/logging/logging.module.js';
import { AccountModule } from './modules/account/account.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { BookModule } from './modules/book/book.module.js';
import { ChildModule } from './modules/child/child.module.js';
import { ClientIpModule } from './modules/client-ip/client-ip.module.js';
import { FamilyModule } from './modules/family/family.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { InboxModule } from './modules/inbox/inbox.module.js';
import { LessonModule } from './modules/lesson/lesson.module.js';
import { SiteConfigModule } from './modules/site-config/site-config.module.js';
import { UnlockModule } from './modules/unlock/unlock.module.js';

@Module({
  imports: [
    // Only process.env is read: Task loads the local .env file in development,
    // and the platform provides the variables everywhere else.
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      validationSchema: environmentSchema,
    }),
    LoggingModule,
    HealthModule,
    SiteConfigModule,
    ClientIpModule,
    AuthModule,
    InboxModule,
    FamilyModule,
    ChildModule,
    BookModule,
    UnlockModule,
    LessonModule,
    AccountModule,
  ],
})
export class AppModule {}
