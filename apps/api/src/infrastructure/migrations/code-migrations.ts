import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { eq, sql } from 'drizzle-orm';
import type { Database, Executor } from '../database/database.module.js';
import type { contentMigrations, dataMigrations } from '../database/schema.js';

/** The form of a migration's name: four digits of version, a hyphen and lower-case words joined by hyphens. */
const NAME_PATTERN = String.raw`\d{4}-[a-z0-9]+(?:-[a-z0-9]+)*`;

/** A migration's name. */
const NAME = new RegExp(`^${NAME_PATTERN}$`);

/** A migration's file: its name and `.ts`. Tests (`*.spec.ts`) and support files do not match. */
const FILE = new RegExp(`^(${NAME_PATTERN})\\.ts$`);

/** A migration known by its versioned name. */
export interface NamedMigration {
  readonly name: string;
}

/** A registered migration paired with the checksum of its `.ts` source file. */
export interface PlannedMigration<M extends NamedMigration> {
  readonly migration: M;
  readonly checksum: string;
}

/** A migration recorded as having run, as `data_migrations` and `content_migrations` store it. */
export interface RanMigration {
  readonly name: string;
  readonly checksum: string;
}

/** One of the tables that record applied code migrations. */
export type MigrationRecordTable = typeof dataMigrations | typeof contentMigrations;

/** How error messages identify a family of migrations (e.g. `Data migration` or `Content migration`). */
export interface MigrationErrorStyle {
  readonly label: string;
  readonly createError: (message: string) => Error;
}

/**
 * The checksum of a migration's source: the SHA-256 in hex of its text with
 * line endings as LF, so a checkout that writes CRLF gives the same value.
 */
export function checksumOf(source: string): string {
  return createHash('sha256').update(source.replaceAll('\r\n', '\n')).digest('hex');
}

/** The checksum of every migration file in `sourceDirectory`, by name. */
function readSources(sourceDirectory: string): Map<string, string> {
  const sources = new Map<string, string>();
  for (const file of readdirSync(sourceDirectory).sort()) {
    const name = FILE.exec(file)?.[1];
    if (name !== undefined) {
      sources.set(name, checksumOf(readFileSync(join(sourceDirectory, file), 'utf8')));
    }
  }
  return sources;
}

/**
 * Pairs registered migrations with their `.ts` file checksums after checking
 * that names are well formed, strictly ascending, and match the files in
 * `sourceDirectory` one for one.
 */
export function planMigrations<M extends NamedMigration>(options: {
  migrations: readonly M[];
  sourceDirectory: string;
  style: MigrationErrorStyle;
}): Array<PlannedMigration<M>> {
  const { migrations, sourceDirectory, style } = options;
  const sources = readSources(sourceDirectory);
  const planned: Array<PlannedMigration<M>> = [];
  let previous = '';
  for (const migration of migrations) {
    if (!NAME.test(migration.name)) {
      throw style.createError(`${style.label} name ${migration.name} is not well formed`);
    }
    if (migration.name <= previous) {
      throw style.createError(
        `${style.label} ${migration.name} is registered after ${previous}; register them in ascending order`,
      );
    }
    const checksum = sources.get(migration.name);
    if (checksum === undefined) {
      throw style.createError(`${style.label} ${migration.name} has no file ${migration.name}.ts`);
    }
    planned.push({ migration, checksum });
    previous = migration.name;
  }
  for (const name of sources.keys()) {
    if (!migrations.some((migration) => migration.name === name)) {
      throw style.createError(`${style.label} file ${name}.ts is not in the registry`);
    }
  }
  return planned;
}

/** Throws when a recorded migration is missing from the registry or its file checksum differs. */
export function checkMigrationUnchanged(
  row: RanMigration,
  checksum: string | undefined,
  style: MigrationErrorStyle,
): void {
  if (checksum === undefined) {
    throw style.createError(`${style.label} ${row.name} has run but is no longer registered`);
  }
  if (checksum !== row.checksum) {
    throw style.createError(
      `${style.label} ${row.name} has changed since it ran; write a new migration instead`,
    );
  }
}

/**
 * Verifies every already-run migration against `planned` and returns the
 * migrations still to run in ascending order. Refuses if any executed
 * migration changed, went missing, or a new migration sorts before one
 * that already ran.
 */
export function pendingMigrations<M extends NamedMigration>(options: {
  planned: ReadonlyArray<PlannedMigration<M>>;
  ran: readonly RanMigration[];
  style: MigrationErrorStyle;
}): Array<PlannedMigration<M>> {
  const { planned, ran, style } = options;
  const checksums = new Map(planned.map((entry) => [entry.migration.name, entry.checksum]));
  for (const row of ran) {
    checkMigrationUnchanged(row, checksums.get(row.name), style);
  }
  const ranNames = new Set(ran.map((row) => row.name));
  const lastRan = [...ranNames].sort().at(-1) ?? '';
  const toRun = planned.filter((entry) => !ranNames.has(entry.migration.name));
  const early = toRun.find((entry) => entry.migration.name < lastRan);
  if (early !== undefined) {
    throw style.createError(
      `${style.label} ${early.migration.name} comes before ${lastRan}, which has run already`,
    );
  }
  return toRun;
}

export interface CodeMigrationRun<M extends NamedMigration> {
  readonly database: Database;
  readonly table: MigrationRecordTable;
  readonly migrations: readonly M[];
  readonly sourceDirectory: string;
  readonly style: MigrationErrorStyle;
  readonly execute: (migration: M, transaction: Executor) => Promise<void>;
}

/**
 * Runs unexecuted migrations in ascending order, locking the migration
 * record table inside each transaction and recording `(name, checksum, ran_at)`
 * once the migration finishes. Verifies registry, source files and history
 * before running anything.
 */
export async function applyCodeMigrations<M extends NamedMigration>(
  run: CodeMigrationRun<M>,
): Promise<string[]> {
  const { database, table, style } = run;
  const ranColumns = { name: table.name, checksum: table.checksum };
  const planned = planMigrations({
    migrations: run.migrations,
    sourceDirectory: run.sourceDirectory,
    style,
  });
  const ran = await database.select(ranColumns).from(table);
  const applied: string[] = [];
  for (const { migration, checksum } of pendingMigrations({ planned, ran, style })) {
    const didRun = await database.transaction(async (transaction) => {
      await transaction.execute(sql`lock table ${table} in exclusive mode`);
      const recorded = (
        await transaction.select(ranColumns).from(table).where(eq(table.name, migration.name))
      ).at(0);
      if (recorded !== undefined) {
        checkMigrationUnchanged(recorded, checksum, style);
        return false;
      }
      await run.execute(migration, transaction);
      await transaction
        .insert(table)
        .values({ name: migration.name, checksum, ranAt: sql`clock_timestamp()` });
      return true;
    });
    if (didRun) {
      applied.push(migration.name);
    }
  }
  return applied;
}
