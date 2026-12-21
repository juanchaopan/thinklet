import type { ContentMigration } from './content-migration.js';

/**
 * Every content migration, in the order they run. A new one is added at the
 * end in its own file named after it; the runner refuses any migration file
 * missing from this list.
 */
export const registeredContentMigrations: readonly ContentMigration[] = [];
