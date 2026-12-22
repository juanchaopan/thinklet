import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ContentMigration } from '../../content-migrations/content-migration.js';
import type { Database } from '../../infrastructure/database/database.module.js';
import { checksumOf } from '../../infrastructure/migrations/code-migrations.js';
import type { StorageService } from '../../infrastructure/storage/storage.service.js';
import {
  applyContentMigrations,
  ContentMigrationError,
  ContentMigrationsService,
} from './content-migrations.service.js';

function createMigrationDb(history: Array<{ name: string; checksum: string }> = []) {
  const recorded: unknown[] = [];
  const database = {
    select: () => ({ from: () => Promise.resolve(history) }),
    transaction: async (run: (tx: unknown) => Promise<boolean>) =>
      run({
        execute: () => Promise.resolve(),
        select: () => ({ from: () => ({ where: () => Promise.resolve([]) }) }),
        insert: () => ({
          values: (row: unknown) => {
            recorded.push(row);
            return Promise.resolve();
          },
        }),
      }),
  } as unknown as Database;
  return { database, recorded };
}

describe('ContentMigrationsService', () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'thinklet-content-migrations-'));
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it('runs pending content migrations in order and passes storage in the context', async () => {
    writeFileSync(join(directory, '0001-rewrite-a.ts'), '// a\n');
    writeFileSync(join(directory, '0002-rewrite-b.ts'), '// b\n');
    const storage = { putObject: vi.fn() } as unknown as StorageService;
    const { database, recorded } = createMigrationDb();
    const order: string[] = [];
    const migrations: ContentMigration[] = [
      {
        name: '0001-rewrite-a',
        run: (context) => {
          expect(context.storage).toBe(storage);
          order.push('a');
          return Promise.resolve();
        },
      },
      {
        name: '0002-rewrite-b',
        run: () => {
          order.push('b');
          return Promise.resolve();
        },
      },
    ];

    const applied = await applyContentMigrations({
      database,
      migrations,
      sourceDirectory: directory,
      context: { storage },
    });

    expect(applied).toEqual(['0001-rewrite-a', '0002-rewrite-b']);
    expect(order).toEqual(['a', 'b']);
    expect(recorded).toHaveLength(2);
  });

  it('throws ContentMigrationError when an executed migration was altered', async () => {
    writeFileSync(join(directory, '0001-rewrite-a.ts'), '// changed\n');
    const storage = {} as StorageService;
    const { database } = createMigrationDb([
      { name: '0001-rewrite-a', checksum: checksumOf('// original\n') },
    ]);

    await expect(
      applyContentMigrations({
        database,
        migrations: [{ name: '0001-rewrite-a', run: () => Promise.resolve() }],
        sourceDirectory: directory,
        context: { storage },
      }),
    ).rejects.toThrow(ContentMigrationError);
  });

  it('applies the registered migrations through the injectable service', async () => {
    const { database } = createMigrationDb();
    const service = new ContentMigrationsService(database, {} as StorageService);

    await expect(service.apply()).resolves.toEqual([]);
  });
});
