import * as z from 'zod';
import './runtime.js';
import { contentNameSchema } from './lesson-files.js';
import { unlockKeyStatusSchema } from './unlock.js';

/** Kinds of messages delivered to a parent's inbox. */
export const inboxMessageKindSchema = z.enum(['notice', 'warning', 'unlock_key']);

/** One message in a parent's inbox. */
export const inboxMessageSchema = z.strictObject({
  id: z.uuid(),
  kind: inboxMessageKindSchema,
  title: z.string(),
  body: z.string(),
  bookId: contentNameSchema.nullable(),
  bookTitle: z.string().nullable(),
  keyStatus: unlockKeyStatusSchema.nullable(),
  claimedFamilyName: z.string().nullable(),
  readAt: z.string().nullable(),
  createdAt: z.string(),
});

/** Query parameters of `GET /api/inbox/messages`. */
export const inboxMessagesQuerySchema = z.strictObject({
  cursor: z.string({ error: 'invalid' }).min(1, { error: 'invalid' }).optional(),
});

/** Response body of `GET /api/inbox/messages`. */
export const inboxMessagesResponseSchema = z.strictObject({
  messages: z.array(inboxMessageSchema),
  unreadCount: z.int().nonnegative(),
  nextCursor: z.string().nullable(),
});

export type InboxMessageKind = z.infer<typeof inboxMessageKindSchema>;
export type InboxMessage = z.infer<typeof inboxMessageSchema>;
export type InboxMessagesQuery = z.infer<typeof inboxMessagesQuerySchema>;
export type InboxMessagesResponse = z.infer<typeof inboxMessagesResponseSchema>;
