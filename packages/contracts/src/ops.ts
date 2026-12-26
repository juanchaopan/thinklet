import * as z from 'zod';
import './runtime.js';
import { contentNameSchema } from './lesson-files.js';
import { revokeReasonSchema, unlockCodeSchema, unlockKeyStatusSchema } from './unlock.js';

/** Maximum time-limited unlock duration (100 years), safely within PostgreSQL integer and timestamptz bounds. */
export const MAX_UNLOCK_DURATION_DAYS = 36_500;

/** Default 3-tier unlock audit thresholds (`.docs/design/rules.md`). */
export const DEFAULT_AUDIT_THRESHOLDS = {
  yellowChildrenCount: 4,
  redChildrenCount: 6,
  yellowParentCount: 4,
  redParentCount: 5,
  yellowChurnCount: 3,
  redChurnCount: 5,
  yellowPasswordResets: 4,
  redPasswordResets: 6,
  yellowDeviceRevokes: 3,
  redDeviceRevokes: 5,
  yellowLoginLinks: 10,
  redLoginLinks: undefined as number | undefined,
  yellowRememberedDevices: 5,
  redRememberedDevices: undefined as number | undefined,
} as const;

const AUDIT_THRESHOLD_PAIRS = [
  ['yellowChildrenCount', 'redChildrenCount'],
  ['yellowParentCount', 'redParentCount'],
  ['yellowChurnCount', 'redChurnCount'],
  ['yellowPasswordResets', 'redPasswordResets'],
  ['yellowDeviceRevokes', 'redDeviceRevokes'],
  ['yellowLoginLinks', 'redLoginLinks'],
  ['yellowRememberedDevices', 'redRememberedDevices'],
] as const;

const batchIdSchema = z.string().trim().min(1).max(60);
const durationDaysSchema = z.int().min(1).max(MAX_UNLOCK_DURATION_DAYS);
const opsNoteSchema = z.string().trim().max(200);
const opsMessageTitleSchema = z.string().trim().min(1).max(60);
const opsMessageBodySchema = z.string().trim().min(1).max(500);
const opsEmailSchema = z.string().trim().pipe(z.email());

/** Validates that exactly one target selector is provided: `(familyId, bookId)`, `keyId`, or `code`. */
function validateUnlockTarget(
  data: {
    familyId?: string | undefined;
    bookId?: string | undefined;
    keyId?: string | undefined;
    code?: string | undefined;
  },
  context: z.RefinementCtx,
): void {
  const hasFamily = data.familyId !== undefined;
  const hasBook = data.bookId !== undefined;
  if (hasFamily && !hasBook) {
    context.addIssue({ code: 'custom', path: ['bookId'], message: 'required' });
    return;
  }
  if (!hasFamily && hasBook) {
    context.addIssue({ code: 'custom', path: ['familyId'], message: 'required' });
    return;
  }
  const targetCount =
    Number(hasFamily && hasBook) +
    Number(data.keyId !== undefined) +
    Number(data.code !== undefined);
  if (targetCount !== 1) {
    context.addIssue({ code: 'custom', message: 'invalid' });
  }
}

/** Validates that exactly one recipient selector (`parentId` / `toParentId` or `email` / `toEmail`) is provided. */
function validateSingleRecipient(
  first: string | undefined,
  second: string | undefined,
  context: z.RefinementCtx,
): void {
  if (Number(first !== undefined) + Number(second !== undefined) !== 1) {
    context.addIssue({ code: 'custom', message: 'invalid' });
  }
}

/** Request body of `POST /api/ops/unlock-keys/batch`. */
export const opsBatchKeysRequestSchema = z.strictObject({
  bookId: contentNameSchema,
  count: z.int().min(1).max(500),
  batchId: batchIdSchema,
  durationDays: durationDaysSchema.nullable().optional(),
  note: opsNoteSchema.optional(),
});

/** One newly minted key returned once in `POST /api/ops/unlock-keys/batch`. */
export const opsGeneratedKeySchema = z.strictObject({
  id: z.uuid(),
  code: z.string(),
  codeHint: z.string(),
  unlockUrl: z.string(),
});

/** Response body of `POST /api/ops/unlock-keys/batch`. */
export const opsBatchKeysResponseSchema = z.strictObject({
  batchId: z.string(),
  bookId: contentNameSchema,
  bookTitle: z.string(),
  durationDays: z.int().positive().nullable(),
  keys: z.array(opsGeneratedKeySchema),
});

/** Request body of `POST /api/ops/unlock-keys/void`: exactly one of `keyId`, `code`, or `batchId`. */
export const opsVoidKeysRequestSchema = z
  .strictObject({
    keyId: z.uuid().optional(),
    code: unlockCodeSchema.optional(),
    batchId: batchIdSchema.optional(),
    reason: opsNoteSchema.optional(),
  })
  .superRefine((data, context) => {
    const count =
      Number(data.keyId !== undefined) +
      Number(data.code !== undefined) +
      Number(data.batchId !== undefined);
    if (count !== 1) {
      context.addIssue({ code: 'custom', message: 'invalid' });
    }
  });

/** Response body of `POST /api/ops/unlock-keys/void`. */
export const opsVoidKeysResponseSchema = z.strictObject({
  voidedCount: z.int().nonnegative(),
});

/** Request body of `POST /api/ops/unlock-keys/inspect`: exactly one of `keyId` or `code`. */
export const opsInspectKeyRequestSchema = z
  .strictObject({
    keyId: z.uuid().optional(),
    code: unlockCodeSchema.optional(),
  })
  .superRefine((data, context) => {
    if (Number(data.keyId !== undefined) + Number(data.code !== undefined) !== 1) {
      context.addIssue({ code: 'custom', message: 'invalid' });
    }
  });

/** Usage counts for paid units inspected across live study records and immutable audit events. */
export const opsKeyUsageSummarySchema = z.strictObject({
  practiceResultsCount: z.int().nonnegative(),
  lectureViewsCount: z.int().nonnegative(),
  studySessionsCount: z.int().nonnegative(),
  auditEventsCount: z.int().nonnegative(),
  distinctChildrenCount: z.int().nonnegative(),
});

/** Response body of `POST /api/ops/unlock-keys/inspect`. */
export const opsInspectKeyResponseSchema = z.strictObject({
  id: z.uuid(),
  bookId: contentNameSchema,
  bookTitle: z.string(),
  batchId: z.string(),
  codeHint: z.string().nullable(),
  status: unlockKeyStatusSchema,
  durationDays: z.int().positive().nullable(),
  deliveredToParentId: z.uuid().nullable(),
  claimedFamilyId: z.uuid().nullable(),
  claimedFamilyName: z.string().nullable(),
  claimedByParentId: z.uuid().nullable(),
  claimedAt: z.string().nullable(),
  voidedAt: z.string().nullable(),
  note: z.string().nullable(),
  createdAt: z.string(),
  unlockStatus: z.enum(['active', 'revoked']).nullable(),
  unlockExpiresAt: z.string().nullable(),
  hasPaidUnitUsage: z.boolean(),
  usageSummary: opsKeyUsageSummarySchema,
});

/** Request body of `POST /api/ops/unlocks/revoke`. */
export const opsRevokeUnlockRequestSchema = z
  .strictObject({
    familyId: z.uuid().optional(),
    bookId: contentNameSchema.optional(),
    keyId: z.uuid().optional(),
    code: unlockCodeSchema.optional(),
    reason: revokeReasonSchema,
    note: opsNoteSchema.optional(),
    notifyAdmin: z.boolean().default(true),
    customTitle: opsMessageTitleSchema.optional(),
    customBody: opsMessageBodySchema.optional(),
  })
  .superRefine(validateUnlockTarget);

/** Response body of `POST /api/ops/unlocks/revoke`. */
export const opsRevokeUnlockResponseSchema = z.strictObject({
  familyId: z.uuid(),
  bookId: contentNameSchema,
  status: z.literal('revoked'),
  revokedAt: z.string(),
  notifiedAdminParentId: z.uuid().nullable(),
});

/** Request body of `POST /api/ops/unlocks/reissue`. */
export const opsReissueKeyRequestSchema = z
  .strictObject({
    familyId: z.uuid().optional(),
    bookId: contentNameSchema.optional(),
    keyId: z.uuid().optional(),
    code: unlockCodeSchema.optional(),
    toParentId: z.uuid().optional(),
    toEmail: opsEmailSchema.optional(),
    batchId: batchIdSchema.optional(),
    note: opsNoteSchema.optional(),
    force: z.boolean().default(false),
  })
  .superRefine((data, context) => {
    validateUnlockTarget(data, context);
    validateSingleRecipient(data.toParentId, data.toEmail, context);
  });

/** Response body of `POST /api/ops/unlocks/reissue`. */
export const opsReissueKeyResponseSchema = z.strictObject({
  revokedFamilyId: z.uuid(),
  bookId: contentNameSchema,
  newKeyId: z.uuid(),
  deliveredToParentId: z.uuid(),
  messageId: z.uuid(),
  oldAdminNotifiedParentId: z.uuid().nullable(),
});

/** Risk tier assigned by the unlock audit report. */
export const opsAuditTierSchema = z.enum(['green', 'yellow', 'red']);

/** Optional threshold overrides for `POST /api/ops/audit-report`. */
export const opsAuditThresholdsSchema = z
  .strictObject({
    yellowChildrenCount: z.int().positive().optional(),
    redChildrenCount: z.int().positive().optional(),
    yellowParentCount: z.int().positive().optional(),
    redParentCount: z.int().positive().optional(),
    yellowChurnCount: z.int().positive().optional(),
    redChurnCount: z.int().positive().optional(),
    yellowPasswordResets: z.int().positive().optional(),
    redPasswordResets: z.int().positive().optional(),
    yellowDeviceRevokes: z.int().positive().optional(),
    redDeviceRevokes: z.int().positive().optional(),
    yellowLoginLinks: z.int().positive().optional(),
    redLoginLinks: z.int().positive().optional(),
    yellowRememberedDevices: z.int().positive().optional(),
    redRememberedDevices: z.int().positive().optional(),
  })
  .superRefine((data, context) => {
    for (const [yellowKey, redKey] of AUDIT_THRESHOLD_PAIRS) {
      const yellow = data[yellowKey] ?? DEFAULT_AUDIT_THRESHOLDS[yellowKey];
      const red = data[redKey] ?? DEFAULT_AUDIT_THRESHOLDS[redKey];
      if (red !== undefined && red < yellow) {
        context.addIssue({
          code: 'custom',
          path: [data[redKey] !== undefined ? redKey : yellowKey],
          message: 'invalid',
        });
      }
    }
  });

/** Request body of `POST /api/ops/audit-report`. */
export const opsAuditReportRequestSchema = z.strictObject({
  windowDays: z.int().min(1).max(3650).default(90),
  bookId: contentNameSchema.optional(),
  thresholds: opsAuditThresholdsSchema.optional(),
});

/** Metrics collected for one unlocked `(family, book)` pair in the audit report. */
export const opsAuditMetricsSchema = z.strictObject({
  distinctChildrenAssigned: z.int().nonnegative(),
  currentChildrenCount: z.int().nonnegative(),
  parentCount: z.int().nonnegative(),
  churnCount: z.int().nonnegative(),
  maxChildPasswordResets: z.int().nonnegative(),
  maxChildDeviceRevokes: z.int().nonnegative(),
  maxChildLoginLinks: z.int().nonnegative(),
  maxChildRememberedDevices: z.int().nonnegative(),
});

/** One row in `POST /api/ops/audit-report`. */
export const opsAuditReportItemSchema = z.strictObject({
  familyId: z.uuid(),
  familyName: z.string(),
  adminParentId: z.uuid().nullable(),
  adminName: z.string().nullable(),
  adminEmail: z.string().nullable(),
  bookId: contentNameSchema,
  bookTitle: z.string(),
  unlockedAt: z.string(),
  tier: opsAuditTierSchema,
  signals: z.array(z.string()),
  metrics: opsAuditMetricsSchema,
});

/** Response body of `POST /api/ops/audit-report`. */
export const opsAuditReportResponseSchema = z.strictObject({
  generatedAt: z.string(),
  windowDays: z.int().min(1).max(3650),
  summary: z.strictObject({
    total: z.int().nonnegative(),
    green: z.int().nonnegative(),
    yellow: z.int().nonnegative(),
    red: z.int().nonnegative(),
  }),
  items: z.array(opsAuditReportItemSchema),
});

/** Preset templates or custom content for `POST /api/ops/inbox/notice`. */
export const opsNoticeTemplateSchema = z.enum([
  'slot_rental_warning',
  'account_sharing_warning',
  'custom',
]);

/** Request body of `POST /api/ops/inbox/notice`. */
export const opsSendNoticeRequestSchema = z
  .strictObject({
    parentId: z.uuid().optional(),
    email: opsEmailSchema.optional(),
    kind: z.enum(['notice', 'warning']),
    template: opsNoticeTemplateSchema.default('custom'),
    bookId: contentNameSchema.optional(),
    title: opsMessageTitleSchema.optional(),
    body: opsMessageBodySchema.optional(),
  })
  .superRefine((data, context) => {
    validateSingleRecipient(data.parentId, data.email, context);
    if (data.template === 'custom') {
      if (data.title === undefined) {
        context.addIssue({ code: 'custom', path: ['title'], message: 'required' });
      }
      if (data.body === undefined) {
        context.addIssue({ code: 'custom', path: ['body'], message: 'required' });
      }
    }
  });

/** Response body of `POST /api/ops/inbox/notice`. */
export const opsSendNoticeResponseSchema = z.strictObject({
  messageId: z.uuid(),
  parentId: z.uuid(),
  kind: z.enum(['notice', 'warning']),
});

/** Request body of `POST /api/ops/inbox/deliver-key`. */
export const opsDeliverKeyRequestSchema = z
  .strictObject({
    parentId: z.uuid().optional(),
    email: opsEmailSchema.optional(),
    bookId: contentNameSchema,
    batchId: batchIdSchema,
    durationDays: durationDaysSchema.nullable().optional(),
    note: opsNoteSchema.optional(),
    title: opsMessageTitleSchema.optional(),
    body: opsMessageBodySchema.optional(),
  })
  .superRefine((data, context) => {
    validateSingleRecipient(data.parentId, data.email, context);
  });

/** Response body of `POST /api/ops/inbox/deliver-key`. */
export const opsDeliverKeyResponseSchema = z.strictObject({
  keyId: z.uuid(),
  messageId: z.uuid(),
  parentId: z.uuid(),
  bookId: contentNameSchema,
  batchId: z.string(),
});

export type OpsBatchKeysRequest = z.infer<typeof opsBatchKeysRequestSchema>;
export type OpsGeneratedKey = z.infer<typeof opsGeneratedKeySchema>;
export type OpsBatchKeysResponse = z.infer<typeof opsBatchKeysResponseSchema>;
export type OpsVoidKeysRequest = z.infer<typeof opsVoidKeysRequestSchema>;
export type OpsVoidKeysResponse = z.infer<typeof opsVoidKeysResponseSchema>;
export type OpsInspectKeyRequest = z.infer<typeof opsInspectKeyRequestSchema>;
export type OpsKeyUsageSummary = z.infer<typeof opsKeyUsageSummarySchema>;
export type OpsInspectKeyResponse = z.infer<typeof opsInspectKeyResponseSchema>;
export type OpsRevokeUnlockRequest = z.infer<typeof opsRevokeUnlockRequestSchema>;
export type OpsRevokeUnlockResponse = z.infer<typeof opsRevokeUnlockResponseSchema>;
export type OpsReissueKeyRequest = z.infer<typeof opsReissueKeyRequestSchema>;
export type OpsReissueKeyResponse = z.infer<typeof opsReissueKeyResponseSchema>;
export type OpsAuditTier = z.infer<typeof opsAuditTierSchema>;
export type OpsAuditThresholds = z.infer<typeof opsAuditThresholdsSchema>;
export type OpsAuditReportRequest = z.infer<typeof opsAuditReportRequestSchema>;
export type OpsAuditMetrics = z.infer<typeof opsAuditMetricsSchema>;
export type OpsAuditReportItem = z.infer<typeof opsAuditReportItemSchema>;
export type OpsAuditReportResponse = z.infer<typeof opsAuditReportResponseSchema>;
export type OpsNoticeTemplate = z.infer<typeof opsNoticeTemplateSchema>;
export type OpsSendNoticeRequest = z.infer<typeof opsSendNoticeRequestSchema>;
export type OpsSendNoticeResponse = z.infer<typeof opsSendNoticeResponseSchema>;
export type OpsDeliverKeyRequest = z.infer<typeof opsDeliverKeyRequestSchema>;
export type OpsDeliverKeyResponse = z.infer<typeof opsDeliverKeyResponseSchema>;
