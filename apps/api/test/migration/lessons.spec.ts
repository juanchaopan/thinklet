import { randomBytes, randomUUID } from 'node:crypto';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Client } from 'pg';
import { runBuiltDataMigrations } from '../support/containers.js';
import { migrateThrough, migrationRows, startDatabaseBefore } from '../support/migrations.js';

const TAG = '0009_lessons';
const BOOK = 'abrsm-theory-grade-5';
/** The sample book the family of the previous version reads. */
const SAMPLE_BOOK = 'carrot-counting';

const CHECK_VIOLATION = '23514';
const FOREIGN_KEY_VIOLATION = '23503';
const UNIQUE_VIOLATION = '23505';

/** The space that keeps a number on the line of its measure word. */
const NO_BREAK_SPACE = String.fromCodePoint(0xa0);

/** A SHA-256 written as hexadecimal, as the content import writes an item's hash. */
const HASH = 'a'.repeat(64);

/** A record of each study record table, which hang off a book's assignment to a child. */
const RECORDS = {
  practice_results: `insert into practice_results (child_id, book_id, item, part, result)
                     values ($1, $2, 'practice-1', '1', 'right')`,
  lecture_views: `insert into lecture_views (child_id, book_id, item) values ($1, $2, 'lecture')`,
  study_sessions: `insert into study_sessions (child_id, book_id, item, seconds)
                   values ($1, $2, 'lecture', 42)`,
};

type RecordTable = keyof typeof RECORDS;

const RECORD_TABLES = Object.keys(RECORDS) as RecordTable[];

/** An item of the book's unit, as the content import writes one. */
interface Item {
  unit: number;
  position: number;
  kind: string;
  parts: string[];
  sha256?: string;
}

// The tables of a book's units and items and of the children's study
// records, and the first book with content: the migration adds the subject
// music and the book 英皇乐理五级精讲 for 四年级 to 初二, teaching at 六年级
// (#20, AC1; data.md, 示例数据). A family, a child and an assignment of the
// previous version stay as they were, and the study records written after
// it go with the assignment, so taking a book back from a child, or
// deleting the child, deletes them (data.md, book_assignments). The
// previous version is migrated in full, its data migrations included, as
// every environment is before this one comes; then the database stops at
// this migration and runs the built data migrations.
describe(`migration ${TAG}`, () => {
  let client: Client;
  let database: StartedPostgreSqlContainer;
  const earlier = { familyId: '', childId: '' };
  const { rows, insertedId, failureOf, relationExists, newFamily } = migrationRows(() => client);

  /** Adds a child to the family in the format of this and the previous version. */
  const insertChild = (familyId: string) =>
    insertedId(
      `insert into children (id, family_id, nickname, account, account_lookup)
       values ($1, $2, 'nickname-ciphertext', 'account-ciphertext', $3)
       returning id`,
      [randomUUID(), familyId, randomBytes(32).toString('hex')],
    );

  /** Gives the family the book and assigns it to the child. */
  async function assign(familyId: string, childId: string, bookId: string): Promise<void> {
    await client.query('insert into family_books (family_id, book_id) values ($1, $2)', [
      familyId,
      bookId,
    ]);
    await client.query(
      'insert into book_assignments (child_id, family_id, book_id) values ($1, $2, $3)',
      [childId, familyId, bookId],
    );
  }

  /** Writes a record of the child on the book into each of the three record tables. */
  async function insertRecords(childId: string, bookId: string): Promise<void> {
    for (const table of RECORD_TABLES) {
      await client.query(RECORDS[table], [childId, bookId]);
    }
  }

  /** How many rows of the child each record table holds, in the order of RECORD_TABLES. */
  async function recordCounts(childId: string): Promise<number[]> {
    const counts: number[] = [];
    for (const table of RECORD_TABLES) {
      const [row] = await rows<{ count: string }>(
        `select count(*) as count from ${table} where child_id = $1`,
        [childId],
      );
      counts.push(Number(row?.count));
    }
    return counts;
  }

  /** A new child of a new family, who reads the book. */
  async function newReader(): Promise<string> {
    const familyId = await newFamily();
    const childId = await insertChild(familyId);
    await assign(familyId, childId, BOOK);
    return childId;
  }

  beforeAll(async () => {
    const started = await startDatabaseBefore(TAG);
    ({ database, client } = started);
    expect((await runBuiltDataMigrations(started.url)).exitCode).toBe(0);

    earlier.familyId = await newFamily();
    earlier.childId = await insertChild(earlier.familyId);
    await assign(earlier.familyId, earlier.childId, SAMPLE_BOOK);

    await migrateThrough(started.url, TAG);
    expect((await runBuiltDataMigrations(started.url)).exitCode).toBe(0);
  });

  afterAll(async () => {
    await client?.end();
    await database?.stop();
  });

  describe('the subject and the book', () => {
    it('adds the subject music after the others', async () => {
      expect(await rows('select id, name, position from subjects order by position')).toEqual([
        { id: 'chinese', name: '语文', position: 1 },
        { id: 'math', name: '数学', position: 2 },
        { id: 'english', name: '英语', position: 3 },
        { id: 'science', name: '科学', position: 4 },
        { id: 'coding', name: '编程', position: 5 },
        { id: 'music', name: '音乐', position: 6 },
      ]);
    });

    it('adds 英皇乐理五级精讲 for 四年级 to 初二, teaching at 六年级, active and without a cover', async () => {
      expect(
        await rows(
          `select id, title, min_grade_id, min_grade_level, max_grade_id, max_grade_level,
                  teaching_grade_id, teaching_grade_level, subject_id, status, replacement_id,
                  cover_type, cover_sha256
           from books where id = $1`,
          [BOOK],
        ),
      ).toEqual([
        {
          id: BOOK,
          title: '英皇乐理五级精讲',
          min_grade_id: 'grade-4',
          min_grade_level: 4,
          max_grade_id: 'grade-8',
          max_grade_level: 8,
          teaching_grade_id: 'grade-6',
          teaching_grade_level: 6,
          subject_id: 'music',
          status: 'active',
          replacement_id: null,
          cover_type: null,
          cover_sha256: null,
        },
      ]);
    });

    it('gives the book its intro, each number on the line of its measure word', async () => {
      const [book] = await rows<{ intro: string }>('select intro from books where id = $1', [BOOK]);

      expect(book?.intro.startsWith(`把英皇五级乐理考试的 24${NO_BREAK_SPACE}个考点`)).toBe(true);
      expect(book?.intro).toContain(`浓缩成 24${NO_BREAK_SPACE}个单元：`);
      expect(book?.intro.endsWith('每个单元先看一道讲题，再做三道真题改编的练习。')).toBe(true);
    });

    it('makes the book the newest in the library', async () => {
      const [newest] = await rows<{ id: string }>(
        'select id from books order by created_at desc, id limit 1',
      );

      expect(newest?.id).toBe(BOOK);
    });

    it('gives the book no units or items: they come with its content', async () => {
      expect(await rows('select * from lesson_units')).toEqual([]);
      expect(await rows('select * from lesson_items')).toEqual([]);
    });
  });

  it('keeps the family, the child and the assignment of the previous version, with no records', async () => {
    expect(
      await rows('select child_id, family_id, book_id from book_assignments where child_id = $1', [
        earlier.childId,
      ]),
    ).toEqual([{ child_id: earlier.childId, family_id: earlier.familyId, book_id: SAMPLE_BOOK }]);
    expect(await recordCounts(earlier.childId)).toEqual([0, 0, 0]);
  });

  it('adds the content migrations, every record table and the study time index, empty', async () => {
    for (const relation of [
      'lesson_units',
      'lesson_items',
      ...RECORD_TABLES,
      'content_migrations',
      'study_sessions_child_book_idx',
    ]) {
      expect(await relationExists(relation), relation).toBe(true);
    }
    expect(await rows('select * from content_migrations')).toEqual([]);
  });

  describe('the study records', () => {
    it('lets a child of the previous version have records of a book assigned before', async () => {
      await insertRecords(earlier.childId, SAMPLE_BOOK);

      expect(await recordCounts(earlier.childId)).toEqual([1, 1, 1]);
    });

    it.each(['right', 'wrong', 'none'])('takes the practice result %s', async (result) => {
      const childId = await newReader();

      expect(
        await failureOf(
          `insert into practice_results (child_id, book_id, item, part, result)
           values ($1, $2, 'practice-1', '1', $3)`,
          [childId, BOOK, result],
        ),
      ).toBeUndefined();
    });

    it.each(['', 'Right', 'skipped'])('rejects the practice result "%s"', async (result) => {
      const childId = await newReader();

      await expect(
        client.query(
          `insert into practice_results (child_id, book_id, item, part, result)
           values ($1, $2, 'practice-1', '1', $3)`,
          [childId, BOOK, result],
        ),
      ).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'practice_results_result_check',
      });
    });

    it('starts the study time at 0 seconds and rejects fewer', async () => {
      const childId = await newReader();

      const [session] = await rows<{ seconds: number }>(
        `insert into study_sessions (child_id, book_id, item) values ($1, $2, 'lecture')
         returning seconds`,
        [childId, BOOK],
      );

      expect(session?.seconds).toBe(0);
      await expect(
        client.query(
          `insert into study_sessions (child_id, book_id, item, seconds)
           values ($1, $2, 'lecture', -1)`,
          [childId, BOOK],
        ),
      ).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'study_sessions_seconds_check',
      });
    });

    it.each(RECORD_TABLES)(
      'rejects a record in %s of a book not assigned to the child',
      async (table) => {
        const childId = await newReader();

        await expect(client.query(RECORDS[table], [childId, SAMPLE_BOOK])).rejects.toMatchObject({
          code: FOREIGN_KEY_VIOLATION,
          constraint: `${table}_assignment_fk`,
        });
      },
    );

    it('deletes the records when the book is taken back from the child, and only theirs', async () => {
      const reader = await newReader();
      const other = await newReader();
      await insertRecords(reader, BOOK);
      await insertRecords(other, BOOK);

      await client.query('delete from book_assignments where child_id = $1 and book_id = $2', [
        reader,
        BOOK,
      ]);

      expect(await recordCounts(reader)).toEqual([0, 0, 0]);
      expect(await recordCounts(other)).toEqual([1, 1, 1]);
    });

    it('deletes the records with the child', async () => {
      const childId = await newReader();
      await insertRecords(childId, BOOK);

      await client.query('delete from children where id = $1', [childId]);

      expect(await recordCounts(childId)).toEqual([0, 0, 0]);
    });
  });

  describe('the units and items', () => {
    /** Writes a unit of the book with the number. */
    const insertUnit = (number: number) =>
      client.query(
        `insert into lesson_units (book_id, number, title) values ($1, $2, '判断拍号')`,
        [BOOK, number],
      );

    /** Writes the item; the SQLSTATE the database refuses it with, if it does. */
    const writeItem = ({ unit, position, kind, parts, sha256 = HASH }: Item) =>
      failureOf(
        `insert into lesson_items (book_id, name, unit, position, kind, parts, components, sha256)
         values ($1, $2, $3, $4, $5, $6, '{score}', $7)`,
        [BOOK, `item-${randomUUID()}`, unit, position, kind, parts, sha256],
      );

    it("takes a unit's lecture at position 0 and, after it, practices with their parts", async () => {
      await insertUnit(1);

      expect(await writeItem({ unit: 1, position: 0, kind: 'lecture', parts: [] })).toBeUndefined();
      expect(
        await writeItem({ unit: 1, position: 1, kind: 'practice', parts: ['1', '2'] }),
      ).toBeUndefined();
      expect(await writeItem({ unit: 1, position: 1, kind: 'practice', parts: ['1'] })).toBe(
        UNIQUE_VIOLATION,
      );
    });

    it.each<Item & { name: string }>([
      { name: 'a lecture after position 0', unit: 11, position: 1, kind: 'lecture', parts: [] },
      { name: 'a practice at position 0', unit: 12, position: 0, kind: 'practice', parts: ['1'] },
      { name: 'a lecture with parts', unit: 13, position: 0, kind: 'lecture', parts: ['1'] },
      { name: 'an item of another kind', unit: 14, position: 2, kind: 'quiz', parts: [] },
      { name: 'a position below 0', unit: 15, position: -1, kind: 'practice', parts: [] },
      {
        name: 'a hash that is not a SHA-256 in hexadecimal',
        unit: 16,
        position: 0,
        kind: 'lecture',
        parts: [],
        sha256: 'A'.repeat(64),
      },
    ])('rejects $name', async (item) => {
      await insertUnit(item.unit);

      expect(await writeItem(item)).toBe(CHECK_VIOLATION);
    });

    it('rejects an item of a unit the book does not have, and a unit numbered below 1', async () => {
      expect(await writeItem({ unit: 99, position: 0, kind: 'lecture', parts: [] })).toBe(
        FOREIGN_KEY_VIOLATION,
      );
      await expect(insertUnit(0)).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'lesson_units_number_check',
      });
    });

    it('deletes the items with their unit', async () => {
      await insertUnit(21);
      expect(
        await writeItem({ unit: 21, position: 0, kind: 'lecture', parts: [] }),
      ).toBeUndefined();

      await client.query('delete from lesson_units where book_id = $1 and number = 21', [BOOK]);

      expect(
        await rows('select name from lesson_items where book_id = $1 and unit = 21', [BOOK]),
      ).toEqual([]);
    });
  });
});
