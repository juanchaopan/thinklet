import type { Database } from '../infrastructure/database/database.module.js';
import { dataMigrations } from '../infrastructure/database/schema.js';
import {
  applyCodeMigrations,
  checksumOf,
  type MigrationErrorStyle,
} from '../infrastructure/migrations/code-migrations.js';
import type { DataMigration } from './data-migration.js';

export { checksumOf };

/**
 * The data migrations cannot run as they are: a file and the registry
 * disagree, a migration that ran has changed or is gone, or a new one comes
 * before one that ran. The message names migrations and files only.
 */
export class DataMigrationError extends Error {
  override readonly name = 'DataMigrationError';
}

const errorStyle: MigrationErrorStyle = {
  label: 'Data migration',
  createError: (message) => new DataMigrationError(message),
};

export interface DataMigrationRun<Context> {
  database: Database;
  /** The registered migrations, in the order they run. */
  migrations: ReadonlyArray<DataMigration<Context>>;
  /** The folder of the migrations' TypeScript files, whose checksums are recorded. */
  sourceDirectory: string;
  context: Context;
}

/**
 * Runs the data migrations that have not run yet, in order, each in a
 * transaction of its own that also records it in `data_migrations` with
 * the checksum of its file and when it finished. Before anything runs, it
 * checks the registry against the files and against what has run, and
 * throws DataMigrationError when one that ran has changed or is gone, so
 * nothing runs on top of a history that differs from the code. A migration
 * that throws rolls back with its record, and the ones after it do not run.
 *
 * Each transaction locks `data_migrations` and reads the migration's record
 * again under the lock, so of two runs at once only one applies a
 * migration. Returns the names of the migrations this run applied.
 */
export function applyDataMigrations<Context>(run: DataMigrationRun<Context>): Promise<string[]> {
  return applyCodeMigrations({
    database: run.database,
    table: dataMigrations,
    migrations: run.migrations,
    sourceDirectory: run.sourceDirectory,
    style: errorStyle,
    execute: (migration, transaction) => migration.run(transaction, run.context),
  });
}
