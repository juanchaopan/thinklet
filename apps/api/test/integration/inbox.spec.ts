import {
  errorResponseSchema,
  inboxMessagesResponseSchema,
  meResponseSchema,
  opsSendNoticeResponseSchema,
} from '@thinklet/contracts';
import request from 'supertest';
import { refusingAuditOf, rowsAddedBy } from '../support/audit.js';
import { LESSON_BOOK } from '../support/books.js';
import { TEST_CLIENT_IP_HEADER, TEST_OPS_API_KEY } from '../support/containers.js';
import { query } from '../support/database.js';
import { as, signInParent, useAppWithServices } from '../support/families.js';
import { newClientIp } from '../support/rate-limits.js';

describe('Parent inbox and ops notices', () => {
  const running = useAppWithServices({ opsApiKey: TEST_OPS_API_KEY });

  const sendOpsNotice = (body: object) =>
    request(running.server)
      .post('/api/ops/inbox/notice')
      .set('Authorization', `Bearer ${TEST_OPS_API_KEY}`)
      .set(TEST_CLIENT_IP_HEADER, newClientIp())
      .send(body);

  it('tracks unreadMessages in GET /api/me and PATCH /api/me across notice, read, and read-all', async () => {
    const parent = await signInParent(running.server, {
      name: '林悦',
      email: 'inbox-me@example.com',
    });

    const initialMe = await as(running.server, parent).get('/api/me').expect(200);
    expect(meResponseSchema.parse(initialMe.body).unreadMessages).toBe(0);

    const first = opsSendNoticeResponseSchema.parse(
      (
        await sendOpsNotice({
          parentId: parent.id,
          kind: 'notice',
          template: 'custom',
          title: '欢迎消息',
          body: '这是一条系统通知。',
        }).expect(201)
      ).body,
    );
    await sendOpsNotice({
      parentId: parent.id,
      kind: 'warning',
      template: 'slot_rental_warning',
      bookId: LESSON_BOOK,
    }).expect(201);

    const afterSend = await as(running.server, parent).get('/api/me').expect(200);
    expect(meResponseSchema.parse(afterSend.body).unreadMessages).toBe(2);

    const afterRename = await as(running.server, parent)
      .patch('/api/me', { name: '悦悦' })
      .expect(200);
    expect(meResponseSchema.parse(afterRename.body).unreadMessages).toBe(2);

    await as(running.server, parent)
      .post(`/api/inbox/messages/${first.messageId}/read`)
      .expect(204);

    // Marking an already-read message again is idempotent and preserves readAt.
    const firstList = inboxMessagesResponseSchema.parse(
      (await as(running.server, parent).get('/api/inbox/messages').expect(200)).body,
    );
    const readOnceAt = firstList.messages.find((m) => m.id === first.messageId)?.readAt;
    expect(readOnceAt).not.toBeNull();
    expect(firstList.unreadCount).toBe(1);

    await as(running.server, parent)
      .post(`/api/inbox/messages/${first.messageId}/read`)
      .expect(204);
    const secondList = inboxMessagesResponseSchema.parse(
      (await as(running.server, parent).get('/api/inbox/messages').expect(200)).body,
    );
    expect(secondList.messages.find((m) => m.id === first.messageId)?.readAt).toBe(readOnceAt);

    const afterOneRead = await as(running.server, parent).get('/api/me').expect(200);
    expect(meResponseSchema.parse(afterOneRead.body).unreadMessages).toBe(1);

    await as(running.server, parent).post('/api/inbox/messages/read-all').expect(204);

    const afterReadAll = await as(running.server, parent).get('/api/me').expect(200);
    expect(meResponseSchema.parse(afterReadAll.body).unreadMessages).toBe(0);
  });

  it('paginates more than 20 messages by cursor, includes bookTitle, and rejects invalid cursors', async () => {
    const parent = await signInParent(running.server, {
      name: '周子航',
      email: 'inbox-page@example.com',
    });

    const sentIds: string[] = [];
    for (let i = 0; i < 25; i += 1) {
      const response = await sendOpsNotice({
        parentId: parent.id,
        kind: 'notice',
        template: 'custom',
        ...(i === 24 ? { bookId: LESSON_BOOK } : {}),
        title: `消息标题 ${i + 1}`,
        body: `消息正文 ${i + 1}`,
      }).expect(201);
      sentIds.push(opsSendNoticeResponseSchema.parse(response.body).messageId);
    }

    const firstResponse = await as(running.server, parent).get('/api/inbox/messages').expect(200);
    expect(firstResponse.headers['cache-control']).toBe('no-store');
    const firstPage = inboxMessagesResponseSchema.parse(firstResponse.body);
    expect(firstPage.messages).toHaveLength(20);
    expect(firstPage.unreadCount).toBe(25);
    expect(firstPage.nextCursor).not.toBeNull();
    expect(firstPage.messages[0]?.bookId).toBe(LESSON_BOOK);
    expect(firstPage.messages[0]?.bookTitle).toBeTruthy();
    expect(firstPage.messages[0]?.keyStatus).toBeNull();
    expect(firstPage.messages[0]?.claimedFamilyName).toBeNull();
    expect(firstPage.messages[0]?.readAt).toBeNull();

    const secondPage = inboxMessagesResponseSchema.parse(
      (
        await as(running.server, parent)
          .get(`/api/inbox/messages?cursor=${encodeURIComponent(firstPage.nextCursor ?? '')}`)
          .expect(200)
      ).body,
    );
    expect(secondPage.messages).toHaveLength(5);
    expect(secondPage.unreadCount).toBe(25);
    expect(secondPage.nextCursor).toBeNull();

    const returnedIds = [...firstPage.messages, ...secondPage.messages].map((m) => m.id);
    expect(new Set(returnedIds).size).toBe(25);
    expect(returnedIds).toEqual([...sentIds].reverse());

    const invalidCursor = await as(running.server, parent)
      .get('/api/inbox/messages?cursor=not-a-valid-cursor')
      .expect(400);
    expect(errorResponseSchema.parse(invalidCursor.body).error).toMatchObject({
      code: 'invalid_request',
      fields: [{ path: 'cursor', code: 'invalid' }],
    });

    const invalidId = await as(running.server, parent)
      .post('/api/inbox/messages/not-a-uuid/read')
      .expect(404);
    expect(errorResponseSchema.parse(invalidId.body).error.code).toBe('not_found');
  });

  it('sends ops notices by email and templates, writes inbox.message_sent audit atomically', async () => {
    const parent = await signInParent(running.server, {
      name: '陈晓',
      email: 'OpsNotice.Case@Example.com',
    });

    const { result: response, added } = await rowsAddedBy(running.databaseUrl, () =>
      sendOpsNotice({
        email: '  opsnotice.case@example.com  ',
        kind: 'warning',
        template: 'account_sharing_warning',
        bookId: LESSON_BOOK,
      }),
    );

    expect(response.status).toBe(201);
    const body = opsSendNoticeResponseSchema.parse(response.body);
    expect(body.parentId).toBe(parent.id);
    expect(body.kind).toBe('warning');
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({
      actor_kind: 'system',
      actor_id: null,
      actor_issuer: null,
      actor_subject: null,
      action: 'inbox.message_sent',
      target_kind: 'inbox_message',
      target_id: body.messageId,
      family_id: null,
      details: {
        parentId: parent.id,
        kind: 'warning',
        template: 'account_sharing_warning',
        bookId: LESSON_BOOK,
      },
    });

    const inbox = inboxMessagesResponseSchema.parse(
      (await as(running.server, parent).get('/api/inbox/messages').expect(200)).body,
    );
    expect(inbox.messages[0]).toMatchObject({
      id: body.messageId,
      kind: 'warning',
      title: '书本授权使用提醒',
      bookId: LESSON_BOOK,
    });
    expect(inbox.messages[0]?.body).toContain('仅供自己家庭使用，不可用于商业用途');

    // Rolls back message creation when audit insertion fails.
    const failed = await refusingAuditOf(running.databaseUrl, 'inbox.message_sent', () =>
      sendOpsNotice({
        parentId: parent.id,
        kind: 'notice',
        template: 'custom',
        title: '应当回滚',
        body: '审计失败时不能写入消息。',
      }),
    );
    expect(failed.status).toBe(500);
    const rowsAfterRollback = await query<{ id: string }>(
      running.databaseUrl,
      'select id from inbox_messages where parent_id = $1',
      [parent.id],
    );
    expect(rowsAfterRollback).toHaveLength(1);
  });

  it('rejects unknown parent, unknown book, and ambiguous email', async () => {
    const missingParent = await sendOpsNotice({
      parentId: '00000000-0000-4000-8000-000000000001',
      kind: 'notice',
      template: 'custom',
      title: '通知',
      body: '正文',
    }).expect(404);
    expect(errorResponseSchema.parse(missingParent.body).error.code).toBe('not_found');

    const parentA = await signInParent(running.server, { email: 'shared-email@example.com' });
    await signInParent(running.server, { email: 'SHARED-EMAIL@example.com' });

    const missingBook = await sendOpsNotice({
      parentId: parentA.id,
      kind: 'notice',
      template: 'custom',
      bookId: 'no-such-book',
      title: '通知',
      body: '正文',
    }).expect(404);
    expect(errorResponseSchema.parse(missingBook.body).error.code).toBe('book_not_found');

    const ambiguous = await sendOpsNotice({
      email: 'shared-email@example.com',
      kind: 'notice',
      template: 'custom',
      title: '通知',
      body: '正文',
    }).expect(400);
    expect(errorResponseSchema.parse(ambiguous.body).error).toMatchObject({
      code: 'invalid_request',
      fields: [{ path: 'email', code: 'invalid' }],
    });
  });
});
