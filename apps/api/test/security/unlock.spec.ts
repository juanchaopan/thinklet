import {
  errorResponseSchema,
  opsDeliverKeyResponseSchema,
  unlockKeyPreviewResponseSchema,
} from '@thinklet/contracts';
import request from 'supertest';
import { ACTIVE_BOOK } from '../support/books.js';
import { TEST_APP_ORIGIN, TEST_CLIENT_IP_HEADER, TEST_OPS_API_KEY } from '../support/containers.js';
import { query } from '../support/database.js';
import { as, createFamily, signInParent, useAppWithServices } from '../support/families.js';
import { expectRateLimited, newClientIp } from '../support/rate-limits.js';
import {
  createBookWithKeys,
  expectOpsRefused,
  lookupAsVisitor,
  mintKeyBatch,
  postOps,
} from '../support/unlock.js';

const IP_WINDOW_SECONDS = 60 * 60;
const PARENT_WINDOW_SECONDS = 15 * 60;
const UNKNOWN_CODE = '2345-6789-ABCD-EFGH';

const OPS_UNLOCK_ENDPOINTS: Array<{ path: string; body: object }> = [
  { path: '/api/ops/unlock-keys/batch', body: { bookId: ACTIVE_BOOK, count: 1, batchId: 'b1' } },
  { path: '/api/ops/unlock-keys/void', body: { batchId: 'b1' } },
  { path: '/api/ops/unlock-keys/inspect', body: { code: UNKNOWN_CODE } },
  {
    path: '/api/ops/unlocks/revoke',
    body: { code: UNKNOWN_CODE, reason: 'refund' },
  },
  {
    path: '/api/ops/unlocks/reissue',
    body: { code: UNKNOWN_CODE, toEmail: 'x@example.com' },
  },
  {
    path: '/api/ops/inbox/deliver-key',
    body: { email: 'x@example.com', bookId: ACTIVE_BOOK, batchId: 'b1' },
  },
  { path: '/api/ops/audit-report', body: { windowDays: 90 } },
];

describe('Unlock keys and ops security', () => {
  describe('when OPS_API_KEY is unset', () => {
    const running = useAppWithServices();

    it('returns 404 not_found with Cache-Control: no-store for every ops unlock route', async () => {
      for (const endpoint of OPS_UNLOCK_ENDPOINTS) {
        await expectOpsRefused(running.server, endpoint, TEST_OPS_API_KEY, {
          status: 404,
          code: 'not_found',
        });
      }
    });
  });

  describe('when OPS_API_KEY is configured', () => {
    const running = useAppWithServices({ opsApiKey: TEST_OPS_API_KEY });

    it('returns 401 unauthenticated on wrong Bearer key for every ops unlock route', async () => {
      for (const endpoint of OPS_UNLOCK_ENDPOINTS) {
        await expectOpsRefused(running.server, endpoint, 'wrong-ops-api-key-0000', {
          status: 401,
          code: 'unauthenticated',
        });
      }
    });

    it('allows only one winner in a concurrent double-redeem race', async () => {
      const { batch } = await createBookWithKeys(running, {
        count: 1,
        batchId: 'sec-race-1',
      });
      const code = batch.keys[0].code;

      const parent1 = await signInParent(running.server);
      const family1 = await createFamily(running.server, parent1);
      const parent2 = await signInParent(running.server);
      const family2 = await createFamily(running.server, parent2);

      const [res1, res2] = await Promise.all([
        as(running.server, parent1)
          .post('/api/unlock-keys/redeem', { code, familyId: family1.id, confirmed: true })
          .set(TEST_CLIENT_IP_HEADER, newClientIp()),
        as(running.server, parent2)
          .post('/api/unlock-keys/redeem', { code, familyId: family2.id, confirmed: true })
          .set(TEST_CLIENT_IP_HEADER, newClientIp()),
      ]);

      const statuses = [res1.status, res2.status].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 409]);
      const loser = res1.status === 409 ? res1 : res2;
      expect(errorResponseSchema.parse(loser.body).error.code).toBe('key_already_used');
    });

    it('refuses redeeming onto an already-permanently-unlocked family without consuming the key', async () => {
      const { batch } = await createBookWithKeys(running, {
        count: 2,
        batchId: 'sec-dup-1',
      });

      const parent = await signInParent(running.server);
      const family = await createFamily(running.server, parent);

      await as(running.server, parent)
        .post('/api/unlock-keys/redeem', {
          code: batch.keys[0].code,
          familyId: family.id,
          confirmed: true,
        })
        .set(TEST_CLIENT_IP_HEADER, newClientIp())
        .expect(200);

      const dup = await as(running.server, parent)
        .post('/api/unlock-keys/redeem', {
          code: batch.keys[1].code,
          familyId: family.id,
          confirmed: true,
        })
        .set(TEST_CLIENT_IP_HEADER, newClientIp())
        .expect(409);
      expect(errorResponseSchema.parse(dup.body).error.code).toBe('book_already_unlocked');

      const [secondKey] = await query<{ status: string; claimed_at: Date | null }>(
        running.databaseUrl,
        'select status, claimed_at from unlock_keys where id = $1',
        [batch.keys[1].id],
      );
      expect(secondKey).toEqual({ status: 'available', claimed_at: null });
    });

    it('never resurrects a claimed key after its claiming family is deleted', async () => {
      const { batch } = await createBookWithKeys(running, {
        count: 1,
        batchId: 'sec-del-family',
      });
      const key = batch.keys[0];

      const parent = await signInParent(running.server);
      const family1 = await createFamily(running.server, parent);
      const family2 = await createFamily(running.server, parent);

      await as(running.server, parent)
        .post('/api/unlock-keys/redeem', {
          code: key.code,
          familyId: family1.id,
          confirmed: true,
        })
        .set(TEST_CLIENT_IP_HEADER, newClientIp())
        .expect(200);

      await as(running.server, parent).delete(`/api/families/${family1.id}`).expect(204);

      const [row] = await query<{ status: string; claimed_family_id: string | null }>(
        running.databaseUrl,
        'select status, claimed_family_id from unlock_keys where id = $1',
        [key.id],
      );
      expect(row).toEqual({ status: 'claimed', claimed_family_id: null });

      const lookup = await lookupAsVisitor(running.server, key.code).expect(200);
      expect(unlockKeyPreviewResponseSchema.parse(lookup.body).status).toBe('claimed');

      const retry = await as(running.server, parent)
        .post('/api/unlock-keys/redeem', {
          code: key.code,
          familyId: family2.id,
          confirmed: true,
        })
        .set(TEST_CLIENT_IP_HEADER, newClientIp())
        .expect(409);
      expect(errorResponseSchema.parse(retry.body).error.code).toBe('key_already_used');
    });

    it('enforces two-tier rate limits on lookup & redeem (IP 20/1h and parent 10/15m)', async () => {
      // 1. Visitor IP tier: 20 failed lookups allowed, 21st blocked with 429.
      const visitorIp = newClientIp();
      for (let i = 0; i < 20; i += 1) {
        await lookupAsVisitor(running.server, UNKNOWN_CODE, visitorIp).expect(404);
      }
      const blockedIp = await lookupAsVisitor(running.server, UNKNOWN_CODE, visitorIp);
      expectRateLimited(blockedIp, IP_WINDOW_SECONDS);

      // 2. Parent tier: 10 failed lookups/redeems across DIFFERENT IPs still blocks the 11th.
      const parent = await signInParent(running.server);
      const family = await createFamily(running.server, parent);
      for (let i = 0; i < 5; i += 1) {
        await as(running.server, parent)
          .post('/api/unlock-keys/lookup', { code: UNKNOWN_CODE })
          .set(TEST_CLIENT_IP_HEADER, newClientIp())
          .expect(404);
      }
      for (let i = 0; i < 5; i += 1) {
        await as(running.server, parent)
          .post('/api/unlock-keys/redeem', {
            code: UNKNOWN_CODE,
            familyId: family.id,
            confirmed: true,
          })
          .set(TEST_CLIENT_IP_HEADER, newClientIp())
          .expect(404);
      }
      const blockedParent = await as(running.server, parent)
        .post('/api/unlock-keys/lookup', { code: UNKNOWN_CODE })
        .set(TEST_CLIENT_IP_HEADER, newClientIp());
      expectRateLimited(blockedParent, PARENT_WINDOW_SECONDS);
    });

    it('blocks non-member parents from redeeming onto another family and isolates inbox key cards', async () => {
      const parentA = await signInParent(running.server);
      const familyA = await createFamily(running.server, parentA);
      const parentB = await signInParent(running.server);
      const familyB = await createFamily(running.server, parentB);

      const batch = await mintKeyBatch(running.server, {
        bookId: ACTIVE_BOOK,
        count: 1,
        batchId: 'sec-nonmember',
      });
      const keyCode = batch.keys[0].code;

      const nonMemberRedeem = await as(running.server, parentB)
        .post('/api/unlock-keys/redeem', {
          code: keyCode,
          familyId: familyA.id,
          confirmed: true,
        })
        .set(TEST_CLIENT_IP_HEADER, newClientIp())
        .expect(404);
      expect(errorResponseSchema.parse(nonMemberRedeem.body).error.code).toBe('family_not_found');

      const delivered = opsDeliverKeyResponseSchema.parse(
        (
          await postOps(running.server, '/api/ops/inbox/deliver-key', {
            parentId: parentA.id,
            bookId: ACTIVE_BOOK,
            batchId: 'sec-inbox-iso',
          }).expect(201)
        ).body,
      );

      const foreignPreview = await as(running.server, parentB)
        .get(`/api/inbox/messages/${delivered.messageId}/key-preview`)
        .expect(404);
      expect(errorResponseSchema.parse(foreignPreview.body).error.code).toBe('not_found');

      const foreignClaim = await as(running.server, parentB)
        .post(`/api/inbox/messages/${delivered.messageId}/claim`, {
          familyId: familyB.id,
          confirmed: true,
        })
        .expect(404);
      expect(errorResponseSchema.parse(foreignClaim.body).error.code).toBe('not_found');

      // Lookup requires valid Origin header even though it is @Public().
      const badOrigin = await request(running.server)
        .post('/api/unlock-keys/lookup')
        .set('Origin', 'https://evil.example')
        .set(TEST_CLIENT_IP_HEADER, newClientIp())
        .send({ code: keyCode })
        .expect(403);
      expect(errorResponseSchema.parse(badOrigin.body).error.code).toBe('bad_origin');

      // Sanity check valid Origin passes for visitor lookup.
      await request(running.server)
        .post('/api/unlock-keys/lookup')
        .set('Origin', TEST_APP_ORIGIN)
        .set(TEST_CLIENT_IP_HEADER, newClientIp())
        .send({ code: keyCode })
        .expect(200);
    });
  });
});
