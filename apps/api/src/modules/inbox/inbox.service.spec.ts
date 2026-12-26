import type { AuditService } from '../audit/audit.service.js';
import { encodeInboxCursor } from './inbox-cursor.js';
import type { InboxMessageRecord, InboxParentRecord, InboxRepository } from './inbox.repository.js';
import { INBOX_BATCH_SIZE, InboxService } from './inbox.service.js';

const PARENT_ID = '0b7c5a1e-2f3d-4c5b-8a9e-1f2d3c4b5a69';
const MESSAGE_ID = '11111111-2222-4333-8444-555555555555';
const TRANSACTION = { transaction: 'inbox' };

const PARENT: InboxParentRecord = {
  id: PARENT_ID,
  name: '林悦',
  email: 'linyue@example.com',
};

function messageRecord(index: number): InboxMessageRecord {
  const hex = index.toString(16).padStart(12, '0');
  const id = `00000000-0000-4000-8000-${hex}`;
  const createdAtCursor = `2026-12-25T08:00:${String(59 - index).padStart(2, '0')}.000000Z`;
  return {
    id,
    kind: 'notice',
    title: `标题 ${index}`,
    body: `正文 ${index}`,
    bookId: null,
    bookTitle: null,
    keyStatus: null,
    claimedFamilyName: null,
    readAt: null,
    createdAt: createdAtCursor,
    position: { createdAt: createdAtCursor, id },
  };
}

function createService(
  overrides: {
    rows?: InboxMessageRecord[];
    unread?: number;
    markReadFound?: boolean;
    parentById?: InboxParentRecord | undefined;
    parentsByEmail?: InboxParentRecord[];
    bookTitle?: string | undefined;
  } = {},
) {
  const queries = {
    listByParent: vi.fn(() => Promise.resolve(overrides.rows ?? [])),
    countUnread: vi.fn(() => Promise.resolve(overrides.unread ?? 0)),
    markRead: vi.fn(() => Promise.resolve(overrides.markReadFound ?? true)),
    markAllRead: vi.fn(() => Promise.resolve()),
    createMessage: vi.fn(() => Promise.resolve(MESSAGE_ID)),
    findMessageForParent: vi.fn(() => Promise.resolve(undefined)),
    findParentById: vi.fn(() => Promise.resolve(overrides.parentById)),
    findParentsByEmail: vi.fn(() => Promise.resolve(overrides.parentsByEmail ?? [])),
    findBookTitle: vi.fn(() => Promise.resolve(overrides.bookTitle)),
  };
  const audit = { record: vi.fn(() => Promise.resolve()) };
  const transaction = vi.fn(<T>(work: (scoped: typeof queries, tx: unknown) => Promise<T>) =>
    work(queries, TRANSACTION),
  );
  const repository = { ...queries, transaction } as unknown as InboxRepository;
  return {
    service: new InboxService(repository, audit as unknown as AuditService),
    repository: queries,
    audit,
  };
}

describe('InboxService', () => {
  it('pages 20 messages and returns nextCursor when a 21st row exists', async () => {
    const rows = Array.from({ length: INBOX_BATCH_SIZE + 1 }, (_, i) => messageRecord(i));
    const { service, repository } = createService({ rows, unread: 7 });

    const page = await service.listMessages(PARENT_ID);

    expect(repository.listByParent).toHaveBeenCalledWith(
      PARENT_ID,
      undefined,
      INBOX_BATCH_SIZE + 1,
    );
    expect(page.messages).toHaveLength(INBOX_BATCH_SIZE);
    expect(page.unreadCount).toBe(7);
    expect(page.nextCursor).toBe(encodeInboxCursor(rows[INBOX_BATCH_SIZE - 1].position));
  });

  it('returns nextCursor null on the last page', async () => {
    const rows = [messageRecord(0), messageRecord(1)];
    const { service } = createService({ rows, unread: 1 });

    const page = await service.listMessages(PARENT_ID);

    expect(page.messages).toHaveLength(2);
    expect(page.nextCursor).toBeNull();
  });

  it('rejects an invalid cursor with 400 invalid_request on cursor', async () => {
    const { service, repository } = createService();

    await expect(service.listMessages(PARENT_ID, 'bad-cursor')).rejects.toMatchObject({
      code: 'invalid_request',
      status: 400,
      fields: [{ path: 'cursor', code: 'invalid' }],
    });
    expect(repository.listByParent).not.toHaveBeenCalled();
  });

  it('throws 404 not_found when marking a missing or foreign message read', async () => {
    const { service } = createService({ markReadFound: false });

    await expect(service.markRead(PARENT_ID, MESSAGE_ID)).rejects.toMatchObject({
      code: 'not_found',
      status: 404,
    });
  });

  it('resolves parent by id or unique email and rejects missing or ambiguous matches', async () => {
    const byId = createService({ parentById: PARENT });
    await expect(byId.service.findParentByIdOrEmail({ parentId: PARENT_ID })).resolves.toEqual(
      PARENT,
    );

    const missingId = createService({ parentById: undefined });
    await expect(
      missingId.service.findParentByIdOrEmail({ parentId: PARENT_ID }),
    ).rejects.toMatchObject({
      code: 'not_found',
      status: 404,
    });

    const byEmail = createService({ parentsByEmail: [PARENT] });
    await expect(
      byEmail.service.findParentByIdOrEmail({ email: 'LINYUE@example.com' }),
    ).resolves.toEqual(PARENT);

    const ambiguousEmail = createService({
      parentsByEmail: [PARENT, { ...PARENT, id: '22222222-2222-4333-8444-555555555555' }],
    });
    await expect(
      ambiguousEmail.service.findParentByIdOrEmail({ email: 'linyue@example.com' }),
    ).rejects.toMatchObject({
      code: 'invalid_request',
      status: 400,
      fields: [{ path: 'email', code: 'invalid' }],
    });

    await expect(
      ambiguousEmail.service.findParentByIdOrEmail(
        { email: 'linyue@example.com' },
        undefined,
        'toEmail',
      ),
    ).rejects.toMatchObject({
      code: 'invalid_request',
      status: 400,
      fields: [{ path: 'toEmail', code: 'invalid' }],
    });
  });

  it('sends a preset ops notice with bookId and writes inbox.message_sent audit atomically', async () => {
    const { service, repository, audit } = createService({
      parentById: PARENT,
      bookTitle: '英皇乐理五级精讲',
    });

    const result = await service.sendOpsNotice({
      parentId: PARENT_ID,
      kind: 'warning',
      template: 'slot_rental_warning',
      bookId: 'abrsm-theory-grade-5',
    });

    expect(result).toEqual({ messageId: MESSAGE_ID, parentId: PARENT_ID, kind: 'warning' });
    expect(repository.createMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        parentId: PARENT_ID,
        kind: 'warning',
        title: '书本授权使用提醒',
        bookId: 'abrsm-theory-grade-5',
      }),
    );
    expect(audit.record).toHaveBeenCalledExactlyOnceWith(TRANSACTION, {
      actor: { kind: 'system' },
      action: 'inbox.message_sent',
      targetId: MESSAGE_ID,
      familyId: null,
      details: {
        parentId: PARENT_ID,
        kind: 'warning',
        template: 'slot_rental_warning',
        bookId: 'abrsm-theory-grade-5',
      },
    });
  });

  it('rejects sendOpsNotice with 404 book_not_found when bookId does not exist', async () => {
    const { service, repository, audit } = createService({
      parentById: PARENT,
      bookTitle: undefined,
    });

    await expect(
      service.sendOpsNotice({
        parentId: PARENT_ID,
        kind: 'notice',
        template: 'custom',
        bookId: 'missing-book',
        title: '通知',
        body: '正文',
      }),
    ).rejects.toMatchObject({ code: 'book_not_found', status: 404 });
    expect(repository.createMessage).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });
});
