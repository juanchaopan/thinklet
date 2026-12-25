import { errorResponseSchema, inboxMessagesResponseSchema } from '@thinklet/contracts';
import request from 'supertest';
import { addChild } from '../support/children.js';
import { TEST_CLIENT_IP_HEADER, TEST_OPS_API_KEY } from '../support/containers.js';
import { query } from '../support/database.js';
import { as, createFamily, signInParent, useAppWithServices } from '../support/families.js';
import { expectRateLimited, newClientIp } from '../support/rate-limits.js';
import {
  FOREIGN_ORIGINS,
  refusalsOn,
  signedOut,
  withChildLoginIn,
  writes,
  type Route,
} from '../support/routes.js';

const OPS_NOTICE_PATH = '/api/ops/inbox/notice';
const OPS_WINDOW_SECONDS = 15 * 60;

describe('Ops auth and parent inbox security', () => {
  describe('when OPS_API_KEY is unset', () => {
    const running = useAppWithServices();

    it('returns 404 not_found with Cache-Control: no-store and writes nothing', async () => {
      const parent = await signInParent(running.server);
      const response = await request(running.server)
        .post(OPS_NOTICE_PATH)
        .set('Authorization', `Bearer ${TEST_OPS_API_KEY}`)
        .set(TEST_CLIENT_IP_HEADER, newClientIp())
        .send({
          parentId: parent.id,
          kind: 'notice',
          template: 'custom',
          title: '不应送达',
          body: '未启用运维密钥。',
        });

      expect(response.status).toBe(404);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(errorResponseSchema.parse(response.body).error.code).toBe('not_found');

      const messages = await query<{ id: string }>(
        running.databaseUrl,
        'select id from inbox_messages where parent_id = $1',
        [parent.id],
      );
      expect(messages).toHaveLength(0);
    });
  });

  describe('when OPS_API_KEY is configured', () => {
    const running = useAppWithServices({ opsApiKey: TEST_OPS_API_KEY });

    const callOps = (ip: string, authorization?: string, origin?: string) => {
      let req = request(running.server).post(OPS_NOTICE_PATH).set(TEST_CLIENT_IP_HEADER, ip);
      if (authorization !== undefined) {
        req = req.set('Authorization', authorization);
      }
      if (origin !== undefined) {
        req = req.set('Origin', origin);
      }
      return req;
    };

    it('refuses missing or invalid Bearer keys with 401 and Cache-Control: no-store', async () => {
      const parent = await signInParent(running.server);
      const payload = {
        parentId: parent.id,
        kind: 'notice',
        template: 'custom',
        title: '测试',
        body: '内容',
      };

      for (const header of [
        undefined,
        '',
        `Basic ${TEST_OPS_API_KEY}`,
        'Bearer wrong-key-123456',
      ]) {
        const response = await callOps(newClientIp(), header).send(payload);

        expect(response.status).toBe(401);
        expect(response.headers['cache-control']).toBe('no-store');
        expect(errorResponseSchema.parse(response.body).error.code).toBe('unauthenticated');
      }
    });

    it('accepts a valid Bearer key without cookies or Origin header and returns Cache-Control: no-store', async () => {
      const parent = await signInParent(running.server);
      const response = await callOps(
        newClientIp(),
        `Bearer ${TEST_OPS_API_KEY}`,
        'https://external-ops.example',
      ).send({
        parentId: parent.id,
        kind: 'notice',
        template: 'custom',
        title: '跨源运维通知',
        body: '运维接口跳过 Origin 与 cookie 校验。',
      });

      expect(response.status).toBe(201);
      expect(response.headers['cache-control']).toBe('no-store');
    });

    it('rate-limits after 10 failed auth attempts per IP in 15 min without penalizing valid calls', async () => {
      const parent = await signInParent(running.server);
      const payload = {
        parentId: parent.id,
        kind: 'notice',
        template: 'custom',
        title: '限流测试',
        body: '正文',
      };

      // Valid calls release their reserved slot and never hit the 10-failure cap.
      const goodIp = newClientIp();
      for (let i = 0; i < 12; i += 1) {
        const ok = await callOps(goodIp, `Bearer ${TEST_OPS_API_KEY}`).send(payload);
        expect(ok.status).toBe(201);
      }

      // 10 failed calls exhaust the window for attackerIp; the 11th is refused with 429.
      const attackerIp = newClientIp();
      for (let i = 0; i < 10; i += 1) {
        const fail = await callOps(attackerIp, 'Bearer invalid-ops-key-attempt').send(payload);
        expect(fail.status).toBe(401);
      }
      const blocked = await callOps(attackerIp, `Bearer ${TEST_OPS_API_KEY}`).send(payload);
      expectRateLimited(blocked, OPS_WINDOW_SECONDS);
      expect(blocked.headers['cache-control']).toBe('no-store');

      // Another IP is unaffected.
      const otherIp = await callOps(newClientIp(), `Bearer ${TEST_OPS_API_KEY}`).send(payload);
      expect(otherIp.status).toBe(201);
    });

    it('isolates inbox messages between parents and blocks child sessions and bad origins', async () => {
      const parentA = await signInParent(running.server);
      const parentB = await signInParent(running.server);
      const family = await createFamily(running.server, parentA);
      const child = await addChild(running.server, parentA, family.id);

      const sent = await callOps(newClientIp(), `Bearer ${TEST_OPS_API_KEY}`)
        .send({
          parentId: parentB.id,
          kind: 'notice',
          template: 'custom',
          title: '仅限家长 B',
          body: '隐私消息内容。',
        })
        .expect(201);
      const messageBId = (sent.body as { messageId: string }).messageId;

      const listA = inboxMessagesResponseSchema.parse(
        (await as(running.server, parentA).get('/api/inbox/messages').expect(200)).body,
      );
      expect(listA.messages).toEqual([]);
      expect(listA.unreadCount).toBe(0);

      const markForeign = await as(running.server, parentA)
        .post(`/api/inbox/messages/${messageBId}/read`)
        .expect(404);
      expect(errorResponseSchema.parse(markForeign.body).error.code).toBe('not_found');

      const [rowB] = await query<{ read_at: Date | null }>(
        running.databaseUrl,
        'select read_at from inbox_messages where id = $1',
        [messageBId],
      );
      expect(rowB?.read_at).toBeNull();

      const inboxRoutes: Route[] = [
        { method: 'get', path: '/api/inbox/messages' },
        { method: 'post', path: `/api/inbox/messages/${messageBId}/read` },
        { method: 'post', path: '/api/inbox/messages/read-all' },
      ];
      const readState = () =>
        query<{ id: string; read_at: Date | null }>(
          running.databaseUrl,
          'select id, read_at from inbox_messages where id = $1',
          [messageBId],
        );
      const expectRefused = refusalsOn(running, readState);

      await expectRefused(inboxRoutes, signedOut, [401, 'unauthenticated']);
      await expectRefused(inboxRoutes, await withChildLoginIn('thinklet_child_session', child.id), [
        401,
        'unauthenticated',
      ]);
      await expectRefused(inboxRoutes, await withChildLoginIn('thinklet_session', child.id), [
        401,
        'unauthenticated',
      ]);

      for (const [, prepare] of FOREIGN_ORIGINS) {
        await expectRefused(writes(inboxRoutes), prepare(parentB), [403, 'bad_origin']);
      }
    });
  });
});
