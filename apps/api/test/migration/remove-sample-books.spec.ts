import { randomBytes, randomUUID } from 'node:crypto';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Client } from 'pg';
import { migrateThrough, migrationRows, startDatabaseBefore } from '../support/migrations.js';
import { SAMPLE_BOOK_IDS } from '../support/sample-books.js';

const TAG = '0011_remove_sample_books';
const OFFICIAL_BOOK = 'abrsm-theory-grade-5';
const SAMPLE_ACTIVE = 'carrot-counting';
const SAMPLE_INACTIVE = 'bunny-counts';
const SAMPLE_GATED = 'pizza-fractions';
const HASH = 'a'.repeat(64);

interface BookDependents {
  readonly familyId: string;
  readonly childId: string;
  readonly parentId: string;
  readonly keyId: string;
  readonly noticeId: string;
  readonly keyMessageId: string;
}

// Removes the 31 sample books originally seeded by 0002_library_and_books.sql
// (#36; data.md, 预置与示例数据) along with any staging-like dependent rows
// referencing them, while preserving abrsm-theory-grade-5, all of its
// dependent rows, all 13 grades, and all 6 subjects intact.
describe(`migration ${TAG}`, () => {
  let database: StartedPostgreSqlContainer;
  let client: Client;
  let official: BookDependents;
  let beforeBookIds: string[];
  const { rows, insertedId, newParent, newFamily } = migrationRows(() => client);

  const insertChild = (familyId: string) =>
    insertedId(
      `insert into children (id, family_id, nickname, account, account_lookup)
       values ($1, $2, 'nickname-ciphertext', 'account-ciphertext', $3)
       returning id`,
      [randomUUID(), familyId, randomBytes(32).toString('hex')],
    );

  /** Seeds every kind of book-referencing row for one book and returns their ids. */
  async function seedBookDependents(bookId: string): Promise<BookDependents> {
    const parentId = await newParent();
    const familyId = await newFamily();
    await client.query(
      `insert into family_members (family_id, parent_id, role) values ($1, $2, 'admin')`,
      [familyId, parentId],
    );
    const childId = await insertChild(familyId);

    await client.query('insert into family_books (family_id, book_id) values ($1, $2)', [
      familyId,
      bookId,
    ]);
    await client.query(
      'insert into book_assignments (child_id, family_id, book_id) values ($1, $2, $3)',
      [childId, familyId, bookId],
    );
    await client.query(
      `insert into practice_results (child_id, book_id, item, part, result)
       values ($1, $2, 'practice-1', '(a)', 'right')`,
      [childId, bookId],
    );
    await client.query(
      `insert into lecture_views (child_id, book_id, item) values ($1, $2, 'lecture-1')`,
      [childId, bookId],
    );
    await client.query(
      `insert into study_sessions (child_id, book_id, item, seconds) values ($1, $2, 'lecture-1', 60)`,
      [childId, bookId],
    );
    await client.query(
      `insert into family_book_unlocks (family_id, book_id, status) values ($1, $2, 'active')`,
      [familyId, bookId],
    );
    const keyId = await insertedId(
      `insert into unlock_keys (book_id, batch_id, delivered_to_parent_id, status)
       values ($1, 'batch-0011', $2, 'available') returning id`,
      [bookId, parentId],
    );
    const noticeId = await insertedId(
      `insert into inbox_messages (parent_id, kind, title, body, book_id)
       values ($1, 'notice', '书本通知', '与书本相关的系统通知。', $2) returning id`,
      [parentId, bookId],
    );
    // Intentionally leave inbox_messages.book_id null to verify deletion via unlock_key_id too.
    const keyMessageId = await insertedId(
      `insert into inbox_messages (parent_id, kind, title, body, unlock_key_id)
       values ($1, 'unlock_key', '解锁钥匙', '点击卡片解锁。', $2) returning id`,
      [parentId, keyId],
    );
    await client.query(
      `insert into lesson_units (book_id, number, title, free)
       values ($1, 1, '第一单元', true), ($1, 2, '第二单元', false)`,
      [bookId],
    );
    await client.query(
      `insert into lesson_items (book_id, name, unit, position, kind, parts, components, sha256)
       values
         ($1, 'lecture-1', 1, 0, 'lecture', '{}', '{score}', $2),
         ($1, 'practice-1', 2, 1, 'practice', array['(a)'], '{score}', $2)`,
      [bookId, HASH],
    );

    return { familyId, childId, parentId, keyId, noticeId, keyMessageId };
  }

  /** Counts rows matching `book_id = ANY($1)` in a table. */
  async function countForBooks(table: string, bookIds: readonly string[]): Promise<number> {
    const [row] = await rows<{ count: number }>(
      `select count(*)::int as count from ${table} where book_id = any($1::text[])`,
      [bookIds],
    );
    return row?.count ?? -1;
  }

  beforeAll(async () => {
    const started = await startDatabaseBefore(TAG);
    ({ database, client } = started);

    beforeBookIds = (await rows<{ id: string }>('select id from books order by id')).map(
      ({ id }) => id,
    );

    // Seed realistic staging-like dependent rows on multiple sample books
    // (including both sides of bunny-counts -> carrot-counting replacement_id)
    // and on the official book that must survive untouched.
    await seedBookDependents(SAMPLE_ACTIVE);
    await seedBookDependents(SAMPLE_INACTIVE);
    await seedBookDependents(SAMPLE_GATED);
    official = await seedBookDependents(OFFICIAL_BOOK);

    await migrateThrough(started.url, TAG);
  });

  afterAll(async () => {
    await client?.end();
    await database?.stop();
  });

  it('saw all 31 sample books and abrsm-theory-grade-5 before running', () => {
    expect(beforeBookIds).toEqual([...SAMPLE_BOOK_IDS, OFFICIAL_BOOK].sort());
  });

  it('removes all 31 sample books and leaves only abrsm-theory-grade-5 in books', async () => {
    expect(await rows<{ id: string }>('select id from books order by id')).toEqual([
      { id: OFFICIAL_BOOK },
    ]);
  });

  it('removes all dependent rows referencing any of the 31 sample books', async () => {
    for (const table of [
      'family_books',
      'book_assignments',
      'practice_results',
      'lecture_views',
      'study_sessions',
      'family_book_unlocks',
      'unlock_keys',
      'inbox_messages',
      'lesson_units',
      'lesson_items',
    ]) {
      expect(await countForBooks(table, SAMPLE_BOOK_IDS), table).toBe(0);
    }

    // Even inbox_messages with book_id = NULL linked to a sample book's unlock key are gone.
    expect(await rows<{ id: string }>('select id from inbox_messages order by id')).toEqual(
      [official.noticeId, official.keyMessageId].sort().map((id) => ({ id })),
    );
  });

  it('keeps abrsm-theory-grade-5 and all of its dependent rows intact', async () => {
    expect(
      await rows('select family_id, book_id from family_books where book_id = $1', [OFFICIAL_BOOK]),
    ).toEqual([{ family_id: official.familyId, book_id: OFFICIAL_BOOK }]);

    expect(
      await rows('select child_id, family_id, book_id from book_assignments where book_id = $1', [
        OFFICIAL_BOOK,
      ]),
    ).toEqual([
      { child_id: official.childId, family_id: official.familyId, book_id: OFFICIAL_BOOK },
    ]);

    expect(
      await rows('select item, part, result from practice_results where book_id = $1', [
        OFFICIAL_BOOK,
      ]),
    ).toEqual([{ item: 'practice-1', part: '(a)', result: 'right' }]);

    expect(
      await rows('select item from lecture_views where book_id = $1', [OFFICIAL_BOOK]),
    ).toEqual([{ item: 'lecture-1' }]);

    expect(
      await rows('select item, seconds from study_sessions where book_id = $1', [OFFICIAL_BOOK]),
    ).toEqual([{ item: 'lecture-1', seconds: 60 }]);

    expect(
      await rows('select family_id, status from family_book_unlocks where book_id = $1', [
        OFFICIAL_BOOK,
      ]),
    ).toEqual([{ family_id: official.familyId, status: 'active' }]);

    expect(
      await rows('select id, status from unlock_keys where book_id = $1', [OFFICIAL_BOOK]),
    ).toEqual([{ id: official.keyId, status: 'available' }]);

    expect(
      await rows('select id, kind from inbox_messages where parent_id = $1 order by kind', [
        official.parentId,
      ]),
    ).toEqual([
      { id: official.noticeId, kind: 'notice' },
      { id: official.keyMessageId, kind: 'unlock_key' },
    ]);

    expect(
      await rows(
        'select number, title, free from lesson_units where book_id = $1 order by number',
        [OFFICIAL_BOOK],
      ),
    ).toEqual([
      { number: 1, title: '第一单元', free: true },
      { number: 2, title: '第二单元', free: false },
    ]);

    expect(
      await rows(
        'select name, unit, position, kind from lesson_items where book_id = $1 order by unit, position',
        [OFFICIAL_BOOK],
      ),
    ).toEqual([
      { name: 'lecture-1', unit: 1, position: 0, kind: 'lecture' },
      { name: 'practice-1', unit: 2, position: 1, kind: 'practice' },
    ]);
  });

  it('keeps all 13 grades and 6 subjects intact', async () => {
    const grades = await rows<{ id: string }>('select id from grades order by position');
    const subjects = await rows<{ id: string }>('select id from subjects order by position');

    expect(grades).toHaveLength(13);
    expect(subjects.map(({ id }) => id)).toEqual([
      'chinese',
      'math',
      'english',
      'science',
      'coding',
      'music',
    ]);
  });
});
