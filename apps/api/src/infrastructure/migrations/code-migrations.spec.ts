import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Database } from '../database/database.module.js';
import { contentMigrations } from '../database/schema.js';
import {
  applyCodeMigrations,
  checkMigrationUnchanged,
  checksumOf,
  pendingMigrations,
  planMigrations,
  type MigrationErrorStyle,
  type NamedMigration,
  type RanMigration,
} from './code-migrations.js';

class TestMigrationError extends Error {
  override readonly name = 'TestMigrationError';
}

const style: MigrationErrorStyle = {
  label: 'Content migration',
  createError: (message) => new TestMigrationError(message),
};

function createFakeDatabase(lockedRows: RanMigration[]) {
  const values = vi.fn().mockResolvedValue(undefined);
  const tx = {
    execute: vi.fn().mockResolvedValue(undefined),
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue(lockedRows),
      }),
    }),
    insert: vi.fn().mockReturnValue({ values }),
  };
  const database = {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockResolvedValue([]),
    }),
    transaction: vi.fn(async (work: (transaction: typeof tx) => Promise<boolean>) => work(tx)),
  } as unknown as Database;
  return { database, tx, values };
}

describe('code-migrations', () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'thinklet-code-migrations-'));
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  const writeSource = (name: string, text = `// ${name}\n`) =>
    writeFileSync(join(directory, `${name}.ts`), text);

  it('normalizes CRLF line endings to LF when computing checksums', () => {
    expect(checksumOf('a\r\nb\r\n')).toBe(checksumOf('a\nb\n'));
    expect(checksumOf('a\nb\n')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('plans empty registries and ignores support and spec files', () => {
    writeFileSync(join(directory, 'registry.ts'), '// registry\n');
    writeFileSync(join(directory, '0001-first.spec.ts'), '// test\n');

    expect(planMigrations({ migrations: [], sourceDirectory: directory, style })).toEqual([]);
  });

  it('pairs registered migrations with LF-normalized checksums in ascending order', () => {
    writeSource('0001-first', '// first\r\n');
    writeSource('0002-second', '// second\n');
    const migrations: NamedMigration[] = [{ name: '0001-first' }, { name: '0002-second' }];

    expect(planMigrations({ migrations, sourceDirectory: directory, style })).toEqual([
      { migration: migrations[0], checksum: checksumOf('// first\n') },
      { migration: migrations[1], checksum: checksumOf('// second\n') },
    ]);
  });

  it.each<[string, () => NamedMigration[], string]>([
    [
      'malformed name',
      () => [{ name: 'first' }],
      'Content migration name first is not well formed',
    ],
    [
      'descending order',
      () => {
        writeSource('0001-first');
        writeSource('0002-second');
        return [{ name: '0002-second' }, { name: '0001-first' }];
      },
      'Content migration 0001-first is registered after 0002-second; register them in ascending order',
    ],
    [
      'missing source file',
      () => [{ name: '0001-first' }],
      'Content migration 0001-first has no file 0001-first.ts',
    ],
    [
      'unregistered source file',
      () => {
        writeSource('0001-first');
        return [];
      },
      'Content migration file 0001-first.ts is not in the registry',
    ],
  ])('refuses %s', (_case, arrange, message) => {
    const migrations = arrange();

    expect(() => planMigrations({ migrations, sourceDirectory: directory, style })).toThrow(
      new TestMigrationError(message),
    );
  });

  it('returns only unexecuted migrations after verifying executed ones', () => {
    const planned = [
      { migration: { name: '0001-first' }, checksum: 'aaa' },
      { migration: { name: '0002-second' }, checksum: 'bbb' },
    ];
    const ran: RanMigration[] = [{ name: '0001-first', checksum: 'aaa' }];

    expect(pendingMigrations({ planned, ran, style })).toEqual([planned[1]]);
  });

  it('refuses altered, missing, or out-of-order migrations against history', () => {
    const first = { migration: { name: '0001-first' }, checksum: 'aaa' };
    const second = { migration: { name: '0002-second' }, checksum: 'bbb' };
    const planned = [first, second];

    expect(() =>
      pendingMigrations({
        planned,
        ran: [{ name: '0001-first', checksum: 'changed' }],
        style,
      }),
    ).toThrow(
      new TestMigrationError(
        'Content migration 0001-first has changed since it ran; write a new migration instead',
      ),
    );

    expect(() =>
      pendingMigrations({
        planned: [second],
        ran: [{ name: '0001-first', checksum: 'aaa' }],
        style,
      }),
    ).toThrow(
      new TestMigrationError('Content migration 0001-first has run but is no longer registered'),
    );

    expect(() =>
      pendingMigrations({
        planned,
        ran: [{ name: '0002-second', checksum: 'bbb' }],
        style,
      }),
    ).toThrow(
      new TestMigrationError(
        'Content migration 0001-first comes before 0002-second, which has run already',
      ),
    );
  });

  it('accepts an unchanged migration row directly', () => {
    expect(() =>
      checkMigrationUnchanged({ name: '0001-first', checksum: 'aaa' }, 'aaa', style),
    ).not.toThrow();
  });

  it('skips a migration that another concurrent runner recorded before acquiring the lock', async () => {
    writeSource('0001-first', '// first\n');
    const execute = vi.fn();
    const { database, tx } = createFakeDatabase([
      { name: '0001-first', checksum: checksumOf('// first\n') },
    ]);

    const applied = await applyCodeMigrations({
      database,
      table: contentMigrations,
      migrations: [{ name: '0001-first' }],
      sourceDirectory: directory,
      style,
      execute,
    });

    expect(applied).toEqual([]);
    expect(execute).not.toHaveBeenCalled();
    expect(tx.insert).not.toHaveBeenCalled();
  });

  it('runs and records each pending migration inside its transaction', async () => {
    writeSource('0001-first', '// first\n');
    const execute = vi.fn().mockResolvedValue(undefined);
    const { database, values } = createFakeDatabase([]);

    const applied = await applyCodeMigrations({
      database,
      table: contentMigrations,
      migrations: [{ name: '0001-first' }],
      sourceDirectory: directory,
      style,
      execute,
    });

    expect(applied).toEqual(['0001-first']);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(values).toHaveBeenCalledWith(
      expect.objectContaining({ name: '0001-first', checksum: checksumOf('// first\n') }),
    );
  });
});
