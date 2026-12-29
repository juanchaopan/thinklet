import { randomBytes, randomUUID } from 'node:crypto';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Client } from 'pg';
import { migrateThrough, migrationRows, startDatabaseBefore } from '../support/migrations.js';

const TAG = '0013_launch_thinking_adventure_grade_6';
const MUSIC_BOOK = 'abrsm-theory-grade-5';
const LOGIC_BOOK = 'thinking-adventure-grade-6';
const PREVIOUS_INTRO =
  '围绕数论整除、短除模型、位值推理、算式巧算、字母化简、方程换元与分情况讨论等主题，用动态直观的图形推演和递进练习，帮孩子一步步建立清晰的逻辑思维能力。';
const LAUNCH_INTRO =
  '涵盖数论与因数、位值巧算、循环小数、绝对值、字母式与方程不等式、新定义、列表与流程图建模、比例与面积比、数轴动点及线角动态几何等 24 个专题。通过动态图形推演与分层练习，帮孩子一步步建立清晰的逻辑思维。';
const DISALLOWED_INTRO_TERMS = [
  '语文',
  '数学',
  '英语',
  '奥数',
  '学而思',
  '高思',
  '猿辅导',
  '作业帮',
  '新东方',
  '希望杯',
  '华杯赛',
  '迎春杯',
];
const PREVIOUS_UPDATED_AT = new Date('2026-12-01T00:00:00.000Z');
const HASH = 'c'.repeat(64);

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
  readonly updated_at: Date;
}

// Activates thinking-adventure-grade-6 and updates its launch introduction and
// updated_at timestamp while leaving its grade/subject fields and
// abrsm-theory-grade-5 (with all dependent rows) untouched.
describe(`migration ${TAG}`, () => {
  let database: StartedPostgreSqlContainer;
  let databaseUrl: string;
  let client: Client;
  let beforeLogicBook: BookRow | undefined;
  let beforeMusicBook: BookRow | undefined;
  let familyId: string;
  let childId: string;
  const { rows, insertedId, newParent, newFamily } = migrationRows(() => client);

  const selectBook = async (id: string): Promise<BookRow | undefined> => {
    const [book] = await rows<BookRow>(
      `select id, title, intro, min_grade_id, min_grade_level, max_grade_id, max_grade_level,
              teaching_grade_id, teaching_grade_level, subject_id, status, replacement_id,
              cover_type, cover_sha256, updated_at
       from books
       where id = $1`,
      [id],
    );
    return book;
  };

  beforeAll(async () => {
    const started = await startDatabaseBefore(TAG);
    ({ database, client, url: databaseUrl } = started);

    await client.query('update books set updated_at = $2 where id = $1', [
      LOGIC_BOOK,
      PREVIOUS_UPDATED_AT,
    ]);
    beforeLogicBook = await selectBook(LOGIC_BOOK);
    beforeMusicBook = await selectBook(MUSIC_BOOK);

    // Seed dependent rows on abrsm-theory-grade-5 to confirm the migration
    // leaves the other official book and its family/lesson rows untouched.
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

  it('saw thinking-adventure-grade-6 as inactive with the previous intro before running', () => {
    expect(beforeLogicBook).toMatchObject({
      id: LOGIC_BOOK,
      status: 'inactive',
      intro: PREVIOUS_INTRO,
    });
  });

  it('activates thinking-adventure-grade-6 with its compliant launch intro and preserves grade/subject fields', async () => {
    const book = await selectBook(LOGIC_BOOK);

    expect(book).toBeDefined();
    expect(book).toMatchObject({
      id: LOGIC_BOOK,
      title: '思维探险六级',
      intro: LAUNCH_INTRO,
      min_grade_id: 'grade-5',
      min_grade_level: 5,
      max_grade_id: 'grade-7',
      max_grade_level: 7,
      teaching_grade_id: 'grade-6',
      teaching_grade_level: 6,
      subject_id: 'logic-thinking',
      status: 'active',
      replacement_id: null,
      cover_type: null,
      cover_sha256: null,
    });
    expect(book?.updated_at).toBeInstanceOf(Date);
    expect(Number.isNaN(book?.updated_at.getTime())).toBe(false);
    expect(book?.updated_at.getTime()).toBeGreaterThan(PREVIOUS_UPDATED_AT.getTime());
    for (const term of DISALLOWED_INTRO_TERMS) {
      expect(book?.intro).not.toContain(term);
    }
  });

  it('leaves abrsm-theory-grade-5 and all of its dependent rows untouched', async () => {
    expect(await selectBook(MUSIC_BOOK)).toEqual(beforeMusicBook);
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
  });

  it('is idempotent when migrate runs again', async () => {
    const booksBefore = await rows<BookRow>(
      `select id, title, intro, min_grade_id, min_grade_level, max_grade_id, max_grade_level,
              teaching_grade_id, teaching_grade_level, subject_id, status, replacement_id,
              cover_type, cover_sha256, updated_at
       from books
       order by id`,
    );

    await migrateThrough(databaseUrl, TAG);

    expect(
      await rows<BookRow>(
        `select id, title, intro, min_grade_id, min_grade_level, max_grade_id, max_grade_level,
                teaching_grade_id, teaching_grade_level, subject_id, status, replacement_id,
                cover_type, cover_sha256, updated_at
         from books
         order by id`,
      ),
    ).toEqual(booksBefore);
  });
});
