import { describe, expect, it } from 'vitest';
import {
  MAX_UNLOCK_DURATION_DAYS,
  opsAuditReportRequestSchema,
  opsAuditReportResponseSchema,
  opsAuditThresholdsSchema,
  opsBatchKeysRequestSchema,
  opsBatchKeysResponseSchema,
  opsDeliverKeyRequestSchema,
  opsDeliverKeyResponseSchema,
  opsInspectKeyRequestSchema,
  opsInspectKeyResponseSchema,
  opsReissueKeyRequestSchema,
  opsReissueKeyResponseSchema,
  opsRevokeUnlockRequestSchema,
  opsRevokeUnlockResponseSchema,
  opsSendNoticeRequestSchema,
  opsSendNoticeResponseSchema,
  opsVoidKeysRequestSchema,
  opsVoidKeysResponseSchema,
} from './ops.js';

const KEY_ID = '11111111-2222-4333-8444-555555555555';
const FAMILY_ID = '5d1e7f3a-9b2c-4d4e-a6f8-1a2b3c4d5e6f';
const PARENT_ID = '0b7c2f4e-8d1a-4c3b-9e5f-6a7b8c9d0e1f';
const MESSAGE_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const CODE = '23456789ABCDEFGH';
const FORMATTED_CODE = '2345-6789-abcd-efgh';

describe('opsBatchKeys schemas', () => {
  it('accepts valid batch requests and responses', () => {
    expect(
      opsBatchKeysRequestSchema.parse({
        bookId: 'abrsm-theory-grade-5',
        count: 50,
        batchId: ' tb-2026-12 ',
        durationDays: null,
        note: '  December batch  ',
      }),
    ).toEqual({
      bookId: 'abrsm-theory-grade-5',
      count: 50,
      batchId: 'tb-2026-12',
      durationDays: null,
      note: 'December batch',
    });

    const response = {
      batchId: 'tb-2026-12',
      bookId: 'abrsm-theory-grade-5',
      bookTitle: '英皇乐理五级精讲',
      durationDays: null,
      keys: [
        {
          id: KEY_ID,
          code: '2345-6789-ABCD-EFGH',
          codeHint: 'EFGH',
          unlockUrl: 'https://thinklet.example/unlock/2345-6789-ABCD-EFGH',
        },
      ],
    };
    expect(opsBatchKeysResponseSchema.parse(response)).toEqual(response);
  });

  it('rejects out-of-range counts, overlong durationDays, and empty or overlong batchId/note', () => {
    const base = { bookId: 'abrsm-theory-grade-5', count: 1, batchId: 'b1' };
    expect(opsBatchKeysRequestSchema.safeParse({ ...base, count: 0 }).success).toBe(false);
    expect(opsBatchKeysRequestSchema.safeParse({ ...base, count: 501 }).success).toBe(false);
    expect(opsBatchKeysRequestSchema.safeParse({ ...base, durationDays: 0 }).success).toBe(false);
    expect(
      opsBatchKeysRequestSchema.safeParse({ ...base, durationDays: MAX_UNLOCK_DURATION_DAYS })
        .success,
    ).toBe(true);
    expect(
      opsBatchKeysRequestSchema.safeParse({ ...base, durationDays: MAX_UNLOCK_DURATION_DAYS + 1 })
        .success,
    ).toBe(false);
    expect(opsBatchKeysRequestSchema.safeParse({ ...base, batchId: '   ' }).success).toBe(false);
    expect(opsBatchKeysRequestSchema.safeParse({ ...base, batchId: 'a'.repeat(61) }).success).toBe(
      false,
    );
    expect(opsBatchKeysRequestSchema.safeParse({ ...base, note: 'a'.repeat(201) }).success).toBe(
      false,
    );
  });
});

describe('opsVoidKeys schemas', () => {
  it('requires exactly one of keyId, code or batchId', () => {
    expect(opsVoidKeysRequestSchema.parse({ keyId: KEY_ID })).toEqual({ keyId: KEY_ID });
    expect(opsVoidKeysRequestSchema.parse({ code: FORMATTED_CODE })).toEqual({ code: CODE });
    expect(opsVoidKeysRequestSchema.parse({ batchId: 'tb-2026-12', reason: 'refund' })).toEqual({
      batchId: 'tb-2026-12',
      reason: 'refund',
    });

    expect(opsVoidKeysRequestSchema.safeParse({}).success).toBe(false);
    expect(opsVoidKeysRequestSchema.safeParse({ keyId: KEY_ID, code: CODE }).success).toBe(false);
    expect(opsVoidKeysRequestSchema.safeParse({ keyId: KEY_ID, batchId: 'b1' }).success).toBe(
      false,
    );
    expect(opsVoidKeysResponseSchema.parse({ voidedCount: 3 })).toEqual({ voidedCount: 3 });
  });
});

describe('opsInspectKey schemas', () => {
  it('requires exactly one of keyId or code and validates inspect response', () => {
    expect(opsInspectKeyRequestSchema.parse({ keyId: KEY_ID })).toEqual({ keyId: KEY_ID });
    expect(opsInspectKeyRequestSchema.parse({ code: FORMATTED_CODE })).toEqual({ code: CODE });
    expect(opsInspectKeyRequestSchema.safeParse({}).success).toBe(false);
    expect(opsInspectKeyRequestSchema.safeParse({ keyId: KEY_ID, code: CODE }).success).toBe(false);

    const response = {
      id: KEY_ID,
      bookId: 'abrsm-theory-grade-5',
      bookTitle: '英皇乐理五级精讲',
      batchId: 'tb-2026-12',
      codeHint: 'EFGH',
      status: 'claimed' as const,
      durationDays: null,
      deliveredToParentId: null,
      claimedFamilyId: FAMILY_ID,
      claimedFamilyName: '林悦的家',
      claimedByParentId: PARENT_ID,
      claimedAt: '2026-12-25T10:00:00Z',
      voidedAt: null,
      note: null,
      createdAt: '2026-12-24T10:00:00Z',
      unlockStatus: 'active' as const,
      unlockExpiresAt: null,
      hasPaidUnitUsage: false,
      usageSummary: {
        practiceResultsCount: 0,
        lectureViewsCount: 0,
        studySessionsCount: 0,
        auditEventsCount: 0,
        distinctChildrenCount: 0,
      },
    };
    expect(opsInspectKeyResponseSchema.parse(response)).toEqual(response);
  });
});

describe('opsRevokeUnlock schemas', () => {
  it('accepts each valid target form and defaults notifyAdmin to true', () => {
    expect(
      opsRevokeUnlockRequestSchema.parse({
        familyId: FAMILY_ID,
        bookId: 'abrsm-theory-grade-5',
        reason: 'refund',
      }),
    ).toEqual({
      familyId: FAMILY_ID,
      bookId: 'abrsm-theory-grade-5',
      reason: 'refund',
      notifyAdmin: true,
    });

    expect(
      opsRevokeUnlockRequestSchema.parse({
        code: FORMATTED_CODE,
        reason: 'slot_rental',
        notifyAdmin: false,
      }),
    ).toEqual({
      code: CODE,
      reason: 'slot_rental',
      notifyAdmin: false,
    });

    expect(opsRevokeUnlockRequestSchema.parse({ keyId: KEY_ID, reason: 'other' })).toEqual({
      keyId: KEY_ID,
      reason: 'other',
      notifyAdmin: true,
    });

    const response = {
      familyId: FAMILY_ID,
      bookId: 'abrsm-theory-grade-5',
      status: 'revoked' as const,
      revokedAt: '2026-12-25T12:00:00Z',
      notifiedAdminParentId: PARENT_ID,
    };
    expect(opsRevokeUnlockResponseSchema.parse(response)).toEqual(response);
  });

  it('rejects partial or ambiguous targets', () => {
    for (const bad of [
      { reason: 'refund' },
      { familyId: FAMILY_ID, reason: 'refund' },
      { bookId: 'abrsm-theory-grade-5', reason: 'refund' },
      { familyId: FAMILY_ID, bookId: 'abrsm-theory-grade-5', keyId: KEY_ID, reason: 'refund' },
      { keyId: KEY_ID, code: CODE, reason: 'refund' },
      { familyId: FAMILY_ID, keyId: KEY_ID, reason: 'refund' },
    ]) {
      expect(opsRevokeUnlockRequestSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });
});

describe('opsReissueKey schemas', () => {
  it('requires one valid source target and one recipient, defaulting force to false', () => {
    expect(
      opsReissueKeyRequestSchema.parse({
        code: FORMATTED_CODE,
        toEmail: ' buyer@example.com ',
      }),
    ).toEqual({
      code: CODE,
      toEmail: 'buyer@example.com',
      force: false,
    });

    expect(
      opsReissueKeyRequestSchema.parse({
        familyId: FAMILY_ID,
        bookId: 'abrsm-theory-grade-5',
        toParentId: PARENT_ID,
        force: true,
      }),
    ).toEqual({
      familyId: FAMILY_ID,
      bookId: 'abrsm-theory-grade-5',
      toParentId: PARENT_ID,
      force: true,
    });

    expect(opsReissueKeyRequestSchema.safeParse({ keyId: KEY_ID }).success).toBe(false);
    expect(
      opsReissueKeyRequestSchema.safeParse({
        keyId: KEY_ID,
        toParentId: PARENT_ID,
        toEmail: 'buyer@example.com',
      }).success,
    ).toBe(false);
    expect(opsReissueKeyRequestSchema.safeParse({ toParentId: PARENT_ID }).success).toBe(false);

    const response = {
      revokedFamilyId: FAMILY_ID,
      bookId: 'abrsm-theory-grade-5',
      newKeyId: KEY_ID,
      deliveredToParentId: PARENT_ID,
      messageId: MESSAGE_ID,
      oldAdminNotifiedParentId: PARENT_ID,
    };
    expect(opsReissueKeyResponseSchema.parse(response)).toEqual(response);
  });
});

describe('opsAuditReport schemas', () => {
  it('defaults windowDays to 90 and accepts threshold overrides and report responses', () => {
    expect(opsAuditReportRequestSchema.parse({})).toEqual({ windowDays: 90 });
    expect(
      opsAuditReportRequestSchema.parse({
        windowDays: 30,
        bookId: 'abrsm-theory-grade-5',
        thresholds: { yellowChildrenCount: 3, redChildrenCount: 5 },
      }),
    ).toEqual({
      windowDays: 30,
      bookId: 'abrsm-theory-grade-5',
      thresholds: { yellowChildrenCount: 3, redChildrenCount: 5 },
    });

    expect(opsAuditReportRequestSchema.safeParse({ windowDays: 0 }).success).toBe(false);
    expect(opsAuditReportRequestSchema.safeParse({ windowDays: 3651 }).success).toBe(false);

    // Threshold invariants: red >= yellow after merging with defaults.
    expect(opsAuditThresholdsSchema.safeParse({ yellowChildrenCount: 8 }).success).toBe(false);
    expect(
      opsAuditThresholdsSchema.safeParse({ yellowChildrenCount: 8, redChildrenCount: 5 }).success,
    ).toBe(false);
    expect(
      opsAuditThresholdsSchema.safeParse({ yellowChildrenCount: 8, redChildrenCount: 8 }).success,
    ).toBe(true);
    expect(opsAuditThresholdsSchema.safeParse({ redLoginLinks: 5 }).success).toBe(false);
    expect(
      opsAuditThresholdsSchema.safeParse({ yellowLoginLinks: 2, redLoginLinks: 4 }).success,
    ).toBe(true);
    expect(opsAuditThresholdsSchema.safeParse({ yellowRememberedDevices: 20 }).success).toBe(true);
    expect(opsAuditThresholdsSchema.safeParse({ redRememberedDevices: 4 }).success).toBe(false);

    const response = {
      generatedAt: '2026-12-25T12:00:00Z',
      windowDays: 90,
      summary: { total: 1, green: 0, yellow: 1, red: 0 },
      items: [
        {
          familyId: FAMILY_ID,
          familyName: '林悦的家',
          adminParentId: PARENT_ID,
          adminName: '林悦',
          adminEmail: 'linyue@example.com',
          bookId: 'abrsm-theory-grade-5',
          bookTitle: '英皇乐理五级精讲',
          unlockedAt: '2026-11-01T00:00:00Z',
          tier: 'yellow' as const,
          signals: ['children_count_yellow'],
          metrics: {
            distinctChildrenAssigned: 4,
            currentChildrenCount: 2,
            parentCount: 2,
            churnCount: 2,
            maxChildPasswordResets: 1,
            maxChildDeviceRevokes: 0,
            maxChildLoginLinks: 3,
            maxChildRememberedDevices: 2,
          },
        },
      ],
    };
    expect(opsAuditReportResponseSchema.parse(response)).toEqual(response);
  });
});

describe('opsSendNotice schemas', () => {
  it('requires title and body when template is custom, and allows omitting them for preset templates', () => {
    expect(
      opsSendNoticeRequestSchema.parse({
        parentId: PARENT_ID,
        kind: 'notice',
        title: ' 通知标题 ',
        body: ' 通知正文 ',
      }),
    ).toEqual({
      parentId: PARENT_ID,
      kind: 'notice',
      template: 'custom',
      title: '通知标题',
      body: '通知正文',
    });

    expect(
      opsSendNoticeRequestSchema.parse({
        email: 'linyue@example.com',
        kind: 'warning',
        template: 'slot_rental_warning',
        bookId: 'abrsm-theory-grade-5',
      }),
    ).toEqual({
      email: 'linyue@example.com',
      kind: 'warning',
      template: 'slot_rental_warning',
      bookId: 'abrsm-theory-grade-5',
    });

    expect(
      opsSendNoticeRequestSchema.safeParse({
        parentId: PARENT_ID,
        kind: 'notice',
      }).success,
    ).toBe(false);
    expect(
      opsSendNoticeRequestSchema.safeParse({
        parentId: PARENT_ID,
        email: 'linyue@example.com',
        kind: 'warning',
        template: 'account_sharing_warning',
      }).success,
    ).toBe(false);

    expect(
      opsSendNoticeResponseSchema.parse({
        messageId: MESSAGE_ID,
        parentId: PARENT_ID,
        kind: 'warning',
      }),
    ).toEqual({
      messageId: MESSAGE_ID,
      parentId: PARENT_ID,
      kind: 'warning',
    });
  });
});

describe('opsDeliverKey schemas', () => {
  it('requires exactly one recipient and validates response', () => {
    expect(
      opsDeliverKeyRequestSchema.parse({
        email: 'linyue@example.com',
        bookId: 'abrsm-theory-grade-5',
        batchId: 'support-2026-12',
      }),
    ).toEqual({
      email: 'linyue@example.com',
      bookId: 'abrsm-theory-grade-5',
      batchId: 'support-2026-12',
    });

    expect(
      opsDeliverKeyRequestSchema.safeParse({
        bookId: 'abrsm-theory-grade-5',
        batchId: 'support-2026-12',
      }).success,
    ).toBe(false);
    expect(
      opsDeliverKeyRequestSchema.safeParse({
        parentId: PARENT_ID,
        email: 'linyue@example.com',
        bookId: 'abrsm-theory-grade-5',
        batchId: 'support-2026-12',
      }).success,
    ).toBe(false);
    expect(
      opsDeliverKeyRequestSchema.safeParse({
        parentId: PARENT_ID,
        bookId: 'abrsm-theory-grade-5',
        batchId: 'support-2026-12',
        durationDays: MAX_UNLOCK_DURATION_DAYS + 1,
      }).success,
    ).toBe(false);
    expect(
      opsDeliverKeyRequestSchema.safeParse({
        parentId: PARENT_ID,
        bookId: 'abrsm-theory-grade-5',
        batchId: 'support-2026-12',
        durationDays: MAX_UNLOCK_DURATION_DAYS,
      }).success,
    ).toBe(true);

    const response = {
      keyId: KEY_ID,
      messageId: MESSAGE_ID,
      parentId: PARENT_ID,
      bookId: 'abrsm-theory-grade-5',
      batchId: 'support-2026-12',
    };
    expect(opsDeliverKeyResponseSchema.parse(response)).toEqual(response);
  });
});
