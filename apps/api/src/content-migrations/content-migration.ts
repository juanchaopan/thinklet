import type { StorageService } from '../infrastructure/storage/storage.service.js';

/** The infrastructure a content migration uses to rewrite stored content files. */
export interface ContentMigrationContext {
  readonly storage: StorageService;
}

/**
 * A content migration (`.docs/design/data.md`, "content_migrations"): rewrites
 * stored content files in object storage from an older format to the current
 * format before content import validates them. It lives in
 * `src/content-migrations/<name>.ts`, runs once in filename order, and is
 * never edited once merged.
 */
export interface ContentMigration<Context = ContentMigrationContext> {
  /** Four version digits, a hyphen, and lower-case words joined by hyphens. */
  readonly name: string;
  run(context: Context): Promise<void>;
}
