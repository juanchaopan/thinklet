import { randomUUID } from 'node:crypto';
import type { RecordsItemsPayload } from '@thinklet/contracts';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import {
  migrate,
  recordsEnvironment,
  runBuiltRecords,
  startDatabase,
} from '../support/containers.js';
import { query } from '../support/database.js';

const BOOK_ID = 'abrsm-theory-grade-5';

interface AuditRow {
  actor_kind: string;
  actor_id: string | null;
  action: string;
  target_kind: string;
  target_id: string;
  family_id: string | null;
  details: Record<string, unknown>;
}

function makePayload(rhythmParts: string[]): RecordsItemsPayload {
  // `abrsm-theory-grade-5` teaches at `grade-6`; `narrow-practice` covers grade-1..grade-3.
  return {
    workflows: {
      'sample-lecture': { from: 'grade-4', to: 'grade-8' },
      'narrow-practice': { from: 'grade-1', to: 'grade-3' },
    },
    books: [
      {
        id: BOOK_ID,
        items: [
          { name: 'rhythm-intro', kind: 'lecture', workflow: 'sample-lecture' },
          {
            name: 'rhythm-practice-1',
            kind: 'practice',
            workflow: 'narrow-practice',
            parts: rhythmParts,
          },
        ],
      },
    ],
  };
}

describe('records command (check and delete)', () => {
  let database: StartedPostgreSqlContainer | undefined;
  let databaseUrl: string;

  async function seedTwoReaders(): Promise<[string, string]> {
    const familyId = randomUUID();
    const childOne = randomUUID();
    const childTwo = randomUUID();
    const code = randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
    await query(
      databaseUrl,
      `insert into families (id, name, timezone, code) values ($1, 'Records Family', 'UTC', $2)`,
      [familyId, code],
    );
    await query(
      databaseUrl,
      `insert into children (id, family_id, nickname, account, account_lookup) values
       ($1, $3, 'k1.iv.n1.tag', 'k1.iv.a1.tag', $4),
       ($2, $3, 'k1.iv.n2.tag', 'k1.iv.a2.tag', $5)`,
      [childOne, childTwo, familyId, randomUUID(), randomUUID()],
    );
    await query(databaseUrl, `insert into family_books (family_id, book_id) values ($1, $2)`, [
      familyId,
      BOOK_ID,
    ]);
    await query(
      databaseUrl,
      `insert into book_assignments (child_id, family_id, book_id) values
       ($1, $3, $4), ($2, $3, $4)`,
      [childOne, childTwo, familyId, BOOK_ID],
    );
    return [childOne, childTwo];
  }

  async function seedStudyRecords(): Promise<{ childOne: string; childTwo: string }> {
    const [childOne, childTwo] = await seedTwoReaders();

    // Kept items and parts (`rhythm-intro` and `rhythm-practice-1` part `(a)`).
    await query(
      databaseUrl,
      `insert into lecture_views (child_id, book_id, item) values ($1, $2, 'rhythm-intro')`,
      [childOne, BOOK_ID],
    );
    await query(
      databaseUrl,
      `insert into study_sessions (child_id, book_id, item, seconds) values
       ($1, $2, 'rhythm-intro', 45),
       ($1, $2, 'rhythm-practice-1', 30)`,
      [childOne, BOOK_ID],
    );
    await query(
      databaseUrl,
      `insert into practice_results (child_id, book_id, item, part, result) values
       ($1, $2, 'rhythm-practice-1', '(a)', 'right')`,
      [childOne, BOOK_ID],
    );

    // Removed part `(b)` of kept practice `rhythm-practice-1` (2 children).
    await query(
      databaseUrl,
      `insert into practice_results (child_id, book_id, item, part, result) values
       ($1, $3, 'rhythm-practice-1', '(b)', 'right'),
       ($2, $3, 'rhythm-practice-1', '(b)', 'wrong')`,
      [childOne, childTwo, BOOK_ID],
    );

    // Removed whole lecture `pitch-intro` (childOne in both tables, childTwo in study_sessions -> 2 distinct children).
    await query(
      databaseUrl,
      `insert into lecture_views (child_id, book_id, item) values ($1, $2, 'pitch-intro')`,
      [childOne, BOOK_ID],
    );
    await query(
      databaseUrl,
      `insert into study_sessions (child_id, book_id, item, seconds) values
       ($1, $3, 'pitch-intro', 25),
       ($2, $3, 'pitch-intro', 12)`,
      [childOne, childTwo, BOOK_ID],
    );

    // Removed whole practice `pitch-practice-1` (1 child).
    await query(
      databaseUrl,
      `insert into practice_results (child_id, book_id, item, part, result) values
       ($1, $2, 'pitch-practice-1', '(a)', 'wrong')`,
      [childTwo, BOOK_ID],
    );

    return { childOne, childTwo };
  }

  beforeAll(async () => {
    database = await startDatabase();
    databaseUrl = database.getConnectionUri();
    await migrate(databaseUrl);
  });

  afterAll(async () => {
    await database?.stop();
  });

  it('passes check with non-fatal workflow grade hints when no records are orphaned (AC3)', async () => {
    const run = await runBuiltRecords(
      'check',
      recordsEnvironment(databaseUrl, JSON.stringify(makePayload(['(a)', '(b)']))),
    );

    expect(run.exitCode).toBe(0);
    expect(run.output).toContain('narrow-practice');
    expect(run.output).toContain('不包括书的教学年级 grade-6');
  });

  it('lists missing items and parts on check, then deletes only those records and writes audit events', async () => {
    const { childOne } = await seedStudyRecords();
    const env = recordsEnvironment(databaseUrl, JSON.stringify(makePayload(['(a)'])));

    // 1. `check` fails non-zero, reports missing items/parts with distinct child counts AND grade hints.
    const checkFail = await runBuiltRecords('check', env);
    expect(checkFail.exitCode).toBe(1);
    expect(checkFail.output).toContain('不包括书的教学年级 grade-6');
    expect(checkFail.output).toMatch(/pitch-intro.*2 个孩子/);
    expect(checkFail.output).toMatch(/pitch-practice-1.*1 个孩子/);
    expect(checkFail.output).toMatch(/rhythm-practice-1 的小题 \(b\).*2 个孩子/);

    // 2. `delete` removes only orphaned records in a transaction and logs `lesson.records_deleted`.
    const deleted = await runBuiltRecords('delete', env);
    expect(deleted.exitCode).toBe(0);
    expect(deleted.output).toContain('3 item(s)');

    // Kept records are untouched.
    expect(
      await query<{ item: string; part: string }>(
        databaseUrl,
        'select item, part from practice_results order by item, part',
      ),
    ).toEqual([{ item: 'rhythm-practice-1', part: '(a)' }]);
    expect(
      await query<{ child_id: string; item: string }>(
        databaseUrl,
        'select child_id, item from lecture_views order by item',
      ),
    ).toEqual([{ child_id: childOne, item: 'rhythm-intro' }]);
    expect(
      await query<{ child_id: string; item: string }>(
        databaseUrl,
        'select child_id, item from study_sessions order by item',
      ),
    ).toEqual([
      { child_id: childOne, item: 'rhythm-intro' },
      { child_id: childOne, item: 'rhythm-practice-1' },
    ]);

    // Audit events match `.docs/design/data.md`: whole items omit `parts`, part-only deletions include `parts`.
    const audits = await query<AuditRow>(
      databaseUrl,
      `select actor_kind, actor_id, action, target_kind, target_id, family_id, details
       from audit_events
       where action = 'lesson.records_deleted'
       order by target_id`,
    );
    expect(audits).toEqual([
      {
        actor_kind: 'system',
        actor_id: null,
        action: 'lesson.records_deleted',
        target_kind: 'item',
        target_id: `${BOOK_ID}/pitch-intro`,
        family_id: null,
        details: { children: 2 },
      },
      {
        actor_kind: 'system',
        actor_id: null,
        action: 'lesson.records_deleted',
        target_kind: 'item',
        target_id: `${BOOK_ID}/pitch-practice-1`,
        family_id: null,
        details: { children: 1 },
      },
      {
        actor_kind: 'system',
        actor_id: null,
        action: 'lesson.records_deleted',
        target_kind: 'item',
        target_id: `${BOOK_ID}/rhythm-practice-1`,
        family_id: null,
        details: { parts: ['(b)'], children: 2 },
      },
    ]);

    // 3. Re-running `check` passes, and re-running `delete` is a clean no-op with no extra audit rows.
    expect((await runBuiltRecords('check', env)).exitCode).toBe(0);
    expect((await runBuiltRecords('delete', env)).exitCode).toBe(0);
    expect(
      await query<{ total: string }>(
        databaseUrl,
        `select count(*)::text as total from audit_events where action = 'lesson.records_deleted'`,
      ),
    ).toEqual([{ total: '3' }]);
  });

  it('refuses missing RECORDS_ITEMS without modifying any records', async () => {
    const run = await runBuiltRecords('delete', recordsEnvironment(databaseUrl));

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain('RECORDS_ITEMS');
    expect(
      await query<{ total: string }>(
        databaseUrl,
        'select count(*)::text as total from practice_results',
      ),
    ).toEqual([{ total: '1' }]);
  });
});
