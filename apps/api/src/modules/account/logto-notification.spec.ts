import { logtoNotificationSchema, parseLogtoNotification } from './logto-notification.js';

const notification = (body: unknown) => logtoNotificationSchema.parse(body);

describe('parseLogtoNotification', () => {
  it('returns a delete action with the user id for a User.Deleted event', () => {
    expect(
      parseLogtoNotification(
        notification({
          hookId: 'hook-1',
          event: 'User.Deleted',
          createdAt: '2026-12-26T00:00:00.000Z',
          data: { id: 'user-1', primaryEmail: 'a@example.com' },
        }),
      ),
    ).toEqual({ kind: 'delete', userId: 'user-1' });
  });

  it('returns ignore for any other event, whatever its data', () => {
    expect(
      parseLogtoNotification(notification({ event: 'User.Created', data: { id: 'u' } })),
    ).toEqual({ kind: 'ignore' });
    expect(parseLogtoNotification(notification({ event: 'PostSignIn', data: null }))).toEqual({
      kind: 'ignore',
    });
  });

  it.each([
    ['no data', undefined],
    ['an empty data object', {}],
    ['a non-object data value', 'user-1'],
    ['a missing id', { primaryEmail: 'a@example.com' }],
    ['an empty id', { id: '' }],
    ['a non-string id', { id: 123 }],
  ])('returns invalid for a User.Deleted event with %s', (_case, data) => {
    expect(parseLogtoNotification(notification({ event: 'User.Deleted', data }))).toEqual({
      kind: 'invalid',
    });
  });

  it('requires the event name of a notification', () => {
    expect(logtoNotificationSchema.safeParse({ data: {} }).success).toBe(false);
  });
});
