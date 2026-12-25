import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { toFieldErrors } from './errors.js';
import {
  UNLOCK_CODE_ALPHABET,
  UNLOCK_CODE_LENGTH,
  formatUnlockCode,
  inboxKeyClaimRequestSchema,
  isValidUnlockCode,
  normalizeUnlockCode,
  revokeReasonSchema,
  unlockCodeSchema,
  unlockKeyPreviewResponseSchema,
  unlockKeyStatusSchema,
  unlockLookupRequestSchema,
  unlockRedeemRequestSchema,
  unlockRedeemResponseSchema,
} from './unlock.js';

const VALID_CODE = '23456789ABCDEFGH';
const FAMILY_ID = '5d1e7f3a-9b2c-4d4e-a6f8-1a2b3c4d5e6f';

function fieldErrorsOf(schema: z.ZodType, value: unknown) {
  const result = schema.safeParse(value);
  return result.success ? [] : toFieldErrors(result.error);
}

describe('unlock code helpers', () => {
  it('defines the 31-character unambiguous alphabet and 16-character length', () => {
    expect(UNLOCK_CODE_ALPHABET).toBe('23456789ABCDEFGHJKMNPQRSTUVWXYZ');
    expect(UNLOCK_CODE_LENGTH).toBe(16);
    for (const ambiguous of ['0', 'O', '1', 'I', 'L']) {
      expect(UNLOCK_CODE_ALPHABET).not.toContain(ambiguous);
    }
  });

  it('normalizes hyphens, whitespace and case', () => {
    expect(normalizeUnlockCode('2345-6789-abcd-efgh')).toBe(VALID_CODE);
    expect(normalizeUnlockCode(' 2345 6789\tabcd\u3000efgh \n')).toBe(VALID_CODE);
    expect(normalizeUnlockCode('---   ---')).toBe('');
  });

  it('formats normalized or raw codes into 4-character hyphen-separated groups', () => {
    expect(formatUnlockCode(VALID_CODE)).toBe('2345-6789-ABCD-EFGH');
    expect(formatUnlockCode('2345 6789 abcd efgh')).toBe('2345-6789-ABCD-EFGH');
    expect(formatUnlockCode('')).toBe('');
  });

  it('validates codes against the alphabet and exact length', () => {
    expect(isValidUnlockCode(VALID_CODE)).toBe(true);
    expect(isValidUnlockCode('2345-6789-abcd-efgh')).toBe(true);
    for (const ch of UNLOCK_CODE_ALPHABET) {
      expect(isValidUnlockCode(ch.repeat(16)), ch).toBe(true);
    }
    for (const bad of [
      '',
      '23456789ABCDEFG',
      '23456789ABCDEFGH2',
      '03456789ABCDEFGH',
      'O3456789ABCDEFGH',
      '13456789ABCDEFGH',
      'I3456789ABCDEFGH',
      'L3456789ABCDEFGH',
      '2345_6789_ABCD_EFGH',
    ]) {
      expect(isValidUnlockCode(bad), bad).toBe(false);
    }
  });
});

describe('unlockCodeSchema', () => {
  it('accepts and normalizes valid codes', () => {
    expect(unlockCodeSchema.parse(VALID_CODE)).toBe(VALID_CODE);
    expect(unlockCodeSchema.parse('2345-6789-abcd-efgh')).toBe(VALID_CODE);
    expect(unlockCodeSchema.parse('  2345 6789 abcd efgh  ')).toBe(VALID_CODE);
  });

  it('reports missing, empty or punctuation-only codes as required', () => {
    for (const empty of [undefined, '', '   ', '----', ' - \t ']) {
      expect(fieldErrorsOf(unlockCodeSchema, empty), String(empty)).toEqual([
        { path: '', code: 'required' },
      ]);
    }
  });

  it('reports wrong type, wrong length or invalid characters as invalid', () => {
    for (const bad of [
      null,
      123,
      '23456789ABCDEFG',
      '23456789ABCDEFGH2',
      '0O1IL23456789ABC',
      '2345_6789_ABCD_EFGH',
    ]) {
      expect(fieldErrorsOf(unlockCodeSchema, bad), String(bad)).toEqual([
        { path: '', code: 'invalid' },
      ]);
    }
  });
});

describe('unlock status and revoke reason enums', () => {
  it('accepts all documented statuses and revoke reasons', () => {
    for (const status of ['available', 'claimed', 'voided']) {
      expect(unlockKeyStatusSchema.parse(status)).toBe(status);
    }
    expect(unlockKeyStatusSchema.safeParse('expired').success).toBe(false);

    for (const reason of ['refund', 'slot_rental', 'account_sharing', 'reissue', 'other']) {
      expect(revokeReasonSchema.parse(reason)).toBe(reason);
    }
    expect(revokeReasonSchema.safeParse('unknown').success).toBe(false);
  });
});

describe('unlockLookupRequestSchema', () => {
  it('normalizes the code and rejects extra fields', () => {
    expect(unlockLookupRequestSchema.parse({ code: '2345-6789-abcd-efgh' })).toEqual({
      code: VALID_CODE,
    });
    expect(fieldErrorsOf(unlockLookupRequestSchema, {})).toEqual([
      { path: 'code', code: 'required' },
    ]);
    expect(fieldErrorsOf(unlockLookupRequestSchema, { code: VALID_CODE, extra: true })).toEqual([
      { path: '', code: 'invalid' },
    ]);
  });
});

describe('unlockKeyPreviewResponseSchema', () => {
  it('accepts anonymous and signed-in key previews', () => {
    const anonymous = {
      status: 'available',
      bookId: 'abrsm-theory-grade-5',
      bookTitle: '英皇乐理五级精讲',
      totalUnits: 24,
      freeUnits: 2,
      durationDays: null,
    };
    expect(unlockKeyPreviewResponseSchema.parse(anonymous)).toEqual(anonymous);

    const signedIn = {
      ...anonymous,
      durationDays: 365,
      coverUrl: '/api/books/abrsm-theory-grade-5/cover?v=abc',
      families: [
        {
          id: FAMILY_ID,
          name: '林悦的家',
          adminName: '林悦',
          children: ['小米', '豆豆'],
          alreadyUnlocked: false,
        },
      ],
    };
    expect(unlockKeyPreviewResponseSchema.parse(signedIn)).toEqual(signedIn);
  });

  it('rejects negative unit counts, non-positive durationDays and extra keys', () => {
    const base = {
      status: 'available',
      bookId: 'abrsm-theory-grade-5',
      bookTitle: '英皇乐理五级精讲',
      totalUnits: 24,
      freeUnits: 2,
      durationDays: null,
    };
    expect(unlockKeyPreviewResponseSchema.safeParse({ ...base, totalUnits: -1 }).success).toBe(
      false,
    );
    expect(unlockKeyPreviewResponseSchema.safeParse({ ...base, durationDays: 0 }).success).toBe(
      false,
    );
    expect(unlockKeyPreviewResponseSchema.safeParse({ ...base, extra: 1 }).success).toBe(false);
  });
});

describe('unlockRedeemRequestSchema and inboxKeyClaimRequestSchema', () => {
  it('accepts valid redeem and claim payloads', () => {
    expect(
      unlockRedeemRequestSchema.parse({
        code: '2345-6789-abcd-efgh',
        familyId: FAMILY_ID,
        confirmed: true,
      }),
    ).toEqual({
      code: VALID_CODE,
      familyId: FAMILY_ID,
      confirmed: true,
    });

    expect(inboxKeyClaimRequestSchema.parse({ familyId: FAMILY_ID, confirmed: true })).toEqual({
      familyId: FAMILY_ID,
      confirmed: true,
    });
  });

  it('requires confirmed: true and a valid familyId UUID', () => {
    expect(
      fieldErrorsOf(unlockRedeemRequestSchema, {
        code: VALID_CODE,
        familyId: 'not-a-uuid',
        confirmed: false,
      }),
    ).toEqual([
      { path: 'familyId', code: 'invalid' },
      { path: 'confirmed', code: 'invalid' },
    ]);

    expect(fieldErrorsOf(inboxKeyClaimRequestSchema, {})).toEqual([
      { path: 'familyId', code: 'required' },
      { path: 'confirmed', code: 'invalid' },
    ]);
  });
});

describe('unlockRedeemResponseSchema', () => {
  it('accepts permanent and timed unlock responses', () => {
    const body = {
      bookId: 'abrsm-theory-grade-5',
      bookTitle: '英皇乐理五级精讲',
      familyId: FAMILY_ID,
      familyName: '林悦的家',
      autoAcquired: true,
      expiresAt: null,
    };
    expect(unlockRedeemResponseSchema.parse(body)).toEqual(body);
    expect(
      unlockRedeemResponseSchema.parse({ ...body, expiresAt: '2027-12-25T00:00:00Z' }),
    ).toEqual({ ...body, expiresAt: '2027-12-25T00:00:00Z' });
  });

  it('rejects unknown fields', () => {
    expect(
      unlockRedeemResponseSchema.safeParse({
        bookId: 'abrsm-theory-grade-5',
        bookTitle: '英皇乐理五级精讲',
        familyId: FAMILY_ID,
        familyName: '林悦的家',
        autoAcquired: false,
        expiresAt: null,
        extra: true,
      }).success,
    ).toBe(false);
  });
});
