import { randomBytes, randomUUID } from 'node:crypto';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Client } from 'pg';
import { migrateThrough, migrationRows, startDatabaseBefore } from '../support/migrations.js';

const TAG = '0012_logic_thinking_subject_and_book';
const MUSIC_BOOK = 'abrsm-theory-grade-5';
const LOGIC_BOOK = 'thinking-adventure-grade-6';
const EXPECTED_INTRO =
  '围绕数论整除、短除模型、位值推理、算式巧算、字母化简、方程换元与分情况讨论等主题，用动态直观的图形推演和递进练习，帮孩子一步步建立清晰的逻辑思维能力。';
const HASH = 'b'.repeat(64);

interface SubjectRow {
  readonly id: string;
  readonly name: string;
  readonly position: number;
}

interface BookRow {
  readonly id: string;
  readonly title: string;
  readonly intro: string;
  readonly min_grade_id: string;
  readonly min_grade_level: number;
  readonly max_grade_id: string;
  readonly max_grade_level: number;
  readonly teaching_grade_id: string;
  readonly teaching_grade_level: number;
  readonly subject_id: string;
  readonly status: string;
  readonly replacement_id: string | null;
  readonly cover_type: string | null;
  readonly cover_sha256: string | null;
}

// Replaces unused core subjects (chinese, math, english) with logic-thinking
// at position 1, renumbers music/science/coding to 2..4, and inserts the
// inactive book thinking-adventure-grade-6 while preserving
// abrsm-theory-grade-5 and all of its dependent rows.
describe(`migration ${TAG}`, () => {
  let database: StartedPostgreSqlContainer;
  let databaseUrl: string;
  let client: Client;
  let beforeSubjects: SubjectRow[];
  let beforeBookIds: string[];
  let familyId: string;
  let childId: string;
  const { rows, insertedId, newParent, newFamily } = migrationRows(() => client);

  beforeAll(async () => {
    const started = await startDatabaseBefore(TAG);
    ({ database, client, url: databaseUrl } = started);

    beforeSubjects = await rows<SubjectRow>(
      'select id, name, position from subjects order by position',
    );
    beforeBookIds = (await rows<{ id: string }>('select id from books order by id')).map(
      ({ id }) => id,
    );

    // Seed dependent rows on abrsm-theory-grade-5 to confirm the migration
    // leaves the existing official book and its data untouched.
    const parentId = await newParent();
    familyId = await newFamily();
    await client.query(
      `insert into family_members (family_id, parent_id, role) values ($1, $2, 'admin')`,
      [familyId, parentId],
    );
    childId = await insertedId(
      `insert into children (id, family_id, nickname, account, account_lookup)
       values ($1, $2, 'nickname-ciphertext', 'account-ciphertext', $3)
       returning id`,
      [randomUUID(), familyId, randomBytes(32).toString('hex')],
    );
    await client.query('insert into family_books (family_id, book_id) values ($1, $2)', [
      familyId,
      MUSIC_BOOK,
    ]);
    await client.query(
      'insert into book_assignments (child_id, family_id, book_id) values ($1, $2, $3)',
      [childId, familyId, MUSIC_BOOK],
    );
    await client.query(
      `insert into lesson_units (book_id, number, title, free) values ($1, 1, '第一单元', true)`,
      [MUSIC_BOOK],
    );
    await client.query(
      `insert into lesson_items (book_id, name, unit, position, kind, parts, components, sha256)
       values ($1, 'lecture-1', 1, 0, 'lecture', '{}', '{score}', $2)`,
      [MUSIC_BOOK, HASH],
    );

    await migrateThrough(databaseUrl, TAG);
  });

  afterAll(async () => {
    await client?.end();
    await database?.stop();
  });

  it('saw the 6 previous subjects and only abrsm-theory-grade-5 before running', () => {
    expect(beforeSubjects.map(({ id }) => id)).toEqual([
      'chinese',
      'math',
      'english',
      'science',
      'coding',
      'music',
    ]);
    expect(beforeBookIds).toEqual([MUSIC_BOOK]);
  });

  it('leaves exactly 4 subjects ordered by position with logic-thinking first', async () => {
    expect(
      await rows<SubjectRow>('select id, name, position from subjects order by position'),
    ).toEqual([
      { id: 'logic-thinking', name: '逻辑思维', position: 1 },
      { id: 'music', name: '音乐', position: 2 },
      { id: 'science', name: '科学', position: 3 },
      { id: 'coding', name: '编程', position: 4 },
    ]);
  });

  it('inserts thinking-adventure-grade-6 as inactive with the configured grades and subject', async () => {
    const [book] = await rows<BookRow>(
      `select id, title, intro, min_grade_id, min_grade_level, max_grade_id, max_grade_level,
              teaching_grade_id, teaching_grade_level, subject_id, status, replacement_id,
              cover_type, cover_sha256
       from books
       where id = $1`,
      [LOGIC_BOOK],
    );

    expect(book).toEqual({
      id: LOGIC_BOOK,
      title: '思维探险六级',
      intro: EXPECTED_INTRO,
      min_grade_id: 'grade-5',
      min_grade_level: 5,
      max_grade_id: 'grade-7',
      max_grade_level: 7,
      teaching_grade_id: 'grade-6',
      teaching_grade_level: 6,
      subject_id: 'logic-thinking',
      status: 'inactive',
      replacement_id: null,
      cover_type: null,
      cover_sha256: null,
    });
  });

  it('keeps abrsm-theory-grade-5, its dependent rows and all 13 grades untouched', async () => {
    expect(await rows<{ id: string }>('select id from books order by id')).toEqual([
      { id: MUSIC_BOOK },
      { id: LOGIC_BOOK },
    ]);
    expect(
      await rows('select family_id, book_id from family_books where book_id = $1', [MUSIC_BOOK]),
    ).toEqual([{ family_id: familyId, book_id: MUSIC_BOOK }]);
    expect(
      await rows('select child_id, family_id, book_id from book_assignments where book_id = $1', [
        MUSIC_BOOK,
      ]),
    ).toEqual([{ child_id: childId, family_id: familyId, book_id: MUSIC_BOOK }]);
    expect(
      await rows('select number, title from lesson_units where book_id = $1', [MUSIC_BOOK]),
    ).toEqual([{ number: 1, title: '第一单元' }]);
    expect(await rows('select name from lesson_items where book_id = $1', [MUSIC_BOOK])).toEqual([
      { name: 'lecture-1' },
    ]);
    expect(await rows('select id from grades order by position')).toHaveLength(13);
  });

  it('is idempotent when migrate runs again', async () => {
    const subjectsBefore = await rows<SubjectRow>(
      'select id, name, position from subjects order by position',
    );
    const booksBefore = await rows<{ id: string }>('select id from books order by id');

    await migrateThrough(databaseUrl, TAG);

    expect(
      await rows<SubjectRow>('select id, name, position from subjects order by position'),
    ).toEqual(subjectsBefore);
    expect(await rows<{ id: string }>('select id from books order by id')).toEqual(booksBefore);
  });
});
