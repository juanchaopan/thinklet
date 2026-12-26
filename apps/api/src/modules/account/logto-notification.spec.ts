import { deletedUserIds, logtoNotificationSchema } from './logto-notification.js';

const notification = (body: unknown) => logtoNotificationSchema.parse(body);

describe('deletedUserIds', () => {
  it('returns the deleted user id for a User.Deleted event', () => {
    expect(
      deletedUserIds(
        notification({
          hookId: 'hook-1',
          event: 'User.Deleted',
          createdAt: '2026-12-26T00:00:00.000Z',
          data: { id: 'user-1', primaryEmail: 'a@example.com' },
        }),
      ),
    ).toEqual(['user-1']);
  });

  it('returns an empty list for any other event, whatever its data', () => {
    expect(deletedUserIds(notification({ event: 'User.Created', data: { id: 'u' } }))).toEqual([]);
    expect(deletedUserIds(notification({ event: 'PostSignIn', data: null }))).toEqual([]);
  });

  it.each([
    ['no data', undefined],
    ['an empty data object', {}],
    ['a non-object data value', 'user-1'],
    ['a missing id', { primaryEmail: 'a@example.com' }],
    ['an empty id', { id: '' }],
    ['a non-string id', { id: 123 }],
  ])('returns undefined for a User.Deleted event with %s', (_case, data) => {
    expect(deletedUserIds(notification({ event: 'User.Deleted', data }))).toBeUndefined();
  });

  it('requires the event name of a notification', () => {
    expect(logtoNotificationSchema.safeParse({ data: {} }).success).toBe(false);
  });
});
