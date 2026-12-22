import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { recordsEnvironmentSchema } from './infrastructure/config/records-environment.js';
import { LessonRecordsModule } from './modules/lesson/lesson-records.module.js';

/**
 * What the content records command (`records.ts`) runs on: its own
 * configuration asking only for the database, plus the lesson records and
 * audit modules.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      validationSchema: recordsEnvironmentSchema,
    }),
    LessonRecordsModule,
  ],
})
export class RecordsModule {}
