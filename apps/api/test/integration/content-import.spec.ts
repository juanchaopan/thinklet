import { randomUUID } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DeleteObjectCommand, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3';
import type { ConfigService } from '@nestjs/config';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import type { ContentMigration } from '../../src/content-migrations/content-migration.js';
import type { Environment } from '../../src/infrastructure/config/environment.js';
import * as schema from '../../src/infrastructure/database/schema.js';
import { StorageService } from '../../src/infrastructure/storage/storage.service.js';
import {
  applyContentMigrations,
  ContentMigrationError,
} from '../../src/modules/lesson/content-migrations.service.js';
import { importLessonContent } from '../support/app.js';
import {
  coverImportEnvironment,
  migrate,
  runBuiltCheckContent,
  runBuiltCoverImport,
  startDatabase,
  startStorage,
  type StartedStorage,
} from '../support/containers.js';
import { query } from '../support/database.js';
import { lessonContentDirectory, uploadLessonContent } from '../support/lesson-content.js';
import { bucketClient } from '../support/sample-covers.js';

const BOOK_ID = 'abrsm-theory-grade-5';

interface UnitRow {
  book_id: string;
  number: number;
  title: string;
}

interface ItemRow {
  book_id: string;
  name: string;
  unit: number;
  position: number;
  kind: string;
  parts: string[];
  components: string[];
  sha256: string;
}

describe('content import, content migrations and check-content', () => {
  let database: StartedPostgreSqlContainer | undefined;
  let storage: StartedStorage | undefined;
  let databaseUrl: string;
  let s3: S3Client;
  let pool: Pool;

  const units = () =>
    query<UnitRow>(
      databaseUrl,
      'select book_id, number, title from lesson_units order by book_id, number',
    );

  const items = () =>
    query<ItemRow>(
      databaseUrl,
      'select book_id, name, unit, position, kind, parts, components, sha256 from lesson_items order by book_id, unit, position',
    );

  async function putObject(key: string, body: string | Uint8Array): Promise<void> {
    await s3.send(new PutObjectCommand({ Bucket: storage?.bucket, Key: key, Body: body }));
  }

  async function deleteObject(key: string): Promise<void> {
    await s3.send(new DeleteObjectCommand({ Bucket: storage?.bucket, Key: key }));
  }

  const runImport = () => {
    if (!storage) {
      throw new Error('Storage did not start');
    }
    return importLessonContent(databaseUrl, storage);
  };

  /** Seeds a family, child, and book assignment so study records can be inserted for record-guard tests. */
  async function seedAssignedChild(bookId: string): Promise<string> {
    const familyId = randomUUID();
    const childId = randomUUID();
    const code = randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
    await query(
      databaseUrl,
      `insert into families (id, name, timezone, code) values ($1, 'Test Family', 'UTC', $2)`,
      [familyId, code],
    );
    await query(
      databaseUrl,
      `insert into children (id, family_id, nickname, account, account_lookup)
       values ($1, $2, 'k1.iv.nick.tag', 'k1.iv.acct.tag', $3)`,
      [childId, familyId, randomUUID()],
    );
    await query(databaseUrl, `insert into family_books (family_id, book_id) values ($1, $2)`, [
      familyId,
      bookId,
    ]);
    await query(
      databaseUrl,
      `insert into book_assignments (child_id, family_id, book_id) values ($1, $2, $3)`,
      [childId, familyId, bookId],
    );
    return childId;
  }

  beforeAll(async () => {
    database = await startDatabase();
    storage = await startStorage();
    databaseUrl = database.getConnectionUri();
    await migrate(databaseUrl);
    s3 = bucketClient(storage);
    pool = new Pool({ connectionString: databaseUrl });
  });

  afterAll(async () => {
    await pool?.end();
    s3?.destroy();
    await Promise.all([database?.stop(), storage?.container.stop()]);
  });

  it('produces no lesson rows for books without content in the bucket', async () => {
    const summary = await runImport();

    expect(summary).toEqual({ books: 0, units: 0, items: 0, gradeNotices: [] });
    expect(await units()).toEqual([]);
    expect(await items()).toEqual([]);
  });

  it('imports fixture content from S3 into lesson_units and lesson_items, and ignores unknown books', async () => {
    if (!storage) throw new Error('Storage did not start');
    await uploadLessonContent(storage);
    // A folder for a book absent from the `books` table is ignored even when broken.
    await putObject('books/not-in-table/book.yaml', 'invalid: [');

    const summary = await runImport();

    expect(summary).toEqual({ books: 1, units: 2, items: 5, gradeNotices: [] });
    expect(await units()).toEqual([
      { book_id: BOOK_ID, number: 1, title: '基础节拍' },
      { book_id: BOOK_ID, number: 2, title: '基础音高' },
    ]);

    const importedItems = await items();
    expect(
      importedItems.map((row) => ({
        name: row.name,
        unit: row.unit,
        position: row.position,
        kind: row.kind,
        parts: row.parts,
      })),
    ).toEqual([
      { name: 'rhythm-intro', unit: 1, position: 0, kind: 'lecture', parts: [] },
      { name: 'rhythm-practice-1', unit: 1, position: 1, kind: 'practice', parts: ['(a)', '(b)'] },
      { name: 'rhythm-practice-2', unit: 1, position: 2, kind: 'practice', parts: ['(a)', '(b)'] },
      { name: 'pitch-intro', unit: 2, position: 0, kind: 'lecture', parts: [] },
      { name: 'pitch-practice-1', unit: 2, position: 1, kind: 'practice', parts: ['(a)', '(b)'] },
    ]);
    for (const row of importedItems) {
      expect(row.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(row.components).toContain('sound');
      expect(row.components).toContain('stage-glass');
      expect(row.components).toContain('teach-paper');
      expect(row.components).toContain('abcjs');
    }
    const lecture = importedItems.find((row) => row.name === 'rhythm-intro');
    expect(lecture?.components).toContain('narration');
    expect(lecture?.components).toContain('score');
    expect(lecture?.components).toContain('choice');
    expect(lecture?.components).toContain('piano');

    await deleteObject('books/not-in-table/book.yaml');
  });

  it('produces identical rows when run again (idempotent)', async () => {
    const unitsBefore = await units();
    const itemsBefore = await items();

    const summary = await runImport();

    expect(summary).toEqual({ books: 1, units: 2, items: 5, gradeNotices: [] });
    expect(await units()).toEqual(unitsBefore);
    expect(await items()).toEqual(itemsBefore);
  });

  it('updates sha256 only for items that reference a changed shared file', async () => {
    const before = new Map((await items()).map((row) => [row.name, row.sha256]));
    const originalShared = readFileSync(
      join(lessonContentDirectory, 'books', BOOK_ID, 'shared', 'glossary.yaml'),
      'utf8',
    );
    await putObject(
      `books/${BOOK_ID}/shared/glossary.yaml`,
      originalShared.replace('基础节拍', '节拍基础'),
    );

    try {
      await runImport();
      const after = new Map((await items()).map((row) => [row.name, row.sha256]));
      expect(after.get('rhythm-intro')).not.toBe(before.get('rhythm-intro'));
      expect(after.get('pitch-intro')).toBe(before.get('pitch-intro'));
      expect((await units())[0]?.title).toBe('节拍基础');
    } finally {
      await putObject(`books/${BOOK_ID}/shared/glossary.yaml`, originalShared);
      await runImport();
    }
  });

  it('leaves the database untouched and names the failing file when any file is invalid', async () => {
    const unitsBefore = await units();
    const itemsBefore = await items();
    const key = `books/${BOOK_ID}/items/pitch-practice-1/item.yaml`;
    const original = readFileSync(
      join(lessonContentDirectory, 'books', BOOK_ID, 'items', 'pitch-practice-1', 'item.yaml'),
      'utf8',
    );
    await putObject(key, original.replace('K:C\n        C4 |', 'K:InvalidKey\n        [broken'));

    try {
      await expect(runImport()).rejects.toThrow(key);
      expect(await units()).toEqual(unitsBefore);
      expect(await items()).toEqual(itemsBefore);
    } finally {
      await putObject(key, original);
    }
  });

  it('refuses removing an item or practice part that still has child records and reports child counts', async () => {
    const childOne = await seedAssignedChild(BOOK_ID);
    const childTwo = await seedAssignedChild(BOOK_ID);
    await query(
      databaseUrl,
      `insert into practice_results (child_id, book_id, item, part, result) values
       ($1, $3, 'rhythm-practice-1', '(b)', 'right'),
       ($2, $3, 'rhythm-practice-1', '(b)', 'wrong')`,
      [childOne, childTwo, BOOK_ID],
    );
    await query(
      databaseUrl,
      `insert into lecture_views (child_id, book_id, item) values ($1, $2, 'pitch-intro')`,
      [childOne, BOOK_ID],
    );
    await query(
      databaseUrl,
      `insert into study_sessions (child_id, book_id, item, seconds) values
       ($1, $3, 'pitch-intro', 20),
       ($2, $3, 'pitch-intro', 15)`,
      [childOne, childTwo, BOOK_ID],
    );

    const unitsBefore = await units();
    const itemsBefore = await items();
    const bookKey = `books/${BOOK_ID}/book.yaml`;
    const practiceKey = `books/${BOOK_ID}/items/rhythm-practice-1/item.yaml`;
    const originalBook = readFileSync(
      join(lessonContentDirectory, 'books', BOOK_ID, 'book.yaml'),
      'utf8',
    );
    const originalPractice = readFileSync(
      join(lessonContentDirectory, 'books', BOOK_ID, 'items', 'rhythm-practice-1', 'item.yaml'),
      'utf8',
    );

    // Remove unit 2 (`pitch-intro` + `pitch-practice-1`) and drop part `(b)` from `rhythm-practice-1`.
    await putObject(
      bookKey,
      [
        'shared:',
        '  glossary: shared/glossary.yaml',
        'units:',
        '  - lecture: rhythm-intro',
        '    practices:',
        '      - rhythm-practice-1',
        '      - rhythm-practice-2',
      ].join('\n'),
    );
    const singlePartPractice = originalPractice.slice(
      0,
      originalPractice.indexOf('    - tag: (b)'),
    );
    await putObject(practiceKey, singlePartPractice);

    try {
      const failure = runImport();
      await expect(failure).rejects.toThrow(/pitch-intro.*2 个孩子/);
      await expect(failure).rejects.toThrow(/rhythm-practice-1 的小题 \(b\).*2 个孩子/);
      expect(await units()).toEqual(unitsBefore);
      expect(await items()).toEqual(itemsBefore);
    } finally {
      await putObject(bookKey, originalBook);
      await putObject(practiceKey, originalPractice);
      await query(databaseUrl, 'delete from practice_results');
      await query(databaseUrl, 'delete from lecture_views');
      await query(databaseUrl, 'delete from study_sessions');
    }
  });

  it('reports non-fatal workflow grades hints when book teaching grade is outside workflow grades (AC3)', async () => {
    if (!storage) throw new Error('Storage did not start');
    const workflowKey = 'workflows/sample-practice.yaml';
    const originalWorkflow = readFileSync(
      join(lessonContentDirectory, 'workflows', 'sample-practice.yaml'),
      'utf8',
    );
    // `abrsm-theory-grade-5` teaches at `grade-6`; restrict workflow to grade-1..grade-3.
    await putObject(
      workflowKey,
      originalWorkflow.replace('from: grade-4\n  to: grade-8', 'from: grade-1\n  to: grade-3'),
    );

    try {
      const summary = await runImport();
      expect(summary.items).toBe(5);
      expect(summary.gradeNotices.map((notice) => notice.item).sort()).toEqual([
        'pitch-practice-1',
        'rhythm-practice-1',
        'rhythm-practice-2',
      ]);
      expect(summary.gradeNotices[0]).toMatchObject({
        book: BOOK_ID,
        workflow: 'sample-practice',
        from: 'grade-1',
        to: 'grade-3',
        teaching: 'grade-6',
      });

      const cli = await runBuiltCoverImport(coverImportEnvironment(databaseUrl, storage));
      expect(cli.exitCode).toBe(0);
      expect(cli.output).toContain('不包括书的教学年级 grade-6');
    } finally {
      await putObject(workflowKey, originalWorkflow);
      await runImport();
    }
  });

  it('executes content migrations in order against S3 and fails when an executed migration was altered', async () => {
    if (!storage) throw new Error('Storage did not start');
    const sourceDir = mkdtempSync(join(tmpdir(), 'thinklet-content-mig-'));
    const db = drizzle({ client: pool, schema });
    const config = {
      get: (name: string) => (name === 'S3_BUCKET' ? storage?.bucket : undefined),
    } as unknown as ConfigService<Environment, true>;
    const storageService = new StorageService(s3, config);

    writeFileSync(join(sourceDir, '0001-first-rewrite.ts'), '// migration 1\n');
    writeFileSync(join(sourceDir, '0002-second-rewrite.ts'), '// migration 2\n');

    const migrations: ContentMigration[] = [
      {
        name: '0001-first-rewrite',
        run: async ({ storage: bucket }) => {
          await bucket.putObject('migrations-probe/order.txt', {
            body: Buffer.from('one'),
            contentType: 'text/plain',
          });
        },
      },
      {
        name: '0002-second-rewrite',
        run: async ({ storage: bucket }) => {
          const previous = await bucket.getObject('migrations-probe/order.txt');
          const text = previous ? Buffer.from(previous.body).toString('utf8') : '';
          await bucket.putObject('migrations-probe/order.txt', {
            body: Buffer.from(`${text}->two`),
            contentType: 'text/plain',
          });
        },
      },
    ];

    try {
      const applied = await applyContentMigrations({
        database: db,
        migrations,
        sourceDirectory: sourceDir,
        context: { storage: storageService },
      });
      expect(applied).toEqual(['0001-first-rewrite', '0002-second-rewrite']);

      const probe = await storageService.getObject('migrations-probe/order.txt');
      expect(probe ? Buffer.from(probe.body).toString('utf8') : '').toBe('one->two');

      // Re-running skips already-applied migrations.
      expect(
        await applyContentMigrations({
          database: db,
          migrations,
          sourceDirectory: sourceDir,
          context: { storage: storageService },
        }),
      ).toEqual([]);

      // Altering an executed migration source file aborts before running anything.
      writeFileSync(join(sourceDir, '0001-first-rewrite.ts'), '// altered\n');
      await expect(
        applyContentMigrations({
          database: db,
          migrations,
          sourceDirectory: sourceDir,
          context: { storage: storageService },
        }),
      ).rejects.toThrow(ContentMigrationError);
    } finally {
      rmSync(sourceDir, { recursive: true, force: true });
      await deleteObject('migrations-probe/order.txt');
      await query(databaseUrl, 'truncate content_migrations');
    }
  });

  it('runs check-content cleanly on valid fixtures and reports structural errors on a broken directory (AC2)', async () => {
    const passing = await runBuiltCheckContent(lessonContentDirectory);
    expect(passing.exitCode).toBe(0);
    expect(passing.output).toContain('1 book(s), 2 unit(s), 5 item(s)');

    const brokenDir = mkdtempSync(join(tmpdir(), 'thinklet-broken-content-'));
    cpSync(lessonContentDirectory, brokenDir, { recursive: true });
    // Break a book item reference, corrupt an ABC score, and remove a narration recording.
    rmSync(join(brokenDir, 'books', BOOK_ID, 'items', 'pitch-practice-1'), {
      recursive: true,
      force: true,
    });
    const practiceFile = join(
      brokenDir,
      'books',
      BOOK_ID,
      'items',
      'rhythm-practice-1',
      'item.yaml',
    );
    writeFileSync(
      practiceFile,
      readFileSync(practiceFile, 'utf8').replace('M:3/4', 'K:BadKey\n        [unclosed'),
    );
    rmSync(
      join(brokenDir, 'books', BOOK_ID, 'items', 'rhythm-intro', 'narration', 'lines-intro.mp3'),
    );

    try {
      const failing = await runBuiltCheckContent(brokenDir);
      expect(failing.exitCode).toBe(1);
      expect(failing.output).toContain(`books/${BOOK_ID}/book.yaml`);
      expect(failing.output).toContain('pitch-practice-1');
      expect(failing.output).toContain(`books/${BOOK_ID}/items/rhythm-practice-1/item.yaml`);
      expect(failing.output).toContain('lines-intro.mp3');
    } finally {
      rmSync(brokenDir, { recursive: true, force: true });
    }
  });
});
