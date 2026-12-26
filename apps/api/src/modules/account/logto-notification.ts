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

/** Parsed action for a verified Logto webhook notification. */
export type LogtoNotificationAction =
  | { readonly kind: 'ignore' }
  | { readonly kind: 'invalid' }
  | { readonly kind: 'delete'; readonly userId: string };

/**
 * Interprets a verified Logto webhook notification:
 * - `{ kind: 'delete', userId }` for a valid `User.Deleted` event
 * - `{ kind: 'invalid' }` for a `User.Deleted` event missing a non-empty string `data.id`
 * - `{ kind: 'ignore' }` for any other event
 */
export function parseLogtoNotification(notification: LogtoNotification): LogtoNotificationAction {
  if (notification.event !== USER_DELETED_EVENT) {
    return { kind: 'ignore' };
  }
  const data = userDeletedDataSchema.safeParse(notification.data);
  return data.success ? { kind: 'delete', userId: data.data.id } : { kind: 'invalid' };
}
