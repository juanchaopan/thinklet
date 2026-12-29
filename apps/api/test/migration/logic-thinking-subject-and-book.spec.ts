import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Client } from 'pg';
import {
  expectedBookDependents,
  migrateThrough,
  migrationRows,
  readBookDependents,
  seedBookDependents,
  startDatabaseBefore,
  type MigrationBookRow,
  type SeededBookDependents,
} from '../support/migrations.js';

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
  let seeded: SeededBookDependents;
  const { rows } = migrationRows(() => client);

  beforeAll(async () => {
    const started = await startDatabaseBefore(TAG);
    ({ database, client, url: databaseUrl } = started);

    beforeSubjects = await rows<SubjectRow>(
      'select id, name, position from subjects order by position',
    );
    beforeBookIds = (await rows<{ id: string }>('select id from books order by id')).map(
      ({ id }) => id,
    );

    seeded = await seedBookDependents(client, MUSIC_BOOK, HASH);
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
    const [book] = await rows<MigrationBookRow>(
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
    expect(await readBookDependents(client, MUSIC_BOOK)).toEqual(
      expectedBookDependents(MUSIC_BOOK, seeded),
    );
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
