import { describe, expect, it } from 'vitest';
import { toFieldErrors } from './errors.js';
import {
  inboxMessageKindSchema,
  inboxMessageSchema,
  inboxMessagesQuerySchema,
  inboxMessagesResponseSchema,
} from './inbox.js';

const MESSAGE_ID = '0b7c2f4e-8d1a-4c3b-9e5f-6a7b8c9d0e1f';

describe('inboxMessageKindSchema', () => {
  it('accepts notice, warning and unlock_key only', () => {
    for (const kind of ['notice', 'warning', 'unlock_key']) {
      expect(inboxMessageKindSchema.parse(kind)).toBe(kind);
    }
    expect(inboxMessageKindSchema.safeParse('system').success).toBe(false);
  });
});

describe('inboxMessageSchema and inboxMessagesResponseSchema', () => {
  it('accepts unlock_key and plain notice messages', () => {
    const unlockCard = {
      id: MESSAGE_ID,
      kind: 'unlock_key' as const,
      title: '收到一把书本解锁钥匙',
      body: '点击下方按钮领取并永久解锁本书全部单元。',
      bookId: 'abrsm-theory-grade-5',
      bookTitle: '英皇乐理五级精讲',
      keyStatus: 'available' as const,
      claimedFamilyName: null,
      readAt: null,
      createdAt: '2026-12-25T10:00:00Z',
    };
    const notice = {
      id: '5d1e7f3a-9b2c-4d4e-a6f8-1a2b3c4d5e6f',
      kind: 'notice' as const,
      title: '系统通知',
      body: '欢迎使用好奇星球。',
      bookId: null,
      bookTitle: null,
      keyStatus: null,
      claimedFamilyName: null,
      readAt: '2026-12-25T11:00:00Z',
      createdAt: '2026-12-25T09:00:00Z',
    };

    expect(inboxMessageSchema.parse(unlockCard)).toEqual(unlockCard);
    expect(
      inboxMessagesResponseSchema.parse({
        messages: [unlockCard, notice],
        unreadCount: 1,
        nextCursor: 'cursor-1',
      }),
    ).toEqual({
      messages: [unlockCard, notice],
      unreadCount: 1,
      nextCursor: 'cursor-1',
    });
  });

  it('rejects negative unreadCount and unknown keys', () => {
    expect(
      inboxMessagesResponseSchema.safeParse({
        messages: [],
        unreadCount: -1,
        nextCursor: null,
      }).success,
    ).toBe(false);
    expect(
      inboxMessagesResponseSchema.safeParse({
        messages: [],
        unreadCount: 0,
        nextCursor: null,
        extra: true,
      }).success,
    ).toBe(false);
  });
});

describe('inboxMessagesQuerySchema', () => {
  it('accepts an empty query or a non-empty cursor', () => {
    expect(inboxMessagesQuerySchema.parse({})).toEqual({});
    expect(inboxMessagesQuerySchema.parse({ cursor: 'abc123' })).toEqual({ cursor: 'abc123' });
  });

  it('rejects an empty cursor or unknown parameters', () => {
    const emptyCursor = inboxMessagesQuerySchema.safeParse({ cursor: '' });
    expect(emptyCursor.success).toBe(false);
    if (!emptyCursor.success) {
      expect(toFieldErrors(emptyCursor.error)).toEqual([{ path: 'cursor', code: 'invalid' }]);
    }
    expect(inboxMessagesQuerySchema.safeParse({ page: '1' }).success).toBe(false);
  });
});
