import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Inject, Injectable } from '@nestjs/common';
import type {
  ContentMigration,
  ContentMigrationContext,
} from '../../content-migrations/content-migration.js';
import { registeredContentMigrations } from '../../content-migrations/registry.js';
import { DATABASE, type Database } from '../../infrastructure/database/database.module.js';
import { contentMigrations } from '../../infrastructure/database/schema.js';
import {
  applyCodeMigrations,
  type MigrationErrorStyle,
} from '../../infrastructure/migrations/code-migrations.js';
import { StorageService } from '../../infrastructure/storage/storage.service.js';

/**
 * The content migrations cannot run as they are: a file and the registry
 * disagree, an executed migration changed or went missing, or a new one
 * sorts before one that already ran. Names only migrations and files.
 */
export class ContentMigrationError extends Error {
  override readonly name = 'ContentMigrationError';
}

const errorStyle: MigrationErrorStyle = {
  label: 'Content migration',
  createError: (message) => new ContentMigrationError(message),
};

/** Default folder holding content migration `.ts` files, resolved from both `src/` and `dist/`. */
export const defaultContentMigrationsDirectory = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
  'src',
  'content-migrations',
);

export interface ContentMigrationRun<Context = ContentMigrationContext> {
  readonly database: Database;
  readonly migrations: ReadonlyArray<ContentMigration<Context>>;
  readonly sourceDirectory: string;
  readonly context: Context;
}

/**
 * Runs unexecuted content migrations in ascending filename order against
 * object storage, recording each in `content_migrations` with the LF-normalized
 * SHA-256 checksum of its `.ts` source file. Refuses before running anything
 * when history and source files disagree.
 */
export function applyContentMigrations<Context>(
  run: ContentMigrationRun<Context>,
): Promise<string[]> {
  return applyCodeMigrations({
    database: run.database,
    table: contentMigrations,
    migrations: run.migrations,
    sourceDirectory: run.sourceDirectory,
    style: errorStyle,
    execute: (migration) => migration.run(run.context),
  });
}

/** Runs registered content migrations against object storage before content import. */
@Injectable()
export class ContentMigrationsService {
  constructor(
    @Inject(DATABASE) private readonly database: Database,
    private readonly storage: StorageService,
  ) {}

  /**
   * Applies unexecuted registered content migrations and returns their names.
   * `sourceDirectory` defaults to `apps/api/src/content-migrations/`.
   */
  apply(sourceDirectory = defaultContentMigrationsDirectory): Promise<string[]> {
    return applyContentMigrations({
      database: this.database,
      migrations: registeredContentMigrations,
      sourceDirectory,
      context: { storage: this.storage },
    });
  }
}
