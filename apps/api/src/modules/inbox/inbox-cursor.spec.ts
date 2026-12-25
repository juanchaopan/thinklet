import { decodeInboxCursor, encodeInboxCursor, type InboxPosition } from './inbox-cursor.js';

const POSITION: InboxPosition = {
  createdAt: '2026-12-25T08:15:30.654321Z',
  id: '0b7c5a1e-2f3d-4c5b-8a9e-1f2d3c4b5a69',
};

const cursorOf = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

describe('inbox cursor codec', () => {
  it('round-trips a microsecond timestamp and UUID position', () => {
    const cursor = encodeInboxCursor(POSITION);

    expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeInboxCursor(cursor)).toEqual(POSITION);
  });

  it.each([
    ['non-base64url text', 'not a cursor!'],
    ['padded base64', `${encodeInboxCursor(POSITION)}=`],
    ['non-JSON bytes', Buffer.from('{bad').toString('base64url')],
    ['an object instead of tuple', cursorOf(POSITION)],
    ['wrong tuple length', cursorOf([POSITION.createdAt])],
    ['millisecond timestamp', cursorOf(['2026-12-25T08:15:30.654Z', POSITION.id])],
    ['non-existent date', cursorOf(['2026-02-30T08:15:30.000000Z', POSITION.id])],
    ['non-UUID id', cursorOf([POSITION.createdAt, 'not-a-uuid'])],
    ['oversized cursor', 'A'.repeat(201)],
  ])('rejects %s', (_label, cursor) => {
    expect(decodeInboxCursor(cursor)).toBeUndefined();
  });
});
