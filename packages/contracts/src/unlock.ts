import * as z from 'zod';
import './runtime.js';
import { idSchema, type FieldErrorCode } from './fields.js';
import { contentNameSchema } from './lesson-files.js';

/** Unambiguous characters for an unlock code: digits and capital letters without 0, O, 1, I and L. */
export const UNLOCK_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/** The number of normalized characters in an unlock code. */
export const UNLOCK_CODE_LENGTH = 16;

const unlockCodePattern = new RegExp(`^[${UNLOCK_CODE_ALPHABET}]{${UNLOCK_CODE_LENGTH}}$`);

function requiredOrInvalid(issue: { input?: unknown }): FieldErrorCode {
  return issue.input === undefined ? 'required' : 'invalid';
}

/** Strips hyphens and whitespace from an unlock code and converts it to upper case. */
export function normalizeUnlockCode(raw: string): string {
  return raw.replace(/[-\s]+/g, '').toUpperCase();
}

/** Formats an unlock code in 4-character hyphen-separated groups (`XXXX-XXXX-XXXX-XXXX`). */
export function formatUnlockCode(code: string): string {
  const normalized = normalizeUnlockCode(code);
  return normalized.match(/.{1,4}/g)?.join('-') ?? '';
}

/** Whether `raw` normalizes to a valid 16-character unlock code from `UNLOCK_CODE_ALPHABET`. */
export function isValidUnlockCode(raw: string): boolean {
  return unlockCodePattern.test(normalizeUnlockCode(raw));
}

/**
 * A 16-character unlock code; input is case-insensitive and may contain hyphens
 * or whitespace, and comes out normalized to 16 uppercase characters.
 */
export const unlockCodeSchema = z
  .string({ error: requiredOrInvalid })
  .transform(normalizeUnlockCode)
  .superRefine((value, context) => {
    if (value.length === 0) {
      context.addIssue({ code: 'custom', message: 'required' });
    } else if (!unlockCodePattern.test(value)) {
      context.addIssue({ code: 'custom', message: 'invalid' });
    }
  });

/** Lifecycle states of an unlock key. */
export const unlockKeyStatusSchema = z.enum(['available', 'claimed', 'voided']);

/** Reason codes recorded when an unlock grant is revoked. */
export const revokeReasonSchema = z.enum([
  'refund',
  'slot_rental',
  'account_sharing',
  'reissue',
  'other',
]);

/** Request body of `POST /api/unlock-keys/lookup`. */
export const unlockLookupRequestSchema = z.strictObject({
  code: unlockCodeSchema,
});

/** One family option displayed on the unlock confirmation screen for a signed-in parent. */
export const unlockFamilyOptionSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  adminName: z.string(),
  children: z.array(z.string()),
  alreadyUnlocked: z.boolean(),
});

/**
 * Response body of `POST /api/unlock-keys/lookup` and
 * `GET /api/inbox/messages/{id}/key-preview`. `coverUrl` and `families` are
 * present when a parent is signed in.
 */
export const unlockKeyPreviewResponseSchema = z.strictObject({
  status: unlockKeyStatusSchema,
  bookId: contentNameSchema,
  bookTitle: z.string(),
  totalUnits: z.int().nonnegative(),
  freeUnits: z.int().nonnegative(),
  durationDays: z.int().positive().nullable(),
  coverUrl: z.string().nullable().optional(),
  families: z.array(unlockFamilyOptionSchema).optional(),
});

/** Request body of `POST /api/unlock-keys/redeem`. */
export const unlockRedeemRequestSchema = z.strictObject({
  code: unlockCodeSchema,
  familyId: idSchema,
  confirmed: z.literal(true, { error: 'invalid' }),
});

/** Request body of `POST /api/inbox/messages/{id}/claim`. */
export const inboxKeyClaimRequestSchema = z.strictObject({
  familyId: idSchema,
  confirmed: z.literal(true, { error: 'invalid' }),
});

/** Response body of `POST /api/unlock-keys/redeem` and `POST /api/inbox/messages/{id}/claim`. */
export const unlockRedeemResponseSchema = z.strictObject({
  bookId: contentNameSchema,
  bookTitle: z.string(),
  familyId: z.uuid(),
  familyName: z.string(),
  autoAcquired: z.boolean(),
  expiresAt: z.string().nullable(),
});

export type UnlockKeyStatus = z.infer<typeof unlockKeyStatusSchema>;
export type RevokeReason = z.infer<typeof revokeReasonSchema>;
export type UnlockLookupRequest = z.infer<typeof unlockLookupRequestSchema>;
export type UnlockFamilyOption = z.infer<typeof unlockFamilyOptionSchema>;
export type UnlockKeyPreviewResponse = z.infer<typeof unlockKeyPreviewResponseSchema>;
export type UnlockRedeemRequest = z.infer<typeof unlockRedeemRequestSchema>;
export type InboxKeyClaimRequest = z.infer<typeof inboxKeyClaimRequestSchema>;
export type UnlockRedeemResponse = z.infer<typeof unlockRedeemResponseSchema>;
