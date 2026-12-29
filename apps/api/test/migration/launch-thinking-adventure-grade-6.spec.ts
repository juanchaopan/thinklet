import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Client } from 'pg';
import {
  expectedBookDependents,
  migrateThrough,
  migrationRows,
  readBookDependents,
  seedBookDependents,
  startDatabaseBefore,
  stopDatabaseBefore,
  type MigrationBookRow,
  type SeededBookDependents,
} from '../support/migrations.js';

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
const LOGIC_COVER_HASH = 'd'.repeat(64);
const LOGIC_ITEM_HASH = 'e'.repeat(64);
const BOOK_COLUMNS = `id, title, intro, min_grade_id, min_grade_level, max_grade_id, max_grade_level,
  teaching_grade_id, teaching_grade_level, subject_id, status, replacement_id,
  cover_type, cover_sha256, created_at, updated_at`;

interface BookRow extends MigrationBookRow {
  readonly created_at: Date;
  readonly updated_at: Date;
}

// Activates thinking-adventure-grade-6 and updates its launch introduction,
// created_at ordering, and updated_at timestamp while preserving its pre-launch
// cover/lesson content, grade/subject fields, and abrsm-theory-grade-5 (with
// all dependent rows).
describe(`migration ${TAG}`, () => {
  let database: StartedPostgreSqlContainer;
  let databaseUrl: string;
  let client: Client;
  let beforeLogicBook: BookRow | undefined;
  let beforeMusicBook: BookRow | undefined;
  let seeded: SeededBookDependents;
  const { rows } = migrationRows(() => client);

  const selectBook = async (id: string): Promise<BookRow | undefined> => {
    const [book] = await rows<BookRow>(`select ${BOOK_COLUMNS} from books where id = $1`, [id]);
    return book;
  };

  const selectAllBooks = (): Promise<BookRow[]> =>
    rows<BookRow>(`select ${BOOK_COLUMNS} from books order by id`);

  beforeAll(async () => {
    const started = await startDatabaseBefore(TAG);
    ({ database, client, url: databaseUrl } = started);

    await client.query(
      'update books set cover_type = $2, cover_sha256 = $3, updated_at = $4 where id = $1',
      [LOGIC_BOOK, 'webp', LOGIC_COVER_HASH, PREVIOUS_UPDATED_AT],
    );
    await client.query(
      `insert into lesson_units (book_id, number, title, free) values ($1, 1, '数论与因数', true)`,
      [LOGIC_BOOK],
    );
    await client.query(
      `insert into lesson_items (book_id, name, unit, position, kind, parts, components, sha256)
       values ($1, 'u01-lecture', 1, 0, 'lecture', '{}', '{expr-canvas}', $2)`,
      [LOGIC_BOOK, LOGIC_ITEM_HASH],
    );
    beforeLogicBook = await selectBook(LOGIC_BOOK);
    beforeMusicBook = await selectBook(MUSIC_BOOK);

    seeded = await seedBookDependents(client, MUSIC_BOOK, HASH);
    await migrateThrough(databaseUrl, TAG);
  });

  afterAll(() => stopDatabaseBefore(client, database));

  it('saw thinking-adventure-grade-6 as inactive with the previous intro before running', () => {
    expect(beforeLogicBook).toMatchObject({
      id: LOGIC_BOOK,
      status: 'inactive',
      intro: PREVIOUS_INTRO,
      cover_type: 'webp',
      cover_sha256: LOGIC_COVER_HASH,
    });
  });

  it('activates thinking-adventure-grade-6 with its compliant launch intro and newest created_at', async () => {
    const [book, musicBook] = await Promise.all([selectBook(LOGIC_BOOK), selectBook(MUSIC_BOOK)]);
    if (!book || !musicBook) {
      throw new Error('Expected official books to exist after migration');
    }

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
      cover_type: 'webp',
      cover_sha256: LOGIC_COVER_HASH,
    });
    expect(book.created_at).toBeInstanceOf(Date);
    expect(Number.isNaN(book.created_at.getTime())).toBe(false);
    expect(book.created_at.getTime()).toBeGreaterThan(musicBook.created_at.getTime());
    expect(book.updated_at).toBeInstanceOf(Date);
    expect(Number.isNaN(book.updated_at.getTime())).toBe(false);
    expect(book.updated_at.getTime()).toBeGreaterThan(PREVIOUS_UPDATED_AT.getTime());
    for (const term of DISALLOWED_INTRO_TERMS) {
      expect(book.intro).not.toContain(term);
    }
  });

  it('preserves pre-launch lesson units and items on thinking-adventure-grade-6', async () => {
    expect(
      await rows(
        'select number, title, free from lesson_units where book_id = $1 order by number',
        [LOGIC_BOOK],
      ),
    ).toEqual([{ number: 1, title: '数论与因数', free: true }]);
    expect(
      await rows(
        'select name, unit, position, kind, sha256 from lesson_items where book_id = $1 order by position',
        [LOGIC_BOOK],
      ),
    ).toEqual([
      {
        name: 'u01-lecture',
        unit: 1,
        position: 0,
        kind: 'lecture',
        sha256: LOGIC_ITEM_HASH,
      },
    ]);
  });

  it('leaves abrsm-theory-grade-5 and all of its dependent rows untouched', async () => {
    expect(await selectBook(MUSIC_BOOK)).toEqual(beforeMusicBook);
    expect(await readBookDependents(client, MUSIC_BOOK)).toEqual(
      expectedBookDependents(MUSIC_BOOK, seeded),
    );
  });

  it('is idempotent when migrate runs again', async () => {
    const booksBefore = await selectAllBooks();

    await migrateThrough(databaseUrl, TAG);

    expect(await selectAllBooks()).toEqual(booksBefore);
  });
});
