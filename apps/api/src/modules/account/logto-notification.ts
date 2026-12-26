import { z } from 'zod';

/** The event Logto sends when a user is deleted. */
const USER_DELETED_EVENT = 'User.Deleted';

/**
 * A notification of Logto's webhook (`.docs/design/interfaces.md`,
 * "Logto 的通知"): the event name and its payload, whose form depends on
 * the event. Other fields Logto adds (such as hookId and createdAt) are ignored.
 */
export const logtoNotificationSchema = z.object({
  event: z.string(),
  data: z.unknown(),
});

export type LogtoNotification = z.infer<typeof logtoNotificationSchema>;

/** The payload of `User.Deleted`: the deleted user object, whose `id` is the parent's OIDC `sub`. */
const userDeletedDataSchema = z.object({
  id: z.string().min(1),
});

/**
 * The ids of the users a notification reports deleted: `[data.id]` for a
 * valid `User.Deleted` event, `[]` for any other event, and `undefined` for
 * a `User.Deleted` whose data does not carry a non-empty string `id`.
 */
export function deletedUserIds(notification: LogtoNotification): string[] | undefined {
  if (notification.event !== USER_DELETED_EVENT) {
    return [];
  }
  const data = userDeletedDataSchema.safeParse(notification.data);
  return data.success ? [data.data.id] : undefined;
}
