import { randomBytes } from 'node:crypto';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Client } from 'pg';
import { migrateThrough, migrationRows, startDatabaseBefore } from '../support/migrations.js';

const TAG = '0010_unit_unlock';
const BOOK = 'abrsm-theory-grade-5';
const OTHER_BOOK = 'carrot-counting';

const CHECK_VIOLATION = '23514';
/** What PostgreSQL answers a delete that an `on delete restrict` foreign key refuses with. */
const RESTRICT_VIOLATION = '23001';
const UNIQUE_VIOLATION = '23505';

const REVOKE_REASONS = ['refund', 'slot_rental', 'account_sharing', 'reissue', 'other'] as const;

/** A random 64-character lowercase hexadecimal SHA-256 string for code_hash tests. */
function randomHash(): string {
  return randomBytes(32).toString('hex');
}

// Unit-level free/paid access, family book unlocks, single-use unlock keys,
// and parent inbox messages (#31; data.md: lesson_units, family_book_unlocks,
// unlock_keys, inbox_messages). Existing lesson_units rows default to free =
// true on upgrade, family unlocks outlive removing a book from family_books,
// deleting a family nulls unlock_keys.claimed_family_id without resurrecting
// a claimed key, and inbox messages cascade on parent deletion.
describe(`migration ${TAG}`, () => {
  let client: Client;
  let database: StartedPostgreSqlContainer;
  const { rows, insertedId, failureOf, relationExists, newParent, newFamily } = migrationRows(
    () => client,
  );

  /** Inserts an unlock key row with customizable columns and returns its id. */
  async function insertUnlockKey(
    overrides: Partial<{
      bookId: string;
      batchId: string;
      codeHash: string | null;
      codeHint: string | null;
      status: string;
      durationDays: number | null;
      deliveredToParentId: string | null;
      claimedFamilyId: string | null;
      claimedByParentId: string | null;
      claimedAt: Date | null;
      voidedAt: Date | null;
      note: string | null;
    }> = {},
  ): Promise<string> {
    const row = {
      bookId: BOOK,
      batchId: 'batch-2026-01',
      codeHash: randomHash() as string | null,
      codeHint: '7K9P' as string | null,
      status: 'available',
      durationDays: null as number | null,
      deliveredToParentId: null as string | null,
      claimedFamilyId: null as string | null,
      claimedByParentId: null as string | null,
      claimedAt: null as Date | null,
      voidedAt: null as Date | null,
      note: null as string | null,
      ...overrides,
    };
    return insertedId(
      `insert into unlock_keys
         (book_id, batch_id, code_hash, code_hint, status, duration_days,
          delivered_to_parent_id, claimed_family_id, claimed_by_parent_id,
          claimed_at, voided_at, note)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       returning id`,
      [
        row.bookId,
        row.batchId,
        row.codeHash,
        row.codeHint,
        row.status,
        row.durationDays,
        row.deliveredToParentId,
        row.claimedFamilyId,
        row.claimedByParentId,
        row.claimedAt,
        row.voidedAt,
        row.note,
      ],
    );
  }

  beforeAll(async () => {
    const started = await startDatabaseBefore(TAG);
    ({ database, client } = started);

    await client.query(
      `insert into lesson_units (book_id, number, title)
       values ($1, 1, '判断拍号'), ($1, 2, '音符时值')`,
      [BOOK],
    );

    await migrateThrough(started.url, TAG);
  });

  afterAll(async () => {
    await client?.end();
    await database?.stop();
  });

  it('adds the new tables and indexes', async () => {
    for (const relation of [
      'family_book_unlocks',
      'unlock_keys',
      'inbox_messages',
      'unlock_keys_book_status_idx',
      'unlock_keys_batch_id_idx',
      'unlock_keys_claimed_family_book_idx',
      'inbox_messages_parent_created_at_id_idx',
      'inbox_messages_parent_unread_idx',
    ]) {
      expect(await relationExists(relation), relation).toBe(true);
    }
  });

  describe('lesson_units.free', () => {
    it('defaults pre-existing units to free = true after upgrading', async () => {
      expect(
        await rows<{ number: number; title: string; free: boolean }>(
          'select number, title, free from lesson_units where book_id = $1 order by number',
          [BOOK],
        ),
      ).toEqual([
        { number: 1, title: '判断拍号', free: true },
        { number: 2, title: '音符时值', free: true },
      ]);
    });

    it('defaults new units to free = true and accepts free = false', async () => {
      await client.query(
        `insert into lesson_units (book_id, number, title) values ($1, 3, '默认免费单元')`,
        [BOOK],
      );
      await client.query(
        `insert into lesson_units (book_id, number, title, free) values ($1, 4, '付费单元', false)`,
        [BOOK],
      );

      expect(
        await rows<{ number: number; free: boolean }>(
          'select number, free from lesson_units where book_id = $1 and number in (3, 4) order by number',
          [BOOK],
        ),
      ).toEqual([
        { number: 3, free: true },
        { number: 4, free: false },
      ]);
    });
  });

  describe('family_book_unlocks', () => {
    it('accepts active permanent and time-limited unlocks, and all valid revoke reasons', async () => {
      const permanentFamily = await newFamily();
      const timedFamily = await newFamily();

      await client.query(
        `insert into family_book_unlocks (family_id, book_id, status)
         values ($1, $2, 'active')`,
        [permanentFamily, BOOK],
      );
      await client.query(
        `insert into family_book_unlocks (family_id, book_id, status, expires_at)
         values ($1, $2, 'active', now() + interval '30 days')`,
        [timedFamily, BOOK],
      );

      const [permanent] = await rows<{ expires_at: Date | null }>(
        'select expires_at from family_book_unlocks where family_id = $1 and book_id = $2',
        [permanentFamily, BOOK],
      );
      expect(permanent?.expires_at).toBeNull();

      for (const reason of REVOKE_REASONS) {
        const familyId = await newFamily();
        expect(
          await failureOf(
            `insert into family_book_unlocks (family_id, book_id, status, revoked_at, revoke_reason)
             values ($1, $2, 'revoked', now(), $3)`,
            [familyId, BOOK, reason],
          ),
        ).toBeUndefined();
      }
    });

    it('enforces status, revoked_at and revoke_reason check constraints', async () => {
      const familyId = await newFamily();

      await expect(
        client.query(
          `insert into family_book_unlocks (family_id, book_id, status, revoked_at, revoke_reason)
           values ($1, $2, 'expired', now(), 'refund')`,
          [familyId, BOOK],
        ),
      ).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'family_book_unlocks_status_check',
      });

      await expect(
        client.query(
          `insert into family_book_unlocks (family_id, book_id, status, revoked_at)
           values ($1, $2, 'active', now())`,
          [familyId, BOOK],
        ),
      ).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'family_book_unlocks_revoked_at_check',
      });

      await expect(
        client.query(
          `insert into family_book_unlocks (family_id, book_id, status, revoke_reason)
           values ($1, $2, 'active', 'refund')`,
          [familyId, BOOK],
        ),
      ).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'family_book_unlocks_revoke_reason_null_check',
      });

      await expect(
        client.query(
          `insert into family_book_unlocks (family_id, book_id, status, revoke_reason)
           values ($1, $2, 'revoked', 'refund')`,
          [familyId, BOOK],
        ),
      ).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'family_book_unlocks_revoked_at_check',
      });

      await expect(
        client.query(
          `insert into family_book_unlocks (family_id, book_id, status, revoked_at)
           values ($1, $2, 'revoked', now())`,
          [familyId, BOOK],
        ),
      ).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'family_book_unlocks_revoke_reason_null_check',
      });

      await expect(
        client.query(
          `insert into family_book_unlocks (family_id, book_id, status, revoked_at, revoke_reason)
           values ($1, $2, 'revoked', now(), 'fraud')`,
          [familyId, BOOK],
        ),
      ).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'family_book_unlocks_revoke_reason_check',
      });
    });

    it('survives removing the book from family_books and cascades when the family is deleted', async () => {
      const familyId = await newFamily();
      await client.query('insert into family_books (family_id, book_id) values ($1, $2)', [
        familyId,
        OTHER_BOOK,
      ]);
      await client.query(
        `insert into family_book_unlocks (family_id, book_id, status)
         values ($1, $2, 'active')`,
        [familyId, OTHER_BOOK],
      );

      await client.query('delete from family_books where family_id = $1 and book_id = $2', [
        familyId,
        OTHER_BOOK,
      ]);
      expect(
        await rows('select status from family_book_unlocks where family_id = $1 and book_id = $2', [
          familyId,
          OTHER_BOOK,
        ]),
      ).toEqual([{ status: 'active' }]);

      const testBook = 'test-unlock-restrict-book';
      await client.query(
        `insert into books
           (id, title, intro, min_grade_id, min_grade_level, max_grade_id, max_grade_level,
            teaching_grade_id, teaching_grade_level, subject_id, status)
         values ($1, '解锁测试书', '测试外键限制。', 'grade-1', 1, 'grade-2', 2, 'grade-1', 1, 'math', 'active')`,
        [testBook],
      );
      await client.query(
        `insert into family_book_unlocks (family_id, book_id, status)
         values ($1, $2, 'active')`,
        [familyId, testBook],
      );
      await expect(
        client.query('delete from books where id = $1', [testBook]),
      ).rejects.toMatchObject({
        code: RESTRICT_VIOLATION,
        constraint: 'family_book_unlocks_book_id_books_id_fk',
      });

      await client.query('delete from families where id = $1', [familyId]);
      expect(
        await rows('select * from family_book_unlocks where family_id = $1', [familyId]),
      ).toEqual([]);
      await client.query('delete from books where id = $1', [testBook]);
    });
  });

  describe('unlock_keys', () => {
    it('allows multiple null code_hash rows for inbox keys and rejects duplicate non-null hashes', async () => {
      const firstId = await insertUnlockKey({ codeHash: null, codeHint: null, durationDays: 30 });
      const secondId = await insertUnlockKey({ codeHash: null, codeHint: null });
      expect(firstId).not.toBe(secondId);

      const sharedHash = randomHash();
      await insertUnlockKey({ codeHash: sharedHash, codeHint: 'ABCD' });
      await expect(
        insertUnlockKey({ codeHash: sharedHash, codeHint: 'ABCD' }),
      ).rejects.toMatchObject({
        code: UNIQUE_VIOLATION,
        constraint: 'unlock_keys_code_hash_unique',
      });
    });

    it('enforces check constraints on batch_id, code_hash, code_hint, status, duration_days and note', async () => {
      await expect(insertUnlockKey({ batchId: '' })).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'unlock_keys_batch_id_length_check',
      });
      await expect(insertUnlockKey({ batchId: 'b'.repeat(61) })).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'unlock_keys_batch_id_length_check',
      });
      await expect(insertUnlockKey({ codeHash: 'A'.repeat(64) })).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'unlock_keys_code_hash_check',
      });
      await expect(insertUnlockKey({ codeHash: 'abc123' })).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'unlock_keys_code_hash_check',
      });
      await expect(insertUnlockKey({ codeHint: 'ABC' })).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'unlock_keys_code_hint_length_check',
      });
      await expect(insertUnlockKey({ status: 'pending' })).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'unlock_keys_status_check',
      });
      await expect(insertUnlockKey({ status: 'claimed', claimedAt: null })).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'unlock_keys_claimed_at_check',
      });
      await expect(
        insertUnlockKey({ status: 'available', claimedAt: new Date() }),
      ).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'unlock_keys_claimed_at_check',
      });
      await expect(insertUnlockKey({ status: 'voided', voidedAt: null })).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'unlock_keys_voided_at_check',
      });
      await expect(
        insertUnlockKey({ status: 'available', voidedAt: new Date() }),
      ).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'unlock_keys_voided_at_check',
      });
      await expect(insertUnlockKey({ durationDays: 0 })).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'unlock_keys_duration_days_check',
      });
      await expect(insertUnlockKey({ durationDays: -7 })).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'unlock_keys_duration_days_check',
      });
      await expect(insertUnlockKey({ note: 'n'.repeat(201) })).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'unlock_keys_note_length_check',
      });
    });

    it('keeps a claimed key permanently claimed when its family or parent is deleted', async () => {
      const familyId = await newFamily();
      const parentId = await newParent();
      const keyId = await insertUnlockKey({
        status: 'claimed',
        deliveredToParentId: parentId,
        claimedFamilyId: familyId,
        claimedByParentId: parentId,
        claimedAt: new Date(),
      });

      await client.query('delete from families where id = $1', [familyId]);
      await client.query('delete from parents where id = $1', [parentId]);

      const [key] = await rows<{
        status: string;
        delivered_to_parent_id: string | null;
        claimed_family_id: string | null;
        claimed_by_parent_id: string | null;
        claimed_at: Date | null;
      }>(
        `select status, delivered_to_parent_id, claimed_family_id, claimed_by_parent_id, claimed_at
         from unlock_keys where id = $1`,
        [keyId],
      );
      expect(key?.status).toBe('claimed');
      expect(key?.delivered_to_parent_id).toBeNull();
      expect(key?.claimed_family_id).toBeNull();
      expect(key?.claimed_by_parent_id).toBeNull();
      expect(key?.claimed_at).toBeInstanceOf(Date);
    });
  });

  describe('inbox_messages', () => {
    it('enforces kind and unlock_key_id coupling, length bounds, uniqueness and key restrict', async () => {
      const parentId = await newParent();
      const keyId = await insertUnlockKey({ codeHash: null, codeHint: null });

      // Multiple notices/warnings with null unlock_key_id are allowed.
      await client.query(
        `insert into inbox_messages (parent_id, kind, title, body, book_id)
         values ($1, 'notice', '解锁成功', '已为家庭永久解锁。', $2),
                ($1, 'warning', '使用提醒', '请遵守单家庭使用约定。', $2)`,
        [parentId, BOOK],
      );

      // An unlock_key message links uniquely to one unlock_keys row.
      await client.query(
        `insert into inbox_messages (parent_id, kind, title, body, unlock_key_id, book_id)
         values ($1, 'unlock_key', '收到一把解锁钥匙', '点击卡片为家庭解锁。', $2, $3)`,
        [parentId, keyId, BOOK],
      );

      await expect(
        client.query(
          `insert into inbox_messages (parent_id, kind, title, body, unlock_key_id, book_id)
           values ($1, 'unlock_key', '重复投递', '不能重复绑定同一把钥匙。', $2, $3)`,
          [parentId, keyId, BOOK],
        ),
      ).rejects.toMatchObject({
        code: UNIQUE_VIOLATION,
        constraint: 'inbox_messages_unlock_key_id_unique',
      });

      await expect(
        client.query('delete from unlock_keys where id = $1', [keyId]),
      ).rejects.toMatchObject({
        code: RESTRICT_VIOLATION,
        constraint: 'inbox_messages_unlock_key_id_unlock_keys_id_fk',
      });

      await expect(
        client.query(
          `insert into inbox_messages (parent_id, kind, title, body)
           values ($1, 'unlock_key', '缺钥匙', '必须带钥匙编号。')`,
          [parentId],
        ),
      ).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'inbox_messages_unlock_key_check',
      });

      const otherKeyId = await insertUnlockKey({ codeHash: null, codeHint: null });
      await expect(
        client.query(
          `insert into inbox_messages (parent_id, kind, title, body, unlock_key_id)
           values ($1, 'notice', '通知带钥匙', '通知不能带钥匙编号。', $2)`,
          [parentId, otherKeyId],
        ),
      ).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'inbox_messages_unlock_key_check',
      });

      await expect(
        client.query(
          `insert into inbox_messages (parent_id, kind, title, body)
           values ($1, 'promo', '无效类型', '正文')`,
          [parentId],
        ),
      ).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'inbox_messages_kind_check',
      });

      await expect(
        client.query(
          `insert into inbox_messages (parent_id, kind, title, body)
           values ($1, 'notice', '', '正文')`,
          [parentId],
        ),
      ).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'inbox_messages_title_length_check',
      });

      await expect(
        client.query(
          `insert into inbox_messages (parent_id, kind, title, body)
           values ($1, 'notice', $2, '正文')`,
          [parentId, '标'.repeat(61)],
        ),
      ).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'inbox_messages_title_length_check',
      });

      await expect(
        client.query(
          `insert into inbox_messages (parent_id, kind, title, body)
           values ($1, 'notice', '标题', $2)`,
          [parentId, '正'.repeat(501)],
        ),
      ).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'inbox_messages_body_length_check',
      });
    });

    it('cascades message deletion with the parent and defines the partial unread index', async () => {
      const parentA = await newParent();
      const parentB = await newParent();
      await client.query(
        `insert into inbox_messages (parent_id, kind, title, body)
         values ($1, 'notice', '家长A的消息', '正文'),
                ($2, 'notice', '家长B的消息', '正文')`,
        [parentA, parentB],
      );

      await client.query('delete from parents where id = $1', [parentA]);

      expect(await rows('select id from inbox_messages where parent_id = $1', [parentA])).toEqual(
        [],
      );
      expect(
        await rows('select title from inbox_messages where parent_id = $1', [parentB]),
      ).toEqual([{ title: '家长B的消息' }]);

      const [unreadIndex] = await rows<{ indexdef: string }>(
        `select indexdef from pg_indexes
         where schemaname = 'public' and indexname = 'inbox_messages_parent_unread_idx'`,
      );
      expect(unreadIndex?.indexdef).toContain('WHERE (read_at IS NULL)');

      const [listIndex] = await rows<{ indexdef: string }>(
        `select indexdef from pg_indexes
         where schemaname = 'public' and indexname = 'inbox_messages_parent_created_at_id_idx'`,
      );
      expect(listIndex?.indexdef).toContain('created_at DESC');
    });
  });
});
